import io
import json
from pathlib import Path
import tempfile
import threading
import unittest
import urllib.error
from unittest.mock import Mock, patch

from agent import AgentError, LocalModel, Session, compact_tool_messages
from group_chat import discuss
from live_group import GroupControl
from local_tools import Tools
from model_providers import CodexModel, CodexServer
from test_smart_group import TEAM
from work_plan import WorkPlanTracker, needs_structured_plan, plan_tool


class WorkPlanAndDebateTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.space = Path(tmp.name).resolve()
        self.tools = Tools(self.space, lambda argv: False)

    def test_work_plan_tracker_preserves_ids_and_enforces_single_unowned_active_step(self):
        events = []
        tracker = WorkPlanTracker(emit=lambda kind, **data: events.append((kind, data)))
        bindings = plan_tool(tracker)
        spec, execute = bindings["update_plan"]
        self.assertEqual(spec["function"]["name"], "update_plan")

        first = execute({
            "explanation": "先定位再修复并跑测试",
            "plan": [
                {"step": "读取配置与入口", "status": "in_progress"},
                {"step": "修复边界条件", "status": "in_progress"},  # Second unowned in_progress -> pending
                {"step": "运行回归测试", "status": "pending"},
            ],
        })
        self.assertTrue(first["ok"])
        self.assertEqual([s["status"] for s in first["plan"]], ["in_progress", "pending", "pending"])
        first_ids = [s["id"] for s in first["plan"]]

        second = execute({
            "plan": [
                {"step": "读取配置与入口", "status": "completed"},
                {"step": "修复边界条件", "status": "in_progress"},
                {"step": "运行回归测试", "status": "pending"},
            ],
        })
        self.assertEqual([s["id"] for s in second["plan"]], first_ids)
        self.assertEqual((second["completed"], second["total"], second["active"]), (1, 3, "修复边界条件"))
        self.assertEqual(len(events), 2)
        self.assertEqual(events[-1][0], "plan")
        self.assertEqual(events[-1][1]["detail"], "先定位再修复并跑测试")

    def test_needs_structured_plan_distinguishes_chat_from_multi_step_work(self):
        self.assertFalse(needs_structured_plan("你好"))
        self.assertFalse(needs_structured_plan("今天星期几？"))
        self.assertTrue(needs_structured_plan("读取 auth 模块，修复 token 过期缺陷并运行单元测试验证"))
        self.assertTrue(needs_structured_plan("给我一份迁移步骤计划"))

    def test_debate_mode_runs_parallel_opening_then_cross_examination_then_consensus(self):
        live_events, replies = [], []
        seen_peer_counts = []
        lock = threading.Lock()

        def respond(messages, schemas=None):
            payload = json.loads(messages[-1]["content"])
            peers = payload["参考记录"]["本轮已发表的消息"]
            with lock:
                seen_peer_counts.append(len(peers))
            if "讨论总结" in messages[0]["content"] or "最后发言" in messages[0]["content"]:
                self.assertEqual(len(peers), 4)  # 2 opening + 2 cross-exam rebuttals
                return {"content": "共识：采用渐进迁移；分歧已收敛。"}
            if not peers:
                return {"content": "第一轮独立立论"}
            self.assertEqual(len(peers), 2)
            return {"content": "第二轮交叉质询补充"}

        model = Mock()
        model.chat.side_effect = respond
        control = GroupControl(lambda kind, **data: live_events.append((kind, data)))
        group = {
            "members": TEAM[:3],
            "mode": "debate",
            "executor": "b",
            "rules": {"parallelism": 2},
        }
        discuss(
            model,
            self.tools,
            group,
            "对比全量重写与渐进重构的技术风险",
            [],
            lambda k, m, p, t: replies.append((m["id"], p, t)) if k == "reply" else None,
            Mock(),
            control=control,
        )
        self.assertEqual([(m, p) for m, p, _ in replies], [
            ("b", "independent"),
            ("r", "independent"),
            ("b", "review"),
            ("r", "review"),
            ("h", "summary"),
        ])
        plan_snapshots = [data["plan"] for kind, data in live_events if kind == "plan"]
        self.assertGreaterEqual(len(plan_snapshots), 2)
        self.assertTrue(all(step["status"] == "completed" for step in plan_snapshots[-1]))

    def test_parallel_research_allows_read_only_workspace_tools_without_write_access(self):
        (self.space / "spec.md").write_text("架构代号：Polaris\n", encoding="utf-8")
        barrier = threading.Barrier(2, timeout=3)
        offered_sets = []
        lock = threading.Lock()

        def respond(messages, schemas=None):
            if "协作调度" in messages[0]["content"]:
                return {"content": json.dumps({
                    "mode": "parallel_research",
                    "steps": [
                        {"name": "工程师", "task": "读取 spec.md 核对实现模块"},
                        {"name": "评审员", "task": "读取 spec.md 核对边界风险"},
                    ],
                }, ensure_ascii=False)}
            names = {s["function"]["name"] for s in (schemas or [])}
            if messages[-1]["role"] == "tool":
                return {"content": "已确认代号 Polaris"}
            if "最后发言" in messages[0]["content"]:
                return {"content": "汇总：两位成员均核实了 Polaris"}
            with lock:
                offered_sets.append(names)
            barrier.wait()
            return {"tool_calls": [{"id": "r1", "function": {"name": "read_file", "arguments": '{"path":"spec.md"}'}}]}

        model = Mock()
        model.chat.side_effect = respond
        control = GroupControl(lambda *a, **k: None)
        traces = []
        group = {
            "members": TEAM[:3],
            "mode": "smart",
            "workspaceTools": True,
            "executor": "b",
            "rules": {"parallelism": 2},
        }
        spoken = []
        discuss(
            model,
            self.tools,
            group,
            "分别调研当前目录的 spec.md 架构设计与潜在风险",
            [],
            lambda k, m, p, t: spoken.append((m["id"], p)) if k == "reply" else None,
            lambda m, n, a, r: traces.append((m["id"], n, r["ok"])),
            control=control,
        )
        self.assertEqual(len(offered_sets), 2)
        for tool_set in offered_sets:
            self.assertIn("read_file", tool_set)
            self.assertNotIn("write_file", tool_set)
            self.assertNotIn("edit_file", tool_set)
            self.assertNotIn("run_command", tool_set)
        self.assertEqual(len(traces), 2)
        self.assertEqual([m for m, _ in spoken], ["b", "r", "h"])

    def test_edit_file_diagnostics_pinpoint_missing_or_duplicate_matches(self):
        (self.space / "sample.py").write_text("def alpha():\n    return 1\n\ndef beta():\n    return 1\n", encoding="utf-8")
        dup = self.tools.call("edit_file", {"path": "sample.py", "old": "return 1", "new": "return 2"})
        self.assertFalse(dup["ok"])
        self.assertIn("匹配了 2 处", dup["error"])

        near = self.tools.call("edit_file", {"path": "sample.py", "old": "def beta():\n    return 999", "new": "def beta():\n    return 2"})
        self.assertFalse(near["ok"])
        self.assertIn("第 4 行附近", near["error"])

    def test_tool_receipt_compaction_shrinks_old_bulky_outputs_while_keeping_recent_intact(self):
        big_text = "A" * 30_000
        messages = [
            {"role": "system", "content": "sys"},
            {"role": "user", "content": "task"},
        ]
        for i in range(14):
            cid = f"c{i}"
            messages.append({"role": "assistant", "content": None, "tool_calls": [{"id": cid, "type": "function", "function": {"name": "read_file", "arguments": "{}"}}]})
            messages.append({"role": "tool", "tool_call_id": cid, "content": json.dumps({"ok": True, "path": f"f{i}.txt", "text": big_text})})
        compacted = compact_tool_messages(messages)
        early_tool = json.loads(compacted[3]["content"])
        recent_tool = json.loads(compacted[-1]["content"])
        self.assertTrue(early_tool.get("_compacted"))
        self.assertLess(len(early_tool["text"]), 1000)
        self.assertEqual(len(recent_tool["text"]), 30_000)

    def test_local_model_retries_once_on_transient_503_before_succeeding(self):
        model = object.__new__(LocalModel)
        model.base_url = "http://127.0.0.1:12346/v1"
        model._connect_timeout = 8
        model.on_delta = None
        model.on_tick = None
        model.on_usage = None
        model.model = "qwen-test"
        model.temperature = 0
        model.max_tokens = 1024
        model.http = Mock()

        err_503 = urllib.error.HTTPError("http://127.0.0.1:12346/v1/chat/completions", 503, "busy", {}, io.BytesIO(b"warming up"))
        ok_stream = io.BytesIO(b'{"choices":[{"message":{"content":"recovered"}}]}')
        ok_stream.headers = {"Content-Type": "application/json"}
        import contextlib
        model.http.open.side_effect = [err_503, contextlib.nullcontext(ok_stream)]

        with patch("agent.time.sleep"):
            reply = model.chat([{"role": "system", "content": "s"}, {"role": "user", "content": "u"}], [])
        self.assertEqual(reply["content"], "recovered")
        self.assertEqual(model.http.open.call_count, 2)

    def test_persistent_codex_model_reuses_live_server_and_recovers_on_broken_pipe(self):
        created = []

        class FakeServer:
            def __init__(self):
                self.proc = Mock()
                self.proc.poll.return_value = None
                self.efforts = {"gpt-codex": ["medium", "high"]}
                self.calls = 0
                self.closed = False
                created.append(self)

            def __enter__(self):
                return self

            def __exit__(self, *args):
                self.closed = True

            def models(self):
                return ["gpt-codex"]

            def complete(self, name, instructions, text, schema):
                self.calls += 1
                if len(created) == 1 and self.calls == 2:
                    raise AgentError("Codex 进程已断开。")
                return "稳定回复", {"prompt_tokens": 10, "completion_tokens": 5}

        with patch("model_providers.CodexServer", FakeServer), \
             patch("model_providers._DEFAULT_CODEX_ENTER", FakeServer.__enter__):
            cm = CodexModel("gpt-codex", None)
            msgs = [{"role": "system", "content": "sys"}, {"role": "user", "content": "step1"}]
            self.assertEqual(cm.chat(msgs, [])["content"], "稳定回复")
            self.assertEqual(len(created), 1)
            # Second call triggers a broken pipe on server #1 and transparently respawns server #2
            self.assertEqual(cm.chat(msgs, [])["content"], "稳定回复")
            self.assertEqual(len(created), 2)
            self.assertTrue(created[0].closed)
            # Third call reuses server #2 without spawning a third
            self.assertEqual(cm.chat(msgs, [])["content"], "稳定回复")
            self.assertEqual(len(created), 2)
            cm.close()
            self.assertTrue(created[1].closed)


if __name__ == "__main__":
    unittest.main()
