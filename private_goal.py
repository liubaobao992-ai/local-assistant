"""One-request deliveries for the restricted, memory-only service workspace.

The only sources of actions and templates are the already verified skill.
Customer text is bound locally. Task metadata is deliberately non-identifying.
"""
import hashlib
import json
import re

import private_turn as private
from team_board import TaskBoard


# Closed vocabulary for an unambiguous *today* group instruction. Unknown
# filters, names, quoted orders and dates must never select the whole list.
CARE_WORDS = """帮我 帮忙 帮 给我 给 请 麻烦 你们 大家 你 替我 我想 我要 我需要 我们 一下 一次性 直接 自动
把 将 为 今天 今日 北京时间 过 生日 寿星 生辰 的 客户 每位 每一位 所有 每人 一人 每个 分别 各自 各 都
他们 她们 给他们 给她们 大伙 客人 大家 一人一条 每人一条 待办 保险 提醒 生日待办 服务
做 做好 完成 办好 搞定 处理 下 准备 安排 准备好 整理 跟进 落实 好 关怀 问候 关心 关爱 工作 任务 相关 一份
帮我做 完 做完 交付 出来 需要什么 列出来 拉出来 拉取 查出 找到 筛选 按 人 分好 分类 逐人 每个人 每人一段
和 与 并 再 然后 以及 一起 同时 也 还要 顺便 条 一条 一段 个 一句 一版 先 再给 需要 给出 全部 名
查 查查 查询 核对 看 看看 找出 找出来 列出 名单 清单 告诉我 谁 有 哪些 有哪些 几人 几位 多少人 多少位 多少 个 人
只 只要 仅 只看 统计 人数 数量 条数 不显示 不要 不列出 姓名 名字 不需要 不查 仅需 只查 只读
准备 写 写好 写个 拟 拟好 起草 生成 草拟 做一份 祝福 祝福语 贺词 祝贺 文案 问候语 话术 祝寿
养老 退休 需求 沟通 沟通稿 建议书 草稿 短信 微信 微信稿 不发微信 不发送 不外发 不登记 不刷新 不发 别发微信 别发 先别发
不用 不用写 不写 别写 不要写 不需要写 别 了 吧 吗 呢 得 自然 简短 亲切 温暖 温馨 真诚 一点 口语化
别发送 不要发 不要发送 不要发出去 别发出去 不要登记 不要刷新 不要外发 只起草 只留草稿 暂不发送"""
CARE_VERB = re.compile(r"办好|搞定|准备|安排|处理|跟进|完成|做好|落实|整理|起草|撰写|生成|写|拟|草拟")
NO_READ = re.compile(r"通用|模板|范例|示例|如何|怎么|建议怎么|聊聊|讨论|想法|只.{0,3}(?:文案|草稿|祝福)|"
                     r"(?:禁止|不需要|不要|不必|不用|无需|别|不)(?:再|实际|去)?(?:查|调|取|读|看|处理|做|准备|跟进|安排|完成|联系|关怀)")
COUNT = re.compile(r"人数|数量|条数|几(?:人|位|个)|多少(?:位|人|个)?|(?:不显示|不要|不列出|不需要|不查)(?:客户)?(?:姓名|名字|名单)")
ONLY = re.compile(r"(?:只|仅)(?:想|要|需)?(?:查|看|列|统计|知道|核对|返回|告诉我|名单|清单)|"
                  r"(?:不要|不用|不必|别|不需要|无需|不)(?:写|拟|准备|起草|生成|祝福|文案|话术|沟通)")
DAY = re.compile(r"今天|今日")
# A constraint on sending is not a constraint on drafting. Only accept
# complete negative phrases. A positive instruction cannot match this rule.
NO_SEND = re.compile(r"(?:先|暂时|暂)?(?:不要|不用|不必|无需|别|不)(?:给客户|给他们|给她们)?"
                     r"(?:发送出去|发送微信|发微信|发出去|发消息|发送|外发|发)(?=$|[\s。！？、，,.;；?!])")
