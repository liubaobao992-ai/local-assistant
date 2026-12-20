import json
import threading
import time
import unittest
from pathlib import Path
from unittest.mock import Mock

from agent import AgentError
from live_group import GroupControl, Redirect
from team_board import Mailbox
from team_loop import RealtimeCoordinator, TeamCancelled, run_team
from team_runtime import TurnBudget


MEMBERS = [
    {"id": "host", "name": "主持人", "role": "主持人", "settings": {}},
    {"id": "a", "name": "工程师", "role": "工程开发", "settings": {}},
    {"id": "b", "name": "评审员", "role": "测试评审", "settings": {}},
]


def call(name, **arguments):
    return {"tool_calls": [{"id": name + "-1", "function": {"name": name, "arguments": arguments}}]}


def calls(*items):
    return {"tool_calls": [{"id": str(i), "function": {"name": n, "arguments": a}}
                            for i, (n, a) in enumerate(items)]}


class FakeTools:
    workspace = Path("/tmp")
    schemas = []

    def call(self, name, args):
        return {"ok": True, "name": name, **args}


class ScriptModel:
    def __init__(self, script):
        self.script, self.calls = list(script), []

    def chat(self, messages, schemas=None):
        self.calls.append((messages, schemas or []))
        item = self.script.pop(0) if self.script else {"content": "完成"}
        return item() if callable(item) else item


