"""Regression coverage for local files, scoped tools, isolated reviews and scheduled work.

All paths use disposable directories. No credentials or network services are required.
"""
import copy
import hashlib
import io
import json
import os
from pathlib import Path
import tempfile
import time
import unittest
from unittest.mock import patch
import uuid
from zipfile import ZipFile

from agent import AgentError, LocalModel
from deliverables import OUTPUT, LEDGER, compare, attach_fields, render, local_table
from desktop.bridge import run_request
from desktop_operations import evidence, save_edition, revised_bytes, review_change
from extension_tools import ExtensionTools
from local_tools import Tools
from materials import MAX_TEXT, MAX_FILES, INPUT_LIMIT, Materials, extract, cells
from member_access import member_tools, get_caps, refresh_index, search, diagnostics
from routine_tasks import scan_folder, identity, unattended_request, restrict_routine
from team_runtime import TurnBudget, bounded_model
from web_tool import web_page
from checkpoints import CheckpointRecorder, restore_checkpoint


def sha(data):
    return hashlib.sha256(data).hexdigest()


def quote(name="星原", number="PX-6308", price="11620", tax="含税", days="5天"):
    return f"供应商：{name}\n报价号：{number}\n总价：{price}\n税费：{tax}\n到货天数：{days}\n"


class Sandbox(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name).resolve()
        self.workspace = self.home / "workspace"
        self.inbox = self.home / "inbox"
        self.support = self.home / "state"
        for root in self.workspace, self.inbox, self.support:
            root.mkdir()
        env = patch.dict(os.environ, {"LOCAL_AGENT_SUPPORT_DIR": str(self.support)})
        env.start()
        self.addCleanup(env.stop)

    def make(self, name, content, root=None):
        file = (root or self.inbox) / name
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_bytes(content if isinstance(content, bytes) else content.encode())
        return file

    @staticmethod
    def item(path, **extra):
        return {"path":str(path), "userSelected":True, **extra}

    def materials(self, *files, **params):
        return Materials([self.item(p) for p in files], self.workspace, **params)

    def tools(self, docs=None):
        obj = ExtensionTools(self.workspace, lambda _:False, lambda *_:False)
        self.addCleanup(obj.close)
        obj.definitions.update(export_result=OUTPUT)
        if docs:
            docs.bind(obj)
            obj.attachment_paths = {p for p,_,_ in docs.docs.values()}
            obj.materials = docs
            obj.definitions.update(export_materials=LEDGER)
        return obj

    def run_engine(self, payload, response="已核对当前资料。"):
        requests, events = [], []
        def answer(model, path, data=None):
            if path=="models":
                return {"data":[{"id":"qwen-test"}]}
            requests.append(data)
            return {"choices":[{"message":{"content":response}}],"usage":{"prompt_tokens":10,"completion_tokens":5}}
        with patch.object(LocalModel,"request",answer), patch("desktop.bridge.threading.Thread.start"), \
             patch("desktop.bridge.emit", lambda kind,**kw: events.append(dict(kind=kind,**kw))):
            run_request(payload)
        return requests,events


