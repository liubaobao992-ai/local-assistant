"""Optional cloud inference. Credentials and billing routes are kept separate."""
import atexit
import copy
import json
import os
from pathlib import Path
import queue
import re
import shutil
import signal
import subprocess
import tempfile
import threading
import time
import urllib.error
from urllib.parse import urlsplit
import urllib.request
from dialogue import PublicText, public_message

from agent import AgentError, NoRedirect, SCHEMAS, TRANSIENT_HTTP_CODES
from hermes_context import context_overflow
from extension_keychain import token as keychain


def _service():
    app = Path(os.environ.get("LOCAL_AGENT_SUPPORT_DIR", "")).name or "local.mac.LocalAgentDesktop"
    return (app + ".openai").encode()


def api_request(path, payload=None, *, key=None, on_delta=None, on_tick=None):
    if key is None:
        if not keychain("api-key", "exists", service=_service()):
            raise AgentError("请先在「Agent 管理」中设置 OpenAI API Key。")
        key = keychain("api-key", "get", service=_service())
    body_bytes = None if payload is None else json.dumps(payload, ensure_ascii=False).encode()
    http = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    result = None
    for attempt in range(2):
        req = urllib.request.Request(
            "https://api.openai.com/v1/" + path,
            data=body_bytes,
            headers={"Authorization": "Bearer " + key, "Content-Type": "application/json"},
        )
        emitted_delta = False
        if on_delta is not None:
            def tracked_delta(piece, _orig=on_delta):
                nonlocal emitted_delta
                if piece:
                    emitted_delta = True
                _orig(piece)
        else:
            tracked_delta = None
        try:
            with http.open(req, timeout=20 if payload is None else 180) as response:
                if (on_delta or on_tick) and "text/event-stream" in response.headers.get("Content-Type", ""):
                    from live_group import read_response_stream
                    return read_response_stream(response, tracked_delta, on_tick)
                result = json.load(response)
            break
        except urllib.error.HTTPError as exc:
            if context_overflow(exc):
                raise AgentError("context_length_exceeded") from None
            if exc.code in TRANSIENT_HTTP_CODES and attempt == 0 and not emitted_delta:
                time.sleep(0.5)
                continue
            reason = {400:"所选模型不支持本次请求或参数", 401:"密钥无效或已撤销", 403:"项目没有访问权限",
                      404:"模型不可用", 429:"已达到速率或额度上限，请检查 API 账单和限额"}.get(exc.code, "请求失败")
            raise AgentError(f"OpenAI API {reason}（HTTP {exc.code}）") from None
        except (OSError, ValueError):
            if attempt == 0 and not emitted_delta:
                time.sleep(0.35)
                continue
            raise AgentError("未能从 OpenAI API 取得有效响应。请检查网络后重试。") from None
    if not isinstance(result, dict):
        raise AgentError("OpenAI API 响应格式无效")
    return result


def openai_models(key=None):
    data = api_request("models", key=key).get("data")
    if not isinstance(data, list):
        raise AgentError("无法获取 OpenAI 模型列表。")
    names = {row["id"] for row in data if isinstance(row, dict) and isinstance(row.get("id"), str)}
    # The catalog includes voice, embedding, image and realtime models.
    return sorted(n for n in names if re.match(r"^(gpt-|o[1-9]|codex-|ft:)", n)
                  and not re.search(r"audio|realtime|image|transcribe|tts|search-preview|embedding|moderation", n))


def change_key(operation, value=""):
    if operation == "delete":
        keychain("api-key", "delete", service=_service())
        return []
    if operation != "save" or not isinstance(value, str) or not re.fullmatch(r"[\x21-\x7e]{8,512}", value):
        raise ValueError("请填写有效的 OpenAI API Key。")
    models = openai_models(key=value)
    if not models:
        raise AgentError("此密钥没有可用的文本模型，未替换原密钥。")
    keychain("api-key", "set", value, service=_service())
    return models


