"""Private skill planner. Only reviewed vocabulary and finite state cross the model boundary."""
import hashlib
import json
import re
import unicodedata
from model_providers import CodexServer


def load_plan(tools, config):
    data = tools.call("load_skill", {"name": config["skill"], "reference": config["planner"]})
    body = data.get("content", "")
    if not data.get("ok") or hashlib.sha256(body.encode()).hexdigest() != config["plannerDigest"]:
        raise ValueError("当前技能的只读工具配置未通过核对，请检查技能版本。")
    return json.loads(body)


def ordinal(token):
    if token.isascii():
        return token
    symbols = "零一二三四五六七八九"
    result = part = 0
    for char in token.replace("两", "二").replace("〇", "零"):
        if char in symbols:
            part = part * 10 + symbols.index(char)
        else:
            result += (part or 1) * {"十": 10, "百": 100, "千": 1000}[char]
            part = 0
    return str(result + part)


def mask(prompt, spec):
    # Copy only exact tokens from the pinned skill vocabulary. Everything else
    # stays in a per-request symbol table. Never submit raw text as a fallback.
    words = set(spec["words"].split()) | set(spec["batchWords"].split())
    known = "|".join(map(re.escape, sorted(words, key=lambda w: -len(w))))
    pattern = re.compile(r"(?P<known>"+known+r")|(?P<number>[0-9]+|(?<=第)[零一二三四五六七八九十百千两〇]+)|(?P<sep>[\s，。！？、（）《》‘’“”.,?!:：/…])")
    text = unicodedata.normalize("NFKC", prompt)
    names, numbers, parts = {}, {}, []
    def symbol(table, prefix, value):
        key = prefix + str(len(table) + 1)
        table[key] = value
        parts.append("<"+key+">")
    end = 0
    for item in pattern.finditer(text):
        if item.start() > end:
            symbol(names, "词", text[end:item.start()])
        if item.lastgroup == "number":
            symbol(numbers, "数", ordinal(item.group()))
        else:
            parts.append(item.group())
        end = item.end()
    if end < len(text):
        symbol(names, "词", text[end:])
    return "".join(parts), names, numbers


def is_name(value):
    return (isinstance(value, str) and 2 <= len(value) <= 40 and value == value.strip()
            and all(c.isalpha() or c in "·・ '-" for c in value))


def options(spec, names, numbers):
    return {
        "action": [*spec["actions"], "chat", "clarify", "forget"],
        "subject": ["previous", "none", "numbered", "batch", *names],
        "filter": ["keep"] + spec["filters"],
        "order": ["keep"] + spec["orders"],
        "page": ["first", "next", "prev", "keep", "end", "all"],
        "select": ["none", "tail", "index", "relative", "last", "page"],
        "number": ["none", *numbers],
    }


def numeric_fields(context, spec):
    fields = context.get("fields") or {}
    return {k:fields[k] for k in spec.get("fields", [])
            if type(fields.get(k)) is int and 0 <= fields[k] <= 100000}


def choose(prompt, spec, prior, model, discussion=False, server=CodexServer):
    masked, names, numbers = mask(prompt, spec)
    allowed = options(spec, names, numbers)
    if spec.get("bundles"):
        allowed["drafts"] = ["none", *spec["bundles"]]
    if discussion:
        allowed["action"] = ["chat", "clarify", "forget"]
    props = {key: {"type":"string", "enum": values} for key, values in allowed.items()}
    props["answer"] = {"type":"string"}
    schema = {"type":"object", "properties":props, "required":list(props), "additionalProperties":False}
    # This is an explicit projection, never a serialization of the tool result.
    state = {"已选单人":is_name(prior.get("name")), "已有清单":"size" in prior,
             "已选单项":"position" in prior, "仅讨论":discussion}
    for key in ("action","filter","order"):
        if prior.get(key) in allowed[key]:
            state[key] = prior[key]
    if state["已选单人"] or prior.get("fields"):
        state["可引用栏位"] = ["[["+k+"]]" for k in numeric_fields(prior, spec)]
    payload = json.dumps({"本轮": masked, "上下文": state}, ensure_ascii=False)
    try:
        with server() as session:
            if model != "gpt-6-luna" or model not in session.models():
                raise ValueError("model unavailable")
            session.effort = "low"
            response, usage = session.complete(model, spec["instructions"], payload, schema)
        decision = json.loads(response)
        if set(decision) != set(props) or any(decision[k] not in v for k,v in allowed.items()):
            raise ValueError("invalid decision")
        if not isinstance(decision["answer"],str):
            raise ValueError("invalid answer")
    except Exception:
        raise ValueError("本次未取得 Codex Luna 的有效判断，未调用数据工具。请检查订阅连接。") from None
    return resolve(prompt, spec, prior, decision, names, numbers), usage