class MaterialsTests(Sandbox):
    def test_thirteenth_item_fair_split_and_paging(self):
        progress=[]
        paths=[self.make(str(i)+".txt",str(i)+"甲"*22000) for i in range(1,14)]
        last=self.make("额外报价.txt","总价：11620")
        docs=self.materials(*paths,last,progress=lambda *v:progress.append(v))
        self.assertEqual(len(progress),14)
        self.assertEqual(progress[12],(13,14,"13.txt"))
        self.assertEqual(sum(x["included"] for x in docs.entries),INPUT_LIMIT)
        self.assertTrue(all(x["included"]>0 for x in docs.entries))
        self.assertIn("11620",docs.suffix)
        self.assertIn('id="13"',docs.suffix)
        n=docs.entries[12]["included"]
        body=docs.docs[13][2][:n]
        while n is not None:
            result=docs.fetch(13,n)
            body+=result["text"]
            n=result["next_offset"]
        self.assertEqual(body,paths[-1].read_text())
        with self.assertRaises(ValueError): docs.fetch(0)
        with self.assertRaises(ValueError): docs.fetch(1,-1)
        with self.assertRaises(ValueError): docs.fetch(True)

    def test_batch_limit_is_explicit(self):
        p=self.make("x.txt","a")
        self.assertEqual(len(self.materials(*([p]*MAX_FILES)).entries),128)
        with self.assertRaisesRegex(ValueError,"128"): self.materials(*([p]*(MAX_FILES+1)))

    def test_safe_explicit_external_only_and_changed_after_selection(self):
        p=self.make("合同.txt","已确认文本")
        before=self.materials(p).entries[0]["digest"]
        p.write_text("不应进入请求的未审核资料")
        alias=self.inbox/"链接.txt"
        alias.symlink_to(p)
        docs=Materials([self.item(p,digest=before), self.item(alias),{"path":str(p)},
                        self.item(self.inbox/"gone.docx"),self.item(p,skip=True,skipReason="预检加密")],self.workspace)
        self.assertEqual([x["state"] for x in docs.entries],["failed"]*5)
        self.assertFalse(docs.docs)
        self.assertNotIn("未审核资料",docs.suffix)
        self.assertIn("预检加密",docs.suffix)
        self.assertTrue(evidence(p,before,0,"")["changed"])
        with self.assertRaisesRegex(ValueError,"未发送"):
            self.run_engine(dict(op="run",workspace=str(self.workspace),prompt="复核",
                                 attachments=[self.item(p,digest=before),self.item(self.make("ok.txt","ok"))]))

    def test_native_cache_is_ephemeral_and_bound_to_current_digest(self):
        src=self.make("a.rtf",b"mock1")
        def reader(raw,ext,meta):
            yield {"label":"正文","text":"实际内容"+raw.decode()}
        with patch("materials.native",side_effect=reader) as native:
            first=self.materials(src)
            second=self.materials(src,cache=first.export_cache())
            self.assertEqual(native.call_count,1)
            self.assertEqual(first.suffix,second.suffix)
            src.write_bytes(b"mock2")
            third=self.materials(src,cache=first.export_cache())
            self.assertEqual(native.call_count,2)
            self.assertNotEqual(first.suffix,third.suffix)

    def test_edited_selection_reuses_only_current_bytes(self):
        one=self.make("报价.rtf",b"one")
        two=self.make("条款.rtf",b"two")
        def reader(raw,ext,meta):
            yield {"label":"正文","text":raw.decode()}
        with patch("materials.native",side_effect=reader) as native:
            first=self.materials(one)
            both=self.materials(one,two,cache=first.export_cache())
            reduced=self.materials(two,cache=both.export_cache())
            self.assertEqual(native.call_count,2)
            self.assertNotIn("one",reduced.suffix)
            self.assertEqual(self.materials(cache=both.export_cache()).export_cache(),"")
            restored=self.materials(one,two,cache=reduced.export_cache())
            self.assertEqual(native.call_count,3)
            two.write_bytes(b"new")
            updated=self.materials(two,cache=restored.export_cache())
            self.assertEqual(native.call_count,4)
            self.assertIn("new",updated.suffix)
            two.write_bytes(b"two")
            self.materials(two,cache=updated.export_cache())
            self.assertEqual(native.call_count,5)

    def test_truncation_notes_and_verified_resume(self):
        p=self.make("long.txt","长"*(MAX_TEXT+40))
        info=self.materials(p).entries[0]
        self.assertTrue(info["incomplete"])
        self.assertEqual(info["state"],"partial")
        page=Materials([self.item(p,digest=info["digest"],offset=info["included"])],self.workspace)
        self.assertEqual(page.entries[0]["offset"],INPUT_LIMIT)
        self.assertTrue(page.entries[0]["notes"])

    def test_faults_are_per_file(self):
        broken=self.make("锁定.docx",b"\xd0\xcf\x11\xe0NotZip")
        blank=self.make("空白.txt"," ")
        binary=self.make("旧版.xls",b"\xd0\xcf\x11\xe0s")
        good=self.make("报价.csv","供应商,金额\n星原,123\n".encode("gb18030"))
        docs=self.materials(broken,blank,binary,good)
        self.assertEqual([x["state"] for x in docs.entries],["failed","failed","failed","ready"])
        self.assertIn("加密",docs.entries[0]["notes"][0])
        self.assertIn("星原",docs.suffix)
        self.assertIn("GB18030",docs.suffix)

    def test_docx_and_xlsx_safe_text_roundtrip(self):
        text='保留中文 和 & < >'
        doc=self.make("文稿.docx",render("ok.docx",body="第一段\n"+text))
        self.assertIn(text,extract(doc)[2])
        book=self.make("表格.xlsx",render("ok.xlsx",headers=["供应商","备注"],rows=[["星原","=2+3"],["华序",text]]))
        receipt=evidence(book,None,0,"星原")
        self.assertEqual(receipt["rows"][0]["cells"]["B2"],"=2+3")
        with ZipFile(book) as z:
            self.assertNotIn(b"<f>",z.read("xl/worksheets/sheet1.xml"))
        self.assertIn(text,extract(book)[2])
        self.assertEqual(cells(27),"AA")

    def test_csv_preserves_tab_newline_and_quoted_cell(self):
        src=self.make("说明.csv",render("ok.csv",headers=["甲","乙","丙"],rows=[['a\tb\nc,尾','', '=2+3']]))
        cells_=evidence(src,None,0,"")["rows"][1]["cells"]
        self.assertEqual(cells_["A2"],"a\tb\nc,尾")
        self.assertEqual(cells_["C2"],"'=2+3")
        self.assertNotIn("B2",cells_)

    def test_reject_unsafe_xml_and_formula_without_saved_value(self):
        raw=render("input.xlsx",headers=["字段"],rows=[["测试"]])
        def change(fn):
            sink=io.BytesIO()
            with ZipFile(io.BytesIO(raw)) as z, ZipFile(sink,"w") as out:
                for name in z.namelist():
                    body=z.read(name)
                    out.writestr(name,fn(body) if name=="xl/worksheets/sheet1.xml" else body)
            return sink.getvalue()
        bad=self.make("bad.xlsx",change(lambda data:b"<!DOCTYPE a>"+data))
        self.assertEqual(self.materials(bad).entries[0]["state"],"failed")
        formula=self.make("未计算.xlsx",change(lambda d:d.replace(b"</sheetData>",b'<row r="3"><c r="A3"><f>2+3</f></c></row></sheetData>')))
        self.assertTrue(self.materials(formula).entries[0]["incomplete"])


