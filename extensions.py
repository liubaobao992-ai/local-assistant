"""Local extension registrations. Sources stay in place; only explicit MCP probes start servers."""

import contextlib
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import tempfile
import time
from urllib.parse import urlsplit
import uuid

from extension_keychain import token
from materials import local_path, restricted
from mcp_client import Client

BUNDLED = Path(__file__).resolve().parent / "bundled" / "clock"
CLOCK_ITEM = {"id": "builtin-clock", "kind": "plugin", "bundled": True, "name": "本机时钟"}
MAX_SOURCE = 1024 * 1024
NAME = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
VARIABLE = re.compile(r"\$\{([A-Za-z_][A-Za-z0-9_]*)\}")


@contextlib.contextmanager
def extension_directory(path, *, create=False, lock=False):
    """Pin every component for auto-discovery, learning and replacement, including missing parents."""
    path = local_path(Path(path).expanduser().absolute())
    if ".." in path.parts or restricted(path):
        raise ValueError("扩展路径无效或受保护")
    flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
    fd = os.open(path.anchor, flags)
    try:
        for part in path.parts[1:]:
            if create:
                try:
                    os.mkdir(part, mode=0o700, dir_fd=fd)
                except FileExistsError:
                    pass
            child = os.open(part, flags, dir_fd=fd)
            os.close(fd)
            fd = child
        if lock:
            fcntl.flock(fd, fcntl.LOCK_EX)
        yield fd
    finally:
        os.close(fd)


def extension_text(fd, filename, limit=MAX_SOURCE):
    """Read only a single, ordinary UTF-8 file below an already pinned directory."""
    if Path(filename).name != filename or filename in ("", ".", ".."):
        raise ValueError("无效文件名")
    source = os.open(filename, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=fd)
    with os.fdopen(source, "rb") as stream:
        info = os.fstat(source)
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1 or info.st_size > limit:
            raise ValueError("扩展须为大小符合限制、无链接的普通文件")
        data = stream.read(limit + 1)
        if len(data) != info.st_size or os.fstat(source).st_mtime_ns != info.st_mtime_ns:
            raise ValueError("扩展内容已变更，请刷新")
    return data.decode("utf-8")


def bounded(path, limit=MAX_SOURCE):
    with Path(path).open("rb") as stream:
        data = stream.read(limit + 1)
    if len(data) > limit:
        raise ValueError(f"文件超过大小上限：{Path(path).name}")
    return data.decode("utf-8-sig")


def json_file(path):
    obj = json.loads(bounded(path))
    if not isinstance(obj, dict):
        raise ValueError(f"{Path(path).name} 须包含一个 JSON 对象")
    return obj


def inside(root, relative):
    if not isinstance(relative, str):
        raise ValueError("插件清单中的组件路径无效")
    path = (root / relative).resolve()
    if not path.is_relative_to(root):
        raise ValueError("插件组件路径超出插件目录")
    return path


def skill(path, *, content=None):
    if content is None:
        content = bounded(path)
    lines = content.splitlines()
    if not lines or lines[0].strip() != "---":
        raise ValueError("SKILL.md 须包含 name 和 description 的 YAML 文件头")
    try:
        end = next(i for i in range(1, len(lines)) if lines[i].strip() == "---" and not lines[i].startswith(" "))
    except StopIteration as exc:
        raise ValueError("SKILL.md 缺少文件头的结束标记") from exc
    fields = _frontmatter(lines[1:end], ("name", "description"))
    if not fields.get("name") or not fields.get("description") or len(fields["name"]) > 100:
        raise ValueError("SKILL.md 需要有效的 name 和 description")
    if not any(x.strip() for x in lines[end + 1:]):
        raise ValueError("SKILL.md 缺少技能正文")
    return fields["name"], fields["description"][:1600], "\n".join(lines[end + 1:]).strip()


def _frontmatter(header_lines, allowed_keys):
    fields = {}
    pattern = re.compile(r"^(" + "|".join(allowed_keys) + r"):\s*(.*)$")
    for i, line in enumerate(header_lines):
        match = pattern.match(line)
        if not match:
            continue
        key, value = match.groups()
        continuation = []
        for part in header_lines[i + 1:]:
            if part and not part[0].isspace():
                break
            continuation.append(part.strip())
        if value in (">", ">-", ">+", "|", "|-", "|+"):
            value = ""
        value = " ".join(x for x in [value, *continuation] if x).strip()
        if value[:1] and value[0] in "'\"" and value[-1:] == value[0]:
            try:
                decoded = json.loads(value) if value[0] == '"' else None
            except ValueError:
                decoded = None
            value = decoded if isinstance(decoded, str) else value[1:-1]
        fields[key] = value
    return fields


def _parse_globs(raw):
    if not raw:
        return []
    cleaned = raw.strip()
    if cleaned.startswith("[") and cleaned.endswith("]"):
        cleaned = cleaned[1:-1]
    parts = [p.strip().strip("'\"") for p in re.split(r"[,\n]+", cleaned) if p.strip()]
    if len(parts) == 1 and " " in parts[0]:
        parts = [p.strip().strip("'\"") for p in parts[0].split() if p.strip()]
    return [p[:160] for p in parts if p and "\x00" not in p][:24]


