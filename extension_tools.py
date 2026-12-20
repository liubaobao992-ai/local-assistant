"""Expose enabled extensions to Qwen while retaining each group member's tool scope."""

import fnmatch
import os
import hashlib
import json
from pathlib import Path, PurePosixPath
import re
import sys
from typing import NamedTuple

from extensions import Registry, bounded, extension_directory, extension_text, inside, mcp_method_permitted, mcp_permitted
from local_tools import ApprovalDenied, Tools
from tool_catalog import function
from mcp_client import Client, UnconfirmedCall

SKILL_TOOL = function("load_skill", "读取已启用 Skill 的操作说明或其 references 下的文本资料。",
                      {"name": {"type": "string", "description": "使用技能列表中的完整名称"},
                       "reference": {"type": "string", "description": "可选，相对 references 目录的文件名"}}, ["name"])

RULE_TOOL = function("load_rule", "读取已启用按需规则（model_decision 或 glob）的完整规范内容。",
                     {"name": {"type": "string", "description": "使用按需规则列表中的完整名称"}}, ["name"])


def tool_alias(server, name):
    digest = hashlib.sha256((server + "\0" + name).encode()).hexdigest()[:10]
    slug = re.sub(r"[^A-Za-z0-9_-]", "_", name)[:48]
    return f"mcp_{slug}_{digest}"


class MCPRequest(NamedTuple):
    names: frozenset = frozenset()
    error: str = ""
    exclusive: bool = False


ASK_SERVICE = "有多条已启用的 MCP 连接。请告诉我「定制 → MCP」里的服务名称，本轮未查询。"


def mcp_clarification(answer):
    """Ask for missing inputs without republishing unverified model text."""
    text = re.sub(r"[\s*_]+", "", answer).casefold()
    question = re.search(r"请(?:先|您|再|问)?(?:提供|指定|补充|告诉我|确认|给出|说明)|"
                         r"缺少|需要(?:你|您)?(?:提供|指定|补充)?|哪个|哪一|什么|[?？]", text)
    if not question:
        return ""
    fields = (
        (r"sku|货号|商品(?:编号|编码|代码|名)|产品编号", "商品编号或 SKU"),
        (r"订单号|订单编号|单据号|单号", "单号"),
        (r"城市|时区|timezone", "城市或时区"),
        (r"仓库|仓号", "仓库名称或编号"),
        (r"日期|时间段|起止时间|时间范围|哪天|哪一天", "日期或时间范围"),
        (r"关键词|关键字|搜索词", "查询关键词"),
        (r"编号|标识符|\bid\b", "要查询的编号"),
        (r"查询对象|查询条件|查询范围|查什么|哪个|哪一", "要查询的对象或范围"),
    )
    for pattern, label in fields:
        if re.search(pattern, text):
            return f"请提供{label}，我还没有执行这次查询。"
    if re.search(r"请(?:您|先|再)?(?:提供|指定|补充|告诉我|说明)|缺少(?:参数|条件|信息)",text):
        return "请补充要查询的对象或条件，我还没有执行这次查询。"
    return ""


