"""Decide on the complete argv before consulting any workspace or turn grant."""
import fcntl
import json
import os
from pathlib import Path
import re
import shutil
import tempfile

from local_tools import protected_app
from model_providers import _support_dir


MODES = ("smart", "workspace", "strict")
ALWAYS_ASK = set("""
    sudo su doas csrutil spctl launchctl diskutil defaults security osascript kill killall pkill
    chmod chown chflags xattr crontab rm rmdir shred dd mkfs truncate unlink env printenv
    sh bash zsh dash fish ksh tcsh csh eval exec curl wget ssh scp sftp rsync nc ncat netcat
    telnet ftp npx xargs nohup command time script parallel busybox nice timeout
""".split())
READ_ONLY = set("""
    pwd whoami uname sw_vers date which whereis ls stat file wc du df head tail cat nl grep
    egrep fgrep rg ag jq diff shasum md5
""".split())
JS_MANAGERS = {"npm", "pnpm", "yarn", "bun"}
DEV_SUBCOMMANDS = {"swift": {"test", "build"}, "cargo": {"check", "test", "clippy", "build"},
                   "go": {"test", "vet", "build"}}
VERSION_TOOLS = set("""
    python python3 pip pip3 pytest node ruby perl gem brew go cargo rustc swift swiftc xcodebuild
    clang clang++ gcc g++ cmake make git tsc javac java
""".split()) | JS_MANAGERS
VERSION_FLAGS = {"--version", "-V", "-version"}
GIT_READ = {"status", "diff", "log", "show", "rev-parse", "ls-files", "blame", "describe"}
FIND_ACTIONS = {"-delete", "-exec", "-execdir", "-ok", "-okdir", "-fprint", "-fprint0", "-fprintf", "-fls"}
STATIC_FILES = {".md", ".txt", ".json", ".yaml", ".yml", ".toml", ".csv", ".log",
                ".pdf", ".png", ".jpg", ".jpeg", ".webp"}
EXECUTING_APPS = ("terminal", "iterm", "scripteditor", "python", "automator", "warp", "kitty", "alacritty")
BIN_DIRS = {"/bin", "/usr/bin", "/sbin", "/usr/sbin", "/usr/local/bin", "/opt/homebrew/bin"}
RECOGNIZED = READ_ONLY | VERSION_TOOLS | {"find", "xcrun", "open", "awk", "sed", "yq"}
BUILD_TOOLS = JS_MANAGERS | DEV_SUBCOMMANDS.keys() | {"pytest", "python", "python3", "swiftc", "tsc", "xcodebuild"}
RESPONSE_FILE_TOOLS = BUILD_TOOLS | {"clang", "clang++", "gcc", "g++", "rustc", "java", "javac"}
EXECUTION_FLAGS = {"--eval", "--exec", "-exec", "-toolexec", "--script-shell", "--shell", "--node-options",
                   "--require", "--import", "--loader", "--compiler", "--toolchain", "-frontend", "-load",
                   "-plugin-path", "-fplugin", "-gcflags", "-asmflags", "-ldflags", "-e"}


def _valid_argv(argv):
    return (isinstance(argv, (list, tuple)) and bool(argv)
            and all(isinstance(arg, str) and "\0" not in arg for arg in argv) and bool(argv[0]))


def escapes_workspace(argv, workspace):
    """Resolve explicit operands, including relative symlinks, using the child's cwd."""
    root = Path(workspace).expanduser().resolve()
    for arg in argv[1:]:
        if arg.startswith("-"):
            if "=" in arg:
                arg = arg.split("=", 1)[1]
            elif re.match(r"^-[ICLof](?:/|~|\.\.)", arg):
                arg = arg[2:]
            else:
                continue
        if arg == "/dev/null":
            continue
        if "://" in arg or arg.startswith("//"):
            return True
        try:
            if not (root / Path(arg).expanduser()).resolve().is_relative_to(root):
                return True
        except (OSError, RuntimeError, ValueError):
            return True
    return False