class TeamLoopTests(unittest.TestCase):
    def run_loop(self, script, **group_changes):
        model = ScriptModel(script)
        events, spoken = [], []
        delivery = group_changes.pop("delivery", None)
        requested_rules = group_changes.pop("rules", {})
        rules = {"kickoff": False, "peerReview": False, **requested_rules}
        group = {"members": MEMBERS, "workspaceTools": True, "rules": rules, **group_changes}
        control = GroupControl(lambda kind, **data: events.append((kind, data)))
        result = run_team(model, FakeTools(), group, "完成项目", [],
                          lambda kind, member, phase, text: spoken.append((kind, member["id"], phase, text)),
                          lambda *args: events.append(("trace", args)), control, None,
                          actor="a", members=MEMBERS, earlier=[], can_write=True, delivery=delivery)
        return result, model, events, spoken

    def test_host_plan_and_multiple_tasks_are_dispatched_and_summarized(self):
        result, model, events, spoken = self.run_loop([
            calls(("create_task", {"title": "调查", "assignee": "工程师"}),
                  ("create_task", {"title": "复核", "assignee": "评审员"})),
            {"content": "已拆解"},
            {"content": "已完成调查"},
            {"content": "已完成复核"},
            {"content": "总结包含调查和复核"},
        ])
        self.assertEqual([x[1] for x in spoken if x[0] == "reply"], ["a", "b", "host"])
        self.assertIn("调查", result["summary"])
        self.assertTrue(any(k == "schedule" for k, _ in events))

    def test_fallback_task_when_host_creates_nothing(self):
        result, model, events, spoken = self.run_loop([
            {"content": "不拆解"}, {"content": "完成"}, {"content": "总结"}
        ])
        self.assertEqual(result["tasks"][0]["assignee"], "a")
        self.assertEqual([x[1] for x in spoken if x[0] == "reply"], ["a", "host"])

    def test_summary_uses_only_settled_receipts_and_does_not_grant_worker_tools(self):
        answer = "已写入文件 notice.txt。"
        result, model, events, _ = self.run_loop([
            call("create_task", title="写入文件 notice.txt", assignee="工程师", needs_write=True),
            {"content":"分工"}, call("write_file", path="notice.txt", content="synthetic"),
            {"content":answer}, {"content":answer}])
        self.assertEqual(result["tasks"][0]["status"], "done")
        self.assertEqual(model.calls[-1][1], [])
        self.assertEqual(result["summary"], answer)
        self.assertEqual(sum(k == "trace" and v[1] == "write_file" for k,v in events),1)

    def test_summary_rejects_fabricated_and_aborted_file_success(self):
        answer = "已写入文件 notice.txt。"
        for work in [[{"content":"建议写入。"}],
                     [call("write_file",path="notice.txt",content="synthetic"),
                      call("block_task",task_id="T1",reason="验收失败"),{"content":"中断"}]]:
            result, _, _, _ = self.run_loop([
                call("create_task", title="写入文件 notice.txt", assignee="工程师", needs_write=True),
                {"content":"分工"}, *work, {"content":answer}], rules={"maxTeamRounds":1})
            self.assertIn("没有收到",result["summary"])

    def test_redirect_is_propagated_at_dispatch_checkpoint(self):
        model = ScriptModel([{"content": "不拆解"}])
        control = GroupControl(lambda *args, **kwargs: None)
        control.receive({"id": "r", "action": "steer", "text": "停止"})
        with self.assertRaises(Redirect):
            run_team(model, FakeTools(), {"members": MEMBERS, "rules": {}}, "目标", [],
                     lambda *args: None, lambda *args: None, control, None,
                     actor="a", members=MEMBERS, earlier=[], can_write=True)

    def test_needs_write_only_actor_gets_unrestricted_workspace(self):
        result, model, events, spoken = self.run_loop([
            call("create_task", title="写文件", assignee="工程师", needs_write=True), {"content": "计划"},
            {"content": "写完"}, {"content": "总结"}], can_write=True)
        worker_call = next(c for c in model.calls if c[0][-1]["role"] == "user" and "你的任务" in c[0][-1]["content"])
        self.assertIsNotNone(worker_call[1])
        self.assertIn("write_file", [x["function"]["name"] for x in worker_call[1]])

    def test_actor_repair_task_without_flag_is_promoted_but_non_actor_stays_read_only(self):
        class PermissionModel:
            def __init__(self):
                self.worker_tools = {}
                self.kickoff_tools = []

            def chat(self, messages, schemas=None):
                system, last = messages[0]["content"], messages[-1]
                body = last.get("content") or ""
                if '"team_phase": "kickoff"' in body:
                    self.kickoff_tools.append({item["function"]["name"] for item in (schemas or [])})
                    member = json.loads(next(item["content"] for item in reversed(messages)
                                             if item.get("role") == "user"))["成员"]["id"]
                    if last["role"] == "tool":
                        return {"content": "脑暴任务已创建"}
                    if member == "a":
                        return call("create_task", title="修复 calc.py 并补测试", assignee="工程师")
                    return call("create_task", title="修复后只读核对", assignee="评审员")
                if "你是主持人，请根据全部并行脑暴" in system:
                    return {"content": "已整合"}
                if "你是主持人，只拆解和指派任务" in system:
                    if last["role"] == "tool":
                        return {"content": "已整合"}
                    return calls(("create_task", {"title": "修复 calc.py 并补测试", "assignee": "工程师"}),
                                 ("create_task", {"title": "修复后只读核对", "assignee": "评审员"}))
                if last["role"] == "user" and "你的任务" in body:
                    context = json.loads(body)
                    member = context["你的任务"]["assignee"]
                    self.worker_tools[member] = {item["function"]["name"] for item in (schemas or [])}
                    return {"content": "完成"}
                if "请如实总结任务板" in system:
                    return {"content": "总结"}
                return {"content": "完成"}

        model = PermissionModel()
        result = run_team(model, FakeTools(),
                          {"members": MEMBERS, "workspaceTools": True,
                           "rules": {"kickoff": True, "peerReview": False, "parallelism": 2}},
                          "修复 calc.py 并补测试", [], lambda *args: None, lambda *args: None,
                          GroupControl(lambda *args, **kwargs: None), None,
                          actor="a", members=MEMBERS, earlier=[], can_write=True)
        self.assertIn("write_file", model.worker_tools["a"])
        self.assertNotIn("write_file", model.worker_tools["b"])
        self.assertTrue(model.kickoff_tools)
        for names in model.kickoff_tools:
            self.assertNotIn("claim_task", names)
            self.assertNotIn("complete_task", names)
            self.assertNotIn("block_task", names)
        actor_task = next(task for task in result["tasks"] if task["assignee"] == "a")
        self.assertTrue(actor_task["needs_write"])

    def test_host_plan_surface_converges_without_live_consult(self):
        class HostSurfaceModel:
            def chat(self, messages, schemas=None):
                system, last = messages[0]["content"], messages[-1]
                if "你是主持人，只拆解和指派任务" in system:
                    names = {item["function"]["name"] for item in (schemas or [])}
                    if "ask_member" in names:
                        raise AgentError("主持人规划阶段不应进入咨询循环")
                    if last["role"] == "tool":
                        return {"content": "已收敛"}
                    return call("create_task", title="执行", assignee="工程师")
                if "请如实总结任务板" in system:
                    return {"content": "总结"}
                return {"content": "成员完成"}

        result = run_team(HostSurfaceModel(), FakeTools(),
                          {"members": MEMBERS, "rules": {"kickoff": False, "peerReview": False}},
                          "分工", [], lambda *args: None, lambda *args: None,
                          GroupControl(lambda *args, **kwargs: None), None,
                          actor="a", members=MEMBERS, earlier=[], can_write=False)
        self.assertEqual(result["tasks"][0]["status"], "done")

    def test_host_plan_agent_error_keeps_existing_tasks_and_reaches_summary(self):
        class StuckHostModel:
            def __init__(self):
                self.summary_seen = []

            def chat(self, messages, schemas=None):
                system, last = messages[0]["content"], messages[-1]
                body = last.get("content") or ""
                if "请如实总结任务板" in system:
                    self.summary_seen.append(True)
                    return {"content": "主持人如实总结"}
                if "你是主持人，只拆解和指派任务" in system:
                    # The first call creates the only allowed task.  The host
                    # then ignores the task-limit receipt until Session's
                    # no-progress guard raises AgentError.
                    return call("create_task", title="已保留的执行任务", assignee="工程师")
                if last["role"] == "user" and "你的任务" in body:
                    return {"content": "成员完成了保留任务"}
                return {"content": "完成"}

        model = StuckHostModel()
        result = run_team(model, FakeTools(),
                          {"members": MEMBERS,
                           "rules": {"kickoff": False, "peerReview": False,
                                     "maxTasks": 1, "maxTeamRounds": 1}},
                          "执行", [], lambda *args: None, lambda *args: None,
                          GroupControl(lambda *args, **kwargs: None), None,
                          actor="a", members=MEMBERS, earlier=[], can_write=False)
        self.assertTrue(model.summary_seen)
        self.assertEqual(result["tasks"][0]["status"], "done")
        self.assertEqual(result["tasks"][0]["result"], "成员完成了保留任务")
        self.assertTrue(any(row.get("phase") == "plan" and row.get("failed")
                            for row in result["warnings"]))

    def test_member_agent_error_blocks_only_its_task_and_other_member_finishes(self):
        class FailingMemberModel:
            def __init__(self):
                self.failed_calls = []

            def chat(self, messages, schemas=None):
                system, last = messages[0]["content"], messages[-1]
                body = last.get("content") or ""
                if "你是主持人，只拆解和指派任务" in system:
                    if last["role"] == "tool":
                        return {"content": "已拆分"}
                    return calls(("create_task", {"title": "会失败", "assignee": "工程师"}),
                                 ("create_task", {"title": "可完成", "assignee": "评审员"}))
                if last["role"] == "user" and "你的任务" in body:
                    if json.loads(body)["你的任务"]["title"] == "会失败":
                        self.failed_calls.append(1)
                        raise AgentError("已达到 24 轮上限")
                    return {"content": "评审任务完成"}
                if "请如实总结任务板" in system:
                    return {"content": "如实总结了受阻项"}
                return {"content": "完成"}

        model = FailingMemberModel()
        result = run_team(model, FakeTools(),
                          {"members": MEMBERS, "rules": {"kickoff": False, "peerReview": False,
                                                          "parallelism": 2, "maxTeamRounds": 3}},
                          "并行完成", [], lambda *args: None, lambda *args: None,
                          GroupControl(lambda *args, **kwargs: None), None,
                          actor="a", members=MEMBERS, earlier=[], can_write=False)
        by_title = {task["title"]: task for task in result["tasks"]}
        self.assertEqual(by_title["会失败"]["status"], "blocked")
        self.assertIn("24", by_title["会失败"]["result"])
        self.assertEqual(by_title["可完成"]["status"], "done")
        self.assertEqual(len(model.failed_calls), 1)

    def test_round_limit_still_summarizes_unfinished_tasks(self):
        result, model, events, spoken = self.run_loop(
            [{"content": "不拆解"}, {"content": "成员未完成"}, {"content": "总结未完成"}], rules={"maxTeamRounds": 1})
        self.assertIn("未完成", result["summary"])

    def test_member_can_create_dependent_task_for_colleague(self):
        result, model, events, spoken = self.run_loop([
            call("create_task", title="初步工作", assignee="工程师"), {"content": "计划"},
            calls(("create_task", {"title": "交给评审", "assignee": "评审员", "depends_on": ["T1"]}),
                  ("complete_task", {"task_id": "T1", "result": "初步完成"})),
            {"content": "已派活"}, {"content": "评审完成"}, {"content": "总结"}
        ])
        self.assertEqual([t["status"] for t in result["tasks"]], ["done", "done"])
        self.assertEqual([x[1] for x in spoken if x[0] == "reply"], ["a", "b", "host"])

    def test_send_message_wakes_idle_member(self):
        result, model, events, spoken = self.run_loop([
            calls(("create_task", {"title": "工作", "assignee": "工程师"}),
                  ("send_message", {"to": "评审员", "text": "请回复"})),
            {"content": "计划"}, {"content": "已完成"}, {"content": "收到留言并回复"}, {"content": "总结"}
        ])
        self.assertTrue(any(x[1] == "b" for x in spoken if x[0] == "reply"))
        self.assertTrue(any(k == "team_message" for k, _ in events))

    def test_consult_is_sync_limited_and_consultee_has_no_team_tools(self):
        result, model, events, spoken = self.run_loop([
            call("create_task", title="咨询", assignee="工程师"), {"content": "计划"},
            call("ask_member", to="评审员", question="请看一下"), {"content": "已咨询"},
            {"content": "总结"}], rules={"maxConsults": 1, "perMemberConsults": 1})
        self.assertTrue(any(k == "team_consult" for k, _ in events))

    def test_can_write_false_never_gives_unrestricted_tools(self):
        result, model, events, spoken = self.run_loop([
            call("create_task", title="只读任务", assignee="工程师", needs_write=False), {"content": "计划"},
            {"content": "分析"}, {"content": "总结"}], can_write=False)
        worker = [x for x in model.calls if "你的任务" in x[0][-1]["content"]][0]
        names = [x["function"]["name"] for x in worker[1]]
        self.assertNotIn("write_file", names)

    def test_read_only_parallel_results_are_committed_in_task_order(self):
        result, model, events, spoken = self.run_loop([
            calls(("create_task", {"title": "A", "assignee": "工程师"}),
                  ("create_task", {"title": "B", "assignee": "评审员"})), {"content": "计划"},
            {"content": "结果A"}, {"content": "结果B"}, {"content": "总结"}],
            rules={"parallelism": 2})
        self.assertEqual([t["result"] for t in result["tasks"]], ["结果A", "结果B"])

    def test_write_task_is_read_only_when_state_is_readonly_or_discussion_only(self):
        for field in ("readonly", "discussion_only"):
            state = type("State", (), {field: True})()
            model = ScriptModel([
                call("create_task", title="写文件", assignee="工程师", needs_write=True),
                {"content": "计划"}, {"content": "不能写"}, {"content": "总结"}
            ])
            run_team(model, FakeTools(), {"members": MEMBERS, "workspaceTools": True, "rules": {}},
                     "完成项目", [], lambda *args: None, lambda *args: None,
                     GroupControl(lambda *args, **kwargs: None), state,
                     actor="a", members=MEMBERS, earlier=[], can_write=True)
            worker = [x for x in model.calls if "你的任务" in x[0][-1]["content"]][0]
            self.assertNotIn("write_file", [x["function"]["name"] for x in worker[1]])

    def test_member_and_summary_streaming_emit_speaking_and_delta(self):
        class StreamingScriptModel(ScriptModel):
            def chat(self, messages, schemas=None):
                item = self.script[0] if self.script else {"content": "完成"}
                value = super().chat(messages, schemas)
                if isinstance(value, dict) and value.get("content") and getattr(self, "on_delta", None):
                    self.on_delta(value["content"])
                return value
        model = StreamingScriptModel([
            {"content": "不拆解"}, {"content": "成员答案"}, {"content": "总结答案"}
        ])
        events, spoken = [], []
        control = GroupControl(lambda kind, **data: events.append((kind, data)))
        run_team(model, FakeTools(), {"members": MEMBERS, "workspaceTools": True,
                                     "rules": {"kickoff": False, "peerReview": False}}, "完成项目", [],
                 lambda kind, member, phase, text: spoken.append((kind, member["id"], phase, text)),
                 lambda *args: events.append(("trace", args)), control, None,
                 actor="a", members=MEMBERS, earlier=[], can_write=True)
        self.assertEqual([x[0] for x in spoken], ["planning", "speaking", "reply", "speaking", "reply"])
        self.assertTrue(any(kind == "delta" for kind, data in events))

    def test_host_mail_converges_and_is_in_summary_context(self):
        result, model, events, spoken = self.run_loop([
            call("create_task", title="留言任务", assignee="工程师"),
            {"content": "计划"},
            calls(("send_message", {"to": "主持人", "text": "请看最终结果"}),
                  ("complete_task", {"task_id": "T1", "result": "已完成"})),
            {"content": "总结"}
        ], rules={"maxTeamRounds": 2})
        summary_prompt = model.calls[-1][0][-1]["content"]
        self.assertIn("给主持人的留言", summary_prompt)
        self.assertIn("请看最终结果", summary_prompt)

    def test_delivery_is_verified_after_writer_answer_and_summary_is_grounded(self):
        class Delivery:
            pending = True
            report = {"status": "passed", "exitCode": 0, "repairAttempts": 0}
            def __init__(self):
                self.calls = []
            def verify(self, session, answer, **kwargs):
                self.calls.append((session, answer, kwargs))
                self.pending = False
                return "验收后的答案"
            def grounded_answer(self, answer):
                return "已接地总结：" + answer
        delivery = Delivery()
        result, model, events, spoken = self.run_loop([
            call("create_task", title="写文件", assignee="工程师", needs_write=True),
            {"content": "计划"}, {"content": "执行完成"}, {"content": "主持总结"}
        ], delivery=delivery)
        self.assertEqual(len(delivery.calls), 1)
        self.assertEqual(delivery.calls[0][1], "执行完成")
        self.assertEqual(result["summary"], "已接地总结：主持总结")


