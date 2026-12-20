import json
import os
import queue
import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from chat_tools import addresses_groups, chat_bindings, run_chat_action
from desktop.bridge import run_request
from local_tools import Tools

DIRECTORY = {"groups": [{"id": "studio", "title": "协作小组", "members": ["主持人", "工程师"]}],
             "agents": [{"key": name, "name": name, "source": "内置成员"} for name in ("主持人", "工程师", "评审员")],
             "sourceGroup": "studio"}


class NativeChatActions(unittest.TestCase):
    def desktop_turn(self, workspace, prompt, respond, *, allow=True, updated_directory=None, **fields):
        decisions = queue.Queue()
        events = []
        model = Mock(model="local-test")
        model.chat.side_effect = respond

        def emit(kind, **payload):
            events.append((kind, payload))
            if kind == "approval":
                self.assertEqual(payload["name"], "chatGroup")
                decisions.put({"op": "decision", "id": payload["id"], "allow": allow, "chatDirectory": updated_directory,
                               "message": "Mac 已保存本次群操作" if allow else "已取消"})

        with tempfile.TemporaryDirectory() as support, patch.dict(os.environ, {"LOCAL_AGENT_SUPPORT_DIR": support}), \
                patch("desktop.bridge.LocalModel", return_value=model), patch("desktop.bridge.threading.Thread.start"), \
                patch("desktop.bridge.queue.Queue", return_value=decisions), patch("desktop.bridge.emit", side_effect=emit):
            run_request(dict(op="run", workspace=workspace, prompt=prompt, chatDirectory=DIRECTORY, **fields))
        return events

    def test_group_creation_can_read_the_spec_and_use_the_speakers_discussion(self):
        team = {"mode": "smart", "workspaceTools": True, "executor": "b",
                "members": [{"id": "h", "name": "主持人", "role": "主持"}, {"id": "b", "name": "工程师", "role": "设计"}],
                "context": ["群约定丙"], "memberContext": {"b": ["授权给工程师的项目记录丁"], "h": ["主持人私有记录戊"]}}

        def reply(messages, schemas):
            if messages[-1]["role"] == "tool":
                self.assertIn("文档指标乙", messages[-1]["content"])
                return {"tool_calls": [{"function": {"name": "create_group_chat", "arguments": {
                    "group": "产品设计", "members": ["主持人", "工程师"], "message": "讨论决定甲，文档指标乙"}}}]}
            data = json.dumps(messages, ensure_ascii=False)
            for fact in ("讨论决定甲", "群约定丙", "授权给工程师的项目记录丁"):
                self.assertIn(fact, data)
            self.assertNotIn("主持人私有记录戊", data)
            self.assertNotIn("不相关私聊", data)
            self.assertIn("read_file", [s["function"]["name"] for s in schemas])
            return {"tool_calls": [{"function": {"name": "read_file", "arguments": {"path": "需求.md"}}}]}

        with tempfile.TemporaryDirectory() as work:
            Path(work, "需求.md").write_text("文档指标乙")
            events = self.desktop_turn(work, "@工程师 读取需求.md，结合之前的约定建产品设计群，邀请主持人和工程师，把摘要发到群里",
                reply, group=team, groupHistory=[{"speaker": "我", "text": "讨论决定甲"}],
                history=[{"role": "user", "content": "不相关私聊"}, {"role": "assistant", "content": "收到"}])
        proposals = [e for k, e in events if k == "approval"]
        self.assertEqual([(e["member"], json.loads(e["command"])["kind"]) for e in proposals], [("b", "create")])
        self.assertTrue(any(k == "tool" and e["name"] == "read_file" and e["ok"] for k, e in events))

    def test_empty_workspace_private_followup_keeps_authorized_history(self):
        def reply(messages, schemas):
            data = json.dumps(messages, ensure_ascii=False)
            for fact in ("群名用纸飞机", "私聊约定己"):
                self.assertIn(fact, data)
            self.assertNotIn("另一群的讨论", data)
            return {"tool_calls": [{"function": {"name": "create_group_chat", "arguments": {"group": "纸飞机"}}}]}

        with tempfile.TemporaryDirectory() as work:
            events = self.desktop_turn(work, "按约定的名称建群", reply, history=[
                {"role": "user", "content": "群名用纸飞机"}, {"role": "assistant", "content": "记下了"}],
                context=["私聊约定己"], groupHistory=[{"speaker": "我", "text": "另一群的讨论"}])
            self.assertEqual(list(Path(work).iterdir()), [])
        self.assertEqual(events[-1], ("answer", {"text": "Mac 已保存本次群操作"}))

    def test_group_assignments_can_invite_and_continue_from_the_actual_receipt(self):
        roster = [{"id": "h", "name": "主持人", "role": "主持"}, {"id": "b", "name": "工程师", "role": "设计"}]
        prompt = "@工程师 先整理讨论内容，把评审员拉进来；@主持人 核对执行结果"
        for allow in (True, False):
            with self.subTest(allow=allow), tempfile.TemporaryDirectory() as work:
                receipt = "Mac 已保存本次群操作" if allow else "已取消"
                def reply(messages, schemas):
                    if messages[-1]["role"] == "tool":
                        members = json.loads(messages[-1]["content"])["groups"][0]["members"]
                        self.assertEqual("评审员" in members, allow)
                        return {"content": "已核对回执"}
                    context = json.loads(messages[-1]["content"])["参考记录"]
                    offered = {s["function"]["name"] for s in schemas}
                    if not context["本轮已发表的消息"]:
                        self.assertIn("邀请约定甲", str(context["之前的群聊"]))
                        self.assertIn("invite_group_members", offered)
                        self.assertNotIn("list_files", offered)
                        return {"tool_calls": [{"function": {"name": "invite_group_members", "arguments": {
                            "group": "协作小组", "members": ["评审员"]}}}]}
                    self.assertIn(receipt, str(context["本轮已发表的消息"]))
                    self.assertNotIn("invite_group_members", offered)
                    return {"tool_calls": [{"function": {"name": "list_chat_directory", "arguments": {}}}]}
                updated = {**DIRECTORY, "groups": [{**DIRECTORY["groups"][0], "members": ["主持人", "工程师", "评审员"]}]}
                events = self.desktop_turn(work, prompt, reply, allow=allow,
                    group={"mode": "smart", "workspaceTools": False, "members": roster},
                    updated_directory=updated,
                    groupHistory=[{"speaker": "我", "text": "邀请约定甲"}])
                self.assertEqual([e["member"] for k, e in events if k == "approval"], ["b"])
                self.assertEqual([e["text"] for k, e in events if k == "reply"],
                                 ["已核对回执"] if allow else ["已取消", "已核对回执"])

    def test_transient_empty_reply_after_directory_read_reuses_the_receipt(self):
        responses = iter([{"tool_calls": [{"function": {"name": "list_chat_directory", "arguments": {}}}]},
                          {"content": ""}, {"content": "可邀请工程师和评审员。"}])
        with tempfile.TemporaryDirectory() as work:
            events = self.desktop_turn(work, "请列出协作小组可邀请的成员", lambda messages, schemas: next(responses))
        self.assertEqual([e["name"] for k, e in events if k == "tool"], ["list_chat_directory"])
        self.assertEqual(events[-1], ("answer", {"text": "可邀请工程师和评审员。"}))

    def test_destination_and_history_do_not_trigger_the_wrong_application(self):
        for p in ("创建群聊「晨会」", "把工程师拉进协作小组", "在群里发消息：用微信联系"):
            self.assertTrue(addresses_groups(p, DIRECTORY), p)
        for p in ("在微信群里发消息：你好", "总结下群里刚才说了什么", "大家说说怎样让群聊更自然", "请群成员一起讨论上线排期", "帮我实现群聊发消息功能", "读一下项目文件"):
            self.assertFalse(addresses_groups(p, DIRECTORY), p)

    def test_negative_group_clause_does_not_steal_a_private_handoff(self):
        for p in ("请同部门的同事来接力，不用建群。先核算再拟稿。",
                  "不要创建新群聊，交给同部门的文案整理", "无需拉群，直接私聊复核员",
                  "问问同事，不要在群里发消息", "请同事处理，无需新建群聊"):
            self.assertFalse(addresses_groups(p,DIRECTORY),p)
        self.assertTrue(addresses_groups("不用建群，在协作小组发消息：你好",DIRECTORY))
        self.assertTrue(addresses_groups("别只给方案，建个群",DIRECTORY))

    def test_tools_off_and_read_only_cannot_publish_even_an_exact_instruction(self):
        for mode in ("off", "readOnly"):
            propose = Mock()
            result, applied = run_chat_action(None, None, "在群里发消息：你好", DIRECTORY, propose,
                                              {"tools": mode}, literal_post=("", "你好"))
            self.assertFalse(applied)
            self.assertIn("编队", result)
            propose.assert_not_called()

    def test_one_transaction_for_create_roster_and_first_message(self):
        with tempfile.TemporaryDirectory() as work:
            tools = Tools(work, lambda _: False)
            for allow in (True, False):
                model = Mock()
                args = {"group": "晨会", "members": ["主持人", "工程师"], "message": "九点见"}
                model.chat.return_value = {"tool_calls": [{"id": "1", "function": {
                    "name": "create_group_chat", "arguments": json.dumps(args)}}]}
                propose = Mock(return_value={"allow": allow, "message": "Mac 已确认" if allow else "已取消"})
                text, committed = run_chat_action(model, tools, "建晨会群，拉上主持人和工程师，并发九点见", DIRECTORY, propose)
                self.assertEqual(committed, allow)
                self.assertEqual(text, propose.return_value["message"])
                propose.assert_called_once_with({"kind": "create", **args})
                offered = {f["function"]["name"] for f in model.chat.call_args.args[1]}
                self.assertNotIn("run_command", offered)
                self.assertIn("invite_group_members", offered)

    def test_exact_named_create_and_invite_go_straight_to_native_preview(self):
        cases = [
            ("创建一个叫「晨会」的群，邀请主持人和工程师。", {"kind": "create", "group": "晨会", "members": ["主持人", "工程师"]}),
            ("邀请评审员加入「协作小组」。", {"kind": "invite", "group": "协作小组", "members": ["评审员"]}),
        ]
        with tempfile.TemporaryDirectory() as work:
            for prompt, command in cases:
                with self.subTest(prompt=prompt):
                    events = self.desktop_turn(work, prompt, AssertionError("明确的请求仍然依赖模型猜测"))
                    self.assertEqual([json.loads(e["command"]) for k, e in events if k == "approval"], [command])

    def test_unverified_model_claim_is_corrected_and_only_a_host_receipt_confirms_success(self):
        prompt = "根据前面商定的人选创建产品群，邀请合适的成员"
        claim = {"content": "评审员已成功加入群。"}
        with tempfile.TemporaryDirectory() as work:
            model, propose = Mock(), Mock(return_value={"allow": True, "message": "Mac 已确认"})
            model.chat.side_effect = [claim, {"tool_calls": [{"function": {"name": "create_group_chat",
                                      "arguments": {"group": "产品群", "members": ["工程师", "评审员"]}}}]}]
            self.assertEqual(run_chat_action(model, Tools(work, lambda _: False), prompt, DIRECTORY, propose), ("Mac 已确认", True))
            propose.assert_called_once()
            model.chat.side_effect = None
            model.chat.return_value = claim
            propose.reset_mock()
            answer, committed = run_chat_action(model, Tools(work, lambda _: False), prompt, DIRECTORY, propose)
            self.assertFalse(committed)
            self.assertNotIn("已成功加入", answer)
            self.assertIn("没有", answer)
            propose.assert_not_called()

    def test_advice_does_not_offer_write_tools(self):
        with tempfile.TemporaryDirectory() as work:
            model, propose = Mock(), Mock()
            model.chat.return_value = {"content": "可以选择群成员。"}
            run_chat_action(model, Tools(work, lambda _: False), "如何创建一个群聊？", DIRECTORY, propose)
            self.assertEqual([f["function"]["name"] for f in model.chat.call_args.args[1]], ["list_chat_directory"])
            propose.assert_not_called()

    def test_action_requests_and_advice_can_address_members_by_name(self):
        from group_chat import read_only_request
        for prompt in ("不要只给我方案，请直接建群并邀请工程师。", "设计师和工程师加入产品群",
                       "如果没有需求文档，就创建一个产品群", "不要只给方案，先整理讨论内容，再建群"):
            with self.subTest(prompt=prompt):
                self.assertIn("invite_group_members", chat_bindings(DIRECTORY, Mock(), prompt))
                self.assertFalse(read_only_request(prompt))
        for prompt in ("@工程师 如何创建群聊？", "只给建群方案，不要实际建群", "不要只给建议，也不要创建群聊",
                       "如果有人让我建群，我该怎么做？"):
            with self.subTest(prompt=prompt):
                self.assertEqual(list(chat_bindings(DIRECTORY, Mock(), prompt)), ["list_chat_directory"])

    def test_local_only_discussion_uses_local_model_for_a_compatible_api_member(self):
        with tempfile.TemporaryDirectory() as work, patch("model_providers.CompatibleModel", side_effect=AssertionError("访问了外部服务")):
            events = self.desktop_turn(work, "@工程师 整理讨论内容，再建一个产品群", lambda messages, schemas: {"content": "收到"}, group={
                "mode": "smart", "rules": {"localOnly": True}, "members": [
                    {"id": "h", "name": "主持人", "role": "主持"},
                    {"id": "b", "name": "工程师", "role": "设计", "settings": {"provider": "compatible", "model": "remote"}}]})
            self.assertEqual(events[-1][0], "done")

    def test_smart_group_binds_one_speaker_and_keeps_mentions_in_message_body(self):
        group = {"mode": "smart", "members": [{"id": "host", "name": "主持人", "role": "主持"},
                 {"id": "worker", "name": "工程师", "role": "设计"}]}
        with tempfile.TemporaryDirectory() as work:
            for prompt, expected in (("在群里发消息：@新同事 欢迎", "host"), ("@工程师 在群里发消息：你好", "worker")):
                with patch("desktop.bridge.LocalModel", return_value=Mock(model="test")), patch("desktop.bridge.threading.Thread.start"), \
                     patch("desktop.bridge.run_chat_action", return_value=("已完成", True)), patch("desktop.bridge.emit") as event:
                    run_request(dict(op="run", workspace=work, prompt=prompt, group=group, chatDirectory=DIRECTORY))
                self.assertEqual([c.args[0] for c in event.call_args_list], ["model", "speaking", "done"])
                self.assertEqual(event.call_args_list[1].kwargs["member"], expected)

    def test_window_actions_require_a_current_observation(self):
        with tempfile.TemporaryDirectory() as work, patch("local_tools.app_status", return_value={"running": True, "bundle_id":"local.qa.Target"}):
            tools = Tools(work, lambda _: False)
            reply = tools.call("mac_ui", {"app":"local.qa.Target", "action":"press", "element":"invented"})
            self.assertFalse(reply["ok"])
            self.assertFalse(tools.call("mac_ui", {"app":"Shadowrocket", "action":"inspect"})["ok"])

    def test_native_window_actions_use_current_observation_and_consume_it(self):
        bundle = "com.apple.TextEdit"
        with tempfile.TemporaryDirectory() as work, patch("local_tools.app_status", return_value={"running": True, "bundle_id": bundle}):
            tools = Tools(work, lambda _: self.fail("desktop control must use the host"))
            observed = {"window": "测试文稿", "windowID": "w1",
                        "elements": [{"id": "field", "label": "正文", "role": "AXTextArea", "actions": ["insert_text"]}]}
            tools.ui_transport = Mock(side_effect=[observed, {"performed": "insert_text"}, observed,
                                                   {"code": "stale_window", "error": "窗口已切换"}])
            def call(action, **args):
                return tools.call("mac_ui", {"app": bundle, "action": action, **args})
            self.assertTrue(call("inspect")["ok"])
            self.assertTrue(call("insert_text", element="field", text="正文")["ok"])
            command, preview = tools.ui_transport.call_args.args
            self.assertEqual((command["app"], command["windowID"], command["element"]), (bundle, "w1", "field"))
            self.assertIn("正文", preview)
            self.assertFalse(call("key", key="cmd+s")["ok"])
            self.assertTrue(call("inspect")["ok"])
            self.assertEqual(call("key", key="cmd+s")["code"], "stale_window")
            self.assertFalse(call("key", key="cmd+s")["ok"])

    def test_native_menu_and_os_denial_are_reported_to_the_agent(self):
        with tempfile.TemporaryDirectory() as work, patch("local_tools.app_status", return_value={"running": True, "bundle_id": "com.apple.TextEdit"}):
            tools = Tools(work, lambda _: False)
            tools.ui_transport = Mock(side_effect=[
                {"window": "文稿", "windowID": "window", "elements": [{"id": "save", "label": "存储", "role": "AXMenuItem", "actions": ["press"]}]},
                {"code": "approval_denied", "error": "已取消"}, {"code": "accessibility_denied", "error": "需要系统授权"}])
            self.assertTrue(tools.call("mac_ui", {"app": "TextEdit", "action": "menus", "menu": "文件"})["ok"])
            self.assertEqual(tools.call("mac_ui", {"app": "TextEdit", "action": "press", "element": "save"})["code"], "approval_denied")
            self.assertEqual(tools.ui_transport.call_args.args[0]["menu"], "文件")
            self.assertEqual(tools.call("mac_ui", {"app": "TextEdit", "action": "inspect"})["code"], "accessibility_denied")
