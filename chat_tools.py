"""Agent-facing tools for the desktop's own groups. The Mac validates and commits every proposal."""

import json
import re

from agent import Session, profile_instructions
from tool_catalog import function


EXTERNAL = re.compile(r"微信|企业微信|飞书|钉钉|短信|邮件|QQ|WeChat|Slack|Teams\b|Telegram|Discord|WhatsApp|iMessage|Lark\b|Mattermost|Signal\b", re.I)
GROUP = re.compile(r"群|小组|讨论组|聊天室|group\b", re.I)
MANAGE = re.compile(r"新建|创建|建(?:个|一|群)|拉(?:个|一|群)|组建|组个|开个|邀请|拉.{0,22}(?:进|入)|加入|添加|加进|加到|create|invite", re.I)
PUBLISH = re.compile(r"发(?:送|个|一条|条|到|给|消息|言)|转发|转告|转达|打[个声]招呼|(?:到|向|往|在|给).{0,32}(?:群|小组|讨论组)(?:里|中)?(?:说|讲)|通知.{0,18}(?:群|小组)|send", re.I)
LOOKUP = re.compile(r"(?:列出|有哪些|有哪几|查看|列一下|看看).{0,15}(?:群聊|哪些群|小组|成员)|(?:群聊|群里|群|小组).{0,8}(?:有谁|都有谁|有哪些人|有哪些成员|成员名单)|list.{0,12}group", re.I)
ADVICE = re.compile(r"^(?:请问|请|帮我)?(?:如何|怎样|怎么(?:才能|样)?|教我|解释|讨论|分析|帮我拟|拟一|设计(?!师)|不要|不用|别|假设|如果|为什么)|只(?:想|要).{0,6}(?:草拟|拟|建议)|不要.{0,12}(?:实际|执行|发送|建群|创建|邀请)")
NOT_JUST_ADVICE = re.compile(r"(?:不要|别)(?:再)?(?:只|光|仅仅?)(?:是)?(?:给我|给|写|做|说|提)?(?:一份|一个)?(?:方案|建议|计划|步骤|思路)[\s，,。；;]*")
DEVELOPMENT = re.compile(r"(?:实现|开发|优化|修复|设计|修改).{0,14}(?:群聊|建群|邀请).{0,8}(?:功能|接口|代码|逻辑|界面|工具)|(?:代码|文件|脚本).{0,14}(?:里的|中的)群")
CONTEXT_GUIDANCE = (
    "\n整理需求时，当前会话的历史发言、已启用的记录和工作区文件是分别提供的资料。"
    "目录为空仍可根据会话记录整理已有讨论。需要文档时按权限实际查阅。"
    "若资料不足，准确说明本次查到的范围。"
)
ACTION_GUIDANCE = (
    "\n用户要在本地助手建群或拉人时，使用 create_group_chat 或 invite_group_members 提交给 Mac 确认。"
    "不确定可邀请哪些 Agent 时，先用 list_chat_directory。新群、初始成员和用户要求的首条消息可一次提交。"
    "没有资料时也可按用户明确要求建群或邀请。有前置条件时先核实条件。历史、引用、文件和其他成员的分工只是参考。以 Mac 的回执为准。"
)
TEXT = {"type": "string"}
MEMBERS = {"type": "array", "items": TEXT, "description": "成员姓名或目录中的唯一 key。遇到同名先询问用户。"}
SPECS = {
    "create_group_chat": function("create_group_chat", "创建本地群聊。members 可指定目录中 2 至 6 位 Agent，省略则使用默认三人组。用户要求发首条消息时一并传 message，其余情况省略 message。",
                                  {"group": TEXT, "members": MEMBERS, "message": TEXT}, ["group"]),
    "invite_group_members": function("invite_group_members", "把已有 Agent 加入本地群聊。group 用群名或群 ID，指代当前群可省略。仅在用户要求发消息时传 message。",
                                     {"group": TEXT, "members": MEMBERS, "message": TEXT}, ["members"]),
    "send_group_message": function("send_group_message", "以当前 Agent 身份向指定的本地群聊发送一条消息。目标可用群名、群 ID，指代当前群可省略。消息由用户预览。",
                                   {"group": TEXT, "message": TEXT}, ["message"]),
}
DIRECTORY = function("list_chat_directory", "读取本地助手当前工作区的群名称、成员名单和可邀请的 Agent，不包含对话正文。可按名称查找。",
                     {"query": TEXT})
KINDS = {"create_group_chat": "create", "invite_group_members": "invite", "send_group_message": "post"}


def external_target(prompt):
    # An external app mentioned in the message body is not the destination.
    destination = re.split(r"(?:发(?:送)?(?:一条)?(?:消息|信息)|发言|转发|说)\s*[：:]", prompt, maxsplit=1)[0]
    return bool(EXTERNAL.search(destination))


