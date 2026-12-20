import json
import unittest
from pathlib import Path
from unittest.mock import Mock

from group_chat import discuss, participants, roster_from


MEMBERS = [{"id": "h", "name": "主持人", "role": "汇总"},
           {"id": "b", "name": "工程师", "role": "提出方案"},
           {"id": "r", "name": "评审员", "role": "复核"}]


class GroupChatTests(unittest.TestCase):
    def run_group(self, mode, prompt):
        requests, published = [], []
        tools = Mock(workspace=Path("/tmp"))
        model = Mock()

        def respond(messages, schemas=None):
            envelope = json.loads(messages[-1]["content"])
            requests.append((schemas, list(envelope["参考记录"]["本轮已发表的消息"])))
            return {"content": f"reply-{len(requests)}"}

        model.chat.side_effect = respond
        group = {"mode": mode, "members": MEMBERS, "executor": "b"}
        discuss(model, tools, group, prompt, [], lambda kind, m, p, text: published.append((kind, m["id"])), Mock())
        return requests, [who for kind, who in published if kind == "reply"]

    def test_members_see_prior_replies_before_host_synthesizes(self):
        calls, speakers = self.run_group("discussion", "讨论一下")
        self.assertEqual(speakers, ["b", "r", "h"])
        self.assertEqual([len(seen) for _, seen in calls], [0, 1, 2])
        self.assertEqual(calls[-1][1][0], {"speaker": "工程师", "text": "reply-1"})
        offered = [[s["function"]["name"] for s in schemas] for schemas, _ in calls]
        self.assertEqual(offered, [["handoff_to_member"], ["handoff_to_member"], []])

    def test_independent_peers_do_not_see_one_another_but_host_does(self):
        calls, speakers = self.run_group("independent", "给出建议")
        self.assertEqual(speakers, ["b", "r", "h"])
        self.assertEqual([len(seen) for _, seen in calls], [0, 0, 2])

    def test_mentions_select_only_named_members_once_in_text_order(self):
        _, speakers = self.run_group("mention", "＠评审员 和 @工程师 看一下，@评审员")
        self.assertEqual(speakers, ["r", "b"])
        with self.assertRaises(ValueError):
            participants(MEMBERS, "mention", "你好")
        with self.assertRaises(ValueError):
            participants(MEMBERS, "discussion", "@不存在 请回应")

    def test_duplicate_display_names_cannot_misdirect_mentions(self):
        with self.assertRaises(ValueError):
            roster_from({"members": [MEMBERS[0], {**MEMBERS[1], "name": "主持人"}]})

    def test_discussion_only_rejects_unadvertised_write_calls(self):
        tools = Mock(workspace=Path("/tmp"))
        model = Mock()
        model.chat.side_effect = [
            {"tool_calls": [{"id": "bad", "function": {"name": "write_file", "arguments": '{"path":"x","content":"bad"}'}}]},
            {"content": "没有写入"}]
        discuss(model, tools, {"members": MEMBERS}, "@工程师 讨论", [], Mock(), Mock())
        tools.call.assert_not_called()
        self.assertFalse(json.loads(model.chat.call_args.args[0][-1]["content"])["ok"])

    def test_handoff_reorders_peers_shares_receipts_and_preserves_one_executor(self):
        member = {"id": "e", "name": "编辑", "role": "编辑"}
        tools = Mock(workspace=Path("/tmp"))
        tools.call.return_value = {"ok": True, "path": "notes.txt", "bytes_written": 9}
        model = Mock()
        events, handoffs, inputs = [], [], []
        def respond(messages, schemas=None):
            if messages[-1]["role"] == "tool":
                return {"content": "我的部分已完成"}
            env = json.loads(messages[-1]["content"])
            inputs.append((env, [s["function"]["name"] for s in schemas]))
            if len(inputs) == 1:
                return {"tool_calls": [
                    {"function": {"name": "write_file", "arguments": {"path": "notes.txt", "content": "work"}}},
                    {"function": {"name": "handoff_to_member", "arguments": {"to": "编辑", "task": "核对 notes.txt"}}}]}
            return {"content": "已核对"}
        model.chat.side_effect = respond
        discuss(model, tools, {"mode": "discussion", "members": MEMBERS + [member], "workspaceTools": True, "executor": "b"},
                "完成并复核", [], lambda k, m, p, t: events.append((k, m["id"])), Mock(),
                on_handoff=lambda src, dst, task: handoffs.append((src["id"], dst["id"], task)))
        self.assertEqual([m for k, m in events if k == "reply"], ["b", "e", "r", "h"])
        self.assertEqual(handoffs, [("b", "e", "核对 notes.txt")])
        self.assertEqual(inputs[1][0]["参考记录"]["交给你的事项"]["事项"], "核对 notes.txt")
        self.assertEqual(inputs[1][0]["参考记录"]["本轮工具回执"][0]["路径"], "notes.txt")
        self.assertEqual(["write_file" in schemas for _, schemas in inputs], [True, False, False, False])
        self.assertNotIn("handoff_to_member", inputs[-1][1])

    def test_mentions_and_independent_replies_do_not_offer_handoff(self):
        for mode, prompt in (("discussion","@评审员 单独回答"), ("independent","各自作答")):
            calls, speakers = self.run_group(mode, prompt)
            self.assertTrue(all(schemas == [] for schemas, _ in calls))
            if mode == "discussion":
                self.assertEqual(speakers, ["r"])

    def test_reciprocal_requests_finish_with_one_summary(self):
        events, schemas_seen = [], []
        model = Mock()
        def respond(messages, schemas=None):
            if messages[-1]["role"] == "tool":
                return {"content": "已交接"}
            menu = next((s["function"] for s in schemas if s["function"]["name"] == "handoff_to_member"), None)
            if menu:
                targets = menu["parameters"]["properties"]["to"]["enum"]
                schemas_seen.append(targets)
                return {"tool_calls": [{"function": {"name": "handoff_to_member",
                        "arguments": {"to": targets[0], "task": "复核结论"}}}]}
            return {"content": "结束"}
        model.chat.side_effect = respond
        discuss(model, Mock(workspace=Path("/tmp")), {"mode":"discussion", "members": MEMBERS}, "讨论", [],
                lambda k,m,p,t: events.append((k,m["id"],p)), Mock())
        replies = [(m,p) for k,m,p in events if k=="reply"]
        self.assertEqual(replies[-1], ("h","summary"))
        self.assertEqual(sum(p=="summary" for _,p in replies), 1)
        self.assertLessEqual(len(replies), len(MEMBERS)+2)