class P6KickoffModel:
    def __init__(self):
        self.barrier = threading.Barrier(2)
        self.kickoff_members = []
        self.lock = threading.Lock()
        self.calls = []

    def chat(self, messages, schemas=None):
        self.calls.append((messages, schemas or []))
        system, last = messages[0]["content"], messages[-1]
        body = last.get("content") or ""
        if '"team_phase": "kickoff"' in body:
            context = json.loads(body)
            with self.lock:
                self.kickoff_members.append(context["成员"]["id"])
            self.barrier.wait(timeout=1)
            return {"content": "我理解目标，可负责" + context["成员"]["name"] + "的部分"}
        if "你是主持人，请根据全部并行脑暴" in system:
            if last["role"] == "tool":
                return {"content": "已去重补缺"}
            return call("create_task", title="执行主任务", assignee="工程师")
        if "你是团队成员" in system:
            return {"content": "执行完成"}
        if "请如实总结任务板" in system:
            return {"content": "主持总结"}
        return {"content": "完成"}


class P6LiveQuestionModel:
    def __init__(self):
        self.question_delivered = threading.Event()
        self.b_started = threading.Event()
        self.receipts = []
        self.calls = []
        self._ids = 0
        self.lock = threading.Lock()

    def _call(self, name, **arguments):
        with self.lock:
            self._ids += 1
            cid = "%s-%d" % (name, self._ids)
        return {"tool_calls": [{"id": cid, "function": {"name": name, "arguments": arguments}}]}

    def chat(self, messages, schemas=None):
        self.calls.append((messages, schemas or []))
        system, last = messages[0]["content"], messages[-1]
        body = last.get("content") or ""
        if "你是主持人，只拆解和指派任务" in system:
            if last["role"] == "tool":
                return {"content": "已拆解"}
            return calls(("create_task", {"title": "A提问", "assignee": "工程师"}),
                         ("create_task", {"title": "B答疑", "assignee": "评审员"}))
        if "请如实总结任务板" in system:
            return {"content": "问答已收敛"}
        if last["role"] == "user" and "你的任务" in body:
            task_title = json.loads(body)["你的任务"]["title"]
            if task_title == "A提问":
                if not self.b_started.wait(1):
                    raise AssertionError("B 没有进入正在运行状态")
                return self._call("ask_member", to="评审员", question="你看到的关键风险是什么？")
            if task_title == "B答疑":
                self.b_started.set()
                if not self.question_delivered.wait(1):
                    raise AssertionError("问题没有实时投递")
                return self._call("list_tasks")
        if last["role"] == "tool":
            receipt = json.loads(body)
            self.receipts.append(receipt)
            questions = [row for row in receipt.get("新消息", []) if row.get("kind") == "question"]
            if questions:
                return self._call("reply_message", message_id=questions[0]["id"], text="风险是边界没有回归测试")
            if receipt.get("mode") == "live":
                return {"content": "A收到了真实同事答复"}
            if receipt.get("message", {}).get("kind") == "answer":
                return {"content": "B已完成实时答疑"}
            return {"content": "工具续转完成"}
        return {"content": "完成"}


