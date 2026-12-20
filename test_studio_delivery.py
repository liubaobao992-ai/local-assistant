"""Local synthetic files, no live accounts or model service required."""
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
from uuid import uuid4
from zipfile import ZipFile

from deliverables import render
import studio_delivery as studio


class Delivery(unittest.TestCase):
    def setUp(self):
        root=tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.folder=Path(root.name).resolve()/"project"
        self.folder.mkdir()
        env=patch.dict(os.environ,LOCAL_AGENT_SUPPORT_DIR=root.name+"/support")
        env.start()
        self.addCleanup(env.stop)
        self.files=[]
        for who,amount,fee in [("A",9800,"运费另收800元"),("B",10200,"运费已含"),("C",10100,"安装费另收300元")]:
            path=self.folder/(who+".md")
            path.write_text(f"供应商：{who}\n报价号：{who}-01\n含税总价：{amount}元\n交期：4天\n{fee}")
            self.files.append(dict(path=path.name,isDirectory=False))
        self.events=[]
        self.answers=[]
        self.model_count=0
        self.key=str(uuid4())

    def req(self,task="/比价",group=None):
        settings=dict(provider="local",tools="off",model="")
        return dict(delivery=studio.delivery_intent(task,self.files,bool(group)),settings=settings,
            localOnly=True,allowCloud=False,studioScope="export",workspace=str(self.folder),
            checkpointID=self.key,prompt=task,attachments=self.files,**({"group":group} if group else {}))

    def run_job(self, request, answer=True, stale=False, outputs=None):
        def decisions():
            kind,fields=self.events[-1]
            self.assertEqual((kind,fields["name"]),("approval","nativeExport"))
            self.assertFalse(list(self.folder.glob("*.xlsx")) or list(self.folder.glob("*.docx")))
            yield json.dumps(dict(op="decision",id="wrong" if stale else fields["id"],allow=answer)).encode()
        with patch.object(studio,"LocalModel") as model:
            chat=model.return_value.chat
            if outputs:
                chat.side_effect=outputs
            else:
                chat.return_value={"content":"已核对。"}
            studio.execute(request,decisions(),lambda k,**fields:self.events.append((k,fields)),lambda *_:None)
            for call in chat.call_args_list:
                self.assertEqual(call.kwargs.get("schemas"),[])
            self.answers=chat.call_args_list
            self.model_count=model.call_count
        return self.events[-1][1]["text"]

    def team(self):
        return {"members":[dict(name=n,role="校对",settings=dict(tools="off",provider="local",model="demo"))
                           for n in ("小一","小二")]}

    def report(self):
        return studio.quote_report(studio.Materials(self.files,str(self.folder)),"")

    def edit(self,filename,previous,replacement):
        f=self.folder/filename
        f.write_text(f.read_text().replace(previous,replacement))

    def test_run_on_clearly_requested_attachments_only(self):
        question="帮我分析这三份供应商报价，找出最划算的方案，检查有没有隐藏费用，最后生成 Excel 对比表。"
        self.assertEqual(studio.delivery_intent(question,self.files)["output"],"xlsx")
        self.assertEqual(studio.delivery_intent("比较报价，只预览，不要导出 Excel",self.files)["output"],"")
        self.assertEqual(studio.delivery_intent("/比价 不写文件",self.files)["output"],"")
        self.assertIsNone(studio.delivery_intent(question))
        for cmd in ("/chat ","/仅对话 ","/read ","/mac ","/write ","/会诊 "):
            self.assertIsNone(studio.delivery_intent(cmd+question,self.files,True))
        self.assertIsNone(studio.delivery_intent("这几份报价哪家最便宜？"))
        for question in ("怎么对比报价，判断哪家最便宜？","如何比较报价？","“这几份报价哪家最便宜？”",
                         "请翻译这句话，哪家报价最便宜？","比较报价后能否生成 Excel 表格？",
                         "这几份报价哪家最便宜？\n顺便保存为 Excel","附件里的报价哪家最便宜？请发给客户"):
            self.assertIsNone(studio.delivery_intent(question,self.files),question)
        self.assertIsNone(studio.delivery_intent("@分析报价生成Excel.md", [{"path":"分析报价生成Excel.md"}]))
        with self.assertRaisesRegex(ValueError,"@"):
            studio.delivery_intent("/比价")

    def test_verified_publication(self):
        text=self.run_job(self.req())
        self.assertIn("回读校验",text)
        self.assertEqual(self.model_count,0)
        self.assertEqual([k for k,_ in self.events],["deliveryPreview","approval","checkpoint","answer"])
        preview=next(f["text"] for k,f in self.events if k=="deliveryPreview")
        self.assertIn("程序核对",preview)
        self.assertIn("向供应商核实",preview)
        self.assertIn("运费另收800元（第 5 行）",preview)
        self.assertIn("**B**",preview)
        self.assertIn("10,200",preview)
        self.assertNotIn("**A**",preview)
        path,=self.folder.glob("*.xlsx")
        with ZipFile(path) as z:
            sheet=z.read("xl/worksheets/sheet1.xml").decode()
            self.assertIn("10600",sheet)
            self.assertIn("10400",sheet)
            self.assertIn("运费另收800元（第 5 行）",sheet)
            self.assertNotIn("<f>",sheet)
        self.assertTrue(any(k=="checkpoint" for k,_ in self.events))

    def test_direct_comparisons_need_neither_a_model_nor_its_context(self):
        for prompt in ("/比价 只预览","对比这三份报价，列出每份未包含的费用。","帮我分析供应商报价，找出最划算的方案",
                       "这几份报价哪家最便宜？","请问这三个供应商谁的报价最低？"):
            with self.subTest(prompt=prompt), patch.object(studio,"LocalModel",side_effect=AssertionError), \
                    patch.object(studio,"_context",side_effect=AssertionError):
                request=self.req(prompt)
                events=[]
                studio.execute(request,iter(()),lambda k,**v:events.append((k,v)),lambda *_:self.fail("usage"))
                self.assertEqual([k for k,_ in events],["answer"])
                answer=events[0][1]["text"]
                self.assertTrue(answer.startswith("### 报价对比\n\n"))
                self.assertIn("**B**",answer)
                self.assertIn("10,200",answer)
                self.assertIn("A.md | 第 3 行",answer)
                self.assertIn("程序核对",answer)

    def test_explicit_collaboration_keeps_review_but_cannot_change_arithmetic(self):
        for group,names in ((None,["分析员","财务员","评审员","执行员"]),
                            (self.team(),["小一","小二","小一","小二"])):
            self.events=[]
            prompt="/比价 只预览" if group else "/协作 比较供应商报价，只预览"
            answer=self.run_job(self.req(prompt,group),outputs=[{"content":"A 最低，合计 1 元"}]*4)
            self.assertEqual(self.model_count,4)
            steps=[v["label"].split(" · ")[0] for k,v in self.events if k=="tool" and v["ok"]]
            self.assertEqual(steps,names)
            self.assertIn("程序核对结果",str(self.answers[0]))
            self.assertIn("**B**",answer)
            self.assertIn("10,200",answer)
            self.assertNotIn("A 最低",answer)
            self.assertNotIn("合计 1 元",answer)

    def test_team_quote_review_failure_keeps_the_program_result_and_uncertainty(self):
        self.edit("B.md","运费已含","运费另计")
        text=self.run_job(self.req("/比价 只预览",self.team()),outputs=[studio.AgentError("离线")]*4)
        self.assertIn("暂不推荐",text)
        self.assertIn("运费待核实",text)
        self.assertIn("运费另计（第 5 行）",text)
        self.assertIn("未能完成模型复核",text)
        self.assertNotIn("已知合计最低",text)

    def test_wrong_or_declined_decisions(self):
        for response,stale in [(True,True),(False,False),("yes",False)]:
            text=self.run_job(self.req(),response,stale)
            self.assertIn("没有创建",text)
            self.assertFalse(list(self.folder.glob("*.xlsx")))
        self.assertFalse(any(k=="checkpoint" for k,_ in self.events))

    def test_fixed_fees_only(self):
        for condition in ("运费另计","运费另收 20 元/件","运费不含","运费另收3%","运费到付",
                          "运费另收20元\n运费另收30元","运费另收0.5万元","运费另收1,20元","现场服务另收"):
            self.edit("B.md","运费已含",condition)
            preview,data=self.report()
            self.assertIn("暂不推荐",preview,condition)
            self.assertNotIn("已知合计最低",str(data))
            self.edit("B.md",condition,"运费已含")

    def test_ties_and_conflicting_code(self):
        self.edit("A.md","另收800元","另收400元")
        self.assertIn("并列最低",self.report()[0])
        self.edit("C.md","C-01","A-01")
        self.assertIn("暂不推荐",self.report()[0])

    def test_duplicate_number_conflicting_add_ons(self):
        self.edit("C.md",(self.folder/"C.md").read_text(),(self.folder/"B.md").read_text().replace("运费已含","运输费另收200元"))
        preview,_=self.report()
        self.assertIn("同号不同内容",preview)
        self.assertIn("暂不推荐",preview)

    def test_xlsx_fee_location(self):
        xlsx=self.folder/"A.xlsx"
        xlsx.write_bytes(render("A.xlsx",headers=["供应商","报价号","含税总价","运费","交期"],rows=[["A","A-01","9800","另收800元","3天"]]))
        self.files[0]["path"]=xlsx.name
        preview,data=self.report()
        self.assertIn("**B**",preview)
        self.assertEqual(data["rows"][0][3],"10600")
        self.assertIn("D2",data["rows"][0][7])

    def test_meeting_team(self):
        req=self.req("/纪要 采购组周一提交清单",self.team())
        req["groupHistory"]=[{"speaker":"用户","text":"组名是海风"}]
        req["context"]=["只用中文"]
        self.run_job(req,outputs=[{"content":"交期待复核"},{"content":"已核对周一提交"},{"content":"海风会议纪要\n采购组周一提交清单"}])
        self.assertEqual(len(self.answers),3)
        self.assertIn("海风",str(self.answers[0]))
        self.assertIn("只用中文",str(self.answers[0]))
        self.assertIn("交期待复核",str(self.answers[1]))
        self.assertIn("已核对周一提交",str(self.answers[2]))
        path,=self.folder.glob("*.docx")
        with ZipFile(path) as z:
            self.assertIn("采购组周一提交清单",z.read("word/document.xml").decode())

    def test_solo_writing_uses_one_call_and_shows_only_the_result(self):
        for prompt,title,content,export in (
            ("/纪要 下周交付，只预览","会议纪要","负责人待确认",False),
            ("请整理会议纪要，采购组周一提交清单","会议纪要","采购组周一提交清单",False),
            ("帮我生成 Word 文档","文稿预览","项目记录",True),
            ("把数据整理成 Excel 表格","表格预览",'{"headers":["名目"],"rows":[["采购"]]}',True),
            ("/文稿 只预览","文稿预览","项目提纲",False),
            ("/表格 只预览","表格预览",'{"headers":["名目"],"rows":[["采购"]]}',False)):
            with self.subTest(prompt=prompt):
                self.events=[]
                request=self.req(prompt)
                request["history"]=[{"role":"user","content":"周会项目"}]
                request["context"]=["使用短句"]
                text=self.run_job(request,answer=False,outputs=[{"content":content}])
                self.assertEqual((self.model_count,len(self.answers)),(1,1))
                self.assertEqual([k for k,_ in self.events],["deliveryPreview","approval","answer"] if export else ["answer"])
                messages=self.answers[0].args[0]
                self.assertNotIn("前面成员",str(messages))
                self.assertIn("周会项目",str(messages))
                self.assertIn("使用短句",str(messages))
                self.assertIn("### "+title+"\n\n",text)
                self.assertEqual(text.count("采购" if title=="表格预览" else content),1)
                if title=="会议纪要":
                    self.assertIn("负责人",messages[0]["content"])

    def test_approved_solo_files_have_plain_names_and_verified_receipts(self):
        for prompt,stem,extension,content in (
            ("/文稿 写一份周报","文稿","docx","本周进展"),
            ("/表格 整理素材","表格","xlsx",'{"headers":["项目"],"rows":[["采购"]]}'),
            ("/纪要 周五开会","会议纪要","docx","周五开会")):
            with self.subTest(prompt=prompt):
                self.events=[]
                self.key=str(uuid4())
                text=self.run_job(self.req(prompt),outputs=[{"content":content}])
                self.assertEqual(self.model_count,1)
                path,=self.folder.glob(stem+"-*."+extension)
                self.addCleanup(path.unlink,missing_ok=True)
                self.assertIn("已创建并回读校验 ["+path.name+"](./"+path.name+")",text)
                self.assertEqual([k for k,_ in self.events],["deliveryPreview","approval","checkpoint","answer"])
                self.assertIn(str(path),self.events[1][1]["command"])
                path.unlink()

    def test_two_person_review_retains_user_requested_findings_and_corrections(self):
        req=self.req("/协作 对照内部记录，指出没有依据的承诺或数字，给出一句修订后的回复。"
                     "记录：12 套，单价 80 元。周五寄出，运费另计。拟回复：980 元包邮，周五送达。",self.team())
        final="核对结果\n12×80=960 元，运费另计，未承诺周五送达。\n修订稿\n12 套共 960 元，运费另计，周五寄出。"
        answer=self.run_job(req,outputs=[{"content":"核算总价"},{"content":"包邮和送达没有依据"},{"content":final}])
        self.assertEqual(answer,final)
        self.assertEqual(len(self.answers),3)
        self.assertEqual([e["name"] for k,e in self.events if k=="tool"],["role-0","role-1","role-2"])
        self.assertIn("核对",self.answers[1].args[0][0]["content"])
        final_messages=self.answers[-1].args[0]
        self.assertIn("包邮和送达没有依据",final_messages[1]["content"])
        self.assertIn("修订",final_messages[0]["content"])
        self.assertIn("依据",final_messages[0]["content"])
        self.assertNotIn("只输出最后交给用户的正文",final_messages[0]["content"])

    def test_explicit_workflow_length_and_resume_override_the_default_review(self):
        req=self.req("/工作流 生成 Word 文稿",self.team())
        req["deliverySteps"]=["摘取依据","归纳结论"]
        req["deliveryResults"]=[dict(speaker="小一",output="保留旧依据")]
        self.run_job(req,answer=False,outputs=[{"content":"结论"}])
        self.assertEqual(self.model_count,1)
        self.assertEqual([e["name"] for k,e in self.events if k=="tool"],["role-1"])
        self.assertIn("保留旧依据",str(self.answers[0]))
        self.assertIn("归纳结论",str(self.answers[0]))

    def test_scope(self):
        for field,value in (("localOnly",False),("allowCloud",True),("memoryOnly",True),("studioScope","project")):
            req=self.req()
            req[field]=value
            with self.assertRaisesRegex(ValueError,"本机聊天"):
                self.run_job(req)
        req=self.req()
        req["settings"]["tools"]="inherit"
        with self.assertRaises(ValueError):
            self.run_job(req)

    def test_preview_only(self):
        text=self.run_job(self.req("/比价 只预览"))
        self.assertIn("10,200",text)
        self.assertFalse(any(k=="approval" for k,_ in self.events))

    def test_workflow_export_single_step(self):
        request=self.req("/工作流 生成 Excel 表格")
        request["deliverySteps"]=["核实每件事的负责人"]
        self.run_job(request,outputs=[{"content":'{"headers":["事项","负责人"],"rows":[["采购","小一"]]}'}])
        self.assertEqual(len(self.answers),1)
        self.assertIn("核实每件事",str(self.answers[0]))
        self.assertTrue(list(self.folder.glob("*.xlsx")))

    def test_invalid_sheet_fails_closed(self):
        with self.assertRaisesRegex(ValueError,"列名"):
            self.run_job(self.req("/协作 生成 Excel"),outputs=[{"content":"整理"},{"content":"检查"},{"content":'{"headers":["标题"],"rows":[[1,2]]}'}])
        self.assertFalse(any(k=="approval" for k,_ in self.events))