def message(text, clear=False):
    return {"answer":text, "scope":"" if clear else None}


def policy_list_action(spec):
    """Only the pinned skill's unique single-person archive can answer this shorthand."""
    choices = [key for key,rule in spec["actions"].items()
               if rule.get("list") and rule.get("subject") == "name" and
               not any(rule.get(k) for k in ("detail", "allowBatch", "ids", "drafts", "requires"))]
    if len(choices) == 1 and spec.get("filters") and spec.get("orders"):
        return choices[0]


def policy_followup(prompt, spec, prior):
    """Bind an explicit reply to our last question. Never replay or search the transcript."""
    text = unicodedata.normalize("NFKC", prompt).strip(" ，,。?!.\t\n")
    if not re.fullmatch(r"(?:请|帮我)?(?:看|看看|看下|看一下|查|查下|查一下)?"
                        r"(?:(?:他|她|这位|这位客户|该客户)的)?"
                        r"(?:产品|险种|保单|保单产品|保单列表|历史档案)(?:呢|吧)?", text):
        return None
    action = policy_list_action(spec)
    if not action:
        return None
    names = {}
    candidate = prior.get("pendingSubject")
    if "pendingSubject" in prior:
        if len(prior) != 1 or not isinstance(candidate, str) or not re.fullmatch(r"[\u3400-\u9fff]{2,4}",candidate):
            return None
        names["词1"] = candidate
    elif not is_name(prior.get("name")):
        return None
    decision = dict(action=action,subject="词1" if names else "previous",filter="keep",
                    order="keep",page="keep",select="none",number="none")
    step = resolve(prompt,spec,prior,decision,names,{})
    return step if "method" in step else None


def requested_drafts(prompt, spec, selection):
    """Reconcile the plan with explicit writing assignments in the approved task.

    Only existing writer templates can be selected here. This cannot select a
    data tool, add recipients or expand a count into a list.
    """
    model_keys = spec["bundles"].get(selection, [])
    writers = spec["writers"]
    eligible = {key for bundle in spec["bundles"].values() for key in bundle}
    clauses = re.split(r"[，。！？,;；\n]|(?:但是|但请|改为|改成)", prompt)
    command = r"(?:撰写|写|拟|起草|准备|生成|制作|草拟|给出|来一|做一)"
    skip = r"(?:不用|不必|不要|不需要|不想|别|无需|不|禁止)(?:再|给我|帮我|代我|单独|实际|做|去)*"
    decisions = {}
    for part in clauses:
        part = re.sub(r"\s+", "", part)
        keywords = {key for key in eligible if any(w in part for w in writers[key].get("requires", []))}
        negative = re.search(skip + command, part) or re.search("以后再说|暂时搁置|先别做", part)
        if not keywords:
            if negative and re.search("稿|文案|话术|写", part):
                decisions.update(dict.fromkeys(eligible, False))
            continue
        for key in keywords:
            terms = "|".join(re.escape(w) for w in writers[key]["requires"])
            if negative or re.search(skip + "(?:" + terms + ")", part):
                decisions[key] = False
            elif re.search(command, part) and not re.search("是否|要不要|能否介绍|如何写|怎么写", part):
                decisions[key] = True
    # Preserve the configured handoff order even if the model chose only
    # one of several requested deliverables.
    order = list(dict.fromkeys(k for v in spec["bundles"].values() for k in v))
    return [writers[key] for key in order if decisions.get(key, key in model_keys and (
        not writers[key].get("requires") or any(term in prompt for term in writers[key]["requires"])))]


