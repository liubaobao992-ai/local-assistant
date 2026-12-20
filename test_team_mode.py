import json
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from group_chat import discuss, participants
from live_group import GroupControl, Redirect
from team_loop import run_team


MEMBERS = [
    {"id": "host", "name": "主持人", "role": "协调与汇总", "settings": {}},
    {"id": "writer", "name": "工程师", "role": "实现和写入", "settings": {}},
    {"id": "reviewer", "name": "评审员", "role": "测试和复核", "settings": {}},
]


def tool_call(name, **arguments):
    return {"tool_calls": [{"id": name, "function": {"name": name, "arguments": arguments}}]}


class ScriptModel:
    def __init__(self, script):
        self.script = list(script)
        self.calls = []

    def chat(self, messages, schemas=None):
        self.calls.append((messages, schemas or []))
        item = self.script.pop(0) if self.script else {"content": "完成"}
        return item() if callable(item) else item


def group(mode="team", **extra):
    value = {"mode": mode, "members": MEMBERS, "executor": "writer",
             "rules": {"kickoff": False, "peerReview": False}}
    value.update(extra)
    return value


class TeamModeTests(unittest.TestCase):
    def test_team_mode_runs_host_workers_and_summary_and_keeps_messages(self):
        model = ScriptModel([
            tool_call("create_task", title="实现", assignee="工程师", needs_write=True),
            {"content": "已拆解"}, {"content": "已实现"}, {"content": "最终总结"},
        ])
        spoken, events = [], []
        state = None
        from group_chat import GroupTurn
        state = GroupTurn()
        state.budget = None
        control = GroupControl(lambda kind, **data: events.append((kind, data)))
        result = run_team(model, Mock(workspace=Path("/tmp")), group(), "实现并复核", [],
                          lambda kind, member, phase, text: spoken.append((kind, member["id"], phase, text)),
                          Mock(), control, state, None, None, actor="writer", members=MEMBERS,
                          earlier=[], can_write=True)
        self.assertEqual(result["summary"], "最终总结")
        self.assertEqual([row[1] for row in spoken if row[0] == "reply"], ["writer", "host"])
        self.assertEqual([row["speaker"] for row in state.messages], ["工程师", "主持人"])
        schedules = [data for kind, data in events if kind == "schedule"]
        self.assertTrue(schedules)
        self.assertTrue(all({"models", "target", "phase"}.issubset(item) for item in schedules))
        self.assertTrue(all("task" not in item and "member" not in item for item in schedules))

    def test_smart_plan_team_dispatches_to_team_loop(self):
        planner = Mock()
        planner.chat.return_value = {"content": json.dumps({
            "mode": "team",
            "steps": [{"name": "工程师", "task": "实现"}, {"name": "评审员", "task": "复核"}],
        }, ensure_ascii=False)}
        with patch("group_chat.profile_model", return_value=planner), patch("group_chat.run_team") as run:
            run.return_value = {"summary": "团队总结"}
            discuss(Mock(), Mock(workspace=Path("/tmp")), group("smart"), "实现并复核", [], Mock(), Mock())
        self.assertEqual(run.call_count, 1)
        self.assertEqual(run.call_args.kwargs["actor"], "writer")
        self.assertEqual(run.call_args.kwargs["members"], MEMBERS)

    def test_mentions_and_quotes_do_not_enter_team_loop(self):
        self.assertTrue(participants(MEMBERS, "team", "普通任务")[1] is False)
        self.assertEqual([m["id"] for m, _ in participants(MEMBERS, "team", "@评审员 看看") [0]], ["reviewer"])
        with patch("group_chat.run_team") as run:
            model = Mock()
            model.chat.return_value = {"content": "原逻辑回复"}
            discuss(model, Mock(workspace=Path("/tmp")), group(), "@评审员 看看", [], Mock(), Mock())
            run.assert_not_called()

    def test_team_write_permission_is_only_actor_and_readonly_has_none(self):
        for can_write, expected in ((True, True), (False, False)):
            model = ScriptModel([
                tool_call("create_task", title="写文件", assignee="工程师", needs_write=True),
                {"content": "计划"}, {"content": "执行"}, {"content": "总结"},
            ])
            from group_chat import GroupTurn
            state = GroupTurn(readonly=not can_write)
            events = []
            run_team(model, Mock(workspace=Path("/tmp")), group(workspaceTools=True), "写入文件", [],
                     lambda *args: None, Mock(), GroupControl(lambda k, **d: events.append((k, d))), state,
                     None, None, actor="writer", members=MEMBERS, earlier=[], can_write=can_write)
            worker = next(schemas for messages, schemas in model.calls if "你的任务" in messages[-1]["content"])
            self.assertEqual("write_file" in [item["function"]["name"] for item in worker], expected)

    def test_redirect_reenters_team_with_new_prompt_and_previous(self):
        from group_chat import GroupTurn
        calls = []

        def fake_run(*args, **kwargs):
            calls.append((args[3], list(kwargs["earlier"]), args[8].previous[:]))
            if len(calls) == 1:
                args[7].receive({"id": "r1", "action": "steer", "text": "补充安全要求"})
                args[7].checkpoint()
            return {"summary": "完成"}

        with patch("group_chat.run_team", side_effect=fake_run):
            discuss(Mock(), Mock(workspace=Path("/tmp")), group(), "拆分任务", [], Mock(), Mock(),
                    control=GroupControl(lambda *args, **kwargs: None))
        self.assertEqual([item[0] for item in calls], ["拆分任务", "补充安全要求"])
        self.assertEqual(calls[1][2], ["拆分任务"])

    def test_create_task_for_colleague_emits_handoff(self):
        model = ScriptModel([
            tool_call("create_task", title="先实现", assignee="工程师"),
            {"content": "已拆解"},
            tool_call("create_task", title="给评审复核", assignee="评审员"),
            {"content": "已派活"}, {"content": "已复核"}, {"content": "总结"},
        ])
        events = []
        run_team(model, Mock(workspace=Path("/tmp")), group(), "协作", [], lambda *args: None, Mock(),
                 GroupControl(lambda kind, **data: events.append((kind, data))), None, None, None,
                 actor="writer", members=MEMBERS, earlier=[], can_write=False)
        handoffs = [data for kind, data in events if kind == "handoff"]
        self.assertTrue(handoffs)
        writer_handoff = next(item for item in handoffs if item["member"] == "writer")
        self.assertEqual(writer_handoff["target"], "reviewer")


if __name__ == "__main__":
    unittest.main()
