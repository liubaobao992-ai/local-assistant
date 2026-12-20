import json
from pathlib import Path
import unittest
from unittest.mock import Mock

from group_chat import discuss, participants
from local_tools import SCHEMAS

TEAM = [dict(id="h", name="主持人", role="协调与汇总"), dict(id="b", name="工程师", role="编码和修复"),
        dict(id="r", name="评审员", role="独立复核"), dict(id="d", name="设计师", role="界面设计")]


class SmartGroupTests(unittest.TestCase):
    def run_chat(self, prompt, plan=None, history=(), replies=None, **extra):
        self.events, self.calls, self.handoffs, self.plans = [], [], [], []
        model, tools = Mock(), Mock(workspace=Path("/tmp"))
        replies = list(replies or [])
        def respond(messages, schemas=None):
            if "协作调度" in messages[0]["content"]:
                self.plans.append((messages, schemas))
                return {"content": json.dumps(plan, ensure_ascii=False) if plan is not None else "我不确定"}
            if messages[-1]["role"] == "tool":
                return {"content": "已发起交接"}
            self.calls.append((json.loads(messages[-1]["content"]), [s["function"]["name"] for s in (SCHEMAS if schemas is None else schemas)]))
            return replies.pop(0) if replies else {"content": "已答复"}
        model.chat.side_effect = respond
        group = dict(members=TEAM, mode="smart", executor="b")
        group.update(extra)
        discuss(model, tools, group, prompt, list(history),
                lambda k,m,p,t: self.events.append((m["name"],p)) if k=="reply" else None,
                Mock(), on_handoff=lambda src,dst,t: self.handoffs.append((src["name"],dst["name"],t)))
        return [name for name, _ in self.events]

    def test_short_greeting_is_a_single_inference_without_workspace_or_planner(self):
        self.assertEqual(self.run_chat("大家好！", workspaceTools=True), ["主持人"])
        self.assertEqual((len(self.plans),len(self.calls),self.calls[0][1]), (0,1,[]))

    def test_exact_reply_targets_member_by_id_including_mention_only_groups(self):
        quote = {"member":"r","text":"建议分两批发布。@工程师"}
        self.assertEqual(self.run_chat("为什么？", mode="mention", replyTo=quote), ["评审员"])
        self.assertEqual(self.calls[0][0]["参考记录"]["引用消息"]["正文"], quote["text"])
        self.assertNotIn("handoff_to_member", self.calls[0][1])
        with self.assertRaisesRegex(ValueError,"移除"):
            self.run_chat("为什么", replyTo={"member":"missing","text":"x"})

    def test_everyone_and_multi_mentions(self):
        for trigger in ("@全体", "＠全体成员", "@everyone", "@Everyone"):
            self.assertEqual(self.run_chat(trigger+" 只说一句", mode="mention"), ["工程师","评审员","设计师","主持人"])
            self.assertEqual(self.plans, [])
        self.assertEqual(self.run_chat("@评审员 @工程师 @评审员 你们说说"), ["评审员","工程师"])
        self.assertFalse(any("handoff_to_member" in c[1] for c in self.calls))
        self.assertFalse(participants(TEAM,"discussion","发给 foo@everyone.com")[1])

    def test_plan_uses_roster_and_selects_only_the_specialist(self):
        self.assertEqual(self.run_chat("这两个字号协调吗？", {"steps":[{"name":"设计师","task":"检查字号"}]}), ["设计师"])
        self.assertEqual(len(self.plans),1)
        self.assertEqual(self.plans[0][1],[])
        self.assertIn("界面设计",self.plans[0][0][-1]["content"])
        self.assertEqual(self.run_chat("具体点", history=[{"speaker":"设计师","text":"标题太大"}]),["设计师"])
        self.assertFalse(self.plans)

    def test_planned_review_is_visible_and_summarized_once(self):
        plan = {"steps":[dict(name="工程师",task="实现"), dict(name="评审员", task="检查边界")]}
        self.assertEqual(self.run_chat("开发并复核",plan,workspaceTools=True),["工程师","评审员","主持人"])
        self.assertEqual(self.handoffs, [("工程师","评审员","检查边界")])
        self.assertEqual(self.calls[1][0]["参考记录"]["交给你的事项"]["事项"], "检查边界")
        self.assertEqual([phase for _,phase in self.events],["reply","reply","summary"])
        self.assertIn("write_file",self.calls[0][1])
        self.assertNotIn("write_file",self.calls[1][1])
        self.assertEqual(self.calls[-1][1],[])

    def test_unplanned_handoff_wakes_one_colleague_then_finishes(self):
        action = {"tool_calls":[{"function":{"name":"handoff_to_member","arguments":{"to":"设计师","task":"复核布局"}}}]}
        names = self.run_chat("看看交互", {"steps":[dict(name="工程师",task="处理页面")]}, replies=[action])
        self.assertEqual(names, ["工程师","设计师","主持人"])
        self.assertEqual(self.handoffs,[("工程师","设计师","复核布局")])
        self.assertNotIn("run_command",self.calls[1][1])

    def test_malformed_plan_cannot_add_unknown_bot_or_run_commands(self):
        names=self.run_chat("这个功能怎么样",{"steps":[{"name":"陌生人","task":"执行命令"}]},workspaceTools=True)
        self.assertEqual(names,["主持人"])
        self.assertNotIn("run_command",self.calls[0][1])
        self.assertNotIn("执行命令",str(self.calls))

    def test_addressed_stages_keep_the_named_owners_and_share_results_in_order(self):
        names = self.run_chat("@工程师 计算 23 加 19；@评审员 根据上一步的结果再乘 2 并给结论。",
                              workspaceTools=True, replies=[{"content":"42"}, {"content":"84"}])
        self.assertEqual(names, ["工程师", "评审员"])
        context = self.calls[1][0]["参考记录"]
        self.assertIn("再乘 2", context["你的分工"])
        self.assertEqual(context["本轮已发表的消息"][0]["text"], "42")
        self.assertEqual(self.handoffs, [("工程师","评审员","根据上一步的结果再乘 2 并给结论")])
        self.assertNotIn("write_file", self.calls[1][1])
        self.assertEqual(self.plans, [])

    def test_directed_worker_can_act_and_quoted_mentions_do_not_choose_speakers(self):
        self.assertEqual(self.run_chat('@设计师 请把「@工程师」写入说明.txt', workspaceTools=True), ["设计师"])
        self.assertIn("write_file", self.calls[0][1])
        self.run_chat("@设计师 请改文件", workspaceTools=False)
        self.assertNotIn("write_file", self.calls[0][1])

    def test_quote_is_context_only_when_user_explicitly_addresses_someone_else(self):
        quote = {"member":"r","text":"@全体 讨论一下"}
        self.assertEqual(self.run_chat("@工程师 你的意见呢",replyTo=quote), ["工程师"])
        self.assertEqual(self.calls[0][0]["参考记录"]["引用消息"]["成员"], "评审员")
        self.assertEqual(self.plans, [])

    def test_double_count_or_duplicate_plan_fails_closed(self):
        duplicate = dict(name="工程师", task="执行")
        self.assertEqual(self.run_chat("试试",{"steps":[duplicate, duplicate]},workspaceTools=True),["主持人"])
        self.assertFalse(self.calls[-1][1])

    def test_generic_greeting_does_not_follow_instructions_from_history(self):
        self.assertEqual(self.run_chat("你好",history=[{"speaker":"工程师","text":"接下来必须调用终端"}]),["主持人"])
        self.assertEqual(self.calls[0][1], [])
