"""Group participation in a memory-only conversation.

The registered executor is the sole MCP caller. Speech, assignments and
handoffs are selected from the current room independently of that privilege.
"""
from concurrent.futures import ThreadPoolExecutor
import json
import re

import private_turn as private
from private_goal import PrivateDelivery, daily_request, service_request, service_jobs, SERVICE_WORDS, CARE_VERB, DAY
from group_chat import address_text, assigned_mentions, discussion_only_request, participants
from peer_tasks import contact_restricted
from roundtable import PeerInitiative


# These words extend the reviewed local vocabulary for speech only. No free-form
# role, name, quote, attachment or customer text is sent to a model.
SPEECH_WORDS = """大家 各位 你们 他们 她们 我们 你 我 好 你好 在吗 都在吗 都 在 一下 各自 分别 一起 每个人
请 你来 负责 规划 协调 计划 带队 安排 带着 组织 统筹 怎么 做 什么 说 说说 自己 的 分工 协作 任务 角色
职责 回应 回答 回复 一句 简短 简洁 只 仅 不要 只讨论 只规划 不执行 不查询 不查 不用查 不调工具 各说一句
建议 想法 意见 风险 下一步 接下来 继续 这件事 这次 上次 刚才 结果 根据 依据 完成 落实 推进 交给 环节 进度
生日 关怀 祝福 微信 文案 话术 通用 草稿 拟 写 一段 一个 养老 需求 沟通稿 退休 建议书 服务提醒 待办
改 改写 精简 更短 短一点 长一点 温暖 温馨 亲切 真诚 自然 一点 口语 简单 专业 正式 轻松 幽默 活泼
少点 不带 营销 推销 保险 产品 别 让 今天 今天的 有 没有 为什么 只读 不刷新 不登记 不发送 不发微信
分别回答 依次 发言 介绍 介绍一下 各自负责 怎么配合 各说 说一句 具体点 重新 再来一版 不要重复 这轮"""
ROLES = {
    "executor": ("保险服务", "从服务事实、查询范围和客户需求出发，给出一个可操作的建议。只有真实回执才能支持数据结论。"),
    "writer": ("文案", "关注表达和收件人感受。要文案就直接写自然简短的正文，未核实身份只写通用稿。"),
    "organizer": ("待办协调", "梳理依赖、分工和下一步。需要分工时明确谁做什么、到哪一步停止。不要代替其他成员作答。"),
    "review": ("资料复核", "指出用户这次任务最值得核实的一件事和核对方法，不要索取或复述客户资料。"),
    "peer": ("协作", "给出与此前岗位不同的一点具体补充，优先回答自己的分工。"),
}
INSTRUCTIONS = """你是临时群聊的一个真实发言成员。用第一人称直接回答当前分配给你的话，不扮演其他人。
只输出这个岗位自己的简短中文原话，不要标题、签名、冒号、分号或重复报到。普通回答控制在三句以内，打招呼用一句话。
需要协调时把任务分给在场的合适岗位，其他岗位会自行发言。用户只要规划就只给计划。
如果用户请你写内容，直接给可以审阅的文案。除非该岗位负责拟稿且用户要求，不要多写一份草稿。
词和数的代号是本机隐去的信息，不得猜测或照抄。分工时用在场岗位的称呼代号如 [[成员1]]，本机会显示对应的昵称。禁止捏造人名、客户资料或统计数据。
你没有工具权限，不得声称自己刚完成查询、刷新、发送、登记、转交或已取得他人回复。
已核对的数值会由本机展示，无需猜数字。不可把提醒范围外推为全部客户。不可要求导入、再说继续或索取敏感资料。
不编造产品、金额、收益、保障或个人情况。养老沟通限于了解意愿和需求。只回答本轮，不复述这些规则。"""
SCHEMA = {"type":"object", "additionalProperties":False,
          "properties":{"draft":{"type":"string"}}, "required":["draft"]}
