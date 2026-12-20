"""Native chat commands for the existing local Git candidate and merge engine."""
import fcntl
import json
from pathlib import Path
import re
import uuid

from studio_delivery import _safe
try:
    import git_workspace as git
except ImportError:
    from desktop import git_workspace as git


def _details(link):
    stats = git.stats(link)
    files = "、".join(_safe(item["path"]) for item in stats["files"])
    return f'{stats["changedFiles"]} 个文件，+{stats["addedLines"]} −{stats["removedLines"]}　{files}', stats


def _changes(link, stats, limit):
    chunks, used = [], 0
    for item in stats["files"]:
        chunks.append("文件 "+item["path"])
        for line in git.diff_lines(link, item["path"]):
            text = {"add":"+","remove":"-","context":" ","hunk":""}[line["kind"]]+line["text"]
            used += len(text)+1
            if used>limit:
                return "\n".join(chunks)+"\n…已截取部分内容，请在对应工作树检查全部差异。"
            chunks.append(text)
    if len(stats["files"])<stats["changedFiles"]:
        chunks.append("…仅显示前 24 个文件。")
    return "\n".join(chunks)


def _display(registry):
    lines = ["**Git 候选方案**"]
    for i,item in enumerate(registry["items"],1):
        link = item["link"]
        try:
            text,stats = _details(link)
            if item.get("tree")!=stats["tree"]:
                text += "（未完成或已变化）"
        except (ValueError,OSError):
            text = "无法核实工作树，请检查分支和目录"
        lines.append(f"{i}. **{_safe(item['name'])}**　{text}\n   "+chr(96)+link["path"].replace(chr(96),"")+chr(96))
    return "\n\n".join(lines)


def _existing(provider, command, tail, registry, folder, persist):
    if not registry or registry.get("workspace")!=str(provider.cwd):
        raise ValueError("当前聊天和项目还没有候选方案。先在 Git 根目录运行 /竞技场 任务。")
    if command=="/方案" and not tail:
        return _display(registry)
    if not re.fullmatch("[1-6]",tail) or int(tail)>len(registry["items"]):
        raise ValueError("请选择列表中的编号，例如 /方案 1。")
    item = registry["items"][int(tail)-1]
    link = item["link"]
    if link.get("repository")!=str(provider.cwd) or Path(link["path"]).parent!=folder:
        raise ValueError("候选不属于当前聊天和项目。")
    git.managed_checkout(link,folder)
    details, stats = _details(link)
    if not item.get("tree") or item["tree"]!=stats["tree"]:
        raise ValueError("此候选尚未完成或已被改动。请在对应工作树检查，不能直接采纳。")
    if not stats["changedFiles"]:
        return "此候选没有文件改动。"
    plan = git.merge_plan(link,folder)[0]
    if command == "/方案":
        changes = _changes(link, stats, 12000).replace(chr(96)*3, "ʼʼʼ")
        if plan["tree"] != stats["tree"] or git.stats(link)["tree"] != stats["tree"]:
            raise ValueError("查看期间候选已变化，请重新核对。")
        item["reviewed"] = plan["snapshot"] if plan["canApply"] else None
        persist()
        status = ("检查后可发送 /采纳 "+tail+"，仍需确认。" if plan["canApply"] else plan["reason"])
        return f"**方案 {tail}**　{details}\n\n"+chr(96)*3+"diff\n"+changes+"\n"+chr(96)*3+"\n\n"+status
    if not plan["canApply"]:
        raise ValueError(plan["reason"])
    if item.get("reviewed")!=plan["snapshot"] or plan["tree"]!=item["tree"]:
        raise ValueError("尚未核对当前版本。请先发送 /方案 "+tail+" 查看最新差异。")
    if not provider.ask(f"将方案 {tail} 提交并合入当前本地分支 {_safe(plan['targetBranch'])}？\n"
                        f"{provider.cwd}\n{details}\n不推送，保留所有候选工作树。"):
        return "未采纳方案，主项目保持原样。"
    result = git.apply_winner(link,folder,"采纳本地助手候选方案 "+tail,[],plan["snapshot"])
    return f"已在本地合入方案 {tail}，提交 {result['commitHash']}，共 {result['changedFiles']} 个文件。未推送。"


def _recommend(raw, items):
    try:
        data=json.loads(re.sub(r"^\x60{3}(?:json)?\s*|\s*\x60{3}$","",raw.strip()))
        keys=[item["id"] for item in items]
        scores=data["scores"]
        if (not isinstance(scores,list) or len(scores)!=len(keys) or {s["chatID"] for s in scores}!=set(keys)
                or not all(type(s["score"]) is int and 0<=s["score"]<=100 for s in scores)
                or data["recommendedChatID"] not in keys or not isinstance(data["reason"],str)):
            raise ValueError
        n=keys.index(data["recommendedChatID"])+1
        return "独立评审建议方案 "+str(n)+"。"+_safe(data["reason"])
    except (TypeError,ValueError,KeyError):
        return "未能核实评审意见，请对照改动自行选择。"


