"""Workspace tools and macOS actions for the local agent."""

import fcntl
from contextlib import contextmanager, nullcontext
import json
import os
from pathlib import Path
import re
import shlex
import signal
import stat
import subprocess
import selectors
import threading
import time
import uuid

from tool_catalog import argument_issue, function
from hermes_context import OUTPUT_BYTES, OutputBuffer, ToolContext
from materials import folder_directory, folder_excluded, folder_snapshot, local_path, restricted

MAX_FILE_BYTES = 2 * 1024 * 1024
READ_CHARS = 12_000
SEARCH_FILES = 1000
SEARCH_BYTES = 32 * 1024 * 1024
SEARCH_MATCHES = 30
SEARCH_SKIP = {".git", ".hg", ".svn", ".venv", "node_modules", "__pycache__"}
PROXY_VARS = {"http_proxy", "https_proxy", "all_proxy", "ftp_proxy"}


class ApprovalDenied(ValueError):
    pass


TEXT = {"type": "string"}
SCHEMAS = [
    function("list_files", "列出一个目录的直接子项。path 默认是当前目录，next_offset 非空时可继续翻页。",
             {"path": TEXT, "offset": {"type": "integer", "minimum": 0}}),
    function("read_file", "读取文本、PDF、DOCX、XLSX、PPTX 和截图文字。若 next_offset 非空，用它继续读取。offset 按字符计。",
             {"path": TEXT, "offset": {"type": "integer", "minimum": 0}}, ["path"]),
    function("search_text", "在工作区递归查找含指定文字的行，返回相对路径、行号和原文片段。已知关键词但不知道文件位置时优先使用。忽略大小写，支持中文。",
             {"query": {"type": "string", "description": "原文中的字词，不用正则表达式"},
              "path": {"type": "string", "description": "可选，限定文件或子目录，默认整个工作区"}}, ["query"]),
    function("write_file", "新建 UTF-8 文件，自动创建父目录。已有文件请用 edit_file。",
             {"path": TEXT, "content": TEXT}, ["path", "content"]),
    function("edit_file", "在现有 UTF-8 文件内替换一处唯一匹配的原文。先读取文件，再给出原文与新内容。",
             {"path": TEXT, "old": TEXT, "new": TEXT}, ["path", "old", "new"]),
    function("run_command", "在工作区运行一条命令并返回真实退出码和输出。argv 的每个参数单列，不经过 shell。",
             {"argv": {"type": "array", "items": TEXT, "minItems": 1}}, ["argv"]),
    function("read_spill", "用本会话工具回执中的 spill_id 分页读取已保存输出。offset 是字符位置，沿 next_offset 继续，无需重跑。",
             {"spill_id": TEXT, "offset": {"type": "integer", "minimum": 0}}, ["spill_id"]),
    function("mac_ui", "操作任务指定的 Mac 应用。inspect 查看窗口、可读文字及控件，menus 查看菜单栏或 menu 路径（如 文件/导出）。按返回的 id 与 actions 操作。key 针对刚查看的窗口发快捷键。每个动作后重新 inspect 或 menus 核对；set_text 替换全文，insert_text 在选区输入。",
             {"app": TEXT, "action": {"type": "string", "enum": ["inspect", "menus", "press", "click", "double_click", "set_text", "insert_text", "focus", "scroll_up", "scroll_down", "key"]},
              "element": TEXT, "text": TEXT, "menu": TEXT,
              "key": {"type": "string", "enum": ["cmd+n", "cmd+s", "cmd+f", "cmd+a", "cmd+z", "cmd+shift+z", "tab", "shift+tab", "return", "escape", "left", "right", "down", "up", "pageup", "pagedown", "space"]}}, ["app", "action"]),
    function("mac_app", "查询或打开本机 Mac 应用。app 用应用名或 bundle ID。open 可同时指定要打开的工作区文件。",
             {"action": {"type": "string", "enum": ["status", "open"]}, "app": TEXT,
              "file": TEXT, "background": {"type": "boolean"}}, ["action", "app"]),
]


