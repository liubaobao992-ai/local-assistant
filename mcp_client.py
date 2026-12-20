"""Synchronous MCP tools client for a single probe or agent turn (standard library only)."""

import http.client
import json
import os
import queue
import signal
import subprocess
import threading
import time
from urllib import error, parse, request
from hermes_context import ToolContext, model_receipt

VERSIONS = ("2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05")
LIMIT = 2 * 1024 * 1024


class MCPError(ValueError):
    pass


class RPCError(MCPError):
    pass


class UnconfirmedCall(MCPError):
    """A call was attempted and its execution could not be confirmed."""


def decode(data):
    try:
        value = json.loads(data)
    except (ValueError, UnicodeError) as exc:
        raise MCPError("MCP 返回的内容不是有效 JSON") from exc
    if not isinstance(value, dict) or value.get("jsonrpc") != "2.0":
        raise MCPError("服务没有返回 JSON-RPC 2.0 消息")
    return value


def response_for(message, ident):
    if message.get("id") != ident or "method" in message:
        return None
    if "error" in message:
        err = message["error"]
        code = err.get("code", "") if isinstance(err, dict) else ""
        raise RPCError(f"MCP 请求失败（JSON-RPC {code}）")
    result = message.get("result")
    if not isinstance(result, dict):
        raise MCPError("MCP 响应缺少 result")
    return result


def child_environment(extra):
    allowed = ("HOME", "USER", "LOGNAME", "LANG", "LC_ALL", "TMPDIR", "PATH", "SHELL")
    env = {k: os.environ[k] for k in allowed if k in os.environ}
    env["PATH"] = os.pathsep.join(dict.fromkeys((env.get("PATH", "") + ":/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin").split(":")))
    env.update(extra)
    env.update(npm_config_offline="true", UV_OFFLINE="1", PIP_NO_INDEX="1")
    return env


class Stdio:
    def __init__(self, config, timeout):
        self.timeout = timeout
        try:
            self.process = subprocess.Popen([config["command"], *config.get("args", [])], cwd=config.get("cwd"),
                                            env=child_environment(config.get("env", {})), stdin=subprocess.PIPE,
                                            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, start_new_session=True)
        except FileNotFoundError as exc:
            raise MCPError("找不到可执行文件或启动目录，请检查路径") from exc
        except PermissionError as exc:
            raise MCPError("没有启动权限，请检查可执行文件和目录权限") from exc
        self.messages = queue.Queue(maxsize=64)
        self.closed = threading.Event()
        threading.Thread(target=self._read, daemon=True).start()

    def _read(self):
        try:
            while not self.closed.is_set():
                data = self.process.stdout.readline(LIMIT + 1)
                if not data:
                    raise MCPError("MCP 进程已结束，请检查可执行文件和启动参数")
                if len(data) > LIMIT:
                    raise MCPError("MCP 消息过大")
                value = decode(data)
                self._offer(value)
        except (OSError, ValueError) as exc:
            self._offer(exc)

    def _offer(self, value):
        while not self.closed.is_set():
            try:
                self.messages.put(value, timeout=0.1)
                return
            except queue.Full:
                continue

    def _write(self, message):
        self.process.stdin.write(json.dumps(message, ensure_ascii=False).encode() + b"\n")
        self.process.stdin.flush()

    def exchange(self, message, version):
        self._write(message)
        if "id" not in message:
            return None
        deadline = time.monotonic() + self.timeout
        while True:
            try:
                reply = self.messages.get(timeout=max(0, deadline - time.monotonic()))
            except queue.Empty as exc:
                raise MCPError("MCP 响应超时，请检查服务后重试") from exc
            if isinstance(reply, Exception):
                raise reply
            if "method" in reply and "id" in reply:
                answer = {"result": {}} if reply["method"] == "ping" else {"error": {"code": -32601, "message": "Unsupported method"}}
                self._write({"jsonrpc": "2.0", "id": reply["id"], **answer})
                continue
            result = response_for(reply, message["id"])
            if result is not None:
                return result

    def close(self):
        self.closed.set()
        p = self.process
        try:
            p.stdin.close()
        except OSError:
            pass
        try:
            p.wait(timeout=0.3)
        except subprocess.TimeoutExpired:
            pass
        # Descendants can hold the pipe even after the server's parent exits.
        for sig in (signal.SIGTERM, signal.SIGKILL):
            try:
                os.killpg(p.pid, sig)
            except ProcessLookupError:
                break
            if sig == signal.SIGTERM:
                try:
                    p.wait(timeout=0.35)
                except subprocess.TimeoutExpired:
                    pass
        p.wait()
        p.stdout.close()