class DeliverableTests(Sandbox):
    def test_quote_locations_dedupe_and_eligibility(self):
        headers=["供应商","报价号","项目","总价（元）","税费","到货天数"]
        rows=[["星原","PX-6308","文件夹","11620","含税","5"]]
        book=self.make("08.xlsx",render("08.xlsx",headers,rows))
        source=[self.make("01.txt",quote("华序","PX-1","12230")),book,
                self.make("09.docx",render("09.docx",body=quote("启木","PX-9","10200","未说明"))),
                self.make("02.txt",quote("超期","PX-2","10600","含税","11天")),
                self.make("10.xlsx",book.read_bytes())]
        docs=self.materials(*source);attach_fields(docs)
        self.assertTrue(docs.entries[1]["fields"]["price"]["location"].endswith("!D2"))
        _, result=compare(docs,10,True)
        self.assertEqual([line[-1] for line in result],["符合","符合且最低","税费待核实","超出 10 天","重复第 2 份"])
        args,receipt,summary=local_table({"format":"逐份比价","taxIncluded":True,"maxDays":10},self.tools(docs),{})
        self.assertTrue(receipt["ok"])
        self.assertTrue((self.workspace/args["path"]).exists())
        self.assertIn("星原 11620",summary)
        with self.assertRaisesRegex(ValueError,"写入权限"):
            local_table({"format":"逐份比价"},self.tools(docs),{"tools":"readOnly"})
        with self.assertRaises(ValueError):
            local_table({"format":"逐份比价"},self.tools(docs),{"capabilities":{"denied":["export_materials"]}})

    def test_explicit_delivery_does_not_accept_unverified_claims(self):
        for kind,suffix in [("表格","xlsx"),("文稿","docx")]:
            request=dict(op="run",workspace=str(self.workspace),prompt="整理一份资料",
                        goal={"format":kind,"folder":"交付"}, checkpointID=str(uuid.uuid4()))
            with self.assertRaisesRegex(ValueError,"未核实"):
                self.run_engine(request,response="已做好交付/报告."+suffix)
        self.assertEqual(list(self.workspace.iterdir()),[])

    def test_office_receipt_requires_the_correct_folder_and_unchanged_bytes(self):
        from deliverables import validate_delivery
        goal=dict(format="表格",folder="成果")
        tools=self.tools()
        checks=tools.checkpoint_recorder=CheckpointRecorder(self.workspace,str(uuid.uuid4()))
        data=dict(headers=["序号","内容"],rows=[["1","保留"]])
        self.assertTrue(tools.call("export_result",dict(path="表格.xlsx",**data))["ok"])
        with self.assertRaisesRegex(ValueError,"未核实"):validate_delivery(goal,checks)
        self.assertTrue(tools.call("write_file",dict(path="成果/假的.xlsx",content="纯文本"))["ok"])
        with self.assertRaisesRegex(ValueError,"未核实"):validate_delivery(goal,checks)
        self.assertTrue(tools.call("export_result",dict(path="成果/有效.xlsx",**data))["ok"])
        self.assertEqual(validate_delivery(goal,checks),["成果/有效.xlsx"])
        actual=self.workspace/"成果/有效.xlsx"
        actual.write_bytes(render("edit.xlsx",["序号","内容"],[["1","人工修改"]]))
        with self.assertRaisesRegex(ValueError,"未核实"):validate_delivery(goal,checks)
        self.assertIn("人工修改",extract(actual)[2])

    def test_optional_day_limit_is_omitted_for_inventory_and_open_delivery(self):
        docs=self.materials(self.make("08.txt",quote()))
        for fmt in ["文件清单","逐份比价"]:
            args,receipt,_=local_table({"format":fmt},self.tools(docs),{})
            self.assertNotIn("max_days",args)
            self.assertTrue(receipt["ok"])
            self.assertTrue((self.workspace/args["path"]).exists())

    def test_unread_inconsistent_or_different_quote_prevents_global_minimum(self):
        valid=self.make("one.txt",quote())
        for n,body in enumerate(("",quote("第二家公司","PX-6308","8000"),quote("另一个","PX-9","12000")+"\n总价：3100\n")):
            docs=self.materials(valid,self.make(f"other{n}.txt",body))
            _,result=compare(docs,10,True)
            self.assertNotIn("符合且最低",[r[-1] for r in result])
            self.assertEqual(len(result),2)

    def test_price_requires_valid_grouping_and_repeated_values_stay_ambiguous(self):
        for value in ("1,2", "1 2 3", "1元2", "1,23.0", "00", "0012", "1，2", "=8+5"):
            with self.subTest(value=value):
                docs=self.materials(self.make("bad.txt",quote(price=value)))
                _,rows=compare(docs,10,True)
                self.assertNotIn("最低",rows[0][-1])
                self.assertEqual(rows[0][3],value)
        for value in ("￥ 11,620.00 元","¥11620.00","11，620.00"):
            docs=self.materials(self.make("ok.txt",quote(price=value)))
            _,rows=compare(docs,10,True)
            self.assertEqual((rows[0][3],rows[0][-1]),("11620.00","符合且最低"))
        docs=self.materials(self.make("repeat.txt",quote()+"总价：5700\n总价：11620\n"))
        attach_fields(docs)
        self.assertTrue(docs.entries[0]["fields"]["price"].get("ambiguous"))
        self.assertNotIn("最低",compare(docs,10,True)[1][0][-1])

    def test_low_confidence_candidate_and_same_id_different_data_are_unresolved(self):
        good=self.make("base.txt",quote())
        src=self.make("image.png",b"image")
        def reader(raw,ext,meta):
            meta["ocr"]=True
            return [dict(label="图像第 1 行",text=quote("另一家","PX-102","9800"),review=True)]
        with patch("materials.native",side_effect=reader):
            docs=self.materials(good,src)
        self.assertNotIn("符合且最低",[r[-1] for r in compare(docs,10,True)[1]])
        self.assertIn("原图",compare(docs,10,True)[1][1][-1])
        docs=self.materials(good,self.make("bad.txt",quote(price="3000")),self.make("old.txt",quote()+"\n"))
        statuses=[r[-1] for r in compare(docs,10,True)[1]]
        self.assertTrue(all("同号" in value for value in statuses),statuses)

    def test_hidden_column_is_not_exported_and_does_not_earn_a_complete_status(self):
        raw=render("columns.xlsx",["供应商","报价号","内部"],[["甲","PX-01","HIDDEN_INTERNAL_FIELD"]])
        dest=io.BytesIO()
        with ZipFile(io.BytesIO(raw)) as src, ZipFile(dest,"w") as out:
            for path in src.namelist():
                out.writestr(path,src.read(path).replace(b'<col min="3"',b'<col hidden="1" min="3"'))
        data=self.materials(self.make("columns.xlsx",dest.getvalue()))
        self.assertNotIn("HIDDEN_INTERNAL_FIELD",data.suffix)
        self.assertTrue(data.entries[0]["incomplete"])
        self.assertIn("隐藏列",data.suffix)

    def test_single_cell_revision_preserves_manual_edits_and_previous_file(self):
        original=render("原件.xlsx",["名字","价格"],[["华序","15"],["星原","20"]])
        target=self.make("原件.xlsx",original,self.workspace)
        target.write_bytes(revised_bytes(original,target,"A2","华序","人工修改"))
        edited=target.read_bytes()
        query=dict(path=target.name,digest=sha(edited),location="B3",original="20",new="22")
        result=save_edition(self.workspace,query)
        self.assertEqual(target.read_bytes(),edited)
        revision=self.workspace/result["path"]
        body=extract(revision)[2]
        self.assertIn("人工修改",body)
        self.assertIn("B3=22",body)
        self.assertIn("B3=20",extract(target)[2])
        with self.assertRaisesRegex(ValueError,"变化"):
            save_edition(self.workspace,{**query,"digest":sha(original)})
        with self.assertRaises(ValueError): save_edition(self.workspace,{**query,"path":"../inbox/out.xlsx"})

    def test_word_and_plain_text_unique_change(self):
        txt=self.make("a.md","标题\n正文\n",self.workspace)
        doc=self.make("a.docx",render("a.docx",body="正文\n第二段"),self.workspace)
        for p in txt,doc:
            payload=dict(path=p.name,digest=sha(p.read_bytes()),original="正文",new="新版 & 细节")
            revised=self.workspace/save_edition(self.workspace,payload)["path"]
            self.assertIn("新版 & 细节",extract(revised)[2])
            self.assertIn("正文",extract(p)[2])
        with self.assertRaisesRegex(ValueError,"不唯一"):
            revised_bytes(b"two two",txt,"","two","new")

    def test_readonly_attachments_cannot_be_overwritten_by_tools(self):
        file=self.make("input.txt","旧内容",self.workspace)
        tools=self.tools(self.materials(file))
        result=tools.call("edit_file",dict(path=file.name,old="旧内容",new="新内容"))
        self.assertFalse(result["ok"])
        self.assertIn("只读原件",result["error"])
        self.assertEqual(file.read_text(),"旧内容")

    def test_one_file_undo_checks_current_version_and_preserves_other_changes(self):
        a=self.make("a.txt","a",self.workspace)
        b=self.make("b.txt","b",self.workspace)
        tools=self.tools()
        key=str(uuid.uuid4())
        tools.checkpoint_recorder=CheckpointRecorder(self.workspace,key)
        for p in a,b:
            result=tools.call("edit_file",dict(path=p.name,old=p.stem,new=p.stem+"1"))
            self.assertTrue(result["ok"],result)
        a.write_text("manual")
        receipt=review_change(self.workspace,key,a.name)
        self.assertTrue(receipt["changed"])
        self.assertIn("manual",receipt["diff"])
        a.write_text("manual-2")
        with self.assertRaises(ValueError):
            restore_checkpoint(self.workspace,key,selected=[a.name],confirmations={a.name:receipt["confirmation"]})
        self.assertEqual(a.read_text(),"manual-2")
        paths,_=restore_checkpoint(self.workspace,key,selected=[b.name])
        self.assertEqual(paths,[b.name])
        self.assertEqual(a.read_text(),"manual-2")
        self.assertEqual(b.read_text(),"b")

    def test_named_review_has_only_selected_input_and_no_history_or_side_effect(self):
        secret="HISTORY_ONLY_XYZ"
        file=self.make("08.txt",quote())
        group=dict(members=[dict(id="a",name="主持人",role="主持"),dict(id="r",name="评审员",role="核对")],
                   mode="smart",workspaceTools=True,context=[secret],memberContext={"r":[secret]})
        request=dict(op="run",workspace=str(self.workspace),prompt="@评审员 只复核这一份，不做其他操作。",group=group,
                     groupHistory=[{"text":secret}],materialReview=True,attachments=[self.item(file)],nativeMacControl=True,
                     goal={"format":"文件清单"},verificationGate={"enabled":True,"command":"no_such_tool"})
        with patch("extension_tools.Registry.rows",side_effect=AssertionError("不得枚举无关工作区 Skill")):
            calls,events=self.run_engine(request)
        self.assertTrue(calls)
        self.assertEqual([e["member"] for e in events if e["kind"]=="reply"],["r"])
        exported=json.dumps(calls,ensure_ascii=False)
        self.assertNotIn(secret,exported)
        self.assertIn("PX-6308",exported)
        for call in calls:
            names={x["function"]["name"] for x in call.get("tools",[])}
            self.assertLessEqual(names,{"read_material","update_plan"})
        self.assertEqual(list(self.workspace.iterdir()),[])


