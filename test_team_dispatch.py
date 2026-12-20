"""Dispatch and dependency regressions use a controlled model, never user data."""
import json
import copy
import threading
import queue
import tempfile
import time
from pathlib import Path
import unittest
from unittest.mock import patch

from agent import AgentError
from model_providers import CodexModel, CodexServer, _codex_mcp_overrides
import team_runtime
from live_group import GroupControl
from team_board import Mailbox, TaskBoard, team_tools
from team_loop import RealtimeCoordinator, run_team
from test_team_loop import FakeTools, MEMBERS, ScriptModel, call, calls


PEERS = MEMBERS + [{"id": "c", "name": "编辑", "role": "撰写", "settings": {}}]


def exercise(plan, worker, *, delivery=None, rules=None, members=PEERS, control=None):
    events, replies, observed = [], [], []

    class Model:
        def chat(self, messages, schemas=None):
            system, last = messages[0]["content"], messages[-1]
            if "请如实总结任务板" in system:
                return {"content": "汇总"}
            if "你是主持人" in system:
                if last["role"] == "tool":
                    return {"content": "规划结束"}
                by_id = {m["id"]: m["name"] for m in members}
                return calls(*[("create_task", dict(t, assignee=by_id[t["assignee"]])) for t in plan])
            payload = json.loads(next(m["content"] for m in messages if m["role"] == "user"))
            if last["role"] == "user":
                observed.append(payload)
            return worker(payload, last)

    settings = {"peerReview": False, "kickoff": False, "parallelism": 2, **(rules or {})}
    control = control or GroupControl(lambda kind, **data: events.append((kind, data)))
    result = run_team(Model(), FakeTools(), {"members": members, "workspaceTools": True, "rules": settings},
                      "测试分工", [], lambda *row: replies.append(row), lambda *args: None, control, None,
                      actor="a", members=members, earlier=[], can_write=True, delivery=delivery)
    return result["tasks"], events, replies, observed


