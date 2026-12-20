"""Turn-local evidence for concrete completion claims. Never replay model or tool text as proof."""

from pathlib import PurePath
from contextlib import contextmanager
import re
import shlex


_TOOLS = {
    "write": {"write_file", "edit_file", "export_result", "export_materials"},
    "command": {"run_command"},
    "read": {"read_file", "list_files", "search_text", "read_material", "read_spill", "search_library", "web_page", "session_search"},
    "delegate": {"consult_expert_squad", "ask_agent", "delegate_tasks", "handoff_to_member", "request_revision",
                 "ask_peer_help", "propose_requirement", "raise_issue"},
    "memory": {"memory"}, "skill": {"skill_manage"}, "script": {"execute_code"},
    "housekeeping": {"update_plan", "load_rule", "load_skill", "search_mcp_tools", "list_chat_directory"},
}
_LABELS = {"write": "文件写入", "test": "测试", "command": "命令执行", "read": "读取", "delegate": "委派",
           "memory": "记忆更新", "skill": "技能管理", "script": "工具编排"}


# Check only complete, literal integer equations. Never evaluate code, infer
# operands from the surrounding text or use a peer's statement as a receipt.
_EQUATION = re.compile(
    r"(?<![0-9a-zA-Z_.,+*/÷×%−^=＝\-])([0-9]{1,12})([+\-−×*÷/])([0-9]{1,12})[=＝]([\-−]?[0-9]{1,24})"
    r"(?![0-9a-zA-Z_+*/÷×%％^=＝−\-]|[,.][0-9])")


def checked_equations(texts):
    """Return bounded numeric evidence after independent responses are in."""
    facts = {}
    for text in texts:
        if not isinstance(text, str) or "\x60" in text:
            continue
        for line in text.splitlines():
            if not ("=" in line or "＝" in line) or re.search(r"\d\s*\*\*\s*\d",line):
                continue
            for match in _EQUATION.finditer(re.sub(r"\*\*|[ \t]", "", line)):
                left, op, right, stated = match.groups()
                a, b = int(left), int(right)
                op = {"−":"-", "*":"×", "/":"÷"}.get(op,op)
                if op == "÷" and (not b or a % b):
                    continue
                result = a+b if op == "+" else a-b if op == "-" else a*b if op == "×" else a//b
                formula = f"{a} {op} {b} = {result}"
                if formula not in facts and len(facts) >= 6:
                    continue
                facts[formula] = facts.get(formula, False) or result != int(stated.replace("−","-"))
    return [{"算式": formula, "存在误算": wrong} for formula,wrong in facts.items()]


def with_calculation_note(answer, facts, *, quote=False):
    """Distinguish local arithmetic from the model's original message."""
    if not facts:
        return answer
    own = {row["算式"]: row["存在误算"] for row in checked_equations([answer])}
    explain = [row["算式"] for row in facts
               if own.get(row["算式"], row["存在误算"] or quote)]
    return answer + "\n\n本机核算　" + "，".join(explain) + "。" if explain else answer


def _test_command(argv):
    """run_command passes literal argv to Popen. Never look for runner names in arbitrary arguments."""
    if not isinstance(argv, list) or not argv or not all(isinstance(arg, str) for arg in argv):
        return False
    exe, args = PurePath(argv[0]).name, argv[1:]
    if any(arg in ("--help", "-h", "-V", "--version", "--collect-only", "--co", "--list", "--dry-run")
           for arg in args):
        return False
    if re.fullmatch(r"python(?:\d+(?:\.\d+)?)?", exe):
        while args and args[0] in ("-B", "-I", "-E", "-s", "-u", "-P"):
            args = args[1:]
        return args[:2] in (["-m", "pytest"], ["-m", "unittest"])
    if exe in ("npm", "pnpm", "yarn", "bun", "make", "go", "cargo", "swift"):
        return args[:1] == ["test"] or (exe in ("npm", "pnpm", "yarn", "bun") and args[:2] == ["run", "test"])
    return (exe in ("pytest", "py.test", "jest", "vitest")
            or (exe == "node" and args[:1] == ["--test"]) or (exe == "xcodebuild" and "test" in args))


def _empty_suite(output):
    if re.search(r"^(?:Ran 0 tests?\b|No tests (?:found|ran|collected)\b|Tests:\s+0 total|# tests 0\b)", output, re.I | re.M):
        return True
    if "[no test files]" in output and not re.search(r"^ok\s", output, re.M):
        return True
    counts = re.findall(r"\b(?:Executed|Test run with) (\d+) tests?\b", output)
    return bool(counts) and all(n == "0" for n in counts)