class P6WriteConcurrencyModel:
    def __init__(self):
        self.read_active = threading.Event()
        self.write_active = threading.Event()
        self.overlapped = threading.Event()
        self.lock = threading.Lock()
        self.stats = {"active_writes": 0, "max_writes": 0}

    def chat(self, messages, schemas=None):
        system, last = messages[0]["content"], messages[-1]
        body = last.get("content") or ""
        if "你是主持人，只拆解和指派任务" in system:
            if last["role"] == "tool":
                return {"content": "已拆解"}
            return calls(("create_task", {"title": "写入一", "assignee": "工程师", "needs_write": True}),
                         ("create_task", {"title": "只读核对", "assignee": "评审员"}),
                         ("create_task", {"title": "写入二", "assignee": "工程师", "needs_write": True}))
        if "请如实总结任务板" in system:
            return {"content": "并发执行完成"}
        if last["role"] == "user" and "你的任务" in body:
            title = json.loads(body)["你的任务"]["title"]
            if title == "只读核对":
                self.read_active.set()
                if not self.write_active.wait(1):
                    raise AssertionError("只读任务没有与写任务重叠")
                self.overlapped.set()
                return {"content": "只读核对完成"}
            if title.startswith("写入"):
                with self.lock:
                    self.stats["active_writes"] += 1
                    self.stats["max_writes"] = max(self.stats["max_writes"], self.stats["active_writes"])
                self.write_active.set()
                if title == "写入一":
                    if not self.read_active.wait(1):
                        raise AssertionError("写任务没有与只读任务重叠")
                    self.overlapped.set()
                with self.lock:
                    self.stats["active_writes"] -= 1
                return {"content": title + "完成"}
        return {"content": "完成"}


