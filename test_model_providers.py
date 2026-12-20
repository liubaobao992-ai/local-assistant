import json
import os
import unittest
from pathlib import Path
from unittest.mock import Mock, patch
from agent import AgentError, LocalModel, Session, profile_model
from desktop.bridge import resolved_settings, run_request
from model_providers import APIModel, CodexModel, CodexServer, _codex_command, change_key, openai_models


class CodexDiscovery(unittest.TestCase):
    bundled = Path("ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex")

    def resolve(self, *available):
        def which(name, *, path):
            return next((str(Path(d) / name) for d in path.split(os.pathsep)
                         if Path(d) / name in available), None)

        with patch("model_providers.shutil.which", side_effect=which):
            args, env = _codex_command()
        self.assertEqual(args[1:3], ["app-server", "--stdio"])
        self.assertNotIn("", env["PATH"].split(os.pathsep))
        self.assertNotIn(".", env["PATH"].split(os.pathsep))
        return Path(args[0])

    def test_chatgpt_bundle_wins_over_old_user_cli(self):
        local = Path.home() / ".local/bin/codex"
        system = Path("/Applications") / self.bundled
        personal = Path.home() / "Applications" / self.bundled
        self.assertEqual(self.resolve(local, system, personal), system)
        self.assertEqual(self.resolve(local, personal), personal)

    def test_standalone_cli_is_retained_as_fallback(self):
        local = Path.home() / ".local/bin/codex"
        self.assertEqual(self.resolve(local), local)
        with self.assertRaises(AgentError):
            self.resolve()

    def test_catalog_follows_picker_order_across_pages_without_a_static_allowlist(self):
        server = CodexServer()
        rows = [{"model":"test-model-" + str(i)} for i in range(8)]
        server.rpc = Mock(side_effect=[
            {"data":rows[:4] + [{"model":"internal", "hidden":True}], "nextCursor":"more"},
            {"data":rows[3:], "nextCursor":None},
        ])
        self.assertEqual(server.models(), [m["model"] for m in rows])
        self.assertEqual(server.rpc.call_args.args[1]["cursor"], "more")
        self.assertFalse(server.rpc.call_args.args[1]["includeHidden"])


