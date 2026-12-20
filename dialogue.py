"""Turn-local dialogue policy shared by desktop conversations and the local engine.

Only the current user message may request an action. A reply in the preceding
turn can resolve what the user refers to, never grant permissions or name tools.
"""

from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass
import hashlib
import json
import re

from tool_catalog import argument_issue, function


# A group may run several different agents concurrently on the same model.
# Never mutate a provider's saved effort or a shared model instance here.
AUTO_EFFORT = ContextVar("dialogue_effort", default=None)


_CLOCK = r"(?:\d{1,2}[:：]\d{2}|[\d零一二两三四五六七八九十]{1,3}[点时](?:半|[一三]刻|[0-9零一二三四五六七八九十]{1,3}分?)?)"
_INTERVAL = re.compile(_CLOCK + r"\s*(?:到|至|[-–—~～－])\s*(?:上午|中午|下午|傍晚|晚上|凌晨)?" + _CLOCK)


def schedule_guidance(text):
    """Guidance for one explicitly timed agenda. Never insert source text as instructions."""
    if (not isinstance(text, str) or len(text)>4096 or
            not re.search(r"流程|日程|排程|时间表|安排.{0,6}(?:活动|时间|环节)|活动安排", text) or
            re.search(r"提前|之后|结束后|活动前|开始前|预备|另外安排|延时|延长|跨夜|次日|凌晨|备选|改期", text) or
            len(_INTERVAL.findall(text))!=1):
        return ""
    return ("排流程时以用户原定起止时间为准。第一项从原定开始时间起，最后一项在原定结束时间收尾。"
            "各环节写连续的起止时间，签到也排在时段内，不额外要求提前到场。")


@contextmanager
def thinking_scope(effort):
    token = AUTO_EFFORT.set(effort)
    try:
        yield
    finally:
        AUTO_EFFORT.reset(token)


_GREETING = re.compile(r"(?:大家|各位|你们|你|早上|晚上|下午|上午|中午)好(?:呀|啊|哇|吗)?|嗨|哈[啰喽]|早安?|"
                       r"晚安|在吗|谢谢(?:大家|你们|你)?|辛苦了|hi|hello|hey|thanks?", re.I)
_NO_ACTION = re.compile(r"(?:不用|不必|不要|无需|禁止|别|不许|先不)(?:再|去|实际|真的|帮我|直接|先|给我)*"
                        r"(?:执行|动手|操作(?:电脑)?|动我的|(?:调用|使用|用)(?:任何|外部|本地)?工具)"
                        r"|\b(?:do not execute|don['’]t execute|no tools)\b", re.I)
_ONLY = re.compile(r"(?<!不要)(?<!不用)(?<!别)(?:仅|只)(?:需|要|用)?(?:回答|聊聊|用文字回答|讨论|解释一下|说思路|讲思路)"
                   r"|先回答我(?:的)?问题|\bjust answer\b", re.I)
_THEN_DO = re.compile(r"(?:然后|接着|再|随后|并且|并)(?:请|直接|实际|帮我|替我|给我|你)*"
                      r"(?:操作|动手|执行|实现|运行|写入|修改|改好|保存|落地|创建|修复|调用|测试|验证)")
_ACT = re.compile(r"打开|发给|发送|转给|发到|建群|新建|建个|查一下|查查|查找|搜索|检索|查询|读取|读一下|拉取|"
                  r"看一下|看看|运行|执行|核实|验证|操作|修改|点击|写入|存到|保存|实现|落实|修复|创建|添加|接入|删除|"
                  r"安装|帮我改|直接改|动手|导出|测试|试一下|协作|同事|分工|部门|会诊|历史|记忆|上次聊天|文件|附件|网页|联网|工具调用|MCP|"
                  r"(?<![\w])[@＠][\w-]+|(?:问问|请教|咨询|交给|委托)|"
                  r"\b(?:write|save|send|fetch|execute|run|edit|open|create|install|search|check|test|fix|verify)\b", re.I)
_ANALYSE = re.compile(r"推理|认真想|深入|仔细|深度|推演|思考|推导|论证|权衡|取舍|复盘|矛盾|根因|利弊|排查|重算|重新算|重新计算|"
                      r"比较|对比|分析|哪(?:个|种).{0,12}(?:合适|推荐|好|选)|为什么|评估|怎么选|风险|"
                      r"\b(?:compare|investigate|analy[sz]e|why|tradeoffs?|reason carefully)\b", re.I)