# App arguments are passed as data. This query uses Launch Services, so looking
# up an application does not launch it or send Apple Events to other apps.
APP_STATUS_SCRIPT = r"""
ObjC.import('AppKit')
function run(argv) {
    const workspace = $.NSWorkspace.sharedWorkspace
    let url = workspace.URLForApplicationWithBundleIdentifier(argv[0])
    if (!url || url.isNil()) {
        const path = ObjC.unwrap(workspace.fullPathForApplication(argv[0]))
        if (path) {
            url = $.NSURL.fileURLWithPath(path)
        } else {
            const target = argv[0].replace(/\.app$/i, '').toLowerCase()
            const matches = []
            const running = workspace.runningApplications
            for (let i = 0; i < Number(running.count); i++) {
                const entry = running.objectAtIndex(i)
                const bundle = entry.bundleURL
                if (!bundle || bundle.isNil()) continue
                const file = String(ObjC.unwrap(bundle.lastPathComponent)).replace(/\.app$/i, '').toLowerCase()
                const name = String(ObjC.unwrap(entry.localizedName) || '').toLowerCase()
                if (file === target || name === target || String(ObjC.unwrap(entry.bundleIdentifier) || "").toLowerCase() === target) matches.push(bundle)
            }
            if (matches.length !== 1) return JSON.stringify({found: false, ambiguous: matches.length > 1})
            url = matches[0]
        }
    }
    const id = ObjC.unwrap($.NSBundle.bundleWithURL(url).bundleIdentifier)
    const apps = $.NSRunningApplication.runningApplicationsWithBundleIdentifier(id)
    const running = Number(apps.count) > 0
    return JSON.stringify({found: true, bundle_id: id, running: running,
                           pid: running ? Number(apps.firstObject.processIdentifier) : null})
}
"""


def app_status(app):
    result = subprocess.run(
        ["/usr/bin/osascript", "-l", "JavaScript", "-", app], input=APP_STATUS_SCRIPT,
        text=True, capture_output=True, timeout=8, check=False,
    )
    if result.returncode:
        raise ValueError(result.stderr.strip() or "无法查询 Mac 应用")
    state = json.loads(result.stdout)
    if state.get("ambiguous"):
        raise ValueError(f"有多个名为 {app} 的运行中应用，请使用 bundle ID")
    if not state.get("found"):
        raise ValueError(f"找不到本机应用 {app}")
    return state


def protected_app(name):
    folded = name.casefold()
    return any(alias in folded for alias in ("shadowrocket", "shadworket", "shadworet"))


@contextmanager
def locked_parent(workspace, target, *, created=None, locks=None):
    """Pin each real directory. A symlink swapped in after path() must never redirect a write."""
    flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
    fd = os.open(workspace, flags)
    try:
        parent = Path()
        for part in target.parent.relative_to(workspace).parts:
            parent /= part
            if created is not None:
                try:
                    os.mkdir(part, dir_fd=fd)
                except FileExistsError:
                    pass
                else:
                    info = os.stat(part, dir_fd=fd, follow_symlinks=False)
                    created[str(parent)] = [info.st_dev, info.st_ino]
            child = os.open(part, flags, dir_fd=fd)
            os.close(fd)
            fd = child
        if locks is None:
            fcntl.flock(fd, fcntl.LOCK_EX)
        else:
            # A restore holds several directories at once, possibly with case aliases.
            info = os.fstat(fd)
            key = (info.st_dev, info.st_ino)
            if key not in locks:
                fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
                locks.add(key)
        yield fd
    finally:
        os.close(fd)


def read_text(path, *, parent_fd=None):
    if parent_fd is None:
        if not path.is_file():
            raise ValueError(f"不是普通文件：{path.name}")
        stream = path.open("rb")
    else:
        fd = os.open(path.name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=parent_fd)
        stream = os.fdopen(fd, "rb")
    with stream as source:
        if not stat.S_ISREG(os.fstat(source.fileno()).st_mode):
            raise ValueError(f"不是普通文件：{path.name}")
        data = source.read(MAX_FILE_BYTES + 1)
    if len(data) > MAX_FILE_BYTES:
        raise ValueError("文本超过单文件 2 MiB 限制")
    if b"\x00" in data:
        raise ValueError("文件含有二进制内容")
    return data.decode("utf-8")