def _executable_risk(exe, workspace):
    # Popen resolves a relative PATH entry after changing the child's cwd.
    if "/" in exe:
        path = workspace / exe
        if path.name in RECOGNIZED and str(Path(exe).parent) not in BIN_DIRS:
            return True
    else:
        search = os.pathsep.join(str(workspace / part) for part in os.get_exec_path())
        found = shutil.which(exe, path=search)
        if not found:
            return False  # The OS will report a missing executable if approved.
        path = Path(found)
    try:
        target = path.resolve()
        return (protected_app(str(target)) or target.name.casefold() in ALWAYS_ASK
                or path.name in RECOGNIZED and (path.is_relative_to(workspace) or target.is_relative_to(workspace)))
    except (OSError, RuntimeError, ValueError):
        return True


def _static_document(argv, workspace):
    if argv[0] != "/usr/bin/open":
        return False
    args = argv[1:]
    if args[:1] == ["-g"]:
        args = args[1:]
    if len(args) != 3 or args[0] != "-b":
        return False
    bundle, filename = args[1:]
    if not re.fullmatch(r"[A-Za-z0-9][\w.-]*", bundle) or any(part in bundle.casefold() for part in EXECUTING_APPS):
        return False
    if not Path(filename).is_absolute():
        return False
    path = workspace / filename
    resolved = path.resolve()
    return (resolved.is_relative_to(workspace) and path.suffix.lower() in STATIC_FILES
            and resolved.suffix.lower() in STATIC_FILES and (not resolved.exists() or resolved.is_file()))


def _git_args(args):
    # Other global options can change the working tree, configuration or executable.
    while args and args[0] in ("--no-pager", "--no-optional-locks", "--literal-pathspecs"):
        args = args[1:]
    return args


def _git_high_risk(args):
    if not args:
        return False
    sub, *rest = _git_args(args) or [""]
    flags = {a.split("=", 1)[0] for a in rest}
    if sub.startswith("-") and sub not in VERSION_FLAGS:
        return True
    if flags & {"--exec", "--ext-diff", "--textconv", "--output", "--no-verify", "--upload-pack", "--exec-path",
                "--open-files-in-pager"}:
        return True
    if sub in {"push", "reset", "clean", "rebase", "filter-branch", "restore", "fetch", "pull", "clone", "ls-remote"}:
        return True
    if sub == "checkout":
        return bool(flags & {"--", "--force", "--discard-changes"}) or any(re.match(r"^-[^-]*[fB]", a) for a in rest)
    if sub == "branch":
        return bool(flags & {"--delete", "--force"}) or any(re.match(r"^-[^-]*[dDfM]", a) for a in rest)
    if sub == "stash":
        return bool(rest and rest[0] in ("drop", "clear", "pop"))
    return sub == "remote" and bool(rest and rest[0] in ("update", "prune"))


def _command_risk(name, args):
    words = set(args)
    flags = {arg.split("=", 1)[0] for arg in args if arg.startswith("-")}
    if len(args) == 1 and args[0] in VERSION_FLAGS and name in VERSION_TOOLS:
        return False
    if name in RESPONSE_FILE_TOOLS and any(arg.startswith("@") for arg in args):
        return True
    if name in ALWAYS_ASK or name.startswith("mkfs."):
        return True
    if name == "git":
        return _git_high_risk(args)
    if name == "find":
        return bool(words & FIND_ACTIONS)
    if name in ("awk", "gawk", "nawk"):
        return any(re.search(r"\bsystem\s*\(", a) for a in args)
    if re.fullmatch(r"pip(?:[23](?:\.\d+)*)?", name):
        return bool(words & {"install", "uninstall"})
    if name in JS_MANAGERS and (args[:2] == ["run", "env"] or name == "yarn" and not args):
        return True
    if name in JS_MANAGERS and words & {"install", "i", "add", "remove", "uninstall", "publish", "dlx", "exec", "x"}:
        return True
    if name == "brew":
        return bool(words & {"install", "uninstall", "tap"})
    if name == "gem":
        return bool(words & {"install", "uninstall", "push"})
    if name == "cargo" and (words & {"install", "uninstall", "publish"} or "--config" in flags):
        return True
    if re.fullmatch(r"python(?:[23](?:\.\d+)*)?", name):
        options = iter(args)
        for option in options:
            if option == "-" or re.match(r"^-[bBdEiIOPqRsSuvx]*c", option):
                return True
            module_flag = re.fullmatch(r"-[bBdEiIOPqRsSuvx]*m(.*)", option)
            if module_flag:
                module = module_flag[1] or next(options, "")
                if module in ("timeit", "ensurepip"):
                    return True
                if module in ("pip", "pip.__main__") and words & {"install", "uninstall"}:
                    return True
    if name in ("node", "bun", "ruby", "perl"):
        if flags & {"--eval", "--print", "--require", "--import", "--loader"} or any(
                re.match(r"^-[^-]*[eE]", a) for a in args if not a.startswith("--")):
            return True
        if name in ("node", "bun") and any(re.match(r"^-[pr]", a) for a in args):
            return True
    if name in BUILD_TOOLS:
        if flags & EXECUTION_FLAGS:
            return True
        if any(a.startswith(("-X", "-load-plugin", "-external-plugin", "-fplugin=")) for a in args):
            return True
        if name == "pytest" and any(a.startswith(("-p", "--override-ini")) for a in args):
            return True
    if name in ("rg", "ag") and flags & {"--pre", "--hostname-bin", "--pager"}:
        return True
    if name == "jq":
        return (bool(flags & {"-f", "--from-file", "--run-tests"})
                or any(re.search(r"\b(?:env|ENV|import|include)\b", a) for a in args))
    if name == "file" and ("--compile" in flags or any(re.match(r"^-[^-]*C", a) for a in args)):
        return True
    # A date operand can set the system clock. A format string or query is read-only.
    if name == "date" and args and "-j" not in args:
        rest = iter(args)
        for arg in rest:
            if arg in ("-r", "-v"):
                next(rest, None)
            elif not (arg.startswith(("+", "-v")) or arg in ("-u", "-R", "-I")):
                return True
    return False