_EXAMPLES = re.compile(
    r"```[\s\S]*?(?:```|\Z)|~~~[\s\S]*?(?:~~~|\Z)|^[ \t]*>.*$|\x60[^\x60\n]*\x60"
    r"|“[^”\n]*”|「[^」\n]*」|『[^』\n]*』|‘[^’\n]*’|\"[^\"\n]*\"|(?<!\w)'[^'\n]*'", re.M)
_ADVICE = re.compile(
    r"^(?:(?:请你?|帮我|麻烦你)\s*)*(?:如何|怎么|为什么|解释|介绍|讨论|举例|翻译|润色|假如|假设|如果|"
    r"纯讨论|随便聊|(?:不要|不用|无需)(?:实际)?执行[，, ]*(?:给|举|只|仅)|"
    r"(?:只|仅)(?:需|要)?(?:回复|回答|讨论|分析|解释|给出?|说明|提供)|(?:how|what|why|explain|translate|suppose)\b)", re.I)
_NONCLAIM = re.compile(
    r"没有|还没|没(?:有)?能|尚未|并未|未(?:曾|能|获|运行|执行|完成|通过|成功)|不能|无法|失败|拒绝|"
    r"不要|不必|无需|禁止|不允许|请勿|例如|示例|你可以|会看到|准备|将会|预计|是否|通过后|通过才|了吗|"
    r"\b(?:if|unless|would|could|cannot|not|never|failed|example(?!\.[a-z0-9])|suppose|will|plan to)\b|n['’]t\b", re.I)
_TEST = r"测试|单测|(?<![a-z0-9_])(?:tests?|pytest|unittest|jest|vitest)(?![a-z0-9_])"
_FILE = r"文件|代码|脚本|目录|文档|工作区|\.[a-z0-9]{1,10}(?![a-z0-9])|\b(?:files?|code|directories|folder|script)\b"
_WRITE = r"创建|新建|新增|写入|修改|编辑|更改|更新|保存|另存|导出|删除|修复"
_DID = r"(?:已(?:经)?(?:成功|完成了?)?|成功)\s*(?:(?:为|帮|把|将|在|对|用|通过).{0,32}?)?"
_REQUESTS = {
    "write": rf"{_WRITE}|(?:生成|写).{{0,18}}(?:{_FILE})|\b(?:create|write|edit|modify|delete|save|fix|export)\b",
    "test": rf"(?:跑|运行|执行|重跑|run|execute).{{0,20}}(?:{_TEST})|^(?:{_TEST})(?!文件|脚本|代码|用例)",
    "command": r"执行|运行|命令|\b(?:run|execute|command)\b",
    "read": r"读取|查看|查找|搜索|列出|\b(?:read|inspect|search|list)\b",
    "delegate": r"委派|交接|转交|会诊|派遣|\bdelegate\b",
}
_CLAIMS = {
    "write": rf"{_DID}(?:{_WRITE}|生成)|(?:{_WRITE})(?:了|好了|成功|完毕|完成)|(?:写|改|建)好了|"
             r"(?:^|\b(?:i|we|was|been)(?:'ve| have)? )(?:successfully )?(?:created|wrote|written|saved|edited|modified|deleted|exported)\b",
    "command": rf"{_DID}(?:执行|运行|跑完)|(?:运行|执行)了|(?:命令|脚本).{{0,10}}(?:成功|执行完毕|运行完毕)|"
               r"\b(?:i|we|(?:the )?command)(?:'ve| have| was)? (?:successfully )?(?:ran|run|executed)\b",
    "test": rf"(?:{_TEST}).{{0,14}}(?:通过|成功|已执行|已运行|完成|\bpassed\b)|"
            rf"(?:{_DID}(?:运行|执行|跑|通过|完成)|(?:运行|执行|跑|通过)了|并(?:运行|执行|通过)|"
            rf"\b(?:ran|passed|executed)\b).{{0,24}}(?:{_TEST})",
    "read": rf"(?:{_DID}(?:读取|查看|搜索|列出)|(?:读取|查看|搜索|列出)了)|\b(?:i|we)(?:'ve| have)? (?:read|inspected|searched)\b",
    "delegate": rf"{_DID}(?:委派|交接|转交|派遣|发起会诊)|(?:委派|转交|派遣)了|\bdelegated\b",
}


