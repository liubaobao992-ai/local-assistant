import json
import os
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import Mock, patch

from agent import LocalModel, Session
from desktop.bridge import run_request
from extension_tools import ExtensionTools
from local_tools import Tools
from routine_tasks import identity
from squad_delegate import BUILTINS, NAME, SquadDelegate


def call(tool, **args):
    return {"function": {"name": tool, "arguments": args}}


def group(**overrides):
    return {**dict(id="design", title="架构小组", members=list(BUILTINS), workspaceTools=True), **overrides}


class FakeModel:
    model = "qwen"
    models = ["qwen", "local-two"]
    on_usage = None

    def __init__(self, respond):
        self.respond = respond

    def chat(self, messages, schemas):
        result = self.respond(json.loads(messages[1]["content"]), messages, {s["function"]["name"] for s in schemas})
        self.on_usage(dict(prompt_tokens=12, completion_tokens=4))
        return result


class SquadDelegationTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.work = Path(temp.name).resolve()
        self.ready = threading.Event()
        self.ready.set()
        self.events, self.usage = [], []
        self.tools = ExtensionTools(self.work, lambda _: False, lambda *_: False, isolated=True)
        self.addCleanup(self.tools.close)

    def emit(self, kind, **fields):
        self.events.append((kind, fields))

    def delegate(self, respond, *, directory=None, prompt="请团队会诊", parent=None, cloud=False):
        return SquadDelegate(parent or Session(None, self.tools), FakeModel(respond), directory or {}, prompt,
                             self.ready, self.emit, lambda data, member: self.usage.append((member, data)), cloud=cloud)

    def bridge(self, respond, **extras):
        def request(model, path, payload=None):
            if path == "models":
                return {"data": [{"id": name} for name in FakeModel.models]}
            return {"choices": [{"message": respond(payload)}],
                    "usage": {"prompt_tokens": 10, "completion_tokens": 3}}

        args = {"op": "run", "prompt": "请专家会诊，评审迁移方案", "workspace": str(self.work),
                "squadDirectory": {}, **extras}
        # Stub only the stdin reader, leaving real worker threads operational.
        with patch.object(LocalModel, "request", request), patch("desktop.bridge.emit", self.emit), \
                patch("desktop.bridge.threading", Event=threading.Event, Thread=Mock()), \
                patch.dict(os.environ, {"LOCAL_AGENT_SUPPORT_DIR": str(self.work / "support")}):
            run_request(args)

    def test_bridge_debate_runs_two_isolated_parallel_rounds_then_host_and_returns_receipt(self):
        barrier = threading.Barrier(2, timeout=3)
        receipt = []

        def respond(payload):
            messages = payload["messages"]
            if messages[-1]["role"] == "tool":
                receipt.append(json.loads(messages[-1]["content"]))
                return {"content": "主 Agent 的回答"}
            if messages[-1]["content"].startswith("请专家"):
                tools = {s["function"]["name"] for s in payload["tools"]}
                self.assertIn(NAME, tools)
                self.assertIn("简单问答", messages[0]["content"])
                return {"tool_calls": [call(NAME, goal="数据库迁移方案")]}
            self.assertNotIn("私聊秘密", str(messages))
            self.assertNotIn("tools", payload)
            self.assertEqual(len(messages), 2)
            data = json.loads(messages[-1]["content"])
            phase = data["phase"]
            prior = data["opinions"]
            self.assertEqual(len(prior), {"thesis": 0, "critique": 2, "consensus": 4}[phase])
            if phase == "critique":
                self.assertEqual({o["phase"] for o in prior}, {"thesis"})
                self.assertEqual({o["member"] for o in prior}, {"数据库专家", "评审员"})
            if phase != "consensus":
                barrier.wait()
            return {"content": phase + data["member"]}

        specialist = dict(id="database", name="数据库专家", role="数据库迁移", portraitIndex=8, builtin=False)
        self.bridge(respond, contact=dict(name="助理", role="规划", settings={"tools": "readOnly"}),
                    squadDirectory={"specialists": [specialist, *BUILTINS]}, context=["私聊秘密"],
                    history=[dict(role="user", content="私聊秘密"), dict(role="assistant", content="收到")])
        self.assertEqual([r["consensus"] for r in receipt], ["consensus主持人"])
        self.assertEqual(set(receipt[0]), {"ok", "mode", "squad", "consensus", "opinions"})
        self.assertEqual(set(receipt[0]["opinions"][0]), {"member", "role", "phase", "summary"})
        records = [(k, e) for k, e in self.events if k.startswith("squad")]
        self.assertEqual([k for k, _ in records], ["squadStart"] + ["squadReply"] * 5 + ["squadDone"])
        self.assertEqual(len({e["id"] for _, e in records}), 1)
        self.assertEqual([e["phase"] for _, e in records[:-1]],
                         ["debate", "thesis", "thesis", "critique", "critique", "consensus"])
        self.assertEqual(records[0][1]["detail"], "数据库迁移方案")
        expert = next(e for _, e in records if e.get("member") == "数据库专家")
        self.assertEqual(expert["label"], "数据库迁移")
        self.assertEqual(expert["code"], "8")
        self.assertTrue(records[-1][1]["ok"])
        usage = [fields for kind, fields in self.events if kind == "usage"]
        self.assertEqual(len(usage), 7)
        self.assertEqual(sum(row["outputTokens"] for row in usage), 21)
        self.assertEqual({row["member"] for row in usage}, {"host", "database", "reviewer", None})
        self.assertEqual(self.events[-1], ("answer", {"text": "主 Agent 的回答"}))

    def test_smart_host_selects_only_the_requested_expert_from_the_named_group(self):
        phases = []

        def respond(data, messages, names):
            self.assertFalse(names)
            phases.append((data["member"], data["phase"]))
            if data["phase"] == "plan":
                return {"content": '{"steps":[{"name":"评审员","task":"复核边界条件"}]}'}
            if data["phase"] == "thesis":
                self.assertEqual(data["assignment"], "复核边界条件")
                return {"content": "缺少异常路径"}
            self.assertEqual(data["opinions"][0]["summary"], "缺少异常路径")
            return {"content": "建议补充测试"}

        result = self.delegate(respond, directory={"squads": [group()]})(
            dict(goal="评审接口", mode="smart", squad="架构小组"))
        self.assertTrue(result["ok"], result)
        self.assertEqual(phases, [("主持人", "plan"), ("评审员", "thesis"), ("主持人", "consensus")])
        self.assertEqual([x for x, _ in self.events], ["squadStart", "squadReply", "squadReply", "squadDone"])
        self.assertEqual(len(self.usage), 3)

    def test_fast_second_expert_publishes_before_the_slow_first_expert_finishes(self):
        published = threading.Event()

        def emit(kind, **fields):
            self.emit(kind, **fields)
            if kind == "squadReply" and fields["member"] == "评审员":
                published.set()

        def respond(data, messages, names):
            if data["phase"] == "thesis" and data["member"] == "工程师":
                self.assertTrue(published.wait(2))
            return {"content": "发言"}

        delegate = self.delegate(respond)
        delegate.emit = emit
        result = delegate(dict(goal="对比两种方案"))
        self.assertTrue(result["ok"], result)
        self.assertEqual([e["member"] for k, e in self.events if k == "squadReply"][:2], ["评审员", "工程师"])

    def test_parallel_research_real_reads_both_folder_policies_and_rejected_tool_calls(self):
        for folder in ("main", "main/common", "child"):
            (self.work / folder).mkdir()
            (self.work / folder / "spec.txt").write_text(folder)
        self.tools.skills["sample"] = {"id": "sample"}
        self.tools.definitions["read_material"] = {}
        self.tools.loadable_rules["sample"] = {}
        parent = Session(None, self.tools, tool_names={"read_file", "write_file", "run_command", "list_files"},
                         settings={"capabilities": {"folders": [str(self.work / "main")]}})
        self.assertIn("load_skill", parent.tool_names)
        access = {"folders": [str(self.work / "main/common"), str(self.work / "child")], "denied": ["list_files"]}
        members = [{**m, "settings": {"capabilities": access}} for m in BUILTINS]
        barrier = threading.Barrier(2, timeout=3)

        def respond(data, messages, names):
            if data["phase"] == "consensus":
                self.assertFalse(names)
                return {"content": "已核查"}
            self.assertEqual(names, {"read_file"})
            if messages[-1]["role"] == "tool":
                receipts = [json.loads(m["content"]) for m in messages if m["role"] == "tool"]
                self.assertEqual(receipts[0]["text"], "main/common")
                self.assertFalse(any(r["ok"] for r in receipts[1:]))
                self.assertEqual({r["code"] for r in receipts[3:]}, {"unavailable_tool"})
                return {"content": "只读核查完成"}
            barrier.wait()
            return {"tool_calls": [
                call("read_file", path=p + "/spec.txt") for p in ("main/common", "main", "child")
            ] + [call("write_file", path="intrusion", content="bad"), call("run_command", argv=["pwd"]),
                 call("load_skill", name="sample"), call("read_material"), call("search_library"),
                 call("send_group_message"), call("mac_ui"), call(NAME, goal="再次会诊")]}

        consult = self.delegate(respond, parent=parent, directory={"squads": [group(members=members)]})
        with patch.object(Tools, "run_command", side_effect=AssertionError("越权执行")):
            result = consult(dict(goal="查文件", mode="parallel_research", squad="design"))
        self.assertTrue(result["ok"], result)
        self.assertFalse((self.work / "intrusion").exists())
        self.assertEqual([op["phase"] for op in result["opinions"]], ["research", "research"])
        self.assertEqual(len(self.usage), 5)
        self.assertEqual(consult.count, 1)

    def test_no_read_permissions_if_pure_discussion_or_disabled(self):
        def respond(data, messages, names):
            self.assertFalse(names)
            return {"content": "不做文件操作"}

        disabled = [{**m, "settings": {"tools": "off"}} for m in BUILTINS]
        for prompt, goal, squad, parent_names in [
                ("仅讨论，不要读文件", "分析", group(), None), ("讨论", "不能使用任何工具", group(), None),
                ("调研", "分析", group(workspaceTools=False), None), ("调研", "分析", group(members=disabled), None),
                ("调研", "分析", group(), {"write_file"})]:
            with self.subTest(prompt=prompt, goal=goal, squad=squad):
                consult = self.delegate(respond, prompt=prompt, parent=Session(None, self.tools, tool_names=parent_names),
                                        directory={"squads": [squad]})
                result = consult(dict(goal=goal, squad="design", mode="parallel_research"))
                self.assertTrue(result["ok"], result)

    def test_chinese_and_english_discussion_restrictions_survive_goal_rephrasing(self):
        for instruction in ("不要读取任何本地文件", "请勿调用任何工具", "不看文件", "禁止任何工具", "不要读写文件",
                            "只分析，不用任何工具", "不允许读文件", "只做文字讨论", "仅基于当前对话分析",
                            "Discussion only", "Just discuss this", "No tools", "NO TOOL CALLS",
                            "Please don't use any tools", "Do not read local files", "Without accessing the workspace",
                            "Don’t open any files", "Please avoid using external tools"):
            with self.subTest(instruction=instruction):
                def respond(data, messages, names):
                    self.assertFalse(names)
                    return {"content": "仅依据对话"}

                consult = self.delegate(respond, prompt=instruction)
                result = consult(dict(goal="分析架构", mode="parallel_research"))
                self.assertTrue(result["ok"], result)

    def test_write_prohibitions_preserve_permitted_research_reads(self):
        for instruction in ("只读文件，禁止写入", "不允许修改或删除文件", "允许读取，请勿编辑工作区",
                            "Read only, no file writes", "Do not write files", "Don't use write tools",
                            "No changes to the workspace", "Inspect files without modifying anything"):
            with self.subTest(instruction=instruction):
                def respond(data, messages, names):
                    if data["phase"] == "research":
                        self.assertEqual(names, {"list_files", "read_file", "search_text"})
                    return {"content": "允许取证"}

                result = self.delegate(respond)(dict(goal=instruction, mode="parallel_research"))
                self.assertTrue(result["ok"], result)

    def test_directory_listing_and_search_enforce_main_restrictions_and_tool_traces_balance(self):
        allowed = self.work / "allowed"
        allowed.mkdir()
        (allowed / "data.txt").write_text("example")
        (self.work / "secret.txt").write_text("example")

        def respond(payload):
            messages = payload["messages"]
            if messages[-1]["content"].startswith("请专家"):
                return {"tool_calls": [call(NAME, goal="查 example", mode="parallel_research")]}
            if messages[-1]["role"] == "tool":
                results = [json.loads(m["content"]) for m in messages if m["role"] == "tool"]
                if len(results) == 1:
                    self.assertTrue(results[0]["ok"], results)
                    return {"content": "收到会诊结论"}
                self.assertEqual([r["ok"] for r in results], [False, False, True, True, False])
                self.assertEqual(results[2]["entries"], [{"name": "data.txt", "kind": "file"}])
                self.assertEqual([m["path"] for m in results[3]["matches"]], ["allowed/data.txt"])
                self.assertNotIn("secret.txt", str(results))
                return {"content": "已核实"}
            if json.loads(messages[-1]["content"])["phase"] == "consensus":
                return {"content": "核实结论"}
            self.assertEqual({s["function"]["name"] for s in payload["tools"]}, {"list_files", "search_text"})
            return {"tool_calls": [call("list_files"), call("search_text", query="example"),
                                   call("list_files", path="allowed"), call("search_text", query="example", path="allowed"),
                                   call("read_file", path="allowed/data.txt")]}

        self.bridge(respond, settings={"capabilities": {"folders": [str(allowed)], "denied": ["read_file"]}})
        starts = [e["name"] for k, e in self.events if k == "toolStart"]
        ends = [e["name"] for k, e in self.events if k == "tool"]
        self.assertEqual(sorted(starts), sorted(ends))
        self.assertEqual(len(starts), 8)
        self.assertEqual(self.events[-1][1]["text"], "收到会诊结论")

    def test_six_calls_include_tool_continuations_and_budget_resets_for_second_consult(self):
        def read_again(data, messages, names):
            return {"tool_calls": [call("list_files", path=".")]}

        consult = self.delegate(read_again)
        for i in (1, 2):
            result = consult(dict(goal="核查清单", mode="parallel_research"))
            self.assertEqual(result["code"], "squad_call_limit")
            self.assertIn("6", result["error"])
            self.assertEqual(len(self.usage), i * 6)
            self.assertEqual(self.events[-1][0], "squadDone")
            self.assertFalse(self.events[-1][1]["ok"])
        third = consult(dict(goal="第三次"))
        self.assertEqual(third["code"], "squad_turn_limit")
        self.assertIn("2", third["error"])
        self.assertEqual(len([k for k, _ in self.events if k == "squadStart"]), 2)
        self.assertEqual(len(self.usage), 12)

    def test_individual_turn_budgets_follow_personal_agents_but_not_unrelated_template_ids(self):
        def respond(data, messages, names):
            if data["phase"] == "plan":
                return {"content": '{"steps":[{"name":"工程师","task":"分析"}]}'}
            return {"content": "结论"}

        for personal, same_group in [(True, False), (False, True), (False, False)]:
            with self.subTest(personal=personal, same_group=same_group):
                key = "2FE0068F-563B-4A5A-94D7-C9F0EBC30610" if personal else "host"
                host = dict(BUILTINS[0], id=key, builtin=not personal, settings={"budget": {"maxCalls": 2}})
                squads = [group(id=s, members=[host, *BUILTINS[1:]]) for s in ("a", "b")]
                delegate = self.delegate(respond, directory={"specialists": [host], "squads": squads})
                first = delegate(dict(goal="分析", mode="smart", squad="a"))
                second = delegate(dict(goal="复核", mode="smart", squad="a" if same_group else "b"))
                self.assertTrue(first["ok"], first)
                if personal or same_group:
                    self.assertFalse(second["ok"], second)
                    self.assertIn("调用上限", second["error"])
                else:
                    self.assertTrue(second["ok"], second)

    def test_argument_validation_depth_and_ambiguous_name_fail_without_inference(self):
        delegate = self.delegate(Mock(), directory={"squads": [group(), group(id="other")]})
        for args in ({}, {"goal": "  "}, {"goal": "x" * 801}, {"goal": 7}, {"goal": "x", "mode": "unsafe"},
                     {"goal": "x", "depth": 0}, {"goal": "x", "squad": "未知群"}, {"goal": "x", "squad": "架构小组"}):
            self.assertFalse(delegate(args)["ok"])
        delegate.parent.squad_depth = 1
        delegate.register()
        self.assertNotIn(NAME, delegate.parent.conversation_tools)
        self.assertEqual(delegate(dict(goal="嵌套"))["code"], "squad_depth_limit")
        self.assertFalse(self.events)
        self.assertFalse(self.usage)

    def test_rejected_call_reports_a_tool_error_without_an_unfinished_card(self):
        def respond(payload):
            if payload["messages"][-1]["role"] == "tool":
                return {"content": "请补充问题"}
            return {"tool_calls": [call(NAME, goal="  ")]}

        self.bridge(respond)
        self.assertFalse(any(k.startswith("squad") for k, _ in self.events))
        self.assertEqual([(e["name"], e["code"], e["ok"]) for k, e in self.events if k == "tool"],
                         [(NAME, "invalid_arguments", False)])

    def test_local_only_parent_and_target_force_local_provider_and_do_not_mutate_directory(self):
        members = [{**m, "settings": dict(provider=p, model="cloud-model")} for m, p in
                   zip(BUILTINS, ("codex", "openai", "compatible"))]
        for main in (True, False):
            directory = dict(localOnly=main, localSettings=dict(provider="local", model="local-two"),
                             squads=[group(members=members, localOnly=not main)])
            selected = []

            def respond(payload):
                selected.append(payload["model"])
                if len(selected) == 1:
                    return {"tool_calls": [call(NAME, goal="权衡架构", squad="design")]}
                return {"content": "本机意见"}

            with patch("model_providers.CodexModel") as codex, patch("model_providers.APIModel") as api, \
                    patch("model_providers.CompatibleModel") as compatible:
                self.bridge(respond, settings=dict(provider="openai", model="cloud-model") if main else None,
                            squadDirectory=directory)
                for cloud in (codex, api, compatible):
                    cloud.assert_not_called()
            self.assertEqual(selected[1:-1], ["local-two"] * 5)
            self.assertEqual(selected[0], "local-two" if main else "qwen")
            self.assertEqual(members[0]["settings"]["provider"], "codex")
        reject = self.delegate(Mock(), cloud=True, directory=directory)
        self.assertEqual(reject(dict(goal="讨论", squad="design"))["code"], "squad_local_only")
        self.assertEqual(reject.count, 0)

    def test_greeting_with_a_team_directory_never_starts_tools_or_a_consultation(self):
        def respond(payload):
            self.assertFalse(payload.get("tools"))
            return {"content": "你好！"}
        self.bridge(respond, prompt="你好", squadDirectory={"groups": [
            {"id": "design", "title": "架构小组", "members": ["主持人", "工程师"]}]})
        self.assertEqual([d["text"] for k, d in self.events if k == "answer"], ["你好！"])
        self.assertFalse(any(k.startswith("squad") for k, _ in self.events))

    def test_private_registration_and_skips(self):
        evidence = self.work / "review.txt"
        evidence.write_text("选定复核资料")
        routine = dict(id="test-routine-01", workspace=str(self.work), workspaceID=identity(self.work))
        worktree = dict(path=str(self.work), repository=str(self.work / "repo"),
                        gitDir=str(self.work / "common/worktrees/task"), commonDir=str(self.work / "common"))
        for fields, expected in [({}, True), ({"settings": {"tools": "off"}}, False),
                                 ({"settings": {"capabilities": {"denied": [NAME]}}}, False),
                                 ({"squadDirectory": None}, False),
                                 (dict(arenaContender=True, gitWorkspace=worktree), False),
                                 (dict(sopSteps=[dict(id="1", title="分析", instruction="总结")]), False),
                                 (dict(routine=routine, checkpointID="30bbf213-6990-48a9-ae9d-4f025703eeb1"), False),
                                 (dict(materialReview=True, attachments=[dict(path=str(evidence), userSelected=True)]), False),
                                 ({"group": group(mode="discussion")}, False)]:
            with self.subTest(fields=fields), patch("desktop.bridge.verify_worktree"):
                def respond(payload):
                    tools = {s["function"]["name"] for s in payload.get("tools", [])}
                    self.assertEqual(NAME in tools, expected)
                    return {"content": "直接回答"}
                # A greeting now takes the tool-free path. Exercise registration
                # with a substantive request and keep all the exclusion cases.
                self.bridge(respond, prompt="评估迁移方案的利弊", **fields)
        self.assertFalse(any(k.startswith("squad") for k, _ in self.events))

    def test_inviting_existing_group_to_consult_does_not_propose_a_membership_change(self):
        directory = {"groups": [{"id": "design", "title": "架构小组", "members": ["主持人", "工程师"]}]}

        def respond(payload):
            offered = {s["function"]["name"] for s in payload["tools"]}
            self.assertIn(NAME, offered)
            self.assertNotIn("invite_group_members", offered)
            self.assertNotIn("send_group_message", offered)
            return {"content": "先分析需求"}

        self.bridge(respond, prompt="邀请架构小组会诊迁移风险", chatDirectory=directory,
                    squadDirectory={"squads": [group()]})
        self.assertFalse(any(k == "approval" for k, _ in self.events))

    def test_pause_resume_error_and_interrupt_have_one_terminal_event(self):
        paused = threading.Event()

        def speak(data, messages, names):
            if data["phase"] == "thesis" and not paused.is_set():
                self.ready.clear()
                paused.set()
            return {"content": "继续"}

        result = []
        worker = threading.Thread(target=lambda: result.append(self.delegate(speak)({"goal": "暂停测试"})))
        worker.start()
        try:
            self.assertTrue(paused.wait(2))
            self.assertTrue(worker.is_alive())
            self.assertEqual([k for k, _ in self.events], ["squadStart"])
        finally:
            self.ready.set()
            worker.join(3)
        self.assertTrue(result[0]["ok"])
        for failure in (KeyboardInterrupt(), ValueError("模型错误")):
            self.events.clear()
            delegate = self.delegate(Mock(side_effect=failure))
            if isinstance(failure, KeyboardInterrupt):
                with self.assertRaises(KeyboardInterrupt):
                    delegate({"goal": "中断测试"})
            else:
                self.assertFalse(delegate({"goal": "错误测试"})["ok"])
            self.assertEqual([k for k, _ in self.events], ["squadStart", "squadDone"])
            self.assertFalse(self.events[-1][1]["ok"])


