"""Exercise fixed group blueprints using the same model/tool loop as ordinary turns."""
import json
import os
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import Mock, patch

from agent import AgentError
from desktop import bridge
from group_chat import discuss, grounded_gate_answer, resolve_sop_steps
from live_group import GroupControl
from local_tools import SCHEMAS, Tools
from test_checkpoints_and_gates import call
from test_smart_group import TEAM
import team_runtime


def step(key, role, phase="reply", **values):
    return {"id": key, "title": "步骤" + key, "role": role, "phase": phase,
            "instruction": "专门处理" + key, **values}


WRITE = step("work", "engineer", readOnly=False)
REVIEW = step("review", "reviewer", "review")
SUMMARY = step("end", "host", "summary")


class WorkflowTests(unittest.TestCase):
    def setUp(self):
        root = tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.workspace = Path(root.name).resolve()
        self.tools = Tools(self.workspace, lambda argv: False)

    def run_steps(self, steps, respond=None, prompt="实现功能并保存文件", **options):
        self.events, self.calls, self.spoken = [], [], []
        self.control = GroupControl(lambda kind, **data: self.events.append((kind, data)))
        group = dict(members=TEAM[:3], mode="smart", executor="b", workspaceTools=True, sopSteps=steps)
        group.update(options)
        model = Mock()

        def answer(messages, schemas=None):
            envelope = json.loads(messages[1]["content"])
            offered = {s["function"]["name"] for s in (SCHEMAS if schemas is None else schemas)}
            if messages[-1]["role"] == "tool":
                return {"content": "已核对回执"}
            context = envelope["参考记录"]
            self.calls.append((context, offered))
            return (respond(context, offered) if respond else None) or {"content": context["你的分工"]}

        def speak(kind, member, phase, text):
            if kind == "reply":
                self.spoken.append((member["id"], phase, member.get("stepID"), text))

        model.chat.side_effect = answer
        with patch("group_chat.smart_plan", side_effect=AssertionError("不应运行智能规划")):
            discuss(model, self.tools, group, prompt, [], speak, Mock(), control=self.control)
        return [item[2] for item in self.spoken]

    def events_for(self, kind):
        return [data for key, data in self.events if key == kind]

    def run_bridge(self, answer, **options):
        self.events = []
        model = Mock(model="fixture", models=["fixture"])
        model.chat.side_effect = answer
        # Only suppress the stdin reader. The parallel worker threads must actually run.
        with patch.dict(os.environ, LOCAL_AGENT_SUPPORT_DIR=str(self.workspace / "support")), \
                patch.object(bridge, "LocalModel", return_value=model), \
                patch.object(bridge, "threading", Event=threading.Event), \
                patch.object(bridge, "emit", lambda kind, **fields: self.events.append((kind, fields))):
            bridge.run_request(dict(op="run", workspace=str(self.workspace), **options))
        return model.chat.call_args_list

    def test_serial_steps_keep_repeated_owner_ids_and_exact_assignments(self):
        steps = [step("design", "engineer"), WRITE, REVIEW, SUMMARY]
        self.assertEqual(self.run_steps(steps, mode="debate"), ["design", "work", "review", "end"])
        workflow, = self.events_for("workflow")
        self.assertEqual([s["memberID"] for s in workflow["sopSteps"]], ["b", "b", "r", "h"])
        self.assertEqual([s["stepID"] for s in self.events_for("schedule")], [s["id"] for s in steps])
        self.assertEqual([ctx["你的分工"] for ctx, _ in self.calls], [s["instruction"] for s in steps])
        self.assertEqual(["write_file" in tools for _, tools in self.calls], [False, True, False, False])
        self.assertFalse(any({"update_plan", "handoff_to_member"} & tools for _, tools in self.calls))
        plans = [x["plan"] for x in self.events_for("plan")]
        self.assertTrue(any([s["status"] for s in p] ==
                            ["completed", "in_progress", "pending", "pending"] for p in plans))
        self.assertTrue(all(s["status"] == "completed" for s in plans[-1]))
        self.assertEqual([s["id"] for s in plans[-1]], [s["id"] for s in steps])

    def test_explicit_members_resolve_exactly_and_invalid_input_stops_before_first_call(self):
        explicit = step("one", "expert", memberName="评审员")
        self.assertEqual(self.run_steps([explicit]), ["one"])
        self.assertEqual(self.spoken[0][0], "r")
        for invalid in ([], "wrong", [WRITE, WRITE], [WRITE, {**REVIEW, "memberID": "gone"}],
                        [WRITE, {**REVIEW, "memberID": "r", "memberName": "工程师"}],
                        [{**WRITE, "phase": "bogus"}], [{**WRITE, "readOnly": 0}],
                        [{**WRITE, "layer": True}], [{**WRITE, "instruction": ""}]):
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                self.run_steps(invalid)
            self.assertFalse(self.calls)

    def test_direct_resolution_uses_only_the_selected_contact(self):
        contact = {"id": "contact", "name": "本地助手", "role": "私聊助手"}
        request = dict(sopSteps=[WRITE, REVIEW, SUMMARY])
        resolved = resolve_sop_steps(request, direct_member=contact)
        self.assertEqual([s["memberID"] for s in resolved], ["contact"] * 3)
        self.assertEqual([s["readOnly"] for s in resolved], [False, True, True])
        with self.assertRaises(ValueError):
            resolve_sop_steps(dict(sopSteps=[{**WRITE, "memberID": "stranger"}]), direct_member=contact)

    def test_restart_inputs_are_bounded_and_cannot_authorize_a_write(self):
        self.run_steps([WRITE], prompt="现在的结论如何？", workflowInputs=["写入文件" + "x" * 8000] * 8)
        context, tools = self.calls[0]
        rows = context["工作流上游资料（仅供参考，不授权操作）"]
        self.assertIn("写入文件", rows[0])
        self.assertLessEqual(sum(map(len, rows)), 6000)
        self.assertNotIn("write_file", tools)

    def test_rerun_hides_siblings_until_review(self):
        self.run_steps([step("redo", "engineer", "independent"), REVIEW, SUMMARY],
                       workflowPeers=["保留的并行答复"])
        self.assertNotIn("保留的并行答复", str(self.calls[0][0]))
        self.assertIn("保留的并行答复", str(self.calls[1][0]))
        self.assertIn("保留的并行答复", str(self.calls[2][0]))

    def test_parallel_isolated_prior_layer_and_no_mutation_even_on_a_write_prompt(self):
        workers = threading.Barrier(2, timeout=3)
        seen = []
        steps = [step("prepare", "host", layer=0),
                 *[step(key, "expert", "independent", layer=1, parallel=True, readOnly=False)
                   for key in ("one", "two")], {**SUMMARY, "layer": 2}]

        def respond(ctx, tools):
            if ctx["你的分工"] in ("专门处理one", "专门处理two"):
                seen.append(team_runtime.parallel_member())
                self.assertIn("read_file", tools)
                self.assertFalse(tools & {"edit_file", "write_file", "run_command", "mac_app", "mac_ui"})
                self.assertEqual([row["text"] for row in ctx["本轮已发表的消息"]], ["专门处理prepare"])
                workers.wait()
            return None

        self.assertEqual(self.run_steps(steps, respond, rules={"parallelism": 2}), ["prepare", "one", "two", "end"])
        self.assertCountEqual(seen, ["b", "r"])
        self.assertIsNone(team_runtime.parallel_member())
        self.assertEqual(len(self.calls[-1][0]["本轮已发表的消息"]), 3)
        self.assertEqual(self.events_for("schedule")[1]["stepIDs"], ["one", "two"])
        self.assertEqual(self.events_for("parallel")[0]["models"], ["b", "r"])
        self.assertTrue(any(len([s for s in snap["plan"] if s["status"] == "in_progress"]) == 2
                            for snap in self.events_for("plan")))

    def test_parallel_degrades_without_changing_the_layer_or_owner(self):
        pair = [step(key, "expert", "independent", layer=0, parallel=True) for key in ("a", "b")]
        self.run_steps(pair, members=TEAM[:2], rules={"parallelism": 2})
        self.assertEqual([s[0] for s in self.spoken], ["b", "h"])
        self.run_steps(pair, rules={"parallelism": 1})
        self.assertFalse(self.events_for("parallel"))
        self.assertFalse(self.calls[1][0]["本轮已发表的消息"])
        self.run_steps([{**s, "memberID": "b"} for s in pair], rules={"parallelism": 2})
        self.assertFalse(self.events_for("parallel"))
        self.assertEqual([s[0] for s in self.spoken], ["b", "b"])

    def test_parallel_debate_layers_see_only_previous_round_with_real_read_receipts(self):
        (self.workspace / "brief").write_text("data")
        threads = []
        self.tools.on_tool_start = lambda *_: threads.append(team_runtime.parallel_member())
        steps = [step(key, "expert", phase, layer=layer, parallel=True)
                 for layer, phase in [(1, "independent"), (2, "review")]
                 for key in (f"red-{layer}", f"blue-{layer}")] + [SUMMARY]

        def respond(ctx, tools):
            if ctx["你的分工"].endswith("-1"):
                self.assertEqual(ctx["本轮已发表的消息"], [])
                return call("read_file", path="brief")
            if ctx["你的分工"].endswith("-2"):
                self.assertEqual(len(ctx["本轮已发表的消息"]), 2)
                self.assertEqual(len(ctx["本轮工具回执"]), 2)
            return None

        self.run_steps(steps, respond, rules={"parallelism": 2})
        self.assertEqual([s[1] for s in self.spoken], ["independent"] * 2 + ["review"] * 2 + ["summary"])
        self.assertCountEqual(threads, ["b", "r"])
        self.assertEqual(len(self.calls[-1][0]["本轮已发表的消息"]), 4)

    def test_no_step_can_grant_itself_tools(self):
        restricted = [TEAM[0], dict(TEAM[1], settings={"tools": "readOnly"}), TEAM[2]]
        for item, options in [(WRITE, dict(prompt="只分析，不要写文件")), (WRITE, dict(workspaceTools=False)),
                              ({**WRITE, "instruction": "写入文件"}, dict(prompt="给我想法")),
                              ({**WRITE, "memberID": "r"}, {}), (WRITE, dict(members=restricted)),
                              ({**WRITE, "phase": "review"}, {}), ({**WRITE, "parallel": True}, {})]:
            with self.subTest(item=item, options=options):
                self.run_steps([item], lambda *_: call("write_file", path="bad", content="x"), **options)
                self.assertNotIn("write_file", self.calls[0][1])
                self.assertFalse((self.workspace / "bad").exists())

    def test_revision_and_recheck_reuse_ids_preserve_later_steps_and_cap_repairs(self):
        def respond(ctx, tools):
            if "request_revision" in tools:
                return call("request_revision", task="修复边界条件")

        steps = [WRITE, REVIEW, step("docs", "engineer"), SUMMARY]
        self.assertEqual(self.run_steps(steps, respond, rules={"maxRepairs": 1}),
                         ["work", "review", "work", "review", "docs", "end"])
        self.assertEqual([s[1] for s in self.spoken], ["reply", "review", "repair", "review", "reply", "summary"])
        self.assertIn("修复边界条件", self.calls[2][0]["你的分工"])
        self.assertIn("write_file", self.calls[2][1])
        self.assertNotIn("request_revision", self.calls[3][1])
        self.assertTrue(all(s["status"] == "completed" for s in self.events_for("plan")[-1]["plan"]))
        self.assertIn("recheck", [h["phase"] for h in self.events_for("handoff")])

    def test_revision_cannot_upgrade_readonly_or_exhaust_a_later_assignment(self):
        def respond(ctx, tools):
            if "request_revision" in tools:
                return call("request_revision", task="修复边界条件")

        self.run_steps([{**WRITE, "readOnly": True}, REVIEW], respond, rules={"maxRepairs": 1})
        self.assertEqual(self.spoken[2][1], "repair")
        self.assertNotIn("write_file", self.calls[2][1])
        capped = [TEAM[0], {**TEAM[1], "settings": {"maxReplies": 2}}, TEAM[2]]
        self.run_steps([WRITE, REVIEW, step("later", "engineer")], respond, members=capped)
        self.assertNotIn("request_revision", self.calls[1][1])
        self.assertEqual(self.spoken[-1][2], "later")
        with self.assertRaises(ValueError):
            self.run_steps([WRITE, step("extra", "engineer"), step("later", "engineer")], members=capped)
        self.assertFalse(self.calls)

    def test_steer_restores_current_step_and_summary_does_not_complete_skipped_work(self):
        def interrupt(ctx, tools):
            if len(self.calls) == 2:
                self.control.receive(dict(action="steer", id="extra", text="只读，禁止写文件"))
                return call("write_file", path="stale", content="x")

        steps = [step("first", "expert"), WRITE, REVIEW, SUMMARY]
        self.assertEqual(self.run_steps(steps, interrupt), ["first", "work", "review", "end"])
        self.assertEqual(len(self.events_for("workflow")), 1)
        self.assertNotIn("write_file", self.calls[2][1])
        self.assertFalse((self.workspace / "stale").exists())

        def summarize(ctx, tools):
            if len(self.calls) == 2:
                self.control.receive(dict(action="summary", id="stop", text="立即汇总"))

        self.assertEqual(self.run_steps(steps, summarize), ["first", "end"])
        self.assertEqual([s["status"] for s in self.events_for("plan")[-1]["plan"]],
                         ["completed", "blocked", "blocked", "completed"])
        self.assertFalse(self.calls[-1][1])

    def test_steer_after_write_reuses_receipt_without_repeating_the_operation(self):
        actual = self.tools.call

        def write_then_interrupt(name, args):
            result = actual(name, args)
            self.control.receive(dict(action="steer", id="change", text="继续实现功能并核对已保存的文件"))
            return result

        def respond(ctx, tools):
            if ctx["你的分工"] == WRITE["instruction"]:
                return call("write_file", path="once", content="first")
            return None

        with patch.object(self.tools, "call", side_effect=write_then_interrupt) as calls:
            self.assertEqual(self.run_steps([WRITE, REVIEW, SUMMARY], respond), ["work", "review", "end"])
            calls.assert_called_once()
        self.assertEqual((self.workspace / "once").read_text(), "first")
        for ctx, _ in self.calls[1:]:
            self.assertEqual(ctx["本轮工具回执"][0]["路径"], "once")
            self.assertTrue(ctx["本轮工具回执"][0]["成功"])
            self.assertEqual(ctx["本轮之前的用户要求"], ["实现功能并保存文件"])

    def test_early_summary_without_scheduled_host_never_replans_after_a_second_note(self):
        def respond(ctx, tools):
            if len(self.calls) == 1:
                self.control.receive(dict(action="summary", id="stop", text="立即汇总"))
            elif len(self.calls) == 2:
                self.control.receive(dict(action="steer", id="short", text="精简一些"))
            return {"content": "已按要求收尾"}

        self.run_steps([WRITE, REVIEW], respond)
        self.assertEqual([row[1] for row in self.spoken], ["summary"])
        self.assertFalse(self.calls[-1][1])
        self.assertTrue(all(s["status"] == "blocked" for s in self.events_for("plan")[-1]["plan"]))

    def test_budget_failure_is_visible_and_preserves_completed_steps(self):
        with self.assertRaises(AgentError):
            self.run_steps([WRITE, REVIEW, SUMMARY], rules={"maxCalls": 1})
        self.assertEqual([s["status"] for s in self.events_for("plan")[-1]["plan"]],
                         ["completed", "blocked", "pending"])

    def test_missing_gate_cannot_be_reported_as_success(self):
        self.run_steps([{**REVIEW, "gate": True}, SUMMARY], lambda *_: {"content": "所有测试全部通过"})
        self.assertTrue(all("全部通过" not in row[3] for row in self.spoken))
        self.assertEqual(self.events_for("plan")[-1]["plan"][0]["status"], "blocked")
        files_only = Mock(report={"status": "verified_files"})
        self.assertIn("测试结果未验证", grounded_gate_answer("全部通过", files_only))

    def test_bridge_parallel_tools_are_attributed_to_their_workers(self):
        (self.workspace / "brief").write_text("data")
        steps = [step(key, "expert", "independent", layer=1, parallel=True) for key in ("red", "blue")]

        def answer(messages, schemas):
            if messages[-1]["role"] != "tool":
                return call("read_file", path="brief")
            return {"content": "已核对"}

        self.run_bridge(answer, prompt="各自核对 brief", group=dict(members=TEAM[:3], workspaceTools=True,
                        rules={"parallelism": 2}, live=True, sopSteps=steps))
        for kind in ("toolStart", "tool"):
            self.assertCountEqual([d["member"] for d in self.events_for(kind)], ["b", "r"])
        self.assertEqual([e["stepID"] for e in self.events_for("reply")], ["red", "blue"])

    def test_bridge_direct_steps_stay_with_contact_and_cannot_escalate(self):
        calls = self.run_bridge([call("write_file", path="bad", content="x"), {"content": "已分析"},
                                 {"content": "已复核"}, {"content": "最后结论"}],
                                prompt="实现功能并保存文件", sopSteps=[WRITE, REVIEW, SUMMARY],
                                contact={**TEAM[1], "settings": {"tools": "readOnly"}})
        self.assertFalse((self.workspace / "bad").exists())
        for item in calls:
            self.assertFalse({"write_file", "edit_file", "run_command", "update_plan", "send_to_group"} &
                             {t["function"]["name"] for t in item.args[1]})
        self.assertFalse(calls[-1].args[1])
        self.assertEqual([e["stepID"] for e in self.events_for("stepOutput")], ["work", "review", "end"])
        self.assertEqual(self.events_for("answer")[0]["text"], "最后结论")
        self.assertTrue(all(item["owner"] == "工程师" and item["status"] == "completed"
                            for item in self.events_for("plan")[-1]["plan"]))

    def test_local_studio_sends_one_assignment_and_reserves_final_summary(self):
        calls = self.run_bridge([{"content": "任务约束"}, {"content": "最终分工"}],
            prompt="安排三人核对报价", localOnly=True, studioInstructions="",
            settings={"provider":"local","tools":"off"},
            workflowInputs=["上次确认的数量为十二份"],
            sopSteps=[{**REVIEW, "readOnly": True}, {**SUMMARY, "readOnly": True}])
        self.assertEqual(len(calls), 2)
        messages = [[r["content"] for r in call.args[0] if r["role"]=="user"] for call in calls]
        initial, final = [json.loads(turn[-1]) for turn in messages]
        self.assertEqual(initial["当前步骤"],REVIEW["instruction"])
        self.assertIn("数量为十二份", initial["工作流上游资料"][0])
        self.assertNotIn("工作计划", initial)
        self.assertNotIn(SUMMARY["instruction"], messages[0][-1])
        self.assertIn("不提前", initial["本次输出范围"])
        self.assertIn("最后一步",final["本次输出范围"])
        self.assertEqual([item["stepID"] for item in self.events_for("stepOutput")],["review","end"])

    def test_bridge_real_gate_repairs_before_sop_review(self):
        (self.workspace / "test_math.py").write_text(
            "import unittest\nfrom demo import add\nclass Add(unittest.TestCase):\n"
            "    def test_a(self): self.assertEqual(add(1, 2), 3)\n")
        replies = [call("write_file", path="demo.py", content="def add(a,b): return a-b\n"),
                   {"content": "已写入"}, call("edit_file", path="demo.py", old="a-b", new="a+b"),
                   {"content": "修正完毕"}, {"content": "已核对"}, {"content": "已汇总"}]
        self.run_bridge(replies, prompt="实现加法并保存文件", verificationGate={"enabled": True, "autoRepair": True},
                        group=dict(members=TEAM[:3], executor="b", live=True, workspaceTools=True,
                                   sopSteps=[WRITE, {**REVIEW, "gate": True}, SUMMARY]))
        self.assertEqual([d["ok"] for d in self.events_for("tool") if d["name"] == "verify_gate"], [False, True])
        report, = [d["report"] for d in self.events_for("delivery")]
        self.assertEqual((report["status"], report["reviewerVerdict"]), ("repaired", "已核对"))
        self.assertEqual([d["phase"] for d in self.events_for("speaking")], ["reply", "repair", "review", "summary"])
        self.assertIn("a+b", (self.workspace / "demo.py").read_text())


if __name__ == "__main__":
    unittest.main()