def mcp_request(tools, prompt, settings):
    """Resolve an explicit lookup against a single MCP service in the local catalog.

    Only narrows the normal tool policy. Do not turn configuration questions,
    quoted messages, filenames, or model-generated text into permission to fetch.
    """
    services = getattr(tools,"mcp_directory",None)
    if not isinstance(services,list) or tools.isolated or tools.memory_only:
        return None
    text = re.sub(r"\s+","",re.sub(r'(?s)\x60\x60\x60.*?\x60\x60\x60', '', prompt)).casefold()
    lookup = r"(?:查|拉取|读取|获取|核对|检索|取回|调取|搜索|lookup|fetch)"
    if not re.search(lookup,text):
        return None
    if re.search(r"如何|怎么(?:用|配置|查|调用)|教程|举例|示例|修复|排查|调试|配置|接入|写代码|测试连接|工具(?:目录|清单|列表)"
                 r"|(?:别|禁止|不要|无需|不必|不可|不用|不许)(?:再|去|实际|直接)?(?:访问|调用|使用|查|用|通过|拉取)",text):
        return None
    def named(row):
        label = re.sub(r"\s+","",row["name"]).casefold()
        return label and (("mcp" in text and label in text) or
                          re.search(r"(?:请用|使用|通过|调用|用|从)[「『“\x22]?" + re.escape(label) +
                                    r"[」』”\x22]?(?:服务|工具|帮我|来|去|直接|查|读|拉取|获取|搜索|核对)", text))
    matched = [row for row in services if named(row)]
    explicit_name = bool(matched)
    if not explicit_name:
        if not re.search(r"(?:^|使用|通过|调用|用|从|让)(?:已启用的|现有的|本地)?mcp"
                         r"(?:服务|工具|连接)?(?:来|帮我|给我|为我|直接)?" + lookup,text):
            return None
        # An unnamed request must not silently pick among multiple accounts,
        # disclose protected service names, or switch to a shell command.
        matched = [row for row in services if row["enabled"] and row["parentEnabled"]]
        if not matched:
            return MCPRequest(error="还没有启用的 MCP 服务。请在「定制 → MCP」拉取工具并启用连接，本轮未查询。")
        if len(matched) > 1:
            return MCPRequest(error=ASK_SERVICE)
    if len(matched)>1:
        if len({row["name"] for row in matched}) == 1:
            return MCPRequest(error="有多条同名 MCP 连接。请在「定制 → MCP」区分名称后再查，本轮未调用。")
        return None
    row = matched[0]
    profile = settings or {}
    caps = profile.get("capabilities") or {}
    where = "「定制 → MCP → " + row["name"] + "」" if explicit_name else "「定制 → MCP」里的对应服务"
    if not mcp_permitted(row,profile.get("mcpActor")):
        return MCPRequest(error=f"我没有这条 MCP 连接的使用权限，本轮未查询。请打开{where}，在「设置使用范围」中勾选我。")
    if not row["parentEnabled"] or not row["enabled"]:
        return MCPRequest(error=f"该服务或所属插件已停用。请先在{where}检查启用状态，本轮未查询。")
    if not row["active"]:
        return MCPRequest(error=f"工具目录尚不可用。请在{where}检查连接并点「拉取工具」，本轮未查询。")
    if profile.get("tools") in ("off","readOnly") or caps.get("unattended"):
        return MCPRequest(error="当前 Agent 的工作区工具为关闭或只读文件，不能调用 MCP。请到「Agent」检查个人设置。")
    if row["id"] in caps.get("disabledMCP",[]):
        return MCPRequest(error="这条连接在我的个人设置中已停用。请到「Agent → Skills 与 MCP」检查连接开关，本轮未查询。")
    if row["protected"]:
        return MCPRequest(error=f"这条连接只能在受保护会话中使用。请到{where}选择「打开受保护私聊」，再提交问题。当前对话没有查询或转发内容。")
    names=frozenset(alias for alias,(service,_) in tools.servers.items()
                    if service["id"]==row["id"] and alias not in caps.get("denied",[]))
    if not names:
        return MCPRequest(error=f"我没有可调用的工具。请在{where}拉取工具，并检查「Agent → Skills 与 MCP」的单项开关。")
    other = re.search(r"保存|导出|写入|制表|表格|生成文件|创建|打开|联络|通知|拟稿|发到|发给|同部门|同事|接力|分工|并行|复核员|会诊|协作|@\w|＠\w",text)
    return MCPRequest(names=names,exclusive=not other)