def is_high_risk(argv, workspace):
    if not _valid_argv(argv) or any(protected_app(a) for a in argv):
        return True
    root = Path(workspace).expanduser().resolve()
    if escapes_workspace(argv, root) or _executable_risk(argv[0], root):
        return True
    name = Path(argv[0]).name.casefold()
    if name == "xcrun":
        # A grant for the launcher must still pass the policy for the delegated tool.
        return (len(argv) < 2 or not re.fullmatch(r"[\w+][\w.+-]*", argv[1])
                or is_high_risk(argv[1:], root))
    if name == "open":
        return not _static_document(argv, root)
    return _command_risk(name, argv[1:])


def _readonly(name, args):
    if name in READ_ONLY or name in ("find", "open"):
        return True
    if len(args) == 1 and args[0] in VERSION_FLAGS and name in VERSION_TOOLS:
        return True
    if name != "git":
        return False
    sub, *rest = _git_args(args) or [""]
    if sub == "branch":
        flags = {"--show-current", "--list", "-a", "-r", "-v", "-vv", "-av", "-rv"}
        return all(a in flags or ("--list" in rest and not a.startswith("-")) for a in rest)
    if sub == "remote":
        return rest in ([], ["-v"])
    if sub == "tag":
        return not rest or rest[0] in ("-l", "--list") and all(not a.startswith("-") for a in rest[1:])
    return sub in GIT_READ


def is_safe_readonly(argv, workspace):
    return not is_high_risk(argv, workspace) and _readonly(Path(argv[0]).name, argv[1:])


def _python_module_end(args):
    offset = 1 if args[:1] == ["-B"] else 0
    if len(args) >= offset + 2 and args[offset] == "-m" and not args[offset + 1].startswith("-") and args[offset + 1]:
        return offset + 2
    return 0


def _development(name, args):
    sub = args[0] if args else ""
    if name in ("python", "python3"):
        end = _python_module_end(args)
        return bool(end and args[end - 1] in ("unittest", "py_compile"))
    if name in JS_MANAGERS:
        script = args[1] if sub == "run" and len(args) > 1 else sub
        return script in ("test", "build", "lint", "typecheck")
    if name == "xcrun":
        return args[:2] == ["swiftc", "-typecheck"]
    if name == "swiftc":
        return sub == "-typecheck"
    if name == "tsc":
        return "--noEmit" in args and "false" not in args
    return name == "pytest" or sub in DEV_SUBCOMMANDS.get(name, ())


def _prefix(argv):
    name, args = Path(argv[0]).name, argv[1:]
    if name == "open":
        return None
    if name in ("python", "python3"):
        end = _python_module_end(args)
        if end:
            return list(argv[:end + 1])
    if name in JS_MANAGERS and len(args) >= 2 and args[0] == "run" and not args[1].startswith("-"):
        return list(argv[:3])
    if name in JS_MANAGERS | {"git", "cargo", "go", "swift", "xcrun"} and args and not args[0].startswith("-"):
        return list(argv[:2])
    return [argv[0]]