def _clauses(text):
    plain = _EXAMPLES.sub(" ", text or "").replace("**", "")
    # A condition scopes over its consequent. A failure in one clause must not
    # conceal a separate success claim ("写入失败，但测试已通过").
    for sentence in re.split(r"[。！\n;；]|(?<=[.!?？])\s+|但是?|不过|然而|\bbut\b", plain, flags=re.I):
        if re.search(r"如果|假设|假如|[?？]|^\s*(?:请)?点击|\b(?:if|suppose)\b", sentence, re.I):
            continue
        for part in re.split(r"[,，]|(?<=失败)而|(?=并已|且已|同时已)", sentence):
            if part.strip() and not _NONCLAIM.search(part):
                yield part.strip()


def _specific_actions(kinds, text):
    # A learning change does not prove a workspace edit. A successful script
    # need not have issued a terminal command, written files or run tests.
    if "write" in kinds and not re.search(_FILE, text, re.I):
        if re.search(r"记忆|用户偏好|\bmemory\b", text, re.I):
            kinds.remove("write")
            kinds.add("memory")
        elif re.search(r"技能|\bskill_manage\b", text, re.I):
            kinds.remove("write")
            kinds.add("skill")
    if "command" in kinds and re.search(r"工具编排|execute_code", text, re.I) and not re.search(r"命令|终端|run_command", text):
        kinds.remove("command")
        kinds.add("script")
    return kinds


def _requested(prompt):
    # Recognize an explicit test invocation without treating quoted arguments
    # ("echo create file") as additional requests.
    def inline_command(match):
        try:
            if _test_command(shlex.split(match[2])):
                return match[1] + " tests"
        except ValueError:
            pass
        return match[0]

    prompt = re.sub(r"(运行|执行|跑|run|execute)\s*`([^`\n]+)`", inline_command, prompt, flags=re.I)
    # A work report often quotes a past accomplishment ("已修复 3 个问题").
    # Its verb is not a request for another workspace edit. Strip only those
    # completed verbs, never a later imperative in the same request. Concrete
    # claims about writing a file still require a receipt in _claims.
    prior = re.compile(rf"(?:已(?:经)?\s*(?:成功|完成了?)?\s*(?:{_WRITE})|(?:{_WRITE})了)")
    # In “只给正文，不生成文件” the latter is a boundary, not a task.
    # Leave subsequent positive instructions intact and don't join a verb
    # in one clause to a file name in the next when detecting a request.
    prompt = re.sub(rf"不(?:得|能)不(?=\s*(?:{_WRITE}|生成|写))","必须",prompt)
    blocked = re.compile(rf"(?:(?:先|暂|请)?不(?:用|需要|再|许)?|请勿|先别)"
                         rf"\s*(?:再|另外|单独|实际|直接)?\s*(?:{_WRITE}|生成|写(?!作))")
    text = "\n".join(prior.sub(" ",blocked.sub(" ",part)) for part in _clauses(prompt))
    return _specific_actions({key for key, pattern in _REQUESTS.items() if re.search(pattern, text, re.I)}, text)


def _claims(prompt, answer, requested=None):
    if _ADVICE.match(prompt.strip()):
        return set()
    if requested is None:
        requested = _requested(prompt)
    claims = set()
    for part in _clauses(answer):
        kinds = {key for key, pattern in _CLAIMS.items() if re.search(pattern, part, re.I)}
        _specific_actions(kinds, part)
        if not re.search(_FILE, part, re.I) and (
                "write" not in requested or re.search(r"群聊|群组|成员|计划|会话", part)):
            kinds.discard("write")
        if "test" in requested and ("command" in kinds or re.fullmatch(r"(?:全部)?通过了?[.!]?", part)):
            kinds.add("test")
        if "test" in kinds:
            kinds.discard("command")
        if re.fullmatch(r"(?:已(?:经)?)?(?:全部)?完成了?[.!]?|done[.!]?", part, re.I):
            targets = requested - ({"command"} if "test" in requested else set())
            if len(targets) == 1:
                kinds.update(targets)
        claims.update(kinds)
    return claims