class APIModel:
    uses_cloud = True

    def __init__(self, name, on_usage, limit):
        self.model, self.on_usage, self.max_tokens = name, on_usage, limit
        # Preserve reasoning items for tool follow-ups only within this worker.
        self.batches = {}

    def chat(self, messages, schemas=None):
        items = []
        for msg in messages[1:]:
            if msg["role"] == "tool":
                items.append({"type":"function_call_output", "call_id":msg["tool_call_id"], "output":msg["content"]})
            elif msg.get("tool_calls"):
                items.extend(self.batches[msg["tool_calls"][0]["id"]])
            else:
                items.append(msg)
        payload = {"model":self.model, "instructions":messages[0]["content"], "input":items,
                   "store":False, "include":["reasoning.encrypted_content"], "max_output_tokens":self.max_tokens}
        if getattr(self, "effort", None):
            payload["reasoning"] = {"effort":self.effort}
        if schemas:
            payload["tools"] = [{"type":"function", **s["function"], "strict":False} for s in schemas]
            payload["parallel_tool_calls"] = False
        on_delta = getattr(self, "on_delta", None)
        on_tick = getattr(self, "on_tick", None)
        if on_delta or on_tick:
            payload["stream"] = True
            response = api_request("responses", payload, on_delta=on_delta, on_tick=on_tick)
        else:
            response = api_request("responses", payload)
        usage = response.get("usage") or {}
        if self.on_usage:
            self.on_usage({"prompt_tokens":usage.get("input_tokens"), "completion_tokens":usage.get("output_tokens")})
        if response.get("status") == "incomplete":
            raise AgentError("OpenAI 未完成本步。请检查输出上限，本步工具没有执行。")
        if response.get("error") and context_overflow(response["error"]):
            raise AgentError("context_length_exceeded")
        if response.get("status", "completed") != "completed" or not isinstance(response.get("output"), list):
            raise AgentError("OpenAI API 没有返回完整结果。")
        texts, calls = [], []
        for part in response["output"]:
            if part.get("type") == "function_call":
                calls.append({"id":part["call_id"], "type":"function", "function":{
                    "name":part["name"], "arguments":part["arguments"]}})
            elif part.get("type") == "message":
                for content in part["content"]:
                    if content.get("type") in ("output_text", "refusal"):
                        texts.append(content.get("text") or content.get("refusal") or "")
        if calls:
            self.batches[calls[0]["id"]] = response["output"]
        return public_message({"content":"\n".join(texts), "tool_calls":calls})


def _codex_command():
    # Use the same client as ChatGPT for both model discovery and turns. Older
    # standalone CLIs can report a smaller catalog for the same subscription.
    bundled = Path("ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS")
    dirs = [Path("/Applications") / bundled, Path.home() / "Applications" / bundled,
            Path.home()/".local/bin", Path("/opt/homebrew/bin"), Path("/usr/local/bin"),
            Path("/Applications/Codex.app/Contents/Resources"), Path("/usr/bin"), Path("/bin")]
    path = os.pathsep.join(map(str, dirs))
    binary = shutil.which("codex", path=path)
    if not binary:
        raise AgentError("未找到 Codex。请安装 ChatGPT 桌面端或 Codex CLI，并通过 ChatGPT 登录。")
    env = {k:os.environ[k] for k in ("HOME","USER","LANG","TMPDIR","CODEX_HOME") if k in os.environ}
    env["PATH"] = path
    args = [binary, "app-server", "--stdio", "-c", 'model_provider="openai"', "-c", 'web_search="disabled"',
            "-c", "mcp_servers={}", "-c", "project_doc_max_bytes=0", "-c", 'approval_policy="never"']
    for feature in ("apps", "hooks", "plugins", "shell_tool", "shell_snapshot", "multi_agent",
                    "memories", "browser_use", "in_app_browser", "code_mode", "js_repl"):
        args.extend(["-c", "features." + feature + "=false"])
    return args, env


def _codex_mcp_overrides(home):
    """Prevent per-member discovery of unrelated CLI tools.

    An empty table is merged with inherited servers. Only extract simple
    section names. Do not parse, forward or mutate the connection settings.
    """
    header = re.compile(rb"""^\s*\[\s*mcp_servers\s*\.\s*(["']?)([A-Za-z0-9_-]+)\1\s*(?:\.|\])""")
    try:
        with (home / "config.toml").open("rb") as config:
            return {match[2].decode("ascii"): {"enabled": False}
                    for line in config if (match := header.match(line))}
    except OSError:
        return {}