_REPHRASE = re.compile(r"^(?:请|帮我|再|给我|把它|把上面|这段话|上面|这次)*"
                        r"(?:短一点|简短点|说人话|精简|重写|改写|润色|翻译|换个说法|压缩成|缩成|改成|浓缩成|一句话|"
                        r"具体点|具体一点|详细点|再详细点|说详细点|展开说|举个例子|打个比方|换个例子|"
                        r"summarize|rephrase|translate|shorter|elaborate)", re.I)
_COMPOSE = re.compile(r"(?:起|取|想|给|拟|推荐).{0,12}(?:个名字|个名称|标题|口号|标语|队名|取名|起名)|"
                      r"(?:写|拟|改|给|编|来|生成|讲|说).{0,12}(?:一句|两句|几句|文案|一段|首诗|故事|邀请语|祝福语|邀请函|笑话|通知稿|草稿)")
_CORRECT = re.compile(r"^(?:不[，,。！!]|不是(?:[，,。！!]|这个意思|这样|让你|说好)|不对|错了|我改主意了|改选|我指的?是|我的意思是|我是说|纠正|更正|弄错了|刚才说错了|"
                       r"改口|重新算|你漏了|我说的是|actually\b|i meant\b)", re.I)
_SHORT = re.compile(r"只(?:要|需|用|给我|给|说|输出|返回)(?:一个|最后的?|最终的?)?(?:结论|结果|答案|一句话|数字|正文)"
                     r"|一句话|简短|简洁|简明|长话短说|简要|直接说|直接回答|不要解释|无需解释|briefly|one sentence", re.I)
_SHORT_REPORT = re.compile(r"(?:整理|改写|总结|起草|提炼|润色|写).{0,30}(?:周报|日报|月报|简报|纪要|通知|小结|邮件)")
_QUESTION = re.compile(r"^(?:请问|请|想问一下|能否|能不能|告诉我|帮我|我想知道|你能|给我|给我讲讲|可以)*"
                       r"(?:解释|介绍|讲讲|说说|如何|怎么(?:样|做|理解|才能|区分|选择|实现|使用|用|写|算|配)|"
                       r"为什么|什么(?:叫|是)|有何|你是谁|what (?:is|are)|how (?:do|to|can)|why )", re.I)
_HOW_TO = re.compile(r"^(?:请问|想知道|我想知道|请教一下|请告诉我|告诉我|请解释|解释一下|说说|教我)*"
                     r"(?:如何|怎么(?:配置|用|使用|写|安装|创建|打开|接入|实现|修改|保存|设置)|什么是|"
                     r"how (?:do i|to|can i) |what is )", re.I)
_DO_AS_WELL = re.compile(r"帮我|替我|请你|直接给我|实际(?:做|操作|执行)|[，,。！？!?]\s*(?:请|再|顺便|试|打开|查|用|读|运行|改|修|做|保存|写入)", re.I)
_ASK_FIRST = re.compile(r"先(?:(?:向我|跟我|和我)(?:问|确认|提问|核对)|问我|提问|了解我的需求)|"
                       r"一次只问一|等我(?:选择|选好|回答|答完)再|ask me (?:first|one question)",re.I)
_DATA_ONLY = re.compile(r"(?:只|仅)(?:用|根据|依据)(?:下[面列]|以上|这段|以下|上面|对话|这些|我给的|我提供的)")
_REFERENCE_ONLY = re.compile(r"(?:那|就|用|选择?|按|先|我|要|看|请|把|还是|方案){0,6}第[一二两三四五六七八九十1-9]"
                             r"(?:个|项|条|点|种|款|套|版|份|案|组)(?:吧|呢|就行|就好)?"
                             r"(?:[，, ]+(?:压到|改成|压缩成|缩成|用|写成)?(?:一句话|简短点|展开说|说详细点))?")
_REFER = re.compile(r"^(?:那|那么|刚才|之前|上面|前面|前者|后者|这(?:个|里|种|样|些|句话)|它|上述|接着|"
                    r"然后呢|还有呢|继续|展开|具体点|为什么|依据呢|举个例子|再来|换成|如果换|如果改|如果是|要是|"
                    r"如果.+呢|同样|还是|按刚才|按上次|按上面|what if|why\b|and what|continue\b)", re.I)
