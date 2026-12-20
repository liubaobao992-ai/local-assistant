"""Independent advice, voluntary speakers, and already-approved member posts."""
import copy
import json
import os
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import Mock, patch

from agent import AgentError, LocalModel, ModelOutputLimit
from desktop import bridge
from group_chat import discuss, react_to_post
from live_group import GroupControl
from local_tools import Tools
from squad_delegate import literal_letter
from test_smart_group import TEAM


def proposal(text, **fields):
    return dict(content=json.dumps(dict(action="speak", text=text, **fields), ensure_ascii=False))


class InitiativeTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.work = Path(directory.name)
        self.events, self.votes, self.turns = [], [], []
        self.crew = [dict(m, settings=dict(provider="local", model=m["id"], prompt=m["id"]+"-persona"))
                     for m in TEAM]
        self.group = dict(mode="smart", peerInitiative=True, members=self.crew)
        self.post = dict(member="b", name="工程师", text="建议每隔一天备份一次。")
        self.model = Mock(model="local", models=[m["id"] for m in TEAM])
        self.control = GroupControl(lambda kind, **fields: self.events.append((kind, fields)))
        self.tools = Tools(self.work, lambda _: False)

    def speak(self, kind, member, phase, text):
        self.events.append((kind, dict(member=member["id"], phase=phase, target=member.get("target"), text=text)))

    def replies(self):
        return [(row["member"], row["phase"], row["target"]) for kind, row in self.events if kind == "reply"]

    def chat(self, vote, mode="smart", prompt="请工程师说明备份周期", normal=None, **extra):
        def respond(messages, schemas):
            system = messages[0]["content"]
            self.assertNotIn("圆桌选人", system)
            if "协作调度" in system:
                return dict(content=json.dumps(dict(steps=[dict(name="工程师", task="说明备份周期")])))
            if "成员自主判断" in system:
                context = json.loads(messages[-1]["content"])
                self.assertFalse(schemas)
                who = context["本人"]
                member = next(m for m in self.crew if m["name"] == who)
                self.assertIn(member["id"]+"-persona", system)
                self.votes.append(who)
                return vote(who, context)
            self.turns.append(messages[-1]["content"])
            return normal(len(self.turns)) if normal else dict(content="第一条建议" if len(self.turns)==1 else "结合实际情况每天备份")
        self.model.chat.side_effect = respond
        discuss(self.model, self.tools, {**self.group, "mode":mode, **extra}, prompt, [],
                self.speak, lambda *a: None, control=self.control)

    def test_unassigned_reviewer_and_second_wave(self):
        self.crew[-1]["settings"]["participation"] = "mention"
        def vote(who, data):
            if who == "评审员":
                return proposal("还要验证恢复时间是否满足约定。", intent="supervise")
            if who == "工程师":
                self.assertEqual(data["回应对象"], "评审员")
                return proposal("安排隔离环境恢复演练，记录耗时。", intent="improve")
            return dict(content='{"action":"pass"}')
        self.chat(vote)
        self.assertEqual(self.votes, ["主持人", "评审员", "主持人", "工程师"])
        self.assertEqual(self.replies(), [("b","reply",None),("r","supervise","工程师"),
                                          ("b","improve","评审员"),("h","summary",None)])
        self.assertIn("恢复演练", self.turns[-1])
        self.assertEqual(self.control.budget.calls, 7)

    def test_roundtable_two_volunteers_each_speaks_once(self):
        def vote(who, data):
            if who == "评审员":
                return proposal("需要验证磁盘损坏后的恢复窗口", intent="supervise")
            if who == "设计师":
                return proposal("展示最近一次可恢复的时间点")
            return dict(content='{"action":"pass"}')
        self.chat(vote, "roundtable")
        self.assertEqual(self.replies(), [("b","reply",None),("r","supervise","工程师"),
                                          ("d","assist","工程师"),("h","summary",None)])
        self.assertIn("恢复窗口", self.turns[1])
        self.assertIn("可恢复", self.turns[2])
        self.assertFalse(any(k=="handoff" for k,_ in self.events))

    def test_discussion_only_publishes_once_and_an_agent_mention_is_not_a_command(self):
        def vote(who, data):
            if who == "评审员":
                return proposal("恢复还需要验证完整性。")
            return dict(content='{"action":"pass"}')
        self.chat(vote,"roundtable",prompt="只讨论，工程师说说方案",
                  normal=lambda n:dict(content="先做一次快照。@设计师 请你核对一下？" if n==1 else "总结"))
        self.assertIn("设计师", self.votes)
        self.assertEqual([m for m,_,_ in self.replies()],["b","r","h"])
        self.assertEqual(len(self.turns),2)
        self.assertIn("验证完整性",self.turns[-1])
        self.assertFalse(any(k=="handoff" for k,_ in self.events))

    def test_post_cannot_claim_tool_execution(self):
        self.model.chat.return_value=proposal("我已经执行了命令并完成了测试。")
        react_to_post(self.model, self.group, self.post, self.speak, self.control)
        self.assertEqual(self.replies(), [])

    def test_member_declines_timeout_or_malformed_never_implies_consent(self):
        def vote(who, data):
            if who == "主持人":
                raise AgentError("模型离线")
            if who == "评审员":
                return proposal("冒充工程师的发言", speaker="工程师")
            return {"content": "我要说话", "tool_calls": [{"name":"write_file"}]}
        self.chat(vote)
        self.assertEqual(self.replies(), [("b","reply",None)])
        self.assertEqual(len(self.votes),3)

    def test_single_address_quote_and_greeting(self):
        for prompt, options in [("@工程师 备份",{}),("备份",dict(replyTo=dict(member="b",text="回复"))),("大家好",{})]:
            self.chat(lambda *_: self.fail("unexpected volunteer"), prompt=prompt, **options)
        self.assertEqual([r[0] for r in self.replies()], ["b","b","h"])

    def test_reserve_summary_and_no_overspend(self):
        self.crew[0]["settings"]["budget"] = {"maxCalls":1}
        self.chat(lambda who, _: proposal("需要保留旧数据以便回滚"), "roundtable", rules={"maxCalls":4})
        self.assertEqual(self.votes, ["评审员"])
        self.assertEqual(self.control.budget.calls,4)
        self.assertEqual(self.replies()[-1], ("h","summary",None))

    def test_output_limit_keeps_evidence_and_converges_without_replaying(self):
        def normal(n):
            if n == 2:
                raise ModelOutputLimit("上限")
            return dict(content="保留新旧两个版本")
        self.chat(lambda *_: proposal("备份还需要兼容旧的数据格式"),"roundtable",normal=normal)
        self.assertEqual([r[1] for r in self.replies()], ["reply","summary"])
        self.assertIn("未完成的发言",self.turns[-1])
        self.assertIn("长度上限", self.events[-1][1]["text"])

    def test_post_dedup_no_recursion_no_tools_no_history(self):
        def vote(messages, schemas):
            self.assertEqual(schemas, [])
            self.assertNotIn("SENTINEL",str(messages))
            self.assertEqual(len(messages),2)
            self.assertNotIn("工程师，负责",messages[0]["content"])
            return proposal("每天自动备份前先检查可用空间")
        self.model.chat.side_effect = vote
        self.group.update(memberContext={"r":["SENTINEL"]}, context=["SENTINEL"])
        react_to_post(self.model, self.group, self.post, self.speak, self.control)
        self.assertEqual(self.replies(),[("h","assist","工程师")])
        self.assertLessEqual(self.control.budget.calls,6)

    def test_post_ignores_opt_out_and_unapproved_modes(self):
        self.model.chat.side_effect = lambda *_: proposal("建议增加独立的增量备份")
        for mode in ("mention","independent","debate","discussion"):
            react_to_post(self.model,dict(self.group,mode=mode),self.post,self.speak)
        react_to_post(self.model,self.group,dict(self.post,text="告知，无需回复"),self.speak)
        self.model.chat.assert_not_called()
        react_to_post(self.model,self.group,dict(self.post,text="@评审员 这个策略如何？"),self.speak)
        self.assertEqual(self.replies(), [("r","assist","工程师")])

    def test_post_uses_local_profiles_even_when_configured_for_cloud(self):
        self.crew[0]["settings"].update(provider="openai", model="external")
        with patch("model_providers.APIModel") as cloud:
            self.model.chat.return_value = dict(content='{"action":"pass"}')
            react_to_post(self.model,self.group,self.post,self.speak)
            cloud.assert_not_called()
        self.assertEqual(self.crew[0]["settings"]["provider"],"openai")

    def test_post_direct_mention_opens_only_that_muted_members_turn(self):
        for m in self.crew:
            m["settings"]["participation"]="mention"
        self.model.chat.return_value=proposal("建议先检查异地恢复点。")
        react_to_post(self.model,self.group,self.post,self.speak)
        self.model.chat.assert_not_called()
        react_to_post(self.model,self.group,dict(self.post,text="@评审员 有什么遗漏？"),self.speak)
        self.assertEqual(self.replies(),[("r","assist","工程师")])
        self.assertEqual(self.crew[2]["settings"]["participation"],"mention")

    def test_redirect_during_private_judgment_discards_stale_proposals(self):
        def vote(who, _):
            if who == "评审员":
                self.control.receive(dict(action="summary",id="immediate",text="现在总结"))
            return proposal("建议保留两个不同位置的副本")
        self.chat(vote)
        self.assertEqual([r[1] for r in self.replies()], ["reply","summary"])
        self.assertEqual(len([e for e in self.events if e[0]=="accepted"]),1)

    def test_no_contact_steer_stops_an_active_roundtable(self):
        def vote(who, _):
            self.control.receive(dict(action="steer",id="solo",text="@评审员 只要你回答，不要联系其他成员。"))
            return proposal("这条补充已过期。")
        self.chat(vote,mode="roundtable")
        self.assertEqual(len(self.votes),1)
        self.assertEqual(self.replies()[-1][:2],("r","reply"))
        self.assertEqual(len(self.replies()),2)
        self.assertFalse(any("过期" in d.get("text","") for k,d in self.events if k=="reply"))


