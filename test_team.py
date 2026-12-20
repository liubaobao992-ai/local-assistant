import json
import threading
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from agent import AgentError, profile_model
from group_chat import discuss
from live_group import GroupControl
from test_smart_group import TEAM


class TeamTests(unittest.TestCase):
    def test_private_context_accepts_full_picker_range(self):
        from desktop.bridge import history_from
        rows = [dict(role=role, content=str(i)) for i in range(33) for role in ("user", "assistant")]
        self.assertEqual(history_from(rows), rows[2:])

    def test_parallel_routes_profiles_and_efforts_without_tools(self):
        workers = threading.Barrier(2, timeout=3)
        seen = []
        class Provider:
            def __init__(self, name, on_usage, *limit):
                self.name, self.on_usage = name, on_usage

            def chat(self, messages, schemas=None):
                seen.append((self.name, self.effort, bool(schemas)))
                workers.wait()
                return {"content": self.name}
        members = [TEAM[0],
                   dict(TEAM[1], settings=dict(provider="codex", model="subscription", effort="high")),
                   dict(TEAM[2], settings=dict(provider="openai", model="api", effort="low"))]
        with patch("model_providers.CodexModel", Provider), patch("model_providers.APIModel", Provider):
            order = self.team("独立分析", lambda *_: dict(content="已汇总"),
                              mode="independent", members=members, rules={"parallelism":2})
        self.assertEqual(order, ["b", "r", "h"])
        self.assertCountEqual(seen, [("subscription", "high", False), ("api", "low", False)])

    def test_codex_effort_uses_advertised_settings(self):
        from model_providers import CodexServer
        server = object.__new__(CodexServer)
        server.tmp = Mock()
        server.rpc = Mock(side_effect=[
            {"data":[{"model":"alpha","supportedReasoningEfforts":[{"reasoningEffort":"high"}]}]},
            {"thread":{"id":"t"}, "model":"alpha", "modelProvider":"openai"},
            AgentError("stop after dispatch")])
        self.assertEqual(server.models(), ["alpha"])
        server.effort = server.efforts["alpha"][0]
        with self.assertRaisesRegex(AgentError, "stop after dispatch"):
            server.complete("alpha", "system", "example", None)
        self.assertEqual(server.rpc.call_args.args[0], "turn/start")
        self.assertEqual(server.rpc.call_args.args[1]["effort"], "high")

    def team(self, prompt, run, *, rules=None, members=None, **extras):
        self.events, self.live = [], []
        self.tools = Mock(workspace=Path("/tmp"))
        model = Mock()
        model.chat.side_effect = run
        control = GroupControl(lambda kind, **data:self.live.append((kind,data)))
        group = dict(members=members or TEAM[:3], executor="b", mode=extras.pop("mode","smart"), rules=rules or {}, **extras)
        discuss(model,self.tools,group,prompt,[],lambda k,m,p,t:self.events.append((k,m["id"],p,t)),Mock(),control=control)
        return [m for k,m,p,t in self.events if k=="reply"]

    def test_selected_context_and_mention_are_isolated(self):
        seen = []
        def answer(messages, schemas):
            seen.append(json.loads(messages[-1]["content"])["参考记录"])
            return dict(content="ok")
        self.assertEqual(self.team("@工程师 @评审员 发表看法",answer,
            context=["@主持人 只作参考","项目编号 732"],memberContext={"b":["蓝鲸"],"r":["橘子"]}),["b","r"])
        self.assertIn("蓝鲸",str(seen[0]))
        self.assertNotIn("橘子",str(seen[0]))
        self.assertNotIn("蓝鲸",str(seen[1]))
        self.assertIn("732",str(seen[1]))

    def test_parallel_independent_actual_overlap_and_single_summary(self):
        joined=threading.Barrier(2, timeout=2)
        def answer(messages,schemas):
            record=json.loads(messages[-1]["content"])["参考记录"]
            self.assertFalse(schemas)
            if not record["本轮已发表的消息"]:
                try:joined.wait()
                except threading.BrokenBarrierError:self.fail("成员没有同时处理")
            else:self.assertEqual(len(record["本轮已发表的消息"]),2)
            return dict(content="ok")
        self.assertEqual(self.team("各自给建议",answer,mode="independent",rules={"parallelism":2}),["b","r","h"])
        self.assertEqual([k for k,d in self.live].count("parallel"),1)

    def test_parallel_safe_fallback_when_workspace_can_change(self):
        self.team("开发",lambda *args:dict(content="ok"),mode="independent",rules={"parallelism":2},workspaceTools=True)
        self.assertNotIn("parallel",[k for k,d in self.live])

    def test_parallel_only_publishes_own_role_even_if_model_writes_a_script(self):
        scripted = "**工程师：** 先做周视图。\n\n**评审员建议：**\n小屏要能点击。\n\n**主持人结论：** 不应发表"
        def answer(messages, schemas):
            data = json.loads(messages[-1]["content"])
            replies = data["参考记录"]["本轮已发表的消息"]
            if not replies:
                return dict(content=scripted)
            self.assertEqual([row["text"] for row in replies], ["先做周视图。", "小屏要能点击。"])
            return dict(content="周视图需适配小屏。")
        self.assertEqual(self.team("@工程师 @评审员 并行分析，给我结论", answer, members=TEAM,
                                   rules={"parallelism":2}), ["b","r","h"])
        self.assertEqual([k for k,d in self.live].count("parallel"), 1)

    def test_independent_answer_preserves_user_requested_dialogue_and_code(self):
        from team_runtime import own_answer
        text = "工程师：设计。\n评审员：验收。"
        self.assertEqual(own_answer(text, TEAM[1], TEAM, "请写对话脚本"), text)
        code = "\x60\x60\x60txt\n" + text + "\n\x60\x60\x60"
        self.assertEqual(own_answer(code, TEAM[1], TEAM, "请分析"), code)

    def test_call_budget_covers_planner_and_members(self):
        def plan(*_):
            return dict(content=json.dumps({"steps":[{"name":"工程师","task":"测试"}]}))
        with self.assertRaisesRegex(AgentError,"调用上限"):
            self.team("实施",plan,rules={"maxCalls":1})

    def test_token_limit_no_tool_on_reaching_threshold(self):
        class Fake:
            def chat(me, messages, schemas=None):
                me.on_usage({"prompt_tokens":95,"completion_tokens":5})
                return {"tool_calls":[{"function":{"name":"write_file","arguments":{"path":"x","content":"x"}}}]}
        tools=Mock(workspace=Path("/tmp"))
        with self.assertRaisesRegex(AgentError,"Token"):
            discuss(Fake(),tools,dict(members=TEAM[:3],workspaceTools=True,executor="b",rules={"maxTokens":100}),
                    "@工程师 写入",[],Mock(),Mock())
        tools.call.assert_not_called()

    def test_local_only_covers_planner_and_participant(self):
        roster=[dict(m,settings=dict(provider="codex",model="cloud")) for m in TEAM[:3]]
        with patch("model_providers.CodexModel",side_effect=AssertionError("不能调用云端")):
            self.assertEqual(self.team("@工程师 测试",lambda *a:dict(content="ok"),members=roster,
                                       rules={"localOnly":True}),["b"])
        self.assertEqual(roster[1]["settings"]["provider"],"codex")

    def test_effort_forwarding_and_validation(self):
        with patch("model_providers.api_request",return_value={"output":[{"type":"message","content":[{"type":"output_text","text":"ok"}]}]}) as request:
            settings=dict(provider="openai",model="test",effort="high")
            model=profile_model(Mock(on_usage=None),settings)
            model.chat([{"role":"system","content":"system"},{"role":"user","content":"user"}])
            self.assertEqual(request.call_args.args[1]["reasoning"],{"effort":"high"})
        with self.assertRaises(ValueError):profile_model(Mock(),dict(settings,effort="bogus"))

    def test_explicit_only_and_repair_limit(self):
        roster=[*TEAM[:2],dict(TEAM[2],settings={"participation":"mention"})]
        f=lambda *args:dict(content="ok")
        self.assertEqual(self.team("一般讨论",f,mode="discussion",members=roster),["b","h"])
        self.assertEqual(self.team("@评审员 介绍",f,members=roster),["r"])
        def check(messages,schemas):
            self.assertFalse(any(t["function"]["name"]=="request_revision" for t in schemas))
            return dict(content="ok")
        self.team("@工程师 @评审员 一起讨论",check,rules={"maxRepairs":0})

    def test_member_reply_limit_excludes_automatic_returns(self):
        for index in (1, 2):
            roster = list(TEAM[:3])
            roster[index] = dict(roster[index], settings={"maxReplies": 1})
            def check(messages, schemas):
                self.assertNotIn("request_revision", [t["function"]["name"] for t in schemas])
                return dict(content="已答复")
            self.assertEqual(self.team("@工程师 @评审员 一起讨论", check, members=roster), ["b", "r", "h"])

    def test_continue_does_not_reactivate_a_muted_executor(self):
        model = Mock()
        model.chat.return_value = dict(content="收到")
        roster = [TEAM[0], dict(TEAM[1], settings={"participation":"mention"}), TEAM[2]]
        spoken = []
        history = [dict(speaker="主持人", text="上轮结论", summary=True, owner="b")]
        discuss(model, Mock(workspace=Path("/tmp")), dict(members=roster,mode="smart",executor="b",workspaceTools=True),
                "继续", history, lambda k,m,p,t: spoken.append(m["id"]) if k=="reply" else None, Mock())
        self.assertEqual(spoken, ["h"])

    def test_time_limit_prevents_dispatch(self):
        from team_runtime import TurnBudget
        with patch("team_runtime.time.monotonic",side_effect=[30,45]):
            b=TurnBudget(dict(seconds=10))
            with self.assertRaisesRegex(AgentError,"时间上限"): b.claim()