class ExecutionEvidenceTracker:
    """Only the dispatcher records tool outcomes. Keep metadata, never file content or command output."""

    def __init__(self):
        self.approval_denied = False
        self.outcome_unknown = False
        self.unverified_completion = False
        self.successful = set()
        self.paths = []
        self.checked_files = set()
        self.exit_code = None

    def record(self, name, args, result, *, focused_lookup=False):
        if name == "run_command":
            self.exit_code = result.get("exit_code")
        if result.get("code") == "approval_denied":
            self.approval_denied = True
            return
        if result.get("code") == "outcome_unknown":
            self.outcome_unknown = True
            return
        args = args if isinstance(args, dict) else {}
        kind = next((k for k, tools in _TOOLS.items() if name in tools), None)
        if focused_lookup:
            # Only the dispatcher's selected, scope-checked MCP method is
            # evidence of a lookup. A catalog search is not one.
            kind = "read"
        if name in ("memory", "skill_manage") and args.get("action") in ("list", "view"):
            kind = "read"
        if name in ("mac_app", "mac_ui") and args.get("action") in ("status", "inspect", "menus"):
            kind = "read"
        ok = result.get("ok") is True
        if kind == "command":
            ok = ok and self.exit_code == 0 and not result.get("timed_out")
            if _test_command(args.get("argv")):
                self.successful.discard("test")
                if ok and not _empty_suite(result.get("output") or ""):
                    self.successful.add("test")
        if not ok or not kind:
            return
        if kind == "write":
            if name == "edit_file" and "old" in args and args["old"] == args.get("new"):
                return
            self.successful.discard("test")  # Earlier tests cannot verify later changes.
            path = result.get("path") or args.get("path")
            if isinstance(path, str) and path not in self.paths:
                self.paths.append(path)
        self.successful.add(kind)

    def absorb_completed(self, verified):
        """Copy only tool metadata of a successfully settled, current attempt."""
        if verified.approval_denied or verified.outcome_unknown or verified.unverified_completion:
            return
        if "write" in verified.successful or verified.exit_code is not None:
            self.successful.discard("test")
        if verified.exit_code is not None:
            self.exit_code = verified.exit_code
        self.successful.update(verified.successful)
        self.checked_files.difference_update(verified.paths)
        self.checked_files.update(verified.checked_files)
        self.paths.extend(p for p in verified.paths if p not in self.paths)

    def record_verification(self, report):
        """Use the trusted gate runner's actual argv and result, never a peer's verdict."""
        if not report or report.get("status") not in ("passed", "repaired") or report.get("exitCode") != 0:
            return
        for line in report.get("command", "").splitlines():
            try:
                argv = shlex.split(line)
            except ValueError:
                return
            if argv:
                self.record("run_command", {"argv": argv}, {"ok": True, "exit_code": 0,
                                                           "output": report.get("outputExcerpt", "")})

    def can_correct(self, prompt, answer, enabled_names):
        if self.approval_denied or self.outcome_unknown or not enabled_names:
            return False
        missing = (_claims(prompt, answer) - self.successful) & _requested(prompt)
        return any(_TOOLS["command" if kind == "test" else kind].intersection(enabled_names)
                   for kind in missing)

    def honest_answer(self, prompt, answer):
        missing = _claims(prompt, answer) - self.successful
        if not missing:
            return answer
        self.unverified_completion = True
        labels = "、".join(label for key, label in _LABELS.items() if key in missing)
        status = []
        if self.paths:
            status.append("本轮已写入 " + "、".join(self.paths) + "。")
        if self.approval_denied:
            status.append("有操作未获授权，已停止重试。")
        if self.outcome_unknown:
            status.append("有操作结果未知，未重复提交。")
        if self.exit_code is not None:
            status.append(f"最近一条命令的退出码为 {self.exit_code}。")
        return "".join(status) + f"本轮没有收到{labels}成功的工具回执，无法确认完成。"


def claims_unverified_execution(prompt, answer, tracker):
    return bool(_claims(prompt, answer) - tracker.successful)


