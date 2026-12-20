"""Real private bridge and isolated model responses for direct handoffs."""
import json
import os
import tempfile
import threading
import unittest
from unittest.mock import Mock, patch

from agent import LocalModel, Session
from desktop import bridge
from squad_delegate import SquadDelegate
from test_team_loop import call
from test_team_loop import FakeTools


def step(agent, task, *deps):
    return {"agent": agent, "task": task, "depends_on": list(deps)}


class PeerTaskTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.model = Mock(model="base", models=["base", "writer", "review", "analyst"])
        self.peers = [dict(id=key, key="agent/"+key, name=name, role=name+"的职责",
                           settings=dict(provider="local", model=key, prompt="请严谨"))
                      for key, name in (("writer","文案"), ("review","复核员"), ("analyst","统计员"))]
        self.directory = dict(selfKey="agent/lead", peers=self.peers, peerOnly=True,
                              specialists=[dict(p,builtin=False) for p in self.peers])
        self.lead = dict(id="lead",name="小舟",role="组织与交付")
        self.request = dict(op="run",workspace=temp.name,contact=self.lead, prompt="让统计员算 15 加 27，交给文案写通知，再让复核员核对。",
                            squadDirectory=self.directory, context=["PRIVATE_NOTE"],
                            history=[dict(role="user",content="PRIVATE_HISTORY"),dict(role="assistant",content="PRIVATE_REPLY")])
        self.events = []
        self.ready = threading.Event()
        self.ready.set()
        self.rows = [step("统计员","算 15 加 27"),step("文案","按人数写通知","T1"),step("复核员","检查通知","T2")]

    def emit(self, kind, **fields):
        self.events.append((kind, fields))

    def delegate(self, prompt="", cloud=False, denied=()):
        import queue
        parent = Mock(conversation_tools={}, squad_depth=0, instructions="", private_history=False, steering=queue.Queue())
        d = SquadDelegate(parent,self.model,self.directory,prompt,self.ready,self.emit,Mock(),cloud=cloud,contact=self.lead)
        d.register(denied)
        return d

    def run_batch(self, delegate, tasks):
        return delegate.parent.conversation_tools["delegate_tasks"][1](dict(tasks=tasks))

    def boards(self):
        return [e["tasks"] for k,e in self.events if k == "peer_board"]

    def test_named_relay_requires_receipts_from_each_requested_peer(self):
        d=self.delegate(self.request["prompt"])
        guard=d.check_answer(None)
        directive,fallback=guard("三位同事已经确认。")
        self.assertIn("delegate_tasks",directive)
        for p in self.peers:
            self.assertIn(p["name"],fallback)
        self.model.chat.side_effect=[dict(content="42人"),dict(content="受阻，缺集合地点")]
        result=self.run_batch(d,self.rows)
        self.assertFalse(result["ok"])
        _,fallback=guard("三位同事已经确认。")
        self.assertIn("文案",fallback)
        self.assertIn("复核员",fallback)
        self.assertIn("42人",fallback)
        self.assertNotIn("已经确认",fallback)
        self.assertEqual(self.model.chat.call_count,2)

    def test_unnamed_reviewer_failure_cannot_be_reported_as_a_completed_review(self):
        d=self.delegate("你自己协调同事，核对人数、拟稿、找人独立把关。")
        guard=d.check_answer(None)
        self.model.chat.side_effect=[dict(content="42人"),dict(content="42人请于周日到东门。"),
                                     dict(content="**受阻**：缺少收件人。其余细节暂时没有问题。")]
        result=self.run_batch(d,self.rows)
        self.assertFalse(result["ok"])
        for answer in ("工作已全部完成。","已完成协调，复核员独立复核。缺少收件人。",
                       "复核员已完成，时间周日。","复核员：复核通过。文案没有说收件人。",
                       "复核员确认无误，不过收件人尚未提供。"):
            instruction,fallback=guard(answer)
            self.assertIn("复核员",instruction)
            self.assertIn("42人请于周日到东门",fallback)
            self.assertIn("复核员",fallback)
            self.assertIn("受阻",fallback)
            self.assertIn("缺少收件人",fallback)
            self.assertNotIn("已全部完成",fallback)
        self.assertIsNone(guard("复核员受阻，缺少收件人。已有通知草稿如下。"))
        self.assertEqual(self.model.chat.call_count,3)

    def test_repeated_false_completion_uses_actual_partial_deliverables(self):
        prompt="你自己协调同事，统计、拟稿和复核。"
        session=Session(self.model,FakeTools(),tool_names=set(),hermes=False)
        delegate=SquadDelegate(session,self.model,self.directory,prompt,self.ready,self.emit,Mock(),contact=self.lead)
        delegate.register()
        self.model.chat.side_effect=[
            call("delegate_tasks",tasks=self.rows),dict(content="42人"),dict(content="草稿：42人请到东门"),
            dict(content="受阻，缺少通知原件"),dict(content="全部完成。"),dict(content="复核员已确认无误。")]
        answer=session.ask(prompt,check_answer=delegate.check_answer(None))
        self.assertIn("草稿：42人请到东门",answer)
        self.assertIn("复核员",answer)
        self.assertIn("缺少通知原件",answer)
        self.assertNotIn("确认无误",answer)
        self.assertEqual(self.model.chat.call_count,6)

    def test_private_bridge_handoffs_only_dependencies_then_real_answer(self):
        payloads = []
        self.peers[1]["letters"] = [dict(outgoing=True, text="PRIVATE_LETTER",reply="secret")]
        def request(model,path,payload=None):
            if path=="models":
                return {"data":[{"id":m} for m in self.model.models]}
            payloads.append(payload)
            if len(payloads)==1:
                self.assertIn("delegate_tasks",[t["function"]["name"] for t in payload["tools"]])
                msg=call("delegate_tasks",tasks=self.rows)
            elif payload["model"] != "base":
                self.assertNotIn("tools",payload)
                self.assertNotIn("PRIVATE_",str(payload))
                self.assertEqual(len(payload["messages"]),2)
                data=json.loads(payload["messages"][-1]["content"])
                key=payload["model"]
                if key == "analyst":
                    self.assertNotIn("通知",str(data))
                elif key == "writer":
                    self.assertIn("42人 A1",str(data))
                    self.assertNotIn("检查通知",str(data))
                else:
                    self.assertIn("请42位同学入场 W2",str(data))
                    self.assertNotIn("A1",str(data))
                msg=dict(content=dict(analyst="42人 A1",writer="请42位同学入场 W2",review="检查通过 R3")[key])
            else:
                receipt=json.loads(payload["messages"][-1]["content"])
                self.assertTrue(receipt["ok"])
                self.assertIn("检查通过 R3",str(receipt))
                self.assertNotIn("read_spill", [s["function"]["name"] for s in payload["tools"]])
                msg=dict(content="请42位同学入场。")
            return {"choices":[{"message":msg}],"usage":{"prompt_tokens":10,"completion_tokens":3}}
        with patch.object(LocalModel,"request",request), patch.object(bridge,"emit",self.emit), \
             patch.object(bridge,"threading",Event=threading.Event,Thread=Mock()), \
             patch.dict(os.environ,LOCAL_AGENT_SUPPORT_DIR=self.request["workspace"]+"/support"):
            bridge.run_request(self.request)
        self.assertEqual([p["model"] for p in payloads],["base","analyst","writer","review","base"])
        self.assertEqual(self.events[-1][1]["text"],"请42位同学入场。")
        self.assertEqual([x["status"] for x in self.boards()[-1]],["done"]*3)
        self.assertEqual([x["assignee_name"] for x in self.boards()[-1]],["统计员","文案","复核员"])
        self.assertEqual(len([k for k,_ in self.events if k=="usage"]),5)
        self.assertFalse(any(k in ("approval","groupPost","squadStart") for k,_ in self.events))

    def test_parallel_nonblocking_branch_join_and_idempotence(self):
        rendezvous=threading.Barrier(2)
        got_review=threading.Event()
        rows=[step("文案","慢分支"),step("统计员","快分支"),step("复核员","检查快分支","T2")]
        def worker(messages,schemas):
            task=json.loads(messages[-1]["content"])["本次分工"]
            if task.startswith("检查"):
                got_review.set()
            else:
                rendezvous.wait(2)
            if task.startswith("慢"):
                self.assertTrue(got_review.wait(2))
            return dict(content=task+"回传")
        self.model.chat.side_effect=worker
        delegate=self.delegate()
        reply=self.run_batch(delegate,rows)
        self.assertTrue(reply["ok"],reply)
        self.assertEqual(self.run_batch(delegate,rows),reply)
        self.assertFalse(self.run_batch(delegate,self.rows)["ok"])
        self.assertEqual(self.model.chat.call_count,3)
        self.assertTrue(any(sum(t["status"]=="in_progress" for t in board)==2 for board in self.boards()))

    def test_preflight_is_atomic_rejects_mistakes_and_same_stage_twice(self):
        self.directory["peers"].append(dict(self.peers[1],id="other",key="other"))
        cases=[[self.rows[0],step("复核员","复核","T1")], [step("文案","先写","T1")],
               [step("文案","写","T2"),step("统计员","核对")],[step("小舟","自己")],
               [step("文案","写"),step("统计员","写")], [step("文案","")],
               [self.rows[0],step("不存在","看看")], [step("文案","写")]*4,
               [dict(step("文案","写"),needs_write=True)], [step("文案","写"),step("统计员","读","T8")]]
        for tasks in cases:
            with self.subTest(tasks=tasks):
                self.assertFalse(self.run_batch(self.delegate(),tasks)["ok"])
        self.model.chat.assert_not_called()
        self.assertFalse(self.boards())

    def test_failed_proof_or_tool_call_blocks_only_descendants(self):
        for response in [dict(content="我已经写入文件 sample.txt。"), call("write_file",path="sample.txt"),dict(content="")]:
            with self.subTest(response=response):
                rows=[step("统计员","写入文件 sample.txt"),step("文案","根据文件写通知","T1"),step("复核员","独立校对")]
                self.model.chat.side_effect=lambda m,s: response if "写入文件" in m[-1]["content"] else dict(content="独立校对结果")
                result=self.run_batch(self.delegate(),rows)
                self.assertFalse(result["ok"])
                board=self.boards()[-1]
                self.assertEqual(board[0]["status"],"blocked")
                self.assertTrue(board[1]["unreachable"])
                self.assertEqual(board[2]["status"],"done")
                self.assertEqual(self.model.chat.call_count,2)
                self.model.chat.reset_mock()

    def test_opt_out_local_boundary_and_steering_take_priority(self):
        for prompt in ["只要你自己回答","不要让其他 Agent 参与","不要转交同事","先问过我再联系其他人","Don't message other bots. Ask me first."]:
            self.assertFalse({"ask_agent","delegate_tasks"} & set(self.delegate(prompt).parent.conversation_tools),prompt)
        self.assertNotIn("delegate_tasks",self.delegate(denied=["ask_agent"]).parent.conversation_tools)
        self.assertNotIn("delegate_tasks",self.delegate(denied=["delegate_tasks"]).parent.conversation_tools)
        for text in ["请文案写通知，不要联系客户", "不要给家长发消息，交给复核员检查",
                     "原话是「不要让其他人参与」，请文案润色", "请统计员算一下，不需要其他资料"]:
            self.assertIn("delegate_tasks",self.delegate(text).parent.conversation_tools,text)
        self.peers[1]["localOnly"]=True
        self.assertFalse(self.run_batch(self.delegate(cloud=True),self.rows)["ok"])
        self.model.chat.assert_not_called()
        self.peers[0]["settings"]=dict(provider="openai",model="cloud")
        with patch("model_providers.APIModel") as cloud:
            self.model.chat.return_value=dict(content="文案回传")
            self.assertTrue(self.run_batch(self.delegate(),[step("文案","写通知")])["ok"])
            cloud.assert_not_called()
        d=self.delegate()
        def steer(*_):
            d.parent.steering.put("不要再转交")
            return dict(content="第一步")
        self.model.chat.side_effect=steer
        self.assertFalse(self.run_batch(d,self.rows)["ok"])
        self.assertEqual(self.model.chat.call_count,2)

    def test_private_budget_and_same_owner_do_not_overlap(self):
        self.peers[0]["settings"]["budget"]={"maxCalls":1}
        self.model.chat.return_value=dict(content="第一步回传")
        result=self.run_batch(self.delegate(),[step("文案","写通知"),step("文案","精简","T1")])
        self.assertFalse(result["ok"])
        self.assertEqual(self.model.chat.call_count,1)
        self.assertEqual(self.boards()[-1][-1]["status"],"blocked")

    def test_one_followup_resolves_disagreement_then_all_consult_tools_retire(self):
        session=Session(self.model,FakeTools(),tool_names=set(),hermes=False)
        d=SquadDelegate(session,self.model,self.directory,"核准人数并给我定稿",self.ready,self.emit,Mock(),contact=self.lead)
        d.register()
        scripts=[call("delegate_tasks",tasks=self.rows),dict(content="42人"),dict(content="周日共42人"),
                 dict(content="我认为是40人"),call("ask_agent",agent="统计员",question="请重新核算"),
                 dict(content="重新计算15加27为42人"),dict(content="周日共42人")]
        def respond(messages,schemas):
            names={s["function"]["name"] for s in schemas}
            if len(scripts)==3:
                self.assertNotIn("delegate_tasks",names)
                self.assertIn("ask_agent",names)
            if len(scripts)==1:
                self.assertFalse({"ask_agent","delegate_tasks","consult_expert_squad"} & names)
            return scripts.pop(0)
        self.model.chat.side_effect=respond
        self.assertEqual(session.ask(d.prompt,check_answer=d.check_answer(None)),"周日共42人")
        self.assertEqual(d.count,2)
        self.assertFalse(scripts)

    def test_stale_requests_after_quota_use_one_tool_free_wrapup_or_receipts(self):
        for stale_again in (False, True):
            with self.subTest(stale_again=stale_again):
                session=Session(self.model,FakeTools(),tool_names=set(),hermes=False)
                d=SquadDelegate(session,self.model,self.directory,"核准人数并给我定稿",self.ready,self.emit,Mock(),contact=self.lead)
                d.register()
                scripts=[call("delegate_tasks",tasks=self.rows),dict(content="15+27=42"),dict(content="周日共42人"),
                         dict(content="我认为是40人"),call("ask_agent",agent="统计员",question="请重新核算"),
                         dict(content="重新计算15加27为42人"),call("ask_agent",agent="统计员",question="再问一次")]
                scripts[-1]["tool_calls"][0]["id"]="stale-ask"
                def respond(messages,schemas):
                    if scripts:
                        return scripts.pop(0)
                    self.assertFalse(schemas)
                    self.assertEqual(len(messages),2)
                    data=json.loads(messages[-1]["content"])
                    self.assertIn("重新计算15加27为42人",str(data["补充答复"]))
                    self.assertEqual(data["分工结果"]["本机算式核对"][0]["算式"],"15 + 27 = 42")
                    if stale_again:
                        return call("write_file",path="do-not-create",content="x")
                    return dict(content="周日共42人。")
                self.model.chat.reset_mock()
                self.model.chat.side_effect=respond
                answer=session.ask(d.prompt,check_answer=d.check_answer(None))
                self.assertIn("周日共42人",answer)
                self.assertFalse(scripts)
                self.assertEqual(self.model.chat.call_count,8)
                self.assertEqual(d.count,2)
                self.assertIsNone(d.wrapup({"write_file"}))
                d.prompt="把通知写入文件。"
                self.assertIsNone(d.wrapup({"ask_agent"}))

    def test_same_turn_interrupt_removes_the_old_request_and_contact_tools(self):
        session=Session(self.model,FakeTools(),tool_names=set(),hermes=False)
        delegate=SquadDelegate(session,self.model,self.directory,"请文案写通知",self.ready,self.emit,Mock(),contact=self.lead)
        delegate.register()
        def respond(messages,schemas):
            names={s["function"]["name"] for s in schemas}
            if len(messages)==2:
                self.assertTrue({"ask_agent","delegate_tasks"} <= names)
                session.steer("先不要联系其他 Agent，改成你自己答。")
                return call("delegate_tasks",tasks=self.rows)
            self.assertNotIn("ask_agent",names)
            self.assertNotIn("delegate_tasks",names)
            return dict(content="由我直接说明。")
        self.model.chat.side_effect=respond
        self.assertEqual(session.ask("请文案写通知",check_answer=delegate.check_answer(None)),"由我直接说明。")
        self.assertEqual(self.model.chat.call_count,2)
        self.assertFalse(self.boards())

    def test_downstream_receives_formatted_deliverable_verbatim(self):
        output="标题\n\n- 第一条\n- 第二条\n  - 细节"
        self.model.chat.side_effect=[dict(content=output),dict(content="排版可用。")]
        result=self.run_batch(self.delegate(),[step("文案","写提纲"),step("复核员","核对排版","T1")])
        self.assertEqual(result["tasks"][0]["result"],output)
        self.assertEqual(json.loads(self.model.chat.call_args.args[0][-1]["content"])["前置结果"][0]["成果"],output)