def rule_doc(path, *, content=None):
    file_path = Path(path)
    if file_path.suffix.lower() != ".md":
        raise ValueError("规则文件须为 Markdown (.md)")
    if content is None:
        content = bounded(file_path)
    lines = content.splitlines()
    fields = {}
    body_lines = lines
    if lines and lines[0].strip() == "---":
        end = next((i for i in range(1, len(lines)) if lines[i].strip() == "---" and not lines[i].startswith(" ")), None)
        if end is not None:
            fields = _frontmatter(lines[1:end], ("name", "description", "trigger", "globs", "paths"))
            body_lines = lines[end + 1:]
    body = "\n".join(body_lines).strip()
    if not body:
        raise ValueError("规则文件缺少正文内容")
    default_name = file_path.name if file_path.name in ("AGENTS.md", "GEMINI.md", "SOUL.md") else file_path.stem
    name = (fields.get("name") or default_name).strip()[:100]
    summary = fields.get("description", "").strip()
    if not summary:
        first = next((ln.lstrip("# ").strip() for ln in body_lines if ln.strip()), "项目规则")
        summary = first[:240]
    globs = _parse_globs(fields.get("globs") or fields.get("paths") or "")
    raw_trigger = fields.get("trigger", "").strip()
    if raw_trigger == "glob" or (not raw_trigger and globs):
        trigger = "glob"
    elif raw_trigger == "model_decision":
        trigger = "model_decision"
    else:
        trigger = "always_on"
    return name, summary[:1600], body, trigger, globs


def servers(obj):
    mapping = obj.get("mcpServers", obj)
    if not isinstance(mapping, dict) or not mapping or not all(isinstance(k, str) and k and isinstance(v, dict)
                                                               for k, v in mapping.items()):
        raise ValueError("MCP 配置需要非空的 mcpServers 对象")
    return mapping


