"""Grok-style routing, single-owner asynchronous requests and quiet observers."""
import json
from pathlib import Path
import threading
import unittest
from unittest.mock import Mock

from execution_evidence import checked_equations
from group_chat import discuss, roster_from, participants
from live_group import GroupControl
from team_board import Mailbox, TaskBoard
from team_loop import run_team
from test_team_loop import MEMBERS, FakeTools, call
from test_team_mode import group


class TeamThreads(unittest.TestCase):
    def test_only_unambiguous_arithmetic_is_checked(self):
        self.assertEqual(checked_equations(["18+23=45人","18 + 23 = 41","**7×8=56**","7−9＝−2","8÷4=2"]),
                         [{"算式":"18 + 23 = 41","存在误算":True},{"算式":"7 × 8 = 56","存在误算":False},
                          {"算式":"7 - 9 = -2","存在误算":False},{"算式":"8 ÷ 4 = 2","存在误算":False}])
        self.assertFalse(checked_equations(["3*2+1=7","4.1+3=7","7+2=8.5","1/3=0","1/0=3","5+5=10%",
                                            "2026-01-02=42","2**3+1=9","5^2+2=27","\x601+2=9\x60","6+8=14-1"]))

    def test_disagreement_has_local_calculation_without_altering_either_speaker(self):
        def respond(messages,schemas):
            if "如实总结任务板" in messages[0]["content"]:
                ctx=json.loads(messages[-1]["content"])["总结上下文"]
                self.assertEqual(ctx["本机算式核对"],[{"算式":"18 + 23 = 41","存在误算":True}])
                return dict(content="意见不一致。")
            if messages[-1]["role"]=="tool":
                return dict(content="我的结果是18+23=45。")
            if "需要回信" in json.loads(messages[-1]["content"]):
                return dict(content="18+23=41")
            return call("send_message",to="评审员",text="计算18加23",request_reply=True)
        result=self.loop(respond,live=True)
        self.assertEqual([t["result"] for t in result["tasks"]],["我的结果是18+23=45。","18+23=41"])
        self.assertIn("本机核算",result["summary"])
        self.assertIn("18 + 23 = 41",result["summary"])

    def test_quoted_equation_uses_local_evidence_and_no_extra_speakers(self):
        model=Mock(model="local")
        def respond(messages,schemas):
            ctx=json.loads(messages[-1]["content"])["参考记录"]
            self.assertEqual(ctx["本机算式核对"],[{"算式":"18 + 23 = 41","存在误算":False}])
            return dict(content="我改成了45。")
        model.chat.side_effect=respond
        replies=[]
        g=group("smart",peerInitiative=True,goalDispatch=True,
                replyTo={"member":"writer","text":"18+23=41"})
        def speak(kind,member,phase,text):
            if kind=="reply":
                replies.append((member["id"],text))
        discuss(model,FakeTools(),g,"解释这个人数怎么算的。",[],speak,lambda *a:None,
                control=GroupControl(lambda *a,**k:None))
        self.assertEqual([m for m,_ in replies],["writer"])
        self.assertIn("本机核算",replies[0][1])
        self.assertIn("18 + 23 = 41",replies[0][1])
        self.assertEqual(model.chat.call_count,1)

    def test_seen_is_not_an_answer_and_a_response_is_not_a_new_request(self):
        box = Mailbox(["a", "b", "c"])
        request = box.send("a","b","核对总人数",kind="request")
        self.assertTrue(box.unread("b"))
        self.assertFalse(box.unread("b"))
        self.assertEqual(box.pending_requests("b"), [request])
        self.assertFalse(box.pending_questions("b"))
        for who in ("a","c"):
            with self.assertRaises(ValueError):
                box.reply(who,request["id"],"猜测")
        answer=box.reply("b",request["id"],"42")
        self.assertFalse(box.pending_requests("b"))
        self.assertEqual(answer["reply_to"],request["id"])
        self.assertEqual(answer["to"],"a")
        self.assertFalse(box.pending_requests("a"))
        with self.assertRaises(ValueError):
            box.reply("b",request["id"],"重复")
        with self.assertRaises(ValueError):
            box.send("a","全体","谁都可以?",kind="request")

    def loop(self, respond, *, live=False, **rules):
        model=Mock(model="local",workspace=Path("/tmp"))
        model.chat.side_effect=respond
        self.events=[]
        control=GroupControl(lambda kind,**data:self.events.append((kind,data)))
        return run_team(model,FakeTools(),dict(members=MEMBERS,workspaceTools=True,live=live,
                        rules={"parallelism":2,"kickoff":False,"peerReview":False,**rules}),
                        "统计并核对",[],lambda *a:None,lambda *a:None,control,None,actor="a",members=MEMBERS,
                        earlier=[],can_write=True,initial_plan=dict(tasks=[dict(title="统计",assignee="工程师")],summary="报告结果"))

    def responder(self, check=None, failure=False):
        def answer(messages,schemas):
            system=messages[0]["content"]
            if "如实总结任务板" in system:
                self.summary=json.loads(messages[-1]["content"])["总结上下文"]
                return dict(content="汇总")
            if messages[-1]["role"]=="tool":
                self.assertTrue(json.loads(messages[-1]["content"])["ok"])
                if check: check()
                return dict(content="甲班17人和乙班25人共42人")
            context=json.loads(messages[-1]["content"])
            if context["你的任务"]["assignee"]=="a":
                return call("send_message",to="评审员",text="独立核算 17 加 25",request_reply=True)
            self.assertEqual(context["需要回信"]["id"],"M1")
            self.assertFalse({"send_message","create_task","ask_member","write_file","run_command"} &
                             {s["function"]["name"] for s in schemas})
            if failure:
                return dict(content="我已写入文件 example.txt。")
            return dict(content="独立核算为42人")
        return answer

    def test_idle_recipient_wakes_before_sender_finishes_and_returns_real_thread(self):
        replied = threading.Event()
        ordinary = self.responder(lambda:self.assertTrue(replied.wait(3),"发信人仍在工作时收件人应已被唤醒"))
        def respond(messages,schemas):
            value=ordinary(messages,schemas)
            if value.get("content")=="独立核算为42人":
                replied.set()
            return value
        result=self.loop(respond)
        events=[d for k,d in self.events if k=="team_message"]
        self.assertEqual([d["message_kind"] for d in events],["request","answer"])
        self.assertEqual((events[1]["from"],events[1]["to"],events[1]["reply_to"]),("b","a","M1"))
        self.assertEqual([t["status"] for t in result["tasks"]],["done","done"])
        self.assertEqual(self.summary["异步交接"][0]["answer"],"独立核算为42人")
        self.assertTrue(self.summary["异步交接"][0]["answered"])
        self.assertEqual([d["member"] for k,d in self.events if k=="schedule" and "member" in d],[])

    def test_no_task_slot_or_unverified_completion_never_fakes_a_reply(self):
        for options in [dict(maxTasks=1),dict(maxTeamRounds=1),dict(parallelism=1,maxTeamRounds=2)]:
            with self.subTest(options=options):
                self.loop(self.responder(failure=True),**options)
                self.assertFalse(self.summary["异步交接"][0]["answered"])
                self.assertFalse(self.summary["异步交接"][0]["answer"])
                self.assertEqual(len([k for k,d in self.events if k=="team_message"]),1)

    def test_notice_is_not_a_question_and_does_not_create_work(self):
        for to,text,options in [("评审员","数据稍后更新，无需回复。",{}),
                                ("评审员","请复算并回复",{"request_reply":False}),
                                ("全体","仅供参考",{})]:
            def respond(messages,schemas):
                if "如实总结任务板" in messages[0]["content"]:
                    self.assertEqual(json.loads(messages[-1]["content"])["总结上下文"]["异步交接"],[])
                    return dict(content="总结")
                if messages[-1]["role"]=="tool":
                    return dict(content="通知完毕")
                self.assertEqual(json.loads(messages[-1]["content"])["你的任务"]["assignee"],"a")
                return call("send_message",to=to,text=text,**options)
            result=self.loop(respond,live=True)
            self.assertEqual(len(result["tasks"]),1)
            self.assertEqual([d["message_kind"] for k,d in self.events if k=="team_message"],["message"])

    def test_live_worker_can_complete_once_after_sending_without_polling(self):
        def respond(messages,schemas):
            names={s["function"]["name"] for s in schemas}
            self.assertNotIn("claim_task",names)
            if "如实总结任务板" in messages[0]["content"]:
                return dict(content="汇总")
            if messages[-1]["role"]=="tool":
                receipt=json.loads(messages[-1]["content"])
                self.assertTrue(receipt["ok"], receipt)
                self.assertFalse({"check_messages","ask_member","send_message","list_tasks"} & names)
                if receipt.get("sent"):
                    self.assertIn("complete_task",names)
                    return call("complete_task",task_id="T1",result="核算42人")
                self.assertNotIn("complete_task",names)
                return dict(content="核算42人")
            if "需要回信" in json.loads(messages[-1]["content"]):
                self.assertFalse(names)
                return dict(content="复算42人")
            return call("send_message",to="评审员",text="请独立核对后回信。")
        result=self.loop(respond,live=True)
        self.assertEqual([t["result"] for t in result["tasks"]],["核算42人","复算42人"])

    def test_optional_inbox_cannot_spend_the_last_summary_call(self):
        result=self.loop(self.responder(),maxCalls=3,live=True)
        self.assertEqual(len(result["tasks"]),1)
        self.assertFalse(self.summary["异步交接"][0]["answered"])
        self.assertIn("未收到",result["summary"])

    def test_busy_recipient_opens_mail_then_answers_once_without_duplicate_wake(self):
        arrived = threading.Event()
        def respond(messages, schemas):
            if "如实总结任务板" in messages[0]["content"]:
                self.summary=json.loads(messages[-1]["content"])["总结上下文"]
                return dict(content="结果")
            if messages[-1]["role"]=="tool":
                receipt=json.loads(messages[-1]["content"])
                self.assertTrue(receipt["ok"],receipt)
                if receipt.get("sent"):
                    arrived.set()
                return dict(content="本人的工作已结束")
            ctx=json.loads(messages[-1]["content"])
            if ctx["你的任务"]["assignee"]=="a":
                return call("send_message",to="评审员",text="复算 17 加 25？")
            self.assertTrue(arrived.wait(2))
            return call("reply_message",message_id="M1",text="核对结果42")
        model=Mock(model="local")
        model.chat.side_effect=respond
        run=run_team(model,FakeTools(),dict(members=MEMBERS,rules=dict(parallelism=2,kickoff=False,peerReview=False)),
                     "核算",[],lambda *a:None,lambda *a:None,GroupControl(lambda *a,**k:None),None,
                     actor="a",members=MEMBERS,earlier=[],can_write=False,initial_plan=dict(
                         tasks=[dict(title="算人数",assignee="工程师"),dict(title="复核",assignee="评审员")]))
        self.assertEqual(len(run["tasks"]),2)
        self.assertEqual(self.summary["异步交接"][0]["answer"],"核对结果42")

    def test_preplanned_review_receives_one_real_question_before_responding(self):
        for explicit, workspace in ((True,False),(False,False),(True,True)):
            with self.subTest(explicit=explicit,workspace=workspace):
                started, answered = threading.Event(),threading.Event()
                def respond(messages,schemas):
                    if "如实总结任务板" in messages[0]["content"]:
                        self.summary=json.loads(messages[-1]["content"])["总结上下文"]
                        return dict(content="汇总42人")
                    if messages[-1]["role"]=="tool":
                        self.assertTrue(json.loads(messages[-1]["content"])["ok"])
                        self.assertTrue(answered.wait(2),"回信不应等发件人结束")
                        return dict(content="工程师核算42")
                    ctx=json.loads(messages[-1]["content"])
                    if ctx["你的任务"]["assignee"]=="a":
                        self.assertFalse(started.wait(.10),"还未发出问题就启动了回信分工")
                        self.assertEqual(ctx["需要发起的异步请求"][0]["收件人"],"评审员")
                        return call("send_message",to="评审员",text="独立计算 17+25",request_reply=True)
                    started.set()
                    self.assertEqual(ctx["需要回信"]["id"],"M1")
                    names={s["function"]["name"] for s in schemas}
                    self.assertFalse(names & {"send_message","create_task","reply_message","ask_member","write_file"})
                    self.assertEqual("read_file" in names,workspace)
                    answered.set()
                    return dict(content="17加25是42")
                worker=dict(title="核算人数",assignee="工程师",detail="用异步留言请评审员独立核对后回信，自己不等回信继续算。")
                review=dict(title="复核",assignee="评审员")
                if explicit:
                    review["reply_to_task"]="T1"
                else:
                    review["detail"]="收到工程师留言后，独立核算并回信给工程师。"
                model=Mock(model="local",workspace=Path("/tmp"))
                model.chat.side_effect=respond
                events=[]
                run=run_team(model,FakeTools(),dict(members=MEMBERS,live=True,workspaceTools=workspace,
                             rules=dict(parallelism=2,kickoff=False,peerReview=False,maxTasks=2,maxTeamRounds=1)),
                             "核算人数",[],lambda *a:None,lambda *a:None,GroupControl(lambda k,**d:events.append((k,d))),None,
                             actor="a",members=MEMBERS,earlier=[],can_write=False,initial_plan=dict(tasks=[worker,review]))
                self.assertEqual([t["status"] for t in run["tasks"]],["done","done"])
                self.assertEqual(self.summary["异步交接"][0]["answer"],"17加25是42")
                self.assertEqual([(d["message_kind"],d["reply_to"]) for k,d in events if k=="team_message"],
                                 [("request",None),("answer","M1")])

    def test_planned_mail_does_not_accept_self_future_or_writable_reply_tasks(self):
        ordinary=TaskBoard(actor="a",roster=MEMBERS).plan("host",[
            dict(title="统计",assignee="工程师",reply_to_task=""),
            dict(title="复核",assignee="评审员",reply_to_task="T1")])
        self.assertNotIn("reply_to_task",ordinary[0])
        self.assertEqual(ordinary[1]["reply_to_task"],"T1")
        for extra in (dict(reply_to_task="T2"),dict(reply_to_task="T3"),
                      dict(reply_to_task="T1",assignee="工程师"),dict(reply_to_task="T1",needs_write=True)):
            board=TaskBoard(actor="b",roster=MEMBERS)
            with self.assertRaises(ValueError):
                board.plan("host",[dict(title="统计",assignee="工程师"),{**dict(title="复核",assignee="评审员"),**extra}])
            self.assertEqual(board.snapshot(),[])

    def test_independent_recalculation_waits_for_question_only_but_real_source_material_waits(self):
        for needs_material in (False,True):
            with self.subTest(material=needs_material):
                reviewed = threading.Event()
                def respond(messages,schemas):
                    if "如实总结任务板" in messages[0]["content"]:
                        return dict(content="汇总")
                    if messages[-1]["role"]=="tool":
                        if needs_material:
                            self.assertFalse(reviewed.is_set())
                        else:
                            self.assertTrue(reviewed.wait(2),"只等问题，不等发件人交结果")
                        return dict(content="已核准的原始表格 SENDER_RESULT")
                    ctx=json.loads(messages[-1]["content"])
                    if ctx["你的任务"]["assignee"]=="a":
                        return call("send_message",to="评审员",text="核算18+23",request_reply=True)
                    self.assertEqual(ctx["需要回信"]["id"],"M1")
                    if needs_material:
                        self.assertIn("SENDER_RESULT",str(ctx["依赖任务结果"]))
                    else:
                        self.assertNotIn("任务板",ctx)
                        self.assertNotIn("本轮工具回执",ctx)
                        self.assertNotIn("SENDER_RESULT",str(ctx))
                    reviewed.set()
                    return dict(content="复算41人")
                model=Mock(model="local")
                model.chat.side_effect=respond
                rows=[dict(title="工程师核算并发信",assignee="工程师"),
                      dict(title="独立核算并回信",detail="根据上游原始表格独立复算" if needs_material else "接到问题就开始",
                           assignee="评审员",reply_to_task="T1",depends_on=["T1"])]
                run=run_team(model,FakeTools(),dict(members=MEMBERS,live=True,
                             rules=dict(parallelism=2,kickoff=False,peerReview=False)),
                             "请独立核算人数并回信",[],lambda *a:None,lambda *a:None,GroupControl(lambda *a,**k:None),
                             None,actor="a",members=MEMBERS,earlier=[],can_write=False,initial_plan=dict(tasks=rows))
                self.assertEqual(run["tasks"][1]["depends_on"],["T1"] if needs_material else [])
                self.assertEqual(run["tasks"][1]["status"],"done")

    def test_split_sender_starts_with_mail_then_computes_without_resending(self):
        seen=[]
        def respond(messages,schemas):
            if "如实总结任务板" in messages[0]["content"]:
                self.summary=json.loads(messages[-1]["content"])["总结上下文"]
                return dict(content="共41人")
            if messages[-1]["role"]=="tool":
                receipt=json.loads(messages[-1]["content"])
                self.assertTrue(receipt["ok"])
                # A valid completion may be followed by a blank model answer.
                return dict(content="已交给复核" if receipt.get("sent") else "")
            ctx=json.loads(messages[-1]["content"])
            tid=ctx["你的任务"]["id"]
            seen.append(tid)
            if tid=="T2":
                return call("send_message",to="评审员",text="复算18+23",request_reply=True)
            if tid=="T3":
                self.assertEqual(ctx["需要回信"]["source_task"],"T2")
                return dict(content="复算41")
            for schema in schemas:
                if schema["function"]["name"] in ("ask_member","send_message"):
                    self.assertNotIn("评审员",schema["function"]["parameters"]["properties"]["to"]["enum"])
            return call("complete_task",task_id="T1",result="我算出41")
        model=Mock(model="local",workspace=Path("/tmp"))
        model.chat.side_effect=respond
        run=run_team(model,FakeTools(),dict(members=MEMBERS,live=True,workspaceTools=False,
                     rules=dict(parallelism=2,kickoff=False,peerReview=False)),
                     "核算",[],lambda *a:None,lambda *a:None,GroupControl(lambda *a,**k:None),None,
                     actor="a",members=MEMBERS,earlier=[],can_write=False,initial_plan=dict(tasks=[
                         dict(title="算人数",assignee="工程师"),dict(title="异步发信",assignee="工程师"),
                         dict(title="复核",assignee="评审员",reply_to_task="T2")]))
        self.assertEqual(seen[0],"T2")
        self.assertEqual(len(seen),3)
        self.assertEqual([t["status"] for t in run["tasks"]],["done"]*3)
        self.assertEqual(run["tasks"][0]["result"],"我算出41")
        self.assertEqual([r["answer"] for r in self.summary["异步交接"]],["复算41"])


