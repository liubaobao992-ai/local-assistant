import concurrent.futures
import contextlib
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import Mock, patch

from agent import Session
from extensions import BUNDLED, Registry
from extension_tools import ExtensionTools
from group_chat import discuss
from mcp_client import Client, MCPError, UnconfirmedCall
from tool_catalog import ToolCatalog, SEARCH_NAME, function


@contextlib.contextmanager
def http_fixture(stream=False):
    events = []

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, fmt, *args):
            pass

        def do_DELETE(self):
            events.append(("DELETE", self.headers))
            self.send_response(204)
            self.end_headers()

        def do_POST(self):
            msg = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            if "method" not in msg:
                events.append(("ping-response", self.headers))
                self.send_response(202)
                self.end_headers()
                return
            method = msg["method"]
            events.append((method, self.headers))
            if method == "notifications/initialized":
                self.send_response(202)
                self.end_headers()
                return
            if method == "initialize":
                result = {"protocolVersion": "2025-06-18", "capabilities": {"tools": {}}}
            elif method == "tools/list":
                page = msg["params"].get("cursor")
                result = {"tools": [{"name": "second" if page else "first", "inputSchema": {"type": "object"}}]}
                if not page:
                    result["nextCursor"] = "page2"
            else:
                result = {"structuredContent": {"actual": msg["params"]["arguments"]}}
                if msg["params"]["name"] == "invalid":
                    result = {"isError": True, "content": [{"type": "text", "text": "fixture refused"}]}
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream" if stream else "application/json")
            if method == "initialize":
                self.send_header("Mcp-Session-Id", "test-session")
            self.end_headers()
            payload = json.dumps({"jsonrpc": "2.0", "id": msg["id"], "result": result}).encode()
            if stream:
                if method == "tools/list":
                    self.wfile.write(b'data: {"jsonrpc":"2.0","id":"server-1","method":"ping"}\n\n')
                self.wfile.write(b": keepalive\n\ndata: " + payload + b"\r\n\r\n")
            else:
                self.wfile.write(payload)

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    thread = threading.Thread(target=lambda: server.serve_forever(poll_interval=0.02), daemon=True)
    thread.start()
    try:
        yield "http://127.0.0.1:" + str(server.server_port) + "/mcp", events
    finally:
        server.shutdown()
        server.server_close()
        thread.join()


class ExtensionTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.reg = Registry(self.root / "settings")

    def change(self, action, **data):
        return self.reg.change({"action": action, **data})

    def tools(self, approve=True):
        t = ExtensionTools(self.root, Mock(return_value=False), Mock(return_value=approve), self.reg)
        self.addCleanup(t.close)
        return t

    def enable_clock(self):
        self.change("toggle", id="builtin-clock", enabled=True)
        self.change("toggle", id="builtin-clock:m:本机时钟", enabled=True)

    def test_plugin_switch_scopes_children_and_revokes_live_tool(self):
        self.assertFalse(any(r["active"] for r in self.reg.public()))
        with self.assertRaisesRegex(ValueError, "所属插件"):
            self.change("test", id="builtin-clock:m:本机时钟")
        self.enable_clock()
        self.assertEqual(len(self.tools().servers), 1)
        t = self.tools()
        name = next(iter(t.servers))
        self.assertIn("UTC", t.call(name, {"timezone": "UTC"})["output"])
        self.change("toggle", id="builtin-clock", enabled=False)
        self.assertFalse(t.call(name, {})["ok"])
        self.assertFalse(self.tools().servers)
        self.assertFalse(self.tools().skills)
        self.change("remove", id="builtin-clock")
        self.assertEqual(Registry(self.reg.dir).public(), [])
        self.assertTrue((BUNDLED / "server.py").exists())
        restored = self.change("restoreClock")
        self.assertEqual(len(restored), 3)
        self.assertFalse(any(r["active"] for r in restored))

    def test_single_call_needs_approval_and_rechecks_after_decision(self):
        self.enable_clock()
        t = self.tools(approve=False)
        self.assertFalse(t.call(next(iter(t.servers)), {})["ok"])
        self.assertFalse(t.clients)
        def disable_during_confirmation(*args):
            self.change("toggle", id="builtin-clock", enabled=False)
            return True
        t.confirm_mcp = disable_during_confirmation
        self.assertFalse(t.call(next(iter(t.servers)), {})["ok"])
        self.assertFalse(t.clients)

    def test_source_skill_reference_scope_and_idempotent_import(self):
        p = self.root / "standalone"
        ref = p / "references"
        ref.mkdir(parents=True)
        (ref / "detail.md").write_text("detail evidence")
        (p / "SKILL.md").write_text("---\nname: proof\ndescription: >-\n  one\n  two\n---\nsecret proof")
        rows = self.change("import", kind="skill", path=str(p))
        key = next(r["id"] for r in rows if r["name"] == "proof")
        with self.assertRaises(ValueError):
            self.change("import", kind="skill", path=str(p / "SKILL.md"))
        self.change("toggle", id=key, enabled=True)
        tool = self.tools()
        self.assertIn("secret proof", tool.guidance("用 $proof 回答"))
        self.assertNotIn("secret proof", tool.guidance("回复"))
        self.assertEqual(tool.call("load_skill", {"name": "proof", "reference": "detail.md"})["content"], "detail evidence")
        self.assertFalse(tool.call("load_skill", {"name": "proof", "reference": "../SKILL.md"})["ok"])
        self.change("remove", id=key)
        self.assertTrue((p / "SKILL.md").is_file())

    def test_imported_server_config_does_not_copy_secrets_and_detects_changes(self):
        path = self.root / ".mcp.json"
        with http_fixture() as (url, events):
            source = {"mcpServers": {"internal": {"url": url, "headers": {"Authorization": "Bearer fixture-only"}},
                                     "second": {"command": "/missing-qa-command"}}}
            path.write_text(json.dumps(source))
            rows = self.change("import", kind="mcp", path=str(path))
            key = next(z["id"] for z in rows if z["name"] == "internal")
            self.change("toggle", id=key, enabled=True)
            self.assertTrue(self.tools().servers)
            self.assertEqual(events[0][1]["Authorization"], "Bearer fixture-only")
            self.assertNotIn("fixture-only", self.reg.path.read_text())
            self.assertNotIn("fixture-only", json.dumps(self.reg.public()))
            source["mcpServers"]["internal"]["headers"]["Authorization"] += "-changed"
            path.write_text(json.dumps(source))
            self.assertFalse(self.tools().servers)
            self.assertEqual(self.reg.path.stat().st_mode & 0o777, 0o600)

    def test_failed_test_recover_edit_restart_and_detach(self):
        rows = self.change("add", name="manual", form={"command": "/missing-qa-command"})
        key = next(z["id"] for z in rows if z["name"] == "manual")
        rows = self.change("toggle", id=key, enabled=True)
        record = next(z for z in rows if z["id"] == key)
        self.assertFalse(record["active"])
        self.assertTrue(record["error"])
        self.change("edit", id=key, name="manual", form={"command": "/usr/bin/python3", "args": [str(BUNDLED / "server.py")]})
        self.change("test", id=key)
        self.assertFalse(self.tools().servers)
        self.change("toggle", id=key, enabled=True)
        self.assertTrue(next(z for z in Registry(self.reg.dir).public() if z["id"] == key)["active"])
        self.change("remove", id=key)
        self.assertFalse(self.tools().servers)

    def test_http_json_and_sse_negotiate_session_and_tool_pagination(self):
        for stream in (False, True):
            with self.subTest(stream=stream), http_fixture(stream) as (url, events):
                with Client({"url": url}) as client:
                    self.assertEqual([r["name"] for r in client.tools()], ["first", "second"])
                    self.assertIn("hello", client.call("first", {"word": "hello"})["output"])
                    with self.assertRaisesRegex(MCPError, "fixture refused"):
                        client.call("invalid", {})
                self.assertEqual(events[-1][0], "DELETE")
                self.assertEqual(sum(e[0] == "ping-response" for e in events), 2 if stream else 0)
                self.assertTrue(all(headers.get("Mcp-Session-Id") == "test-session" and
                                    headers.get("MCP-Protocol-Version") == "2025-06-18" for _,headers in events[1:]))

    def test_manual_bearer_not_listed_and_cleared_on_endpoint_change(self):
        saved = {}
        def vault(key, op, val=None):
            if op == "set": saved[key] = val
            elif op == "get": return saved[key]
            else: saved.pop(key)
        with patch("extensions.token", side_effect=vault), http_fixture() as (url, events):
            rows = self.change("add", name="auth", form={"url": url}, token="only-in-keychain")
            entry = next(z for z in rows if z["name"] == "auth")
            self.change("test", id=entry["id"])
            self.assertEqual(events[0][1]["Authorization"], "Bearer only-in-keychain")
            self.assertNotIn("only-in-keychain", json.dumps(rows) + self.reg.path.read_text())
            self.change("edit", id=entry["id"], name="auth", form={"url": url + "/other"})
            self.assertFalse(saved)
            self.assertFalse(next(z for z in self.reg.public() if z["name"] == "auth")["hasToken"])

    def test_group_schema_and_execution_follow_scope(self):
        self.enable_clock()
        t = self.tools()
        alias = next(iter(t.servers))
        members = [{"id": "h", "name": "主持人", "role": "总结"}, {"id": "b", "name": "工程师", "role": "执行"},
                   {"id": "r", "name": "审阅人", "role": "复核"}]
        for enabled in (False, True):
            seen = []
            model = Mock()
            model.chat.side_effect = lambda messages, schemas: seen.append([s["function"]["name"] for s in schemas]) or {"content":"ok"}
            discuss(model, t, {"members":members, "mode":"discussion", "workspaceTools":enabled}, "讨论", [], Mock(), Mock())
            self.assertEqual([alias in names for names in seen], [enabled, False, False])
        model = Mock()
        model.chat.side_effect = [{"tool_calls":[{"function":{"name":alias,"arguments":"{}"}}]}, {"content":"ok"}]
        Session(model, t, tool_names=set()).ask("讨论")
        t.confirm_mcp.assert_not_called()

    def test_invalid_mcp_arguments_do_not_prompt_or_start_server(self):
        self.enable_clock()
        t = self.tools()
        alias = next(iter(t.servers))
        for args in ({"timezone": True}, {"timezone": ["UTC"]}, {"timeZone": "UTC"}):
            result = t.call(alias, args)
            self.assertEqual(result["code"], "invalid_arguments")
        t.confirm_mcp.assert_not_called()
        self.assertFalse(t.clients)
        self.assertTrue(t.call(alias, {"timezone": "UTC"})["ok"])
        t.confirm_mcp.assert_called_once()

    def test_large_catalog_discovery_is_scoped_paged_and_local_to_one_ask(self):
        schemas = [function(f"remote_{i}", "知识库 · 条目" + str(i) + "：搜索档案", {}) for i in range(30)]
        remote = {s["function"]["name"] for s in schemas}
        catalog = ToolCatalog(schemas, remote - {"remote_25"}, "你好", remote)
        self.assertEqual(list(catalog.offered()), [SEARCH_NAME])
        results = catalog.search({"query": "搜索档案"})
        self.assertEqual((results["total"], results["next_offset"]), (29, 4))
        for i in range(4, 30, 4):
            catalog.search({"query": "", "offset": i})
        self.assertLessEqual(len(catalog.offered()), 9)
        self.assertNotIn("remote_25", catalog.offered())
        self.assertEqual(ToolCatalog(schemas, set(), "知识库", remote).offered(), {})
        self.assertNotIn("remote_29", ToolCatalog(schemas, None, "你好", remote).offered())

    def test_ambiguous_response_is_not_retried_with_new_id(self):
        self.enable_clock()
        t = self.tools()
        alias = next(iter(t.servers))
        model = Mock()
        model.chat.side_effect = [
            {"tool_calls": [{"id": cid, "function": {"name": alias, "arguments": {"timezone": "UTC"}}}]}
            for cid in ("before", "after")
        ] + [{"content": "状态待核实"}]
        with patch("extension_tools.Client") as client:
            client.return_value.call.side_effect = UnconfirmedCall("未确认")
            Session(model, t).ask("查询时钟")
            client.return_value.call.assert_called_once()
            client.return_value.close.assert_called_once()
            t.confirm_mcp.assert_called_once()

    def test_parallel_adds_preserve_all_registrations(self):
        def add(i):
            self.change("add", name="member" + str(i), form={"command": "/missing-qa-command"})
        with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
            list(pool.map(add, range(8)))
        rows = self.reg.public()
        self.assertEqual(len([r for r in rows if r["editable"]]), 8)

    def test_sse_eof_flush_and_token_header_validation(self):
        from io import BytesIO
        from mcp_client import HTTP
        http = HTTP({"url": "https://example.com/mcp"}, timeout=5)
        body = BytesIO(b'data: {"jsonrpc":"2.0","id":1,"result":{"ok":true}}\n')
        fake_resp = contextlib.nullcontext(body)
        fake_resp.headers = Mock(get=Mock(return_value=None), get_content_type=Mock(return_value="text/event-stream"))
        body.headers = fake_resp.headers
        with patch.object(http, "_request", return_value=fake_resp):
            self.assertEqual(http.exchange({"jsonrpc": "2.0", "id": 1, "method": "ping"}, "2025-06-18"), {"ok": True})
        with self.assertRaisesRegex(ValueError, "令牌"):
            self.change("add", name="bad", form={"url": "https://example.com/mcp"}, token="abc\r\nEvil: 1")

    def test_workspace_rules_and_skills_discovery_priority_and_save_rule(self):
        ws = self.root / "project"
        (ws / ".agents" / "skills" / "clock-skill").mkdir(parents=True)
        (ws / ".agents" / "skills" / "clock-skill" / "SKILL.md").write_text(
            "---\nname: local-time\ndescription: workspace override\n---\nworkspace body"
        )
        rows = self.reg.change({"action": "saveRule", "workspace": str(ws), "file": "AGENTS.md",
                                "body": "# 项目规范\n保持函数短小清晰。"})
        rule = next(r for r in rows if r["kind"] == "rule" and r["name"] == "AGENTS.md")
        self.assertEqual((rule["scope"], rule["priority"], rule["active"]), ("workspace", 1, True))
        self.change("toggle", id="builtin-clock", enabled=True)
        listed = self.reg.change({"action": "list", "workspace": str(ws)})
        ws_skill = next(r for r in listed if r["id"].startswith("ws:skill:"))
        bundled_skill = next(r for r in listed if r["id"].startswith("builtin-clock:s:"))
        self.assertEqual(ws_skill["handle"], "local-time")
        self.assertEqual(bundled_skill["overriddenBy"], "workspace")
        self.assertNotEqual(bundled_skill["handle"], "local-time")
        tools = ExtensionTools(ws, Mock(return_value=False), Mock(return_value=True), self.reg)
        self.addCleanup(tools.close)
        self.assertIn("保持函数短小清晰", tools.guidance("写代码"))
        self.assertEqual(tools.call("load_skill", {"name": "local-time"})["content"], "workspace body")

    def test_three_tier_rule_triggers_glob_activation_and_global_rule_override(self):
        ws = self.root / "project_rules"
        (ws / "desktop").mkdir(parents=True)
        (ws / "desktop" / "View.swift").write_text("struct View {}\n")
        # 1. Create P2 Global rule named "swift-style"
        self.reg.change({
            "action": "saveRule",
            "scope": "global",
            "file": "swift-style.md",
            "body": "---\ntrigger: model_decision\ndescription: 全局 Swift 风格说明\n---\n全局规则正文",
        })
        # 2. Create P1 Workspace glob rule & P1 Workspace override for "swift-style"
        self.reg.change({
            "action": "saveRule",
            "workspace": str(ws),
            "file": "swift-ui.md",
            "body": "---\ntrigger: glob\ndescription: SwiftUI 界面规范\nglobs: desktop/*.swift\n---\n工作区 Glob 规则正文",
        })
        listed_before = self.reg.change({"action": "list", "workspace": str(ws)})
        glob_entry = next(r for r in listed_before if r["name"] == "swift-ui")
        self.assertEqual((glob_entry["disclosure"], glob_entry["globs"]), ("glob", ["desktop/*.swift"]))

        tools = ExtensionTools(ws, Mock(return_value=False), Mock(return_value=True), self.reg)
        self.addCleanup(tools.close)
        # Unmatched prompt lists both rules in deferred catalog and exposes load_rule
        guide_plain = tools.guidance("帮我梳理后端逻辑")
        self.assertIn("全局 Swift 风格说明", guide_plain)
        self.assertNotIn("工作区 Glob 规则正文", guide_plain)
        self.assertEqual(tools.call("load_rule", {"name": "swift-style"})["content"], "全局规则正文")
        # Reading desktop/View.swift dynamically attaches matched_rules!
        read_res = tools.call("read_file", {"path": "desktop/View.swift"})
        self.assertTrue(read_res["ok"])
        self.assertEqual(read_res["matched_rules"][0]["name"], "swift-ui")
        self.assertIn("工作区 Glob 规则正文", read_res["matched_rules"][0]["rule"])

        # 3. P1 workspace rule with same name overrides P2 global rule
        self.reg.change({
            "action": "saveRule",
            "workspace": str(ws),
            "file": "swift-style.md",
            "body": "---\ntrigger: model_decision\ndescription: 工作区覆盖版\n---\n工作区优先正文",
        })
        listed_after = self.reg.change({"action": "list", "workspace": str(ws)})
        p2_rule = next(r for r in listed_after if r["name"] == "swift-style" and r["scope"] == "global")
        self.assertEqual(p2_rule.get("overriddenBy"), "workspace")
        tools2 = ExtensionTools(ws, Mock(return_value=False), Mock(return_value=True), self.reg)
        self.addCleanup(tools2.close)
        self.assertEqual(tools2.call("load_rule", {"name": "swift-style"})["content"], "工作区优先正文")