class PeerRequestTests(unittest.TestCase):
    def setUp(self):
        root = tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.directory = dict(peerOnly=True, selfKey="here/h", peers=[
            dict(id="h", name="主持人", key="here/h",role="统筹"),
            dict(id="r", name="评审员", key="here/r", role="核实边界",
                 settings=dict(provider="local", model="review", prompt="客观复核", budget={"maxCalls":2})),
            dict(id="b", name="工程师", key="here/b", role="系统开发", settings={"provider":"local"})])
        self.request = dict(op="run",workspace=root.name,contact=dict(name="主持人",role="统筹",id="h"),
                            prompt="独立复核设计", squadDirectory=self.directory,context=["PRIVATE_NOTE"],
                            history=[dict(role="user",content="PRIVATE_HISTORY"),dict(role="assistant",content="记录")])
        self.events = []
        self.calls = []
        self.questions = []

    def run_dm(self, respond, **extra):
        def request(model, path, payload=None):
            if path == "models":
                return {"data": [{"id":"qwen"},{"id":"review"}]}
            self.calls.append(payload)
            if "同事正在私下请教" in payload["messages"][0]["content"]:
                self.assertNotIn("tools",payload)
                self.assertNotIn("PRIVATE_",str(payload))
                self.assertEqual(len(payload["messages"]),2)
                self.questions.append(payload)
            return {"choices":[{"message":respond(payload)}],"usage":{"prompt_tokens":10,"completion_tokens":3}}
        with patch.object(LocalModel,"request",request), \
                patch.object(bridge,"emit",lambda k, **fields:self.events.append((k,fields))), \
                patch.object(bridge,"threading",Event=threading.Event,Thread=Mock()), \
                patch.dict(os.environ, LOCAL_AGENT_SUPPORT_DIR=self.request["workspace"]+"/support"):
            bridge.run_request({**self.request, **extra})

    @staticmethod
    def ask(name="评审员", question="输入为空时是否允许提交？", number=1):
        return dict(tool_calls=[dict(id=str(number),function=dict(name="ask_agent",
                    arguments=dict(agent=name,question=question)))])

    def test_private_autonomy_calls_real_selected_member_with_isolated_input(self):
        def respond(payload):
            if len(self.calls)==1:
                schemas = {s["function"]["name"] for s in payload["tools"]}
                self.assertIn("ask_agent", schemas)
                self.assertNotIn("consult_expert_squad", schemas)
                return self.ask()
            if len(self.calls)==2:
                self.assertEqual(payload["model"], "review")
                self.assertIn("客观复核",str(payload))
                return dict(content="必须填写标题后再提交。")
            result = json.loads(payload["messages"][-1]["content"])
            self.assertEqual(result["answer"],"必须填写标题后再提交。")
            return dict(content="建议校验标题。")
        self.run_dm(respond)
        self.assertEqual([k for k,_ in self.events if k.startswith("squad")],["squadStart","squadReply","squadDone"])
        self.assertEqual(self.events[-1][1]["text"],"建议校验标题。")
        self.assertEqual(len(self.questions),1)

    def test_two_calls_max_and_duplicate_suppression(self):
        def respond(payload):
            if "同事正在私下请教" in str(payload["messages"][0]):
                return dict(content="返回独立建议")
            if len(self.calls) == 1:
                calls = [self.ask(number=1),self.ask(number=2),
                         self.ask(question="最多几行？",number=3),self.ask("工程师",number=4)]
                return dict(tool_calls=[c["tool_calls"][0] for c in calls])
            self.assertIn("squad_turn_limit",str(payload["messages"][-1]))
            return dict(content="已收到建议")
        self.run_dm(respond)
        self.assertEqual(len(self.questions),2)

    def test_self_unknown_and_ambiguous_do_not_run(self):
        dup = dict(self.directory["peers"][1],key="there/r")
        self.directory["peers"].append(dup)
        def respond(payload):
            if len(self.calls)==1:
                return dict(tool_calls=[self.ask(n,number=i+1)["tool_calls"][0]
                                        for i,n in enumerate(("主持人","不存在","评审员"))])
            self.assertTrue(all("invalid_peer" in str(m) for m in payload["messages"][-3:]))
            return dict(content="请指定来源")
        self.run_dm(respond)
        self.assertEqual(len(self.questions),0)

    def test_disabled_private_tool_and_declining_delegation(self):
        for prompt,settings in [("仅你自己回答，不要问其他人",{}),("讨论一下",dict(tools="off")),
                                ("独立复核",dict(capabilities=dict(denied=["ask_agent"])))]:
            self.run_dm(lambda _:dict(content="自行回答"),prompt=prompt,contact=dict(self.request["contact"],settings=settings))
            self.assertNotIn("ask_agent",str(self.calls[-1].get("tools",[])))

    def test_invented_advice_is_not_a_receipt(self):
        self.run_dm(lambda _: dict(content="评审员已经确认可以直接提交。"),prompt="请问问评审员，空标题能提交吗？")
        self.assertIn("未收到评审员",self.events[-1][1]["text"])
        self.assertFalse(self.questions)

    def test_local_request_does_not_silently_send_to_cloud_peer(self):
        self.directory["peers"][1]["settings"].update(model="external",provider="openai")
        before = copy.deepcopy(self.directory)
        with patch("model_providers.APIModel") as cloud:
            self.run_dm(lambda _: self.ask() if len(self.calls)==1 else dict(content="建议保留回滚窗口"))
            cloud.assert_not_called()
        self.assertEqual(self.questions[0]["model"],"qwen")
        self.assertEqual(before,self.directory)

    def independent_agents(self):
        self.directory["selfKey"] = "agent/h"
        recipient = self.directory["peers"][1]
        recipient["key"] = "agent/r"
        self.directory["peers"] = [recipient, self.directory["peers"][2]]
        self.request["chatDirectory"] = {"groups": [], "agents": []}
        return recipient

    def test_letter_direct_to_recipient_without_group_sender_session_or_workspace(self):
        recipient = self.independent_agents()
        body = "请核实时间。\n明早九点可以吗？"
        envelope = dict(target=recipient["key"], text=body)
        self.request["contact"]["settings"] = dict(prompt="PRIVATE_SENDER_PROMPT", tools="readOnly")
        with patch.object(bridge, "ExtensionTools", side_effect=AssertionError("unexpected workspace access")):
            self.run_dm(lambda _: dict(content="明早九点可以。"), directMessage=envelope,
                        prompt="给 评审员 发消息：" + body)
        self.assertEqual(len(self.calls), 1)
        payload = self.calls[0]
        self.assertEqual(payload["model"], "review")
        self.assertNotIn("tools", payload)
        self.assertNotIn("PRIVATE_", str(payload))
        self.assertIn("主持人", payload["messages"][0]["content"])
        self.assertIn("客观复核", payload["messages"][0]["content"])
        self.assertEqual(payload["messages"][1], dict(role="user", content=body))
        activity = [(k,e) for k,e in self.events if k not in ("usage", "model")]
        self.assertEqual([k for k,_ in activity], ["squadStart","squadReply","squadDone","answer"])
        start, reply, done, answer = (e for _,e in activity)
        self.assertEqual(start, dict(id=done["id"], name="评审员", target="agent/r", phase="peer",
                                     detail=body, label="letter", localOnly=True))
        self.assertEqual(reply["id"], done["id"])
        self.assertEqual(reply["text"], "明早九点可以。")
        self.assertTrue(done["ok"])
        self.assertEqual(answer["text"], "已收到 评审员 的回信。")

    def test_literal_letter_routing_and_ambiguity(self):
        recipient = self.independent_agents()
        for prompt in ["@评审员 明早见。", "＠评审员，明早见。", "请给 评审员 发消息：明早见。",
                       "向@评审员发送一条信息: 明早见。", "给评审员写封信：明早见。"]:
            self.run_dm(lambda _: dict(content="好的"), prompt=prompt)
            self.assertEqual(self.calls[-1]["messages"][1]["content"], "明早见。")
            self.assertEqual(self.events[-1][1]["text"], "已收到 评审员 的回信。")
        for prompt in ["如果给评审员发消息：你好", "请拟一封信给评审员", "「@评审员 你好」", "foo@评审员 你好",
                       "@评审员 给项目群发消息：你好", "@工程师 你好", "不要给评审员发消息：你好",
                       "给评审员发消息要怎么做？", "@评审员 @工程师 请讨论", "@评审员 请用微信发消息：你好"]:
            self.assertIsNone(literal_letter(prompt, self.request["contact"], self.directory, self.request["chatDirectory"]))
        for prompt in ["给评审员发消息，先别发送，只帮我起草", "给评审员发消息：明早见。不要实际发送",
                       "@评审员 只帮我起草"]:
            with self.assertRaisesRegex(ValueError, "未发送"):
                self.run_dm(lambda _: self.fail("draft must not be delivered"), prompt=prompt)
        self.directory["peers"].append(dict(recipient, key="other/r"))
        with self.assertRaisesRegex(ValueError, "同名"):
            self.run_dm(lambda _: self.fail("ambiguous name"), prompt="@评审员 明早见。")

    def test_letter_requires_exact_personal_identity_permission_and_plain_text(self):
        self.independent_agents()
        letter = dict(target="agent/r", text="明早见。")
        contact = self.request["contact"]
        for fields in [dict(directMessage=dict(letter, target=t)) for t in
                       ("agent/h", "agent/unknown", "here/b", "评审员")] + [
                dict(directMessage=dict(letter, text=" ")), dict(directMessage=dict(letter, text="字"*801)),
                dict(directMessage=dict(letter, sender="any")), dict(directMessage=None),
                dict(contact=dict(contact, id="forged")), dict(squadDirectory={}),
                dict(contact=dict(contact, settings={"tools":"off"})),
                dict(contact=dict(contact, settings={"capabilities":{"denied":["ask_agent"]}})),
                dict(memoryOnly=True), dict(gitReview=True), dict(sopSteps=[]),
                dict(attachments=[dict(path="PRIVATE_FILE")]), dict(goal=dict(format="表格")),
                dict(group={"members":[]})]:
            with self.subTest(fields=fields), self.assertRaises(ValueError):
                self.run_dm(lambda _: self.fail("invalid letter"), **{"directMessage": letter, **fields})
        with self.assertRaises(ValueError):
            self.run_dm(lambda _: self.fail("attachment"), prompt="@评审员 你好", attachments=[{}])
        self.assertFalse(self.calls)
        self.assertFalse(any(k.startswith("squad") for k,_ in self.events))

    def test_ordinary_peer_tool_uses_target_without_accessing_prior_letters(self):
        recipient = self.independent_agents()
        recipient["letters"] = [dict(text="PRIVATE_LETTER", reply="收到", outgoing=True, localOnly=True)]
        def respond(payload):
            self.assertNotIn("PRIVATE_LETTER", str(payload))
            if len(self.calls) == 1:
                return self.ask()
            if len(self.calls) == 2:
                return dict(content="空标题不能提交。")
            self.assertIn("空标题不能提交", payload["messages"][-1]["content"])
            return dict(content="建议校验标题。")
        self.run_dm(respond)
        start = next(e for k,e in self.events if k == "squadStart")
        self.assertEqual(start["target"], recipient["key"])
        self.assertNotIn("label", start)
        self.assertEqual(len(self.calls), 3)

    def test_letter_context_uses_only_bounded_pair_history_and_never_sends_local_history_to_cloud(self):
        recipient = self.independent_agents()
        recipient["settings"].update(model="external", provider="openai")
        recipient["letters"] = [
            dict(text="PRIVATE_TOO_OLD", reply="收到", outgoing=True, localOnly=False),
            dict(text="只限本机", reply="下午", outgoing=True, localOnly=True),
            dict(text="范围未知", reply="上午", outgoing=True),
            dict(text="九点见", reply="好的", outgoing=False, localOnly=False, notes="PRIVATE_EXTRA")]
        with patch("model_providers.APIModel") as cloud:
            self.run_dm(lambda _:dict(content="收到"), prompt="@评审员 明天见。")
            cloud.assert_not_called()
            payload = self.calls[0]
            self.assertNotIn("PRIVATE_", str(payload))
            msg = json.loads(payload["messages"][1]["content"])
            self.assertEqual([r["发件人"] for r in msg["双方过去的往来"]], ["主持人","主持人","评审员"])
            self.assertEqual(msg["本次来信"], "明天见。")
            self.request["contact"]["settings"] = dict(provider="openai", model="parent")
            cloud.return_value.chat.return_value = dict(content="明天见。")
            self.run_dm(lambda _:self.fail("unexpected local inference"), prompt="@评审员 明天见。")
            cloud.assert_called_once()
            msgs, tools = cloud.return_value.chat.call_args.args
            self.assertEqual(tools, [])
            self.assertNotIn("PRIVATE_", str(msgs))
            self.assertEqual(json.loads(msgs[1]["content"])["双方过去的往来"],
                             [{"发件人":"评审员","正文":"九点见","回信":"好的"}])
            self.assertEqual([e["localOnly"] for k,e in self.events if k=="squadStart"], [True,False])

    def test_letter_failure_or_nested_delegation_never_produces_a_receipt(self):
        self.independent_agents()
        for response in [dict(content=" "), self.ask()]:
            self.events.clear()
            self.run_dm(lambda _:response, prompt="@评审员 明早见。")
            self.assertEqual([k for k,_ in self.events if k.startswith("squad")], ["squadStart","squadDone"])
            self.assertFalse(self.events[-2][1]["ok"])
            self.assertEqual(self.events[-1][0], "error")
        self.assertEqual(len(self.calls), 2)
