"""Desktop process-per-turn conversation tests with isolated profiles and local tools only."""

import json
import os
import queue
from types import SimpleNamespace
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch

from agent import LocalModel, Session
from desktop import bridge
from extension_tools import ASK_SERVICE, ExtensionTools, LookupTurn, mcp_clarification
from extensions import Registry
from tool_catalog import function
from test_mcp_access import A, B, CLOCK


def lookup(name, id="q"):
    return {"tool_calls":[{"id":id,"function":{"name":name,"arguments":{"timezone":"Asia/Tokyo"}}}]}


class LookupDialogueTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name).resolve()
        self.work = self.root/"work"
        self.work.mkdir()
        self.reg = Registry(self.root)
        for key in ["builtin-clock", CLOCK]:
            self.reg.change(dict(action="toggle",id=key,enabled=True))
        self.environment = patch.dict(os.environ, LOCAL_AGENT_SUPPORT_DIR=str(self.root))
        self.environment.start()
        self.addCleanup(self.environment.stop)
        self.catalog = ExtensionTools(self.work,lambda *_:False,lambda *_:False,self.reg)
        self.addCleanup(self.catalog.close)
        self.alias = next(iter(self.catalog.servers))
        self.events = []
        self.calls = []
        self.last = {}
        self.rows = []
        self.prompt = "请用「本机时钟」MCP 查一下时间"
        self.owner = dict(id=A[6:],name="小舟",role="查时间",settings={"mcpActor":A})
        self.group = dict(mode="smart",workspaceTools=True,goalDispatch=True,peerInitiative=True,members=[
            dict(id="host",name="主持人",role="协调"),self.owner,
            dict(id=B[6:],name="同事",role="协助",settings={"mcpActor":B})])
        self.surfaces = []

    def ask(self, prompt, replies, *, accept=False, group=False, **extra):
        self.events.clear()
        self.calls.clear()
        seq = iter(replies)
        def generate(llm,path,payload=None):
            if path == "models":
                return {"data":[{"id":"qwen-local"}]}
            self.calls.append(payload)
            return {"choices":[{"message":next(seq)}]}
        def decision(*args, **kw):
            kind, fields = self.events[-1]
            self.assertEqual((kind,fields.get("name")),("approval","mcp"))
            self.assertIn("本机时钟 · current_time",fields["command"])
            return {"op":"decision","id":fields["id"],"allow":accept}
        config = dict(op="run",chatID="chat300",workspace=str(self.work),prompt=prompt)
        if self.last.get("lookupContext"):
            config.update(lookupContext=self.last["lookupContext"])
        if group:
            config.update(group=self.group,groupHistory=list(self.rows))
        else:
            config.update(contact=self.owner,history=list(self.rows))
        config.update(extra)
        def emit(kind, **fields):
            self.events.append((kind, fields))
        control = SimpleNamespace(Queue=lambda: SimpleNamespace(get=decision),
                                  Empty=queue.Empty, SimpleQueue=queue.SimpleQueue)
        with patch.object(LocalModel,"request",generate),patch.object(bridge,"threading",Thread=Mock()),\
                patch.object(bridge,"emit",emit),patch.object(bridge,"queue",control):
            bridge.run_request(config)
        responses = [d for k,d in self.events if k in ("answer","reply")]
        self.assertEqual(len(responses),1)
        self.last = responses[0]
        if group:
            self.assertEqual(self.last["member"],self.owner["id"])
            self.rows.extend([{"speaker":"用户","text":prompt},{"speaker":self.owner["name"],"text":self.last["text"]}])
        else:
            self.rows.extend([{"role":"user","content":prompt},{"role":"assistant","content":self.last["text"]}])
        self.surfaces.append([k for k,d in self.events])
        return self.last["text"]

    def start(self, group=False):
        text = ("@小舟 " if group else "") + self.prompt
        result = self.ask(text,[{"content":"请提供你所在的城市或时区？"}],group=group)
        self.assertIn("时区",result)
        self.assertNotIn("approval",self.surfaces[-1])
        self.assertRegex(self.last["lookupContext"],r"^q1\.[a-f0-9]{64}\.[a-f0-9]{64}$")

    def test_resume_in_new_process_is_bounded_and_approved_once(self):
        for group in (False, True):
            with self.subTest(group=group):
                self.rows, self.last = [], {}
                self.start(group)
                text = self.ask("东京", [lookup(self.alias), lookup(self.alias,"another"), {"content":"已读取东京时间"}],
                                accept=True, group=group)
                self.assertEqual(text,"已读取东京时间")
                self.assertNotIn("lookupContext",self.last)
                self.assertEqual(self.surfaces[-1].count("approval"),1)
                self.assertEqual(self.surfaces[-1].count("tool"),1)
                self.assertIn("Asia/Tokyo",str(self.calls[-1]["messages"]))
                for row in self.calls:
                    self.assertEqual([f["function"]["name"] for f in row["tools"]],[self.alias])
                    self.assertNotIn("lookupContext",str(row["messages"]))

    def test_new_id_cannot_retry_denied_call(self):
        self.start()
        self.assertIn("拒绝", self.ask("东京",[lookup(self.alias)]))
        self.assertEqual(len(self.calls), 1)
        self.assertEqual(self.surfaces[-1].count("approval"),1)
        self.assertNotIn("lookupContext",self.last)

    def test_permission_revocation_and_changed_owner_never_fall_back(self):
        for change in ("owner","scope","disabled","chat","history","workspace"):
            with self.subTest(change=change):
                self.rows,self.last=[],{}
                self.reg.change(dict(action="setAccess",id=CLOCK,audience="all"))
                self.start()
                config={}
                if change=="owner":
                    config["contact"]={**self.owner, "id":B[6:],"settings":{"mcpActor":B}}
                elif change=="scope":
                    self.reg.change(dict(action="setAccess",id=CLOCK,audience="selected",agents=[B]))
                elif change=="disabled":
                    config["contact"]={**self.owner,"settings":{"mcpActor":A,"capabilities":{"disabledMCP":[CLOCK]}}}
                elif change=="chat":
                    config["chatID"]="chat400"
                elif change=="history":
                    self.rows[0]["content"]+="篡改"
                elif change=="workspace":
                    (self.root/"other").mkdir()
                    config["workspace"]=str(self.root/"other")
                text=self.ask("东京",[],**config)
                self.assertRegex(text, "变化|权限|停用")
                self.assertFalse(self.calls)
                self.assertNotIn("approval",self.surfaces[-1])

    def test_no_grounding_after_bare_input_blocks_fabrication(self):
        self.start()
        result = self.ask("东京",[{"content":"东京时间是 19:20:00"}]*2)
        self.assertIn("回执",result)
        self.assertNotIn("19:20",result)
        self.assertEqual(len(self.calls),2)
        self.assertNotIn("approval",self.surfaces[-1])

    def test_missing_input_after_a_retry_is_still_an_active_question(self):
        answer = self.ask(self.prompt,[{"content":"东京时间 11:34。"},{"content":"请提供城市或时区？"}])
        self.assertIn("时区", answer)
        self.assertIn("lookupContext", self.last)
        self.assertIn("东京", self.ask("东京", [lookup(self.alias), {"content":"已读取东京时间"}], accept=True))
        self.assertEqual(self.surfaces[-1].count("approval"),1)

    def test_switch_to_a_new_question_never_supplies_a_timezone(self):
        for text in ("你是谁？", "讲个笑话", "怎么配置 MCP？"):
            with self.subTest(text=text):
                self.start()
                self.ask(text, [{"content":"回答新的问题。"}])
                self.assertNotIn("lookupContext",self.last)
                self.assertNotIn("tools",self.calls[0])
                self.assertNotIn("approval",self.surfaces[-1])

    def test_cancel_change_topic_and_new_boundary(self):
        self.start()
        self.assertIn("取消", self.ask("先不查了",[]))
        self.assertFalse(self.calls)
        self.start()
        text = self.ask("你好",[{"content":"你好"}])
        self.assertEqual(text,"你好")
        self.assertNotIn("lookupContext",self.last)
        self.assertNotIn("tools",self.calls[0])
        self.start()
        self.rows=[]
        self.last={}
        self.ask("东京",[{"content":"你要了解东京的什么？"}])
        self.assertNotIn("补充。沿用原查询目的",str(self.calls[0]["messages"]))

    def test_select_service_then_answer_question_without_disclosing_directory(self):
        settings={"mcpActor":A}
        self.catalog.mcp_directory.append({**self.catalog.mcp_directory[0],"name":"不可披露","id":"other"})
        original="用 MCP 查时间"
        first=LookupTurn(self.catalog,original,settings,chat="same")
        self.assertEqual(first.query.error,ASK_SERVICE)
        history=[(original,ASK_SERVICE)]
        marker=first.metadata(ASK_SERVICE)["lookupContext"]
        second=LookupTurn(self.catalog,"本机时钟",settings,chat="same",prior=history,token=marker)
        self.assertEqual(second.query.names,{self.alias})
        question=mcp_clarification("请问哪个时区？")
        token=second.metadata(question)["lookupContext"]
        history.append(("本机时钟",question))
        third=LookupTurn(self.catalog,"东京",settings,chat="same",prior=history,token=token)
        self.assertEqual(third.query.names,{self.alias})
        self.assertTrue(third.prior)
        self.assertNotIn("不可披露",str(third.query))
        self.assertNotIn("本机时钟",token)
        record = self.catalog.servers[self.alias][0]
        with patch.dict(record, fingerprint="other-endpoint"):
            changed = LookupTurn(self.catalog,"东京",settings,chat="same",prior=history,token=token)
            self.assertIn("变化", changed.query.error)
        self.catalog.definitions[self.alias]["function"]["description"]="已切换工具"
        fourth=LookupTurn(self.catalog,"东京",settings,chat="same",prior=history,token=token)
        self.assertIn("变化",fourth.query.error)

    def test_malformed_or_guessed_identifier_is_not_a_usable_argument(self):
        # Use only a temporary directory. The clock is not invoked with a SKU.
        question = mcp_clarification("请提供商品SKU？")
        pair = (self.prompt,question)
        first=LookupTurn(self.catalog,self.prompt,{},chat="same")
        for entry, identifier in [("X37","X37"),("SKU-12","SKU-12"),("货号是 X37","X37"),("00023","00023")]:
            second=LookupTurn(self.catalog,entry,{},chat="same",prior=[pair],
                              token=first.metadata(question)["lookupContext"])
            self.assertEqual(second.field,"id")
            self.assertTrue(second.matches_identifier({"sku":identifier}))
            self.assertTrue(second.matches_identifier({"sku":identifier, "warehouse":"west"}))
            self.assertFalse(second.matches_identifier({"sku":"999"}))
            self.assertFalse(second.matches_identifier({"sku":"999", "note":identifier}))
            self.assertFalse(second.matches_identifier({}))

    def test_required_identifiers_are_requested_before_inference_or_approval(self):
        model = Mock()
        self.catalog.confirm_mcp = Mock(side_effect=AssertionError("unexpected approval"))
        for field, wanted in (("sku", "SKU"), ("orderId", "单号")):
            with self.subTest(field=field):
                self.catalog.definitions[self.alias] = function(self.alias, "测试", {field:{"type":"string"}}, [field])
                lookup_turn = LookupTurn(self.catalog, self.prompt, {}, chat="same")
                session = Session(model, self.catalog, hermes=False)
                session.focus_mcp(lookup_turn.query, lookup_turn)
                answer = session.ask(self.prompt)
                self.assertIn(wanted, answer)
                self.assertTrue(lookup_turn.metadata(answer))
                self.assertTrue(session.lookup_pending)
        model.chat.assert_not_called()
        self.catalog.confirm_mcp.assert_not_called()

    def test_mixed_catalog_checks_chosen_schema_and_rejects_empty_and_invented_skus(self):
        self.catalog.definitions[self.alias] = function(self.alias,"查询", {"sku":{"type":"string"}}, ["sku"])
        self.catalog.servers["other"] = (self.catalog.servers[self.alias][0],"other")
        self.catalog.definitions["other"] = function("other","无需编号",{})
        self.catalog.confirm_mcp = Mock(side_effect=AssertionError("unexpected approval"))
        for args in ({}, {"sku":""}, {"sku":"   "}, {"sku":"made-up-123"}):
            with self.subTest(args=args):
                subject = LookupTurn(self.catalog, self.prompt, {}, chat="same")
                model = Mock()
                model.chat.return_value = {"tool_calls":[{"function":{"name":self.alias, "arguments":args}}]}
                session = Session(model,self.catalog,hermes=False)
                session.focus_mcp(subject.query,subject)
                self.assertIn("SKU",session.ask(self.prompt))
                model.chat.assert_called_once()
                self.assertTrue(session.lookup_pending)
        self.catalog.confirm_mcp.assert_not_called()

    def test_initial_and_resumed_query_cannot_substitute_or_truncate_the_supplied_sku(self):
        self.catalog.definitions[self.alias] = function(self.alias, "查询", {"sku":{"type":"string"}}, ["sku"])
        query = self.prompt + "，货号 X370"
        current = LookupTurn(self.catalog, query, {}, chat="same")
        self.assertFalse(current.missing_input([self.alias]))
        self.assertTrue(current.matches_identifier({"sku":"X370"}, self.alias))
        self.assertFalse(current.matches_identifier({"sku":"X37"}, self.alias))
        self.assertFalse(current.matches_identifier({"sku":"X37", "note":"X370"}, self.alias))
        self.assertFalse(current.matches_identifier({"sku":""}, self.alias))
        self.assertFalse(current.matches_identifier({"sku":"MCP"}, self.alias))
        first = LookupTurn(self.catalog, self.prompt, {}, chat="same")
        question = first.missing_input([self.alias])
        resumed = LookupTurn(self.catalog,"SKU-178",{},chat="same",prior=[(self.prompt,question)],
                             token=first.metadata(question)["lookupContext"])
        self.assertFalse(resumed.missing_input([self.alias]))
        self.assertTrue(resumed.matches_identifier({"sku":"SKU-178"}, self.alias))
        self.assertFalse(resumed.matches_identifier({"sku":"178"}, self.alias))

    def test_ordinary_model_cannot_fake_an_active_question(self):
        result=self.ask("随便说点什么",[{"content":mcp_clarification("请提供商品SKU？")}])
        self.assertIn("SKU",result)
        self.assertNotIn("lookupContext",self.last)