def publish_bytes(parent_fd, name, data, *, create=False, mode=0o600):
    """Same-directory named temporary file, addressed relative to a pinned directory."""
    temporary = ".local-agent-" + uuid.uuid4().hex
    fd = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600, dir_fd=parent_fd)
    try:
        with os.fdopen(fd, "wb") as out:
            out.write(data)
            out.flush()
            os.fchmod(out.fileno(), mode)
            os.fsync(out.fileno())
        if create:
            os.link(temporary, name, src_dir_fd=parent_fd, dst_dir_fd=parent_fd)
        else:
            os.replace(temporary, name, src_dir_fd=parent_fd, dst_dir_fd=parent_fd)
    finally:
        try:
            os.unlink(temporary, dir_fd=parent_fd)
        except FileNotFoundError:
            pass
    return len(data)


def publish_text(path, content, *, create, parent_fd=None, recorder=None, created=None, original=None):
    data = content.encode("utf-8")
    if len(data) > MAX_FILE_BYTES:
        raise ValueError("写入内容超过单文件 2 MiB 限制")
    if not create and original == data:
        return len(data)
    if parent_fd is None:
        with locked_parent(path.parent, path) as fd:
            return publish_text(path, content, create=create, parent_fd=fd)
    mode = 0o600 if create else stat.S_IMODE(os.stat(path.name, dir_fd=parent_fd, follow_symlinks=False).st_mode)
    recording = recorder.record(path, parent_fd, original, data, mode, created) if recorder else nullcontext()
    with recording:
        return publish_bytes(parent_fd, path.name, data, create=create, mode=mode)


def _drain(child, output):
    """Keep draining after 2 MiB without creating an unbounded temporary file."""
    deadline = time.monotonic() + 90
    with selectors.DefaultSelector() as selector:
        selector.register(child.stdout, selectors.EVENT_READ)
        while time.monotonic() < deadline:
            if selector.select(.1):
                chunk = os.read(child.stdout.fileno(), 65536)
                if not chunk:
                    child.wait(timeout=max(0, deadline - time.monotonic()))
                    return
                output.feed(chunk)
            elif child.poll() is not None:
                return  # A background descendant may have inherited the pipe.
        raise subprocess.TimeoutExpired(child.args, 90)