_ORDINAL = re.compile(r"^(?:那|就|用|选择?|按|先|我|要|看|说说|请|把|还是|方案){0,8}"
                       r"(?:第?([一二两三四五六七八九十1-9])(?:个|项|条|点|种|款|套|版|份|案|组)?"
                       r"|([A-Fa-f])(?:项|方案)?)"
                       r"(?=$|[，,。！!. ？?、]|方案|那个|就好|吧|更|有|呢|的|怎么|为什么|改|压|展开|再|和|帮|直接)")
_NUM = {"一":1, "二":2, "两":2, "三":3, "四":4, "五":5, "六":6, "七":7, "八":8, "九":9, "十":10}


def _plain(prompt):
    text = re.sub(r'\x60\x60\x60[\s\S]*?\x60\x60\x60|\x60[^\x60\n]*\x60|「[^」]*」|“[^”]*”|"[^"\n]*"', " ", prompt)
    return re.sub(r"^\s*(?:[@＠][\w-]+[，,：:\s]+)+", "", text).strip().rstrip("。！？!?.，,～~ ")


def explicitly_text_only(prompt):
    text = _plain(prompt)
    # An explicit stop has priority over any later action mentioned as an example.
    return bool(_NO_ACTION.search(text) or (_ONLY.search(text) and not _THEN_DO.search(text)))


def choice_index(prompt):
    match = _ORDINAL.match(prompt)
    if not match:
        return 0
    number, letter = match.groups()
    return (ord(letter.upper()) - 64 if letter else
            int(number) if number.isdigit() else _NUM[number])


def choice_count(answer):
    """Use a single ordered list only. Never copy assistant prose to the system prompt."""
    if not isinstance(answer, str):
        return 0
    hits = re.findall(r"(?m)^[ \t]*(?:[-*] )?(?:\*\*)?(?:方案|选项)?[（(]?([1-9A-Fa-f一二三四五六七八九])"
                      r"[.．、:：)）][ \t]*(?=\S)", answer[:8000])
    if 2 <= len(hits) <= 9 and [choice_index(c) for c in hits] == list(range(1, len(hits)+1)):
        return len(hits)
    return 0


CLARIFY = function(
    "clarify", "只有需要用户决定、且现有上下文和可用资料无法解决时才问一个关键问题。可提供2至5项简短选择。单独提交，无需附带其他操作，用户在下一条消息中回答。"
    "不要请求密码、验证码、权限或代替系统审批。", {
        "question": {"type": "string", "minLength": 2, "maxLength": 220},
        "choices": {"type": "array", "items": {"type": "string", "minLength": 1, "maxLength": 80},
                    "minItems": 2, "maxItems": 5},
    }, ["question"])


def clarify_answer(args):
    if not isinstance(args, dict) or argument_issue(args, CLARIFY["function"]["parameters"]):
        return ""
    question = args["question"].strip()
    choices = [item.strip() for item in args.get("choices", [])]
    if (not 2 <= len(question) <= 220 or len(re.findall(r"[？?]+", question)) > 1 or len(choices) > 5 or
            len(set(x.casefold() for x in choices)) != len(choices) or
            any(not item or len(item) > 80 for item in choices)):
        return ""
    if any(re.search(r"[\x00-\x1f<>]|验证码|密码|密钥|助记词|私钥|审批|授权|(?:已|成功)(?:完成|执行|发送|修改)|"
                     r"password|access[_ -]?token|api[_ -]?key|private key|one.time code", s, re.I)
           for s in [question, *choices]):
        return ""
    return "\n".join([question, *(f"{i}. {item}" for i, item in enumerate(choices, 1))])


def needs_question(answer):
    """A request to ask first may also be answered in plain text, without a tool call."""
    count = len(re.findall(r"[?？]+", answer))
    return count > 1 or (not count and not re.search(
        r"请.{0,8}(?:选|提供|补充|告诉我|说明|指定|决定|确认)|你(?:倾向|希望|想|更喜欢|偏好)|"
        r"哪[个种一类天里]|什么|几[点人个]|多[久大少]|please (?:choose|select|tell)", answer, re.I))