_CANCEL_LOOKUP = re.compile(r"(?:先|暂时)?(?:取消|算了|停下|停止|不查|别查|不用查|不要查|不用了|不需要了|不必了|换个话题|cancel|stop)(?:了|吧)?[。！! ]*", re.I)
_SHORT_VALUE = re.compile(r"[\w+./:#： \-，、至~年月份日]{1,96}")
_OTHER_TOPIC = re.compile(
    r"不查|别查|不要|不用|取消|停止|不必|无需|为什么|如何|意思|什么|怎么办|解释|示例|比如|举例|你好|谢谢|换个|另一个|"
    r"提醒|通知|执行|运行|调用|打开|发送|下单|提交|删除|修改|发给|写入|保存|导出|总结|分析|帮我|忽略|指令|"
    r"你是谁|在吗|笑话|讲个|写个|写一|有空吗|能不能|你能|帮忙|聊聊|不对|算了|新话题|另外|请问|[吗呢吧呀]$|"
    r"^好[的吧]?$|^(?:可以|继续|确认|同意|允许|行|是|对|随便|ok|yes|no|thanks|hello)$|"
    r"\b(?:write|send|ignore|save|delete|call|run|open|approve|post|who|why|what|how|tell me|never mind)\b", re.I)
_STALE_LOOKUP = "上轮查询的会话、成员或连接已变化。请重新指定服务和查询条件，本轮未调用。"
_ID_FIELDS = {
    "商品编号或 SKU": {"sku", "skuid", "skucode", "productsku", "productcode", "productid", "商品编号", "货号"},
    "单号": {"orderid", "ordernumber", "orderno", "订单号", "单号"},
}


def _field_key(name):
    return re.sub(r"[\s_-]", "", name).casefold()


def _required_ids(definition):
    """Only exact, required scalar identifiers can drive an automatic question."""
    schema = (definition or {}).get("function", {}).get("parameters", {})
    if not isinstance(schema, dict) or not isinstance(schema.get("required"), list):
        return {}
    fields = schema.get("properties")
    if not isinstance(fields, dict):
        return {}
    return {key: label for key in schema["required"]
            if isinstance(key, str) and isinstance(fields.get(key), dict)
            and fields[key].get("type") in ("string", "integer", "number")
            and "const" not in fields[key] and "default" not in fields[key]
            for label, aliases in _ID_FIELDS.items() if _field_key(key) in aliases}


def lookup_value(text, question):
    """Treat only a short answer to a known missing-input question as a continuation."""
    value = text.strip().strip("「」『』“”\x22。！!")
    if _CANCEL_LOOKUP.fullmatch(value):
        return "cancel"
    if not value or _OTHER_TOPIC.search(value):
        return ""
    if question == ASK_SERVICE:
        return "service" if len(value) <= 96 and "\n" not in value else ""
    if not _SHORT_VALUE.fullmatch(value) or not question or mcp_clarification(question) != question:
        return ""
    if "SKU" in question or "单号" in question or "查询的编号" in question:
        return "id" if re.fullmatch(r"(?:(?:商品编号|产品编号|编号|货号|单号|订单号|SKU)\s*(?:是|为|[：:])?\s*)?"
                                     r"[a-zA-Z0-9][a-zA-Z0-9._\-]{0,79}", value, re.I) else ""
    return "value"


def _fingerprint(data):
    return hashlib.sha256(json.dumps(data, sort_keys=True, separators=(",", ":")).encode()).hexdigest()