def arena(provider, query, save, read):
    command, *rest = query.strip().split(maxsplit=1)
    tail=rest[0].strip() if rest else ""
    root=provider.state/"git-candidates"/(provider.chat_id or provider.session)
    root.mkdir(exist_ok=True,parents=True,mode=0o700)
    folder=root/"worktrees"
    file=root/"candidates.json"
    usage={"inputTokens":0,"outputTokens":0}
    def run(data):
        text,_,cost=provider.dispatch(data,"off",arena=True)
        for key in usage:
            usage[key]+=cost.get(key,0)
        return text
    with (root/"lock").open("a") as lease:
        try:
            fcntl.flock(lease,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError as exc:
            raise ValueError("本聊天正在处理另一组 Git 方案。") from exc
        registry=read(file,{})
        def persist():
            save(file,registry)
        if command!="/竞技场":
            return _existing(provider,command,tail,registry,folder,persist),[],usage
        if not tail:
            raise ValueError("请在 /竞技场 后写下要实现的改动。")
        info=git.inspect_repo(provider.cwd)
        if str(provider.cwd)!=info["repository"]:
            raise ValueError("请在 Git 仓库根目录的项目聊天中使用竞技场。")
        base=provider.build_request(tail,"off")
        original=base["settings"]
        people=base.get("group",{}).get("members") or [
            dict(name="简洁方案",role="优先保证最小改动，处理目标中的主要问题。",settings=original),
            dict(name="稳健方案",role="关注边界条件和兼容性，补充必要的测试。",settings=original)]
        names=[person["name"] for person in people]
        if not 2<=len(names)<=6:
            raise ValueError("请使用 2 至 6 名成员。")
        notice="上一批目录和分支会保留，/方案 将显示新一批。\n" if registry else ""
        if not provider.ask(f"允许在 {provider.cwd} 从提交 {info['base'][:10]} 创建 {len(names)} 个独立 Git 工作树及分支？\n"
                            +"、".join(names)+"\n仅在候选中改文件，不带入未提交的改动，不执行命令或合入。\n"
                            +notice+tail[:360]):
            return "未创建 Git 工作树。",[],usage
        links=git.create(info,folder,names)
        items=[dict(id=str(uuid.uuid4()),name=name,link=link) for name,link in zip(names,links)]
        registry=dict(workspace=str(provider.cwd),items=items)
        persist()
        candidates=[]
        titles=[name+" · 独立实现" for name in names]+["对照改动并独立评审"]
        def progress(i):
            provider.emit("plan",entries=[dict(content=t,priority="medium",status=(
                "completed" if j<i else "in_progress" if j==i else "pending")) for j,t in enumerate(titles)])
        for i,(member,item) in enumerate(zip(people,items)):
            if provider.aborted.is_set():return "",[],usage
            progress(i)
            link=item["link"]
            task={k:v for k,v in base.items() if k not in ("group","history","groupHistory","context")}
            task.update(workspace=link["path"],gitWorkspace=link,arenaContender=True,studioScope="arena",
                        settings={**member["settings"],"tools":"inherit","provider":"local"},
                        checkpointID=str(uuid.uuid4()),studioInstructions=base["studioInstructions"]+"\n"+member["role"])
            try:
                text=run(task)
                if provider.aborted.is_set():return "",[],usage
                _,stats=_details(link)
                diff=_changes(link,stats,3500)
                if git.stats(link)["tree"]!=stats["tree"]:continue
                item["tree"]=stats["tree"]
                persist()
                candidates.append(dict(chatID=item["id"],summary=text[:1200],diff=diff,
                                      changedFiles=stats["changedFiles"],testEvidence="未运行测试"))
            except (ValueError,OSError):
                continue
        if provider.aborted.is_set():return "",[],usage
        progress(len(people))
        advice="有候选未完成或没有产生改动，本次不自动推荐。"
        if len(candidates)==len(people) and all(c["changedFiles"] for c in candidates):
            try:
                raw=run(dict(op="arenaJudge",settings=original,localOnly=True,allowCloud=False,
                             prompt=json.dumps(dict(task=tail[:4000],contenders=candidates),ensure_ascii=False)))
                advice=_recommend(raw,items)
            except (ValueError,OSError):
                advice="未取得评审意见，请手动对照两个方案。"
        progress(len(titles))
        return _display(registry)+"\n\n"+advice+"\n\n尚未执行测试或合入。输入 /方案 1 核对差异。",[],usage