class CodexServer:
    """One temporary JSON-RPC session. No saved Codex chat or application-owned auth files."""
    def __enter__(self):
        args, env = _codex_command()
        self.mcp_overrides = _codex_mcp_overrides(Path(env.get("CODEX_HOME") or Path.home() / ".codex"))
        self.tmp = tempfile.TemporaryDirectory(prefix="local-agent-codex-")
        self.proc, self.reader = None, None
        self._closed = False
        try:
            self.proc = subprocess.Popen(args, cwd=self.tmp.name, env=env, start_new_session=True,
                stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL)
            self.inbox, self.serial = queue.Queue(), 0
            self.reader = threading.Thread(target=self._read, daemon=True)
            self.reader.start()
            # Shut down a live pipe while the interpreter still has working
            # threads. Finalizers of cyclic model wrappers can run too late.
            atexit.register(self.__exit__)
            self.rpc("initialize", {"clientInfo":{"name":"local_agent_desktop","title":"本地助手","version":"2.1"},
                                    "capabilities":{"experimentalApi":True}})
            self._send({"method":"initialized"})
            self.require_subscription()
            return self
        except BaseException:
            self.__exit__(None, None, None)
            raise

    def __exit__(self, *args):
        if self._closed:
            return
        self._closed = True
        atexit.unregister(self.__exit__)
        try:
            if self.proc is not None:
                try:
                    self.proc.stdin.close()
                    self.proc.wait(timeout=0.35)
                except (OSError, subprocess.TimeoutExpired):
                    try:
                        os.killpg(self.proc.pid, signal.SIGTERM)
                        self.proc.wait(timeout=1)
                    except subprocess.TimeoutExpired:
                        try:
                            os.killpg(self.proc.pid, signal.SIGKILL)
                        except ProcessLookupError:
                            pass
                        self.proc.wait()
                    except ProcessLookupError:
                        pass
                if self.reader and self.reader.is_alive():
                    self.reader.join(timeout=1)
                if not self.reader or not self.reader.is_alive():
                    try:
                        self.proc.stdout.close()
                    except OSError:
                        pass
        finally:
            self.tmp.cleanup()

    def _read(self):
        try:
            for line in self.proc.stdout:
                msg = json.loads(line)
                if isinstance(msg, dict):
                    self.inbox.put(msg)
        except (OSError, ValueError):
            pass
        finally:
            self.inbox.put(None)

    def _send(self, msg):
        try:
            self.proc.stdin.write(json.dumps(msg, ensure_ascii=False).encode() + b"\n")
            self.proc.stdin.flush()
        except OSError:
            raise AgentError("Codex 进程已断开。") from None

    def _next(self, deadline):
        tick = getattr(self, "on_tick", None)
        while True:
            remaining = max(0, deadline - time.monotonic())
            try:
                msg = self.inbox.get(timeout=min(.2, remaining) if tick else remaining)
                break
            except queue.Empty:
                if not tick or time.monotonic() >= deadline:
                    raise AgentError("Codex 响应超时，未自动重试。") from None
                tick()
        if msg is None:
            raise AgentError("Codex 连接已关闭，请检查 CLI 版本和登录状态。")
        if "method" in msg and "id" in msg:
            # No native command, file, MCP or permission approval is delegated.
            self._send({"id":msg["id"], "error":{"code":-32601, "message":"Unavailable in this client"}})
        return msg

    def rpc(self, method, params):
        self.serial += 1
        self._send({"id":self.serial, "method":method, "params":params})
        deadline = time.monotonic() + 30
        while True:
            msg = self._next(deadline)
            if msg.get("id") == self.serial and "method" not in msg:
                if "error" in msg or not isinstance(msg.get("result"), dict):
                    raise AgentError(f"Codex 无法完成 {method}，请检查版本、模型权限和登录状态。")
                return msg["result"]

    def require_subscription(self):
        account = self.rpc("account/read", {"refreshToken":False}).get("account") or {}
        if account.get("type") != "chatgpt":
            raise AgentError("请在 Codex CLI 使用 ChatGPT 登录。订阅通道不会改用 API Key。")

    def models(self):
        self.efforts = {}
        cursor, names = None, []
        for _ in range(10):
            result = self.rpc("model/list", {"cursor":cursor, "limit":100, "includeHidden":False})
            for model in result["data"]:
                if not model.get("hidden") and isinstance(model.get("model"), str):
                    self.efforts[model["model"]] = [e["reasoningEffort"] for e in model.get("supportedReasoningEfforts") or []
                        if isinstance(e, dict) and isinstance(e.get("reasoningEffort"), str)]
            names += [m["model"] for m in result["data"] if not m.get("hidden") and isinstance(m.get("model"), str)]
            cursor = result.get("nextCursor")
            if not cursor:
                break
        return list(dict.fromkeys(names))

    def complete(self, name, instructions, text, schema):
        start = self.rpc("thread/start", {"model":name, "modelProvider":"openai", "allowProviderModelFallback":False,
            "cwd":self.tmp.name, "environments":[], "sandbox":"read-only", "approvalPolicy":"never",
            "ephemeral":True, "baseInstructions":instructions,
            "config":{"mcp_servers":getattr(self, "mcp_overrides", {}), "web_search":"disabled"}})
        if start.get("model") != name or start.get("modelProvider") != "openai":
            raise AgentError("Codex 返回了其他模型或提供方，本次未发送对话。")
        tid = start["thread"]["id"]
        params = {"threadId":tid, "input":[{"type":"text", "text":text}], "environments":[]}
        if getattr(self, "effort", None):
            params["effort"] = self.effort
        if schema:
            params["outputSchema"] = schema
        turn = self.rpc("turn/start", params)["turn"]["id"]
        deadline = time.monotonic() + 180
        answer, usage = "", {}
        visible_ids = set()
        on_delta = getattr(self, "on_delta", None) if not schema else None
        on_tick = getattr(self, "on_tick", None)
        while True:
            msg = self._next(deadline)
            if on_tick:
                on_tick()
            event, data = msg.get("method"), msg.get("params") or {}
            if data.get("threadId") != tid:
                continue
            if on_delta and data.get("turnId") == turn:
                if event == "item/started":
                    item = data.get("item") or {}
                    if item.get("type") == "agentMessage" and item.get("phase") != "commentary" and item.get("id"):
                        visible_ids.add(item["id"])
                if event == "item/agentMessage/delta" and data.get("itemId") in visible_ids:
                    on_delta(data.get("delta") or "")
            if event == "thread/tokenUsage/updated":
                last = (data.get("tokenUsage") or {}).get("last") or {}
                usage = {"prompt_tokens":last.get("inputTokens"), "completion_tokens":last.get("outputTokens")}
            if event == "item/completed" and data.get("turnId") == turn:
                item = data.get("item") or {}
                if item.get("type") == "agentMessage" and item.get("phase") != "commentary":
                    answer = item.get("text") or ""
                if item.get("type") in ("commandExecution", "fileChange", "mcpToolCall", "webSearch"):
                    raise AgentError("Codex 请求了应用外的操作，已中止本次回复。")
            if event == "turn/completed":
                turn_info = data.get("turn") or {}
                if turn_info.get("id") == turn:
                    if context_overflow(turn_info.get("error")):
                        raise AgentError("context_length_exceeded")
                    if turn_info.get("status") != "completed" or not answer.strip():
                        raise AgentError("Codex 未完成回复，请检查网络、模型权限和订阅用量。")
                    return answer, usage