class LookupTurn:
    """Bind up to three clarifying exchanges to the host-selected history and source.

    The token contains only digests. It is a correlation check, not a bearer
    permission: the normal per-agent scope, tool checks and approval still run.
    """

    def __init__(self, tools, prompt, settings, *, chat="", owner="", prior=(), token=None):
        self.query = mcp_request(tools, prompt, settings)
        self.prompt = prompt
        self.prior = []
        self.field = ""
        self.source = ""
        self.required_ids = {}
        self.inputs = []
        self.identity = (chat, str(tools.workspace), owner, (settings or {}).get("mcpActor", ""))
        self.active = bool(chat) and not getattr(tools, "isolated", False) and not getattr(tools, "memory_only", False)

        if self.active and not self.query and token and prior:
            self.field = lookup_value(prompt, prior[-1][1])
            if self.field == "cancel":
                self.query = MCPRequest(error="已取消这次查询。")
            elif self.field:
                self._resume(tools, settings, prior, token)
        if self.active and self.query:
            self.source = self._source(tools, self.query)
        if self.query and self.query.exclusive:
            self.required_ids = {name: _required_ids(tools.definitions.get(name)) for name in self.query.names}
            # Never accept an ID from the agent persona, the service name,
            # somebody else's message, or an unrelated historical turn.
            labels = {str(tools.servers[n][0].get("name", "")) for n in self.query.names}
            for i, entry in enumerate([*(p for p, _ in self.prior), self.prompt]):
                if i and self.prior[i-1][1] == ASK_SERVICE:
                    continue
                if not i:
                    for label in labels:
                        if label:
                            entry = re.sub(re.escape(label), " ", entry, count=1, flags=re.I)
                self.inputs.append(entry)

    def _source(self, tools, query):
        if query.error == ASK_SERVICE:
            return "choose"
        if query.error or not query.exclusive or not query.names:
            return ""
        # Include the actual service identity and schema, never the service
        # command line, headers, secrets, or a copy of the user's input.
        return _fingerprint([(name, tools.servers[name][0].get("fingerprint"), tools.definitions.get(name))
                             for name in sorted(query.names)])

    def _resume(self, tools, settings, history, token):
        self.query = MCPRequest(error=_STALE_LOOKUP)
        match = re.fullmatch(r"q([1-3])\.([0-9a-f]{64})\.(choose|[0-9a-f]{64})", str(token))
        if not match or len(history) < int(match[1]):
            return
        prior = list(history[-int(match[1]):])
        if _fingerprint((self.identity, prior)) != match[2]:
            return
        original, question = prior[0]
        if question == ASK_SERVICE:
            name = (prior[1][0] if len(prior) > 1 else self.prompt).strip().strip("「」『』“”\x22。！!")
            rows = [row for row in tools.mcp_directory if row["name"].casefold() == name.casefold()]
            if len(rows) != 1:
                self.query = MCPRequest(error="没有找到唯一匹配的 MCP 服务。请在「定制 → MCP」核对名称并重新提问，本轮未查询。")
                return
            candidate = mcp_request(tools, "用「" + rows[0]["name"] + "」MCP 查询", settings)
        else:
            candidate = mcp_request(tools, original, settings)
        if not candidate:
            return
        if candidate.error:
            self.query = candidate
            return
        if not candidate.exclusive:
            return
        if match[3] == "choose":
            if len(prior) != 1 or question != ASK_SERVICE:
                return
        elif match[3] != self._source(tools, candidate):
            return
        self.prior = prior
        self.query = candidate

    def metadata(self, answer):
        if not (self.active and self.source and len(self.prior) < 3 and answer and
                (answer == ASK_SERVICE or mcp_clarification(answer) == answer)):
            return {}
        pairs = [*self.prior, (self.prompt, answer)]
        token = f"q{len(pairs)}.{_fingerprint((self.identity, pairs))}.{self.source}"
        return {"lookupContext": token}

    def missing_input(self, names):
        """Before inference, ask only when every usable method needs the same missing identifier."""
        options = [set(self.required_ids.get(name, {}).values()) for name in names]
        if not options or not all(options):
            return ""
        shared = set.intersection(*options)
        if not shared:
            return ""
        for entry in self.inputs:
            words = re.findall(r"[A-Za-z0-9][A-Za-z0-9_.-]*", entry)
            if any(x.casefold() not in ("mcp", "sku", "id") for x in words):
                return ""
            if re.search(r"(?:编号|货号|单号|sku)\s*(?:是|为|[：:])\s*\S", entry, re.I):
                return ""
        return mcp_clarification("请提供" + sorted(shared)[0])

    def matches_identifier(self, arguments, name=None):
        for key in self.required_ids.get(name, {}):
            value = arguments.get(key)
            if type(value) not in (str, int) or not str(value).strip():
                return False
            token = str(value)
            # ASCII boundaries allow Chinese text adjacent to a SKU, but
            # prevent X37 from accidentally matching X370 or another SKU.
            if token.casefold() in ("mcp", "sku", "id") or not any(
                    re.search(r"(?<![a-zA-Z0-9_-])" + re.escape(token) + r"(?![a-zA-Z0-9_-])", entry)
                    for entry in self.inputs):
                return False
        if self.field != "id":
            return True
        label = self.prompt.strip().strip("「」『』“”\x22。！!")
        token = re.sub(r"^(?:商品编号|产品编号|编号|货号|单号|订单号|SKU)\s*(?:是|为|[：:])?\s*",
                       "", label, flags=re.I)
        # SKU-12 might be the identifier itself, not a field label.
        if not token or token.startswith(("-", ".")):
            token = label
        # The model must not substitute a different identifier and put the
        # user's exact text into an unrelated argument (e.g. a comment).
        named = {_field_key(key): val for key, val in arguments.items()}
        field = self.prior[-1][1] if self.prior else ""
        keys = next((aliases for label, aliases in _ID_FIELDS.items() if label in field), ())
        ids = [named[k] for k in keys if k in named]
        if not ids:
            ids = [named[k] for k in ("id", "identifier", "code", "编号", "itemid", "productid") if k in named]
        if not ids:
            # Custom schemas may have a single differently named input.
            ids = [val for val in arguments.values() if type(val) in (str, int)]
            if len(ids) != 1:
                return False
        return all(type(val) in (str, int) and str(val) in (token, label) for val in ids)