class Tools:
    def __init__(self, workspace, authorize):
        self.workspace = Path(workspace).expanduser().resolve(strict=True)
        if not self.workspace.is_dir():
            raise ValueError("工作区须为已有目录")
        self.authorize = authorize
        self.reference_roots = []
        self._reference_ids = set()
        self._context = ToolContext()
        self.command_policy = None
        self.command_decision = None
        self.checkpoint_recorder = None
        self.on_rules_changed = None
        self._command_audit = threading.local()
        self.confirm_ui = None
        self.ui_transport = None
        self.ui_elements = {}
        self.on_tool_start = None
        self.definitions = {s["function"]["name"]: s for s in SCHEMAS}

    @property
    def schemas(self):
        return list(self.definitions.values())

    @property
    def last_auto_approved(self):
        return getattr(self._command_audit, "note", None)

    def path(self, value):
        if not isinstance(value, str) or not value.strip():
            raise ValueError("路径须为非空字符串")
        requested = self.workspace / value
        target = requested.resolve()
        if not target.is_relative_to(self.workspace):
            raise ValueError("路径超出所选工作区")
        if self._reference(target) or self._alias(Path(value)) or self._inside_reference(target):
            raise ValueError("附加参考目录只读，请使用工作区内的其他路径")
        from member_access import check_path
        check_path(self, target, requested=Path(os.path.normpath(requested)))
        return target

    def add_reference_root(self, path):
        from member_access import private_support_path, support_root
        selected = local_path(Path(path).expanduser().absolute())
        if folder_excluded(selected) or selected.is_symlink():
            raise ValueError("参考目录受保护或为符号链接")
        root = selected.resolve(strict=True)
        if root != selected or not root.is_dir() or restricted(root) or private_support_path(root, support_root(self)):
            raise ValueError("请直接选择真实的本地参考目录")
        with folder_directory(root) as fd:
            info = os.fstat(fd)
            self._reference_ids.add((info.st_dev, info.st_ino))
            if root not in self.reference_roots:
                self.reference_roots.append(root)
        return root

    def _inside_reference(self, target):
        # On case-insensitive APFS, distinct path strings can name the same
        # directory. Check existing ancestors even when creating a new file.
        if not self._reference_ids:
            return False
        for parent in target.parents:
            try:
                st = parent.stat()
            except FileNotFoundError:
                continue
            if (st.st_dev, st.st_ino) in self._reference_ids:
                return True
            if parent == self.workspace:
                break
        return False

    def _reference(self, target):
        return max((p for p in self.reference_roots if target.is_relative_to(p)),
                   key=lambda p: len(p.parts), default=None)

    def _alias(self, path):
        if not self.reference_roots or path.is_absolute() or not path.parts:
            return None
        name = path.parts[0]
        if os.path.lexists(self.workspace / name):
            return None
        matches = [p for p in self.reference_roots if p.name == name]
        if len(matches) > 1:
            raise ValueError("存在多个同名参考目录，请使用绝对路径")
        return matches[0] if matches else None

    def read_path(self, value):
        if not isinstance(value, str) or not value.strip():
            raise ValueError("路径须为非空字符串")
        path = local_path(Path(value))
        alias = self._alias(path)
        target = alias.joinpath(*path.parts[1:]) if alias else self.workspace / path
        root = alias or self._reference(target)
        if root is None:
            # Do not let a workspace link, an absolute path outside it, or '..'
            # quietly become an authorized external reference.
            if not target.is_relative_to(self.workspace) or restricted(target):
                raise ValueError("路径超出所选工作区或受保护")
            resolved = self.path(str(target))
        else:
            relative = target.relative_to(root)
            if ".." in relative.parts or folder_excluded(relative):
                raise ValueError("不可读取参考目录以外或受保护的内容")
            node = root
            for part in relative.parts:
                node /= part
                if stat.S_ISLNK(node.lstat().st_mode):
                    raise ValueError("参考目录内不能跟随符号链接")
            resolved = target.resolve(strict=True)
            if resolved != target or not resolved.is_relative_to(root):
                raise ValueError("参考目录路径已改变")
            info = root.lstat()
            if (info.st_dev, info.st_ino) not in self._reference_ids:
                raise ValueError("参考目录已被替换，请重新附加")
            from member_access import check_path
            check_path(self, resolved)
        if resolved.name.casefold() == "auth.json" or resolved.name.casefold().startswith(".env"):
            raise ValueError("受保护的文件不可读取")
        return resolved

    def _with_hints(self, directory, result):
        hints = ToolContext.current(self._context).hints(self._reference(directory) or self.workspace,
                                                       directory, self.read_path)
        if hints:
            result["_context_hint"] = hints
        return result

    def read_spill(self, spill_id, offset=0):
        return ToolContext.current(self._context).read(spill_id, offset)

    def call(self, name, args):
        self._command_audit.note = None
        if name not in self.definitions:
            return {"ok": False, "code": "unknown_tool", "error": "没有这项工具，请从本轮工具列表选择"}
        try:
            issue = argument_issue(args, self.definitions[name]["function"]["parameters"])
            if issue:
                return {"ok": False, "code": "invalid_arguments", "error": issue}
            if hasattr(self,"routine_root"):
                from routine_tasks import safe_output
                args = safe_output(self,name,args)
            if name in ("write_file","edit_file","export_materials","export_result") and getattr(self,"attachment_paths",None):
                target = self.path(args.get("path"))
                if any(p==target or (target.exists() and p.exists() and p.samefile(target)) for p in self.attachment_paths):
                    raise ValueError("本轮附件为只读原件，请保存为新文件")
            if self.on_tool_start:
                self.on_tool_start(name, args)
            return {"ok": True, **self.execute(name, args)}
        except ApprovalDenied as exc:
            return {"ok": False, "code": "approval_denied", "error": str(exc)}
        except (OSError, ValueError, KeyError, TypeError, RuntimeError, subprocess.SubprocessError) as exc:
            result = {"ok": False, "error": str(exc)}
            if self.last_auto_approved:
                result["approval_note"] = self.last_auto_approved
            return result

    def execute(self, name, args):
        return getattr(self, name)(**args)

    def list_files(self, path=".", offset=0):
        from member_access import private_support_path, support_root
        if type(offset) is not int or offset < 0:
            raise ValueError("offset 须为非负整数")
        directory = self.read_path("." if path == "" else path)
        root = self._reference(directory)
        private = support_root(self)
        with (folder_directory(directory) if root else nullcontext(directory)) as source:
            with os.scandir(source) as scan:
                children = sorted((entry for entry in scan if not restricted(Path(entry.name))
                                   and not private_support_path(directory / entry.name, private)
                                   and (not root or (not entry.is_symlink() and not folder_excluded(entry.name)))),
                                  key=lambda p: p.name.casefold())
            entries = [{"name": child.name, "kind": "link" if child.is_symlink() else
                        "dir" if child.is_dir(follow_symlinks=False) else "file"}
                       for child in children[offset:offset+250]]
        end = offset + 250
        return self._with_hints(directory, {"entries": entries, "next_offset": end if end < len(children) else None})

    def read_file(self, path, offset=0):
        if type(offset) is not int or offset < 0:
            raise ValueError("offset 须为非负整数")
        source = self.read_path(path)
        root = self._reference(source)
        from materials import OFFICE, NATIVE, extract, paged, restricted
        if restricted(source):
            raise ValueError("受保护的文件不可读取")
        if source.suffix.lower().lstrip(".") in OFFICE | NATIVE:
            meta, _, text = extract(source, folder_snapshot(root, source.relative_to(root)) if root else None)
            return self._with_hints(source.parent, {**paged(text, offset), "notes": meta["notes"],
                    "incomplete": meta["incomplete"], "pages": meta["pages"], "sheets": meta["sheets"]})
        with (folder_directory(source.parent) if root else nullcontext()) as parent:
            content = read_text(source, parent_fd=parent)
        end = offset + READ_CHARS
        return self._with_hints(source.parent, {"text": content[offset:end],
                                                "next_offset": end if end < len(content) else None})

    def search_text(self, query, path="."):
        from member_access import private_support_path, support_root
        if not query.strip() or len(query) > 512 or "\n" in query or "\r" in query:
            raise ValueError("query 须为 1 至 512 个字符的单行文字")
        root = self.read_path(path)
        reference = self._reference(root)
        private = support_root(self)
        if not root.exists():
            raise ValueError(f"搜索位置不存在：{path}")
        matches = []
        scanned = skipped = used = 0
        limit = None
        pattern = re.compile(re.escape(query), re.IGNORECASE)

        def unreadable(_):
            nonlocal skipped
            skipped += 1

        def files():
            if not root.is_dir():
                yield root
                return
            with (folder_directory(root) if reference else nullcontext()) as fd:
                for rel, children, names, _ in os.fwalk("." if reference else root, dir_fd=fd, onerror=unreadable):
                    directory = root / rel
                    children[:] = sorted(n for n in children if n not in SEARCH_SKIP and
                                         not private_support_path(directory / n, private) and
                                         not restricted(Path(n)) and (not reference or not folder_excluded(n)))
                    for name in sorted(names):
                        if not private_support_path(directory / name, private):
                            yield directory / name

        for visited, candidate in enumerate(files()):
            if visited >= SEARCH_FILES:
                limit = "文件数"
                break
            try:
                info = candidate.lstat()
                if not stat.S_ISREG(info.st_mode) or info.st_size > MAX_FILE_BYTES:
                    skipped += 1
                    continue
                if used + info.st_size > SEARCH_BYTES:
                    limit = "读取量"
                    break
                used += info.st_size
                source = self.read_path(str(candidate))
                with (folder_directory(source.parent) if self._reference(source) else nullcontext()) as parent:
                    text = read_text(source, parent_fd=parent)
            except (OSError, ValueError):
                skipped += 1
                continue
            scanned += 1
            for line_number, line in enumerate(text.splitlines(), 1):
                match = pattern.search(line)
                if match:
                    start = max(0, match.start() - 90)
                    end = min(len(line), match.end() + 150)
                    excerpt = ("…" if start else "") + line[start:end] + ("…" if end < len(line) else "")
                    name = candidate if reference else candidate.relative_to(self.workspace)
                    matches.append({"path": str(name), "line": line_number, "text": excerpt})
                    if len(matches) == SEARCH_MATCHES:
                        limit = "匹配行数"
                        break
            if limit:
                break
        result = {"matches": matches, "files_searched": scanned, "skipped": skipped, "limited_by": limit}
        if limit:
            result["hint"] = "已到达本次搜索上限，可以缩小 path 或细化 query 后继续。"
        return result

    def search_library(self, query, limit=6):
        from member_access import search
        return search(self.access["libraries"], self.registry.dir, query, limit)

    def export_result(self, path, **params):
        from deliverables import export
        return export(self, path, **params)

    def export_materials(self, path, kind, max_days=None, tax_included=False):
        from deliverables import export_materials
        return export_materials(self, path, kind, max_days, tax_included)

    def _write_target(self, path):
        target = self.path(path)
        # Keep path() available for skill_manage's own workspace capability check.
        # Check both the requested spelling and the resolved destination of any alias.
        for candidate in (self.workspace / path, target):
            parts = Path(os.path.normpath(candidate)).parts
            if (len(parts) >= 4 and parts[-4].casefold() == ".agents" and
                    parts[-3].casefold() == "skills" and parts[-1].casefold() == "skill.md"):
                raise ValueError("请使用 skill_manage 管理工作区技能，以保留安全检查和历史备份")
        return target

    def write_file(self, path, content):
        if not isinstance(content, str):
            raise ValueError("content 须为文本")
        target = self._write_target(path)
        created = {}
        recorder = self.checkpoint_recorder
        recording = recorder.locked(write_target=target) if recorder else nullcontext()
        with recording, locked_parent(self.workspace, target, created=created) as fd:
            size = publish_text(target, content, create=True, parent_fd=fd, recorder=recorder, created=created)
        return {"path": str(target.relative_to(self.workspace)), "bytes_written": size}

    def edit_file(self, path, old, new):
        if not isinstance(old, str) or not old or not isinstance(new, str):
            raise ValueError("需要非空原文 old 和替换文本 new")
        target = self._write_target(path)
        # Keep the read/modify/rename transaction serialized across agent sessions.
        recorder = self.checkpoint_recorder
        recording = recorder.locked(write_target=target) if recorder else nullcontext()
        with recording, locked_parent(self.workspace, target) as parent_fd:
            content = read_text(target, parent_fd=parent_fd)
            occurrences = content.count(old)
            if occurrences == 0:
                first_line = next((ln.strip() for ln in old.splitlines() if ln.strip()), "")
                hint = ""
                if first_line:
                    near = [i for i, ln in enumerate(content.splitlines(), 1) if first_line[:32] in ln][:3]
                    if near:
                        hint = f"（首行片段出现在第 {', '.join(map(str, near))} 行附近，请核对缩进与前后上下文）"
                raise ValueError("未在文件中找到待替换原文 old" + hint + "，请先用 read_file 核对最新内容")
            if occurrences > 1:
                raise ValueError(f"待替换原文在文件中匹配了 {occurrences} 处，请补充前后相邻行使其唯一匹配")
            size = publish_text(target, content.replace(old, new, 1), create=False, parent_fd=parent_fd,
                                recorder=recorder, original=content.encode("utf-8"))
        return {"path": str(target.relative_to(self.workspace)), "bytes_written": size}

    def approve_command(self, argv, document=False):
        self._command_audit.note = None
        if not self.command_policy:
            return self.authorize(argv), {}
        action, prefix = self.command_policy.evaluate(argv, document)
        if action == "deny":
            return False, {}
        if action == "prompt":
            if self.command_decision is None:
                return self.authorize(argv), {}
            reply = self.command_decision(argv, prefix)
            if not isinstance(reply, dict) or reply.get("allow") is not True:
                return False, {}
            if prefix and (reply.get("rememberPrefix") is True or reply.get("scope") == "workspace"):
                if self.command_policy.remember_prefix(prefix) and self.on_rules_changed:
                    self.on_rules_changed()
            elif prefix and reply.get("scope") == "turn":
                self.command_policy.remember(argv, "turn")
            return True, {}
        labels = {"只读": "只读安全命令", "开发": "工作区开发策略", "已信任前缀": "已信任命令前缀"}
        self._command_audit.note = "[自动放行 · " + labels[action] + "]"
        return True, {"approval_note": self.last_auto_approved}

    def run_command(self, argv):
        if (not isinstance(argv, list) or not argv or len(argv) > 128
                or not all(isinstance(arg, str) and "\x00" not in arg for arg in argv) or not argv[0]):
            raise ValueError("argv 须为非空的字符串数组")
        command = shlex.join(argv)
        if protected_app(command):
            raise ValueError("本助手不操作 Shadowrocket")
        allowed, audit = self.approve_command(argv)
        if not allowed:
            raise ApprovalDenied(f"未执行，请求的命令未获本次授权：{command}")
        env = {k: v for k, v in os.environ.items() if k.lower() not in PROXY_VARS}
        timed_out = False
        # A cwd is not a write boundary. Apply the read-only grant to the
        # entire child process tree, including shell/interpreter arguments.
        if self.reference_roots:
            params, rules = [], ["(version 1)", "(allow default)"]
            for i, root in enumerate(self.reference_roots):
                params.extend(["-D", f"REF{i}={root}"])
                rules.append(f'(deny file-write* (subpath (param "REF{i}")))')
            argv = ["/usr/bin/sandbox-exec", *params, "-p", "".join(rules), *argv]
        output = OutputBuffer()
        with subprocess.Popen(argv, cwd=self.workspace, env=env, stdin=subprocess.DEVNULL,
                              stdout=subprocess.PIPE, stderr=subprocess.STDOUT, start_new_session=True) as child:
            try:
                _drain(child, output)
            except BaseException as exc:
                try:
                    os.killpg(child.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                child.wait()
                if not isinstance(exc, subprocess.TimeoutExpired):
                    raise
                timed_out = True
            return {"ok": child.returncode == 0 and not timed_out, "exit_code": child.returncode,
                    "timed_out": timed_out, **output.receipt(ToolContext.current(self._context)), **audit}

    def web_page(self, **arguments):
        from web_tool import web_page
        return web_page(self, **arguments)

    def mac_ui(self, app, action, element=None, text=None, key=None, menu=None):
        if not app.strip() or protected_app(app):
            raise ValueError("请选择允许操作的 Mac 应用")
        state = app_status(app)
        bundle = state["bundle_id"]
        from member_access import check_app
        check_app(self,bundle)
        if protected_app(bundle) or not state.get("running"):
            raise ValueError("请先打开目标应用")
        observation = action in ("inspect", "menus")
        args = {"app": bundle, "action": action}
        mode = getattr(self, "access", {}).get("mode", "cooperate")
        args["takeover"] = mode == "takeover"
        if mode == "background":
            if action not in ("inspect", "menus", "set_text", "insert_text"):
                raise ValueError("后台模式不接管前台输入，请改用结构化工具或在编队切换协同模式。")
            args["background"] = True
        label = {"press": "按下", "click": "点击", "double_click": "双击", "focus": "聚焦",
                 "scroll_up": "向上滚动", "scroll_down": "向下滚动", "set_text": "替换文字",
                 "insert_text": "插入文字", "key": "按快捷键"}.get(action, "查看窗口")
        preview = app
        if action == "menus" and menu is not None:
            args["menu"] = menu
        if not observation:
            snapshot = self.ui_elements.get(bundle)
            if not snapshot:
                raise ValueError("请先 inspect 目标窗口，或用 menus 查看菜单")
            args["windowID"] = snapshot["windowID"]
            preview += " · " + (snapshot["window"] or "应用菜单") + "\n" + label
            if action == "key":
                if not key:
                    raise ValueError("请指定 key 快捷键")
                args["key"] = key
                preview += " " + key
            else:
                entry = snapshot["controls"].get(element)
                if not entry or action not in entry["actions"]:
                    raise ValueError("请重新查看窗口，选择支持此动作的控件")
                args.update(element=element, menuScope=snapshot["isMenu"])
                if snapshot["isMenu"] and snapshot.get("menu"):
                    args["menu"] = snapshot["menu"]
                preview += " " + (entry["label"] or entry["role"])
                if action in ("set_text", "insert_text"):
                    if not isinstance(text, str) or len(text.encode()) > 16_384:
                        raise ValueError("控件文字须在 16 KB 以内")
                    args["text"] = text
                    preview += "\n" + text
        try:
            if self.ui_transport is not None:
                data = self.ui_transport(args, preview)
            else:
                helper = Path(__file__).resolve().with_name("mac-ui")
                if not helper.is_file():
                    helper = Path(__file__).resolve().parent / "build/本地助手.app/Contents/Resources/engine/mac-ui"
                if not helper.is_file():
                    raise ValueError("缺少窗口操作工具，请先构建桌面 App")
                if not observation:
                    permitted = self.confirm_ui(preview) if self.confirm_ui else self.authorize([str(helper), preview])
                    if not permitted:
                        raise ApprovalDenied("用户取消了窗口操作")
                result = subprocess.run([str(helper)], input=json.dumps(args), text=True, capture_output=True, timeout=25, check=True)
                data = json.loads(result.stdout)
        except (subprocess.SubprocessError, json.JSONDecodeError) as exc:
            if observation:
                raise ValueError("读取窗口失败：" + str(exc)) from exc
            return {"ok": False, "code": "outcome_unknown", "error": "未能取得操作回执，请重新查看窗口。"}
        finally:
            self.ui_elements.pop(bundle, None)
        if data.get("error"):
            return {"ok": False, "code": data.get("code", "window_unavailable"), "error": data["error"]}
        if observation:
            self.ui_elements[bundle] = {"windowID": data["windowID"], "window": data["window"], "isMenu": action == "menus",
                                        "menu": menu, "controls": {row["id"]: row for row in data["elements"] if row["actions"]}}
        return {"app": bundle, **data}

    def mac_app(self, action, app, file=None, background=False):
        if not isinstance(app, str) or not app.strip() or "/" in app or protected_app(app):
            raise ValueError("请指定可操作的本机应用名或 bundle ID")
        if action not in ("open", "status") or type(background) is not bool:
            raise ValueError("action 须为 open 或 status，background 须为布尔值")
        state = app_status(app)
        if protected_app(state["bundle_id"]):
            raise ValueError("本助手不操作 Shadowrocket")
        from member_access import check_app
        check_app(self,state["bundle_id"])
        if getattr(self,"access",{}).get("mode") == "background":
            background=True
        if action == "status":
            return state
        args = ["/usr/bin/open"]
        if background:
            args.append("-g")
        args.extend(["-b", state["bundle_id"]])
        audit = {}
        if file is not None:
            target = self.path(file)
            if not target.is_file():
                raise ValueError("待打开的文档须为工作区中的普通文件")
            args.append(str(target))
            # Judge the resolved file and actual Launch Services bundle together.
            allowed, audit = self.approve_command(args, document=True)
            if not allowed:
                raise ApprovalDenied(f"未打开，请求未获本次授权：{shlex.join(args)}")
        if not background and hasattr(self,"confirm_foreground") and not self.confirm_foreground(state["bundle_id"]):
            raise ApprovalDenied("用户拒绝切换到目标应用。")
        result = subprocess.run(args, capture_output=True, text=True, timeout=10)
        if result.returncode:
            raise ValueError(result.stderr.strip() or "macOS 打开请求失败")
        deadline = time.monotonic() + 4
        while True:
            state = app_status(state["bundle_id"])
            if state["running"]:
                return {**state, "requested_file": file, **audit}
            if time.monotonic() >= deadline:
                raise ValueError("macOS 已接收打开请求，但尚未观测到应用进程")
            time.sleep(0.15)