def fingerprint(obj):
    return hashlib.sha256(json.dumps(obj, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def actor_key(value):
    """Use the same stable identities as the desktop conversation roster, never display names."""
    if not isinstance(value, str):
        return ""
    if value == "assistant":
        return value
    prefix, separator, member = value.partition("/")
    if not separator or not member or len(member) > 256 or "/" in member or any(ord(c) < 32 for c in member):
        return ""
    try:
        if prefix == "agent":
            return "agent/" + str(uuid.UUID(member)).upper()
        return str(uuid.UUID(prefix)).upper() + "/" + member
    except ValueError:
        return ""


def audience(mode, keys):
    if mode not in ("all", "selected") or not isinstance(keys, list) or len(keys) > 4096:
        raise ValueError("请选择所有 Agent 或指定 Agent")
    ids = [actor_key(k) for k in keys]
    if any(not k for k in ids) or (mode == "all" and ids):
        raise ValueError("成员身份无效，请刷新后重新选择")
    return {"audience":mode, "agentKeys":list(dict.fromkeys(ids))}


def mcp_permitted(record, actor):
    """Apply the registry grant independently of the model and of personal switches."""
    mode = record.get("audience", "all")
    key = actor_key(actor)
    if mode == "bound":
        owners = record.get("boundAgents", ())
        # Legacy named routes without a permanent ID are validated by the
        # private bridge. A new grant cannot survive a switch back to bound.
        return key in owners or (not owners and not actor)
    if mode == "all":
        return not record.get("protected") or bool(key)
    return mode == "selected" and bool(key) and key in record.get("agentKeys", ())


def mcp_method_permitted(record, actor, method):
    if not mcp_permitted(record, actor):
        return False
    if not record.get("protected") or record.get("audience") == "bound":
        return True
    return (actor_key(actor) in record.get("boundAgents", ()) or
            method in record.get("protectedReads", ()))


def protected_routes(directory):
    """Return non-secret scope metadata. No paths, planner data or tool arguments leave this function."""
    try:
        with extension_directory(directory) as fd:
            try:
                data = json.loads(extension_text(fd,"memory-only-workspaces.json"))
            except FileNotFoundError:
                return {}
            if not isinstance(data, dict) or any(not isinstance(v, list) or
                    not all(isinstance(s, str) for s in v) for v in data.values()):
                raise ValueError("受保护工作区的授权格式无效")
            servers = {item: {"owners": [],"reads": set()} for entries in data.values()
                       for item in entries if "/" not in item}
            try:
                route_map = json.loads(extension_text(fd, "private-mcp-routes.json", 16*MAX_SOURCE))
            except FileNotFoundError:
                return servers
            if not isinstance(route_map, dict):
                raise ValueError("受保护工作区的连接格式无效")
            for path, config in route_map.items():
                if not isinstance(config, dict):
                    raise ValueError("受保护工作区的连接内容无效")
                key = config.get("server")
                if key in servers and key in data.get(path, []):
                    owner = actor_key("agent/" + str(config.get("executorID","")))
                    if owner and owner not in servers[key]["owners"]:
                        servers[key]["owners"].append(owner)
                    servers[key]["reads"].update(value[len(key)+1:] for value in data[path]
                                                  if value.startswith(key+"/"))
            return servers
    except FileNotFoundError:
        return {}


def merge_form(previous, fields):
    """Keep settings the small native editor cannot display, only for the original endpoint."""
    if not isinstance(fields, dict):
        raise ValueError("MCP 连接配置无效")
    if "url" in fields:
        if previous.get("url") != fields["url"]:
            return fields
    elif previous.get("command") != fields.get("command") or previous.get("args", []) != fields.get("args", []):
        return fields
    result = {**previous, **fields}
    if not result.get("cwd"):
        result.pop("cwd",None)
    if "args" not in previous and not result.get("args"):
        result.pop("args",None)
    return result


def config_for(obj, root, resolve_env=False):
    if not isinstance(obj, dict):
        raise ValueError("MCP 连接配置无效")

    def expand(s):
        if not isinstance(s, str) or "\x00" in s:
            raise ValueError("MCP 配置值须为字符串")
        def replacement(match):
            key = match[1]
            if key in ("CLAUDE_PLUGIN_ROOT", "CODEX_PLUGIN_ROOT", "PLUGIN_ROOT"):
                return str(root)
            if not resolve_env:
                return match[0]
            if key not in os.environ:
                raise ValueError(f"未设置 MCP 所需环境变量 {key}")
            return os.environ[key]
        return VARIABLE.sub(replacement, s)

    def strings(user_obj):
        if not isinstance(user_obj, dict) or not all(isinstance(k, str) and isinstance(v, str) for k,v in user_obj.items()):
            raise ValueError("MCP 的环境变量或请求头格式无效")
        return {k: expand(v) for k,v in user_obj.items()}

    kind = obj.get("type") or ("http" if "url" in obj else "stdio")
    if kind in ("http", "streamable-http", "streamable_http"):
        url = expand(obj.get("url", "")).strip()
        parsed = urlsplit(url)
        if (parsed.scheme not in ("http", "https") or not parsed.hostname or parsed.username or parsed.password
                or parsed.fragment or parsed.scheme == "http" and parsed.hostname not in ("localhost", "127.0.0.1", "::1")):
            raise ValueError("远程服务需要 HTTPS，本机服务也可使用 HTTP 回环地址")
        headers = strings(obj.get("headers", obj.get("http_headers", {})))
        refs = obj.get("env_http_headers", {})
        if not isinstance(refs, dict):
            raise ValueError("env_http_headers 格式无效")
        for header, key in refs.items():
            if not isinstance(key, str) or not NAME.fullmatch(key):
                raise ValueError("请求头的环境变量名无效")
            headers[header] = expand("${" + key + "}")
        bearer = obj.get("bearer_token_env_var", "")
        if bearer:
            if not isinstance(bearer, str) or not NAME.fullmatch(bearer):
                raise ValueError("令牌环境变量名无效")
            headers["Authorization"] = "Bearer " + expand("${" + bearer + "}")
        forbidden = {"host", "content-length", "transfer-encoding", "mcp-session-id", "mcp-protocol-version", "accept", "content-type"}
        if any(not re.fullmatch(r"[a-zA-Z0-9_-]+", k) or k.lower() in forbidden or "\r" in v or "\n" in v for k,v in headers.items()):
            raise ValueError("请求头包含无效或保留的字段")
        return {"url": url, "headers": headers}
    if kind != "stdio":
        raise ValueError(f"暂不支持此 MCP 传输方式：{kind}")
    cmd = expand(obj.get("command", "")).strip()
    args = obj.get("args", [])
    if not cmd or not isinstance(args, list):
        raise ValueError("本机 MCP 需要可执行文件和参数数组")
    if "/" in cmd and not os.path.isabs(cmd):
        cmd = str((root / os.path.expanduser(cmd)).resolve())
    cwd = Path(expand(obj.get("cwd", str(root)))).expanduser()
    env = strings(obj.get("env", {}))
    for key in obj.get("env_vars", []):
        if not isinstance(key, str) or not NAME.fullmatch(key):
            raise ValueError("环境变量名无效")
        env[key] = expand("$" + "{" + key + "}")
    return {"command": cmd, "args": [expand(arg) for arg in args], "cwd": str((root / cwd).resolve()), "env": env}


def row(key, kind, name, source, parent=None, **values):
    return {"id": key, "kind": kind, "name": name, "source": str(source), "parent": parent, **values}


def skill_row(key, path, parent=None, *, content=None):
    name, desc, body = skill(path, content=content)
    return row(key, "skill", name, path, parent, detail=desc, body=body, disclosure="progressive")


def rule_row(key, path, parent=None, *, content=None):
    name, desc, body, trigger, globs = rule_doc(path, content=content)
    disclosure = "glob" if trigger == "glob" else ("contextual" if trigger == "model_decision" else "always_on")
    return row(key, "rule", name, path, parent, detail=desc, body=body, trigger=trigger,
               disclosure=disclosure, globs=globs)


def server_row(key, name, settings, root, source, parent=None):
    info = row(key, "mcp", name, source, parent, raw=settings, root=str(root))
    try:
        config = config_for(settings, root)
        if "url" in config:
            parsed = urlsplit(config["url"])
            info.update(detail="Streamable HTTP · " + (parsed.hostname or ""), transport="Streamable HTTP")
        else:
            info.update(detail="标准输入输出 · " + Path(config["command"]).name, transport="stdio")
        info["fingerprint"] = fingerprint(config)
    except (ValueError, TypeError) as exc:
        info["problem"] = str(exc)
    return info


def plugin_rows(item, root):
    manifest = next((root / folder / "plugin.json" for folder in (".codex-plugin", ".claude-plugin")
                     if (root / folder / "plugin.json").is_file()), None)
    if not manifest:
        raise ValueError("请选择含 .codex-plugin/plugin.json 或 .claude-plugin/plugin.json 的插件目录")
    spec = json_file(manifest)
    name = spec.get("name")
    if not isinstance(name, str) or not name:
        raise ValueError("插件清单缺少名称")
    key = item["id"]
    interface = spec.get("interface")
    display = interface.get("displayName") if isinstance(interface, dict) else None
    parent = row(key, "plugin", display or name, root, detail=str(spec.get("description", ""))[:1600])
    result = [parent]
    paths = spec.get("skills", "skills" if (root / "skills").is_dir() else [])
    for rel in ([paths] if isinstance(paths, str) else paths):
        base = inside(root, rel)
        if base.is_file() and base.name == "SKILL.md":
            files = [base]
        elif (base / "SKILL.md").is_file():
            files = [base / "SKILL.md"]
        elif base.is_dir():
            files = sorted(base.glob("*/SKILL.md"))
        else:
            raise ValueError("找不到插件声明的 Skill 路径")
        for path in files:
            path = inside(root, str(path))
            child = key + ":s:" + str(path.relative_to(root))
            if not any(x["id"] == child for x in result):
                result.append(skill_row(child, path, key))
    definitions = spec.get("mcpServers", ".mcp.json" if (root / ".mcp.json").is_file() else [])
    for entry in (definitions if isinstance(definitions, list) else [definitions]):
        source = inside(root, entry) if isinstance(entry, str) else manifest
        for server, cfg in servers(json_file(source) if isinstance(entry, str) else entry).items():
            child = key + ":m:" + server
            if any(x["id"] == child for x in result):
                raise ValueError("插件内有同名 MCP 服务")
            result.append(server_row(child, server, cfg, root, source, key))
    if len(result) == 1:
        raise ValueError("此插件没有提供可加载的 Skill 或 MCP 工具服务")
    return result


def expand_item(item):
    key, kind = item["id"], item["kind"]
    source = str(BUNDLED) if item.get("bundled") else item.get("path", "")
    path = Path(source)
    content = None
    if item.get("auto") or item.get("frozenMemory"):
        with extension_directory(path.parent) as fd:
            content = extension_text(fd, path.name).removeprefix("\ufeff")
    if kind == "rule":
        return [rule_row(key, path, content=content)]
    if kind == "skill":
        entry = skill_row(key, path, content=content)
        if content is not None:
            from hermes_learning import skills_guard
            problem = skills_guard(content) or skills_guard(entry["detail"] + "\n" + entry["body"])
            if problem:
                raise ValueError(problem)
        return [entry]
    if kind == "plugin":
        return plugin_rows(item, path)
    if "form" in item:
        record = server_row(key, item["name"], item["form"], Path.home(), "手动配置")
        if item.get("tokenKey"):
            record.update(tokenKey=item["tokenKey"], fingerprint=fingerprint([record.get("fingerprint"), item["tokenKey"]]))
        return [record]
    mapping = servers(json_file(path))
    if item["name"] not in mapping:
        raise ValueError("源配置已移除此服务")
    return [server_row(key, item["name"], mapping[item["name"]], path.parent, path)]


def _ordinary(path):
    try:
        with extension_directory(path.parent) as fd:
            info = os.stat(path.name, dir_fd=fd, follow_symlinks=False)
            return stat.S_ISREG(info.st_mode) and info.st_nlink == 1
    except (OSError, ValueError):
        return False


def _children(path, *, directories=False):
    try:
        with extension_directory(path) as fd, os.scandir(fd) as entries:
            return sorted(path / e.name for e in entries if not e.name.startswith(".") and
                          (e.is_dir(follow_symlinks=False) if directories else e.is_file(follow_symlinks=False)))
    except (OSError, ValueError):
        return []


def discovered_items(root, scope, *, frozen_only=False):
    if not root:
        return []
    base = local_path(Path(root).expanduser().absolute())
    workspace = scope == "workspace"
    prefix = "ws" if workspace else "global"
    discovered = []

    def include(key, kind, path, name, frozen=False):
        discovered.append({"id": f"{prefix}:{kind}:{key}", "kind": kind, "path": str(path),
                           "name": name, "scope": scope, "auto": True, "frozenMemory": frozen})

    for parent in ([base] if workspace else [base / "memories", base]):
        if _ordinary(parent / "SOUL.md"):
            include("SOUL.md", "rule", parent / "SOUL.md", "SOUL.md", True)
            break
    if frozen_only:
        return discovered
    if workspace:
        for name in ("AGENTS.md", "GEMINI.md"):
            if _ordinary(base / name):
                include(name, "rule", base / name, name)
        for path in _children(base / ".agents" / "rules"):
            if path.suffix == ".md" and _ordinary(path):
                include(str(path.relative_to(base)), "rule", path, path.stem)
    skills = (base / ".agents" if workspace else base) / "skills"
    for folder in _children(skills, directories=True):
        path = folder / "SKILL.md"
        if _ordinary(path):
            include(str(path.relative_to(base)) if workspace else folder.name, "skill", path, folder.name)
    return discovered


def workspace_items(workspace):
    return discovered_items(workspace, "workspace")


class Registry:
    def __init__(self, directory=None):
        self.dir = Path(directory or os.environ.get("LOCAL_AGENT_SUPPORT_DIR") or
                        Path.home() / "Library/Application Support/local.mac.LocalAgentDesktop")
        self.path = self.dir / "extensions.json"

    def connection_config(self, record):
        cfg = config_for(record["raw"], Path(record["root"]), True)
        if record.get("tokenKey"):
            cfg["headers"]["Authorization"] = "Bearer " + token(record["tokenKey"], "get")
        return cfg

    def probe_config(self, record):
        """Use the registered runtime when fetching a protected stdio inventory."""
        cfg = self.connection_config(record)
        if record.get("protected") and "command" in cfg and re.fullmatch("[0-9a-f]{32}", record["id"]):
            runtime = self.dir / "AgentWorkspaces" / record["id"]
            if runtime.is_dir() and not runtime.is_symlink() and not runtime.parent.is_symlink():
                with extension_directory(self.dir) as fd:
                    policy = json.loads(extension_text(fd, "memory-only-workspaces.json"))
                if record["id"] in policy.get(str(runtime), []):
                    cfg.setdefault("env", {})["LOCAL_AGENT_MEMORY_WORKSPACE"] = str(runtime)
        return cfg

    @contextlib.contextmanager
    def lock(self):
        # Serialize first creation too. Concurrent O_CREAT|O_NOFOLLOW opens on
        # Darwin can otherwise briefly observe ENOENT on a fresh profile.
        with extension_directory(self.dir, create=True, lock=True) as fd:
            lock = os.open(".extensions.lock", os.O_WRONLY | os.O_CREAT | os.O_NOFOLLOW | os.O_NONBLOCK,
                           0o600, dir_fd=fd)
        try:
            fcntl.flock(lock, fcntl.LOCK_EX)
            yield
        finally:
            os.close(lock)

    def read(self):
        try:
            with extension_directory(self.dir) as fd:
                state = json.loads(extension_text(fd, self.path.name, 16 * MAX_SOURCE))
        except FileNotFoundError:
            return {"version": 1, "items": [dict(CLOCK_ITEM)], "flags": {}, "checks": {}}
        if (not isinstance(state, dict) or state.get("version") != 1 or not isinstance(state.get("items"), list)
                or not isinstance(state.get("flags"), dict) or not isinstance(state.get("checks"), dict)):
            raise ValueError("本地扩展配置格式无效")
        return state

    def save(self, state):
        from local_tools import publish_bytes
        with extension_directory(self.dir) as fd:
            publish_bytes(fd, self.path.name, json.dumps(state, ensure_ascii=False).encode())

    def rows(self, state, workspace=None, *, frozen_only=False, connections_only=False):
        result = []
        policies = state.get("mcpAccess", {})
        if not isinstance(policies, dict):
            raise ValueError("MCP 成员配置无效，请检查本机设置")
        protected = protected_routes(self.dir) if not frozen_only else {}
        # MCP servers come from explicit registrations and plugins. Neither
        # workspace discovery nor an unrelated imported rule should block
        # the service manager while macOS is waiting for folder access.
        discovered = [] if connections_only else (
            discovered_items(workspace, "workspace", frozen_only=frozen_only)
            + discovered_items(self.dir, "global", frozen_only=frozen_only))
        # An existing explicit registration keeps its switch. SOUL uses a stable discovery
        # ID even if imported before support for the frozen snapshot was added.
        registered = {i["path"]: i for i in state["items"] if i.get("path")}
        souls = {i["path"] for i in discovered if i["frozenMemory"]}
        auto_items = [i for i in discovered if i["path"] not in registered or i["frozenMemory"]]
        explicit = [] if frozen_only else [i for i in state["items"] if i.get("path") not in souls]
        if connections_only:
            explicit = [i for i in explicit if i.get("kind") in ("mcp", "plugin")]
        ordered_items = (
            auto_items
            + [i for i in explicit if not i.get("bundled")]
            + [i for i in explicit if i.get("bundled")]
        )
        for item in ordered_items:
            scope = item.get("scope") or ("bundled" if item.get("bundled") else "global")
            priority = 1 if scope == "workspace" else (3 if scope == "bundled" else 2)
            auto_discovered = bool(item.get("auto"))
            try:
                entries = expand_item(item)
            except (ValueError, OSError, TypeError, KeyError) as exc:
                entries = [row(item["id"], item["kind"], item.get("name", "扩展"),
                               item.get("path", ""), problem=str(exc))]
            parent_on = True
            for record in entries:
                key = record["id"]
                default_on = auto_discovered or bool(record["parent"] and record["kind"] == "skill")
                if item.get("frozenMemory"):
                    record.update(name="SOUL.md", frozenMemory=True, disclosure="frozen", trigger="always_on")
                    if item["path"] in registered:
                        default_on = state["flags"].get(registered[item["path"]]["id"], False)
                on = state["flags"].get(key, default_on)
                disclosure = record.get("disclosure") or (
                    "bundle" if record["kind"] == "plugin" else
                    "on_approval" if record["kind"] == "mcp" else
                    "progressive" if record["kind"] == "skill" else "always_on"
                )
                record.update(enabled=on, parentEnabled=parent_on, active=on and parent_on and not record.get("problem"),
                              editable="form" in item or (record["kind"] == "rule" and not record.get("bundled")),
                              bundled=item.get("bundled", False), scope=scope, priority=priority,
                              disclosure=disclosure, autoDiscovered=auto_discovered)
                if record["kind"] == "plugin":
                    parent_on = record["active"]
                if record["kind"] == "mcp":
                    record["protected"] = key in protected
                    record["boundAgents"] = protected.get(key, {}).get("owners", [])
                    record["protectedReads"] = sorted(protected.get(key, {}).get("reads", ()))
                    if key in policies:
                        policy = policies[key]
                        try:
                            record.update(audience(policy.get("audience"),policy.get("agentKeys")))
                        except (AttributeError,ValueError):
                            record.update(audience="selected", agentKeys=[], active=False,
                                          problem="MCP 使用范围无效，请重新选择获准成员。")
                    elif record["protected"]:
                        record.update(audience="bound", agentKeys=record["boundAgents"])
                    else:
                        record.update(audience="all", agentKeys=[])
                    if record["bundled"]:
                        record["fingerprint"] = fingerprint(["builtin-clock", record["raw"]])
                    check = state["checks"].get(key, {})
                    if check.get("fingerprint") == record.get("fingerprint") and check:
                        record.update(tools=check.get("tools", []), checked=check.get("time"), error=check.get("error"),
                                      lastSuccess=check.get("lastSuccess") or (check.get("time") if not check.get("error") else None))
                    record["active"] = bool(record["active"] and record.get("checked") and not record.get("error"))
                result.append(record)
        for kind_key in ("skill", "rule"):
            grouped = {}
            for r in result:
                if r["kind"] == kind_key:
                    grouped.setdefault(r["name"], []).append(r)
            for name, group in grouped.items():
                active_pool = [s for s in group if s["active"]]
                basis = active_pool if active_pool else group
                top = min(s["priority"] for s in basis)
                winners = [s for s in basis if s["priority"] == top]
                primary = winners[0]
                winner_scope = primary["scope"] if len(winners) == 1 and len(group) > 1 else None
                for s in group:
                    is_primary = s is primary and len(winners) == 1
                    s["handle"] = name if is_primary else (name + "-" + fingerprint(s["id"])[:6])
                    if winner_scope and s is not primary and (s["priority"] > top or (active_pool and not s["active"])):
                        if s["priority"] > top and primary["active"]:
                            s["overriddenBy"] = winner_scope
        return result

    def public(self, workspace=None, *, connections_only=False):
        rows = self.rows(self.read(), workspace=workspace, connections_only=connections_only)
        parents = {r["id"]: r["name"] for r in rows if r["kind"] == "plugin"}
        fields = ("id kind name handle detail source parent enabled parentEnabled active editable bundled "
                  "protected audience agentKeys boundAgents lastSuccess "
                  "checked problem error transport scope priority disclosure trigger autoDiscovered overriddenBy frozenMemory").split()
        rendered = []
        for r in rows:
            if connections_only and r["kind"] != "mcp":
                continue
            entry = {f: r[f] for f in fields if r.get(f) is not None}
            entry["tools"] = [tool["name"] for tool in r.get("tools", [])]
            if r["kind"] == "mcp":
                entry["toolSummaries"] = {t["name"]:str(t.get("description") or "")[:280] for t in r.get("tools", [])}
            entry["components"] = [v["name"] for v in rows if v["parent"] == r["id"]]
            if r.get("globs"):
                entry["globs"] = list(r["globs"])
            if r["kind"] in ("skill", "rule") and r.get("body"):
                limit = 24000 if r["kind"] == "skill" and r.get("autoDiscovered") else 12000
                entry["body"] = r["body"] if r.get("frozenMemory") else r["body"][:limit]
            if r["parent"]:
                entry["parentName"] = parents[r["parent"]]
            if r["editable"] and r["kind"] == "mcp" and "raw" in r:
                cfg = r["raw"]
                entry["form"] = {k: cfg[k] for k in ("url", "command", "args", "cwd", "bearer_token_env_var") if k in cfg}
                entry["hasToken"] = bool(r.get("tokenKey"))
            rendered.append(entry)
        return rendered

    def change(self, request):
        op = request.get("action", "list")
        connections_only = request.get("connectionsOnly") is True
        if connections_only and (op in ("saveRule", "restoreClock") or
                                 (op == "import" and request.get("kind") != "mcp")):
            raise ValueError("请从对应的定制页面管理此项目")
        workspace = None if connections_only else request.get("workspace")
        view = dict(workspace=workspace, connections_only=connections_only)
        if op == "list":
            return self.public(**view)
        key = request.get("id", "")
        discard_token = None
        new_token = None
        with self.lock():
            state = self.read()
            rows = {r["id"]: r for r in self.rows(state, **view)}
            record = rows.get(key)
            if connections_only and record and record["kind"] != "mcp":
                raise ValueError("请从对应的定制页面管理此项目")
            items, flags, checks = state["items"], state["flags"], state["checks"]
            if op == "restoreClock":
                if CLOCK_ITEM["id"] not in rows:
                    items.append(dict(CLOCK_ITEM))
            elif op == "saveRule":
                content = str(request.get("body", "")).strip()
                if not content or len(content.encode("utf-8")) > MAX_SOURCE:
                    raise ValueError("规则正文不能为空，且不能超过 1 MiB")
                if key and (not record or record["kind"] != "rule" or not record["editable"]):
                    raise ValueError("此规则无法编辑，请刷新列表")
                raw_file = str(request.get("file", "")).strip() or "project-rules.md"
                if (record and record.get("frozenMemory")) or (not key and raw_file in ("SOUL", "SOUL.md")):
                    from hermes_learning import scan_learning_safety
                    from local_tools import publish_bytes
                    issue = scan_learning_safety(content)
                    if issue:
                        raise ValueError(issue)
                    scope = request.get("scope") or ("workspace" if workspace else "global")
                    if record:
                        target = Path(record["source"])
                    elif scope == "global":
                        target = self.dir / "memories" / "SOUL.md"
                        if "global:rule:SOUL.md" in rows:
                            raise ValueError("全局 SOUL.md 已存在，请在列表中编辑")
                    elif scope == "workspace" and workspace and Path(workspace).is_dir():
                        target = Path(workspace) / "SOUL.md"
                    else:
                        raise ValueError("新建工作区 SOUL.md 需要有效的工作目录")
                    rule_doc(target, content=content)
                    with extension_directory(target.parent, create=not record, lock=True) as fd:
                        if record:
                            extension_text(fd, target.name)
                        publish_bytes(fd, target.name, (content + "\n").encode(), create=not record)
                    return self.public(workspace=workspace)
                register_global = False
                if key and record and record["kind"] == "rule" and not record.get("bundled"):
                    target = Path(record["source"]).resolve()
                else:
                    target_scope = str(request.get("scope") or ("workspace" if workspace else "global")).strip()
                    if target_scope == "global":
                        if not raw_file.endswith(".md"):
                            raw_file += ".md"
                        if not re.fullmatch(r"[A-Za-z0-9._-]{1,64}\.md", raw_file):
                            raise ValueError("规则文件名仅支持字母、数字、点、下划线或短横线")
                        global_rules = (self.dir / "rules").resolve()
                        global_rules.mkdir(mode=0o700, parents=True, exist_ok=True)
                        target = inside(global_rules, raw_file)
                        register_global = True
                    else:
                        if not workspace:
                            raise ValueError("新建工作区规则需要有效的工作目录")
                        ws = Path(workspace).expanduser().resolve(strict=True)
                        if raw_file in ("AGENTS.md", "GEMINI.md"):
                            target = inside(ws, raw_file)
                        else:
                            if not raw_file.endswith(".md"):
                                raw_file += ".md"
                            if not re.fullmatch(r"[A-Za-z0-9._-]{1,64}\.md", raw_file):
                                raise ValueError("规则文件名仅支持字母、数字、点、下划线或短横线")
                            (ws / ".agents" / "rules").mkdir(parents=True, exist_ok=True)
                            target = inside(ws, f".agents/rules/{raw_file}")
                    if target.exists():
                        raise ValueError(f"规则文件 {target.name} 已存在，请在列表中编辑它或换一个文件名")
                try:
                    mode = target.stat().st_mode & 0o7777
                except FileNotFoundError:
                    mode = 0o644
                fd, tmp = tempfile.mkstemp(dir=target.parent, prefix=".rule-")
                try:
                    os.fchmod(fd, mode)
                    with os.fdopen(fd, "w", encoding="utf-8") as stream:
                        stream.write(content + "\n")
                        stream.flush()
                        os.fsync(stream.fileno())
                    os.replace(tmp, target)
                finally:
                    Path(tmp).unlink(missing_ok=True)
                parsed_name = rule_doc(target)[0]
                if register_global and not any(i.get("path") == str(target) and i["kind"] == "rule" for i in items):
                    gid = uuid.uuid4().hex
                    items.append({"kind": "rule", "id": gid, "path": str(target), "name": parsed_name})
                    flags[gid] = True
            elif op == "import":
                kind = request.get("kind")
                path = Path(request["path"]).expanduser().resolve(strict=True)
                if kind == "rule":
                    if not path.is_file() or path.suffix.lower() != ".md":
                        raise ValueError("请选择 Markdown (.md) 规则文件")
                if kind == "skill":
                    path = path / "SKILL.md" if path.is_dir() else path
                    if path.name != "SKILL.md":
                        raise ValueError("请选择 SKILL.md 或其所在文件夹")
                if kind == "plugin" and path.is_file() and path.name == "plugin.json":
                    path = path.parent.parent
                if kind not in ("rule", "skill", "mcp", "plugin"):
                    raise ValueError("未知扩展类型")
                names = list(servers(json_file(path))) if kind == "mcp" else [path.parent.name if kind == "skill" else path.name]
                added = 0
                for name in names:
                    if any(i.get("path") == str(path) and i["kind"] == kind and (kind != "mcp" or i["name"] == name) for i in items):
                        continue
                    item = {"kind": kind, "id": uuid.uuid4().hex, "path": str(path), "name": name}
                    expanded = expand_item(item)
                    if kind != "mcp":
                        item["name"] = expanded[0]["name"]
                    items.append(item)
                    added += 1
                if not added:
                    raise ValueError("已经添加过此来源")
            elif op == "add" or op == "edit":
                name = str(request.get("name", "")).strip()
                if not name or len(name) > 90:
                    raise ValueError("请输入 1 至 90 字的连接名称")
                form = request["form"]
                if op == "edit":
                    if not record or not record["editable"] or record["kind"] != "mcp":
                        raise ValueError("此连接需在源文件中修改")
                    item = next(i for i in items if i["id"] == key)
                    previous = item["form"]
                    form = merge_form(previous, form)
                    if previous != form or request.get("token") or request.get("clearToken"):
                        checks.pop(key, None)
                        flags[key] = False
                    if previous.get("url") != form.get("url") or request.get("clearToken"):
                        discard_token = item.pop("tokenKey", None)
                else:
                    item = {"id": uuid.uuid4().hex, "kind": "mcp"}
                    items.append(item)
                config_for(form, Path.home())
                if op == "add" and "audience" in request:
                    state.setdefault("mcpAccess",{})[item["id"]] = audience(request["audience"], request.get("agentKeys",[]))
                item.update(name=name, form=form)
                if request.get("token"):
                    tok = request["token"]
                    if not isinstance(tok, str) or any(ch in tok for ch in ("\r", "\n", "\x00")):
                        raise ValueError("Bearer 令牌格式无效")
                    if "url" not in form:
                        raise ValueError("Bearer 令牌仅用于 HTTP 服务")
                    new_token = uuid.uuid4().hex
                    token(new_token, "set", tok)
                    discard_token = item.get("tokenKey") or discard_token
                    item["tokenKey"] = new_token
            elif record is None:
                raise ValueError("此扩展已移除，请刷新列表")
            elif op == "remove":
                if record.get("autoDiscovered"):
                    raise ValueError("自动发现的条目随目录生效，可直接用开关停用")
                if record["parent"]:
                    raise ValueError("请从插件页移除所属插件，或单独停用此组件")
                discard_token = record.get("tokenKey")
                items[:] = [i for i in items if i["id"] != key]
                for mapping in (flags, checks, state.get("mcpAccess",{})):
                    for k in list(mapping):
                        if k == key or k.startswith(key + ":"):
                            del mapping[k]
            elif op == "setAccess" and record["kind"] == "mcp":
                grants = state.setdefault("mcpAccess", {})
                if request.get("audience") == "bound" and record.get("protected"):
                    grants.pop(key, None)
                else:
                    grants[key] = audience(request.get("audience"), request.get("agents",[]))
            elif op == "toggle" and (record["kind"] != "mcp" or request.get("enabled") is not True):
                if request.get("enabled") is True and record.get("problem"):
                    raise ValueError(record["problem"])
                flags[key] = request.get("enabled") is True
            elif op in ("test", "refresh", "toggle") and record["kind"] == "mcp":
                if request.get("enabledOnly") and not record.get("enabled"):
                    raise ValueError("连接已停用，本次未拉取。")
                if record.get("problem") or not record["parentEnabled"]:
                    raise ValueError(record.get("problem") or "请先启用所属插件")
                # Release the lock before starting a subprocess or waiting on a network.
                observed = record
                observed_flag = record["enabled"]
                state = None
            else:
                raise ValueError("不支持的扩展操作")
            if state is not None:
                try:
                    self.save(state)
                except BaseException:
                    if new_token:
                        token(new_token, "delete")
                    raise
                if discard_token:
                    token(discard_token, "delete")
        if state is None:
            check = {"fingerprint": observed["fingerprint"], "time": time.time()}
            try:
                with Client(self.probe_config(observed)) as client:
                    check["tools"] = client.tools()
                    check["lastSuccess"] = check["time"]
            except (ValueError, OSError, TypeError) as exc:
                # Keep the previous successful inventory for comparison only.
                # A failed check always disables use, including already-open sessions.
                check.update(error=str(exc) or "没有拉取到工具，请检查连接。", tools=observed.get("tools", []),
                             lastSuccess=observed.get("lastSuccess"))
            with self.lock():
                updated = self.read()
                now = next((r for r in self.rows(updated, **view) if r["id"] == key), {})
                if (now.get("fingerprint") != observed["fingerprint"] or now.get("enabled") != observed_flag
                        or now.get("tokenKey") != observed.get("tokenKey") or not now.get("parentEnabled")
                        or now.get("checked") != observed.get("checked")):
                    raise ValueError("测试期间配置已变更，请重试")
                updated["checks"][key] = check
                if op == "toggle" and not check.get("error"):
                    updated["flags"][key] = True
                self.save(updated)
        return self.public(**view)
