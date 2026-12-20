import json
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from desktop.bridge import run_request


class ChatRoutingTests(unittest.TestCase):
    def dispatch(self, **fields):
        model = Mock(model="local-test")
        model.chat.return_value = {"content": "收到"}
        request = {"op": "run", "workspace": "/tmp", "prompt": "@评审员 看看这条建议", **fields}
        with patch("desktop.bridge.LocalModel", return_value=model), \
             patch("desktop.bridge.ExtensionTools", return_value=Mock(workspace=Path("/tmp"))), \
             patch("desktop.bridge.threading.Thread.start"), patch("desktop.bridge.emit") as emit:
            run_request(request)
        self.assertEqual(model.chat.call_count, 1)
        return model.chat.call_args.args[0], emit.call_args_list

    def test_member_dm_uses_only_its_private_pairs_even_with_an_at_mention(self):
        prior = [{"role": "user", "content": "私聊草案"}, {"role": "assistant", "content": "私聊意见"}]
        messages, events = self.dispatch(
            contact={"name": "工程师", "role": "设计传感器"},
            history=prior, groupHistory=[{"speaker": "主持人", "text": "群内代号"}],
        )
        self.assertIn("工程师", messages[0]["content"])
        self.assertIn("设计传感器", messages[0]["content"])
        self.assertEqual(messages[1:-1], prior)
        self.assertNotIn("群内代号", json.dumps(messages, ensure_ascii=False))
        self.assertEqual([e.args[0] for e in events], ["model", "answer"])

    def test_group_mention_uses_group_history_and_stays_a_group_reply(self):
        group = {"mode": "discussion", "members": [
            {"id": "h", "name": "主持人", "role": "主持"},
            {"id": "r", "name": "评审员", "role": "复核"},
        ]}
        messages, events = self.dispatch(
            group=group, groupHistory=[{"speaker": "主持人", "text": "群内草案"}],
            history=[{"role": "user", "content": "私聊代号"}, {"role": "assistant", "content": "收到"}],
        )
        self.assertIn("群内草案", messages[-1]["content"])
        self.assertNotIn("私聊代号", json.dumps(messages, ensure_ascii=False))
        self.assertEqual([e.args[0] for e in events], ["model", "speaking", "reply", "done"])
        self.assertEqual(events[-2].kwargs["member"], "r")
        self.assertEqual(events[-2].kwargs["phase"], "reply")

    def test_ambiguous_recipient_is_rejected_before_inference(self):
        with self.assertRaisesRegex(ValueError, "收件人"):
            run_request({"op": "run", "group": {}, "contact": {"name": "评审员", "role": "复核"}})

    def test_group_review_uses_configured_executor_ignoring_mentions_in_code(self):
        group = {"mode": "mention", "executor": "b", "members": [
            {"id": "h", "name": "主持人", "role": "主持"},
            {"id": "b", "name": "工程师", "role": "执行"},
        ]}
        messages, events = self.dispatch(gitReview=True, group=group, prompt="引用代码\n@decorator\n我的反馈\n检查这一行")
        self.assertIn("@decorator", messages[-1]["content"])
        self.assertEqual([event.kwargs["member"] for event in events if event.args[0] == "reply"], ["b"])