class MemberTests(Sandbox):
    def test_profile_scope_and_siblings_are_separate(self):
        private=self.make("private/a.txt","不显示",self.workspace)
        public=self.make("public/b.txt","可读",self.workspace)
        base=self.tools()
        cfg={"capabilities":{"mode":"background","folders":[str(public.parent)],
                             "apps":["org.example.Test"],"denied":["edit_file","web_page"]}}
        person=member_tools(base,cfg)
        self.assertNotIn("run_command",person.definitions)
        self.assertNotIn("edit_file",person.definitions)
        self.assertIn("edit_file",base.definitions)
        self.assertTrue(person.call("read_file",dict(path="public/b.txt"))["ok"])
        self.assertFalse(person.call("read_file",dict(path="private/a.txt"))["ok"])
        (public.parent/"linked.txt").symlink_to(private)
        self.assertFalse(person.call("read_file",dict(path="public/linked.txt"))["ok"])
        self.assertTrue(base.call("read_file",dict(path="private/a.txt"))["ok"])
        with patch("local_tools.app_status",return_value={"running":True,"bundle_id":"org.example.Denied"}):
            with self.assertRaisesRegex(ValueError,"未获"): person.mac_ui("Test","inspect")
        with patch("local_tools.app_status",return_value={"running":True,"bundle_id":"org.example.Test"}):
            for action in ["key","focus","press","click","scroll_down"]:
                with self.assertRaisesRegex(ValueError,"后台"): person.mac_ui("Test",action)
        with self.assertRaises(ValueError): get_caps({"capabilities":{"folders":["./wrong"]}})

    def test_index_opt_in_stale_and_clear(self):
        file=self.make("子文件夹/报价.txt","星原 PX-6308 含税 11620")
        self.make(".隐藏.txt","星原")
        (self.inbox/"链接.txt").symlink_to(file)
        self.assertEqual(search([self.inbox],self.support,"星原")["missing"],1)
        first=refresh_index(self.inbox,self.support)
        self.assertEqual((first["updated"],first["count"]),(1,1))
        self.assertEqual(refresh_index(self.inbox,self.support)["updated"],0)
        hit=search([self.inbox],self.support,"PX-6308")["matches"][0]
        self.assertEqual(hit["file"],"子文件夹/报价.txt")
        self.assertIn("11620",hit["text"])
        file.write_text("不同内容，不再显示")
        result=search([self.inbox],self.support,"星原")
        self.assertEqual(result["stale"],1)
        self.assertFalse(result["matches"])
        self.assertEqual(refresh_index(self.inbox,self.support)["updated"],1)
        refresh_index(self.inbox,self.support,clear=True)
        self.assertTrue(file.exists())
        self.assertEqual(search([self.inbox],self.support,"内容")["missing"],1)

    def test_library_cloud_requires_opt_in(self):
        tools=self.tools()
        cfg={"libraries":[str(self.inbox)]}
        for model,consent,want in [("local",False,True),("codex",False,False),("openai",False,False),
                                   ("compatible",False,False),("codex",True,True)]:
            actor=member_tools(tools,{"provider":model,"capabilities":{**cfg,"cloudLibrary":consent}})
            self.assertEqual("search_library" in actor.definitions,want)
        self.assertNotIn("search_library",tools.definitions)

    def test_skill_pinning_and_disabling(self):
        tools=self.tools()
        tools.skills={"alpha":{"id":"a","name":"甲","body":"测试流程甲"},"bravo":{"id":"b","name":"乙","body":"测试流程乙"}}
        actor=member_tools(tools,{"capabilities":{"disabledSkills":["b"],"pinnedSkills":["a"]}})
        guidance=actor.guidance("$bravo")
        self.assertIn("测试流程甲",guidance)
        self.assertNotIn("测试流程乙",guidance)
        self.assertEqual(set(tools.skills),{"alpha","bravo"})

    def test_mcp_schema_diagnostic_and_revocation_using_real_local_server(self):
        from extensions import Registry
        reg=Registry()
        for key in ["builtin-clock","builtin-clock:m:本机时钟"]:
            reg.change(dict(action="toggle",id=key,enabled=True))
        base=self.tools()
        alias=next(iter(base.servers))
        server=base.servers[alias][0]["id"]
        receipt=diagnostics({},self.workspace,server=server)
        self.assertTrue(any("MCP 已连接" in item for item in receipt["tests"]),receipt)
        self.assertIn(alias,receipt["offered"])
        restricted={"capabilities":{"disabledMCP":[server]}}
        scoped=member_tools(base,restricted)
        self.assertNotIn(alias,scoped.definitions)
        self.assertNotIn(alias,scoped.servers)
        self.assertTrue(any("跳过连接" in item for item in diagnostics(restricted,self.workspace,server=server)["tests"]))
        self.assertEqual(diagnostics({"tools":"off"},self.workspace)["offered"],[])
        self.assertEqual(diagnostics({},self.workspace,False)["offered"],[])

    def test_individual_and_team_budgets(self):
        class Model:
            def chat(self):
                self.on_usage({"prompt_tokens":17,"completion_tokens":5})
                return {"role":"assistant","content":"ok"}
        main=TurnBudget({"maxCalls":5})
        main.members={"a":TurnBudget({"maxCalls":1}),"b":TurnBudget({"maxTokens":20})}
        a=main.bind(Model(),"a");b=main.bind(Model(),"b")
        a.chat()
        with self.assertRaisesRegex(AgentError,"模型调用上限"): a.chat()
        b.chat()
        with self.assertRaisesRegex(AgentError,"Token 上限"): b.chat()
        self.assertEqual(main.calls,2)
        self.assertEqual(main.tokens,44)
        direct=bounded_model(Model(),{"budget":{"maxCalls":1}})
        direct.chat()
        with self.assertRaises(AgentError): direct.chat()
        budget=TurnBudget({"seconds":3})
        with patch("team_runtime.time.monotonic",return_value=budget.deadline+1):
            with self.assertRaises(AgentError): budget.claim()

    def test_browser_no_invalid_submission_or_urls(self):
        tools=self.tools()
        requests=[]
        tools.web_reader=lambda req: requests.append(req) or {"verified":True}
        for invalid in ["javascript:alert(1)","file:///tmp/example.html","http://example.com",
                        "https://a:b@localhost/","https://not a valid url"]:
            with self.assertRaises(ValueError): web_page(tools,"open",url=invalid)
        with self.assertRaises(ValueError): web_page(tools,"fill",element="id",text="a"*2049)
        with self.assertRaises(ValueError): web_page(tools,"follow",element="a;b")
        self.assertFalse(requests)
        self.assertTrue(web_page(tools,"open",url="https://example.org")["verified"])
        self.assertEqual(len(requests),1)