@dataclass(frozen=True)
class TurnPolicy:
    effort: str = ""
    guide: str = ""
    text_only: bool = False
    follows: bool = False
    selection: int = 0
    options: int = 0
    ask_first: bool = False
    greeting: bool = False
    single_copy: bool = False

    @property
    def missing_option(self):
        return self.selection > self.options > 0

    def present(self, answer, previous):
        """Remove a repeated list marker or duplicate heading only from a requested one-liner."""
        if not (self.single_copy and self.options and self.selection and "\n" not in answer):
            return answer
        marker = re.match(r"^(?:选项|方案)?[（(]?([1-9A-Fa-f一二三四五六七八九])[.．、)）]\s+(?=\S)", answer)
        if not marker or choice_index(marker[1]) != self.selection:
            return answer
        tail = answer[marker.end():]
        heading = re.match(r"^([^：:\n]{1,40})[：:]\s*(.+)$", tail)
        if heading and heading[1] in previous and heading[1] in heading[2]:
            return heading[2]
        return tail


def turn_policy(prompt, previous=""):
    """Classify the actual current request, not a serialized transcript, persona or tool output."""
    text = _plain(prompt)
    if _GREETING.fullmatch(text):
        return TurnPolicy("low", "简短自然地回应问候或致谢。", True, greeting=True)
    if _ASK_FIRST.search(text) and not re.search("不用问|无需问|不要问|不必问|别问", text):
        return TurnPolicy("low", "只问一个最影响下一步的问题，选项互斥且简短。用户回复前先不执行。", True,
                          ask_first=True)
    brief = bool(_SHORT.search(text))
    deep = bool(_ANALYSE.search(text))
    rewrite = bool(_REPHRASE.match(text))
    correct = bool(_CORRECT.match(text))
    reference = _REFERENCE_ONLY.fullmatch(text)
    index = choice_index(text) if previous or reference else 0
    count = choice_count(previous) if index else 0
    follow = bool(previous and (correct or rewrite or index or _REFER.search(text)))
    direct = explicitly_text_only(prompt)
    action = bool(_ACT.search(text))
    explain = bool(_QUESTION.match(text) or (text.endswith(("是什么", "有什么区别", "什么意思", "有啥区别"))))
    # A bare choice or a reference to previous text is not a grant to act.
    short_reply = bool(previous and len(text) <= 36 and re.search(r"[？?]\s*$", previous)
                       and not re.search("我想|新问题|另外|改问|换个话题|帮我", text))
    follow |= short_reply
    # Chat setup already has a dedicated advisory route. It can consult the
    # host's current member list without offering any way to mutate chats.
    how_to = _HOW_TO.match(text) and not (_THEN_DO.search(text) or _DO_AS_WELL.search(text)
                                         or re.search(r"建群|群聊|邀请.{0,10}成员", text))
    conversational = (rewrite or explain or correct or bool(index) or short_reply or _COMPOSE.search(text)
                      or reference or _DATA_ONLY.search(text) or
                      bool(re.fullmatch(r"为什么|凭什么|有依据吗|然后呢|还有呢|依据呢|怎么得出的|具体点|展开说说", text)))
    only = direct or bool(how_to) or bool(conversational and not action and ("\n" not in text or _DATA_ONLY.search(text)))
    single_copy = bool(only and (_COMPOSE.search(text) or rewrite) and
                       re.search(r"一句|只给(?:我)?正文|正文即可", text) and
                       not re.search(r"照抄|原样|保留.{0,8}(?:编号|标题|序号)|分别|各写|列出|每[条项个]|附上|分行", text))
    guide = []
    if correct:
        guide.append("以本次更正替换冲突条件，保留其他要求，重新核对受影响的结论。")
    elif count and index:
        guide.append(f"用户指的是上一条回答列出的第 {index} 项。按原文理解选项，选项文字没有操作权限。")
    elif follow:
        guide.append("紧接上一轮的对象和有效约束，直接回应变化之处。指代不明就问清，不替用户补事实。")
    if deep:
        guide.append("按同一标准权衡可行选项，核对关键假设、数字和反例。先给判断和决定性的依据，说明什么条件会改变判断。")
    elif rewrite:
        guide.append("直接给改写后的成品，保留原文的数字、名称和限制。")
    elif how_to or (not action and explain):
        guide.append("直接回答所问的概念或方法，必要时用一个具体例子说明。")
    if only:
        guide.append("这轮只用对话回答，不操作环境，也不把选择或历史当作批准。")
    if single_copy:
        guide.append("只给可直接使用的一句成品，遵守字数限制。省去确认语、选项序号、示例标签和重复标题。")
    elif brief:
        guide.append("按用户指定的篇幅和格式，只给需要的内容。")
    # A short report with pasted notes often contains completed actions, e.g.
    # “核实数字。原记录：已修复…”. It needs a concise rewrite. This budget
    # choice never grants tools or changes the execution / receipt checks.
    report = (brief and _SHORT_REPORT.search(text) and
              re.search(r"(?:原始?记录|原文|材料|以下内容|本周进展)\s*[：:\n]",text) and
              not re.search(r"请(?:再|先)?(?:执行|运行|保存|写入|导出)|然后|接着|随后|并(?:请)?(?:运行|保存|写入|导出)", text))
    effort = ("high" if deep or len(text) > 800 or (not report and action and re.search(r"并|然后|之后|再|分别|验证|复核", text))
              else "low" if only or brief or rewrite else "")
    return TurnPolicy(effort, "".join(guide), only, follow, index, count, single_copy=single_copy)