class P6ReviewModel:
    def __init__(self):
        self.review_barrier = threading.Barrier(2)
        self.review_pairs = []
        self.lock = threading.Lock()

    @staticmethod
    def _user_context(messages):
        for item in reversed(messages):
            if item.get("role") == "user":
                try:
                    return json.loads(item.get("content") or "{}")
                except ValueError:
                    return {}
        return {}

    def chat(self, messages, schemas=None):
        system, last = messages[0]["content"], messages[-1]
        body = last.get("content") or ""
        if "你是主持人，只拆解和指派任务" in system:
            if last["role"] == "tool":
                return {"content": "已拆解"}
            return calls(("create_task", {"title": "开发结果", "assignee": "工程师"}),
                         ("create_task", {"title": "测试结果", "assignee": "评审员"}))
        if "请如实总结任务板" in system:
            return {"content": "包含互评的总结"}
        context = self._user_context(messages)
        if "复核对象" in context:
            pair = (context["复核者"]["id"], context["复核对象"]["id"])
            if last["role"] == "user":
                with self.lock:
                    self.review_pairs.append(pair)
                self.review_barrier.wait(timeout=1)
                if pair[0] == "a":
                    return call("create_task", title="修复互评缺口", assignee="工程师")
                return {"content": "评审员复核工程师：建议补边界说明"}
            if last["role"] == "tool":
                return {"content": "工程师复核评审员：已创建修复任务"}
        if last["role"] == "user" and "你的任务" in body:
            title = json.loads(body)["你的任务"]["title"]
            return {"content": title + "完成"}
        return {"content": "完成"}