class CodexModel:
    uses_cloud = True

    def __init__(self, name, on_usage):
        self.model, self.on_usage = name, on_usage
        self._proposal = None
        self._server = None
        self._catalog = None
        self._efforts = None
        # Catalog rejection closes the current server while _run_once owns
        # the lock. A non-recursive lock would strand the entire team turn.
        self._lock = threading.RLock()

    def __copy__(self):
        # Worker and budget wrappers copy model settings. The live pipe,
        # catalog and shutdown ownership belong to exactly one instance.
        other = type(self)(self.model, self.on_usage)
        for name, value in vars(self).items():
            if name not in ("_lock", "_server", "_catalog", "_efforts"):
                setattr(other, name, value)
        return other

    def close(self):
        with self._lock:
            srv, self._server = self._server, None
            self._catalog = None
            self._efforts = None
        if srv is not None:
            try:
                srv.__exit__(None, None, None)
            except Exception:
                pass

    def __del__(self):
        try:
            self.close()
        except Exception:
            pass

    def _run_once(self, instructions, prompt_text, schema, effort, on_delta, on_tick):
        if CodexServer.__enter__ is not _DEFAULT_CODEX_ENTER:
            # Respect unittest patches on CodexServer.__enter__ / __exit__.
            with CodexServer() as server:
                if self.model not in server.models():
                    raise AgentError("Codex 未提供所选模型，请在「Agent 管理」中重新选择。")
                efforts = getattr(server, "efforts", None) or {}
                server.effort = effort
                if effort and efforts.get(self.model) and effort not in efforts[self.model]:
                    raise AgentError("所选 Codex 模型不支持此推理强度，请在 Agent 管理中重新选择。")
                server.on_delta = on_delta
                server.on_tick = on_tick
                return server.complete(self.model, instructions, prompt_text, schema)

        with self._lock:
            if self._server is None or (self._server.proc is not None and self._server.proc.poll() is not None):
                if self._server is not None:
                    try:
                        self._server.__exit__(None, None, None)
                    except Exception:
                        pass
                srv = CodexServer()
                self._server = srv.__enter__()
                try:
                    self._catalog = self._server.models()
                    self._efforts = getattr(self._server, "efforts", {}) or {}
                except Exception:
                    self.close()
                    raise
            if self.model not in (self._catalog or ()):
                self.close()
                raise AgentError("Codex 未提供所选模型，请在「Agent 管理」中重新选择。")
            if effort and (self._efforts or {}).get(self.model) and effort not in self._efforts[self.model]:
                raise AgentError("所选 Codex 模型不支持此推理强度，请在 Agent 管理中重新选择。")
            self._server.effort = effort
            self._server.on_delta = on_delta
            self._server.on_tick = on_tick
            return self._server.complete(self.model, instructions, prompt_text, schema)

    def require_proposal(self, name):
        """Constrain this short-lived planner to one offered proposal, never execute it here."""
        self._proposal = name

    def _proposal_schema(self, schemas):
        spec = next((s["function"] for s in schemas or () if s["function"]["name"] == self._proposal), None)
        if not spec:
            raise AgentError("本轮未提供指定的分工工具。")
        schema = copy.deepcopy(spec["parameters"])
        # Structured output requires every object property to be listed.
        # The application's own original schema remains authoritative.
        def require_all(node):
            if node.get("type") == "object":
                node["required"] = list(node["properties"])
                for child in node["properties"].values():
                    require_all(child)
            if node.get("type") == "array":
                require_all(node["items"])
        require_all(schema)
        return spec["description"], schema

    def chat(self, messages, schemas=None):
        # Ask for a proposal. Session still validates every call, receipt and permission.
        instructions = messages[0]["content"] + "\n你是应用内的对话成员。只回应下列对话最后一条，禁止使用 Codex 自带工具。"
        schema = None
        if self._proposal:
            description, schema = self._proposal_schema(schemas)
            instructions += ("\n仅给出 " + self._proposal + " 的完整参数。" + description +
                             "没有前置任务时填空数组。若之前的提案被退回，修正后重提整组。")
        elif schemas:
            names = list(dict.fromkeys(s["function"]["name"] for s in schemas))
            instructions += ("\n你给本地助手返回一个 action。需要调用下列应用工具时，选择 tool 并填写 arguments"
                             "（JSON 对象字符串），一次提议一项，等待真实回执。应用内工具由本地助手执行。"
                             "本次工作结束时只填写 text，给出非空答复。以已有工具回执为准，不重复操作。"
                             "可用定义：" + json.dumps(schemas, ensure_ascii=False))
            # Mutually exclusive variants remove the old all-empty proposal.
            schema = {"type":"object", "required":["action"], "additionalProperties":False,
                      "properties":{"action":{"anyOf":[
                          {"type":"object", "properties":{"tool":{"type":"string", "enum":names},
                                                          "arguments":{"type":"string"}},
                           "required":["tool","arguments"], "additionalProperties":False},
                          {"type":"object", "properties":{"text":{"type":"string", "minLength":1}},
                           "required":["text"], "additionalProperties":False}
                      ]}}}
        effort = getattr(self, "effort", None)
        on_delta = getattr(self, "on_delta", None)
        on_tick = getattr(self, "on_tick", None)
        prompt_text = json.dumps(messages[1:], ensure_ascii=False)
        public = PublicText()
        if on_delta:
            deliver = on_delta
            def on_delta(piece):
                shown = public.feed(piece)
                if shown:
                    deliver(shown)
        try:
            text, usage = self._run_once(instructions, prompt_text, schema, effort, on_delta, on_tick)
        except AgentError as exc:
            # Recover transparently once if a persistent app-server pipe broke mid-turn.
            if ("已断开" in str(exc) or "连接已关闭" in str(exc)) and CodexServer.__enter__ is _DEFAULT_CODEX_ENTER:
                self.close()
                text, usage = self._run_once(instructions, prompt_text, schema, effort, on_delta, on_tick)
            else:
                raise
        if self.on_usage:
            self.on_usage(usage)
        if not schema:
            tail = public.finish()
            if on_delta and tail:
                deliver(tail)
            return public_message({"content":text})
        try:
            raw = json.loads(text)
            if not isinstance(raw, dict):
                raise ValueError()
            if self._proposal:
                return {"tool_calls":[{"type":"function", "function":{
                    "name":self._proposal, "arguments":json.dumps(raw, ensure_ascii=False)}}]}
            if set(raw) == {"action"}:
                data = raw["action"]
                if not isinstance(data, dict) or set(data) not in ({"tool","arguments"}, {"text"}):
                    raise ValueError()
            elif set(raw) == {"tool","arguments","text"}:
                data = raw  # A legacy proposal is still validated by Session.
            else:
                raise ValueError()
            if not all(isinstance(v, str) for v in data.values()):
                raise ValueError()
            if data.get("tool"):
                if data.get("text") or not data.get("arguments"):
                    raise ValueError()
                return {"tool_calls":[{"type":"function", "function":{"name":data["tool"],"arguments":data["arguments"]}}]}
            if not data.get("text", "").strip():
                raise ValueError()
        except (TypeError, ValueError):
            raise AgentError("Codex 返回的工具提议无效，本步未执行。") from None
        return public_message({"content":data["text"]})