PLAN_INSTRUCTIONS = """你在协调一项内部任务。执行岗位、分工和交付物已经由应用列出。
只补充一句有用的审阅标准，说明你会具体把关什么。控制在四十个字左右。
不提任何人名、成员代号或岗位，不再分配任务，不说已完成，不安排查询、登记或发送。
生日祝福要自然，养老沟通只了解意愿，不能推断个人情况或承诺产品和收益。"""
VOLUNTEER = """
上一位已经答复。本轮由你独立决定是否接话。只有职责相关且能提出新的核对方法、遗漏或具体改法时才补充一句。
只提供主题标签，不猜对方原话。不要重复起草、附和、总结或安排他人。无新信息时直接返回空字符串作为 draft。"""
# Labels are fixed local classifications. Do not forward a previous draft,
# even after masking: the ordering of words can itself describe a customer.
TOPICS = (("生日祝福", "生日|生辰|祝福"), ("称呼", "称呼|称谓"), ("沟通意愿", "意愿|意向"),
          ("表达方式", "语气|措辞|口吻|自然|亲切"), ("资料核对", "核对|复核|核实"),
          ("养老需求", "养老|退休"), ("分工安排", "分工|负责|安排"), ("服务范围", "范围|提醒"))
RETRY = re.compile(r"(?:请|麻烦|帮我)?(?:重新尝试|再次尝试|重试(?:本轮|一下)?|再试(?:一次|下|一下|试|一遍)?|再来一次|重新试试|再查(?:下|一次|一遍|一下)|重新查(?:看|询|下|一下|一次)?|重跑(?:一次)?)")
DELEGATE = re.compile(r"(?:规划|带领|带着|带队|安排|指挥|协调|组织|统筹|分配|分工|让|请|叫上|交给|督促).{0,20}(?:他们|大家|各位|其他|其余|团队|分工|完成任务|一起|协作|配合)|(?:他们|大家|各自|团队|全部|全员).{0,14}(?:一起|协作|配合|完成|接着|配合|分别|分工)")
PLAN_ONLY = re.compile(r"只(?:要|做|需|用)?(?:分工|规划|计划|讨论|安排|建议|方案)|(?:不要|不必|不|别|无需|暂停|禁止)(?:实际|再|去|重新|直接)?(?:执行|查询|查|调取|调用|读|取数|拉取|跑)")
NO_EXTRAS = re.compile(r"(?:只|仅)(?:需|要|用|想)?(?:查|看|统计|列|返回|显示|告诉我|报|给我|要结果|要名单|要人数)|(?:不需要|不要|不用|别)(?:补充|展开|拟稿|写|起草|发言|回复)")
READ_CUE = re.compile(r"查|调[取出]|拉取|取数|客户(?:名单|信息|资料|情况)|今天.{0,6}(?:谁|几位|多少|有哪些|有人)|谁.{0,6}生日|名单|明细|清单|保单|档案|期次|微信备注|原编号|连接|预览|红利|续期|第.{1,5}份|[上下]一页")
TALK_CUE = re.compile(r"你好|您好|大家好|在吗|在不在|都在|分工|各说|各自|分别说|你是谁|做什么|能做|规划|协调|讨论|建议|怎么配合|介绍自己|谁负责|打招呼|说一句|想法|看法|写|改写|拟|文案|祝福|沟通稿|话术|短一点|自然点|安排他们|一起完成")
CONTINUE_TALK = re.compile(r"(?:请|麻烦)?(?:你们|大家|各位|团队)?(?:自行|自己|一起|各自|接着|继续){0,2}"
                           r"(?:讨论|聊|说说|谈谈|补充|继续)(?:下|一下|看看|吧|意见|讨论)?")
POLICY_DISCUSSION = ("接着讨论刚才这位客户的历史保单与产品。保险岗位说明核对产品和保单状态的要点，"
                     "文案岗位给一句向客户确认意愿的自然问法，协调岗位给出核对顺序。只做自己的部分。"
                     "没有明细可引用，不猜险种、现状或金额，不重复查询，不推荐产品。")


def compact(value):
    return re.sub(r"\s+", "", value).strip("，,。！？!?.~～")


def role_of(member, config):
    if member["id"] == config.get("executorID"):
        return "executor"
    if member["id"] == config.get("writerID"):
        return "writer"
    local = member["name"] + " " + member["role"]
    if re.search("待办|管家|统筹|协调|调度|分工|项目管理", local):
        return "organizer"
    if re.search("核对|复核|审查|审校|维护|风控|合规", local):
        return "review"
    if re.search("文案|写作|拟稿|撰写|编辑", local):
        return "writer"
    return "peer"