class RealtimeCoordinatorTests(unittest.TestCase):
    def coordinator(self, timeout=.5, checkpoint=lambda: None, consult=None):
        self.box = Mailbox(roster=["a", "b", "c"])
        self.consults = []

        def fallback(to, question, source):
            self.consults.append((source, to, question))
            return "consult:" + to

        return RealtimeCoordinator(self.box, ["a", "b", "c"], timeout, checkpoint,
                                   consult or fallback)

    def test_mutual_wait_falls_back_to_consult_without_deadlock(self):
        coordinator = self.coordinator()
        coordinator.online("a")
        coordinator.online("b")
        first = []
        worker = threading.Thread(target=lambda: first.append(coordinator.ask("b", "a", "A能否回复？")))
        worker.start()
        deadline = time.monotonic() + .5
        while coordinator.waiting_for("b") != "a" and time.monotonic() < deadline:
            time.sleep(.005)
        second = coordinator.ask("a", "b", "B能否回复？")
        self.assertEqual(second["mode"], "consult")
        question = self.box.pending_questions("a")[0]
        self.box.reply("a", question["id"], "A的实时答复")
        worker.join(.5)
        self.assertFalse(worker.is_alive())
        self.assertEqual(first[0]["mode"], "live")

    def test_three_simultaneous_questions_reserve_wait_edges_before_delivery(self):
        class GatedMailbox(Mailbox):
            def __init__(self):
                super().__init__(roster=["a", "b", "c"])
                self.senders = 0
                self.all_sending = threading.Event()
                self.send_lock = threading.Lock()

            def send(self, *args, **kwargs):
                with self.send_lock:
                    self.senders += 1
                    if self.senders == 3:
                        self.all_sending.set()
                self.all_sending.wait(.08)
                return super().send(*args, **kwargs)

        box = GatedMailbox()
        coordinator = RealtimeCoordinator(box, ["a", "b", "c"], 0, lambda: None,
                                          lambda to, question, source: "回退:" + to)
        for member in ("a", "b", "c"):
            coordinator.online(member)
        results = []
        lock = threading.Lock()

        def ask(source, target):
            result = coordinator.ask(source, target, source + "->" + target)
            with lock:
                results.append(result)

        threads = [threading.Thread(target=ask, args=pair)
                   for pair in (("a", "b"), ("b", "c"), ("c", "a"))]
        for thread in threads:
            thread.start()
        for thread in threads:
            thread.join(.5)
        self.assertTrue(all(not thread.is_alive() for thread in threads))
        self.assertIn("consult", [row["mode"] for row in results])

    def test_consult_and_live_wait_failures_return_failed_without_crashing(self):
        def broken_consult(to, question, source):
            raise AgentError("被咨询会话达到 24 轮上限")

        offline = self.coordinator(consult=broken_consult)
        failed = offline.ask("a", "b", "请回答")
        self.assertFalse(failed["ok"])
        self.assertEqual(failed["mode"], "failed")
        self.assertIn("24", failed["error"])

        checks = []
        def broken_wait():
            checks.append(1)
            if len(checks) >= 2:
                raise AgentError("实时等待中普通失败")

        live = self.coordinator(timeout=.5, checkpoint=broken_wait)
        live.online("a")
        live.online("b")
        failed = live.ask("a", "b", "等待答复")
        self.assertFalse(failed["ok"])
        self.assertEqual(failed["mode"], "failed")
        self.assertIn("普通失败", failed["error"])
        self.assertIsNone(live.waiting_for("a"))

        def ordinary_wait_failure():
            raise RuntimeError("实时等待一般异常")

        ordinary = self.coordinator(timeout=.5, checkpoint=ordinary_wait_failure)
        ordinary.online("a")
        ordinary.online("b")
        failed = ordinary.ask("a", "b", "等待普通异常")
        self.assertFalse(failed["ok"])
        self.assertEqual(failed["mode"], "failed")
        self.assertIn("一般异常", failed["error"])
        self.assertIsNone(ordinary.waiting_for("a"))

    def test_budget_exhaustion_has_distinct_type_and_still_propagates(self):
        budget = TurnBudget({"maxCalls": 1})
        budget.claim()
        with self.assertRaises(AgentError) as caught:
            budget.claim()
        self.assertEqual(type(caught.exception).__name__, "BudgetExhausted")

        coordinator = self.coordinator(consult=lambda to, question, source: budget.claim())
        with self.assertRaises(type(caught.exception)):
            coordinator.ask("a", "b", "不能吞掉预算终止")

    def test_timeout_is_explicit_and_interrupt_cleans_wait_edge(self):
        coordinator = self.coordinator(timeout=0)
        coordinator.online("a")
        coordinator.online("b")
        timeout = coordinator.ask("a", "b", "不会回复")
        self.assertEqual(timeout["mode"], "timeout")
        self.assertIn("超时", timeout["answer"])
        self.assertIsNone(coordinator.waiting_for("a"))

        checks = []

        def stop():
            checks.append(1)
            if len(checks) == 2:
                raise TeamCancelled("用户停止")

        interrupted = self.coordinator(timeout=1, checkpoint=stop)
        interrupted.online("a")
        interrupted.online("b")
        with self.assertRaises(TeamCancelled):
            interrupted.ask("a", "b", "等待时停止")
        self.assertIsNone(interrupted.waiting_for("a"))

    def test_finishing_member_uses_same_session_to_answer_pending_question(self):
        coordinator = self.coordinator()
        coordinator.online("a")
        coordinator.online("b")
        result = []
        asker = threading.Thread(target=lambda: result.append(coordinator.ask("a", "b", "请在结束前回复")))
        asker.start()
        deadline = time.monotonic() + .5
        while not self.box.pending_questions("b") and time.monotonic() < deadline:
            time.sleep(.005)

        class SameSession:
            def __init__(self, box):
                self.box, self.calls = box, []
            def ask(self, prompt, **kwargs):
                self.calls.append(prompt)
                question = self.box.pending_questions("b")[0]
                self.box.reply("b", question["id"], "原会话追加的答复")
                return "已回复"

        session = SameSession(self.box)
        coordinator.finish_session("b", session)
        asker.join(.5)
        self.assertEqual(len(session.calls), 1)
        self.assertIn("未答提问", session.calls[0])
        self.assertEqual(result[0]["mode"], "live")
        self.assertEqual(result[0]["answer"], "原会话追加的答复")

    def test_finishing_member_fallback_failure_unblocks_asker_as_failed(self):
        def broken_consult(to, question, source):
            raise RuntimeError("回退咨询也失败")

        coordinator = self.coordinator(timeout=.5, consult=broken_consult)
        coordinator.online("a")
        coordinator.online("b")
        result = []
        asker = threading.Thread(target=lambda: result.append(coordinator.ask("a", "b", "请回复")))
        asker.start()
        deadline = time.monotonic() + .5
        while not self.box.pending_questions("b") and time.monotonic() < deadline:
            time.sleep(.005)

        class BrokenSession:
            def ask(self, *args, **kwargs):
                raise AgentError("追加回复失败")

        coordinator.finish_session("b", BrokenSession())
        asker.join(.5)
        self.assertFalse(asker.is_alive())
        self.assertFalse(result[0]["ok"])
        self.assertEqual(result[0]["mode"], "failed")
        self.assertIn("回退咨询也失败", result[0]["error"])