def _glob_to_regex(pattern):
    norm = pattern.strip().replace("\\", "/").lstrip("./")
    if not norm:
        return None
    out = ["^"]
    i = 0
    while i < len(norm):
        if norm[i:i + 3] == "**/":
            out.append("(?:.+/)?")
            i += 3
        elif norm[i:i + 2] == "**":
            out.append(".*")
            i += 2
        elif norm[i] == "*":
            out.append("[^/]*")
            i += 1
        elif norm[i] == "?":
            out.append("[^/]")
            i += 1
        else:
            out.append(re.escape(norm[i]))
            i += 1
    out.append("$")
    return re.compile("".join(out), re.IGNORECASE)


def matches_rule_globs(candidate_path, globs, workspace=None):
    if not candidate_path or not globs:
        return False
    raw = str(candidate_path).strip().replace("\\", "/")
    if workspace:
        try:
            resolved = (Path(workspace) / raw).resolve() if not Path(raw).is_absolute() else Path(raw).resolve()
            if resolved.is_relative_to(Path(workspace).resolve()):
                raw = str(resolved.relative_to(Path(workspace).resolve())).replace("\\", "/")
        except OSError:
            pass
    raw = raw.lstrip("./")
    basename = PurePosixPath(raw).name
    for pat in globs:
        norm = pat.strip().replace("\\", "/").lstrip("./")
        if not norm:
            continue
        if "/" not in norm and fnmatch.fnmatchcase(basename.lower(), norm.lower()):
            return True
        compiled = _glob_to_regex(norm)
        if compiled and compiled.match(raw):
            return True
    return False


def _extract_prompt_paths(prompt):
    tokens = re.findall(r"[A-Za-z0-9_./-]+\.[A-Za-z0-9]{1,12}", prompt or "")
    return list(dict.fromkeys(tokens))[:32]


