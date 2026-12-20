"""Real tools/list and tools/call against the bundled server, with isolated profiles."""
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch, Mock

from extension_tools import ExtensionTools
from extensions import Registry, BUNDLED
from member_access import member_tools, diagnostics
from agent import Session

A = "agent/761D03B5-A364-437E-AACE-4B0149CE1248"
B = "agent/D75542CD-18F4-4CE5-99F1-B77FB1A9AB72"
GROUP = "A0000000-0000-0000-0000-000000000001/builder"
CLOCK = "builtin-clock:m:本机时钟"


class AccessTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name).resolve()
        self.work = self.root / "project"
        self.work.mkdir()
        self.reg = Registry(self.root)
        self.change("toggle","builtin-clock",enabled=True)
        self.change("toggle", enabled=True)

    def change(self, action, key=CLOCK, **extra):
        return next(x for x in self.reg.change(dict(action=action, id=key, **extra)) if x['id']==key)

    def catalog(self):
        instance = ExtensionTools(self.work, lambda *a:False, lambda *a:True, self.reg)
        self.addCleanup(instance.close)
        return instance

    def grant(self, *keys):
        return self.change("setAccess", audience="selected", agents=list(keys))

    def test_only_selected_identity_reaches_remote_even_without_individual_settings(self):
        self.assertEqual(self.change("list")["audience"], "all")
        result = self.grant(A, GROUP, A)
        self.assertEqual(result["agentKeys"], [A,GROUP])
        self.assertTrue(result["active"])
        base = self.catalog()
        alias = next(iter(base.servers))
        for key in (A, GROUP):
            t = member_tools(base, {"mcpActor":key})
            self.assertIn(alias,t.definitions)
            self.assertTrue(t.call(alias,{})["ok"])
        for s in (None,{},{"mcpActor":B},{"mcpActor":"assistant"},{"mcpActor":A,"capabilities":{"disabledMCP":[CLOCK]}}):
            session=Session(Mock(),base,settings=s)
            self.assertNotIn(alias,session.tools.definitions)
            self.assertFalse(session.tools.call(alias,{})["ok"])
        self.assertFalse(base.call(alias,{})["ok"])
        self.change("setAccess", audience="all")
        self.assertIn(alias,member_tools(self.catalog(),{"mcpActor":B}).servers)

    def test_revoke_while_approving_and_before_next_catalog(self):
        self.grant(A)
        base=self.catalog()
        t=member_tools(base,{"mcpActor":A})
        alias=next(iter(t.servers))
        t.confirm_mcp=lambda *_: bool(self.grant(B))
        self.assertFalse(t.call(alias,{})["ok"])
        self.assertFalse(t.clients)
        self.assertNotIn(alias,member_tools(self.catalog(),{"mcpActor":A}).definitions)

    def test_config_does_not_drop_hidden_fields_after_form_edit(self):
        raw = {"command":"/usr/bin/python3","type":"stdio","args":[str(BUNDLED/"server.py")],"cwd":str(self.work),"env":{"PRIVATE_TEST":"do_not_render"}}
        result=self.reg.change({"action":"add","name":"form","form":raw})
        row=next(i for i in result if i["name"]=="form")
        self.assertNotIn("do_not_render",json.dumps(row))
        self.assertEqual(row["form"]["cwd"],str(self.work))
        self.change("toggle",row['id'],enabled=True)
        result=self.change("edit",row['id'],name="renamed",form={"command":raw['command'],"args":raw['args']})
        self.assertTrue(result['active'])
        self.assertEqual(next(i for i in self.reg.read()['items'] if i['id']==row['id'])["form"],raw)

    def test_connection_manager_is_independent_of_project_discovery(self):
        # Waiting for macOS to grant a project folder must not stall an unrelated
        # registered connection, including the post-refresh and post-save reads.
        def run(action, **data):
            result=self.reg.change(dict(action=action,id=CLOCK,connectionsOnly=True,
                                        workspace=str(self.work),**data))
            self.assertTrue(all(x["kind"]=="mcp" for x in result))
            return next(x for x in result if x["id"]==CLOCK)
        with patch("extensions.discovered_items",side_effect=AssertionError("project scan")):
            self.assertTrue(run("list")["active"])
            self.assertEqual(run("setAccess",audience="selected",agents=[A])["agentKeys"],[A])
            self.assertEqual(run("refresh")["tools"],["current_time"])
            self.assertFalse(run("toggle",enabled=False)["active"])
            self.assertTrue(run("toggle",enabled=True)["active"])
        self.assertEqual(self.change("list")["agentKeys"],[A])
        self.assertIn("plugin",{x["kind"] for x in self.reg.public(workspace=self.work)})

    def test_mcp_listing_skips_unrelated_imports_and_keeps_protected_identity(self):
        self.protect()
        rule=self.work/"writing.md"
        rule.write_text("只用于测试。")
        self.reg.change({"action":"import","kind":"rule","path":str(rule)})
        with patch("extensions.rule_row",side_effect=AssertionError("unrelated file opened")):
            result=self.reg.change({"action":"list","connectionsOnly":True})
        self.assertEqual([x["id"] for x in result],[CLOCK])
        self.assertTrue(result[0]["protected"])
        self.assertEqual(result[0]["boundAgents"],[A])
        self.assertEqual(result[0]["audience"],"bound")

    def test_refetch_and_denied_preflight(self):
        self.grant(A)
        result=self.change("refresh")
        self.assertTrue(result["active"])
        self.assertEqual(result["agentKeys"],[A])
        with patch.dict(os.environ,LOCAL_AGENT_SUPPORT_DIR=str(self.root)):
            check=diagnostics({"mcpActor":A},self.work,server=CLOCK)
            self.assertIn("MCP 已连接",check["tests"][0])
            with patch('mcp_client.Client') as client:
                result=diagnostics({"mcpActor":B},self.work,server=CLOCK)
                self.assertNotIn(check["extensions"][0]["key"],result['offered'])
                client.assert_not_called()

    def test_unknown_actor_not_a_name_and_empty_selection_fails_closed(self):
        self.grant(A)
        for key in ("小舟","agent/invalid",True,"",A+"/wrong"):
            with self.assertRaises(ValueError): self.grant(key)
        self.assertEqual(self.change("list")["agentKeys"],[A])
        self.assertEqual(self.grant()["agentKeys"],[])
        self.assertFalse(member_tools(self.catalog(),{"mcpActor":A}).servers)
        self.change("setAccess", audience="all")
        self.assertTrue(member_tools(self.catalog(),{"mcpActor":A}).servers)

    def test_repull_failure_preserves_last_inventory_but_cannot_run_it(self):
        self.grant(A)
        service = member_tools(self.catalog(),{"mcpActor":A})
        alias = next(iter(service.servers))
        before = self.change("list")
        with patch("mcp_client.Client.tools",side_effect=ValueError("测试服务离线")):
            row = self.change("refresh")
        self.assertFalse(row["active"])
        self.assertTrue(row["enabled"])
        self.assertEqual(row["tools"], before["tools"])
        self.assertEqual(row["lastSuccess"], before["lastSuccess"])
        self.assertFalse(service.call(alias,{})["ok"])
        self.assertFalse(service.clients)
        self.assertTrue(self.change("refresh")["active"])
        self.assertEqual(self.change("list")["agentKeys"], [A])
        self.change("toggle",enabled=False)
        with patch("mcp_client.Client.tools") as get, self.assertRaises(ValueError):
            self.change("refresh",enabledOnly=True)
        get.assert_not_called()
        status=self.change("refresh")
        self.assertFalse(status["enabled"])
        self.assertFalse(status["active"])

    def protect(self, reads=True):
        skill=self.work/".agents"/"skills"/"sample"/"SKILL.md"
        skill.parent.mkdir(parents=True,exist_ok=True)
        skill.write_text("---\nname: sample\ndescription: 测试时钟\n---\n只查时钟。\n")
        policy={"server":CLOCK,"executorID":A[6:],"executor":"Reader","direct":["Reader"],
                "groupAddresses":["Reader"],"skill":"sample","readTool":"current_time",
                "exact":{"查本机时钟":{"tool":"current_time","arguments":{"timezone":"Asia/Shanghai"}}}}
        for name,data in [("memory-only-workspaces.json",[CLOCK]+([CLOCK+"/current_time"] if reads else [])),
                          ("private-mcp-routes.json",policy)]:
            path=self.root/name
            path.write_text(json.dumps({str(self.work):data}))
            path.chmod(0o600)
        env=patch.dict(os.environ,LOCAL_AGENT_SUPPORT_DIR=str(self.root))
        env.start()
        self.addCleanup(env.stop)

    def private(self, actor, *, approving=None, contact_id=None):
        from desktop import bridge
        request=dict(op="run",workspace=str(self.work),memoryOnly=True,prompt="查本机时钟",directUserRead=True)
        if actor=="assistant":
            request["settings"]={"mcpActor":actor}
        else:
            request["contact"]=dict(id=contact_id or actor.split("/")[1],name="Reader",settings={"mcpActor":actor})
        self.events=[]
        def capture(kind, **kwargs):
            self.events.append((kind,kwargs))
        def inbox():
            self.assertEqual(self.events[-1][0],"approval")
            if approving: approving()
            yield json.dumps(dict(op="decision",id=self.events[-1][1]["id"],allow=True))
        with patch.dict(os.environ,LOCAL_AGENT_MEMORY_WORKSPACE=str(self.work)), \
             patch.object(bridge,"emit",side_effect=capture),patch.object(bridge,"LocalModel") as model:
            bridge.run_request(request,inbox())
            model.assert_not_called()
        return self.events[-1][1].get("text","")

    def test_protected_isolation_original_actor_guest_default_and_revoke(self):
        self.protect()
        row=self.change("list")
        self.assertEqual((row["protected"],row["audience"],row["agentKeys"]),(True,"bound",[A]))
        self.assertIn("Asia/Shanghai",self.private(A))
        with self.assertRaises(ValueError):self.private(B)
        self.grant(B)
        self.assertFalse(self.catalog().servers)
        self.assertIn("Asia/Shanghai",self.private(B))
        self.assertEqual([k for k,_ in self.events].count("approval"),1)
        with self.assertRaises(ValueError):self.private(A)
        with self.assertRaises(ValueError):self.private(B,contact_id=A[6:])
        self.change("setAccess",audience="all")
        self.assertIn("Asia/Shanghai",self.private("assistant"))
        self.assertNotIn("Asia/Shanghai",self.private(B,approving=lambda:self.change("setAccess",audience="bound")))
        with self.assertRaises(ValueError):self.private(B)
        self.assertIn("Asia/Shanghai",self.private(A))

    def test_guest_cannot_use_an_unlisted_method_even_with_all_enabled(self):
        self.protect(reads=False)
        self.change("setAccess",audience="all")
        with patch("mcp_client.Client.call") as remote,self.assertRaises(ValueError):
            self.private(B)
        remote.assert_not_called()
        self.assertFalse([k for k,_ in self.events if k=="approval"])
        with patch("mcp_client.Client.tools") as tools:
            result=diagnostics({"mcpActor":B},self.work,server=CLOCK)
            self.assertFalse(result["extensions"])
            tools.assert_not_called()
        self.assertIn("Asia/Shanghai",self.private(A))

    def test_protected_runtime_reconciles_registered_and_real_paths(self):
        self.protect()
        original = self.work
        self.work = self.root/"registered"
        self.work.symlink_to(original,target_is_directory=True)
        for filename in ("memory-only-workspaces.json","private-mcp-routes.json"):
            path=self.root/filename
            value=json.loads(path.read_bytes())[str(original)]
            path.write_text(json.dumps({str(self.work):value}))
        self.grant(B)
        self.assertIn("Asia/Shanghai",self.private(B))
        other=self.root/"wrong"
        other.mkdir()
        with patch.dict(os.environ, LOCAL_AGENT_MEMORY_WORKSPACE=str(other)),self.assertRaises(ValueError):
            self.catalog()

    def test_named_data_request_uses_only_the_chosen_service_or_clear_remedy(self):
        from extension_tools import mcp_request
        self.grant(A)
        tools=self.catalog()
        question="请用「本机时钟」MCP 查一下东京时间，只以本次工具回执为准。"
        result=mcp_request(tools,question,{"mcpActor":B})
        self.assertIn("使用范围",result.error)
        self.assertFalse(result.names)
        self.assertIn("个人",mcp_request(tools,question,{"mcpActor":A,"capabilities":{"disabledMCP":[CLOCK]}}).error)
        self.assertIn("只读文件",mcp_request(tools,question,{"mcpActor":A,"tools":"readOnly"}).error)
        result=mcp_request(tools,question,{"mcpActor":A})
        self.assertEqual(set(result.names),set(tools.servers))
        self.assertTrue(result.exclusive)
        self.assertFalse(mcp_request(tools,question+"再写入文件",{"mcpActor":A}).exclusive)
        for note in ("告诉我如何配置「本机时钟」MCP","讨论下本机时钟的配置问题","帮我修复 MCP 查询失败",
                     "不要调用 MCP 查本机时钟，解释时区差异", "查工作区里关于 MCP 的文件"):
            self.assertIsNone(mcp_request(tools,note,{"mcpActor":B}),note)
        self.change("toggle",enabled=False)
        self.assertIn("启用",mcp_request(self.catalog(),question,{"mcpActor":A}).error)

    def test_explicit_protected_request_in_ordinary_chat_explains_safe_entry(self):
        from extension_tools import mcp_request
        self.protect()
        tools=self.catalog()
        self.assertFalse(tools.servers)
        prompt="用本机时钟 MCP 查询时间"
        self.assertIn("打开受保护私聊",mcp_request(tools,prompt,{"mcpActor":A}).error)
        self.assertIn("使用范围",mcp_request(tools,prompt,{"mcpActor":B}).error)

    def test_unnamed_mcp_query_has_one_unambiguous_source_or_asks_before_routing(self):
        from extension_tools import mcp_request
        self.grant(A)
        tools=self.catalog()
        prompt="请用 MCP 帮我查一下东京时间。"
        result=mcp_request(tools,prompt,{"mcpActor":A})
        self.assertTrue(result.exclusive)
        self.assertEqual(set(result.names), set(tools.servers))
        denied=mcp_request(tools,prompt,{"mcpActor":B})
        self.assertIn("使用范围", denied.error)
        self.assertNotIn("本机时钟", denied.error)
        self.assertIsNone(mcp_request(tools,"怎么用 MCP 帮我查询东京时间？",{}))
        self.assertIsNone(mcp_request(tools,"不要用 MCP 帮我查询时间。",{}))
        self.assertIsNone(mcp_request(tools,"用 MCP 拉取工具目录",{}))
        tools.mcp_directory.append({**tools.mcp_directory[0],"id":"other","name":"隐藏服务"})
        result=mcp_request(tools,"通过 MCP 拉取这周的数据",{"mcpActor":A})
        self.assertFalse(result.names)
        self.assertIn("服务名称",result.error)
        self.assertNotIn("隐藏服务",result.error)
        tools.mcp_directory=[]
        self.assertIn("启用",mcp_request(tools,prompt,{"mcpActor":A}).error)
        self.assertFalse(tools.clients)

    def test_unnamed_query_uses_no_private_metadata_and_does_not_open_an_ordinary_tool(self):
        from extension_tools import mcp_request
        self.protect()
        tools=self.catalog()
        prompt="帮我调用 MCP 读取最新一条记录"
        result=mcp_request(tools,prompt,{"mcpActor":A})
        self.assertIn("打开受保护私聊",result.error)
        self.assertNotIn("本机时钟",result.error)
        self.assertFalse(result.names)
        self.assertFalse(tools.clients)

    def test_no_shell_or_model_fallback_for_unassigned_private_query(self):
        from desktop import bridge
        self.grant(A)
        question="请用「本机时钟」MCP 查一下东京时间，拿不到就说原因。"
        request=dict(op="run",workspace=str(self.work),prompt=question,
                     contact=dict(id=B[6:],name="文案",role="拟稿",settings={"mcpActor":B}))
        with patch.dict(os.environ,LOCAL_AGENT_SUPPORT_DIR=str(self.root)),\
             patch.object(bridge,"LocalModel",return_value=Mock(model="local",models=["local"])) as llm,\
             patch.object(bridge,"emit") as emit,patch.object(bridge,"threading",Thread=Mock()),\
             patch("mcp_client.Client") as remote:
            bridge.run_request(request)
            llm.return_value.chat.assert_not_called()
            remote.assert_not_called()
            self.assertEqual(emit.call_args.args[0],"answer")
            self.assertIn("使用范围",emit.call_args.kwargs["text"])

    def test_single_service_calls_do_not_allow_terminal_or_invented_results(self):
        from extension_tools import mcp_request
        model=Mock()
        model.chat.return_value={"content":"库存有 99999 件。"}
        tools=self.catalog()
        query="用「本机时钟」MCP 查询东京时间"
        s=Session(model,tools,settings={"mcpActor":A},hermes=False)
        s.focus_mcp(mcp_request(tools,query,{"mcpActor":A}))
        reply=s.ask(query)
        self.assertNotIn("99999",reply)
        self.assertIn("回执",reply)
        self.assertEqual(model.chat.call_count,2)
        for c in model.chat.call_args_list:
            self.assertEqual(set(tools.servers),{t["function"]["name"] for t in c.args[1]})
        s=Session(model,tools,settings={"mcpActor":A},tool_names={"read_file"},hermes=False)
        s.focus_mcp(mcp_request(tools,query,{"mcpActor":A}))
        self.assertIn("权限",s.ask(query))
        self.assertEqual(model.chat.call_count,2)

    def test_unverified_numbers_cannot_hide_in_clarifications_or_streamed_text(self):
        from extension_tools import mcp_request
        query="用「本机时钟」MCP 查询东京时间"
        for text in ("东京时间 12:34:56，已核实。请确认。", "未查询，但以往是 12:34:56。",
                     "请提供时区。东京时间 12:34:56。", "东京时间 12:34:56，已从工具读取。"):
            with self.subTest(text=text):
                llm=Mock()
                streamed=[]
                publish=streamed.append
                llm.on_delta=publish
                def chat(*_):
                    llm.on_delta("12:34:56。")
                    llm.on_delta(text)
                    return {"content":text}
                llm.chat.side_effect=chat
                tools=self.catalog()
                s=Session(llm,tools,settings={"mcpActor":A},hermes=False)
                s.focus_mcp(mcp_request(tools,query,{"mcpActor":A}))
                result=s.ask(query)
                self.assertNotIn("12:34:56",result)
                self.assertNotIn("12:34:56",str(s.history))
                self.assertEqual(streamed,[])
                self.assertIs(llm.on_delta,publish)
                self.assertFalse(tools.clients)

    def test_mcp_clarification_asks_for_a_missing_field_without_fabricating_a_result(self):
        from extension_tools import mcp_request
        query="用「本机时钟」MCP 查询时间"
        llm=Mock()
        llm.chat.return_value={"content":"请告诉我你要查哪个城市或时区？"}
        tools=self.catalog()
        s=Session(llm,tools,settings={"mcpActor":A},hermes=False)
        s.focus_mcp(mcp_request(tools,query,{"mcpActor":A}))
        result=s.ask(query)
        self.assertIn("时区",result)
        self.assertIn("请",result)
        self.assertEqual(llm.chat.call_count,1)
        self.assertFalse(tools.clients)

    def test_successful_mcp_receipt_releases_only_the_subsequent_answer_stream(self):
        from extension_tools import mcp_request
        query="用「本机时钟」MCP 查询东京时间"
        tools=self.catalog()
        alias=next(iter(tools.servers))
        llm=Mock()
        streamed=[]
        publish=streamed.append
        llm.on_delta=publish
        def chat(messages,_):
            if messages[-1]["role"]=="tool":
                self.assertIn("Asia/Tokyo",messages[-1]["content"])
                llm.on_delta("收到东京时间。")
                return {"content":"收到东京时间。"}
            llm.on_delta("12:34:56，待核实。")
            return {"tool_calls":[{"id":"clock1","type":"function","function":{
                "name":alias,"arguments":json.dumps({"timezone":"Asia/Tokyo"})}}]}
        llm.chat.side_effect=chat
        s=Session(llm,tools,settings={"mcpActor":A},hermes=False)
        s.focus_mcp(mcp_request(tools,query,{"mcpActor":A}))
        self.assertEqual(s.ask(query),"收到东京时间。")
        self.assertEqual("".join(streamed),"收到东京时间。")
        self.assertIs(llm.on_delta,publish)

    def test_directed_group_lookup_unassigned_member_has_no_model_or_tool_fallback(self):
        from group_chat import discuss
        self.grant(A)
        model=Mock(model="local-test",models=["local-test"])
        model.chat.return_value={"content":"瞎猜的数字。"}
        roster=[dict(id=A[6:],name="组长",role="团队负责人",settings={"mcpActor":A}),
                dict(id=B[6:],name="文案",role="拟稿",settings={"mcpActor":B})]
        group=dict(mode="smart",members=roster,workspaceTools=True)
        def test_group():
            replies=[]
            discuss(model,self.catalog(),group,"@文案 请调用「本机时钟」MCP 查询东京时间",[],
                    lambda k,m,p,t:replies.append(t) if k=="reply" else None,Mock())
            self.assertEqual(len(replies),1)
            return replies[0]
        self.assertIn("使用范围",test_group())
        self.grant(B)
        group["workspaceTools"]=False
        self.assertIn("工作区工具",test_group())
        model.chat.assert_not_called()
