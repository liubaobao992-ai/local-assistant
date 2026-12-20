import json
import os
from pathlib import Path
import stat
import sys
import tempfile
import unittest
import warnings
from unittest.mock import Mock

from agent import AgentError, NoRedirect, Session
from local_tools import READ_CHARS, Tools


class LocalAgentTests(unittest.TestCase):
    def test_python_sources_compile_with_strict_escapes(self):
        root = Path(__file__).resolve().parent
        with warnings.catch_warnings():
            warnings.simplefilter("error", DeprecationWarning)
            warnings.simplefilter("error", SyntaxWarning)
            for directory, children, files in os.walk(root):
                children[:] = [child for child in children if child not in {".git", "build", "__pycache__", ".venv"}]
                for name in files:
                    if name.endswith(".py"):
                        source = Path(directory) / name
                        with self.subTest(source=source.relative_to(root)):
                            compile(source.read_bytes(), str(source), "exec", dont_inherit=True)

    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name).resolve()
        self.space = self.root / "工作区"
        self.space.mkdir()
        self.tools = Tools(self.space, lambda argv: False)

    def test_paths_and_links_cannot_escape_workspace(self):
        outside = self.root / "private.txt"
        outside.write_text("private")
        (self.space / "link").symlink_to(self.root)
        for rel in ("../private.txt", "link/private.txt", str(outside)):
            for name, args in [("read_file", {}), ("write_file", {"content": "new"}),
                               ("edit_file", {"old": "private", "new": "changed"})]:
                self.assertFalse(self.tools.call(name, {"path": rel, **args})["ok"])
        self.assertEqual(outside.read_text(), "private")

    def test_new_file_does_not_replace_existing_file_and_patch_is_exact(self):
        path = self.space / "run.sh"
        original = b"echo a\r\necho a\r\n"
        path.write_bytes(original)
        os.chmod(path, 0o751)
        self.assertFalse(self.tools.call("write_file", {"path": "run.sh", "content": "changed"})["ok"])
        self.assertFalse(self.tools.call("edit_file", {"path": "run.sh", "old": "echo a", "new": "b"})["ok"])
        self.assertEqual(path.read_bytes(), original)
        self.tools.edit_file("run.sh", original.decode(), "echo b\r\n")
        self.assertEqual(path.read_bytes(), b"echo b\r\n")
        self.assertEqual(stat.S_IMODE(path.stat().st_mode), 0o751)

    def test_pagination_keeps_unicode_text_and_directory_entries(self):
        text = "测" * READ_CHARS + "末尾"
        self.tools.write_file("z.txt", text)
        first = self.tools.read_file("z.txt")
        last = self.tools.read_file("z.txt", first["next_offset"])
        self.assertEqual(first["text"] + last["text"], text)
        self.assertIsNone(last["next_offset"])
        for n in range(250):
            (self.space / str(n)).touch()
        page = self.tools.list_files("")
        self.assertEqual(len(page["entries"]), 250)
        self.assertEqual(self.tools.list_files(offset=page["next_offset"])["entries"][0]["name"], "z.txt")

    def test_command_must_match_approved_arguments_and_reports_real_exit(self):
        cmd = [sys.executable, "-c", "print('seen'); raise SystemExit(3)"]
        denied = self.tools.call("run_command", {"argv": cmd})
        self.assertFalse(denied["ok"])
        tools = Tools(self.space, lambda argv: argv == cmd)
        receipt = tools.call("run_command", {"argv": cmd})
        self.assertFalse(receipt["ok"])
        self.assertEqual((receipt["exit_code"], receipt["output"].strip()), (3, "seen"))
        self.assertFalse(tools.call("run_command", {"argv": cmd + ["extra"]})["ok"])

    def test_replayed_call_returns_receipt_without_writing_twice(self):
        fn = {"name": "write_file", "arguments": '{"path":"output","content":"saved"}'}
        decision = {"tool_calls": [{"id": "once", "type": "function", "function": fn}]}
        model = Mock()
        model.chat.side_effect = [decision, decision, {"content": "已保存"}]
        trace = Mock()
        session = Session(model, self.tools, trace=trace)
        self.assertEqual(session.ask("写文件"), "已保存")
        self.assertEqual((self.space / "output").read_text(), "saved")
        trace.assert_called_once()
        self.assertEqual(model.chat.call_args.args[0][-1]["role"], "tool")

    def test_protocol_errors_and_redirects_do_not_execute_actions(self):
        model = Mock()
        model.chat.return_value = {"tool_calls": [{"function": {"name": "write_file", "arguments": 7}}]}
        with self.assertRaises(AgentError):
            Session(model, self.tools).ask("写文件")
        self.assertEqual(list(self.space.iterdir()), [])
        self.assertIsNone(NoRedirect().redirect_request(None, None, 302, "", {}, "https://example.invalid/"))

    def test_search_returns_lines_and_does_not_follow_links_or_read_binary(self):
        (self.space / "notes").mkdir()
        (self.space / "notes/a.md").write_text("start\n晨星 v2\n", encoding="utf-8")
        (self.space / "bad").write_bytes(b"v2\0")
        (self.root / "outside").write_text("v2")
        (self.space / "external").symlink_to(self.root, target_is_directory=True)
        (self.space / "external-file").symlink_to(self.root / "outside")
        (self.space / ".git").mkdir()
        (self.space / ".git/hidden").write_text("v2")
        result = self.tools.call("search_text", {"query": "V2"})
        self.assertEqual(result["matches"], [{"path": "notes/a.md", "line": 2, "text": "晨星 v2"}])
        self.assertIsNone(result["limited_by"])
        self.assertFalse(self.tools.call("search_text", {"path": "external", "query": "V2"})["ok"])
        self.assertEqual(self.tools.search_text("v2", ".git")["matches"][0]["path"], ".git/hidden")
        (self.space / "many").write_text("v2\n" * 45)
        self.assertEqual(self.tools.search_text("v2", "many")["limited_by"], "匹配行数")

    def test_model_corrects_bad_json_and_field_before_any_write(self):
        def invoke(args, cid):
            return {"tool_calls": [{"id": cid, "function": {"name": "write_file", "arguments": args}}]}
        model, trace = Mock(), Mock()
        model.chat.side_effect = [invoke("{", "a"), invoke({"path": "note", "text": "ok"}, "b"),
                                  invoke({"path": "note", "content": "ok"}, "c"),
                                  invoke('{ "content":"ok", "path":"note" }', "c"), {"content": "完成"}]
        Session(model, self.tools, trace=trace).ask("写 note")
        self.assertEqual((self.space / "note").read_text(), "ok")
        self.assertEqual([call.args[2]["ok"] for call in trace.call_args_list], [False, False, True])
        self.assertIn("content", trace.call_args_list[1].args[2]["error"])

    def test_conflicting_ids_are_detected_before_executing_any_call_in_batch(self):
        def call(path):
            return {"id": "duplicate", "function": {"name": "write_file", "arguments": {"path": path, "content": "x"}}}
        model = Mock()
        model.chat.return_value = {"tool_calls": [call("one"), call("two")]}
        with self.assertRaisesRegex(AgentError, "本批"):
            Session(model, self.tools).ask("写两个文件")
        self.assertEqual(list(self.space.iterdir()), [])

    def test_repeat_denial_does_not_reprompt_or_block_a_separate_read(self):
        def call(name, args, cid):
            return {"tool_calls": [{"function": {"name": name, "arguments": args}, "id": cid}]}
        self.tools.authorize = Mock(return_value=False)
        model = Mock()
        model.chat.side_effect = [call("run_command", {"argv": ["pwd"]}, "a"), call("run_command", {"argv": ["pwd"]}, "b"),
                                  call("list_files", {}, "c"), {"content": "已列出目录，命令未运行"}]
        Session(model, self.tools).ask("查看目录")
        self.tools.authorize.assert_called_once_with(["pwd"])
        results = [json.loads(x["content"]) for x in model.chat.call_args.args[0] if x["role"] == "tool"]
        self.assertEqual([r["ok"] for r in results], [False, False, True])
        self.assertEqual(results[0]["code"], "approval_denied")


    def test_mac_app_open_with_file_requires_approval(self):
        (self.space / "x.command").write_text("echo hi")
        from unittest.mock import patch
        self.tools.authorize = Mock(return_value=False)
        with patch("local_tools.app_status", return_value={"bundle_id": "com.apple.Terminal", "running": False}), \
                patch("local_tools.subprocess.run") as run:
            result = self.tools.call("mac_app", {"action": "open", "app": "Terminal", "file": "x.command"})
        self.assertFalse(result["ok"])
        self.assertEqual(result["code"], "approval_denied")
        run.assert_not_called()
        self.tools.authorize.assert_called_once()

    def test_rerun_after_edit_bypasses_cached_command_from_earlier_turn(self):
        def call(name, args, cid):
            return {"tool_calls": [{"function": {"name": name, "arguments": args}, "id": cid}]}
        runs = []
        self.tools.authorize = Mock(return_value=True)
        self.tools.run_command = lambda argv: runs.append(argv) or {"ok": True, "exit_code": 0, "timed_out": False, "output": str(len(runs))}
        completed = {}
        model = Mock()
        model.chat.side_effect = [call("run_command", {"argv": ["pytest"]}, "a"), {"content": "失败"}]
        Session(model, self.tools, completed_actions=completed).ask("跑测试")
        model.chat.side_effect = [call("write_file", {"path": "fix.py", "content": "x"}, "b"),
                                  call("run_command", {"argv": ["pytest"]}, "c"), {"content": "通过"}]
        Session(model, self.tools, completed_actions=completed).ask("修复后重跑")
        self.assertEqual(len(runs), 2)


if __name__ == "__main__":
    unittest.main()