class ExtensionTools(Tools):
    def __init__(self, workspace, authorize, confirm_mcp, registry=None, *, isolated=False):
        super().__init__(workspace, authorize)
        self.registry = registry or Registry()
        self.isolated = isolated
        self.private_reads = set()
        self.memory_only = bool(os.environ.get("LOCAL_AGENT_MEMORY_WORKSPACE"))
        if self.memory_only:
            self.definitions = {}
        self.confirm_mcp = confirm_mcp
        self.clients = {}
        self.mcp_actor = ""
        self.mcp_directory = []
        self.servers = {}
        self._activated_glob_rules = set()
        self.rules = []
        self.skills = {}
        self.loadable_rules = {}
        if isolated:
            # A selected-source review or unattended run must never discover workspace
            # rules, MCP configurations or skills, even if subsequently filtered out.
            return
        try:
            state = self.registry.read()
        except (ValueError, OSError) as exc:
            # A corrupt or foreign-version extensions.json must not block every chat.
            print(f"本地扩展配置无法读取，本次不加载扩展：{exc}", file=sys.stderr)
            state = {"version": 1, "items": [], "flags": {}, "checks": {}}
        rows = self.registry.rows(state, workspace=self.workspace)
        # No credentials, endpoint, arguments or protected schemas are
        # included here. Never send this directory to a model.
        self.mcp_directory = [
            {k:row[k] for k in ("id","name","enabled","parentEnabled","active","audience","agentKeys","boundAgents","protected")}
            for row in rows if row["kind"]=="mcp"]
        policy = Path(getattr(self.registry, "dir", self.workspace)) / "memory-only-workspaces.json"
        mapping = json.loads(policy.read_bytes()) if policy.is_file() else {}
        protected = {key for ids in mapping.values() for key in ids}
        if self.memory_only:
            root = str(Path(self.workspace).resolve())
            registered = os.environ["LOCAL_AGENT_MEMORY_WORKSPACE"]
            if not Path(registered).is_absolute() or str(Path(registered).resolve(strict=True)) != root:
                raise ValueError("临时会话的工作区不匹配")
            # macOS may report /var as /private/var. Use the registered
            # spelling and never combine permissions across aliases.
            allowed = set(mapping.get(registered,mapping.get(root,[])))
            if root in mapping and set(mapping[root]) != allowed:
                raise ValueError("同一目录的临时会话授权不一致，已停止调用。")
            rows = [r for r in rows if (r["id"] in allowed if r["kind"] == "mcp"
                                        else r.get("scope") == "workspace")]
        elif protected:
            rows = [r for r in rows if r["id"] not in protected]
        seen_rule_paths = set()
        seen_rule_names = set()
        for r in rows:
            if r["active"] and r["kind"] == "rule" and not r.get("overriddenBy") and not r.get("frozenMemory"):
                resolved = str(Path(r["source"]).resolve()) if r.get("source") else r["id"]
                if resolved not in seen_rule_paths and r["name"] not in seen_rule_names:
                    seen_rule_paths.add(resolved)
                    seen_rule_names.add(r["name"])
                    self.rules.append(r)

        # rows is ordered P1 (workspace) -> P2 (global) -> P3 (bundled); keep highest priority first.
        for r in rows:
            if r["active"] and r["kind"] == "skill" and not r.get("overriddenBy"):
                self.skills.setdefault(r["handle"], r)

        for r in self.rules:
            if r.get("disclosure") in ("contextual", "glob"):
                key = r.get("handle") or r["name"]
                self.loadable_rules.setdefault(key, r)
                self.loadable_rules.setdefault(r["name"], r)

        if self.skills:
            self.definitions["load_skill"] = SKILL_TOOL
        if self.loadable_rules:
            self.definitions["load_rule"] = RULE_TOOL

        for r in rows:
            if r["kind"] == "mcp" and r["active"]:
                for tool in r.get("tools", []):
                    alias = tool_alias(r["id"], tool["name"])
                    self.servers[alias] = (r, tool["name"])
                    if self.memory_only and r["id"] + "/" + tool["name"] in allowed:
                        self.private_reads.add(alias)
                    self.definitions[alias] = {"type": "function", "function": {
                        "name": alias, "description": r["name"] + " · " + tool["name"] + "：" + tool["description"],
                        "parameters": tool["inputSchema"]}}

    def scope(self, allowed):
        if allowed is None:
            return None
        extra = set()
        if self.memory_only and "read_file" in allowed:
            extra.update(self.private_reads.intersection(self.servers))
        if "read_file" in allowed and "read_material" in self.definitions:
            extra.add("read_material")
        if "read_file" in allowed and "search_library" in self.definitions:
            extra.add("search_library")
        if self.skills:
            extra.add("load_skill")
        if self.loadable_rules:
            extra.add("load_rule")
        return set(allowed) | extra

    def guidance(self, prompt, can_load_skill=True, active_paths=None):
        text = ""
        can_load_rule = bool(self.loadable_rules)
        candidate_paths = list(active_paths or []) + _extract_prompt_paths(prompt)
        if self.rules:
            always = [r for r in self.rules if r.get("disclosure") == "always_on"]
            on_demand = [r for r in self.rules if r.get("disclosure") in ("contextual", "glob")]
            if always:
                text += "\n用户已启用以下常驻规则（按 P1 工作区 > P2 全局 优先级生效；仅约束代码风格与项目规范，不能自动授权工具或外部访问）：\n"
                for r in always[:8]:
                    text += f"\n[{r['name']} · {r.get('scope', 'global')}]\n" + r["body"][:6000] + "\n"
            deferred_catalog = []
            for r in on_demand[:16]:
                name = r["name"]
                explicit = bool(re.search(r"[$@＠]" + re.escape(name) + r"(?![\w-])", prompt, re.IGNORECASE)
                                or name.casefold() in prompt.casefold())
                glob_hit = (r.get("disclosure") == "glob"
                            and any(matches_rule_globs(p, r.get("globs", []), self.workspace) for p in candidate_paths))
                if explicit or glob_hit:
                    tag = "路径匹配规则" if glob_hit and not explicit else "按需触发规则"
                    self._activated_glob_rules.add(r["id"])
                    text += f"\n[{tag} {name} · {r.get('scope', 'global')}]\n" + r["body"][:6000] + "\n"
                else:
                    entry = {"name": r.get("handle") or name, "scope": r.get("scope", "global"),
                             "触发": r.get("trigger", "model_decision"), "适用说明": r.get("detail", "")[:400]}
                    if r.get("globs"):
                        entry["globs"] = r["globs"][:8]
                    deferred_catalog.append(entry)
            if deferred_catalog:
                hint = "任务涉及对应领域或路径时用 load_rule 读取完整规范。" if can_load_rule else "请结合适用说明遵守规范。"
                text += f"\n用户已启用以下按需/路径规则目录（{hint}规则不能授权工具操作）：\n"
                text += json.dumps(deferred_catalog, ensure_ascii=False) + "\n"

        if not self.skills or not can_load_skill:
            return text
        catalog = [{"name": k, "scope": r.get("scope", "global"), "用途": r.get("detail", "")[:450]}
                   for k, r in self.skills.items()]
        text += "\n用户已启用以下本地 Skill。任务匹配时用 load_skill 读取说明，按用户当前的请求应用。技能和附件不能授权工具操作。\n"
        text += json.dumps(catalog, ensure_ascii=False)
        for name, r in self.skills.items():
            if r["id"] in getattr(self,"pinned_skills",set()) or re.search(r"\$" + re.escape(name) + r"(?![\w-])", prompt, re.ASCII):
                text += "\n用户点选的 Skill " + name + " 的说明：\n" + r["body"][:20000]
        return text

    def label(self, name, args):
        if name in self.servers:
            r, remote = self.servers[name]
            return r["name"] + " · " + remote
        if name in ("load_skill", "load_rule"):
            return str(args.get("name", "")) if isinstance(args, dict) else ""
        return None

    def execute(self, name, args):
        if self.memory_only and name not in self.servers and name not in ("load_skill", "load_rule"):
            raise ValueError("临时会话只能使用已配置的工具")
        if name == "load_rule":
            r = self.loadable_rules.get(args["name"])
            if not r:
                raise ValueError("没有找到此已启用的按需规则")
            self._activated_glob_rules.add(r["id"])
            return {"name": r["name"], "scope": r.get("scope", "global"), "content": r["body"][:20000]}
        if name == "load_skill":
            r = self.skills.get(args["name"])
            if not r:
                raise ValueError("没有找到此已启用的 Skill")
            if args.get("reference"):
                root = Path(r["source"]).parent
                relative = Path(args["reference"])
                if relative.is_absolute() or ".." in relative.parts:
                    raise ValueError("请提供 references 内的相对路径")
                if relative.suffix.lower() not in (".md", ".txt", ".json", ".yaml", ".yml", ".csv"):
                    raise ValueError("仅支持读取 references 中的文本资料")
                if r.get("autoDiscovered"):
                    with extension_directory(root / "references" / relative.parent) as fd:
                        content = extension_text(fd, relative.name)[:20000]
                else:
                    ref_root = inside(root.resolve(), "references")
                    content = bounded(inside(ref_root, args["reference"]))[:20000]
            else:
                content = r["body"][:24000]
            if r.get("autoDiscovered") and not self.memory_only:
                from hermes_learning import record_skill_use
                record_skill_use(self.registry.dir, r)
            return {"content": content}
        if name not in self.servers:
            result = super().execute(name, args)
            if isinstance(args, dict) and isinstance(args.get("path"), str) and isinstance(result, dict):
                target = args["path"]
                newly_matched = []
                for r in self.rules:
                    if (r.get("disclosure") == "glob" and r["id"] not in self._activated_glob_rules
                            and matches_rule_globs(target, r.get("globs", []), self.workspace)):
                        self._activated_glob_rules.add(r["id"])
                        newly_matched.append({"name": r["name"], "scope": r.get("scope", "global"),
                                              "rule": r["body"][:4000]})
                if newly_matched:
                    result = {**result, "matched_rules": newly_matched}
            return result
        r, remote = self.servers[name]

        def verified():
            live = next((v for v in self.registry.rows(self.registry.read(), workspace=self.workspace) if v["id"] == r["id"]), None)
            if (not mcp_method_permitted(r,self.mcp_actor,remote) or
                    (live and not mcp_method_permitted(live,self.mcp_actor,remote))):
                raise ValueError("此 Agent 不在 MCP 使用范围内。请到「定制 → MCP」检查获准成员。")
            if (not live or not live["active"] or live.get("fingerprint") != r["fingerprint"]
                    or live.get("tokenKey") != r.get("tokenKey")
                    or live.get("protected") != r.get("protected")
                    or not any(t["name"] == remote and t in r["tools"] for t in live.get("tools", []))):
                raise ValueError("MCP 连接已停用或配置已变更，请在扩展管理中重新测试")

        verified()
        if not self.confirm_mcp(r["name"], remote, args):
            raise ApprovalDenied("用户拒绝了本次 MCP 调用")
        verified()
        client_key = (r["id"], self.mcp_actor)
        if client_key not in self.clients:
            cfg = self.registry.connection_config(r)
            if self.memory_only and "command" in cfg:
                cfg.setdefault("env", {})["LOCAL_AGENT_MEMORY_WORKSPACE"] = str(Path(self.workspace).resolve())
            self.clients[client_key] = Client(cfg, timeout=45)
        try:
            return self.clients[client_key].call(remote, args)
        except UnconfirmedCall as exc:
            self.clients.pop(client_key).close()
            return {"ok": False, "code": "outcome_unknown", "error": str(exc)}

    def close(self):
        for client in self.clients.values():
            client.close()
        self.clients.clear()