_DEFAULT_CODEX_ENTER = CodexServer.__enter__


def _support_dir():
    raw = os.environ.get("LOCAL_AGENT_SUPPORT_DIR", "").strip()
    if raw:
        return Path(raw)
    return Path.home() / "Library/Application Support/local.mac.LocalAgentDesktop"


def _compatible_service():
    app = _support_dir().name or "local.mac.LocalAgentDesktop"
    return (app + ".compatible").encode()


def _compatible_config_path():
    return _support_dir() / "compatible_api.json"


def validate_compatible_url(raw):
    text = (raw or "").strip().rstrip("/")
    parsed = urlsplit(text)
    is_loopback = parsed.hostname in ("127.0.0.1", "localhost", "::1")
    if (not parsed.hostname or parsed.username or parsed.password or parsed.fragment or parsed.query
            or (parsed.scheme == "http" and not is_loopback)
            or parsed.scheme not in ("http", "https")):
        raise ValueError("兼容接口地址需为 https:// 域名（或本机 http://127.0.0.1 回环地址）")
    if parsed.path in ("", "/"):
        text = text + "/v1"
    return text


def _read_compatible_config():
    path = _compatible_config_path()
    if not path.is_file():
        return {"baseURL": "", "customModels": []}
    try:
        obj = json.loads(path.read_text("utf-8"))
        if not isinstance(obj, dict):
            return {"baseURL": "", "customModels": []}
        base_url = validate_compatible_url(obj.get("baseURL", "")) if obj.get("baseURL") else ""
        models = [m.strip() for m in obj.get("customModels", []) if isinstance(m, str) and m.strip()]
        return {"baseURL": base_url, "customModels": list(dict.fromkeys(models))[:40]}
    except (OSError, ValueError):
        return {"baseURL": "", "customModels": []}