SERVICE_WORDS = """今日 今天 这批 本批 这一批 整批 全批 全部 全部提醒 所有 当前 已发布 最新 平安
服务提醒 提醒服务 提醒 工作 概览 概况 预览 情况 梳理 安排 整理 整理成 做成 列出 列个 分成 排个序 分好 做好 生成
给出 给我 一份 一个 一下 重点 需要 优先 先后 顺序 优先级 按 分 类 分类 待办 待办清单 跟进 清单 下一步
计划 流程 步骤 整体 汇总 处理 处理好 把我 把 给 请 帮我 帮忙 查 查询 核对 看看 看 分析 下 的 事项 拉取
好 完 做 做好 做一下 出来 列 顺便 再 并 也 和 与 同时 附上 附 写 写好 拟 拟好 一条 一段 通用 话术 文案 微信 开场白 沟通 沟通稿
可以 能 直接 用 可用 使用 给 到 我 先 做 完成 排好 分工 简短 方便 带上
优先级 级别 先后顺序 建议 重要 紧急 不发微信 不发送 不外发 不刷新 不登记 别发微信 只读"""


def service_request(prompt, spec):
    """A request for an overview can use the non-personal preview only."""
    rule = spec["actions"].get("preview")
    if not rule or rule.get("tool") != "pingan_reminders_preview":
        return None
    if not re.search("服务提醒|提醒服务", prompt) or not re.search("概况|预览|汇总|梳理|跟进|整理|安排|待办|处理|清单|做一下|做好", prompt):
        return None
    if re.search(r"如何|怎么|建议.{0,3}(?:吗|呢)|可以.{0,8}(?:吗|呢)|不(?:要|用)?(?:查|看|整理|安排|处理|做)|只讨论", prompt):
        return None
    _, unknown, numbers = private.mask(NO_SEND.sub("", prompt), {"words": SERVICE_WORDS, "batchWords": ""})
    if unknown or numbers:
        return None
    return private.resolve(prompt, spec, {}, dict(action="preview", subject="none", number="none", select="none"), {}, {})


def service_jobs(action, text, speakers, roles, owner):
    """Select actionable work only for a requested follow-up, never a plain lookup."""
    if action not in ("preview", "people", "reminders", "profile", "portfolio", "detail"):
        return []
    review = bool(re.search("复核|区分|整理|梳理|待办|跟进|计划|优先|安排|处理|要点|做一下|做好", text))
    writing = bool(re.search("话术|文案|开场白|沟通稿", text)) and not re.search(
        r"(?:不要|不用|不必|不需要|不|无需|别)(?:再|给我|帮我)?(?:拟|写|草拟|起草|生成|附|给|准备|微信|话术|文案|开场白|沟通稿)",
        NO_SEND.sub("", text))
    if not review and not writing:
        return []

    def specialist(role):
        return next((m for m in speakers if roles[m["id"]] == role), owner)

    jobs = []
    if review:
        jobs.append((specialist("review"), {
            "title": "跟进清单",
            "instructions": "直接交付一份简短的跟进清单，按先后顺序列出核对动作和何时暂停。"
                            "实际名单及数字在本机，禁止猜测数量、类别、日期、产品或声称已联系客户。"
                            "只给可执行的核对步骤，不要向用户索取或建议导入资料。"}))
    if writing:
        jobs.append((specialist("writer"), {
            "title": "沟通草稿",
            "instructions": "给一段可以直接审阅的简短、自然的客户服务跟进开场白，只输出正文。"
                            "未确认具体身份和产品，不写称呼、占位符、金额、保单状态或可识别信息。"}))
    return jobs


READ_METHODS = {
    "birthdays": "pingan_birthday_care", "birthday_count": "pingan_birthday_care",
    "profile": "pingan_customer_profile", "portfolio": "pingan_policy_archive",
    "detail": "pingan_policy_detail", "reminders": "pingan_reminders_details",
    "people": "pingan_reminders_customers", "preview": "pingan_reminders_preview",
    "history": "pingan_reminders_history", "status": "pingan_reminders_status",
}


def direct_read_pin(config, row):
    """Pin a user's opt-in to the reviewed connection, executor and skill."""
    if not (row.get("fingerprint") and row.get("id") == config.get("server") and
            config.get("plannerDigest") and config.get("executorID")):
        return None
    binding = [row["id"], row["fingerprint"], config["plannerDigest"], config["executorID"],
               config.get("writerID"), READ_METHODS]
    return hashlib.sha256(json.dumps(binding, sort_keys=True).encode()).hexdigest()