class RoutineTests(Sandbox):
    def request(self):
        return dict(op="run",checkpointID=str(uuid.uuid4()),workspace=str(self.workspace),
                    prompt="请根据所选资料生成一份汇总",settings={"provider":"local","tools":"inherit"},
                    routine=dict(id=str(uuid.uuid4()),workspace=str(self.workspace),workspaceID=identity(self.workspace)))

    def test_scan_top_level_stable_and_changed_same_name(self):
        now=time.time()
        src=self.make("08.txt","第一版")
        self.make("nested/sub.txt","不可见")
        self.make("~$doc.docx","暂存")
        self.make("x.bin",b"invalid")
        self.make(".env","忽略")
        (self.inbox/"linked.txt").symlink_to(src)
        report=scan_folder(self.inbox,now=now)
        self.assertEqual((report["delayed"],report["skipped"]),(1,1))
        baseline=scan_folder(self.inbox,baseline=True)
        self.assertEqual(len(baseline["files"]),1)
        old=baseline["files"][0]
        self.assertEqual(old["digest"],sha(src.read_bytes()))
        src.write_text("第二版")
        report=scan_folder(self.inbox,prior={src.name:old},now=time.time()+4)
        self.assertNotEqual(old["digest"],report["files"][0]["digest"])
        self.inbox.rename(self.home/"renamed")
        self.inbox.mkdir()
        with self.assertRaisesRegex(ValueError,"被替换"): scan_folder(self.inbox,expected=baseline["folderID"])

    def test_automatic_execution_never_inherits_other_conversation_content(self):
        req=self.request()
        spec=dict(provider="local",capabilities={"libraries":[str(self.inbox)]})
        req.update(settings=spec,context=["HISTORY_FROM_DRAFT"],nativeMacControl=True,chatDirectory={"secret":"HISTORY_FROM_DRAFT"},
                   history=[{"role":"user","content":"HISTORY_FROM_DRAFT"}],verificationGate={"enabled":True,"command":"blocked"})
        safe=unattended_request(req)
        self.assertNotIn("HISTORY_FROM_DRAFT",json.dumps(safe))
        self.assertIsNone(safe["verificationGate"])
        self.assertEqual(safe["settings"]["capabilities"]["libraries"],[])
        self.assertEqual(req["settings"],spec)
        with patch("extension_tools.Registry.rows",side_effect=AssertionError("自动任务不得枚举插件")):
            calls,events=self.run_engine(req)
        self.assertTrue(calls)
        self.assertNotIn("HISTORY_FROM_DRAFT",json.dumps(calls))
        for call in calls:
            self.assertLessEqual({t["function"]["name"] for t in call.get("tools",[])},{"update_plan"})
        self.assertNotIn("approval",[e["kind"] for e in events])

    def test_rejects_cloud_context_and_forged_folder(self):
        for model in ["codex","openai","compatible"]:
            req=self.request()
            req["settings"]={"provider":model,"model":"test"}
            with self.assertRaisesRegex(ValueError,"本机"): unattended_request(req)
        req=self.request()
        req["routine"]["workspaceID"]="other"
        with self.assertRaisesRegex(ValueError,"替换"): unattended_request(req)
        req=self.request()
        external=self.make("outside.txt","不允许",self.home)
        req["attachments"]=[self.item(external,digest=sha(external.read_bytes()))]
        with self.assertRaises(ValueError): unattended_request(req)
        req["routine"].update(folder=str(self.inbox),folderID=identity(self.inbox))
        with self.assertRaisesRegex(ValueError,"不符"): unattended_request(req)

    def test_no_tools_escape_output_directory_or_overwrite(self):
        req=self.request()
        req["routine"]["allowNewFiles"]=True
        spec=unattended_request(req)["routine"]
        actor=self.tools()
        restrict_routine(actor,spec)
        self.assertLessEqual(set(actor.definitions),{"export_result","write_file","export_materials","read_material"})
        for path in ("../outside.txt","/tmp/not-authorized.txt","setup.sh",".env","program.app"):
            self.assertFalse(actor.call("write_file",dict(path=path,content="blocked"))["ok"])
        for name in ("run_command","edit_file","mac_app","mac_ui","load_skill","read_file","web_page"):
            self.assertFalse(actor.call(name,{})["ok"])
        args=dict(path="client-request/ok.md",content="only this")
        result=actor.call("write_file",args)
        self.assertTrue(result["ok"],result)
        self.assertEqual(self.workspace/result["path"],self.workspace/spec["output"]/"ok.md")
        self.assertFalse(actor.call("write_file",args)["ok"])
        with self.assertRaisesRegex(ValueError,"已存在"): unattended_request(req)

    def test_folder_pipeline_writes_actual_new_workbook_and_checks_source(self):
        req=self.request()
        p=self.make("资料.txt",quote())
        digest=sha(p.read_bytes())
        req.update(attachments=[self.item(p,digest=digest)],goal={"format":"逐份比价","maxDays":10,"taxIncluded":True})
        req["routine"].update(allowNewFiles=True,folder=str(self.inbox),folderID=identity(self.inbox))
        second=copy.deepcopy(req)
        calls,events=self.run_engine(req)
        final=next(e for e in events if e["kind"]=="resultInfo")
        self.assertEqual(final["materials"][0]["assessment"],"符合且最低")
        self.assertFalse(final["materials"][0]["inspect"])
        self.assertTrue(calls)
        self.assertIn("resultInfo",[e["kind"] for e in events])
        output=list(self.workspace.glob("自动化成果/*/*/*.xlsx"))
        self.assertEqual(len(output),1)
        self.assertIn("符合且最低",extract(output[0])[2])
        self.assertEqual(sha(p.read_bytes()),digest)
        second["checkpointID"]=str(uuid.uuid4())
        p.write_text("内容变化")
        with self.assertRaisesRegex(ValueError,"未发送"): self.run_engine(second)
        self.assertEqual(len(list(self.workspace.glob("自动化成果/*/*/*.xlsx"))),1)

    def test_offline_is_identified_before_any_write(self):
        emitted=[]
        with patch("desktop.bridge.LocalModel",side_effect=AgentError("offline")),patch("desktop.bridge.emit",lambda kind,**kw:emitted.append(kind)):
            run_request(self.request())
        self.assertEqual(emitted,["routineOffline"])
        self.assertEqual(list(self.workspace.iterdir()),[])


if __name__ == "__main__":
    unittest.main()