class DepartmentCollaborationTests(unittest.TestCase):
    def setUp(self):
        folder=tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.tools=ExtensionTools(folder.name,lambda *_:False,lambda *_:False,isolated=True)
        self.addCleanup(self.tools.close)
        self.peers = [dict(key=k,name=name,role="同事",department=dept) for k,name,dept in
                      (("one","我","运营"),("two","对外","营销"),("three","复核","运营"),("four","同事",""))]
    def build(self, prompt="请同事查一下", dept="运营", limited=False, denied=()):
        parent=Session(None,self.tools)
        ready=threading.Event()
        ready.set()
        directory=dict(selfKey="one",peers=self.peers,department=dept,departmentOnly=limited)
        delegate=SquadDelegate(parent,Mock(),directory,prompt,ready,Mock(),Mock())
        delegate.register(denied)
        return delegate

    def test_department_priority_and_independent_peer_switches(self):
        normal=self.build()
        self.assertEqual([p["key"] for p in normal.peers],["three","two","four"])
        self.assertIn(NAME,normal.parent.conversation_tools)
        self.assertIn("ask_agent",normal.parent.conversation_tools)
        self.assertIn("delegate_tasks",normal.parent.conversation_tools)
        disabled=self.build(limited=True,denied=["ask_agent"])
        self.assertFalse(disabled.parent.conversation_tools)
        forbidden=self.build(prompt="请不要联系其他同事，自己回答")
        self.assertFalse(forbidden.parent.conversation_tools)

    def test_only_department_blocks_cross_department_peer_task_and_squad(self):
        for test in (self.build(limited=True), self.build("请让同部门的同事来讨论"),
                     self.build("请我们部门帮我核算一下"),self.build("找部门里的同事帮我改稿")):
            self.assertEqual([p["name"] for p in test.peers],["复核"])
            self.assertNotIn(NAME,test.parent.conversation_tools)
            self.assertIn("ask_agent",test.parent.conversation_tools)
            self.assertNotIn("对外",test.parent.instructions)
            self.assertFalse(test.ask_peer(dict(agent="对外",question="看看这个问题"))["ok"])
            self.assertFalse(test.work(dict(tasks=[dict(agent="two",task="审校",depends_on=[])]))["ok"])
            self.assertEqual(test({"goal":"跨部门"})["code"],"department_only")
            test.local_model.chat.assert_not_called()

    def test_unassigned_and_quoted_text(self):
        empty=self.build("请同部门讨论一下",dept="")
        self.assertFalse(empty.parent.conversation_tools)
        self.assertIn("未设置部门",empty.parent.instructions)
        empty=self.build("请同部门讨论一下",dept="研发")
        self.assertFalse(empty.parent.conversation_tools)
        self.assertIn("没有可联系的同部门同事",empty.parent.instructions)
        self.assertEqual(len(self.build("解释一下「同部门」这个词").peers),3)
        self.assertEqual(len(self.build("请教同事",dept="").peers),3)

    def test_unnamed_department_request_needs_independent_receipts(self):
        self.peers.append(dict(key="five",name="文案",role="拟稿",department="运营"))
        d=self.build("请同部门的同事来接力，不用建群。先请一位同事算出合计，再请另一位同事拟稿。")
        verify=d.check_answer(None)
        instruction, fallback = verify("同事已完成接力，合计 41 件。")
        self.assertIn("delegate_tasks",instruction)
        self.assertIn("未收到",fallback)
        d.answers[1]={"agent":"复核","ok":True}
        self.assertIsNotNone(verify("同事已完成接力。"))
        d.answers[2]={"agent":"文案","ok":True}
        self.assertIsNone(verify("明早上架 41 件。"))
        self.assertIsNone(self.build("本部门指什么？").check_answer(None)("指自己的部门。"))

    def test_department_only_does_not_offer_chat_roster_or_group_actions(self):
        d=self.build("请同部门的同事来接力，不用建群。")
        session=Session(None,self.tools,conversation_tools={"list_chat_directory":("x",Mock()),"create_group_chat":("x",Mock())})
        d.parent=session
        d.register()
        self.assertNotIn("list_chat_directory",session.conversation_tools)
        self.assertNotIn("create_group_chat",session.conversation_tools)
        self.assertIn("ask_agent",session.conversation_tools)

    def test_final_copy_only_uses_the_verified_draft(self):
        d=self.build("请同部门的同事接力，只给我定稿，别发布。")
        text="各位同事，明早九点将上架 41 件展示品。"
        reply="定稿如下：\n\n**"+text+"**\n\n（核算：19 + 26 − 4 = 41 件；仅定稿，未发布）"
        self.assertEqual(d.final_text(reply),reply)
        d.work.result={"tasks":[dict(status="done",result=text)]}
        self.assertEqual(d.final_text(reply),text)
        d.work.result["tasks"].append(dict(status="failed",result="复核受阻"))
        self.assertEqual(d.final_text(reply),reply)

    def test_final_copy_omits_calculation_notes_but_preserves_review_warnings(self):
        d=self.build("请同部门同事接力，只给我定稿，别发布。")
        draft="各位同事：经核算，本次可上架展示品共41件，将于明早九点上架，请知悉。"
        d.work.result={"tasks":[dict(status="done",result="19 + 26 − 4 = 41"),
                                dict(status="done",result=draft)]}
        reply="定稿：\n\n**"+draft+"**\n\n"
        note="（可上架件数 41 = 19 + 26 − 4，已由同事核算确认；通知未发布。）"
        self.assertEqual(d.final_text(reply+note),draft)
        for warning in ("（复核发现件数不一致，不能发布。）","说明：时间还需确认。",
                        "（共 41 件，但日期有误，需要修正。）", "另有备选方案，请你选择。"):
            self.assertEqual(d.final_text(reply+warning),reply+warning)
        d.prompt="请同事接力，给出通知和核算过程。"
        self.assertEqual(d.final_text(reply+note),reply+note)


if __name__ == "__main__":
    unittest.main()
