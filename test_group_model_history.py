"""Group model captions follow the client used for each speaker, including live runs."""
import json
import os
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch

from agent import LocalModel
from desktop import bridge
from model_providers import APIModel, CodexModel, CompatibleModel


class GroupModelHistory(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.members = [
            dict(id="h", name="主持人", role="归纳"),
            dict(id="b", name="工程师", role="执行", settings=dict(provider="local", model="second")),
            dict(id="r", name="评审员", role="复核", settings=dict(provider="codex", model="gpt-test")),
        ]
        self.group = dict(mode="discussion", members=self.members, live=True)

    def execute(self, prompt, **extra):
        events = []
        def emit(kind, **fields):
            events.append(json.loads(json.dumps(dict(kind=kind, **fields))))

        def request(client, path, payload=None):
            if path == "models":
                return dict(data=[dict(id="qwen"), dict(id="second")])
            if "peerPost" in extra:
                text = json.dumps(dict(action="speak", intent="assist", text="建议先检查备份盘空间。"))
            else:
                text = "本机答复"
            return {"choices": [{"message": {"content": text}}]}

        def cloud(client, messages, schemas=None):
            return {"content": "模拟远程答复"}

        with patch.dict(os.environ, LOCAL_AGENT_SUPPORT_DIR=str(self.root / "state"), LOCAL_AGENT_MEMORY_WORKSPACE=""), \
                patch.object(bridge, "threading", Event=threading.Event, Lock=threading.Lock), \
                patch.object(bridge, "emit", emit), patch.object(LocalModel, "request", request), \
                patch.object(APIModel, "chat", cloud), patch.object(CodexModel, "chat", cloud), \
                patch.object(CompatibleModel, "chat", cloud):
            bridge.run_request(dict(op="run", workspace=str(self.root), prompt=prompt, group=self.group, **extra))
        self.assertEqual(events[-1]["kind"], "done")
        self.live = {row["member"]: row["replyModel"] for row in events if row["kind"] == "memberModel"}
        return [row for row in events if row["kind"] == "reply"]

    def test_parallel_members_and_host_summary(self):
        self.group.update(mode="independent", rules=dict(parallelism=2))
        rows = self.execute("请分别提出建议", defaultModel="host-test", defaultProvider="openai", allowCloud=True)
        expected = {"h": dict(name="host-test", provider="openai"),
                    "b": dict(name="second", provider="local"), "r": dict(name="gpt-test", provider="codex")}
        self.assertEqual(self.live, expected)
        self.assertEqual([(r["member"], r["phase"]) for r in rows],
                         [("b", "independent"), ("r", "independent"), ("h", "summary")])
        self.assertEqual({r["member"]: r["replyModel"] for r in rows}, expected)

    def test_local_only_routes_cloud_profiles_without_relabeling_local_overrides(self):
        self.group["rules"] = dict(localOnly=True)
        rows = self.execute("依次发言", defaultProvider="compatible", defaultModel="remote")
        self.assertEqual([r["replyModel"] for r in rows],
                         [dict(name=n, provider="local") for n in ("second", "qwen", "qwen")])
        self.assertEqual(self.members[2]["settings"]["provider"], "codex")

    def test_mention_and_local_auto_reply_use_separate_request_snapshots(self):
        self.group.update(mode="smart", peerInitiative=True)
        self.members[2]["settings"] = dict(provider="compatible", model="reviewer")
        single = self.execute("@评审员 请补充看法", allowCloud=True)
        self.assertEqual([row["replyModel"] for row in single], [dict(name="reviewer", provider="compatible")])
        post = dict(member="b", name="工程师", text="@评审员 我计划每天自动备份。")
        rows = self.execute("群内消息", peerPost=post)
        self.assertEqual([(row["member"], row["replyModel"]) for row in rows],
                         [("r", dict(name="qwen", provider="local"))])

    def test_no_model_for_permission_receipt_or_synthetic_summary(self):
        self.members[0]["settings"] = dict(provider="local", model="second", tools="off")
        rows = self.execute("创建群聊「晨会」", chatDirectory=dict(groups=[], agents=[]))
        self.assertEqual(len(rows), 1)
        self.assertNotIn("replyModel", rows[0])
        self.assertEqual(self.live, {})
        log = bridge.GroupModelLog(live=False)
        client = LocalModel.__new__(LocalModel)
        client.model = "planner"
        log.record("h", client)
        self.assertFalse(log.reply_fields(dict(id="h", systemReceipt=True)))


if __name__ == "__main__":
    unittest.main()
