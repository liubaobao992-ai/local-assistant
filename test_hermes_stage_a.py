"""Stage A integration checks. All documents, receipts and servers are ephemeral."""
import hashlib
from http.server import BaseHTTPRequestHandler, HTTPServer
import json
import os
from pathlib import Path
import stat
import sys
import tempfile
import threading
import time
import unittest
from unittest.mock import Mock, patch

from agent import AgentError, LOCAL_ENDPOINTS, LocalModel, Session
from deliverables import render
from desktop import bridge
from execution_evidence import ExecutionEvidenceTracker, claims_unverified_execution
from extension_tools import ExtensionTools
from group_chat import recent_transcript
from hermes_context import (MARKER, SPILL_LIMIT, ToolContext, compact_context,
                            compact_tool_messages, context_overflow)
from local_tools import OUTPUT_BYTES, Tools
from materials import INPUT_LIMIT, Materials, extract
from mcp_client import Client
from tool_catalog import function


def call(name, cid="1", **args):
    return {"tool_calls": [{"id": cid, "type": "function", "function": {"name": name, "arguments": args}}]}


def selected(path, **extra):
    return dict(path=str(path), userSelected=True, **extra)


def wire(value):
    return json.dumps(value, ensure_ascii=False).encode()


def pairs(n, size=1500):
    return [dict(role=role, content=f"{i} " + ("甲" * size if role == "user" else f"决定采用 src/f{i}.py"))
            for i in range(n) for role in ("user", "assistant")]