def _write_compatible_config(base_url, custom_models):
    folder = _support_dir()
    folder.mkdir(mode=0o700, parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=folder, prefix=".compat-")
    try:
        os.fchmod(fd, 0o600)
        with os.fdopen(fd, "w", encoding="utf-8") as out:
            json.dump({"baseURL": base_url, "customModels": list(dict.fromkeys(custom_models))[:40]},
                      out, ensure_ascii=False)
            out.flush()
            os.fsync(out.fileno())
        os.replace(tmp, _compatible_config_path())
    finally:
        Path(tmp).unlink(missing_ok=True)


def _compatible_opener(base_url):
    parsed = urlsplit(base_url)
    if parsed.hostname in ("127.0.0.1", "localhost", "::1"):
        return urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    return urllib.request.build_opener(NoRedirect())


def _probe_compatible_models(base_url, key):
    headers = {"Content-Type": "application/json"}
    if key:
        headers["Authorization"] = "Bearer " + key
    req = urllib.request.Request(base_url.rstrip("/") + "/models", headers=headers)
    with _compatible_opener(base_url).open(req, timeout=15) as resp:
        body = json.load(resp)
    rows = body.get("data") if isinstance(body, dict) else None
    if not isinstance(rows, list):
        return []
    return list(dict.fromkeys(r["id"].strip() for r in rows
                              if isinstance(r, dict) and isinstance(r.get("id"), str) and r["id"].strip()))[:120]