def addresses(prompt, members):
    names = [m["name"] for m in members]
    markers = r"(?<![A-Za-z0-9_.+-])[@＠](?:" + "|".join(
        map(re.escape, sorted(names, key=len, reverse=True))) + r"|全体(?:成员)?|(?i:everyone))(?![a-zA-Z0-9_-])"
    spans = [m.span() for m in re.finditer(markers, address_text(prompt))]
    for a,b in reversed(spans):
        prompt = prompt[:a] + " " + prompt[b:]
    return prompt.strip(" \t\r\n，,。:：、")


class PrivateTeam:
    def __init__(self, request, members, owner, config, emit, usage):
        self.members, self.owner, self.config = members, owner, config
        self.emit, self.usage = emit, usage
        self.roles = {m["id"]:role_of(m, config) for m in members}
        self.roles[owner["id"]] = "executor"
        self.group = request["group"]
        raw = request["prompt"].strip()
        self.history = request.get("volatileRequests")
        self.current = request.get("volatileScopeCurrent",True) is True
        quote = next((m for m in members if m["id"] == request.get("volatileReplyMember")), None)
        self.mode = self.group.get("mode","smart")
        selected,directed = participants(members, self.mode, raw, reply_to=quote)
        self.everyone = bool(re.search(r"[@＠](?:全体(?:成员)?|(?i:everyone))(?![A-Za-z0-9_.-])", address_text(raw)))
        self.targets = [m for m,_ in selected] if directed and not self.everyone else []
        self.assignments = assigned_mentions(members,raw)
        question = addresses(raw,members)
        if (self.group.get("goalDispatch") is True and not self.targets and
                re.search(r"生日|寿星|生辰|服务提醒",question)):
            # An actual role used as a subject of a work verb is not a
            # customer. Keep names after 给/为 or outside this syntax intact.
            for member in members:
                question = re.sub(r"(?:请|让|交给|安排|^|(?<=[，,。；;、]))\s*" + re.escape(member["name"]) +
                                  r"(?=先?(?:查|看|写|拟|准备|核对|整理|起草))", "请", question)
        self.set_question(question)
        self.retry = bool(RETRY.fullmatch(self.text))
        self.goal = (self.group.get("goalDispatch") is True and self.mode in ("smart", "roundtable", "discussion")
                     and not (self.targets or quote or self.retry or request.get("approvedPost")))
        self.delivery = None
        self.service_jobs = []
        self.previous = None
        self.spoken = []
        self.seen = set()
        self.topics = []
        self.completed = []
        self.spec = {}
        self.prior = {}

    def set_question(self, prompt):
        self.prompt = prompt
        self.text = compact(address_text(self.prompt))
        self.solo = contact_restricted(address_text(prompt))
        self.delegated = not self.solo and bool(DELEGATE.search(self.text)) and not re.search(r"只(?:让|要|由)?你(?:一人|自己|回答|说)",self.text)
        self.plan_only = discussion_only_request(self.prompt) or bool(PLAN_ONLY.search(self.text))
        self.speakers = list(self.targets or self.members)
        if self.solo and not self.targets:
            self.speakers = [self.owner]
        if self.delegated:
            self.speakers.extend(m for m in self.members if m not in self.speakers)
        self.open_floor = (self.group.get("peerInitiative") is True and self.mode in ("smart","roundtable")
                           and not (self.solo or self.targets or self.everyone or self.delegated or
                                    re.search("各自|每个[人成]|依次|轮流|各说|分别(?:说|回答|发言)|大家都在|都在吗",self.text)))
        if self.open_floor:
            self.speakers = [m for m in self.speakers if (m.get("settings") or {}).get("participation") != "mention"]
            if not self.speakers:
                raise ValueError("成员仅在被点名时发言，请用 @ 选择一位。")

    def schedule(self, actors):
        self.queue=[m["id"] for m in actors]
        self.leader=self.queue[0]

    def begin(self, member, title):
        key=member["id"]
        if not self.queue or self.queue[0]!=key:
            raise ValueError("协作任务与发言人不一致，已停止。")
        # The desktop uses the second entry for its 'next speaker' indicator.
        self.emit("schedule",models=list(self.queue),target=self.leader,phase="reply",
                  phases=["reply"]*len(self.queue))
        self.queue.pop(0)
        if self.previous and self.previous!=key:
            self.emit("handoff",member=self.previous,target=key,phase="reply",text=title)
        self.emit("speaking",member=key,phase="reply",text="")

    def post(self, member, text, scope=None, dispatch=None, *, response_to=None, generated=False):
        key=member["id"]
        extra={"detail":scope} if scope is not None else {}
        if generated:
            extra["replyModel"] = dict(name=self.config["reasoningModel"], provider="codex")
        if dispatch:
            extra["stepID"] = dispatch.step_id
        if response_to:
            extra.update(target=response_to, voluntary=True, readOnly=True)
        self.emit("reply",member=key,phase="assist" if response_to else "reply",text=text,**extra)
        self.spoken.append(key)
        self.previous=key
        self.seen.add(PeerInitiative.normalize(text))
        self.topics = [label for label,pattern in TOPICS if re.search(pattern,text)]

    def response(self, member, assignment, context, *, planning=False, volunteer=False):
        role=self.roles[member["id"]]
        title, job=ROLES[role]
        words = self.spec.get("words","") + " " + SPEECH_WORDS + " " + SERVICE_WORDS
        vocab={"words":words,"batchWords":self.spec.get("batchWords","")}
        masked=private.mask(self.assignments.get(member["id"], self.prompt),vocab)[0]
        actors={f"[[成员{i}]]":m for i,m in enumerate(self.members,1)}
        data={"岗位":title, "职责":job, "本轮":masked, "当前任务":assignment,
              "在场岗位":{key:ROLES[self.roles[m["id"]]][0] for key,m in actors.items()},
              "本轮已生成的草稿":self.completed,
              "已发言岗位":[ROLES[self.roles[k]][0] for k in self.spoken],
              "仅规划":self.plan_only}
        if context.get("action") in self.spec.get("actions",{}):
            data["已核对的类别"]=context["action"]
            data["已核对的字段"]=list(private.numeric_fields(context,self.spec))
        if self.delegated:
            data["协作方式"]="第一位负责安排，后续成员落实各自的部分，不重复分工。"
        if volunteer or self.solo:
            # A listener or a solo speaker cannot assign anyone. Never show
            # them the placeholder directory or ask them to fill hidden facts.
            data.pop("在场岗位",None)
            data["本轮"]=re.sub(r"<[词数]\d+>", "…",masked)
            data["协作方式"]="只给自己的意见，不得安排、点名或要求其他人接手。资料不全时给通用建议。"
            if role == "organizer":
                data["职责"]="只指出一个可行的下一步或遗漏的先后关系。"
        if volunteer:
            data["上一位涉及的主题"]=self.topics
        if planning:
            # Facts about assignments are rendered from the execution queue locally.
            data={"审阅内容":assignment}
        payload=json.dumps(data,ensure_ascii=False)
        model=self.config["reasoningModel"]
        with private.CodexServer() as session:
            if model!="gpt-6-luna" or model not in session.models():
                raise ValueError("当前订阅模型不可用。")
            session.effort="low"
            instruction = PLAN_INSTRUCTIONS if planning else INSTRUCTIONS + (VOLUNTEER if volunteer else "")
            raw,usage=session.complete(model,instruction,payload,SCHEMA)
        text=json.loads(raw)["draft"].strip()
        if volunteer and (not text or "[[" in text or re.search(r"(?:请|需要|安排|交给|让).{0,10}(?:成员|同事|岗位|文案负责|各位)",text)):
            return "",usage
        if planning and (re.search(r"负责|分工|交给|安排|分配|协助|只复核|成员|执行人|岗位|担任|指派",text)
                         or any(m["name"] in text for m in self.members)):
            # Never publish a second, contradictory set of owners.
            return "",usage
        for token,actor in actors.items():
            text=text.replace(token,actor["name"])
        if (not text or len(text)>650 or
                re.search(r"<?[词数][0-9]+>?|\[\[|[0-9]{4,}|我已(?:经)?(?:查|发|登记|联系)|已发送|保证收益|手动导入",text)):
            raise ValueError("本轮答复未通过核对。")
        return text,usage

    def speak(self, member, assignment, context, *, draft=None, receipt=None, prefix="", planning=False, deliverable=None):
        key=member["id"]
        job = draft or deliverable
        title=job["title"] if job else ROLES[self.roles[key]][0]+"意见"
        dispatch = self.delivery.start(member, job) if self.delivery and job else None
        self.begin(member,title)
        tool="起草" if draft else "协作答复"
        self.emit("toolStart",name=tool,member=key)
        try:
            if draft:
                text,usage=private.write_followup(draft,receipt or {},self.config["reasoningModel"])
                self.completed.append(draft["title"])
            else:
                text,usage=self.response(member,assignment,context,planning=planning)
            self.usage(usage,key)
            ok=True
        except Exception:
            text=title+"暂未生成，已保留本轮其他结果。"
            ok=False
        self.emit("tool",name=tool,label=title,member=key,ok=ok,
                  detail="脱敏生成，仅供当前会话审阅" if ok else "未取得可核实的答复")
        self.post_draft(member, job, dispatch, (prefix+text).strip(), ok, generated=bool(text))

    def post_draft(self, member, job, dispatch, text, ok, *, generated=True):
        if not dispatch:
            return self.post(member, text, generated=ok and generated)
        # The compiled copy goes in the final reply. Per-member receipts
        # describe the actual work once, without echoing the recipient list.
        self.post(member, job["title"] + "已整理，见下方合稿。" if ok else text, dispatch=dispatch)
        self.delivery.record(dispatch, job, text, ok)

    def assignments_for(self,step):
        writer=next((m for m in self.speakers if m["id"]==self.config.get("writerID")),None)
        return [(writer if job["member"]=="writer" and writer else self.owner,job)
                for job in step.get("drafts",[])]

    def coordinate(self,leader,jobs,prior,*,query=False):
        steps=[m["name"]+"负责"+job["title"] for m,job in jobs]
        if query:
            steps.insert(0,self.owner["name"]+"先核对这次授权的只读数据")
        prefix="我来协调。"+"，".join(steps)+"。"
        if not query and private.numeric_fields(prior,self.spec).get("今日生日待办")==0:
            prefix+="这次只准备通用稿，留在群里供审阅。"
        task="、".join(job["title"]for _,job in jobs) or "只读查询的范围和时效"
        self.speak(leader,task,prior,prefix=prefix+"\n",planning=True)

    def offer_floor(self, member, assignment, context):
        key, target = member["id"], self.previous
        self.emit("considering",member=key,target=target)
        try:
            text,usage = self.response(member,assignment,context,volunteer=True)
            self.usage(usage,key)
        except Exception:
            # A failed optional vote is not a message or an approval request.
            return
        if not 4 <= len(text) <= 220 or not PeerInitiative.contributes(text,self.seen):
            return
        self.emit("schedule", models=[key],target=key,phase="assist",phases=["assist"])
        self.emit("speaking",member=key,phase="assist",target=target,readOnly=True,voluntary=True,text="")
        self.post(member,text,response_to=target,generated=True)

    def talk(self, spec, prior, assignment="按自己的职责直接回答本轮问题", owner_answer=None):
        self.spec,self.prior=spec,prior
        speakers = list(self.speakers)
        if self.open_floor:
            preferred = "executor" if owner_answer else next((role for role,cue in (
                ("organizer","计划|分工|安排|协调|待办"), ("review","风险|审查|核对|核实|复核"),
                ("writer","写|稿|祝福|文案|话术|温暖|自然|口语|简短")) if re.search(cue,self.text)),None)
            speakers.sort(key=lambda m:self.roles[m["id"]] != preferred)
        self.schedule(speakers[:1] if self.open_floor else speakers)
        for i,member in enumerate(speakers):
            if i and self.open_floor:
                if re.fullmatch(r"(?:你好|您好|在吗|嗨|早上好|谢谢|好|收到|hi|hello)",self.text,re.I):
                    break
                self.offer_floor(member,assignment,prior)
                continue
            if member==self.owner and owner_answer:
                self.begin(member,"答复问题")
                self.post(member,owner_answer["answer"],owner_answer.get("scope"),generated=owner_answer.get("kind")=="chat")
            else:
                self.speak(member,assignment,prior)
        self.emit("done")

    def remembered(self, prior):
        """Restore a bounded read recipe, never a command, a response body or credentials."""
        recipe=prior.get("repeat")
        rule=self.spec.get("actions",{}).get(prior.get("action"))
        if not isinstance(recipe,dict) or not rule:
            return None
        view=recipe.get("view")
        if (view not in ("count","names") or rule.get("defaults",{}).get("view") not in ("count","names")
                or (view=="names" and rule["defaults"]["view"]!="names")):
            return None
        jobs=recipe.get("drafts",[])
        if (not isinstance(jobs,list) or len(jobs)>len(self.spec.get("writers",{}))
                or not all(isinstance(k,str) and k in self.spec["writers"] for k in jobs)):
            return None
        step={"action":prior["action"],"args":{"view":view},"method":rule["tool"],"same":True,"name":None}
        if rule.get("drafts") and view=="names":
            step["drafts"]=[self.spec["writers"][k] for k in dict.fromkeys(jobs) if k in self.spec["writers"]]
        return step

    def remember(self, step, scope):
        if not scope or set(step.get("args",{}))!={"view"}:
            return scope
        context=json.loads(scope)
        if context.get("action")!=step["action"]:
            return scope
        jobs=[k for job in step.get("drafts",[]) for k,v in self.spec.get("writers",{}).items() if job==v]
        context["repeat"]={"view":step["args"]["view"],"drafts":jobs}
        if self.targets:
            context["repeat"]["targets"]=[m["id"] for m in self.targets]
            context["repeat"]["delegated"]=self.delegated
        return json.dumps(context,ensure_ascii=False)

    def follow_up(self, step, prior):
        """Coordinate a finished read using its in-memory aggregates. No second customer read."""
        jobs=self.assignments_for(step)
        turns=[(m,j) for m in self.speakers for j in ([job for who,job in jobs if who==m] or [None])]
        self.schedule([m for m,_ in turns])
        fields=private.numeric_fields(prior,self.spec)
        for i,(member,draft) in enumerate(turns):
            if i==0 and not draft and jobs:
                self.coordinate(member,[(actor,job) for actor,job in turns if job],prior)
                continue
            prefix=""
            if member==self.owner and "今日生日待办" in fields:
                prefix=f"上轮已发布的生日提醒中，今日待办 {fields['今日生日待办']} 条。本轮沿用上次核对结果，未重新取数。\n"
            assignment="按自己的职责落实上次生日任务，只给一项可执行的建议。"
            if fields.get("今日生日待办")==0:
                assignment+="当前不逐人处理，不安排重复查数、登记或发送。"
            self.speak(member,assignment,prior,draft=draft,prefix=prefix)
        self.emit("done")

    def prepare(self, spec, prior):
        """Return effective query and optional pre-bound step, or finish a tool-free turn."""
        self.spec,self.prior=spec,prior
        previous=self.remembered(prior)
        rule=spec.get("actions",{}).get(prior.get("action"),{})
        if rule.get("list") and private.is_name(prior.get("name")) and CONTINUE_TALK.fullmatch(self.text):
            self.plan_only=True
            self.talk(spec,prior,POLICY_DISCUSSION)
            return None
        if self.retry:
            if self.current and previous:
                recipe=prior["repeat"]
                if not self.targets and recipe.get("targets"):
                    by_id={m["id"]:m for m in self.members}
                    if any(k not in by_id for k in recipe["targets"]):
                        raise ValueError("原任务的成员已经变化，请重新指定接手人。")
                    self.targets=[by_id[k] for k in recipe["targets"]]
                    self.delegated=recipe.get("delegated") is True
                    self.speakers=list(self.targets)
                    if self.delegated:
                        self.speakers.extend(m for m in self.members if m not in self.speakers)
                return self.prompt,previous
            original=private.resume_request("再次尝试",self.history,spec,{},self.members)
            if original=="再次尝试":
                self.talk(spec,prior,"未找到可以安全重试的只读任务。说明能继续处理的范围，不执行工具。")
                return None
            if not self.targets:
                source=next((q for q in self.history[:4] if isinstance(q,str) and
                             compact(addresses(q,self.members))==compact(original)),None)
                if source:
                    selected,directed=participants(self.members,self.mode,source)
                    if directed:
                        self.targets=[m for m,_ in selected]
                        self.assignments=assigned_mentions(self.members,source)
            self.set_question(original)
        prompt=self.prompt
        if self.plan_only:
            self.talk(spec,prior,"只按用户允许的范围讨论或写稿，不查资料。")
            return None
        if self.goal and not re.search(r'["“「\x60]', prompt):
            step = daily_request(prompt, spec) or service_request(prompt, spec)
            if step and "method" in step:
                return prompt, step
            if step and "answer" in step:
                self.schedule([self.owner])
                self.begin(self.owner, "核对查询范围")
                self.post(self.owner, step["answer"])
                self.emit("done")
                return None
            if step:
                self.talk(spec, prior, "按本轮要求提供讨论或通用稿，不查客户资料。")
                return None
            # Other phrasings use the pinned semantic planner. A model-selected
            # action never receives the direct, same-view read permission.
            if (DAY.search(self.text) and CARE_VERB.search(self.text) and
                    re.search(r"(?:生日|寿星|生辰).{0,10}(?:客户|关怀|名单)|客户.{0,10}(?:生日|生辰)", self.text)
                    and not re.search("只写|通用|不读|讨论|如何|怎么|这位|该客户", self.text)):
                return prompt, None
        if self.delegated and previous and not READ_CUE.search(self.text):
            self.follow_up(previous,prior)
            return None
        if (self.delegated and not prior and not READ_CUE.search(self.text)
                and re.search("完成|落实|执行|推进",self.text)):
            original=private.resume_request("再次尝试",self.history,spec,{},self.members)
            if original!="再次尝试":
                prompt=original
                if discussion_only_request(original) or PLAN_ONLY.search(compact(original)):
                    self.prompt=prompt
                    self.plan_only=True
                    self.talk(spec,prior,"重做上次的讨论或拟稿，不查询。")
                    return None
        else:
            prompt=private.resume_request(prompt,self.history,spec,prior,self.members)
        cleaned=compact(address_text(prompt))
        nonreader=self.targets and self.owner not in self.targets
        if not READ_CUE.search(cleaned) and (nonreader or self.delegated or TALK_CUE.search(cleaned)
                                             or discussion_only_request(prompt) or len(self.targets)>1):
            self.prompt=prompt
            self.talk(spec,prior)
            return None
        return prompt,None

    def before_read(self, step):
        self.restricted=(step.get("args",{}).get("view")=="count" or
                         (bool(NO_EXTRAS.search(self.text)) and not step.get("drafts")) or step.get("action")=="status")
        lead=self.targets[0] if self.targets and self.targets[0]!=self.owner and not self.restricted else None
        actors=([lead] if lead else [])+[self.owner]
        self.jobs=[] if self.restricted else self.assignments_for(step)
        if self.goal and not self.restricted:
            self.service_jobs = service_jobs(step["action"], self.text, self.speakers, self.roles, self.owner)
        if self.goal and (self.service_jobs or (self.jobs and step.get("args")=={"view":"names"})):
            lead = next((m for m in self.speakers if self.roles[m["id"]] == "organizer"), self.owner)
            self.delivery = PrivateDelivery(self.members, self.owner, lead, self.emit)
            self.schedule([self.owner]+[m for m,_ in self.service_jobs or self.jobs])
            self.begin(self.owner,"核对已授权的只读资料")
            return
        if not self.restricted:
            actors.extend(m for m,_ in self.jobs)
            if not self.open_floor:
                actors.extend(m for m in self.speakers if m not in actors)
        self.schedule(actors)
        if lead:
            self.coordinate(lead,self.jobs,self.prior,query=True)
        self.begin(self.owner,"核对已授权的只读资料")

    def draft_after_read(self, result, context):
        """Only independent, preselected templates may fan out after the read."""
        width = (self.group.get("rules") or {}).get("parallelism", 2)
        width = min(4, width) if type(width) is int and width > 0 else 1
        remaining = list(self.jobs)
        while remaining:
            batch, ids = [], []
            while remaining and len(batch) < width and remaining[0][0]["id"] not in ids:
                actor, job = remaining.pop(0)
                batch.append((actor, job))
                ids.append(actor["id"])
            try:
                contacts = private.draft_contacts(result)
            except (TypeError, AttributeError, ValueError):
                # The normal path rejects the invalid receipt before contacting
                # a model and shows a separate failure for each requested draft.
                contacts = None
            if len(batch) == 1 or contacts is None:
                for actor, job in batch:
                    self.speak(actor, "按已核对的范围起草。", context, draft=job, receipt=result)
                continue
            if self.queue[:len(ids)] != ids:
                raise ValueError("协作任务与起草岗位不一致，已停止。")
            dispatched = {m["id"]:self.delivery.start(m,j) for m,j in batch} if self.delivery else {}
            self.emit("parallel", models=ids)
            for mid in ids:
                self.emit("memberModel", member=mid, replyModel=dict(name=self.config["reasoningModel"], provider="codex"))
                self.emit("toolStart", name="起草", member=mid)
            # Only reviewed instructions enter the independent no-tools sessions.
            # Keep usage, local name binding and UI events on the original thread.
            with ThreadPoolExecutor(max_workers=len(batch)) as pool:
                futures = [pool.submit(private.draft_body, job["instructions"], self.config["reasoningModel"])
                           for _, job in batch]
                for (actor, job), future in zip(batch, futures):
                    key, title = actor["id"], job["title"]
                    try:
                        body, usage = future.result()
                        text = private.render_draft(job, contacts, body)
                    except Exception:
                        text, ok = title + "暂未生成，已保留本轮其他结果。", False
                    else:
                        self.completed.append(title)
                        self.usage(usage, key)
                        ok = True
                    # Keep the published speaking queue consistent with the
                    # original assignment order while both drafts run in parallel.
                    self.emit("schedule", name="draft_queue", models=list(self.queue),
                              target=self.leader, phase="reply", phases=["reply"] * len(self.queue))
                    self.queue.pop(0)
                    self.emit("tool", name="起草", label=title, member=key, ok=ok,
                              detail="脱敏生成，仅供当前会话审阅" if ok else "未取得可核实的答复")
                    self.post_draft(actor, job, dispatched.get(key), text, ok)

    def finish_read(self, step, result, text, scope, ok):
        if not ok:
            scope=""
        context=json.loads(scope) if scope else {}
        if self.delivery:
            delivery = self.delivery
            self.post(self.owner, text, scope, dispatch=delivery.read)
            delivery.board.settle(delivery.read, "已取得只读回执", failure=None if ok else "查询未通过")
            if not ok:
                return self.emit("done")
            if self.service_jobs:
                # Bind only confirmed counters locally after planning. Do
                # not supply their values or the source rows to the model.
                fields = private.numeric_fields(context, self.spec)
                facts = ""
                if step["action"] == "preview" and "提醒总条数" in fields:
                    total = fields["提醒总条数"]
                    if total == 0:
                        delivery.finish("本次已发布的服务提醒中没有事项，无需逐条跟进。未发送、未登记。")
                        return self.emit("done")
                    facts = "本次已发布的服务提醒共 %d 条" % total
                    for field in ("已办", "待核"):
                        if field in fields and fields[field] <= total:
                            facts += "，%s %d 条" % (field, fields[field])
                    facts += "。"
                delivery.bind(self.service_jobs)
                for member, job in self.service_jobs:
                    self.speak(member, job["instructions"], context, deliverable=job)
                delivery.deliver(facts)
                return self.emit("done")
            try:
                contacts = private.draft_contacts(result)
            except (TypeError, ValueError, AttributeError):
                contacts = None
            count = private.numeric_fields(context, self.spec).get("今日生日待办")
            if count == 0 and contacts == ():
                delivery.finish("今天的已发布生日提醒中没有待办，无需逐人拟稿。未发送、未登记。")
            elif not contacts or (count is not None and len(contacts) > count):
                self.emit("tool", name="起草", label="核对名单", member=self.owner["id"], ok=False,
                          detail="没有可核实的收件范围")
                delivery.finish("回执里没有能核对的收件名单，本次未生成逐人草稿。未发送、未登记。")
            else:
                delivery.bind(self.jobs)
                self.draft_after_read(result, context)
                delivery.deliver()
            return self.emit("done")
        self.post(self.owner,text,scope)
        if ok and not self.restricted:
            self.draft_after_read(result, context)
            for member in self.speakers:
                if member["id"] not in self.spoken:
                    task="从自己的岗位补充一项下一步或核对建议，不重复查询、不推断客户情况、不主动另写文案。"
                    if self.spec.get("actions",{}).get(step.get("action"),{}).get("list"):
                        task=POLICY_DISCUSSION
                    if private.numeric_fields(context,self.spec).get("今日生日待办")==0:
                        task="当前不逐人跟进。用一句话收尾，按实际已生成的草稿说明可审阅的内容。没有草稿就只说本轮无需逐人跟进。不要再安排查数、核对客户、登记或外发。"
                    if self.open_floor:
                        self.offer_floor(member,task,context)
                    else:
                        self.speak(member,task,context)
        self.emit("done")