class Sandbox(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.base = Path(temp.name).resolve()
        self.workspace = self.base / "项目"
        self.folder = self.base / "参考 资料"
        self.support = self.base / "support"
        self.workspace.mkdir()
        self.folder.mkdir()
        env = patch.dict(os.environ, LOCAL_AGENT_SUPPORT_DIR=str(self.support))
        env.start()
        self.addCleanup(env.stop)
        self.tools = Tools(self.workspace, lambda _: True)

    def run_bridge(self, model, **options):
        events = []
        with patch.object(bridge, "LocalModel", return_value=model), patch("desktop.bridge.threading.Thread.start"), \
                patch.object(bridge, "emit", lambda kind, **data: events.append((kind, data))):
            bridge.run_request(dict(op="run", prompt="核查附件", workspace=str(self.workspace), **options))
        return events


class FolderTests(Sandbox):
    def test_safe_outline_paging_and_confirmation(self):
        for name in (".git", "node_modules", "__pycache__", "DerivedData", ".next", ".venv"):
            (self.folder / name).mkdir()
            (self.folder / name / "generated.py").write_text("NOISE")
        other = self.workspace / "unselected"
        other.write_text("PRIVATE")
        (self.folder / "linked_file").symlink_to(other)
        (self.folder / "linked_folder").symlink_to(self.workspace)
        (self.folder / "src").mkdir()
        (self.folder / "src/demo.py").write_text("import sys")
        doc = self.folder / "README.md"
        doc.write_text("核心说明" + "大" * 150000 + "终点")
        extra = self.workspace / "a.txt"
        extra.write_text("保留短文件")
        items = [selected(self.folder), selected(extra)]
        bundle = Materials(items, self.workspace)
        self.assertEqual([e["name"] for e in bundle.entries], ["参考 资料/", "a.txt"])
        self.assertEqual(sum(e["included"] for e in bundle.entries), INPUT_LIMIT)
        self.assertIn("核心说明", bundle.suffix)
        self.assertIn("可分页资料号 1、2", bundle.suffix)
        self.assertIn("保留短文件", bundle.suffix)
        self.assertIn("src/demo.py", bundle.suffix)
        self.assertIn("2 个文件", bundle.suffix)
        for token in ("generated.py", "linked_", "NOISE", "PRIVATE"):
            self.assertNotIn(token, bundle.suffix)
        bundle.bind(self.tools)
        offset, pages = 0, []
        while offset is not None:
            row = self.tools.call("read_material", {"id": 1, "offset": offset})
            pages.append(row["text"])
            offset = row["next_offset"]
        self.assertGreater(len(pages), 1)
        self.assertIn("终点", "".join(pages))
        self.assertEqual("".join(pages), bundle.docs[1][2])
        doc.write_text("changed")
        changed = Materials([selected(self.folder, digest=bundle.entries[0]["digest"])], self.workspace)
        self.assertEqual(changed.entries[0]["state"], "failed")
        self.assertNotIn("changed", changed.suffix)

    def test_unselected_skipped_link_restricted_and_changed_type_never_grant(self):
        alias = self.workspace / "alias"
        alias.symlink_to(self.folder)
        items = [dict(path=str(self.folder)), selected(alias), selected(self.folder, skip=True),
                 selected(self.folder, isDirectory=False), selected(self.base / "Shadowrocket-test")]
        bundle = Materials(items, self.workspace)
        self.assertEqual([e["state"] for e in bundle.entries], ["failed"] * len(items))
        self.assertIn("链接", bundle.entries[1]["notes"][0])
        self.assertIn("受保护", bundle.entries[-1]["notes"][0])
        self.assertEqual(bridge.reference_instructions(self.tools, items, bundle), "")
        with self.assertRaises(ValueError):
            self.tools.add_reference_root(alias)

    def test_reference_paths_and_alias_precedence(self):
        self.tools.add_reference_root(self.folder)
        self.tools.add_reference_root(self.folder)
        self.assertEqual(self.tools.reference_roots, [self.folder])
        sub = self.folder / "sub"
        sub.mkdir()
        f = sub / "notes.txt"
        f.write_text("unique-marker")
        (self.folder / "out").symlink_to(self.workspace)
        (self.folder / "inside").symlink_to(sub)
        (self.folder / "link").symlink_to(f)
        (self.workspace / "escape").symlink_to(sub)
        for base in (self.folder, Path(self.folder.name)):
            self.assertEqual(self.tools.list_files(str(base))["entries"], [{"name": "sub", "kind": "dir"}])
            path = str(base / "sub/notes.txt")
            self.assertEqual(self.tools.read_file(path)["text"], "unique-marker")
            result = self.tools.search_text("MARKER", str(base))
            self.assertEqual(self.tools.read_file(result["matches"][0]["path"])["text"], "unique-marker")
            for name, args in (("write_file", dict(path=str(base / "new.txt"), content="x")),
                               ("edit_file", dict(path=path, old="unique-marker", new="x")),
                               ("read_file", dict(path=str(base / "link"))),
                               ("read_file", dict(path=str(base / "inside/notes.txt"))),
                               ("list_files", dict(path=str(base / "out"))),
                               ("search_text", dict(path=str(base / "../项目"), query="x"))):
                self.assertFalse(self.tools.call(name, args)["ok"], (name, args))
        self.assertFalse(self.tools.call("read_file", {"path":"escape/notes.txt"})["ok"])
        self.assertEqual(f.read_text(), "unique-marker")
        other = self.base / "another" / self.folder.name
        other.mkdir(parents=True)
        self.tools.add_reference_root(other)
        self.assertFalse(self.tools.call("list_files", {"path":self.folder.name})["ok"])
        local = self.workspace / self.folder.name
        local.mkdir()
        self.assertEqual(self.tools.read_path(self.folder.name), local)
        self.tools.add_reference_root(local)
        self.assertFalse(self.tools.call("write_file", {"path":str(local / "file"), "content":"x"})["ok"])

    def test_command_permissions_and_workspace_with_external_reference(self):
        self.tools.add_reference_root(self.folder)
        pwd = self.tools.call("run_command", dict(argv=["/bin/pwd"]))
        self.assertEqual(pwd["output"].strip(), str(self.workspace))
        for dest, allowed in ((self.workspace, True), (self.folder, False)):
            argv = [sys.executable, "-B", "-c", "import pathlib,sys;pathlib.Path(sys.argv[1]).touch()", str(dest / "file")]
            receipt = self.tools.call("run_command", dict(argv=argv))
            self.assertEqual(receipt["ok"], allowed, receipt)
            self.assertEqual((dest / "file").exists(), allowed)

    def test_bridge_auto_grant_is_turn_local(self):
        f = self.folder / "test.txt"
        f.write_text("verified")
        model = Mock(model="stub", models=["stub"])
        model.chat.side_effect = [call("read_file", path=str(f)), {"content":"收到"}] * 2
        self.run_bridge(model, attachments=[selected(self.folder)])
        self.run_bridge(model)
        prompts = [c.args[0] for c in model.chat.call_args_list]
        self.assertIn("已附加只读参考文件夹", prompts[0][-1]["content"])
        self.assertIn("禁止写入", prompts[0][-1]["content"])
        self.assertEqual(json.loads(prompts[1][-1]["content"])["text"], "verified")
        self.assertFalse(json.loads(prompts[3][-1]["content"])["ok"])

    def test_bridge_defers_nested_rules_until_first_access(self):
        sub = self.folder / "src"
        sub.mkdir()
        (self.folder / "AGENTS.md").write_text("ROOT_RULE")
        (sub / "AGENTS.md").write_text("SUB_RULE")
        (sub / "a.py").write_text("source")
        model = Mock(model="stub", models=["stub"])
        model.chat.side_effect = [call("list_files",path=str(sub)),
                                  call("read_file", "2", path=str(sub / "a.py")), {"content":"收到"}]
        self.run_bridge(model, attachments=[selected(self.folder)])
        prompts = [c.args[0] for c in model.chat.call_args_list]
        self.assertIn("ROOT_RULE", prompts[0][-1]["content"])
        self.assertIn("src/AGENTS.md", prompts[0][-1]["content"])
        self.assertNotIn("SUB_RULE", wire(prompts[0]).decode())
        self.assertIn("SUB_RULE", json.loads(prompts[1][-1]["content"])["_context_hint"])
        self.assertEqual(wire(prompts[2]).count(b"SUB_RULE"), 1)

    def test_table_keeps_one_attachment_but_exports_separate_sources(self):
        sub = self.folder / "报价"
        sub.mkdir()
        def quote(i):
            return f"供应商：单位{i}\n报价号：Q-{i}\n总价：{i}00"
        (sub / "A.docx").write_bytes(render("A.docx", body=quote(1)))
        (sub / "B.txt").write_text(quote(2))
        third = self.workspace / "other.txt"
        third.write_text(quote(3))
        items = [selected(self.folder), selected(third)]
        with patch.object(bridge, "emit"):
            bundle = bridge.request_materials(dict(attachments=items, workspace=self.workspace, expandFoldersForTable=True))
        self.assertEqual(len(bundle.entries), 2)
        self.assertIn("[报价/A.docx · 第", bundle.suffix)
        self.assertIn("[报价/B.txt · 正文]", bundle.suffix)
        for item, entry in zip(items, bundle.entries):
            item["digest"] = entry["digest"]
        model = Mock(model="stub", models=["stub"])
        model.chat.return_value = {"content":"已保存文件。"}
        events = self.run_bridge(model, attachments=items, goal=dict(format="逐份比价"))
        ledger = next(row["materials"] for kind,row in events if kind == "resultInfo")
        self.assertEqual([e["id"] for e in ledger], [1,2])
        self.assertIn("2 份",ledger[0]["assessment"])
        self.assertEqual(ledger[1]["assessment"],"符合")
        sheet, = self.workspace.glob("*.xlsx")
        _, rows, text = extract(sheet)
        self.assertEqual(len(rows), 4)
        for name in ("报价/A.docx", "报价/B.txt", "other.txt"):
            self.assertIn(name, text)
        self.assertEqual(events[-1][1]["text"], "已保存文件。")


class ContextTests(Sandbox):
    def test_stable_prefix_and_scoped_rules_across_retries_and_sessions(self):
        (self.base / "AGENTS.md").write_text("OUTSIDE")
        (self.workspace / "AGENTS.md").write_text("ROOT")
        sub = self.workspace / "src/ui"
        sub.mkdir(parents=True)
        (sub.parent / "AGENTS.md").write_text("FIRST")
        (sub / "AGENTS.md").write_text("SECOND" + "字" * 20000 + "END")
        (sub / "a.py").write_text("content")
        (self.folder / "external").mkdir()
        (self.folder / "external/AGENTS.md").write_text("EXTERNAL")
        (sub / "other").mkdir()
        (sub / "other/AGENTS.md").symlink_to(self.base / "AGENTS.md")
        self.tools.add_reference_root(self.folder)
        model = Mock()
        seq = [call("read_file", path="src/ui/a.py"), call("list_files","2",path="src/ui/other"),
               call("list_files","3",path=str(self.folder / "external")), {"content":""}, {"content":"完成查看"}]
        model.chat.side_effect = seq + [seq[0], {"content":"OK"}, seq[0], {"content":"OK"}]
        session = Session(model, self.tools)
        session.ask("核对目录")
        session.ask("再次核对目录")
        Session(model, self.tools).ask("再次核对目录")
        requests = [c.args for c in model.chat.call_args_list]
        self.assertEqual(len({wire((m[0],s)) for m,s in requests}), 1)
        self.assertNotIn("FIRST", requests[0][0][0]["content"])
        result = lambda i: json.loads(requests[i][0][-1]["content"])
        hint = result(1)["_context_hint"]
        for key in ("FIRST","SECOND","END"):
            self.assertIn(key, hint)
        for key in ("ROOT","OUTSIDE"):
            self.assertNotIn(key, hint)
        self.assertNotIn("_context_hint", result(2))
        self.assertIn("EXTERNAL",result(3)["_context_hint"])
        self.assertNotIn("_context_hint", result(6))
        self.assertIn("FIRST",result(8)["_context_hint"])

    def test_steer_finishes_batch_without_executing_pending_writes(self):
        model = Mock()
        batch = call("list_files")["tool_calls"] + call("write_file","b",path="late",content="x")["tool_calls"]
        model.chat.side_effect = [{"tool_calls":batch},{"content":"已停止"}]
        session = Session(model, self.tools, trace=lambda *a: session.steer("不要再写入"))
        session.ask("核对目录后写文件")
        messages = model.chat.call_args.args[0]
        self.assertEqual([m["role"] for m in messages], ["system","user","assistant","tool","tool","user"])
        self.assertEqual(messages[-1]["content"], "不要再写入")
        self.assertIn("不要再写入", session.history[0]["content"])
        self.assertFalse((self.workspace / "late").exists())

    def test_deferred_mcp_has_static_schema_and_one_denial_key(self):
        tools = ExtensionTools(self.workspace, lambda _:False, lambda *_:False, isolated=True)
        for i in range(12):
            name = f"remote{i}"
            tools.servers[name] = ({"name":"mock"}, name)
            tools.definitions[name] = function(name, "item" + str(i) + "：lookup", {})
        tools.call = Mock(return_value={"ok":False, "code":"approval_denied"})
        model = Mock()
        model.chat.side_effect = [call("search_mcp_tools",query="item8"),
            call("call_mcp_tool","2",name_placeholder="bad"),
            {"tool_calls":[{"id":"3","function":{"name":"call_mcp_tool","arguments":{"name":"remote8","arguments":"{}"}}}]},
            {"tool_calls":[{"id":"4","function":{"name":"call_mcp_tool","arguments":{"name":"remote8","arguments":"{ }"}}}]},
            {"content":"未执行"}]
        Session(model,tools).ask("查询")
        self.assertEqual(len({wire(c.args[1]) for c in model.chat.call_args_list}),1)
        tools.call.assert_called_once_with("remote8", {})

    def test_spill_real_command_utf8_paging_and_no_path_or_cross_session_access(self):
        raw = ("a" + "测" * 14000 + "结尾").encode()
        result = self.tools.run_command([sys.executable,"-B","-c","print('a'+'测'*14000+'结尾',end='')"])
        key = hashlib.sha256(raw).hexdigest()
        self.assertEqual(result["spill_id"], key)
        self.assertEqual(result["bytes_total"], len(raw))
        first, _, tail = result["output"].splitlines()
        self.assertEqual(first, raw[:OUTPUT_BYTES*2//5].decode("utf8","ignore"))
        self.assertEqual(tail, raw[-OUTPUT_BYTES*3//5:].decode("utf8","ignore"))
        self.assertEqual(result["bytes_omitted"], len(raw) - len((first+tail).encode()))
        log = self.support / "cache/spillover" / (key + ".log")
        self.assertEqual(stat.S_IMODE(log.stat().st_mode), 0o600)
        self.assertEqual(log.read_bytes(), raw)
        page = self.tools.call("read_spill",dict(spill_id=key))
        end = self.tools.read_spill(key,page["next_offset"])
        self.assertIsNone(end["next_offset"])
        self.assertEqual((page["text"] + end["text"]).encode(),raw)
        for item in (str(log), "../file", "0"*64):
            self.assertFalse(self.tools.call("read_spill", {"spill_id":item})["ok"])
        self.assertFalse(Tools(self.workspace,lambda _:False).call("read_spill",dict(spill_id=key))["ok"])
        log.write_text("replaced")
        self.assertFalse(self.tools.call("read_spill",dict(spill_id=key))["ok"])

    def test_capped_spill_rotates_and_expires(self):
        result = self.tools.run_command([sys.executable,"-B","-c","print('x'*3000000+'TAIL')"])
        self.assertTrue(result["spill_capped"])
        self.assertEqual(result["bytes_total"], 3000005)
        self.assertTrue(result["output"].endswith("TAIL\n"))
        cache = self.support / "cache/spillover"
        log = next(cache.glob("*.log"))
        self.assertEqual(log.stat().st_size, SPILL_LIMIT)
        t = time.time()-90000
        os.utime(log,(t,t))
        store = ToolContext()
        for i in range(35):
            store.save(str(i).encode())
        self.assertFalse(log.exists())
        self.assertEqual(len(list(cache.glob("*.log"))),32)

    def test_mcp_preserves_full_tail_before_transport_preview(self):
        raw = "begin" + "x"*20000 + "end"
        client = object.__new__(Client)
        client.request = Mock(return_value={"content":[{"type":"text","text":raw}]})
        self.assertEqual(client.call("example", {})["output"], raw[:16000])
        context = ToolContext()
        with context.activate():
            result = client.call("example", {})
            self.assertTrue(result["output"].endswith("end"))
            self.assertEqual(result["bytes_total"], len(raw))
            self.assertEqual(self.tools.read_spill(result["spill_id"], 16000)["text"], raw[16000:])

    def test_overflow_after_side_effect_recovers_spill_without_rerunning(self):
        model = Mock()
        payload = "a"*8000 + "MIDDLE" + "b"*9000
        key = hashlib.sha256(payload.encode()).hexdigest()
        script = "with open('runs','a') as f: f.write('x')\nprint('a'*8000+'MIDDLE'+'b'*9000,end='')"
        model.chat.side_effect = [
            call("run_command",argv=[sys.executable, "-B", "-c", script]),
            {"error":{"code":"context_length_exceeded"}},
            call("read_spill", "2", spill_id=key, offset=8000),
            {"content":"已执行命令，找到了中间的内容。"}]
        session = Session(model, self.tools)
        session.ask("执行命令，核对中间内容")
        self.assertEqual((self.workspace / "runs").read_text(), "x")
        requests = [args.args[0] for args in model.chat.call_args_list]
        self.assertEqual(len(requests), 4)
        self.assertNotIn("MIDDLE", json.loads(requests[1][-1]["content"])["output"])
        self.assertLess(len(wire(requests[2])), len(wire(requests[1])))
        self.assertEqual(json.loads(requests[2][-1]["content"])["spill_id"], key)
        self.assertTrue(json.loads(requests[3][-1]["content"])["text"].startswith("MIDDLE"))
        self.assertFalse(self.tools.call("read_spill", dict(spill_id=key))["ok"])

    def test_micro_and_structured_compaction(self):
        messages = [{"role":"system","content":"固定"}, {"role":"user","content":"用户指令"}]
        for i in range(12):
            value = dict(path=f"src/{i}.py",ok=False,exit_code=2,spill_id="abc",error="最近报错",output="甲"*9000)
            messages += [dict(role="assistant",tool_calls=call("read_file",str(i),path=value["path"])["tool_calls"]),
                         dict(role="tool",tool_call_id=str(i),content=json.dumps(value,ensure_ascii=False))]
        micro = compact_tool_messages(messages)
        stub = json.loads(micro[3]["content"])
        self.assertEqual((stub["spill_id"],stub["exit_code"],stub["path"]),("abc",2,"src/0.py"))
        self.assertEqual(micro[-1],messages[-1])
        messages += [dict(role="user",content="继续核查")]
        result = compact_context(messages,force=True,followups=1)
        self.assertEqual(result[0],messages[0])
        self.assertLess(len(wire(result)),len(wire(messages))//3)
        for value in (MARKER, "src/1.py","最近报错","用户指令","继续核查"):
            self.assertIn(value,wire(result).decode())
        self.assertEqual([r["tool_call_id"] for r in result if r["role"]=="tool"],
                         [c["id"] for r in result for c in r.get("tool_calls",[])])
        self.assertEqual(result[-1],messages[-1])
        for a,b in zip(result, result[1:]):
            self.assertFalse(a["role"] == b["role"] and a["role"] in ("system","user"))
        anchor = dict(speaker="历史摘要",text=MARKER+" 要点")
        self.assertEqual(recent_transcript([anchor]+[dict(speaker="乙",text="a"*5000)]*7)[0],anchor)

    def test_oversized_tool_arguments_do_not_survive_compaction(self):
        batch = call("write_file",path="a.txt",content="x"*500000)
        messages = [dict(role="system",content="s"),dict(role="user",content="首轮"),
                    dict(role="assistant", **batch),dict(role="tool",tool_call_id="1",content='{"ok":true,"path":"a.txt"}')]
        result = compact_context(messages)
        self.assertLess(len(wire(result)),12000)
        self.assertIn("a.txt",wire(result).decode())
        self.assertEqual(len(batch["tool_calls"][0]["function"]["arguments"]["content"]),500000)

    def test_loopback_400_recovery_with_real_http_and_exactly_one_retry(self):
        requests = []
        class Handler(BaseHTTPRequestHandler):
            def log_message(self,*args):
                pass

            def respond(self,status,value):
                self.send_response(status)
                self.send_header("Content-Type","application/json")
                self.end_headers()
                self.wfile.write(wire(value))

            def do_GET(self):
                self.respond(200,{"data":[{"id":"qwen-test"}]})

            def do_POST(self):
                requests.append(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
                if len(requests)==1:
                    self.respond(400,{"error":{"code":"context_length_exceeded"}})
                else:
                    self.respond(200,{"choices":[{"message":{"content":"收到"}}]})
        with HTTPServer(("127.0.0.1",0), Handler) as server:
            worker = threading.Thread(target=server.serve_forever,daemon=True)
            worker.start()
            try:
                model = LocalModel(desktop=True, base_url=f"http://127.0.0.1:{server.server_port}/v1")
                session = Session(model,self.tools)
                session.history = pairs(9)
                self.assertEqual(session.ask("最新任务"),"收到")
            finally:
                server.shutdown()
                worker.join()
        self.assertEqual(len(requests),2)
        a,b = requests
        self.assertEqual(wire((a["messages"][0],a["tools"])),wire((b["messages"][0],b["tools"])))
        self.assertLess(len(wire(b)),len(wire(a)))
        self.assertIn(MARKER,wire(b).decode())
        self.assertEqual(b["messages"][-1]["content"],"最新任务")
        self.assertIn("src/f3.py",wire(b).decode())

    def test_hermes_discovery_and_hard_retry_limit(self):
        self.assertIn(("Hermes 本地模型","http://127.0.0.1:8086/v1"),LOCAL_ENDPOINTS)
        def discover(model,path):
            if ":11434/" in model.base_url:
                return {"data":[]}
            if ":8086/" not in model.base_url:
                raise AgentError("offline")
            return {"data":[{"id":"qwen-test"}]}
        with patch.object(LocalModel,"request",discover):
            self.assertEqual(LocalModel(desktop=True).engine_label,"Hermes 本地模型 :8086")
        for error, count in (("HTTP 413",2), ("HTTP 400 bad schema",1), ("maximum context length",2)):
            model = Mock()
            model.chat.side_effect = AgentError(error)
            with self.assertRaises(AgentError):
                Session(model,self.tools).ask("task")
            self.assertEqual(model.chat.call_count,count)
        self.assertTrue(context_overflow("request exceeds the available context size"))
        self.assertFalse(context_overflow("模型输出达到长度上限"))


class EvidenceTests(Sandbox):
    def test_stream_keeps_live_progress_but_holds_split_claims(self):
        model, emitted = Mock(), []
        model.on_delta = emitted.append
        publish = model.on_delta

        def answer(messages, schemas):
            count = len(emitted)
            model.on_delta("实时片段")
            self.assertEqual(emitted[count:], ["实时片段"])
            for piece in ("。我", "已修", "改文件，", "测试通过。"):
                model.on_delta(piece)
            return {"content":"实时片段。我已修改文件，测试通过。"}

        model.chat.side_effect = answer
        result = Session(model,self.tools).ask("修改文件并运行测试")
        self.assertEqual(model.chat.call_count, 2)
        self.assertIs(model.on_delta, publish)
        self.assertEqual("".join(emitted), "实时片段。" * 2)
        self.assertIn("工具回执", result)

    def test_gate_corrects_once_then_blocks_false_success(self):
        model = Mock()
        lie = "我已经修改文件 demo.py，测试全部通过。"
        model.chat.return_value = {"content":lie}
        answer = Session(model,self.tools).ask("修改文件并运行测试")
        self.assertEqual(model.chat.call_count,2)
        self.assertNotIn("测试全部通过",answer)
        self.assertIn("工具回执",answer)
        first, second = model.chat.call_args_list
        self.assertEqual(wire(first.args[0][0]), wire(second.args[0][0]))
        self.assertIn("尚未产生",second.args[0][-1]["content"])
        model.reset_mock()
        answer = Session(model,self.tools,settings={"tools":"readOnly"}).ask("修改文件")
        self.assertNotIn("已经修改",answer)
        self.assertEqual(model.chat.call_count,1)

    def test_real_execution_after_correction_and_turn_reset(self):
        model = Mock()
        claim = "已创建文件并运行测试，测试全部通过。"
        model.chat.side_effect = [{"content":claim},
            call("write_file",path="test_one.py",content="import unittest\nclass T(unittest.TestCase):\n def test_one(self): pass"),
            call("run_command","2",argv=[sys.executable,"-B","-m","unittest"]),{"content":claim},
            {"content":claim},{"content":claim}]
        session = Session(model,self.tools)
        self.assertEqual(session.ask("创建文件并运行测试"),claim)
        self.assertTrue((self.workspace / "test_one.py").is_file())
        self.assertNotEqual(session.ask("重新创建文件并运行测试"),claim)

    def test_refusal_failure_noop_and_examples(self):
        tracker = ExecutionEvidenceTracker()
        for name, args in (("read_file",{}),("update_plan",{}),("consult_expert_squad",{}),
                           ("run_command",{"argv":["echo","pytest passed"]})):
            tracker.record(name,args,{"ok":True,"exit_code":0})
        tracker.record("write_file",{},{"ok":False})
        self.assertEqual(tracker.successful,{"read","housekeeping","delegate","command"})
        self.assertTrue(claims_unverified_execution("修改文件并运行测试","已修改文件并通过测试",tracker))
        for text in ("我没有修改文件，尚未执行测试。", "如果测试通过，就提交。", "你可以运行测试。",
                     "请点击保存文件。", "示例 `已保存文件`。", "“测试已通过”", "```text\n我已创建文件\n```"):
            self.assertFalse(claims_unverified_execution("修改文件并运行测试",text,tracker),text)
        self.assertFalse(claims_unverified_execution("如何测试这个项目？","测试通过后可打包。",tracker))
        tools = Tools(self.workspace,lambda _:False)
        for text in ("用户拒绝了授权，未执行命令。","已执行命令。"):
            model = Mock()
            model.chat.side_effect = [call("run_command",argv=["pwd"]),{"content":text}]
            result = Session(model,tools).ask("执行命令")
            self.assertNotIn("已执行命令",result)
            self.assertEqual(model.chat.call_count,2)


if __name__ == "__main__":
    unittest.main()