def resolve(prompt, spec, prior, decision, names, numbers):
    """Bind model-selected symbols locally, independently of any model-supplied prose."""
    action, subject = decision["action"], decision["subject"]
    if action == "forget":
        return message("已清除当前追问对象。此前内容仍在这个临时窗口中，退出后清空。", True)
    if action in ("chat", "clarify"):
        # The model only saw an opaque token. Ask locally, discard any old
        # identity/cursor, and accept a single explicit archive answer next turn.
        token = prompt.strip()
        if (action == "clarify" and names == {"词1":token} and not numbers
                and re.fullmatch(r"[\u3400-\u9fff]{2,4}",token) and policy_list_action(spec)):
            return {"kind":"clarify", "answer":f"想查「{token}」的哪一项？想看名下保单，直接回“产品”就可以。",
                    "scope":json.dumps({"pendingSubject":token},ensure_ascii=False)}
        answer = decision["answer"].strip()[:1200]
        if action == "chat" and (is_name(prior.get("name")) or prior.get("fields")) and not any(is_name(v) for v in names.values()):
            for k,v in numeric_fields(prior, spec).items():
                answer = answer.replace("[["+k+"]]", str(v))
        if "[[" in answer or re.search(r"<?[词数][0-9]+>?", answer):
            return message("这次没有足够的依据引用上次的数字。可以直接让我查一下当前客户的历史档案。")
        return dict(message(answer or "这次想看哪一项？", action == "clarify" and bool(names)), kind=action)
    rule = spec["actions"][action]
    if rule.get("requires") and not any(x in prompt for x in rule["requires"]):
        return message("本轮没有指定这项查询的范围，未读取名单。")
    if any(x in prompt for x in rule.get("exclude",[])):
        return message(rule.get("limited","这项查询暂不支持指定的范围，未扩大查询。"))
    if rule.get("requires") and (subject in names or subject=="previous" and is_name(prior.get("name"))):
        return message("这次提到了单一客户，没有扩大到其他客户的名单。请明确是要按姓名查个人档案，还是查看今天的生日提醒。")
    args = dict(rule.get("defaults", {}))
    count_only = any(x in re.sub(r"\s+", "", prompt) for x in rule.get("countOnly", []))
    if count_only:
        args["view"] = "count"
    selected = numbers.get(decision["number"])
    pick = decision["select"]
    using_prior = subject == "previous" or (subject == "none" and not names and is_name(prior.get("name")))
    if rule.get("ids") and numbers and not names and not re.search("他|她|这位|该客户", prompt):
        using_prior = False
        subject = "numbered"
    name = prior.get("name") if using_prior else names.get(subject)
    same = is_name(name) and name == prior.get("name")
    if rule.get("subject"):
        if subject == "batch":
            if not rule.get("allowBatch") or not any(w in prompt for w in spec["batchWords"].split()) or numbers or names:
                return message("这次想查哪位客户，还是整个批次？没有扩大查询范围。", True)
        elif is_name(name):
            if using_prior and any(is_name(v) for v in names.values()) and re.search("换|改查|另一个|叫|姓名",prompt):
                return message("没能确认要切换到哪位客户。请说一下新客户的姓名。", True)
            args[rule["subject"]] = name
        elif not (rule.get("ids") and numbers and subject in ("numbered", "none")):
            return message("当前没有唯一选中的客户。说一次完整姓名，后面可以接着问。", True)
        if rule.get("ids") and numbers:
            ids = list(dict.fromkeys(numbers.values()))
            if len(ids) > 1 and selected and re.search("年龄|岁|年|期次|第几期", prompt) and not re.search("、|,|，|和",prompt):
                ids = [selected]
            if not all(re.fullmatch("[0-9]{1,6}", value) for value in ids):
                return message("请用服务提醒里的原编号限定范围。", True)
            args[rule["ids"]] = ids
    if rule.get("list"):
        previous = prior if same else {}
        if previous.get("binding"):
            args["binding"] = previous["binding"]
        for key, choices in (("filter",spec["filters"]), ("order",spec["orders"])):
            val = decision[key]
            old = previous.get(key)
            args[key] = (old if old in choices else choices[0]) if val == "keep" else val
        changed = any(args[k] != previous.get(k) for k in ("filter", "order"))
        page = 1 if changed else previous.get("page", 1)
        move = decision["page"]
        if pick == "page":
            if not selected or not 1 <= int(selected) <= 120:
                return message("请指定要查看的页码。")
            page = int(selected)
        elif move in ("next", "prev", "end"):
            if "size" not in previous or changed:
                return message("目前没有同一条件下的上一页清单，请先查看清单。")
            last = max(1, (previous["size"] + 9) // 10)
            page = last if move == "end" else page + (1 if move == "next" else -1)
            if page < 1 or page > last:
                return message("已经是第一页。" if page < 1 else "上一页已经列到最后一份。")
        elif move == "first" and not rule.get("detail"):
            page = 1
        args["page"] = page
        if move == "all" and not rule.get("detail"):
            args["show_all"] = True
        if pick == "tail":
            if not selected or not re.fullmatch("[0-9]{4}", selected):
                return message("按尾号定位只需要最后四位。")
            args["tail"] = selected
        elif pick in ("index", "relative"):
            if not selected or not 1 <= int(selected) <= 1200:
                return message("要展开清单中的第几份？")
            args["position"] = int(selected) + (page-1)*10*(pick=="relative")
        elif rule.get("detail") and previous.get("position") and not changed:
            if previous.get("tail"):
                args["tail"] = previous["tail"]
            args["position"] = previous["position"]
        elif rule.get("detail") and previous.get("size") != 1:
            return message("要看哪份的详情？可以说清单里的序号或保单尾号。")
    step = {"method":rule["tool"], "args":args, "action":action,
            "same":same, "name":name if rule.get("subject") else None}
    if rule.get("drafts") and not count_only and args.get("view")!="count":
        step["drafts"] = requested_drafts(prompt,spec,decision.get("drafts"))
    return step


def next_scope(step, result, prior):
    """Keep only the selected subject and cursor. Never retain a transcript or row body."""
    if not result.get("ok") or result.get("truncated"):
        return None if step["same"] else ""
    context = (result.get("structured") or {}).get("context") or {}
    name = step.get("name")
    if not name and isinstance(context.get("fields"),dict):
        fields = {k:v for k,v in context["fields"].items() if type(v) is int and 0 <= v <= 100000}
        return json.dumps({"action":step["action"],"fields":fields},ensure_ascii=False)
    if not is_name(name) and step.get("args",{}).get("numbers"):
        rows = {line.split(" · ")[1] for line in result["output"].splitlines()
                if re.match(r"^[0-9]+ · .+ · ", line)}
        if len(rows) == 1:
            name = rows.pop()
    if not is_name(name) or context.get("name", name) != name:
        return ""
    target = {"action":step["action"],"name":name}
    cursor = context or (prior if step["same"] else {})
    for k in ("binding","page","order","filter","size","position","tail","fields"):
        if k in cursor:
            target[k] = cursor[k]
    return json.dumps(target,ensure_ascii=False)


def resume_request(prompt, history, spec, prior, members):
    """Resolve only a request to resume. No write commands or assistant replies."""
    def clean(text):
        for m in members:
            text = re.sub(r"[@＠]" + re.escape(m["name"]), "", text)
        return text.strip(" ，,。！？!？?").strip()
    words = set(spec.get("resume", [])) | {"再次尝试","重新尝试","再试一次","重试","重试本轮","再试试","再来一次"}
    if clean(prompt) not in words or prior or not isinstance(history,list):
        return prompt
    for item in history[:4]:
        if not isinstance(item,str) or len(item)>800:
            break
        query = clean(item)
        if not query or query in words:
            continue
        if any(term in query for term in spec.get("neverResume", [])):
            break
        return query
    return prompt


def draft_contacts(result):
    contacts = (result.get("structured") or {}).get("contacts", [])
    if not isinstance(contacts,list) or not all(is_name(x) for x in contacts):
        raise ValueError("名单未通过核对。")
    return tuple(dict.fromkeys(contacts))


def draft_body(instructions, model):
    # This is the complete model boundary for drafting. No member profiles,
    # customer fields, prior messages or MCP results cross into the worker.
    schema = {"type":"object","additionalProperties":False,"properties":{"draft":{"type":"string"}},"required":["draft"]}
    with CodexServer() as session:
        if model != "gpt-6-luna" or model not in session.models():
            raise ValueError("当前订阅模型不可用。")
        session.effort = "low"
        answer, usage = session.complete(model, instructions, "只输出可以直接阅读的中文草稿，不含姓名、占位符、签名或内部说明。",schema)
    draft = json.loads(answer)["draft"].strip()
    if not draft or len(draft)>600 or re.search(r"[\[\]{}<>]|[0-9]{4,}|保证收益|已发送|已为您办理|已登记",draft):
        raise ValueError("草稿需要重新核对。")
    return draft, usage


def render_draft(job, contacts, draft):
    if not contacts:
        return job["title"]+" · 通用草稿（未指定收件人）\n"+draft
    return job["title"]+" · 待审草稿\n"+"\n\n".join(name+"\n"+draft for name in contacts)


def write_followup(job, result, model):
    contacts = draft_contacts(result)
    draft, usage = draft_body(job["instructions"], model)
    return render_draft(job, contacts, draft), usage