class DefaultParticipation(unittest.TestCase):
    def test_six_members_are_addressable_in_both_languages(self):
        six=[dict(id=str(n),name="同事"+str(n),role="审核") for n in range(6)]
        self.assertEqual(roster_from({"members":six}),six)
        for address in ("@全体","＠全体成员","@everyone"):
            order,directed=participants(six,"smart",address+" 进度如何")
            self.assertTrue(directed)
            self.assertEqual(len(order),6)
        self.assertEqual(participants(six,"smart","@同事5 核对")[0],[(six[-1],"reply")])
        with self.assertRaises(ValueError):
            roster_from(dict(members=six+[dict(id="7",name="第七位",role="审核")]))

    def chat(self,prompt,route="answer",**options):
        self.spoken,self.votes,self.summary,self.tools,self.calls=[],[],{},[],[]
        mock=Mock(model="local")
        def respond(messages,schemas):
            system=messages[0]["content"]
            raw=messages[-1]["content"]
            self.calls.append(system[:70])
            if "本轮交付目标" in system:
                rows=[dict(title="核算",detail="核对",assignee="工程师",needs_write=False,depends_on=[]),
                      dict(title="检查",detail="独立核对",assignee="评审员",needs_write=False,depends_on=["T1"])]
                return dict(content=json.dumps(dict(route=route, speaker="工程师", summary="交付",
                                                    tasks=rows if route=="execute" else [])))
            if "成员自主判断" in system:
                data=json.loads(raw)
                who=data["本人"]
                self.votes.append(who)
                self.assertFalse(schemas)
                if (who,route) in [("评审员","answer"),("设计师","execute")]:
                    return dict(content=json.dumps(dict(action="speak",intent="supervise",text="遗漏了到达时间，还应明确集合地点。")))
                return dict(content='{"action":"pass"}')
            if "如实总结任务板" in system:
                self.summary=json.loads(raw)["总结上下文"]
                return dict(content="最终稿")
            self.tools.append({s["function"]["name"] for s in schemas})
            return dict(content="周六早上。")
        mock.chat.side_effect=respond
        g=group("smart",peerInitiative=True,goalDispatch=True,workspaceTools=True)
        g["members"]=g["members"]+[dict(id="design",name="设计师",role="检查信息层级")]
        g.update(options)
        def speak(kind,m,phase,text):
            if kind=="reply":
                self.spoken.append((m["id"],phase,m.get("voluntary",False)))
        discuss(mock,FakeTools(),g,prompt,[],speak,lambda *a:None,control=GroupControl(lambda *a,**k:None))

    def test_default_answer_has_owner_then_voluntary_reply_and_one_summary(self):
        self.chat("活动通知只写周六早上够吗？")
        self.assertEqual(self.spoken,[("writer","reply",False),("reviewer","supervise",True),("host","summary",False)])
        self.assertFalse(any(self.tools))

    def test_question_does_not_accidentally_commission_a_rewrite(self):
        self.chat("通知只说周六早上，这样家长看得明白吗？","execute")
        self.assertEqual(self.spoken,[("writer","reply",False),("design","supervise",True),("host","summary",False)])
        self.assertFalse(self.summary)
        self.assertTrue(self.votes)
        self.assertFalse(any(self.tools))

    def test_undesignated_specialist_can_flag_omission_after_work_and_before_final(self):
        self.chat("请给我一份活动通知。","execute",rules={"peerReview":True})
        self.assertIn(("design","supervise",True),self.spoken)
        self.assertEqual(self.spoken[-1],("host","summary",False))
        self.assertEqual(self.summary["成员主动补充"][0]["speaker"],"设计师")
        self.assertNotIn("评审员",self.votes)

    def test_budget_reserved_for_summary_and_muted_or_named_not_polled(self):
        self.chat("请给活动通知。","execute",rules={"maxCalls":4})
        self.assertFalse(self.votes)
        self.assertEqual(self.spoken[-1][1],"summary")
        for prompt,options in [("@工程师 只说你的意见",{}),("再具体点",{"replyTo":{"member":"writer","text":"周六见"}}),
                               ("你好",{}),("不要联系其他成员，直接说结论",{})]:
            with self.subTest(prompt=prompt):
                self.chat(prompt,**options)
                self.assertFalse(self.votes)
                self.assertEqual(len(self.spoken),1)
                self.assertFalse(any("handoff_to_member" in names for names in self.tools))