def suggested_prefix(argv, workspace=None):
    if is_high_risk(argv, workspace if workspace is not None else Path.cwd()):
        return None
    return _prefix(argv)


class CommandRuleStore:
    """Swift and Python use the same POSIX lock for every read/modify/replace."""
    def __init__(self, directory=None):
        self.path = (Path(directory) if directory is not None else _support_dir()) / "command_rules.json"

    def _read(self):
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
        except FileNotFoundError:
            return {"version": 1, "workspaces": {}}
        if (not isinstance(data, dict) or type(data.get("version")) is not int or data["version"] != 1
                or not isinstance(data.get("workspaces"), dict)
                or not all(isinstance(rows, list) and all(_valid_argv(row) for row in rows)
                           for rows in data["workspaces"].values())):
            raise ValueError("无法识别命令规则文件")
        return data

    def list(self, workspace):
        key = str(Path(workspace).expanduser().resolve())
        return self._read()["workspaces"].get(key, [])

    def _change(self, workspace, action, prefix=None):
        if action not in ("add", "remove", "clear") or action != "clear" and not _valid_argv(prefix):
            raise ValueError("命令前缀无效")
        key = str(Path(workspace).expanduser().resolve())
        self.path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        fd = os.open(self.path.with_suffix(".lock"), os.O_CREAT | os.O_RDWR, 0o600)
        with os.fdopen(fd, "r+") as lock:
            fcntl.flock(lock, fcntl.LOCK_EX)
            data = self._read()
            entries = data["workspaces"].get(key, [])
            if action == "add":
                updated = entries if list(prefix) in entries else [*entries, list(prefix)]
            elif action == "remove":
                updated = [item for item in entries if item != list(prefix)]
            else:
                updated = []
            if updated == entries:
                return entries
            data["workspaces"][key] = updated
            fd, temp = tempfile.mkstemp(prefix=".command-rules-", dir=self.path.parent)
            try:
                with os.fdopen(fd, "w", encoding="utf-8") as output:
                    json.dump(data, output, ensure_ascii=False)
                os.replace(temp, self.path)
            finally:
                Path(temp).unlink(missing_ok=True)
            return updated

    def add(self, workspace, prefix):
        return self._change(workspace, "add", prefix)

    def remove(self, workspace, prefix):
        return self._change(workspace, "remove", prefix)

    def clear(self, workspace):
        return self._change(workspace, "clear")


class CommandPolicy:
    def __init__(self, workspace, mode="smart"):
        self.workspace = Path(workspace).expanduser().resolve()
        self.mode = mode if mode in MODES else "smart"
        self.store = CommandRuleStore()
        self.turn = set()

    def suggested_prefix(self, argv):
        return None if self.mode == "strict" else suggested_prefix(argv, self.workspace)

    def evaluate(self, argv, document=False):
        if _valid_argv(argv) and any(protected_app(a) for a in argv):
            return "deny", None
        if self.mode == "strict" or is_high_risk(argv, self.workspace):
            return "prompt", None
        name, args = Path(argv[0]).name, argv[1:]
        if _readonly(name, args):
            return "只读", None
        if self.mode == "workspace" and _development(name, args):
            return "开发", None
        try:
            stored = self.store.list(self.workspace)
        except (OSError, ValueError):
            stored = []  # A damaged rule file never grants permission.
        if any(tuple(argv[:len(prefix)]) == tuple(prefix) for prefix in (*self.turn, *stored)):
            return "已信任前缀", None
        return "prompt", _prefix(argv)

    def remember_prefix(self, prefix):
        if not prefix or self.suggested_prefix(prefix) != list(prefix):
            return False
        self.store.add(self.workspace, prefix)
        return True

    def remember(self, argv, scope):
        prefix = self.suggested_prefix(argv)
        if prefix and scope == "turn":
            self.turn.add(tuple(prefix))
        elif prefix and scope == "workspace":
            self.remember_prefix(prefix)

    def rules(self, action="list", prefix=None):
        if action == "list":
            return self.store.list(self.workspace)
        if action == "clear":
            return self.store.clear(self.workspace)
        if action in ("add", "remove"):
            return getattr(self.store, action)(self.workspace, prefix)
        raise ValueError("未知命令规则操作")
