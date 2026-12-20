"""Exercise complete desktop turns with deterministic model calls and real filesystem/test processes."""
import hashlib
import json
import os
from pathlib import Path
import stat
import subprocess
import tempfile
import unittest
from unittest.mock import Mock, patch
import uuid

from checkpoints import CheckpointRecorder
from desktop import bridge
from local_tools import Tools


def call(name, **args):
    return {"tool_calls": [{"function": {"name": name, "arguments": args}}]}


class CheckpointGateTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        root = Path(directory.name).resolve()
        self.work = root / "非 Git 工作区"
        self.work.mkdir()
        self.support = root / "support"
        env = patch.dict(os.environ, LOCAL_AGENT_SUPPORT_DIR=str(self.support))
        env.start()
        self.addCleanup(env.stop)
        self.key = str(uuid.uuid4())
        self.events = []

    def operation(self, action, **options):
        request = dict(op="checkpoint", workspace=str(self.work), action=action, id=self.key, **options)
        script = Path(__file__).resolve().parent / "desktop" / "bridge.py"
        result = subprocess.run(["/usr/bin/python3", "-I", "-B", str(script)], text=True,
                                input=json.dumps(request), capture_output=True, check=True, timeout=10)
        return json.loads(result.stdout)

    def run_turn(self, replies, **options):
        model = Mock(model="fixture", models=["fixture"])
        model.chat.side_effect = replies
        request = dict(op="run", workspace=str(self.work), prompt="实现加法函数并保存文件",
                       checkpointID=self.key, verificationGate={"enabled": True, "autoRepair": True})
        request.update(options)
        def collect(kind, **data):
            self.events.append({"kind": kind, **data})
            if kind == "approval":
                self.fail("unexpected approval for the built-in unittest gate")
        with patch.object(bridge, "LocalModel", return_value=model), patch.object(bridge, "emit", collect), \
                patch.object(bridge.threading.Thread, "start"):
            bridge.run_request(request)
        return model.chat.call_args_list

    def test_first_byte_snapshot_and_cross_process_restore(self):
        original = b'#!/bin/sh\r\necho "\xe4\xb8\xad"\r\n'
        script = self.work / "demo"
        script.write_bytes(original)
        script.chmod(0o755)
        tools = Tools(self.work, lambda _: False)
        recorder = tools.checkpoint_recorder = CheckpointRecorder(self.work, self.key)
        tools.write_file("目录/new.txt", "one")
        tools.edit_file("目录/new.txt", "one", "two")
        tools.edit_file("demo", "中", "two")
        tools.edit_file("./demo", "two", "three")
        self.assertEqual(len(recorder.files), 2)
        row = recorder.files["demo"]
        self.assertEqual(row["sha256_before"], hashlib.sha256(original).hexdigest())
        self.assertEqual(row["sha256_after"], hashlib.sha256(script.read_bytes()).hexdigest())
        saved = self.support / "checkpoints" / self.key
        self.assertEqual(stat.S_IMODE(saved.stat().st_mode), 0o700)
        self.assertEqual((saved / row["blob"]).read_bytes(), original)
        self.assertEqual(len(list((saved / "blobs").iterdir())), 1)
        self.assertEqual(self.operation("inspect")["files"], recorder.summary())
        script.write_bytes(b"external")
        script.chmod(0o600)
        conflict = self.operation("restore", force="true")
        self.assertEqual((conflict["files"], conflict["conflicts"]), ([], ["demo"]))
        self.assertEqual((self.work / "目录/new.txt").read_text(), "two")
        self.assertEqual(script.read_bytes(), b"external")
        receipt = self.operation("restore", force=True)
        self.assertEqual(receipt["kind"], "checkpointRestored")
        self.assertCountEqual(receipt["files"], ["demo", "目录/new.txt"])
        self.assertEqual(script.read_bytes(), original)
        self.assertEqual(stat.S_IMODE(script.stat().st_mode), 0o755)
        self.assertFalse((self.work / "目录/new.txt").exists())
        self.assertTrue(self.work.is_dir())
        self.assertEqual(self.operation("discard")["kind"], "checkpointDiscarded")
        self.assertFalse(saved.exists())

    def test_symlink_escape_refused_even_when_forced(self):
        outside = self.work.parent / "outside"
        outside.mkdir()
        victim = outside / "file"
        victim.write_text("untouched")
        path = self.work / "dir"
        tools = Tools(self.work, lambda _: False)
        tools.checkpoint_recorder = CheckpointRecorder(self.work, self.key)
        tools.write_file("dir/file", "inside")
        path.rename(self.work / "original")
        path.symlink_to(outside)
        with self.assertRaises(ValueError):
            tools.edit_file("dir/file", "untouched", "new")
        with self.assertRaises(ValueError):
            tools.write_file("dir/other", "new")
        self.assertEqual(self.operation("restore", force=True)["kind"], "error")
        self.assertEqual(victim.read_text(), "untouched")
        self.assertFalse((outside / "other").exists())

    def repair_scenario(self, group=False):
        (self.work / "test_add.py").write_text(
            "import unittest\nfrom add import add\nclass Add(unittest.TestCase):\n"
            "    def test_add(self): self.assertEqual(add(5, 3), 8)\n")
        responses = [
            call("write_file", path="add.py", content="def add(a,b): return a-b\n"),
            {"content": "初版已写入。"},
            call("edit_file", path="add.py", old="a-b", new="a+b"),
            {"content": "已修复运算符。"},
        ]
        options = {}
        if group:
            options["group"] = dict(mode="discussion", workspaceTools=True, live=True, executor="b", members=[
                dict(id="h", name="主持人", role="汇总"), dict(id="b", name="工程师", role="编码"),
                dict(id="r", name="评审员", role="复核")])
            responses += [{"content": "复核通过，边界正确。"}, {"content": "已验收。"}]
        calls = self.run_turn(responses, **options)
        repair_input, offered = calls[2].args
        self.assertIn("初版已写入", repair_input[2]["content"])
        self.assertIn('"exitCode": 1', repair_input[3]["content"])
        self.assertIn("AssertionError: 2 != 8", repair_input[3]["content"])
        self.assertNotIn("run_command", [item["function"]["name"] for item in offered])
        self.assertEqual([e["kind"] for e in self.events[-3:]],
                         ["checkpoint", "delivery", "done" if group else "answer"])
        checks = [e for e in self.events if e["kind"] == "tool" and e["name"] == "verify_gate"]
        self.assertEqual([e["ok"] for e in checks], [False, True])
        self.assertEqual(len([e for e in self.events if e["kind"] == "delivery"]), 1)
        checkpoint = self.events[-3]
        self.assertEqual(checkpoint["id"], self.key)
        report = self.events[-2]["report"]
        self.assertEqual((report["status"], report["repairAttempts"], report["exitCode"]), ("repaired", 1, 0))
        self.assertIn("unittest discover", report["command"])
        self.assertIn("Ran 1 test", report["outputExcerpt"])
        self.assertIn("OK", report["outputExcerpt"])
        self.assertEqual(report["changedFiles"], checkpoint["files"])
        self.assertEqual((report["createdCount"], report["modifiedCount"]), (1, 0))
        self.assertEqual(checkpoint["files"][0]["action"], "created")
        if group:
            self.assertEqual(report["reviewerVerdict"], "复核通过，边界正确。")
            self.assertEqual([e["member"] for e in checks], ["b", "b"])
            self.assertIn("你的名字为 工程师", repair_input[0]["content"])
            self.assertIn("repaired", calls[4].args[0][-1]["content"])
        else:
            self.assertIn("已修复", self.events[-1]["text"])
        self.assertIn("a+b", (self.work / "add.py").read_text())
        self.assertEqual(self.operation("restore")["files"], ["add.py"])
        self.assertFalse((self.work / "add.py").exists())
        self.assertTrue((self.work / "test_add.py").exists())

    def test_direct_auto_repair(self):
        self.repair_scenario()

    def test_group_actor_repairs_before_review(self):
        self.repair_scenario(group=True)

    def test_failed_gate_overrides_premature_success(self):
        self.run_turn([call("write_file", path="a", content="x"), {"content": "测试全部通过"}],
                      verificationGate={"enabled": True, "command": "/usr/bin/false", "autoRepair": False})
        report = self.events[-2]["report"]
        self.assertEqual((report["status"], report["exitCode"], report["repairAttempts"]), ("failed", 1, 0))
        self.assertIn("验收未通过", self.events[-1]["text"])
        self.assertNotIn("全部通过", self.events[-1]["text"])

    def test_changed_manifest_cannot_redefine_delivery_or_rollback_targets(self):
        tools = Tools(self.work, lambda _: False)
        recorder = tools.checkpoint_recorder = CheckpointRecorder(self.work, self.key)
        tools.write_file("change.txt", "agent")
        (self.work / "keep.txt").write_text("agent")
        manifest = self.support / "checkpoints" / self.key / "manifest.json"
        payload = json.loads(manifest.read_text())
        payload["files"].append(dict(payload["files"][0], path="keep.txt"))
        manifest.write_text(json.dumps(payload))
        with self.assertRaises(ValueError):
            recorder.verify_files()
        self.assertEqual(list(recorder.files), ["change.txt"])
        self.assertEqual(self.operation("restore", force=True, expectedPaths=list(recorder.files))["kind"], "error")
        self.assertTrue((self.work / "keep.txt").is_file())

    def test_interrupted_turn_still_publishes_checkpoint_without_running_tests(self):
        with self.assertRaises(KeyboardInterrupt):
            self.run_turn([call("write_file", path="a", content="x"), KeyboardInterrupt()])
        self.assertEqual([e["kind"] for e in self.events[-2:]], ["checkpoint", "delivery"])
        self.assertEqual(self.events[-1]["report"]["status"], "failed")
        self.assertFalse(any(e.get("name") == "verify_gate" for e in self.events))
        self.assertEqual(self.operation("restore")["files"], ["a"])

    def test_no_write_no_gate_and_disabled_gate_still_records(self):
        self.run_turn([{"content": "无改动"}])
        self.assertEqual([e["kind"] for e in self.events], ["model", "answer"])
        self.run_turn([call("write_file", path="a", content="x"), {"content": "已写入"}],
                      verificationGate={"enabled": False})
        self.assertFalse(any(e.get("name") == "verify_gate" or e["kind"] == "delivery" for e in self.events))
        self.assertEqual(self.events[-2]["kind"], "checkpoint")