class ModelProviders(unittest.TestCase):
    def setUp(self):
        self.base = Mock(models=["qwen"], model="qwen")
        self.input = [{"role":"system", "content":"角色"}, {"role":"user","content":"请求"}]

    def test_provider_is_explicit_and_inherits_without_overriding_local(self):
        self.assertEqual(resolved_settings({}, "gpt-x", "codex"), {"model":"gpt-x", "provider":"codex"})
        self.assertEqual(resolved_settings(None, "gpt-x", "codex", "high", 0.6, 8192),
                         {"model":"gpt-x", "provider":"codex", "effort":"high", "temperature":0.6, "maxTokens":8192})
        self.assertEqual(resolved_settings({"prompt":"x", "effort":"low", "temperature":0.2}, "gpt-x", "codex", "high", 0.6, 8192),
                         {"prompt":"x", "effort":"low", "temperature":0.2, "model":"gpt-x", "provider":"codex", "maxTokens":8192})
        self.assertEqual(resolved_settings({"provider":"local"}, "gpt-x", "openai"), {"provider":"local"})
        self.assertEqual(resolved_settings({"model":"qwen"}, "gpt-x", "openai"), {"model":"qwen"})
        for provider, expected in [("codex", CodexModel), ("openai", APIModel)]:
            m = profile_model(self.base, dict(model="gpt-x",provider=provider))
            self.assertIsInstance(m, expected)
            self.assertEqual(m.model, "gpt-x")
        for provider in ["unknown", "openai", "codex"]:
            with self.assertRaises(ValueError):
                profile_model(self.base, dict(model="",provider=provider))

    @patch("model_providers.api_request")
    def test_api_tools_use_existing_policy_receipts_and_usage(self, request):
        response = dict(output=[dict(type="function_call", name="read_file", arguments='{"path":"a"}',call_id="call1")])
        request.side_effect=[response,dict(output=[dict(type="message",content=[dict(type="output_text",text="核对成功")])],
                        usage=dict(input_tokens=12,output_tokens=4))]
        model=profile_model(self.base, dict(provider="openai",model="gpt-x",maxTokens=1024))
        tools=Mock(workspace=Path("/tmp"))
        tools.call.return_value={"ok":True,"text":"123"}
        self.assertEqual(Session(model, tools, tool_names={"read_file"}).ask("查 a"),"核对成功")
        tools.call.assert_called_once_with("read_file", {"path":"a"})
        data=request.call_args.args[1]
        self.assertFalse(data["store"])
        self.assertNotIn("temperature",data)
        self.assertEqual([t["name"] for t in data["tools"]],["read_file"])
        self.assertEqual(data["input"][-1]["type"],"function_call_output")
        self.assertEqual(data["input"][-1]["call_id"],"call1")
        self.assertEqual(data["max_output_tokens"],1024)
        self.base.on_usage.assert_called_with({"prompt_tokens":12,"completion_tokens":4})

    def test_key_never_echoes_or_overwrites_until_verified(self):
        with patch('model_providers.keychain') as keychain, patch('model_providers.api_request') as api:
            api.side_effect=AgentError("验证失败")
            with self.assertRaises(AgentError):
                change_key('save','sk-fake-12345')
            keychain.assert_not_called()
            api.side_effect=None
            api.return_value={"data":[{"id":"gpt-x"},{"id":"whisper-1"},{"id":"gpt-image-1"}]}
            self.assertEqual(change_key("save","sk-fake-12345"),["gpt-x"])
            self.assertEqual(keychain.call_args.args[1],"set")

    def test_subscription_refuses_key_auth_and_model_substitution(self):
        with patch.object(CodexServer,"rpc",return_value={"account":{"type":"apiKey"}}):
            with self.assertRaisesRegex(AgentError,"ChatGPT"):
                CodexServer().require_subscription()
        with patch.object(CodexServer, "__enter__") as opened, patch.object(CodexServer, "__exit__",return_value=False):
            opened.return_value.models.return_value=["gpt-y"]
            with self.assertRaisesRegex(AgentError,"模型"):
                profile_model(self.base,dict(provider="codex",model="gpt-x")).chat(self.input,[])
            opened.return_value.complete.assert_not_called()

    def test_codex_requests_can_only_propose_actions(self):
        model=profile_model(self.base,dict(provider="codex",model="gpt-x"))
        with patch.object(CodexServer,"__enter__") as opened,patch.object(CodexServer,"__exit__",return_value=False):
            server=opened.return_value
            server.models.return_value=["gpt-x"]
            server.complete.side_effect=[
                (json.dumps(dict(tool="write_file",arguments='{"path":"a","content":"b"}',text="")),{}),
                (json.dumps(dict(tool="",arguments="{}",text="已拒绝")),{})]
            tools=Mock(workspace=Path("/tmp"))
            result=Session(model,tools,tool_names={"read_file"}).ask("核对")
            self.assertEqual(result,"已拒绝")
            tools.call.assert_not_called()

    def test_cloud_direct_works_with_local_server_down(self):
        with patch("desktop.bridge.LocalModel",side_effect=AgentError("离线")), \
             patch("desktop.bridge.threading.Thread.start"),patch("desktop.bridge.emit") as emit, \
             patch.object(CodexModel,"chat",return_value={"content":"已回复"}):
            run_request(dict(op="run",workspace="/tmp",prompt="你好",settings={"provider":"codex","model":"gpt-x"}))
            self.assertEqual(emit.call_args.kwargs["text"],"已回复")

    def test_local_chat_never_probes_external_services(self):
        self.base.chat.return_value={"content":"本机"}
        with patch("desktop.bridge.LocalModel",return_value=self.base), \
             patch("desktop.bridge.threading.Thread.start"),patch("desktop.bridge.emit"), \
             patch("model_providers.CodexServer") as cli,patch("model_providers.api_request") as api:
            run_request(dict(op="run",workspace="/tmp",prompt="你好"))
            cli.assert_not_called()
            api.assert_not_called()

    def test_api_invalid_key_can_still_be_removed_offline(self):
        with patch("model_providers.keychain",return_value=True), \
             patch("model_providers.openai_models",side_effect=AgentError("暂时离线")), \
             patch("desktop.bridge.emit") as emit:
            with self.assertRaises(AgentError):
                run_request({"op":"catalog","provider":"openai","action":"list"})
            emit.assert_called_once_with("keyStatus",ok=True)

    def test_subscription_protocol_sends_one_isolated_turn_and_reports_usage(self):
        s=CodexServer()
        s.tmp=Mock(name="temporary")
        s.tmp.name="/tmp/isolated"
        s.rpc=Mock(side_effect=[{"model":"gpt-x","modelProvider":"openai","thread":{"id":"t"}},{"turn":{"id":"r"}}])
        s._next=Mock(side_effect=[
            {"method":"item/completed","params":{"threadId":"t","turnId":"r","item":{"type":"agentMessage","text":"ok"}}},
            {"method":"thread/tokenUsage/updated","params":{"threadId":"t","tokenUsage":{"last":{"inputTokens":7,"outputTokens":3}}}},
            {"method":"turn/completed","params":{"threadId":"t","turn":{"id":"r","status":"completed"}}}])
        self.assertEqual(s.complete("gpt-x","sys","synthetic",None),("ok",{"prompt_tokens":7,"completion_tokens":3}))
        start=s.rpc.call_args_list[0].args[1]
        self.assertEqual([start["ephemeral"],start["environments"],start["sandbox"],start["approvalPolicy"]],[True,[],"read-only","never"])

    @patch("model_providers.api_request")
    def test_api_truncated_function_calls_cannot_run(self,api):
        api.return_value={"status":"incomplete","output":[{"type":"function_call","name":"write_file"}]}
        tools=Mock(workspace=Path("/tmp"))
        model=profile_model(self.base,dict(provider="openai",model="gpt-x"))
        with self.assertRaises(AgentError):
            Session(model,tools,tool_names={"write_file"}).ask("任务")
        tools.call.assert_not_called()

    def test_codex_complete_invokes_on_tick_even_with_schema(self):
        s=CodexServer()
        s.tmp=Mock(name="temporary")
        s.tmp.name="/tmp/isolated"
        s.on_delta=Mock()
        s.on_tick=Mock()
        s.rpc=Mock(side_effect=[{"model":"gpt-x","modelProvider":"openai","thread":{"id":"t"}},{"turn":{"id":"r"}}])
        s._next=Mock(side_effect=[
            {"method":"item/started","params":{"threadId":"t","turnId":"r","item":{"type":"agentMessage","id":"1"}}},
            {"method":"item/agentMessage/delta","params":{"threadId":"t","turnId":"r","itemId":"1","delta":"x"}},
            {"method":"item/completed","params":{"threadId":"t","turnId":"r","item":{"type":"agentMessage","text":"{}"}}},
            {"method":"turn/completed","params":{"threadId":"t","turnId":"r","turn":{"id":"r","status":"completed"}}}])
        s.complete("gpt-x","sys","synthetic",{"type":"object"})
        s.on_delta.assert_not_called()
        self.assertEqual(s.on_tick.call_count,4)

    def test_multi_port_local_fallback_and_compatible_provider_and_attachments(self):
        import tempfile
        from desktop.bridge import prepare_attachments
        from model_providers import CompatibleModel, compatible_catalog

        # 1. Multi-port fallback from :12346 -> Ollama :11434
        seen_urls = []
        def fake_open(req, timeout=8):
            seen_urls.append(req.full_url)
            if ":12346/" in req.full_url:
                raise OSError("connection refused")
            from io import BytesIO
            import contextlib
            body = BytesIO(b'{"data":[{"id":"qwen2.5-coder:14b"}]}')
            body.headers = {"Content-Type": "application/json"}
            return contextlib.nullcontext(body)

        with patch("urllib.request.OpenerDirector.open", side_effect=fake_open):
            discovered = LocalModel(desktop=True)
            self.assertEqual(discovered.base_url, "http://127.0.0.1:11434/v1")
            self.assertEqual(discovered.engine_label, "Ollama :11434")
            self.assertEqual(discovered.model, "qwen2.5-coder:14b")

        # 2. Universal OpenAI-compatible provider (manual model fallback + chat/completions)
        with tempfile.TemporaryDirectory() as tmp:
            vault = {}
            def fake_keychain(account, op, val=None, service=b""):
                k = (service, account)
                if op == "exists": return k in vault
                if op == "set": vault[k] = val; return True
                if op == "get": return vault[k]
                vault.pop(k, None); return True

            with patch.dict(os.environ, {"LOCAL_AGENT_SUPPORT_DIR": tmp}), \
                 patch("model_providers.keychain", side_effect=fake_keychain), \
                 patch("model_providers._probe_compatible_models", side_effect=OSError("no /models")):
                saved = compatible_catalog("save", base_url="https://api.deepseek.com",
                                           key="sk-test-compat-1234", custom_model="deepseek-chat")
                self.assertEqual((saved["ok"], saved["baseURL"], saved["models"]),
                                 (True, "https://api.deepseek.com/v1", ["deepseek-chat"]))
                usage_seen = []
                compat = profile_model(self.base, {"provider": "compatible", "model": "deepseek-chat",
                                                   "temperature": 0.3, "maxTokens": 2048})
                self.assertIsInstance(compat, CompatibleModel)
                compat.on_usage = usage_seen.append

                def fake_compat_chat(req, timeout=180):
                    from io import BytesIO
                    import contextlib
                    payload = json.loads(req.data.decode("utf-8"))
                    self.assertEqual((payload["model"], payload["temperature"], payload["max_tokens"]),
                                     ("deepseek-chat", 0.3, 2048))
                    self.assertEqual(req.headers["Authorization"], "Bearer sk-test-compat-1234")
                    resp = BytesIO('{"choices":[{"message":{"content":"兼容回复"}}],"usage":{"prompt_tokens":12,"completion_tokens":5}}'.encode("utf-8"))
                    resp.headers = {"Content-Type": "application/json"}
                    return contextlib.nullcontext(resp)

                with patch("urllib.request.OpenerDirector.open", side_effect=fake_compat_chat):
                    out = compat.chat(self.input, [])
                    self.assertEqual(out["content"], "兼容回复")
                    self.assertEqual(usage_seen[0]["prompt_tokens"], 12)

            # 3. Read-only external file attachment vs workspace-internal file attachment
            ws_dir = Path(tmp) / "ws"
            ws_dir.mkdir()
            inside_file = ws_dir / "main.py"
            inside_file.write_text("print('hi')\n", encoding="utf-8")
            outside_file = Path(tmp) / "reference_notes.md"
            outside_file.write_text("外部只读设计说明", encoding="utf-8")
            suffix, active_paths = prepare_attachments([
                {"path": str(inside_file), "userSelected": True},
                {"path": str(outside_file), "userSelected": True},
            ], str(ws_dir))
            self.assertIn("main.py", active_paths)
            self.assertIn("用户附加的工作区文件", suffix)
            self.assertIn('readonly="true"', suffix)
            self.assertIn("外部只读设计说明", suffix)
