"""Only synthetic data. No server, credentials, user directory or MCP."""
import json
import threading
import unittest
from unittest.mock import patch

from private_team import PrivateTeam


class PrivateDispatchTests(unittest.TestCase):
    def run_drafts(self, *, width=2, repeat_owner=False, fail=None, read_ok=True, view="names", contacts=None):
        members = [dict(id="r", name="查阅员", role="核对"), dict(id="w", name="撰稿员", role="文案")]
        group = {"mode": "roundtable", "members": members, "rules": {"parallelism": width}}
        config = {"executorID": "r", "writerID": "w", "reasoningModel": "gpt-6-luna"}
        events, payloads, usages = [], [], []
        team = PrivateTeam(dict(group=group, prompt="查生日并写两份稿 测试暗号"), members, members[0],
                           config, lambda k, **d: events.append((k, d)), lambda u, m: usages.append(m))
        jobs = [dict(title="甲稿", instructions="draft-A", member="owner" if repeat_owner else "writer"),
                dict(title="乙稿", instructions="draft-B", member="owner")]
        step = dict(action="day", drafts=jobs, args=dict(view=view))
        receipt = {"ok": read_ok, "structured": {"contacts": ["示例甲"] if contacts is None else contacts},
                   "output": "raw-private-marker"}
        gate = threading.Barrier(2) if width > 1 and not repeat_owner else None

        class Model:
            def __enter__(self):
                return self
            def __exit__(self, *args):
                pass
            def models(self):
                return ["gpt-6-luna"]
            def complete(self, model, system, body, schema):
                payloads.append((system, body))
                if gate:
                    gate.wait(timeout=0.6)
                if system == fail:
                    raise ValueError("private-error-marker")
                return json.dumps({"draft": "可供审阅的文字"}), {}

        with patch("private_turn.CodexServer", Model):
            team.before_read(step)
            self.assertEqual(payloads, [])
            team.finish_read(step, receipt, "本轮回执", "{}", read_ok)
        return events, payloads, usages

    def test_two_template_workers_share_no_raw_context_and_commit_in_order(self):
        events, payloads, usages = self.run_drafts()
        self.assertEqual([d["models"] for k,d in events if k == "parallel"], [["w", "r"]])
        self.assertEqual(usages, ["w", "r"])
        self.assertEqual(len(payloads), 2)
        for marker in ("示例甲", "raw-private-marker", "测试暗号", "查阅员", "撰稿员"):
            self.assertNotIn(marker, str(payloads))
        replies = [d for k,d in events if k == "reply"]
        self.assertEqual([r["member"] for r in replies], ["r", "w", "r"])
        self.assertTrue(all("示例甲" in r["text"] and "可供审阅" in r["text"] for r in replies[1:]))
        self.assertEqual(events[-1][0], "done")

    def test_scope_limits_and_invalid_contacts_prohibit_generation(self):
        for args in [dict(read_ok=False), dict(view="count"), dict(contacts=["bad-123"])]:
            events, payloads, _ = self.run_drafts(**args)
            self.assertEqual(payloads, [])
            self.assertNotIn("parallel", [k for k,_ in events])
            self.assertNotIn("bad-123", str(events))

    def test_one_failure_preserves_other_reply_and_no_exception_content(self):
        events, payloads, usages = self.run_drafts(fail="draft-A")
        self.assertEqual([d["ok"] for k,d in events if k == "tool"], [False, True])
        self.assertEqual(usages, ["r"])
        self.assertEqual(len(payloads), 2)
        self.assertNotIn("private-error-marker", str(events))

    def test_width_one_serializes_and_writer_can_only_own_one_running_draft(self):
        for args in [dict(width=1), dict(repeat_owner=True)]:
            events, payloads, _ = self.run_drafts(**args)
            self.assertEqual([p[0] for p in payloads if p[0].startswith("draft-")], ["draft-A", "draft-B"])
            self.assertNotIn("parallel", [k for k,_ in events])