def compatible_catalog(operation, *, base_url=None, key=None, custom_model=None):
    svc = _compatible_service()
    if operation == "delete":
        keychain("api-key", "delete", service=svc)
        _compatible_config_path().unlink(missing_ok=True)
        return {"ok": False, "hasKey": False, "baseURL": "", "models": []}
    cfg = _read_compatible_config()
    has_saved_key = keychain("api-key", "exists", service=svc)
    if operation == "list":
        url = cfg["baseURL"]
        saved_models = list(cfg["customModels"])
        if not url or not has_saved_key:
            return {"ok": False, "hasKey": has_saved_key, "baseURL": url, "models": saved_models}
        actual_key = keychain("api-key", "get", service=svc)
        try:
            remote_models = _probe_compatible_models(url, actual_key)
        except (OSError, ValueError):
            remote_models = []
        merged = list(dict.fromkeys([*saved_models, *remote_models]))
        return {"ok": bool(merged), "hasKey": True, "baseURL": url, "models": merged}
    if operation != "save":
        raise ValueError("不支持的兼容接口操作")
    url = validate_compatible_url(base_url or cfg["baseURL"])
    supplied_key = (key or "").strip()
    if supplied_key:
        if not re.fullmatch(r"[\x21-\x7e]{4,512}", supplied_key):
            raise ValueError("请填写有效的 API Key（不含空格或控制字符）。")
        effective_key = supplied_key
    elif has_saved_key:
        effective_key = keychain("api-key", "get", service=svc)
    else:
        raise ValueError("请填写兼容接口的 API Key。")
    manual = (custom_model or "").strip()
    custom_list = list(cfg["customModels"])
    if manual:
        if len(manual) > 200 or any(ch in manual for ch in ("\r", "\n", "\x00")):
            raise ValueError("自定义模型 ID 格式无效")
        custom_list = [manual, *[m for m in custom_list if m != manual]]
    remote_models = []
    probe_error = None
    try:
        remote_models = _probe_compatible_models(url, effective_key)
    except urllib.error.HTTPError as exc:
        if exc.code in (401, 403):
            raise AgentError(f"兼容接口鉴权失败（HTTP {exc.code}），请核对 API Key。") from None
        probe_error = f"HTTP {exc.code}"
    except (OSError, ValueError) as exc:
        probe_error = str(exc)
    merged = list(dict.fromkeys([*custom_list, *remote_models]))
    if not merged:
        hint = f"（探测 /models 返回：{probe_error}）" if probe_error else ""
        raise AgentError("未能从 /models 获取模型列表" + hint + "。请直接填写一个模型 ID（如 deepseek-chat）后保存。")
    if supplied_key:
        keychain("api-key", "set", supplied_key, service=svc)
    _write_compatible_config(url, custom_list)
    return {"ok": True, "hasKey": True, "baseURL": url, "models": merged}