class NoRedirect(request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


class HTTP:
    def __init__(self, config, timeout):
        self.url = config["url"]
        url = parse.urlsplit(self.url)
        if (url.scheme not in ("https", "http") or not url.hostname or url.username or url.password or url.fragment
                or url.scheme == "http" and url.hostname not in ("localhost", "127.0.0.1", "::1")):
            raise MCPError("远程服务需要 HTTPS，本机服务也可使用 HTTP 回环地址")
        self.timeout = timeout
        self.headers = config.get("headers", {})
        self.session = None
        self.version = None
        self.opener = request.build_opener(request.ProxyHandler({}), NoRedirect())

    def _request(self, method, data, version, timeout):
        headers = {**self.headers, "Accept": "application/json, text/event-stream", "Content-Type": "application/json"}
        if self.session:
            headers["Mcp-Session-Id"] = self.session
        if version:
            headers["MCP-Protocol-Version"] = version
        req = request.Request(self.url, data, headers, method=method)
        try:
            return self.opener.open(req, timeout=timeout)
        except error.HTTPError as exc:
            exc.close()
            raise MCPError(f"MCP 服务返回 HTTP {exc.code}") from exc
        except (OSError, http.client.HTTPException) as exc:
            raise MCPError("无法连接 MCP 地址，请检查网络、端口和证书") from exc

    def exchange(self, message, version):
        self.version = version or self.version
        payload = json.dumps(message, ensure_ascii=False).encode()
        with self._request("POST", payload, version, self.timeout) as stream:
            if message.get("method") == "initialize":
                self.session = stream.headers.get("Mcp-Session-Id")
            if "id" not in message:
                return None
            typ = stream.headers.get_content_type()
            if typ == "application/json":
                data = stream.read(LIMIT + 1)
                if len(data) > LIMIT:
                    raise MCPError("MCP 响应过大")
                result = response_for(decode(data), message["id"])
                if result is not None:
                    return result
            elif typ == "text/event-stream":
                total = 0
                parts = []
                deadline = time.monotonic() + self.timeout

                def dispatch_event():
                    event = decode(b"\n".join(parts))
                    parts.clear()
                    if "method" in event and "id" in event:
                        reply = {"result": {}} if event["method"] == "ping" else {"error": {"code": -32601, "message": "Unsupported method"}}
                        data = json.dumps({"jsonrpc": "2.0", "id": event["id"], **reply}).encode()
                        with self._request("POST", data, version, self.timeout):
                            pass
                    return response_for(event, message["id"])

                while total < LIMIT and time.monotonic() < deadline:
                    line = stream.readline(LIMIT - total + 1)
                    if not line:
                        if parts:
                            result = dispatch_event()
                            if result is not None:
                                return result
                        break
                    total += len(line)
                    if total > LIMIT:
                        raise MCPError("MCP 响应过大")
                    line = line.rstrip(b"\r\n")
                    if line.startswith(b"data:"):
                        parts.append(line[6:] if line.startswith(b"data: ") else line[5:])
                    elif not line and parts:
                        result = dispatch_event()
                        if result is not None:
                            return result
            raise MCPError("未收到匹配的 MCP 响应，请确认地址是 Streamable HTTP 端点")

    def close(self):
        if self.session:
            try:
                with self._request("DELETE", None, self.version, min(2, self.timeout)):
                    pass
            except (OSError, ValueError):
                pass


class Client:
    def __init__(self, config, timeout=15):
        self.transport = HTTP(config, timeout) if "url" in config else Stdio(config, timeout)
        self.version = None
        self.ident = 0
        try:
            init = self.request("initialize", {"protocolVersion": VERSIONS[0], "capabilities": {},
                                               "clientInfo": {"name": "local-assistant", "version": "1.2"}})
            self.version = init.get("protocolVersion")
            if self.version not in VERSIONS or not isinstance(init.get("capabilities"), dict):
                raise MCPError("服务返回了不支持的 MCP 协议版本或能力信息")
            if "tools" not in init["capabilities"]:
                raise MCPError("这个 MCP 服务没有声明 tools 能力")
            self.transport.exchange({"jsonrpc": "2.0", "method": "notifications/initialized"}, self.version)
        except BaseException:
            self.close()
            raise

    def request(self, method, params):
        self.ident += 1
        try:
            return self.transport.exchange({"jsonrpc": "2.0", "id": self.ident, "method": method, "params": params}, self.version)
        except (OSError, http.client.HTTPException) as exc:
            raise MCPError("MCP 连接中断或读取超时，请在扩展管理中重新测试") from exc

    def tools(self):
        cursor, seen, tools, names = None, set(), [], set()
        for _ in range(48):
            result = self.request("tools/list", {"cursor": cursor} if cursor else {})
            page = result.get("tools")
            if not isinstance(page, list) or len(tools) + len(page) > 512:
                raise MCPError("MCP 工具列表无效或超出上限")
            for tool in page:
                if not isinstance(tool, dict):
                    raise MCPError("MCP 工具定义无效")
                name, schema = tool.get("name"), tool.get("inputSchema")
                if (not isinstance(name, str) or not name or len(name) > 256 or name in names
                        or not isinstance(schema, dict) or schema.get("type") != "object"):
                    raise MCPError("MCP 工具名称或参数定义无效")
                names.add(name)
                tools.append({"name": name, "description": str(tool.get("description", ""))[:1600], "inputSchema": schema})
            cursor = result.get("nextCursor")
            if not cursor:
                return tools
            if not isinstance(cursor, str) or cursor in seen:
                break
            seen.add(cursor)
        raise MCPError("MCP 工具分页异常")

    def call(self, name, args):
        try:
            result = self.request("tools/call", {"name": name, "arguments": args})
        except RPCError:
            raise
        except MCPError as exc:
            raise UnconfirmedCall(f"MCP 调用结果未确认：{exc}。请先核对服务端结果，再决定是否重试。") from exc
        values = [item["text"] for item in result.get("content", []) if isinstance(item, dict)
                  and item.get("type") == "text" and isinstance(item.get("text"), str)]
        if not values and result.get("structuredContent") is not None:
            values.append(json.dumps(result["structuredContent"], ensure_ascii=False))
        text = "\n".join(values)
        if result.get("isError"):
            raise MCPError(text[:16000] or "MCP 工具报告执行失败")
        # Keep the standalone connection probe bounded. During a conversation
        # spill before truncating so the original tail is still recoverable.
        context = ToolContext.current(None)
        output = {"ok": True, "output": (text if context else text[:16000]) or "调用完成，未返回可显示的文本"}
        if not context and len(text) > 16000:
            output["truncated"] = True
        structured = result.get("structuredContent")
        if structured is not None and result.get("content"):
            if len(json.dumps(structured, ensure_ascii=False)) <= 16000:
                output["structured"] = structured
            else:
                output["truncated"] = True
        return model_receipt(output, context) if context else output

    def close(self):
        self.transport.close()

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()