class DispatchTests(unittest.TestCase):
    def test_only_codex_mcp_section_names_enter_inference_override(self):
        with tempfile.TemporaryDirectory() as temp:
            conf = Path(temp) / "config.toml"
            self.assertEqual(_codex_mcp_overrides(Path(temp)), {})
            data = ('# [mcp_servers.not_active]\nkey="private-marker"\n'
                    '[mcp_servers.one-server]\nurl="private-url"\n'
                    '[mcp_servers."two_name"] # comment\ncommand="private-command"\n'
                    '[mcp_servers.one-server.env]\nOTHER="private-value"\n'
                    '[other]\nmode="mcp_servers.fake"\n')
            conf.write_text(data)
            self.assertEqual(_codex_mcp_overrides(Path(temp)),
                             {"one-server":{"enabled":False},"two_name":{"enabled":False}})
            self.assertEqual(conf.read_text(), data)

    def test_silent_provider_polls_turn_cancellation(self):
        server = CodexServer()
        server.inbox = queue.Queue()
        def stop():
            raise AgentError("stop now")
        server.on_tick = stop
        with self.assertRaisesRegex(AgentError,"stop now"):
            server._next(time.monotonic() + 0.8)

    def test_host_must_submit_a_real_plan_and_success_needs_no_confirmation_turn(self):
        jobs = [dict(title="起草", assignee="工程师"), dict(title="独立评审", assignee="评审员")]
        model = ScriptModel([{"content":"我来分工"}, call("plan_tasks", tasks=jobs),
                             {"content":"A"}, {"content":"B"}, {"content":"结论"}])
        result = run_team(model, FakeTools(), {"members": MEMBERS, "rules": {
            "kickoff":False, "peerReview":False, "parallelism":1, "maxCalls":5}},
            "请让工程师起草，评审员独立评审", [], lambda *args:None, None, None, None,
            actor="a", members=MEMBERS, earlier=[], can_write=False)
        self.assertEqual([(t["assignee"], t["result"]) for t in result["tasks"]], [("a","A"),("b","B")])
        self.assertEqual(result["summary"], "结论")
        self.assertEqual(len(model.calls), 5)

    def test_invalid_plan_cannot_fall_back_to_the_first_writer(self):
        model = ScriptModel([call("plan_tasks", tasks=[dict(title="执行", assignee="评审员", needs_write=True)]),
                             {"content":"已完成"}, {"content":"已安排"}])
        with self.assertRaisesRegex(AgentError, "分工"):
            run_team(model, FakeTools(), {"members": MEMBERS, "workspaceTools":True,
                     "rules":{"kickoff":False, "peerReview":False}}, "完成", [], lambda *args:None,
                     None, None, None, actor="a", members=MEMBERS, earlier=[], can_write=True)

    def test_structured_host_proposal_uses_only_available_schema_and_session_validation(self):
        board = TaskBoard(roster=PEERS, actor="a")
        spec = team_tools(board, Mailbox(PEERS), "host", PEERS, "a", host="host")["plan_tasks"][0]
        model = CodexModel("provided", None)
        model.require_proposal("plan_tasks")
        plan = {"tasks":[dict(title="审查", detail="阅读", assignee="评审员", depends_on=[], needs_write=False)]}
        with patch.object(model, "_run_once", return_value=(json.dumps(plan),{})) as run:
            reply = model.chat([{"role":"system","content":"拆解"}], [spec])
            self.assertEqual(run.call_args.args[2]["properties"]["tasks"]["items"]["required"],
                             list(spec["function"]["parameters"]["properties"]["tasks"]["items"]["properties"]))
            self.assertEqual(spec["function"]["parameters"]["properties"]["tasks"]["items"]["required"], ["title","assignee"])
            self.assertEqual(run.call_count, 1)
            self.assertEqual(reply["tool_calls"][0]["function"]["name"], "plan_tasks")
            self.assertEqual(json.loads(reply["tool_calls"][0]["function"]["arguments"]), plan)
            self.assertEqual(board.snapshot(), [])
            with self.assertRaises(AgentError):
                model.chat([{"role":"system","content":"无工具"}], [])
            self.assertEqual(run.call_count, 1)

    def test_duplicate_live_question_is_a_receipt_not_a_crash_or_second_delivery(self):
        mail = Mailbox(PEERS)
        coordinator = RealtimeCoordinator(mail, ["a","b"], 0, lambda:None, None)
        coordinator.online("b")
        coordinator.ask("a","b","请确认")
        duplicate = coordinator.ask("a","b","请确认")
        self.assertFalse(duplicate["ok"])
        self.assertEqual(len(mail.pending_questions("b")), 1)
        self.assertIsNone(coordinator.waiting_for("a"))

    def test_batch_plan_is_atomic_and_cannot_replace_kickoff_or_delegate_a_write(self):
        snapshots, transfers = [], []
        board = TaskBoard(roster=PEERS, actor="a", emit=lambda _, **data: snapshots.append(data["tasks"]))
        def tools(mid):
            return team_tools(board, Mailbox(PEERS), mid, PEERS, "a", host="host",
                              on_handoff=lambda *args: transfers.append(args))
        self.assertNotIn("plan_tasks", tools("a"))
        submit = tools("host")["plan_tasks"][1]
        first = dict(title="输入", assignee="工程师")
        second = dict(title="检查", assignee="评审员", depends_on=["T1"])
        for invalid in (dict(second, depends_on=["T3"]), dict(second, needs_write=True),
                        dict(second, assignee="主持人"), dict(second, title="输 入"), dict(second, title="由主持人汇总")):
            self.assertFalse(submit({"tasks":[first,invalid]})["ok"])
            self.assertEqual((board.snapshot(), snapshots, transfers), ([], [], []))
        self.assertTrue(submit({"tasks":[first,second],"summary":"列出检查结论"})["ok"])
        self.assertEqual(board.summary_brief, "列出检查结论")
        self.assertEqual(len(snapshots), 1)
        self.assertEqual(len(transfers), 2)
        self.assertEqual([t["id"] for t in board.ready_tasks()], ["T1"])
        self.assertFalse(submit({"tasks":[first]})["ok"])
        self.assertNotIn("plan_tasks", tools("host"))
        self.assertEqual(len(board.snapshot()), 2)

    def test_codex_action_cannot_be_both_empty_and_executable(self):
        model = CodexModel("provided", None)
        messages = [{"role":"system","content":"测试"}]
        schema = [{"function":{"name":"create_task"}}]
        with patch.object(model, "_run_once") as run:
            run.return_value = json.dumps({"action":{"tool":"create_task","arguments":"{}"}}), {}
            self.assertEqual(model.chat(messages, schema)["tool_calls"][0]["function"]["name"], "create_task")
            variants = run.call_args.args[2]["properties"]["action"]["anyOf"]
            self.assertEqual(variants[0]["properties"]["tool"]["enum"], ["create_task"])
            self.assertEqual(variants[1]["properties"]["text"]["minLength"], 1)
            run.return_value = json.dumps({"action":{"text":"本项完成"}}), {}
            self.assertEqual(model.chat(messages, schema)["content"], "本项完成")
            for data in [{"tool":"","arguments":"{}","text":""}, {"action":{"text":" "}},
                         {"action":{"tool":"create_task","arguments":"{}","text":"ambiguous"}}]:
                run.return_value = json.dumps(data), {}
                with self.assertRaises(AgentError):
                    model.chat(messages, schema)

    def test_worker_identity_is_restored_and_cannot_bleed_across_threads(self):
        seen = []
        rendezvous = threading.Barrier(2)

        def worker(data, last):
            expected = data["你的任务"]["assignee"]
            rendezvous.wait(1)
            seen.append((expected, team_runtime.parallel_member()))
            return {"content": "完成"}
        exercise([dict(title="甲",assignee="a"), dict(title="乙",assignee="b")], worker)
        self.assertEqual(sorted(seen), [("a","a"),("b","b")])
        self.assertIsNone(team_runtime.parallel_member())

    def test_codex_model_rejection_does_not_lock_the_slot_and_copies_are_isolated(self):
        class Server:
            proc = None
            def __enter__(self): return self
            def __exit__(self,*args): self.closed = True
            def models(self): return ["provided"]
            def complete(self, *args): return "OK", {}

        failures = []
        def check():
            try:
                CodexModel("unavailable", None).chat([{"content":"test"}])
            except AgentError as exc:
                failures.append(str(exc))

        with patch("model_providers.CodexServer", Server), patch("model_providers._DEFAULT_CODEX_ENTER", Server.__enter__):
            worker = threading.Thread(target=check, daemon=True)
            worker.start()
            worker.join(0.6)
            self.assertFalse(worker.is_alive(), "invalid model deadlocked while closing its own server")
            self.assertEqual(len(failures), 1)
            live = CodexModel("provided", None)
            live.chat([{"content":"example"}])
            other = copy.copy(live)
            self.assertIsNot(live._lock, other._lock)
            self.assertIsNone(other._server)
            other.chat([{"content":"separate"}])
            self.assertIsNot(live._server, other._server)
            other.close()
            self.assertFalse(getattr(live._server, "closed", False))
            live.close()

    def test_running_or_terminal_assignment_cannot_be_restarted_or_rewritten(self):
        board = TaskBoard(roster=PEERS)
        board.add("前置")
        board.start("T1", "a")
        for op in (lambda: board.start("T1", "a"), lambda: board.assign("T1", "b"),
                   lambda: board.update("T1", title="隐式更改")):
            with self.assertRaises(ValueError):
                op()
        board.complete("T1", "a", "完成")
        for op in (lambda: board.start("T1", "a"), lambda: board.cancel("T1"),
                   lambda: board.assign("T1", "b")):
            with self.assertRaises(ValueError):
                op()
        board.add("已撤回")
        board.cancel("T2")
        with self.assertRaises(ValueError):
            board.start("T2", "a")

    def test_receipt_bound_to_exact_dispatch_not_member_or_task_number(self):
        events = []
        board = TaskBoard(roster=PEERS, emit=lambda *args, **kw: events.append(kw))
        other = TaskBoard(roster=PEERS)
        for b in (board, other):
            b.add("源", assignee="a")
            b.add("合并", depends_on=["T1"])
        old, _ = board.dispatch("T1", "a")
        wrong, _ = other.dispatch("T1", "a")
        old_tools = team_tools(board, Mailbox(PEERS), "a", PEERS, "a", dispatch=old)
        self.assertFalse(old_tools["claim_task"][1]({"task_id": "T2"})["ok"])
        self.assertTrue(old_tools["claim_task"][1]({"task_id": "T1"})["ok"])
        self.assertTrue(old_tools["block_task"][1]({"task_id": "T1", "reason": "再试"})["ok"])
        self.assertEqual(board.snapshot()[0]["status"], "in_progress")
        self.assertEqual(board.settle(old, "回执")["status"], "blocked")
        fresh, current = board.dispatch("T1", "a")
        self.assertEqual(current["attempts"], 2)
        count = len(events)
        self.assertIsNone(board.settle(old, "过期"))
        self.assertIsNone(board.settle(wrong, "其他运行"))
        self.assertFalse(old_tools["complete_task"][1]({"task_id": "T1", "result": "迟到"})["ok"])
        self.assertFalse(old_tools["create_task"][1]({"title":"过期任务"})["ok"])
        self.assertFalse(old_tools["send_message"][1]({"to":"评审员","text":"已通过"})["ok"])
        with self.assertRaises(ValueError):
            board.complete("T1", "a", "越过调度")
        self.assertEqual(board.ready_tasks(), [])
        self.assertEqual(len(events), count)
        self.assertEqual(board.settle(fresh, "正确")["result"], "正确")
        self.assertIsNone(board.settle(fresh, "重复"))
        self.assertEqual(len(events), count + 1)
        self.assertEqual([row["id"] for row in board.ready_tasks()], ["T2"])

    def test_cancel_invalidates_attempt_and_all_descendants(self):
        board = TaskBoard(roster=PEERS)
        board.add("源")
        board.add("合并", depends_on=["T1"])
        attempt, _ = board.dispatch("T1", "a")
        board.cancel("T1")
        self.assertIsNone(board.settle(attempt, "迟来的成功"))
        self.assertEqual([t["status"] for t in board.snapshot()], ["cancelled"] * 2)

    def test_report_then_worker_error_never_unlocks_dependents(self):
        def worker(data, last):
            if last["role"] == "tool":
                raise AgentError("连接中断")
            if data["你的任务"]["id"] == "T1":
                return call("complete_task", task_id="T1", result="尚未核实")
            return {"content": "不应执行"}
        tasks, events, _, seen = exercise([dict(title="源", assignee="a"),
            dict(title="合并", assignee="b", depends_on=["T1"])], worker)
        self.assertEqual([t["status"] for t in tasks], ["blocked", "pending"])
        self.assertTrue(tasks[1]["unreachable"])
        self.assertEqual(len(seen), 1)
        self.assertFalse(any(d["tasks"][0]["status"] == "done" for k, d in events if k == "team_board"))

    def test_claim_of_file_change_without_success_is_not_dependency_evidence(self):
        plan = [dict(title="新建 example.txt 文件", assignee="a", needs_write=True),
                dict(title="读取下游", assignee="b", depends_on=["T1"])]
        def worker(data, last):
            if last["role"] == "user" and data["你的任务"]["id"] == "T1":
                return call("complete_task", task_id="T1", result="已新建 example.txt 文件。")
            return {"content":"已提交摘要"}
        tasks, _, _, observed = exercise(plan,worker)
        self.assertEqual(tasks[0]["status"], "blocked")
        self.assertTrue(tasks[1]["unreachable"])
        self.assertEqual(len(observed), 1)

    def test_tool_failure_does_not_count_as_a_successful_file_handoff(self):
        def worker(data, last):
            if last["role"] == "user":
                return call("read_file", path="input.txt")
            return {"content":"拿到了"}
        for outcome in (False,True):
            with patch.object(FakeTools,"call",return_value={"ok":outcome,"error":"test" if not outcome else ""}):
                tasks, _, _, observed = exercise([
                    dict(title="读取 input.txt", assignee="a"),
                    dict(title="跟进", assignee="b",depends_on=["T1"])],worker)
            self.assertEqual(tasks[0]["status"], "done" if outcome else "blocked")
            self.assertEqual(len(observed), 2 if outcome else 1)

    def test_final_claim_without_a_receipt_also_blocks_the_handoff(self):
        tasks, _, _, _ = exercise([dict(title="新建文件 note.txt", assignee="a", needs_write=True)],
                                  lambda *_: {"content":"已新建文件 note.txt"})
        self.assertEqual(tasks[0]["status"],"blocked")
        self.assertIn("成功回执",tasks[0]["result"])

    def test_conflicting_reports_cannot_publish_a_success(self):
        board = TaskBoard(roster=PEERS,actor="a")
        board.add("核对",assignee="a")
        attempt,_ = board.dispatch("T1","a")
        board.report(attempt,"a","T1","done","ok")
        with self.assertRaises(ValueError):
            board.report(attempt,"a","T1","blocked","需要重查")
        self.assertEqual(board.settle(attempt,"完成")["status"],"blocked")

    def test_failed_gate_overrules_a_submitted_result_and_blocks_downstream(self):
        class FailedGate:
            report = None
            pending = True
            def verify(self, session, answer, **kwargs):
                self.pending, self.report = False, {"status": "failed"}
                return "验收未通过"
            def grounded_answer(self, answer):
                return "验收未通过"

        def worker(data, last):
            if last["role"] == "user" and data["你的任务"]["id"] == "T1":
                return call("complete_task", task_id="T1", result="自称通过")
            return {"content": "提交"}
        tasks, _, _, seen = exercise([dict(title="执行", assignee="a", needs_write=True),
            dict(title="后续", assignee="c", depends_on=["T1"])], worker, delivery=FailedGate())
        self.assertEqual(tasks[0]["status"], "blocked")
        self.assertIn("验收未通过", tasks[0]["result"])
        self.assertEqual(len(seen), 1)

    def test_refill_free_slot_before_unrelated_slow_worker_finishes(self):
        slow, dependent = threading.Event(), threading.Event()
        order = []

        def worker(data, last):
            tid = data["你的任务"]["id"]
            if tid == "T1":
                slow.set()
                dependent.wait(0.8)
                order.append("slow-finished")
            if tid == "T2":
                self.assertTrue(slow.wait(1))
            if tid == "T3":
                order.append("dependent-started")
                dependent.set()
            return {"content": tid + "完成"}

        tasks, _, spoken, seen = exercise([dict(title="慢支线", assignee="b"),
            dict(title="数据", assignee="a"), dict(title="文案", assignee="c", depends_on=["T2"]),
            dict(title="汇合", assignee="a", depends_on=["T1", "T3"])], worker)
        self.assertEqual(order, ["dependent-started", "slow-finished"])
        self.assertTrue(all(t["status"] == "done" for t in tasks))
        self.assertTrue(all(d["你的任务"]["status"] == "in_progress" and d["你的任务"]["attempts"] == 1 for d in seen))
        self.assertEqual([r["result"] for r in seen[-1]["依赖任务结果"]], ["T1完成", "T3完成"])
        self.assertEqual([r[3] for r in spoken if r[0] == "reply"], ["T1完成", "T2完成", "T3完成", "T4完成", "汇总"])

    def test_one_round_bounds_chain_and_single_member_even_if_slots_remain(self):
        tasks, _, _, _ = exercise([dict(title="首项", assignee="a"),
            dict(title="同成员", assignee="a"), dict(title="依赖", assignee="b", depends_on=["T1"])],
            lambda *_: {"content": "完成"}, rules={"parallelism": 3, "maxTeamRounds": 1})
        self.assertEqual([row["status"] for row in tasks], ["done", "pending", "pending"])

    def test_auto_result_is_bounded_without_clipping_chat_reply(self):
        answer = "完整内容" * 501
        tasks, _, spoken, _ = exercise([dict(title="撰稿", assignee="c")], lambda *_: {"content": answer})
        self.assertLessEqual(len(tasks[0]["result"]), 1500)
        self.assertEqual(next(r[3] for r in spoken if r[0] == "reply"), answer)
