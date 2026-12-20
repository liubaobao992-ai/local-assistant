import unittest
import threading
import time

from team_board import Mailbox, TaskBoard, team_tools
from work_plan import WorkPlanTracker


class TeamBoardTests(unittest.TestCase):
    def setUp(self):
        self.events = []
        self.tracker = WorkPlanTracker(emit=lambda kind, **data: self.events.append((kind, data)))
        self.board = TaskBoard(
            actor="exec", roster=["host", "exec", "review"],
            emit=lambda kind, **data: self.events.append((kind, data)),
            tracker=self.tracker,
        )

    def test_create_normalizes_titles_deduplicates_and_syncs_work_plan(self):
        first = self.board.add("  写   代码  ", detail="实现接口", creator="host")
        duplicate = self.board.add("写代码", detail="不同描述", creator="host")
        self.assertEqual(first["id"], "T1")
        self.assertEqual(duplicate["id"], first["id"])
        self.assertEqual(len(self.board.snapshot()), 1)
        self.assertEqual(self.tracker.steps[0]["title"], "写 代码")
        self.assertEqual(self.tracker.steps[0]["status"], "pending")
        self.assertTrue(any(kind == "team_board" for kind, _ in self.events))

    def test_limits_default_and_hard_ceiling(self):
        limited = TaskBoard(max_tasks=2)
        limited.add("一", creator="h")
        limited.add("二", creator="h")
        with self.assertRaisesRegex(ValueError, "上限"):
            limited.add("三", creator="h")
        with self.assertRaisesRegex(ValueError, "12"):
            TaskBoard(max_tasks=13)

    def test_dependencies_require_existing_tasks_and_acyclic_graph(self):
        a = self.board.add("A", creator="host")
        b = self.board.add("B", creator="host", depends_on=[a["id"]])
        with self.assertRaisesRegex(ValueError, "不存在"):
            self.board.add("C", creator="h", depends_on=["T99"])
        with self.assertRaisesRegex(ValueError, "环"):
            self.board.update(a["id"], depends_on=[b["id"]])
        self.assertEqual([t["id"] for t in self.board.ready_tasks()], [a["id"]])

    def test_needs_write_can_only_be_assigned_to_executor_and_claim_starts_task(self):
        task = self.board.add("改文件", creator="host", needs_write=True)
        with self.assertRaisesRegex(ValueError, "执行人"):
            self.board.assign(task["id"], "review")
        claimed = self.board.claim(task["id"], "exec")
        self.assertEqual(claimed["status"], "in_progress")
        self.assertEqual(self.board.complete(task["id"], "exec", "已完成")["status"], "done")
        self.assertEqual(self.tracker.steps[0]["status"], "completed")

    def test_attempts_are_limited_and_blocked_syncs(self):
        task = self.board.add("反复任务", creator="host", assignee="exec")
        self.board.start(task["id"], "exec")
        self.board.block(task["id"], "exec", "缺少资料")
        self.assertEqual(self.board.snapshot()[0]["status"], "blocked")
        self.assertEqual(self.tracker.steps[0]["status"], "blocked")
        self.board.start(task["id"], "exec")
        self.board.block(task["id"], "exec", "仍缺资料")
        with self.assertRaisesRegex(ValueError, "尝试"):
            self.board.start(task["id"], "exec")

    def test_mailbox_broadcast_unread_deduplication_and_read(self):
        box = Mailbox(roster=["a", "b", "c"], emit=lambda kind, **data: self.events.append((kind, data)))
        self.assertTrue(box.send("a", "b", "请看结果"))
        self.assertFalse(box.send("a", "b", " 请看 结果 "))
        box.send("a", "全体", "公告")
        self.assertEqual([m["text"] for m in box.unread("b")], ["请看结果", "公告"])
        self.assertEqual(box.unread("b"), [])
        self.assertEqual([m["to"] for m in box.unread("c")], ["全体"])
        self.assertTrue(any(kind == "team_message" for kind, _ in self.events))

    def test_mailbox_questions_answers_keep_thread_fields_and_wake_waiter(self):
        box = Mailbox(roster=["a", "b", "c"], emit=lambda kind, **data: self.events.append((kind, data)))
        question = box.send("a", "b", "依据是什么？", kind="question")
        self.assertEqual(question["id"], "M1")
        self.assertEqual(question["kind"], "question")
        self.assertIsNone(question["reply_to"])
        received = []
        started = threading.Event()

        def wait_for_answer():
            started.set()
            received.append(box.wait_for_answer(question["id"], .5, lambda: None))

        worker = threading.Thread(target=wait_for_answer)
        worker.start()
        self.assertTrue(started.wait(.2))
        answer = box.reply("b", question["id"], "因为回归测试捕获了边界")
        worker.join(.5)
        self.assertFalse(worker.is_alive())
        self.assertEqual(received[0]["id"], answer["id"])
        self.assertEqual(answer["kind"], "answer")
        self.assertEqual(answer["reply_to"], question["id"])
        self.assertEqual(answer["to"], "a")
        emitted = [data for kind, data in self.events if kind == "team_message"]
        self.assertTrue(all({"id", "message_kind", "reply_to", "from_name", "to_name"}.issubset(item) for item in emitted))

    def test_mailbox_only_question_recipient_can_reply_and_pending_is_bounded(self):
        box = Mailbox(roster=["a", "b", "c"])
        question = box.send("a", "b", "请回复", kind="question")
        with self.assertRaisesRegex(ValueError, "收件人"):
            box.reply("c", question["id"], "伪造答案")
        self.assertEqual([row["id"] for row in box.pending_questions("b")], [question["id"]])
        box.reply("b", question["id"], "真实答案")
        self.assertEqual(box.pending_questions("b"), [])
        with self.assertRaisesRegex(ValueError, "已回复"):
            box.reply("b", question["id"], "重复答案")

    def test_mailbox_and_team_tools_reject_self_messages_and_self_answers(self):
        box = Mailbox(roster=["a", "b"])
        with self.assertRaisesRegex(ValueError, "自己"):
            box.send("a", "a", "自言自语")
        question = box.send("a", "b", "请回复", kind="question")
        with self.assertRaisesRegex(ValueError, "收件人|自己"):
            box.reply("a", question["id"], "伪造自答")

        board = TaskBoard(actor="a", roster=["a", "b"])
        tools = team_tools(board, box, "a", ["a", "b"], "a", consult=lambda to, text: "ok")
        sent = tools["send_message"][1]({"to": "a", "text": "不应送达"})
        asked = tools["ask_member"][1]({"to": "a", "question": "不应咨询自己"})
        self.assertFalse(sent["ok"])
        self.assertFalse(asked["ok"])
        self.assertIn("自己", sent["error"])
        self.assertIn("自己", asked["error"])

    def test_mailbox_wait_calls_checkpoint_and_propagates_stop(self):
        box = Mailbox(roster=["a", "b"])
        question = box.send("a", "b", "等待中断", kind="question")
        calls = []

        class Stop(Exception):
            pass

        def checkpoint():
            calls.append(time.monotonic())
            if len(calls) == 2:
                raise Stop("stop")

        with self.assertRaises(Stop):
            box.wait_for_answer(question["id"], 1, checkpoint)
        self.assertGreaterEqual(len(calls), 2)

    def test_snapshot_is_deep_copy_and_settled_includes_unread_messages(self):
        task = self.board.add("只读", creator="host", assignee="exec")
        self.board.start(task["id"], "exec")
        self.board.complete(task["id"], "exec", "结果")
        box = Mailbox(roster=["exec", "review"])
        box.send("exec", "review", "还要确认")
        snapshot = self.board.snapshot()
        snapshot[0]["title"] = "篡改"
        self.assertEqual(self.board.snapshot()[0]["title"], "只读")
        self.assertFalse(self.board.is_settled(box))
        box.unread("review")
        self.assertTrue(self.board.is_settled(box))

    def test_settled_ignores_unread_messages_for_host(self):
        box = Mailbox(roster=["host", "exec"])
        box.send("exec", "host", "请主持人确认")
        self.assertTrue(self.board.is_settled(box))

    def test_member_names_and_ids_normalize_and_snapshot_contains_names(self):
        board = TaskBoard(actor="w1", roster=[{"id": "w1", "name": "小王"}, {"id": "h1", "name": "小李"}])
        task = board.add("名字指派", creator="小李", assignee="小王")
        self.assertEqual(task["creator"], "h1")
        self.assertEqual(task["creator_name"], "小李")
        self.assertEqual(task["assignee"], "w1")
        self.assertEqual(task["assignee_name"], "小王")
        self.assertEqual(board.start(task["id"], "小王")["assignee"], "w1")

    def test_needs_write_allows_name_when_actor_is_id(self):
        board = TaskBoard(actor="w1", roster=[{"id": "w1", "name": "小王"}, {"id": "h1", "name": "小李"}])
        task = board.add("写入", creator="小李", assignee="小王", needs_write=True)
        self.assertEqual(board.start(task["id"], "小王")["status"], "in_progress")

    def test_mailbox_normalizes_names_and_returns_name_fields(self):
        box = Mailbox(roster=[{"id": "w1", "name": "小王"}, {"id": "h1", "name": "小李"}])
        self.assertTrue(box.send("小王", "小李", "你好"))
        message = box.peek("h1")[0]
        self.assertEqual(message["from"], "w1")
        self.assertEqual(message["from_name"], "小王")
        self.assertEqual(message["to"], "h1")
        self.assertEqual(message["to_name"], "小李")

    def test_peek_and_has_unread_do_not_consume_messages(self):
        box = Mailbox(roster=["a", "b"])
        box.send("a", "b", "消息")
        self.assertTrue(box.has_unread("b"))
        self.assertEqual(len(box.peek("b")), 1)
        self.assertTrue(box.has_unread("b"))
        self.assertEqual(len(box.unread("b")), 1)
        self.assertFalse(box.has_unread("b"))

    def test_broadcast_read_state_is_independent_per_recipient(self):
        box = Mailbox(roster=["a", "b", "c"])
        box.send("a", "全体", "公告")
        box.unread("b")
        self.assertTrue(box.has_unread("c"))

    def test_cancel_cascades_and_terminal_blocked_converges(self):
        board = TaskBoard(roster=["a", "b"], max_attempts=1)
        cancelled = board.add("取消", creator="a")
        child = board.add("下游", creator="a", depends_on=[cancelled["id"]])
        board.cancel(cancelled["id"], "a")
        self.assertEqual(board.snapshot()[1]["status"], "cancelled")
        self.assertIn("取消", board.snapshot()[1]["result"])
        self.assertTrue(board.is_settled())
        blocked = board.add("受阻", creator="a", assignee="b")
        board.start(blocked["id"], "b")
        board.block(blocked["id"], "b", "没有资料")
        self.assertEqual(board.ready_tasks(), [])
        downstream = board.add("受阻下游", creator="a", depends_on=[blocked["id"]])
        self.assertTrue(board.is_settled())
        self.assertIn(downstream["id"], [x["id"] for x in board.unreachable_tasks()])

    def test_duplicate_tool_receipt_identifies_existing_task(self):
        box = Mailbox(roster=["host", "exec", "review"])
        tools = team_tools(self.board, box, "host", ["host", "exec", "review"], "exec")
        self.assertTrue(tools["create_task"][1]({"title": "重复"})["ok"])
        duplicate = tools["create_task"][1]({"title": " 重复 "})
        self.assertTrue(duplicate["ok"])
        self.assertTrue(duplicate["duplicate"])
        self.assertEqual(duplicate["task_id"], "T1")

    def test_consult_budget_is_shared_when_each_member_builds_tools(self):
        board = TaskBoard(actor="a", roster=["a", "b", "c"])
        box = Mailbox(roster=["a", "b", "c"])
        first = team_tools(board, box, "a", ["a", "b", "c"], "a",
                           consult=lambda to, question: "答复", max_consults=2, per_member_consults=3)
        second = team_tools(board, box, "b", ["a", "b", "c"], "a",
                            consult=lambda to, question: "答复", max_consults=2, per_member_consults=3)
        self.assertTrue(first["ask_member"][1]({"to": "b", "question": "一"})["ok"])
        self.assertTrue(second["ask_member"][1]({"to": "c", "question": "二"})["ok"])
        self.assertFalse(first["ask_member"][1]({"to": "b", "question": "三"})["ok"])
        self.assertEqual(board.consult_budget.total, 2)


