"""Exercise roundtable routing, real tool permissions and the desktop event stream."""
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import Mock, patch

from agent import AgentError
from desktop import bridge
from live_group import GroupControl
from test_smart_group import TEAM


READ = {"read_file", "list_files", "search_text", "read_spill", "session_search"}
MUTATE = {"write_file", "edit_file", "run_command", "mac_ui", "mac_app", "memory",
          "skill_manage", "export_result", "export_materials"}
BOARD = {"ask_peer_help", "propose_requirement", "raise_issue", "address_blackboard_item"}
TASK = "请工程师实现并写入 limit.txt，由评审员复核边界，必要时向设计师求助。"
REVIEW = dict(action="speak", speaker="评审员", intent="supervise", target="工程师", focus="核对边界")
CONVERGE = dict(action="converge")


def tool(key, name, **arguments):
    return {"id": key, "function": {"name": name, "arguments": arguments}}


def address(key, item, status, note):
    return tool(key, "address_blackboard_item", id=item, status=status, note=note)


class RoundtableTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        root = Path(directory.name).resolve()
        self.work = root / "project"
        self.work.mkdir()
        env = patch.dict(os.environ, LOCAL_AGENT_SUPPORT_DIR=str(root / "support"), LOCAL_AGENT_MEMORY_WORKSPACE="")
        env.start()
        self.addCleanup(env.stop)

    def events_for(self, kind):
        return [event for event in self.events if event["kind"] == kind]

    def turn(self, respond=None, *, prompt=TASK, routes=(CONVERGE,), plan=None, gate=None, **options):
        self.events, self.calls, self.routers, self.receipts = [], [], [], {}
        self.model = Mock(model="fixture", models=["fixture"])
        choices = iter(routes)

        def emit(kind, **fields):
            # Capture each snapshot as it would have crossed the JSON pipe.
            self.events.append(json.loads(json.dumps(dict(kind=kind, **fields))))

        self.control = GroupControl(emit)

        def answer(messages, schemas):
            system = messages[0]["content"]
            if "圆桌选人" in system:
                self.assertEqual(schemas, [])
                self.routers.append(json.loads(messages[-1]["content"]))
                choice = next(choices, None)
                self.assertIsNotNone(choice, "有待处理事项或已收敛时不应再询问路由器")
                return {"content": json.dumps(choice, ensure_ascii=False)}
            if "协作调度" in system:
                self.assertIsNotNone(plan, "显式圆桌和单人点名不应运行智能规划")
                self.assertEqual(schemas, [])
                self.assertIn("roundtable", system)
                return {"content": json.dumps(plan, ensure_ascii=False)}
            speaking = self.events_for("speaking")[-1]
            member, phase = speaking["member"], speaking["phase"]
            results = {m["tool_call_id"]: json.loads(m["content"]) for m in messages if m["role"] == "tool"}
            self.receipts.update(results)
            if not results:
                offered = {schema["function"]["name"] for schema in schemas}
                self.calls.append((member, phase, json.loads(messages[-1]["content"]), offered))
            value = respond(member, phase, results) if respond else None
            if isinstance(value, list):
                return {"tool_calls": value}
            return {"content": value or "这是我的意见。"}

        self.model.chat.side_effect = answer
        group = dict(members=TEAM, mode="roundtable", executor="b", workspaceTools=True, live=True)
        group.update(options)
        # Feed redirects through GroupControl directly, without starting a stdin reader.
        with patch.object(bridge, "LocalModel", return_value=self.model), \
                patch.object(bridge, "threading", Event=threading.Event), \
                patch.object(bridge, "GroupControl", return_value=self.control), \
                patch.object(bridge, "emit", emit):
            bridge.run_request(dict(op="run", workspace=str(self.work), prompt=prompt,
                                    group=group, verificationGate=gate))
        self.assertEqual(self.events[-1]["kind"], "done")
        return [(row["member"], row["phase"]) for row in self.events_for("reply")]

    def test_review_help_improvement_and_independent_verification(self):
        (self.work / "spec.md").write_text("上限 42，含端点", encoding="utf-8")

        def respond(member, phase, results):
            # A speaker can change the purpose of their reply by asking a peer.
            # Drive this script by committed replies, then inspect the final phases.
            turn = len(self.events_for("reply"))
            if turn == 0 and not results:
                return [tool("draft", "write_file", path="limit.txt", content="40")]
            if turn == 1 and not results:
                return [tool("req", "propose_requirement", to="工程师", title="包含端点", reason="明确边界"),
                        tool("issue", "raise_issue", to="工程师", issue="上限偏低", suggestion="对照 spec.md")]
            if turn == 2 and not results:
                return [tool("help", "ask_peer_help", to="设计师", question="请查 spec.md 里的准确上限")]
            if turn == 3:
                if not results:
                    return [tool("lookup", "read_file", path="spec.md"),
                            tool("forbidden", "write_file", path="denied.txt", content="越权写入")]
                if "answer" not in results:
                    self.assertEqual(results["lookup"]["text"], "上限 42，含端点")
                    return [address("answer", "H1", "answered", results["lookup"]["text"])]
                return "规范要求上限 42，含端点。"
            if turn == 4:
                if not results:
                    return [tool("fix", "edit_file", path="limit.txt", old="40", new="42（含）")]
                if "fulfilled" not in results:
                    self.assertTrue(results["fix"]["ok"])
                    return [address("fulfilled", "R1", "fulfilled", "已标注包含端点"),
                            address("improved", "I1", "improved", "调整为 42"),
                            address("self_check", "I1", "verified", "自行验收")]
            if turn == 5:
                if not results:
                    return [tool("inspect", "read_file", path="limit.txt")]
                if "verified" not in results:
                    self.assertEqual(results["inspect"]["text"], "42（含）")
                    return [address("verified", "I1", "verified", "文件内容符合规范")]
            if phase == "summary":
                return "上限 42，包含端点。"

        self.assertEqual(self.turn(respond, routes=[REVIEW, CONVERGE]), [
            ("b", "reply"), ("r", "supervise"), ("b", "ask_help"), ("d", "assist"),
            ("b", "improve"), ("r", "verify"), ("h", "summary")])
        self.assertEqual(len(self.routers), 2)
        self.assertEqual((self.work / "limit.txt").read_text(encoding="utf-8"), "42（含）")
        self.assertFalse((self.work / "denied.txt").exists())
        self.assertFalse(self.receipts["forbidden"]["ok"])
        self.assertFalse(self.receipts["self_check"]["ok"])
        for key in ("draft", "req", "issue", "help", "answer", "fulfilled", "improved", "verified"):
            self.assertTrue(self.receipts[key]["ok"], self.receipts[key])
        for member, phase, _, offered in self.calls[:-1]:
            self.assertTrue(READ <= offered, (member, phase, READ - offered))
            self.assertTrue(BOARD <= offered, (member, phase, BOARD - offered))
            if member == "b":
                self.assertIn("write_file", offered)
            else:
                self.assertFalse((MUTATE | {"execute_code"}) & offered, (member, phase, offered))
        self.assertFalse(self.calls[-1][3])
        self.assertEqual([e["member"] for e in self.events_for("toolStart") if e["name"] == "read_file"], ["d", "r"])

        snapshots = [row["blackboard"]["items"] for row in self.events_for("blackboard")]
        by_id = {item["id"]: item for item in snapshots[-1]}
        self.assertEqual({key: item["status"] for key, item in by_id.items()},
                         {"R1": "fulfilled", "H1": "answered", "I1": "verified"})
        self.assertEqual((by_id["H1"]["from"], by_id["H1"]["to"]), ("工程师", "设计师"))
        self.assertEqual((by_id["I1"]["from"], by_id["I1"]["to"]), ("评审员", "工程师"))
        self.assertTrue(any(item["id"] == "I1" and item["status"] == "improved"
                            for snapshot in snapshots for item in snapshot))
        verification = self.calls[-2][2]["参考记录"]["团队协作黑板"]
        self.assertIn("improved", str(verification))
        self.assertNotIn("verified", str(verification))
        summary = self.calls[-1][2]["参考记录"]
        self.assertIn("verified", str(summary["团队协作黑板"]))
        self.assertEqual(len(summary["本轮已发表的消息"]), 6)
        self.assertEqual([e.get("target") for e in self.events_for("reply")[1:-1]],
                         ["工程师", "设计师", "工程师", "评审员", "工程师"])
        handoffs = self.events_for("handoff")
        self.assertIn(("b", "d", "assist"), [(e["member"], e["target"], e["phase"]) for e in handoffs])
        contracts = [e for e in handoffs if (e["member"], e["target"]) == ("r", "b")]
        self.assertEqual([e["phase"] for e in contracts], ["requirement", "supervise"])
        self.assertLess(self.events.index(self.events_for("reply")[1]), self.events.index(contracts[0]))

    def test_reopened_issue_returns_to_owner_then_to_original_reviewer(self):
        def respond(member, phase, results):
            if results:
                return
            if phase == "supervise":
                return [tool("issue", "raise_issue", to="工程师", issue="没有说明上下限")]
            if phase == "improve":
                if "reopen" not in self.receipts:
                    return [address("first", "I1", "improved", "上限 42")]
                return [address("second", "I1", "improved", "下限 0，上限 42")]
            if phase == "verify":
                if "reopen" not in self.receipts:
                    return [address("reopen", "I1", "reopened", "还缺下限")]
                return [address("final", "I1", "verified", "上下限完整")]

        self.assertEqual(self.turn(respond, routes=[REVIEW, CONVERGE]), [
            ("b", "reply"), ("r", "supervise"), ("b", "improve"), ("r", "reopen"),
            ("b", "improve"), ("r", "verify"), ("h", "summary")])
        for key in ("first", "reopen", "second", "final"):
            self.assertTrue(self.receipts[key]["ok"], self.receipts[key])
        self.assertIn("reopened", str(self.calls[4][2]["参考记录"]["团队协作黑板"]))
        self.assertEqual(self.events_for("blackboard")[-1]["blackboard"]["items"][0]["status"], "verified")

    def test_concrete_assistance_with_a_successful_lookup_automatically_answers_help(self):
        (self.work / "layout.txt").write_text("最小宽度 400 像素", encoding="utf-8")
        members = [*TEAM[:3], dict(TEAM[3], settings={"maxReplies": 1})]
        cases = [
            ("layout.txt", "布局规范的最小宽度是 400 像素。", "answered"),
            ("missing.txt", "布局规范的最小宽度是 400 像素。", "open"),
            ("layout.txt", "不确定布局的实际宽度，待确认。", "open"),
        ]
        for path, text, status in cases:
            with self.subTest(path=path, text=text):
                def respond(member, phase, results):
                    if member == "b" and not results:
                        return [tool("ask", "ask_peer_help", to="设计师", question="布局最小宽度是多少？")]
                    if member == "d":
                        if not results:
                            return [tool("lookup", "read_file", path=path)]
                        return text

                replies = self.turn(respond, prompt="请工程师分析布局尺寸", members=members)
                self.assertEqual(replies, [("b", "ask_help"), ("d", "assist"), ("h", "summary")])
                self.assertEqual(set(self.receipts), {"ask", "lookup"})
                self.assertEqual(self.receipts["lookup"]["ok"], path == "layout.txt")
                item, = self.events_for("blackboard")[-1]["blackboard"]["items"]
                self.assertEqual((item["id"], item["status"]), ("H1", status))
                if status == "answered":
                    self.assertIn("400", item["resolution"])
                else:
                    self.assertIn("H1", self.events_for("reply")[-1]["text"])

    def test_clarification_returns_to_proposer_then_owner_fulfills_the_same_requirement(self):
        def respond(member, phase, results):
            if results:
                return
            if member == "r" and "req" not in self.receipts:
                return [tool("req", "propose_requirement", to="工程师", title="界定最小宽度", reason="防止截断")]
            if member == "b" and "req" in self.receipts:
                if "question" not in self.receipts:
                    return [tool("question", "address_blackboard_item", id="R1", action="clarify",
                                 note="400 是否含外边距？")]
                return [tool("complete", "address_blackboard_item", id="R1", action="fulfill",
                             note="最小宽度 400，不含外边距")]
            if member == "r":
                return [tool("answer", "address_blackboard_item", id="R1", action="clarify",
                             note="不含外边距，按内容区净宽计")]

        replies = self.turn(respond, prompt="请工程师分析布局尺寸",
                            routes=[dict(REVIEW, intent="requirement"), CONVERGE])
        self.assertEqual([m for m, _ in replies], ["b", "r", "b", "r", "b", "h"])
        self.assertEqual([row["target"] for row in self.events_for("reply")[1:-1]],
                         ["工程师", "评审员", "工程师", "评审员"])
        for key in ("req", "question", "answer", "complete"):
            self.assertTrue(self.receipts[key]["ok"], self.receipts[key])
        snapshots = [row["blackboard"]["items"] for row in self.events_for("blackboard")]
        self.assertTrue(all(len(items) == 1 and items[0]["id"] == "R1" for items in snapshots))
        self.assertEqual([items[0]["status"] for items in snapshots], ["open", "open", "open", "fulfilled"])
        self.assertIn("含外边距", str(self.calls[3][2]["参考记录"]["团队协作黑板"]))
        self.assertIn("净宽", str(self.calls[4][2]["参考记录"]["团队协作黑板"]))

    def test_only_the_issuer_can_verify_even_if_another_peer_assists(self):
        def respond(member, phase, results):
            if results:
                return
            if member == "r" and phase == "supervise":
                return [tool("issue", "raise_issue", to="工程师", issue="缺少上限")]
            if member == "b" and phase == "improve" and "fix" not in self.receipts:
                return [tool("ask", "ask_peer_help", to="设计师", question="核对上限"),
                        address("fix", "I1", "improved", "已注明上限")]
            if member == "d":
                return [address("intruder", "I1", "verified", "代评审员验收"),
                        address("help", "H1", "answered", "上限 42")]
            if member == "r" and phase == "verify":
                return [address("judge", "I1", "verified", "上限符合要求")]

        self.turn(respond, routes=[REVIEW, CONVERGE])
        self.assertFalse(self.receipts["intruder"]["ok"])
        self.assertTrue(self.receipts["judge"]["ok"])
        assistant = next(ctx for member, _, ctx, _ in self.calls if member == "d")
        self.assertIn("improved", str(assistant["参考记录"]["团队协作黑板"]))

    def test_requirement_targets_original_member_and_cannot_grant_write_access(self):
        def respond(member, phase, results):
            if phase == "requirement" and not results:
                return [tool("req", "propose_requirement", to="工程师", title="写入 bad", reason="补充示例")]
            if phase == "improve" and not results:
                return [tool("bad", "write_file", path="bad", content="未经授权"),
                        address("response", "R1", "fulfilled", "以文字举例")]

        route = dict(REVIEW, intent="requirement", focus="提出需求")
        replies = self.turn(respond, prompt="请工程师分析限额方案", routes=[route, CONVERGE])
        self.assertIn(("r", "requirement"), replies)
        self.assertEqual(self.events_for("reply")[1]["target"], "工程师")
        self.assertTrue(self.receipts["response"]["ok"])
        self.assertFalse(self.receipts["bad"]["ok"])
        self.assertFalse((self.work / "bad").exists())
        for _, _, _, offered in self.calls:
            self.assertFalse(MUTATE & offered)

    def test_failed_real_check_prevents_even_the_issuer_from_verifying(self):
        def respond(member, phase, results):
            if results:
                return
            if phase == "reply":
                return [tool("draft", "write_file", path="limit.txt", content="40")]
            if phase == "supervise":
                return [tool("issue", "raise_issue", to="工程师", issue="上限应为 42")]
            if phase == "improve":
                return [tool("edit", "edit_file", path="limit.txt", old="40", new="41"),
                        address("attempt", "I1", "improved", "调整了上限")]
            if phase == "verify":
                return [address("invalid", "I1", "verified", "声称验收通过")]
            if phase == "summary":
                return "所有验收通过。"

        members = [TEAM[0], TEAM[1], dict(TEAM[2], settings={"maxReplies": 2})]
        gate = dict(enabled=True, autoRepair=False, command="/usr/bin/grep 42 limit.txt")
        replies = self.turn(respond, members=members, routes=[REVIEW], gate=gate)
        self.assertEqual(replies[-1], ("h", "summary"))
        self.assertNotIn(("r", "verify"), replies)
        self.assertTrue(self.receipts["attempt"]["ok"])
        self.assertFalse(self.receipts["invalid"]["ok"])
        self.assertEqual(self.events_for("blackboard")[-1]["blackboard"]["items"][0]["status"], "improved")
        report = self.events_for("delivery")[-1]["report"]
        self.assertEqual((report["status"], report["exitCode"]), ("failed", 1))
        self.assertEqual((self.work / "limit.txt").read_text(), "41")
        final = self.events_for("reply")[-1]["text"]
        self.assertNotIn("所有验收通过", final)
        self.assertIn("I1", final)

    def test_host_fallback_requires_a_real_pass_and_summary_uses_its_receipt(self):
        (self.work / "test_limit.py").write_text(
            "import unittest\nfrom pathlib import Path\n"
            "class TestLimit(unittest.TestCase):\n"
            "    def test_value(self): self.assertEqual(Path('limit.txt').read_text(), '42')\n",
            encoding="utf-8")
        members = [TEAM[0], TEAM[1], dict(TEAM[2], settings={"maxReplies": 1})]

        def respond(member, phase, results):
            if results:
                return
            if phase == "supervise":
                return [tool("issue", "raise_issue", to="工程师", issue="缺少路由边界")]
            if phase == "improve":
                return [tool("edit", "write_file", path="limit.txt", content="42"),
                        address("improved", "I1", "improved", "补上 42")]
            if phase == "verify":
                self.assertEqual(member, "h")
                return [address("checked", "I1", "verified", "已通过边界测试")]
            if phase == "summary":
                return "文件已写入，测试通过。"

        for enabled in (False, True):
            with self.subTest(enabled=enabled):
                self.turn(respond, prompt="请工程师讨论并写入 limit.txt，运行测试", members=members,
                          routes=[REVIEW, CONVERGE], gate=dict(enabled=enabled))
                self.assertTrue(self.receipts["edit"]["ok"])
                self.assertEqual("checked" in self.receipts, enabled)
                item = self.events_for("blackboard")[-1]["blackboard"]["items"][0]
                self.assertEqual(item["status"], "verified" if enabled else "improved")
                final = self.events_for("reply")[-1]["text"]
                if enabled:
                    report = self.events_for("delivery")[-1]["report"]
                    self.assertEqual(report["status"], "passed")
                    self.assertIn("Ran 1 test", report["outputExcerpt"])
                    self.assertIn("测试通过", final)
                else:
                    self.assertIn("待复核", final)
                    self.assertNotIn("测试通过", final)
                (self.work / "limit.txt").unlink()

    def test_host_can_read_while_assisting_but_has_no_tools_in_summary(self):
        route = dict(REVIEW, speaker="主持人", intent="assist")
        self.turn(routes=[route, CONVERGE])
        self.assertEqual([(m, p) for m, p, _, _ in self.calls if m == "h"],
                         [("h", "assist"), ("h", "summary")])
        self.assertTrue(READ <= self.calls[-2][3])
        self.assertFalse(MUTATE & self.calls[-2][3])
        self.assertFalse(self.calls[-1][3])

    def test_discussion_only_and_disabled_workspace_reject_injected_reads(self):
        (self.work / "hidden.txt").write_text("不应进入对话", encoding="utf-8")

        def respond(member, phase, results):
            if phase == "reply" and not results:
                return [tool("denied", "read_file", path="hidden.txt")]

        for prompt, enabled in (("请工程师先说，只讨论方案，不访问文件", True), (TASK, False)):
            with self.subTest(prompt=prompt):
                self.turn(respond, prompt=prompt, workspaceTools=enabled, routes=[REVIEW, CONVERGE])
                self.assertFalse(self.receipts["denied"]["ok"])
                self.assertFalse(self.events_for("toolStart"))
                for _, _, _, offered in self.calls:
                    self.assertFalse(offered & (READ | MUTATE | {"execute_code", "load_skill", "load_rule"}))
                self.assertNotIn("不应进入对话", str(self.calls))

    def test_member_restrictions_still_apply_to_an_authorized_assignment(self):
        def respond(member, phase, results):
            if member == "b" and not results:
                return [tool("write", "write_file", path="unauthorized", content="无效")]

        for policy in ("readOnly", "off"):
            with self.subTest(policy=policy):
                members = [TEAM[0], dict(TEAM[1], settings={"tools": policy}), *TEAM[2:]]
                self.turn(respond, members=members)
                offered = self.calls[0][3]
                self.assertFalse(offered & MUTATE)
                self.assertEqual(offered & READ, READ if policy == "readOnly" else set())
                self.assertFalse(self.receipts["write"]["ok"])
                self.assertFalse((self.work / "unauthorized").exists())

    def test_discussing_how_to_implement_does_not_delegate_a_write(self):
        def respond(member, phase, results):
            if member == "b" and not results:
                return [tool("bad", "write_file", path="proposal.txt", content="越权")]

        self.turn(respond, prompt="请工程师讨论如何实现布局自适应", routes=[REVIEW, CONVERGE])
        self.assertFalse(self.receipts["bad"]["ok"])
        self.assertFalse((self.work / "proposal.txt").exists())
        for _, _, _, offered in self.calls:
            self.assertFalse(offered & MUTATE)

    def test_summary_and_stop_unblock_a_paused_round_without_resuming_stale_work(self):
        for action in ("summary", "stop"):
            with self.subTest(action=action), ThreadPoolExecutor(max_workers=1) as worker:
                paused = threading.Event()

                def respond(member, phase, results):
                    if member != "b" or results:
                        return
                    original = self.control.emit

                    def observe(kind, **fields):
                        original(kind, **fields)
                        if kind == "paused":
                            paused.set()

                    self.control.emit = observe
                    self.control.receive({"action": "pause"})
                    return [tool("stale", "write_file", path="stale", content="过时提议")]

                future = worker.submit(self.turn, respond, routes=[])
                try:
                    self.assertTrue(paused.wait(2), "未进入暂停状态")
                    self.control.receive(dict(action=action, id="interrupt", text="结束讨论"))
                    if action == "summary":
                        self.assertEqual(future.result(timeout=2), [("h", "summary")])
                        self.assertFalse(self.calls[-1][3])
                        self.assertEqual([e["id"] for e in self.events_for("accepted")], ["interrupt"])
                    else:
                        with self.assertRaisesRegex(AgentError, "停止"):
                            future.result(timeout=2)
                        self.assertFalse(self.events_for("reply"))
                finally:
                    if not future.done():
                        self.control.receive({"action": "resume"})
                self.assertFalse(self.events_for("toolStart"))
                self.assertFalse((self.work / "stale").exists())

    def test_summary_interrupt_preserves_open_issue_and_discards_stale_write(self):
        def respond(member, phase, results):
            if phase == "supervise" and not results:
                return [tool("issue", "raise_issue", to="工程师", issue="遗漏端点")]
            if member == "b" and len(self.calls) > 1:
                self.control.receive(dict(action="summary", id="finish", text="立即汇总"))
                return [tool("stale", "write_file", path="stale", content="废弃")]

        self.assertEqual(self.turn(respond, routes=[REVIEW]), [
            ("b", "reply"), ("r", "supervise"), ("h", "summary")])
        self.assertEqual([e["id"] for e in self.events_for("accepted")], ["finish"])
        self.assertFalse((self.work / "stale").exists())
        self.assertFalse(self.calls[-1][3])
        self.assertIn("遗漏端点", str(self.calls[-1][2]["参考记录"]["团队协作黑板"]))
        self.assertNotIn("verified", str(self.events_for("blackboard")[-1]))

    def test_steer_keeps_committed_draft_and_permanently_narrows_access(self):
        def respond(member, phase, results):
            if phase == "reply" and len(self.calls) == 1:
                return "工程师初稿"
            if len(self.calls) == 2:
                self.control.receive(dict(action="steer", id="a", text="只讨论，不访问文件"))
                self.control.receive(dict(action="steer", id="b", text="请工程师继续分析端点"))
                return [tool("stale", "read_file", path="spec.md")]

        replies = self.turn(respond, routes=[REVIEW, CONVERGE])
        self.assertEqual([e["id"] for e in self.events_for("accepted")], ["a", "b"])
        self.assertEqual(replies[-1], ("h", "summary"))
        self.assertEqual(sum(p == "summary" for _, p in replies), 1)
        self.assertFalse(self.events_for("toolStart"))
        for _, _, envelope, offered in self.calls[2:]:
            self.assertFalse(offered & (READ | MUTATE))
            self.assertIn("工程师初稿", str(envelope["参考记录"]["本轮已发表的消息"]))
            self.assertEqual(envelope["当前用户消息"], "请工程师继续分析端点")

    def test_tiny_call_budget_still_ends_with_one_summary(self):
        for maximum in (1, 2):
            with self.subTest(maximum=maximum):
                replies = self.turn(rules={"maxCalls": maximum})
                self.assertLessEqual(self.model.chat.call_count, maximum)
                self.assertEqual(replies[-1], ("h", "summary"))
                self.assertEqual(sum(phase == "summary" for _, phase in replies), 1)

    def test_tool_continuation_exhausts_budget_without_losing_the_final_summary(self):
        (self.work / "spec.md").write_text("上限 42", encoding="utf-8")

        def respond(member, phase, results):
            if member == "b" and not results:
                return [tool("read", "read_file", path="spec.md")]
            if member == "b":
                return results["read"]["text"]
            self.fail("预算已耗尽时禁止再次调用模型")

        replies = self.turn(respond, rules={"maxCalls": 2})
        self.assertEqual(self.model.chat.call_count, 2)
        self.assertEqual(replies, [("b", "reply"), ("h", "summary")])
        self.assertEqual(self.events_for("reply")[0]["text"], "上限 42")
        self.assertRegex(self.events_for("reply")[-1]["text"], "预算|调用上限")
        with self.assertRaisesRegex(AgentError, "调用上限"):
            self.turn(respond, mode="discussion", rules={"maxCalls": 2})

    def test_actual_peer_question_preempts_router_but_answer_does_not_loop_back(self):
        def respond(member, phase, results):
            if member == "b":
                return "@设计师 请核实布局的最小宽度？"
            if member == "d":
                return "@工程师 宽度是 400。"

        replies = self.turn(respond, prompt="请工程师分析布局尺寸")
        self.assertEqual([who for who, _ in replies], ["b", "d", "h"])
        self.assertEqual(len(self.routers), 1)
        self.assertIn("宽度是 400", str(self.routers[0]))

    def test_examples_and_quoted_questions_do_not_assign_work(self):
        def respond(member, phase, results):
            if member == "b":
                return "仅举例说明“@设计师 请核实？”和 `@评审员 你怎么看？` 这两种写法。"

        self.assertEqual(self.turn(respond), [("b", "reply"), ("h", "summary")])
        self.assertFalse(self.events_for("handoff"))

    def test_member_reply_limit_and_hard_ceiling_apply_to_persistent_requests(self):
        def respond(member, phase, results):
            if phase != "summary":
                peer = "设计师" if member == "b" else "工程师"
                return f"@{peer} 请核实第 {len(self.calls)} 项的边界？"

        roster = [dict(m, settings={"maxReplies": 1}) for m in TEAM]
        replies = self.turn(respond, members=roster)
        self.assertEqual(replies[-1], ("h", "summary"))
        self.assertEqual([m for m, _ in replies].count("b"), 1)
        self.assertEqual([m for m, _ in replies].count("d"), 1)

        replies = self.turn(respond)
        self.assertEqual(replies[-1], ("h", "summary"))
        self.assertEqual(len(replies) - 1, 12)

    def test_member_proposals_must_name_valid_peers_and_contain_an_actual_issue(self):
        def respond(member, phase, results):
            if phase == "reply" and not results:
                return [tool("self", "ask_peer_help", to="工程师", question="核对方案"),
                        tool("unknown", "raise_issue", to="不存在", issue="请补充交付依据"),
                        tool("praise", "raise_issue", to="设计师", issue="完全同意楼上"),
                        tool("empty", "propose_requirement", to="设计师", title=" ", reason="补充依据")]

        self.assertEqual(self.turn(respond), [("b", "reply"), ("h", "summary")])
        for key in ("self", "unknown", "praise", "empty"):
            self.assertFalse(self.receipts[key]["ok"])
        self.assertFalse(self.events_for("handoff"))
        self.assertFalse(any(row["blackboard"]["items"] for row in self.events_for("blackboard")))

    def test_smart_planner_can_select_roundtable(self):
        plan = dict(mode="roundtable", steps=[dict(name="工程师", task="整理初稿"), dict(name="评审员", task="复核")])
        replies = self.turn(mode="smart", plan=plan, routes=[REVIEW, CONVERGE])
        self.assertEqual(replies, [("b", "reply"), ("r", "supervise"), ("h", "summary")])
        self.assertTrue(self.routers)
        self.assertTrue(BOARD <= self.calls[1][3])

    def test_single_mention_bypasses_both_planner_and_router(self):
        for mode in ("smart", "roundtable"):
            with self.subTest(mode=mode):
                self.assertEqual(self.turn(mode=mode, prompt="@评审员 核对限额", routes=[]), [("r", "reply")])
                self.assertEqual(self.model.chat.call_count, 1)
                self.assertTrue(READ <= self.calls[0][3])
                self.assertFalse((MUTATE | BOARD) & self.calls[0][3])

    def test_everyone_admits_the_full_roster_without_forcing_a_roll_call(self):
        members = [TEAM[0], TEAM[2], dict(TEAM[3], settings={"participation": "mention"}), TEAM[1]]
        replies = self.turn(prompt="@全体 请工程师分析代码结构", members=members, routes=[CONVERGE])
        self.assertEqual(replies, [("b", "reply"), ("h", "summary")])
        self.assertEqual(set(self.calls[0][2]["参考记录"]["在场同事"]), {"评审员", "设计师", "主持人"})
        self.assertEqual({m["名字"] for m in self.routers[0]["可发言成员"]}, {"评审员", "设计师", "主持人"})

    def test_separately_assigned_clauses_do_not_give_the_default_executor_write_access(self):
        def respond(member, phase, results):
            if results:
                return
            if member == "d":
                return [tool("design", "write_file", path="layout.txt", content="宽度 400")]
            if member == "b":
                return [tool("check", "read_file", path="layout.txt"),
                        tool("bad", "edit_file", path="layout.txt", old="400", new="320")]

        prompt = "@设计师 请将宽度 400 写入 layout.txt；@工程师 请核对 layout.txt"
        replies = self.turn(respond, prompt=prompt)
        self.assertEqual([m for m, _ in replies], ["d", "b", "h"])
        self.assertIn("write_file", self.calls[0][3])
        self.assertTrue(READ <= self.calls[1][3])
        self.assertFalse(MUTATE & self.calls[1][3])
        self.assertTrue(self.receipts["design"]["ok"])
        self.assertEqual(self.receipts["check"]["text"], "宽度 400")
        self.assertFalse(self.receipts["bad"]["ok"])
        self.assertEqual((self.work / "layout.txt").read_text(), "宽度 400")
