import unittest
from unittest.mock import patch
from agent import LocalModel, AgentError, profile_model, restrict_tools
from desktop.bridge import group_message, run_request
from group_chat import discuss
from pathlib import Path
from types import SimpleNamespace


class Profiles(unittest.TestCase):
    def setUp(self):
        self.sent = []
        def respond(_, path, payload=None):
            if path == 'models':
                return {"data": [{"id": "qwen"}, {"id": "alternative"}]}
            self.sent.append(payload)
            return {"choices": [{"message": {"content": "你好"}}]}
        self.patch = patch.object(LocalModel, 'request', respond)
        self.patch.start()
        self.addCleanup(self.patch.stop)
        self.config = dict(model="alternative", temperature=0.4, maxTokens=1024, prompt="只给结论", tools="off")

    def test_member_settings_affect_real_request_and_do_not_mutate_default(self):
        base = LocalModel()
        other = profile_model(base, self.config)
        other.chat([], [])
        base.chat([], [])
        self.assertEqual([(p["model"], p["temperature"], p["max_tokens"]) for p in self.sent],
                         [("alternative", 0.4, 1024), ("qwen", 0, 4096)])
        for value in [dict(model="missing"), dict(maxTokens=True), dict(temperature=3), dict(tools="unknown")]:
            with self.assertRaises((ValueError, AgentError)):
                profile_model(base, value)
        self.assertEqual(restrict_tools(set(), {"tools": "readOnly"}), set())
        self.assertEqual(restrict_tools(None, self.config), set())
        self.assertNotIn("run_command", restrict_tools(None, {"tools": "readOnly"}))

    def test_direct_and_group_use_same_profile_and_separate_histories(self):
        member = dict(id="h", name="主持人", role="主持", settings=self.config)
        with patch("desktop.bridge.threading.Thread.start"), patch("desktop.bridge.emit"):
            run_request({"op": "run", "workspace": "/tmp", "prompt": "你好", "contact": member})
        group = dict(members=[member, dict(id="b", name="工程师", role="设计")], mode="discussion", workspaceTools=True)
        for target in ("主持人", "工程师"):
            discuss(LocalModel(), SimpleNamespace(workspace=Path("/tmp")), group, "@"+target+" 你好", [],
                    lambda *args: None, lambda *args: None)
        for p in self.sent[:2]:
            self.assertIn("只给结论", p["messages"][0]["content"])
            self.assertEqual(p["model"], "alternative")
            self.assertNotIn("tools", p)
        self.assertEqual(self.sent[2]["model"], "qwen")
        self.assertNotIn("只给结论", self.sent[2]["messages"][0]["content"])

    def test_same_agent_threads_send_only_their_own_records_to_the_model(self):
        member = dict(id="author", name="文案", role="编写说明", settings=self.config)
        shared = "Agent 长期记忆 · 使用简体中文"
        with patch("desktop.bridge.threading.Thread.start"), patch("desktop.bridge.emit"):
            for topic in ("校对目录", "修改封面"):
                run_request(dict(op="run", workspace="/tmp", prompt="继续", contact=member,
                                 context=[shared, "本会话记忆 · " + topic, "任务（待办）" + topic],
                                 history=[dict(role="user", content=topic), dict(role="assistant", content="收到")]))
        for payload, own, other in zip(self.sent, ("校对目录", "修改封面"), ("修改封面", "校对目录")):
            system = payload["messages"][0]["content"]
            self.assertIn(shared, system)
            self.assertIn("本会话记忆 · " + own, system)
            self.assertIn("任务（待办）" + own, system)
            self.assertNotIn(other, str(payload["messages"]))
        self.assertEqual(len(self.sent), 2)

    def test_local_group_post_only_routes_a_direct_request(self):
        for prompt, expected in [
            ("你能在协助小组里发个你好吗", ("协助小组", "你好")),
            ("在协作小组里发个你好", ("协作小组", "你好")),
            ("帮我在群里说「大家好吗？」", ("", "大家好吗？")),
            ("请往「协作小组」发消息：明天 9 点开会", ("协作小组", "明天 9 点开会")),
            ("发到群里：你好", ("", "你好")),
            ("请你在群里发个你好", ("", "你好")),
            ("在群里发消息：大家好吗？", ("", "大家好吗？")),
            ("帮我在群里发个消息", None),
            ("给我说个笑话", None),
            ("在文件夹里发个文件", None),
            ("你能在群里发消息吗", None),
            ("不要在群里发你好", None),
            ("他让我在群里发你好", None),
            ("群里刚才说了什么？", None),
            ("你能在微信里发消息吗", None)]:
            self.assertEqual(group_message(prompt), expected, prompt)

    def test_group_post_requires_approval_and_does_not_disclose_history(self):
        contact = dict(name="主持人", role="主持", sourceGroup=dict(id="studio", title="协作小组"))
        for allow in (False, True):
            queue = []
            def event(kind, **fields):
                queue.append((kind, fields))
            def decision():
                return {"op": "decision", "id": queue[-1][1]["id"], "allow": allow}
            with patch("desktop.bridge.threading.Thread.start"), patch("desktop.bridge.emit", event), \
                    patch("desktop.bridge.queue.Queue.get", side_effect=decision):
                run_request(dict(op="run", workspace="/tmp", prompt="你能在协助小组里发个你好吗",
                                 history=[dict(role="user", content="私密记录"), dict(role="assistant", content="仅限私聊")],
                                 contact=contact))
            self.assertEqual([e[0] for e in queue], ["model", "approval", "answer"])
            preview = queue[1][1]
            self.assertEqual((preview["name"], preview["command"], preview["target"], preview["label"]),
                             ("groupPost", "你好", "studio", "协作小组"))
            self.assertNotIn("私密记录", str(queue))
            self.assertEqual("已发送" in queue[-1][1]["text"], allow)
        self.assertEqual(self.sent, [])

    def test_removed_or_unrelated_group_never_triggers_fallback_commands(self):
        for source in (None, dict(id="studio", title="项目讨论")):
            with patch("desktop.bridge.threading.Thread.start"), patch("desktop.bridge.emit") as emit:
                run_request(dict(op="run", workspace="/tmp", prompt="你能在协助小组里发个你好吗",
                                 contact=dict(name="主持人", role="主持", sourceGroup=source)))
            self.assertEqual([e.args[0] for e in emit.call_args_list], ["model", "answer"])
            self.assertIn("未发送", emit.call_args_list[-1].kwargs["text"])
        self.assertEqual(self.sent, [])

    def test_different_model_for_member_overrides_default_without_changing_another_member(self):
        group = dict(mode="discussion", members=[dict(id="h", name="主持人", role="主持"),
                   dict(id="b", name="工程师", role="设计", settings={"model": "qwen"})])
        with patch("desktop.bridge.threading.Thread.start"), patch("desktop.bridge.emit"):
            run_request(dict(op="run", workspace="/tmp", prompt="依次发言", defaultModel="alternative", group=group))
        self.assertEqual([p["model"] for p in self.sent], ["qwen", "alternative"])
        self.assertNotIn("settings", group["members"][0])

    def test_generated_post_uses_only_internal_preview_and_returns_the_approved_text(self):
        for allow in (False, True):
            calls, events = [], []
            def respond(model, path, payload=None):
                if path == "models":
                    return {"data": [{"id": "qwen"}]}
                calls.append(payload)
                return {"choices": [{"message": {"tool_calls": [
                    dict(id="1", function=dict(name="send_to_group", arguments='{"text": "周五见"}'))]}}]}
            def event(kind, **fields):
                events.append((kind, fields))
            def decide():
                return {"op": "decision", "id": events[-1][1]["id"], "allow": allow}
            with patch.object(LocalModel, "request", respond), patch("desktop.bridge.threading.Thread.start"), \
                    patch("desktop.bridge.emit", event), patch("desktop.bridge.queue.Queue.get", side_effect=decide):
                run_request(dict(op="run", workspace="/tmp", prompt="把周五见转告给协作小组",
                                 contact=dict(name="主持人", role="主持", sourceGroup=dict(id="a", title="协作小组"))))
            self.assertEqual(len(calls), 1)
            self.assertEqual([s["function"]["name"] for s in calls[0]["tools"]], ["send_to_group"])
            self.assertEqual([e[0] for e in events], ["model", "usage", "approval", "answer"])
            self.assertEqual(events[2][1]["command"], "周五见")
            self.assertEqual(events[-1][1]["text"], "已发送到「协作小组」：周五见" if allow else "未发送到群聊。")