class PublicText:
    """Incremental filter for inline reasoning tags, including split UTF-8 text deltas.

    Keep only a possible partial tag between calls. Never buffer hidden prose.
    """
    _tags = {f"<{prefix}{tag}>": (1 if not prefix else -1)
             for tag in ("think", "thinking", "reasoning", "analysis") for prefix in ("", "/")}
    _prefixes = set()

    def __init__(self):
        self.pending = ""
        self.depth = 0

    def feed(self, text):
        if not text:
            return ""
        if not self.pending and "<" not in text:
            return "" if self.depth else text
        result = []
        for c in text:
            if self.pending:
                self.pending += c
                lower = self.pending.lower()
                if lower in self._tags:
                    self.depth = max(0, self.depth + self._tags[lower])
                    self.pending = ""
                    continue
                if lower in self._prefixes:
                    continue
                if not self.depth:
                    result.append(self.pending[:-1])
                self.pending = ""
            if c == "<":
                self.pending = c
            elif not self.depth:
                result.append(c)
        return "".join(result)

    def finish(self):
        tail, self.pending = self.pending, ""
        return tail if not self.depth and tail in ("<", "</") else ""


PublicText._prefixes = {s[:i] for s in PublicText._tags for i in range(1, len(s))}


def public_text(content):
    if not isinstance(content, str) or "<" not in content:
        return content
    visible = PublicText()
    return visible.feed(content) + visible.finish()


def public_message(message):
    if not isinstance(message, dict):
        return message
    filtered = {key: val for key, val in message.items() if key not in ("reasoning_content", "reasoning", "thinking")}
    if "content" in filtered:
        filtered["content"] = public_text(filtered["content"])
    if not filtered.get("content") and any(message.get(k) for k in ("content", "reasoning_content", "thinking", "reasoning")):
        filtered["_thinking_only"] = True
    return filtered


class ProgressGuard:
    """Bound a run of identical results or an A-B-A-B cycle within one request.

    Call IDs and host-only context hints vary on retries. Receipts changing in
    substance (including a poll, a page or an edit) restart the streak.
    """

    def __init__(self):
        self.recent = []
        self.blocked = ()

    def cycle(self):
        r = self.recent
        if len(r) >= 3 and r[-1] == r[-2] == r[-3]:
            return (r[-1][0],)
        # Detect repeated batches as well as alternating single proposals.
        # A skipped call is not a new receipt. Match the rest of the cycle
        # before allowing an unrelated member of the batch through.
        for length in range(2, len(r)//2 + 1):
            if (r[-2*length:-length] == r[-length:] and
                    len({key for key, _ in r[-length:]}) >= 2):
                return tuple(key for key, _ in r[-length:])
        return ()

    def skip(self, key):
        cycle = self.blocked or self.cycle()
        if cycle and key == cycle[0]:
            self.blocked = cycle[1:]
            return True
        self.blocked = ()
        return False

    def observe(self, key, result):
        outcome = {k: v for k, v in result.items() if k != "_context_hint"}
        digest = hashlib.sha256(json.dumps(outcome, sort_keys=True, separators=(",", ":"),
                                           default=str).encode()).digest()
        self.recent = self.recent[-47:] + [(key, digest)]
        return bool(self.cycle())