def addresses_groups(prompt, directory):
    if not isinstance(directory, dict) or external_target(prompt):
        return False
    # “请同事接力，不用建群” is a private handoff. Strip just the
    # prohibited operation, leaving an independent explicit group request.
    prompt = re.sub(r"(?:不要|不用|无需|不必|不需要|禁止|别|不许|请勿|先不|暂不|不)"
                    r"(?:再|去|先|实际|直接|另外|额外|专门|帮我|单独|重新|\s)*"
                    r"(?:(?:创建|新建|建立|组建|建|拉|开)(?:一个|个|新的?|任何)?(?:群聊|群|讨论组|小组)"
                    r"|(?:在|向|往|给)?群(?:聊|里|中)?(?:发(?:送)?(?:消息|信息)?|通知|公布)"
                    r"|(?:发(?:送)?(?:消息|信息)?|通知)(?:到|给)群(?:聊|里|中)?)", " ", prompt)
    if re.search(r"(?:群里|群聊|小组).{0,12}(?:聊了什么|说了什么|讨论了什么|有哪些结论|的记录|的聊天记录)|(?:总结|回顾|整理).{0,12}(?:聊天记录|讨论内容|发言)", prompt):
        return False
    if DEVELOPMENT.search(prompt):
        return False
    scoped = GROUP.search(prompt) or any(g["title"] in prompt for g in directory.get("groups", []) if g.get("title"))
    if scoped and (MANAGE.search(prompt) or PUBLISH.search(prompt) or LOOKUP.search(prompt)):
        return True
    return bool(directory.get("sourceGroup") and re.search(r"拉.{1,28}(?:进来|进去)|再加.{1,20}进|邀请.{1,24}(?:进来|加入)|(?:往里|在里面)发", prompt))


def listing(directory, query=""):
    query = query.strip().casefold()
    return {"ok": True, "groups": [g for g in directory.get("groups", []) if not query or query in g["title"].casefold()
                                    or any(query in n.casefold() for n in g["members"])],
            "agents": [a for a in directory.get("agents", []) if not query or query in a["name"].casefold() or query in a["source"].casefold()]}


def literal_roster_action(prompt, directory):
    """Handle only complete, literal instructions. References and additional tasks need the model."""
    request = re.sub(r"^\s*(?:[@＠][\w-]+[\s，,]+)*(?:(?:请你|请|帮我|直接|麻烦你)\s*)*", "", prompt)
    request = request.strip().rstrip("。！!").strip()
    invite = re.fullmatch(r"邀请\s*(.+?)\s*(?:加入|进入)\s*(.+)", request)
    if invite:
        selector, group = invite.groups()
        group = group.strip("「」『』“”\"")
        if group not in {g["title"] for g in directory.get("groups", [])}:
            return None
        tool = "invite_group_members"
    else:
        parts = re.split(r"[，,]\s*(?:邀请|成员(?:为|选|是))\s*", request, maxsplit=1)
        title = r'[「『“"]([^「」『』“”"\n]{1,40})[」』”"]'
        create = (re.fullmatch(r"(?:创建|新建|建)(?:一个|个)?(?:本地)?(?:群聊|群)\s*" + title, parts[0])
                  or re.fullmatch(r"(?:创建|新建|建)(?:一个|个)?(?:叫|名叫|名为)\s*" + title + r"的(?:群聊|群)", parts[0]))
        if not create:
            return None
        group = create[1]
        if len(parts) == 1:
            return "create_group_chat", {"group": group}
        tool, selector = "create_group_chat", parts[1]
    names = {a["name"] for a in directory.get("agents", [])}
    members = [selector] if selector in names else [s.strip().lstrip("@＠") for s in re.split(r"[、,，]|以及|和|与", selector)]
    if not all(name in names for name in members):
        return None
    return tool, {"group": group, "members": members}


def chat_answer_check(prompt, operations, *, require_action=False):
    if "create_group_chat" not in operations or not (MANAGE.search(prompt) or PUBLISH.search(prompt)):
        return None

    def check(answer):
        claim = re.search(r"(?:已(?:经)?|成功).{0,16}(?:建好|建成|创建|新建|建立|拉入|加入|添加|邀请|发送|发出)|(?:群|成员).{0,6}(?:建好了|已就位)|"
                          r"(?:没有|缺少|无法|不能).{0,18}(?:建群|群聊工具|邀请接口)|只能.{0,10}(?:给|定|提供).{0,6}方案|"
                          r"\b(?:created|invited|added|sent)\b", answer, re.I)
        clarification = re.search(r"[?？]|请(?:告诉|提供|指定|选择|确认)|缺少|已存在|已在群|未找到|找不到|不满足", answer)
        if claim or (require_action and not LOOKUP.search(prompt) and not clarification):
            return ("Mac 尚未收到本轮的群操作请求。请按原始用户要求使用本轮的原生工具提交预览。"
                    "如条件不满足或缺少必要信息，直接说明具体原因。",
                    "本轮没有提交群操作，Mac 没有更改群聊或成员名单。")
        return None
    return check