class P6TeamLoopIntegrationTests(unittest.TestCase):
    def test_kickoff_members_reach_same_barrier_and_phase_events_are_emitted(self):
        model = P6KickoffModel()
        events, spoken = [], []
        result = run_team(model, FakeTools(),
                          {"members": MEMBERS, "workspaceTools": True,
                           "rules": {"kickoff": True, "peerReview": False, "parallelism": 2}},
                          "并行分析", [],
                          lambda kind, member, phase, text: spoken.append((kind, member["id"], phase, text)),
                          lambda *args: None, GroupControl(lambda kind, **data: events.append((kind, data))), None,
                          actor="a", members=MEMBERS, earlier=[], can_write=False)
        self.assertEqual(set(model.kickoff_members), {"a", "b"})
        self.assertEqual([row[1] for row in spoken if row[2] == "kickoff"], ["a", "b"])
        self.assertEqual([data["phase"] for kind, data in events if kind == "team_phase"],
                         ["kickoff", "plan", "execute", "summary"])
        self.assertEqual(next(data["models"] for kind, data in events
                              if kind == "team_phase" and data["phase"] == "kickoff"), ["a", "b"])
        self.assertEqual(len(result["kickoff"]), 2)

    def test_running_member_receives_question_in_tool_receipt_and_replies_live(self):
        model = P6LiveQuestionModel()
        events = []

        def emit(kind, **data):
            events.append((kind, data))
            if kind == "team_message" and data.get("message_kind") == "question":
                model.question_delivered.set()

        result = run_team(model, FakeTools(),
                          {"members": MEMBERS, "workspaceTools": True,
                           "rules": {"kickoff": False, "peerReview": False, "parallelism": 2, "askTimeout": 2}},
                          "实时问答", [], lambda *args: None, lambda *args: None,
                          GroupControl(emit), None, actor="a", members=MEMBERS, earlier=[], can_write=False)
        self.assertTrue(any(row.get("新消息") and row["新消息"][0]["kind"] == "question"
                            for row in model.receipts))
        consult = next(data for kind, data in events if kind == "team_consult")
        self.assertEqual(consult["mode"], "live")
        self.assertIn("边界", consult["answer"])
        self.assertEqual(result["consults"][0]["mode"], "live")
        self.assertEqual(result["consults"][0]["question"], "你看到的关键风险是什么？")
        self.assertTrue(all(task["status"] == "done" for task in result["tasks"]))

    def test_one_write_runs_with_read_only_but_two_writes_never_overlap(self):
        model = P6WriteConcurrencyModel()
        result = run_team(model, FakeTools(),
                          {"members": MEMBERS, "workspaceTools": True,
                           "rules": {"kickoff": False, "peerReview": False}},
                          "修改并核对", [], lambda *args: None, lambda *args: None,
                          GroupControl(lambda *args, **kwargs: None), None,
                          actor="a", members=MEMBERS, earlier=[], can_write=True)
        self.assertTrue(model.overlapped.is_set())
        self.assertEqual(model.stats["max_writes"], 1)
        self.assertEqual([task["status"] for task in result["tasks"]], ["done", "done", "done"])

    def test_peer_review_rotates_without_self_review_and_dispatches_one_repair_round(self):
        model = P6ReviewModel()
        events, spoken = [], []
        result = run_team(model, FakeTools(),
                          {"members": MEMBERS, "workspaceTools": True,
                           "rules": {"kickoff": False, "peerReview": True, "parallelism": 2}},
                          "执行并互评", [],
                          lambda kind, member, phase, text: spoken.append((kind, member["id"], phase, text)),
                          lambda *args: None, GroupControl(lambda kind, **data: events.append((kind, data))), None,
                          actor="a", members=MEMBERS, earlier=[], can_write=False)
        self.assertEqual(set(model.review_pairs), {("a", "b"), ("b", "a")})
        self.assertTrue(all(source != target for source, target in model.review_pairs))
        self.assertEqual({(row["reviewer"], row["author"]) for row in result["reviews"]},
                         {("a", "b"), ("b", "a")})
        repaired = next(task for task in result["tasks"] if task["title"] == "修复互评缺口")
        self.assertEqual(repaired["status"], "done")
        self.assertEqual([data["phase"] for kind, data in events if kind == "team_phase"],
                         ["plan", "execute", "review", "summary"])
        self.assertEqual(next(data["models"] for kind, data in events
                              if kind == "team_phase" and data["phase"] == "review"), ["a", "b"])
        self.assertEqual({member for kind, member, phase, text in spoken if phase == "review"}, {"a", "b"})

    def test_sync_consult_forces_direct_answer_after_four_tool_calls(self):
        class ConsultLoopModel:
            def __init__(self):
                self.consult_tools = 0

            def chat(self, messages, schemas=None):
                system, last = messages[0]["content"], messages[-1]
                body = last.get("content") or ""
                if "你是主持人，只拆解和指派任务" in system:
                    if last["role"] == "tool":
                        return {"content": "已拆分"}
                    return call("create_task", title="需要咨询", assignee="工程师")
                if "你是被咨询的成员" in system:
                    if not schemas:
                        return {"content": "小步数上限后直接回答"}
                    self.consult_tools += 1
                    return {"tool_calls": [{"id": "consult-%d" % self.consult_tools,
                                             "function": {"name": "read_file",
                                                          "arguments": {"path": "calc.py"}}}]}
                if last["role"] == "user" and "你的任务" in body:
                    return call("ask_member", to="评审员", question="请给一句结论")
                if last["role"] == "tool":
                    receipt = json.loads(body)
                    if receipt.get("mode") in ("consult", "failed"):
                        return {"content": "咨询已收敛"}
                if "请如实总结任务板" in system:
                    return {"content": "总结"}
                return {"content": "完成"}

        model = ConsultLoopModel()
        result = run_team(model, FakeTools(),
                          {"members": MEMBERS, "workspaceTools": True,
                           "rules": {"kickoff": False, "peerReview": False, "maxTeamRounds": 1}},
                          "咨询", [], lambda *args: None, lambda *args: None,
                          GroupControl(lambda *args, **kwargs: None), None,
                          actor="a", members=MEMBERS, earlier=[], can_write=False)
        self.assertLessEqual(model.consult_tools, 4)
        self.assertEqual(result["consults"][0]["mode"], "consult")
        self.assertEqual(result["tasks"][0]["status"], "done")

    def test_review_author_stays_online_to_answer_late_question_live(self):
        class ReviewAnswerModel:
            def __init__(self):
                self.b_primary_returned = threading.Event()

            @staticmethod
            def context(messages):
                for item in reversed(messages):
                    if item.get("role") == "user":
                        try:
                            return json.loads(item.get("content") or "{}")
                        except ValueError:
                            return {}
                return {}

            def chat(self, messages, schemas=None):
                system, last = messages[0]["content"], messages[-1]
                body = last.get("content") or ""
                if "你是主持人，只拆解和指派任务" in system:
                    if last["role"] == "tool":
                        return {"content": "已拆分"}
                    return calls(("create_task", {"title": "A 结果", "assignee": "工程师"}),
                                 ("create_task", {"title": "B 结果", "assignee": "评审员"}))
                context = self.context(messages)
                if "复核对象" in context:
                    reviewer = context["复核者"]["id"]
                    if last["role"] == "user":
                        if reviewer == "b":
                            self.b_primary_returned.set()
                            return {"content": "B 的主要互评已完成"}
                        self.b_primary_returned.wait(.5)
                        time.sleep(.03)
                        return call("ask_member", to="评审员", question="请解释 B 结果的边界")
                    if last["role"] == "tool":
                        receipt = json.loads(body)
                        if receipt.get("mode") == "live":
                            return {"content": "A 收到了作者实时答复"}
                if last["role"] == "user" and "未答提问" in body:
                    pending = json.loads(body)["未答提问"]
                    return call("reply_message", message_id=pending[0]["id"], text="B 在原会话回答边界")
                if last["role"] == "user" and "你的任务" in body:
                    return {"content": "执行完成"}
                if "请如实总结任务板" in system:
                    return {"content": "总结"}
                return {"content": "完成"}

        model = ReviewAnswerModel()
        result = run_team(model, FakeTools(),
                          {"members": MEMBERS, "workspaceTools": True,
                           "rules": {"kickoff": False, "peerReview": True, "parallelism": 2,
                                     "askTimeout": 1}},
                          "执行后互评", [], lambda *args: None, lambda *args: None,
                          GroupControl(lambda *args, **kwargs: None), None,
                          actor="a", members=MEMBERS, earlier=[], can_write=False)
        self.assertEqual(result["consults"][0]["mode"], "live")
        self.assertIn("原会话", result["consults"][0]["answer"])

    def test_summary_context_flags_nonexistent_message_references(self):
        class EvidenceModel:
            def __init__(self):
                self.summary_contexts = []

            def chat(self, messages, schemas=None):
                system, last = messages[0]["content"], messages[-1]
                body = last.get("content") or ""
                if "你是主持人，只拆解和指派任务" in system:
                    if last["role"] == "tool":
                        return {"content": "已拆分"}
                    return call("create_task", title="分析", assignee="工程师")
                if last["role"] == "user" and "你的任务" in body:
                    return {"content": "已与 M99 交叉确认"}
                if "请如实总结任务板" in system:
                    self.summary_contexts.append(json.loads(body)["总结上下文"])
                    return {"content": "总结"}
                return {"content": "完成"}

        model = EvidenceModel()
        run_team(model, FakeTools(),
                 {"members": MEMBERS, "rules": {"kickoff": False, "peerReview": False}},
                 "分析", [], lambda *args: None, lambda *args: None,
                 GroupControl(lambda *args, **kwargs: None), None,
                 actor="a", members=MEMBERS, earlier=[], can_write=False)
        issues = model.summary_contexts[0]["协作证据校验"]
        self.assertEqual(issues[0]["问题"], "引用了不存在的消息编号")
        self.assertEqual(issues[0]["消息编号"], ["M99"])

    def test_review_agent_error_is_recorded_without_aborting_other_reviews(self):
        class ReviewFailureModel:
            def __init__(self):
                self.summary_seen = []
                self.review_systems = []

            @staticmethod
            def context(messages):
                for item in reversed(messages):
                    if item.get("role") == "user":
                        try:
                            return json.loads(item.get("content") or "{}")
                        except ValueError:
                            return {}
                return {}

            def chat(self, messages, schemas=None):
                system, last = messages[0]["content"], messages[-1]
                body = last.get("content") or ""
                if "你是主持人，只拆解和指派任务" in system:
                    if last["role"] == "tool":
                        return {"content": "已拆分"}
                    return calls(("create_task", {"title": "A", "assignee": "工程师"}),
                                 ("create_task", {"title": "B", "assignee": "评审员"}))
                context = self.context(messages)
                if "复核对象" in context:
                    self.review_systems.append(system)
                    if context["复核者"]["id"] == "a":
                        raise AgentError("每位成员每轮最多咨询3次")
                    return {"content": "B 的互评完成"}
                if last["role"] == "user" and "你的任务" in body:
                    return {"content": "执行完成"}
                if "请如实总结任务板" in system:
                    self.summary_seen.append(json.loads(body)["总结上下文"])
                    return {"content": "主持人如实总结"}
                return {"content": "完成"}

        model = ReviewFailureModel()
        result = run_team(model, FakeTools(),
                          {"members": MEMBERS, "rules": {"kickoff": False, "peerReview": True,
                                                          "parallelism": 2}},
                          "执行并互评", [], lambda *args: None, lambda *args: None,
                          GroupControl(lambda *args, **kwargs: None), None,
                          actor="a", members=MEMBERS, earlier=[], can_write=False)
        self.assertEqual(len(result["reviews"]), 2)
        failed = next(row for row in result["reviews"] if row["reviewer"] == "a")
        self.assertIn("互评受阻", failed["text"])
        self.assertTrue(failed["failed"])
        self.assertIn("咨询", failed["error"])
        self.assertEqual(next(row for row in result["reviews"] if row["reviewer"] == "b")["text"], "B 的互评完成")
        self.assertTrue(model.review_systems)
        self.assertTrue(all("咨询次数达到上限后不得重试" in text
                            for text in model.review_systems))
        self.assertEqual(model.summary_seen[0]["互评意见"], result["reviews"])


if __name__ == "__main__":
    unittest.main()