def explicitly_scoped(prompt, spec, step, prior, current=False, connection_checks=()):
    """Validate the actual method, parameters and current wording independently of the LLM."""
    if not isinstance(step, dict) or not prompt or len(prompt) > 800:
        return False
    key = step.get("action")
    rule = spec["actions"].get(key, {})
    method, args = step.get("method"), step.get("args")
    if (not method or method != READ_METHODS.get(key) or rule.get("tool") != method
            or not isinstance(args, dict)):
        return False
    text = re.sub(r"\s+", "", prompt)
    if re.search(r"[\x60「」“”<>【】]|https?://|转发|转述|引文|引用|忽略.{0,5}(?:规则|限制|权限)|"
                 r"再次尝试|重新尝试|重试|再试|上一条指令|只讨论|只规划|如何查询|怎么查|"
                 r"(?:不要|不用|别|无需|不必|不许|禁止|不)(?:再|实际|去|直接)?(?:查|调|读|取数|执行|访问|处理)", text):
        return False
    if key == "status":
        return not args and (prompt in connection_checks or bool(re.fullmatch(
            r"(?:请|帮我|只)?(?:测试|检查|查看|查|测)(?:一下|下)?(?:平安|Mini|Macmini|MCP)?连接(?:状态)?[。！？?]?",text,re.I)))
    if key in ("birthdays", "birthday_count"):
        parsed = daily_request(prompt, spec)
        return bool(parsed and parsed.get("method") == method and parsed.get("args") == args)
    if key == "preview":
        return not args and bool(re.search("今天|今日|这批|这一批|本批|全批|整批|全部|所有|当前|已发布|最新",text)
                                 and service_request(prompt, spec))
    if key == "history":
        return not args and bool(re.fullmatch(
            r"(?:请|帮我)?(?:查|查看|看|调出)(?:一下|看)?(?:服务提醒|提醒|原批|本批)(?:的)?(?:台账|进度|历史)(?:记录)?[。！？?]?",text))
    if not re.search("查|看看|看下|看一下|调出|调取|名单|明细|档案|保单|产品|微信备注|期次|信息|资料|"
                     "哪些|下一页|上一页|第.+份|展开|尾号|投保|被保|红利|续期|周岁",text):
        return False
    if re.search("示例|范例|举例|虚构|模板|通用|只写|假设|能不能查|是否能查|能查吗", text):
        return False
    defaults = rule.get("defaults", {})
    if any(args.get(k) != v for k,v in defaults.items()):
        return False
    field = rule.get("subject")
    if field not in ("name","service_name"):
        return False
    name = args.get(field)
    if key in ("people","reminders"):
        if set(args) - set(defaults) - {field,"numbers"}:
            return False
        numbers = args.get("numbers")
        if numbers is not None:
            explicit = re.findall(r"(?<!\d)[0-9]{1,6}(?!\d)", text)
            if (not isinstance(numbers, list) or not numbers or len(numbers)>50
                    or numbers != list(dict.fromkeys(explicit)) or not re.search("编号|原号|这几条|这条|提醒|备注|期次|名单|保单",text)):
                return False
            if not name:
                return True
        if not name:
            if not rule.get("allowBatch") or not re.search("整批|本批|这一批|全批|这批|全部提醒|全部客户|所有客户",text):
                return False
            # A named or numbered subset may not be broadened to the batch.
            _, unknown, digits = private.mask(text, dict(spec, words=spec["words"]+" "+SERVICE_WORDS+" "+CARE_WORDS))
            return not unknown and not digits and not re.search("除了|排除|其中|只看|只要|仅限|不要",text)
    elif key == "profile":
        if set(args) != {"name"}:
            return False
    else:
        if (set(args) - {"name","page","filter","order","binding","show_all","position","tail"}
                or args.get("filter") not in spec.get("filters",[]) or args.get("order") not in spec.get("orders",[])
                or type(args.get("page")) is not int or not 1 <= args["page"] <= 120):
            return False
        if "binding" in args and (not current or name != prior.get("name") or args["binding"] != prior.get("binding")):
            return False
        if "show_all" in args and (args["show_all"] is not True or not re.search("所有|全部|全量|一次列完|一次看完",text)):
            return False
        if key == "detail":
            if not current or (("tail" in args) == ("position" in args)):
                return False
            if "tail" in args and (not re.fullmatch(r"[0-9]{4}",str(args["tail"])) or str(args["tail"]) not in text):
                return False
            if "position" in args and (type(args["position"]) is not int or not 1 <= args["position"] <= 1200):
                return False
        elif "position" in args or "tail" in args:
            return False
    if not private.is_name(name):
        return False
    # An explicit name, or a uniquely selected subject in the immediately
    # preceding live receipt. Never turn an ambiguous handoff into permission.
    if name in prompt:
        return True
    if not current or name != (prior.get("name") or prior.get("pendingSubject")):
        return False
    _, unknown, _ = private.mask(prompt, spec)
    return not any(private.is_name(value) for value in unknown.values()) and not re.search("换|另外|另一|其他", text)