def unfinished_action(prompt, answer, offered):
    """One bounded nudge for a plan or a mistaken blanket capability denial.

    Never override a policy, a refused approval or a missing prerequisite.
    This is for a first reply with no tool attempts and a concrete request.
    """
    if (not offered or _ADVICE.match(prompt.strip()) or len(answer) > 360 or
            re.search(r"如何|怎么|是否|只要|只需|不要|别|不用|禁止|建议|举例|假如|[?？]", prompt) or
            re.search(r"[?？]|确认|授权|审批|权限|危险|风险|安全|隐私|敏感|凭据|密码|禁止|拒绝|"
                      r"缺少|缺失|请提供|请指定|没找到|不存在|不明确|需要你|待补充", answer)):
        return None
    deferred = re.match(r"^(?:好的?[，,。 ]*|收到[，,。 ]*|没问题[，,。 ]*)?(?:我(?:会|将|打算|准备|先|来|马上|现在就)|"
                        r"下一步|接下来我|我计划|稍后我|I (?:will|plan to)|I'll)", answer, re.I)
    unavailable = re.search(r"(?:我|当前|这里).{0,12}(?:没有|无法|不能|不具备|没法).{0,18}"
                            r"(?:工具|能力|读取|访问|写入|编辑|查看|操作|运行)|"
                            r"(?:没有|未提供).{0,8}(?:文件|命令|工作区).{0,6}工具", answer)
    if not (deferred or unavailable):
        return None
    requested = _requested(prompt)
    relevant = {"read":{"read_file","list_files","search_text","read_material"},
                "write":{"write_file","edit_file","export_result","export_materials"},
                "command":{"run_command"}, "test":{"run_command"}}
    if not any(names.intersection(offered) for kind,names in relevant.items() if kind in requested):
        return None
    return ("刚才只描述了打算或笼统否认了能力。重新检查本轮实际提供的工具。能在授权范围内完成就执行并核实，"
            "确有缺项只问关键条件，不能执行就说明具体原因。不可换渠道规避授权。",
            "本轮还没有执行工具操作，无法确认完成。")


def arithmetic_mismatch(prompt, answer):
    """Check only unambiguous positive integer equalities in a calculation request."""
    if (not re.search(r"多少|几[个件天人元箱]|核算|计算|合计|总价|总数|加起来|算一[下算]|[0-9]\s*[-+*/×÷]\s*[0-9]",prompt)
            or re.search(r"引用|复述|翻译|原样|照抄|举例|找错|错误|错在|错了|代码|改写|润色|逐字", prompt)
            or re.search(r"错|不对|不成立|误算|原文|例子|假设|如果|例如|[?？\x60]|[<>]\s*[-\d]",answer)):
        return []
    # Exclude number groupings, negative and chained expressions; those
    # require more context than a single two-operand equality provides.
    lines = [line for line in answer.splitlines()
             if not re.search(r"[0-9][,，][0-9]{3}|[−-]\s*\d+\s*[+×÷*/]|[+×÷*/-]\s*\d+\s*[+×÷*/-]",line)]
    return [row["算式"] for row in checked_equations(lines) if row["存在误算"]]


# Hold only possible completion clauses. Ordinary deltas must reach workflow
# observers immediately, even while inference is blocked mid-sentence.
_POSSIBLE_CLAIM = re.compile(r"[我已成创新写修编更保另导删改建运执跑通测单命脚读查搜列委交转派全完]|[a-z]", re.I)
_BOUNDARY = re.compile(r"[。！？\n]|[.!?]\s")


@contextmanager
def guard_stream(model, prompt, tracker, *, awaiting_mcp=False, hold_short_copy=False):
    """Check complete sentences before posting provisional success to the UI."""
    source = getattr(model, "__dict__", {}).get("stream_source", model)
    publish = getattr(source, "__dict__", {}).get("on_delta")
    if not callable(publish):
        yield
        return
    if awaiting_mcp or hold_short_copy:
        # A model can stream a guessed number before it emits the actual
        # tool proposal. Only a subsequent pass with a receipt may stream.
        # A one-line selection may start with a redundant title. Deliver
        # that short answer only after its formatting has been checked.
        source.on_delta = lambda _piece: None
        try:
            yield
        finally:
            source.on_delta = publish
        return
    if _ADVICE.match(prompt.strip()):
        yield
        return
    requested = _requested(prompt)
    pending = []
    sent = 0
    holding = False
    withheld = False

    def flush():
        nonlocal withheld, sent, holding
        if not pending or withheld:
            return
        sentence = "".join(pending)
        pending.clear()
        if _claims(prompt, sentence, requested) - tracker.successful:
            withheld = True
        elif sent < len(sentence):
            publish(sentence[sent:])
        sent = 0
        holding = False

    def receive(piece):
        nonlocal sent, holding
        if withheld or not piece:
            return
        start = 0
        for match in _BOUNDARY.finditer(piece):
            pending.append(piece[start:match.end()])
            flush()
            if withheld:
                return
            start = match.end()
        part = piece[start:]
        if part:
            holding = holding or bool(_POSSIBLE_CLAIM.search(part))
            if not holding:
                publish(part)
                sent += len(part)
            pending.append(part)

    source.on_delta = receive
    try:
        yield
        flush()
    finally:
        source.on_delta = publish