class CompatibleModel:
    uses_cloud = True

    def __init__(self, name, on_usage, temperature=0, limit=4096):
        self.model = name
        self.on_usage = on_usage
        self.temperature = temperature
        self.max_tokens = limit

    def chat(self, messages, schemas=None):
        cfg = _read_compatible_config()
        base_url = cfg["baseURL"]
        svc = _compatible_service()
        if not base_url or not keychain("api-key", "exists", service=svc):
            raise AgentError("请先在「编队」中配置通用 OpenAI 兼容接口地址与 API Key。")
        key = keychain("api-key", "get", service=svc)
        on_delta = getattr(self, "on_delta", None)
        on_tick = getattr(self, "on_tick", None)
        streaming = bool(on_delta or on_tick)
        req_messages = list(messages)
        effort = getattr(self, "effort", None)
        if effort and req_messages and req_messages[0].get("role") == "system":
            guide = {"none": "直接作答", "minimal": "简洁作答", "low": "优先快速作答",
                     "medium": "核对关键依据后回答"}.get(effort, "深入检查假设、边界与反例，核实结论后再回答")
            req_messages[0] = {**req_messages[0], "content": req_messages[0]["content"] + "\n" + guide + "。"}
        payload = {"model": self.model, "messages": req_messages, "temperature": self.temperature,
                   "max_tokens": self.max_tokens, "stream": streaming}
        if streaming:
            payload["stream_options"] = {"include_usage": True}
        schemas = SCHEMAS if schemas is None else schemas
        if schemas:
            payload.update(tools=schemas, tool_choice="auto")
        body_bytes = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        opener = _compatible_opener(base_url)
        result = None
        for attempt in range(2):
            req = urllib.request.Request(
                base_url.rstrip("/") + "/chat/completions",
                data=body_bytes,
                headers={"Authorization": "Bearer " + key, "Content-Type": "application/json"},
            )
            emitted_delta = False
            if on_delta is not None:
                def tracked_delta(piece, _orig=on_delta):
                    nonlocal emitted_delta
                    if piece:
                        emitted_delta = True
                    _orig(piece)
            else:
                tracked_delta = None
            try:
                with opener.open(req, timeout=180) as response:
                    if streaming and "text/event-stream" in response.headers.get("Content-Type", ""):
                        from live_group import read_chat_stream
                        result = read_chat_stream(response, tracked_delta, on_tick)
                    else:
                        result = json.load(response)
                break
            except urllib.error.HTTPError as exc:
                detail = exc.read(500).decode("utf-8", "replace")
                if exc.code in TRANSIENT_HTTP_CODES and attempt == 0 and not emitted_delta:
                    time.sleep(0.45)
                    continue
                raise AgentError(f"兼容接口返回 HTTP {exc.code}：{detail}") from None
            except (OSError, ValueError) as exc:
                if attempt == 0 and not emitted_delta:
                    time.sleep(0.35)
                    continue
                raise AgentError(f"未能从兼容接口取得有效响应：{exc}") from None
        if not isinstance(result, dict):
            raise AgentError("兼容接口返回的数据格式无效")
        if result.get("error") and context_overflow(result["error"]):
            raise AgentError("context_length_exceeded")
        if self.on_usage:
            usage = result.get("usage")
            self.on_usage(usage if isinstance(usage, dict) else {})
        try:
            choice = result["choices"][0]
            if choice.get("finish_reason") == "length":
                raise AgentError("兼容接口输出达到长度上限，本步未执行。请调大输出上限或拆分任务。")
            message = choice["message"]
            if not isinstance(message, dict):
                raise TypeError
            return public_message(message)
        except (KeyError, IndexError, TypeError, AttributeError):
            raise AgentError("兼容接口没有返回有效的助手消息") from None