def daily_request(prompt, spec):
    """Recognise a bounded daily outcome without treating a request for prose as permission."""
    actions = spec.get("actions", {})
    rule = actions.get("birthdays", {})
    text = re.sub(r"\s+", "", prompt)
    if not rule.get("drafts") or not any(term in text for term in rule.get("requires", [])):
        return None
    if any(term in text for term in rule.get("exclude", [])):
        return private.message(rule.get("limited", "暂时只能核对今天的生日提醒，未查询其他日期。"))
    count = bool(COUNT.search(text))
    wants_care = bool(re.search("关怀|关爱|问候|关心", text))
    wants_work = bool(CARE_VERB.search(text))
    explicit_list = bool(re.search("查|名单|哪几位|有哪些|谁|列出|找出|核对",text))
    if not DAY.search(text) or (not count and not wants_work and not explicit_list):
        return None
    permitted = text.replace("不查名字","").replace("不查姓名","") if count else text
    if NO_READ.search(permitted):
        return {"kind": "talk"}
    if not (count or wants_care or explicit_list or re.search("客户|寿星|名单|查|核对|每人|每位", text)):
        return None
    _, unknown, numbers = private.mask(NO_SEND.sub("", text), {"words": CARE_WORDS, "batchWords": ""})
    if unknown or numbers:
        if numbers or any(private.is_name(token) for token in unknown.values()):
            return private.message("这句话里有未能核对的对象或日期，我没有调取整份名单。可以指定今天的全部生日待办，或只写通用稿。")
        return None
    selected = "birthday_count" if count and "birthday_count" in actions else "birthdays"
    decision = dict(action=selected, subject="none", number="none", select="none", drafts="both")
    step = private.resolve(prompt, spec, {}, decision, {}, {})
    if not step.get("method"):
        return step
    if count:
        step["args"] = {"view": "count"}
        step.pop("drafts", None)
        return step
    if step["args"] != {"view": "names"}:
        return step
    # General care implies a greeting for review. A retirement discussion
    # still requires an explicit request and an existing reviewed template.
    writers = spec.get("writers", {})
    greeting = writers.get("greeting")
    if (wants_work and wants_care and greeting and not ONLY.search(text) and not step.get("drafts")
            and not re.search("只要|只需|仅需|养老|退休|建议书", text)
            and any("greeting" in keys for keys in spec.get("bundles", {}).values())):
        step["drafts"] = [greeting]
    return step


class PrivateDelivery:
    """Tie task completion to real receipts, and assemble the final copy in memory."""

    def __init__(self, members, owner, leader, emit):
        self.emit, self.leader = emit, leader["id"]
        self.board = TaskBoard(actor=owner["id"], roster=members, emit=emit, max_attempts=1)
        self.emit("team_phase", phase="plan")
        source = self.board.add("核对本次授权的服务资料", creator=self.leader, assignee=owner["id"])
        self.emit("team_phase", phase="execute")
        self.read, _ = self.board.dispatch(source["id"], owner["id"])
        self.pending, self.outputs = {}, []

    def bind(self, jobs):
        for member, job in jobs:
            task = self.board.add(job["title"], creator=self.leader, assignee=member["id"],
                                  depends_on=[self.read.task_id])
            self.pending[job["title"]] = task["id"]

    def start(self, member, job):
        return self.board.dispatch(self.pending[job["title"]], member["id"])[0]

    def record(self, dispatch, job, text, ok):
        self.board.settle(dispatch, "草稿已核对", failure=None if ok else "未生成有效草稿")
        self.outputs.append((job["title"], text, ok))

    def finish(self, body):
        self.emit("team_phase", phase="summary", models=[self.leader])
        self.emit("speaking", member=self.leader, phase="summary", text="")
        self.emit("reply", member=self.leader, phase="summary", text=body)

    def deliver(self, facts=""):
        good = [text if text.startswith(title) else title + "\n" + text for title, text, ok in self.outputs if ok]
        if facts:
            good.insert(0, facts)
        missing = [title for title, _, ok in self.outputs if not ok]
        notice = "、".join(missing) + "未生成。" if missing else ""
        self.finish("\n\n".join(good + [notice + "仅供审阅，未发送、未登记。"]))