class TeamToolTests(unittest.TestCase):
    def setUp(self):
        self.events = []
        self.board = TaskBoard(actor="exec", roster=["host", "exec", "review"],
                               emit=lambda kind, **data: self.events.append((kind, data)))
        self.box = Mailbox(roster=["host", "exec", "review"],
                           emit=lambda kind, **data: self.events.append((kind, data)))
        self.tools = team_tools(self.board, self.box, "host", ["host", "exec", "review"], "exec",
                                consult=lambda to, question: {"answer": to + ": " + question})

    def call(self, name, **args):
        return self.tools[name][1](args)

    def test_tools_create_claim_complete_block_list_and_message(self):
        made = self.call("create_task", title="调查", detail="查资料")
        self.assertTrue(made["ok"])
        self.assertTrue(self.call("claim_task", task_id=made["task"]["id"])["ok"])
        self.assertTrue(self.call("complete_task", task_id="T1", result="完成")["ok"])
        self.assertTrue(self.call("send_message", to="全体", text="已交付")["ok"])
        self.assertEqual(self.call("list_tasks")["tasks"][0]["status"], "done")
        self.assertEqual(self.call("block_task", task_id="T1", reason="不能重复")["ok"], False)

    def test_message_tools_check_and_reply_to_live_question(self):
        question = self.box.send("review", "host", "能否说明依据？", kind="question")
        checked = self.call("check_messages")
        self.assertTrue(checked["ok"])
        self.assertEqual(checked["新消息"][0]["id"], question["id"])
        replied = self.call("reply_message", message_id=question["id"], text="依据是可重现回执")
        self.assertTrue(replied["ok"])
        self.assertEqual(replied["message"]["kind"], "answer")
        self.assertEqual(replied["message"]["reply_to"], question["id"])

    def test_only_host_receives_cancel_and_reassign_tools(self):
        task = self.board.add("重复任务", creator="review", assignee="review")
        member_tools = team_tools(self.board, self.box, "review", ["host", "exec", "review"], "exec", host="host")
        self.assertNotIn("cancel_task", member_tools)
        self.assertNotIn("reassign_task", member_tools)
        host_tools = team_tools(self.board, self.box, "host", ["host", "exec", "review"], "exec", host="host")
        reassigned = self.call_from(host_tools, "reassign_task", task_id=task["id"], assignee="exec")
        self.assertTrue(reassigned["ok"])
        self.assertEqual(reassigned["task"]["assignee"], "exec")
        cancelled = self.call_from(host_tools, "cancel_task", task_id=task["id"], reason="与 T2 重复")
        self.assertTrue(cancelled["ok"])
        self.assertEqual(cancelled["task"]["status"], "cancelled")
        self.assertIn("重复", cancelled["task"]["result"])

    def test_tools_validate_actor_permissions_and_consult_limits(self):
        no_write = self.call("create_task", title="写入", needs_write=True, assignee="review")
        self.assertFalse(no_write["ok"])
        self.assertIn("执行人", no_write["error"])
        self.assertFalse(self.call("complete_task", task_id="missing", result="x")["ok"])
        for _ in range(3):
            self.assertTrue(self.call("ask_member", to="review", question="意见")["ok"])
        self.assertFalse(self.call("ask_member", to="review", question="再问")["ok"])
        self.assertIn("咨询", self.call("ask_member", to="review", question="再问")["error"])

    def test_consult_is_omitted_when_callback_is_none(self):
        tools = team_tools(self.board, self.box, "host", ["host", "exec"], "exec")
        self.assertNotIn("ask_member", tools)

    def test_consult_limits_are_configurable_and_budget_is_public(self):
        tools = team_tools(self.board, self.box, "host", ["host", "exec", "review"], "exec",
                           consult=lambda to, question: "ok", max_consults=2, per_member_consults=1)
        self.assertTrue(self.call_from(tools, "ask_member", to="review", question="一")["ok"])
        self.assertFalse(self.call_from(tools, "ask_member", to="review", question="二")["ok"])
        self.assertEqual(self.board.consult_budget.per_member("host"), 1)

    @staticmethod
    def call_from(tools, name, **args):
        return tools[name][1](args)

    def test_redirect_from_consult_is_propagated(self):
        class Redirect(Exception):
            pass
        def consult(to, question):
            raise Redirect("stop")
        tools = team_tools(self.board, self.box, "host", ["host", "exec", "review"], "exec", consult=consult)
        with self.assertRaises(Redirect):
            self.call_from(tools, "ask_member", to="review", question="一")

    def test_tool_specs_describe_member_enums_and_dependency_items(self):
        box = Mailbox(roster=[{"id": "h1", "name": "主持人"}, {"id": "e1", "name": "执行人"}])
        tools = team_tools(self.board, box, "主持人",
                           [{"id": "h1", "name": "主持人"}, {"id": "e1", "name": "执行人"}], "e1")
        create = tools["create_task"][0]["function"]
        self.assertIn("何时", create["description"])
        self.assertIn("enum", create["parameters"]["properties"]["assignee"])
        self.assertEqual(create["parameters"]["properties"]["depends_on"]["items"], {"type": "string"})
        send = tools["send_message"][0]["function"]
        self.assertIn("全体", send["parameters"]["properties"]["to"]["enum"])
        self.assertEqual(tools["claim_task"][0]["function"]["parameters"]["properties"]["task_id"]["description"], "格式为 T1")

    def test_plan_notes_mark_cancelled_and_terminal_blocked(self):
        events = []
        tracker = WorkPlanTracker(emit=lambda kind, **data: events.append((kind, data)))
        board = TaskBoard(actor="exec", roster=["host", "exec"], max_attempts=1, tracker=tracker)
        cancelled = board.add("取消", creator="host")
        board.cancel(cancelled["id"], "host")
        self.assertTrue(tracker.steps[0]["note"].startswith("已取消："))
        blocked = board.add("阻塞", creator="host", assignee="exec")
        board.start(blocked["id"], "exec")
        board.block(blocked["id"], "exec", "缺资料")
        self.assertTrue(tracker.steps[-1]["note"].startswith("受阻："))


if __name__ == "__main__":
    unittest.main()