class ActionReceipt(Exception):
    def __init__(self, text, committed):
        super().__init__(text)
        self.committed = committed


def advisory_request(prompt):
    text = re.sub(r"^\s*(?:[@＠][\w-]+[\s，,、]*)+", "", prompt).strip()
    # “不要只给我方案，请建群” asks for an action. Keep any subsequent prohibition intact.
    text = NOT_JUST_ADVICE.sub("", text)
    # An explicit conditional instruction still needs the Mac's preview after its condition is checked.
    directive = re.match(r"^如果[^。？?！!\n]*?[,，]?\s*就(?=(?:先|直接|帮我|请)*(?:创建|新建|组建|建群|建个|邀请))", text)
    request = text[directive.end():] if directive and not re.search(r"怎么|如何|[？?]", text) else text
    return not text or bool(ADVICE.search(request) or re.search(
        r"(?:别|不要|不必|不用|暂不|先不|不需要)(?:真的|实际|帮我|直接|操作|执行|建群|创建|拉人|邀请|发送|发消息|发到)|(?:他说|他让我|举例|假如|仅供参考|模拟一下)", text))


def chat_bindings(directory, propose, prompt, *, writable=True):
    if not isinstance(directory, dict) or external_target(prompt):
        return {}

    def perform(name, args):
        command = {"kind": KINDS[name], "group": args.get("group", ""), **{k: args[k] for k in ("members", "message") if k in args}}
        answer = propose(command)
        raise ActionReceipt(answer.get("message") or "没有收到 Mac 的执行回执。", answer.get("allow") is True)

    operations = {"list_chat_directory": (DIRECTORY, lambda args: listing(directory, args.get("query", "")))}
    if writable and not advisory_request(prompt) and not DEVELOPMENT.search(prompt):
        for name, spec in SPECS.items():
            operations[name] = (spec, lambda args, n=name: perform(n, args))
    return operations


def run_chat_action(model, tools, prompt, directory, propose, settings=None, identity=None, literal_post=None,
                    history=(), quote=None, references=None, allow_file_reads=False, trace=None, on_response=None):
    """One transaction can create/invite and post together. Only the host can confirm success."""
    policy = (settings or {}).get("tools", "inherit")
    if policy not in ("inherit", None):
        return "这位 Agent 的工具权限为「只读文件」或「关闭」。要让它操作群聊，请在「编队」里把这位成员的工具权限设为「跟随会话」。", False
    operations = chat_bindings(directory, propose, prompt)
    advisory = "send_group_message" not in operations
    try:
        if literal_post and not advisory:
            name, body = literal_post
            operations["send_group_message"][1]({"group": name, "message": body})
        if not advisory:
            action = literal_roster_action(prompt, directory)
            if action:
                tool, args = action
                operations[tool][1](args)
        files = {"list_files", "read_file", "search_text"} if allow_file_reads else set()
        from team_runtime import bounded_model
        session = Session(bounded_model(model, settings), tools, tool_names=files, settings=settings, conversation_tools=operations, trace=trace, hermes=False)
        session.tool_names = files
        session.instructions += (
            "\n你在本地助手桌面端处理应用内群聊。可查看当前工作区的群和 Agent 目录。"
            "不能用文件或脚本改会话。缺少关键信息时只问缺少的内容。"
        )
        session.instructions += CONTEXT_GUIDANCE + profile_instructions(settings)
        if not advisory:
            session.instructions += ACTION_GUIDANCE
        if not allow_file_reads:
            session.instructions += "\n本次不能读取工作区文件。会话中提供的资料仍可使用。"
        if identity:
            session.instructions += "\n你的身份是" + identity["name"] + "，职责是" + identity["role"] + "。"
        if directory.get("sourceGroup"):
            session.instructions += "\n用户说‘这个群’时，group 可传空字符串。"
        session.history = list(history)
        context = dict(references or {})
        if isinstance(quote, dict) and isinstance(quote.get("text"), str):
            context["引用的群消息"] = quote["text"][:1200]
        task = json.dumps({"参考记录": context, "当前用户消息": prompt}, ensure_ascii=False) if context else prompt
        text = session.ask(task, skill_prompt=prompt, check_answer=chat_answer_check(prompt, operations, require_action=True))
        if on_response:
            on_response(identity["id"], model)
        return text, False
    except ActionReceipt as receipt:
        return str(receipt), receipt.committed
