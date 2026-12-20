"""Single user requests, real team scheduler, synthetic inference."""
import json
import unittest
from unittest.mock import Mock
from pathlib import Path

from group_chat import discuss
from live_group import GroupControl
from test_team_mode import group
from test_team_loop import FakeTools, MEMBERS, ScriptModel, call
from team_loop import run_team


def row(title, owner, deps=(), write=False):
    return dict(title=title,detail=title,assignee=owner,depends_on=list(deps),needs_write=write)


class GoalTests(unittest.TestCase):
    def verify_notice(self, read, denied=False, edit=False, review=None):
        names, traces = [], []
        text = "42人，7桌。\n"
        def execute(name, args):
            names.append(name)
            if name == "read_file":
                return read(args.get("offset", 0))
            return {"ok":True, "path":args["path"], "bytes_written":len(text.encode())}
        tools = FakeTools()
        tools.definitions = {}
        tools.call = execute
        members = [dict(m) for m in MEMBERS]
        if denied:
            members[1]["settings"] = {"capabilities":{"denied":["read_file"]}}
        work = [call("write_file",path="notice.txt",content=text)]
        if edit:
            work.append(call("edit_file",path="notice.txt",old="7桌",new="七桌"))
        checks = review or ["已复核。"]
        model = ScriptModel([*work, {"content":"已写入文件 notice.txt。"},
                            *({"content":t} for t in checks), {"content":"已写入文件 notice.txt。"}])
        model.model = "test"
        group = {"members": members, "workspaceTools": True, "rules":{"maxTeamRounds":2}}
        plan = dict(tasks=[row("写入文件 notice.txt","工程师",write=True),
                           row("复核","评审员",["T1"])],summary="交付通知")
        result = run_team(model, tools, group, "写入文件 notice.txt 并检查内容", [], lambda *_:None,
                          lambda m,n,a,r: traces.append((n,r)), None, None, actor="a", members=members,
                          earlier=[], can_write=True, initial_plan=plan)
        summary = json.loads(model.calls[-1][0][-1]["content"])["总结上下文"]
        return [x["status"] for x in result["tasks"]], names, traces, summary

    def test_written_notice_is_actually_read_before_releasing_review(self):
        def read(offset):
            return ({"ok":True,"text":"42人，","next_offset":4} if offset == 0 else
                    {"ok":True,"text":"七桌。\n","next_offset":None})
        states, names, traces, summary = self.verify_notice(read,edit=True)
        self.assertEqual(states, ["done","done"])
        self.assertEqual(names, ["write_file","edit_file","read_file","read_file"])
        self.assertNotIn("text", next(r for n,r in traces if n=="read_file"))
        self.assertEqual(summary["写后读回全文一致"], ["notice.txt"])

    def test_short_mismatched_failed_or_stalled_read_holds_back_reviewer(self):
        for response in ({"ok":True,"text":"42人，7桌。"}, {"ok":True,"text":"40人，7桌。\n"},
                         {"ok":False}, {"ok":True,"text":"","next_offset":0}):
            with self.subTest(response=response):
                states, names, _, summary = self.verify_notice(lambda _:response)
                self.assertEqual(names, ["write_file","read_file"])
                self.assertEqual(states[0], "blocked")
                self.assertNotEqual(states[1], "done")
                self.assertNotIn("写后读回全文一致", summary)

    def test_readback_cannot_bypass_member_permission(self):
        states, names, _, summary = self.verify_notice(lambda _: self.fail("unexpected read"),denied=True)
        self.assertEqual(names, ["write_file"])
        self.assertEqual(states[0], "blocked")
        self.assertNotIn("写后读回全文一致", summary)

    def test_review_corrects_own_false_write_claim_without_repeating_writer(self):
        for reply, expected in [("复核结论为42人7桌，计算正确。","done"),
                                ("我已写入文件 notice.txt。","blocked")]:
            states, names, _, summary = self.verify_notice(
                lambda _:{"ok":True,"text":"42人，7桌。\n"},
                review=["我已写入文件 notice.txt。",reply])
            self.assertEqual(states, ["done",expected])
            self.assertEqual(names, ["write_file","read_file"])
            if expected == "done":
                self.assertEqual(summary["已完成结果列表"][-1]["result"],reply)

    def run_goal(self, rows, prompt="把报名人数算清楚，给我一段能直接发的通知。", mode="smart", **options):
        self.events,self.calls,self.answers,self.tools = [],[],[],[]
        scripted = rows if isinstance(rows,tuple) else (rows,)
        plans = iter(scripted)
        mock=Mock(workspace=Path("/tmp"))
        def respond(messages,schemas=None):
            sys=messages[0]["content"]
            last=messages[-1]["content"]
            if "本轮交付目标" in sys:
                self.calls.append("plan")
                return {"content":json.dumps(dict(route="execute",tasks=next(plans),summary="直接给通知"))}
            if "请如实总结任务板" in sys:
                self.calls.append("summary")
                self.summary=json.loads(last)["总结上下文"]
                return {"content":"最后交付稿"}
            if "你是团队成员" in sys:
                data=json.loads(last)
                self.calls.append(data)
                self.tools.append({s["function"]["name"] for s in schemas or []})
                return {"content":"成果"+data["你的任务"]["id"]}
            self.calls.append("other")
            return {"content":"普通回复"}
        mock.chat.side_effect=respond
        def speak(kind,m,phase,body):
            if kind=="reply":self.answers.append((m["id"],phase,body,m.get("stepID")))
        room=group(mode,goalDispatch=True,**options)
        control=GroupControl(lambda k,**kw:self.events.append((k,kw)))
        discuss(mock,FakeTools(),room,prompt,[],speak,lambda *a:None,control=control)
        self.boards=[d["tasks"] for k,d in self.events if k=="team_board"]

    def test_goal_runs_in_the_current_group_without_selection_or_another_turn(self):
        for mode in ("smart","roundtable","discussion"):
            with self.subTest(mode=mode):
                self.run_goal([row("核对人数","工程师"),row("编写通知","评审员",["T1"])],mode=mode)
                self.assertEqual([a[0] for a in self.answers],["writer","reviewer","host"])
                self.assertEqual([a[3] for a in self.answers],["team-T1-1","team-T2-1",None])
                self.assertEqual(self.calls.count("plan"),1)
                self.assertEqual(self.calls[2]["依赖任务结果"][0]["result"],"成果T1")
                self.assertEqual(self.calls[-1],"summary")
                self.assertEqual([t["status"] for t in self.boards[-1]],["done","done"])
                self.assertEqual([x["result"] for x in self.summary["已完成结果列表"]],["成果T1","成果T2"])

    def test_named_question_or_discussion_only_preserves_original_contract(self):
        for prompt in ("@评审员 核算完给我结果","你好","只讨论，不要实际执行","请工程师分析输入范围，讨论上限和边界。"):
            self.run_goal([],prompt)
            self.assertNotIn("plan",self.calls)
            self.assertFalse(self.boards)

    def test_one_specialist_receives_a_real_independent_check(self):
        self.run_goal([row("起草","工程师")],workspaceTools=True)
        self.assertEqual(len(self.boards[-1]),2)
        self.assertEqual(self.boards[-1][1]["assignee"],"reviewer")
        self.assertEqual(self.boards[-1][1]["depends_on"],["T1"])
        self.assertNotIn("write_file",self.tools[-1])

    def test_invalid_plan_repaired_once_before_dispatch(self):
        self.run_goal(([row("无效","工程师",["T2"])],[row("核算","工程师"),row("核验","评审员",["T1"])]))
        self.assertEqual(self.calls.count("plan"),2)
        self.assertFalse(any(t["title"]=="无效" for b in self.boards for t in b))
        self.assertEqual(len(self.answers),3)

    def test_unauthorized_write_or_unknown_member_cannot_be_planned(self):
        from agent import AgentError
        with self.assertRaises(AgentError):
            self.run_goal(([row("写入","工程师",write=True)],[row("伪造","陌生人")]),workspaceTools=True)
        self.assertFalse(self.answers)
        self.assertFalse(self.tools)
        self.assertFalse(any(k=="team_board" for k,_ in self.events))
