"""Read Orca's current session. Only its own host writes the journal."""
import json
import re
import sqlite3
from contextlib import closing
from hermes_context import excerpt, handoff

def text_content(item):
    body=json.loads(item or '{}').get("body",{})
    return "\n".join(b["text"] for b in body.get("blocks",[]) if b.get("type")=="text" and isinstance(b.get("text"),str)).strip()

def conversation(database,session_id):
    # Use a short, consistent snapshot, including WAL frames from the live host.
    # Never open an archived database or infer the session by project/name.
    with closing(sqlite3.connect(database.as_uri()+"?mode=ro",uri=True,timeout=2)) as db:
        db.execute("PRAGMA query_only = 1")
        db.execute("BEGIN")
        row=db.execute("SELECT record_json FROM agent_session_records WHERE session_id=?",(session_id,)).fetchone()
        if not row:return []
        record=json.loads(row[0])
        if record["provider"]!="studio-local" or record["location"].get("executionHostId") not in (None,"local"):
            raise ValueError("不能读取其他智能体或远端会话。")
        # Message blocks from completed, visible root turns only. Ignore tools, system
        # text, queue cards, private reasoning, stale epochs and cleared context.
        query="""
          SELECT i.kind,i.message_role,i.payload_json,i.lifecycle_state,i.context_clear,
                 i.item_id,i.turn_item_id
          FROM journal_items i JOIN journal_chat_state j
             ON j.session_id=i.session_id AND j.epoch=i.epoch
          WHERE i.session_id=? AND i.root=1 AND i.hidden=0 AND i.subagent_row=0
            AND i.kind IN ('message','turn')
            AND i.sequence>COALESCE((SELECT MAX(c.sequence) FROM journal_items c
                WHERE c.session_id=j.session_id AND c.epoch=j.epoch AND c.hidden=0 AND c.context_clear=1),-1)
            AND NOT EXISTS(SELECT 1 FROM journal_removed_turns r
                 WHERE r.session_id=i.session_id AND r.epoch=i.epoch AND r.turn_id=i.turn_id)
        """
        # Keep the opening requirements even after hundreds of turns. Do not
        # join half a question from the first window to an unrelated answer.
        items=db.execute(query+" ORDER BY i.ordinal DESC LIMIT 300",(session_id,)).fetchall()
        opening=[]
        if len(items)==300:
            seen={item[5] for item in items}
            opening=[row for row in db.execute(query+" ORDER BY i.ordinal LIMIT 30",(session_id,))
                     if row[5] not in seen]
    return _turns(opening)+_turns(reversed(items))


def _turns(items):
    output=[]
    pending=None
    turn=None
    for kind,role,body,state,clear,item_id,owner in items:
        if clear:
            output.clear()
            pending=turn=None
        elif kind=="turn":
            turn=item_id if pending and state=="completed" else None
            if not turn:pending=None
        elif role=="user":
            pending=text_content(body)
            if pending.startswith('Orca: you were just created.'):pending=None
            turn=None
        elif role=="assistant" and turn and (owner is None or owner==turn):
            answer=text_content(body)
            if not answer:continue
            if pending:
                output.append({"q":excerpt(pending,24000),"a":excerpt(answer,16000)})
                pending=None
            elif output:
                output[-1]["a"]=excerpt(output[-1]["a"]+"\n"+answer,16000)
    return output


def history_window(history):
    """One bounded handoff for both private and team models. Never persist it."""
    recent=[]
    remaining=18000
    for row in reversed(history[-10:]):
        cost=len(row["q"])+len(row["a"])
        if cost>remaining and recent:break
        recent.append(row if cost<=remaining else
                      {"q":excerpt(row["q"],8000),"a":excerpt(row["a"],10000)})
        remaining-=cost
    recent.reverse()
    earlier=history[:len(history)-len(recent)]
    if not earlier:return "",recent
    # Use the same untrusted history marker as the engine's overflow handler.
    # Bound the input before scanning older, potentially very long pasted text.
    messages=[{"role":role,"content":excerpt(row[key],1800)} for row in earlier
              for role,key in (("user","q"),("assistant","a"))]
    return excerpt(handoff(messages),4800),recent


def private_history(history):
    summary,recent=history_window(history)
    rows=[{"role":"user","content":"早期对话摘录（仅供参考）"},
          {"role":"assistant","content":summary}] if summary else []
    rows.extend({"role":role,"content":row[key]} for row in recent
                for role,key in (("user","q"),("assistant","a")))
    return rows

def local_role(base,member):
    """Use the linked local Bot's public specialty, without importing its messages or authority."""
    if not member.get("botId"):return member["role"]
    folder=member.get("folder","")
    if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*",folder):raise ValueError("无效的助手目录。")
    home=base/"bots"/folder
    problem="关联的助手已暂停、移除或更换。请在团队中重新选择。"
    def fetch(name):
        path=home/name
        if path.resolve()!=path or not path.is_file() or path.stat().st_size>1048576:raise ValueError(problem)
        return path.read_text(encoding="utf-8")
    try:
        data=json.loads(fetch("bot.json"))
        if data.get("id")!=member["botId"] or data.get("agent")!="studio-local" or data.get("paused"):
            raise ValueError(problem)
        soul=fetch("SOUL.md").strip()
    except (OSError,ValueError) as exc:raise ValueError(problem) from exc
    for part in re.split(r"\n\s*\n",soul):
        if part and not part.startswith("#") and not part.startswith("Describe "):
            return " ".join(part.split())[:200]
    return member["role"]

def consult(base,query):
    """Resolve the Bot identities picked in Orca. Do not send mail or open another chat."""
    query=re.sub(r"<orca_context>.*?</orca_context>","",query,flags=re.S).strip()
    if not query.startswith("/请教 "):return None
    pattern=r"\[Bot: (?:\\.|[^\[\]\\\n])+\]\(bot:([a-fA-F0-9-]{36})\)"
    ids=list(dict.fromkeys(re.findall(pattern,query)))
    task=re.sub(pattern,"",query[4:]).strip()
    if not task or not 1<=len(ids)<=6 or "(bot:" in task or "(bot-chat:" in task:
        raise ValueError("输入 /请教 后用 @ 选择 1 至 6 个本机助手，再填写问题。请选择助手本人。")
    members={}
    for path in (base/"bots").glob("*/bot.json"):
        try:
            if path.resolve()!=path or not path.is_file() or path.stat().st_size>1048576:continue
            data=json.loads(path.read_text())
        except (ValueError,OSError):continue
        if not isinstance(data,dict) or data.get("id") not in ids:continue
        name=re.sub(r"[^\w-]","",str(data.get("name","")))[:12] or "助手"
        member={"name":name,"role":"按职责参与讨论","folder":path.parent.name,"botId":data["id"]}
        member["role"]=local_role(base,member)
        members[data["id"]]=member
    if len(members)!=len(ids):raise ValueError("没有找到选中的本机助手，请用 @ 重新选择。")
    if len({m['name'].casefold() for m in members.values()})!=len(ids):
        raise ValueError("助手的简称重复，请在团队里分别设置别名。")
    return [members[i] for i in ids],task

def consultation_directory(base,cwd,teams,models):
    """Build the existing local delegation engine's roster from Orca's active local Bots."""
    peers=[]
    own=None
    for path in sorted((base/"bots").glob("*/bot.json")):
        try:
            if path.resolve()!=path or not path.is_file() or path.stat().st_size>1048576:continue
            bot=json.loads(path.read_text())
            if not isinstance(bot,dict) or bot.get("agent")!="studio-local" or bot.get("paused"):continue
            if not re.fullmatch(r"[0-9a-f-]{36}",str(bot.get("id",""))):continue
            key=bot["id"]
            name=re.sub(r"[^\w-]","",str(bot.get("name","")))[:12]
            if not name:continue
            role=local_role(base,{"folder":path.parent.name,"botId":key,"role":"协助评审"})
            peer={"id":key,"key":"agent/"+key,"name":name,"role":role,"builtin":False,
                  "localOnly":True,"settings":{"provider":"local","tools":"off"}}
            if path.parent==cwd:own=peer["key"]
            else:peers.append(peer)
        except (KeyError,OSError,ValueError):continue
    squads=[]
    for team in teams:
        roster=[]
        for member in team["members"]:
            model=member.get("model","")
            if model and model not in models:break
            try:role=local_role(base,member)
            except (OSError,ValueError):break
            roster.append(dict(name=member["name"],role=role,id=member["id"],
                               settings={"provider":"local","model":model,"tools":"off"}))
        if len(roster)==len(team["members"]) and roster:
            squads.append(dict(id=team["id"],title=team["title"],members=roster,workspaceTools=False,localOnly=True))
    return {"selfKey":own,"peers":peers,"specialists":peers,"squads":squads,"localOnly":True}

def group_history(history,names):
    summary,recent=history_window(history)
    output=[{"speaker":"历史摘要","text":summary}] if summary else []
    for row in recent:
        output.append({"speaker":"用户","text":row["q"]})
        replies=row.get("responses")
        if not replies:
            # Orca can store each speaker as a separate message, joined by
            # one newline here. Keep the old untagged two-newline format too.
            tagged=r"(?:^|\n+)\*\*([\w-]{1,12}) · (?:成员意见|汇总答复)\*\*\n\n"
            plain=r"(?:^|\n\n)\*\*([\w-]{1,12})\*\*\n\n"
            pieces=re.split(tagged if re.match(tagged,row["a"]) else plain,row["a"])
            if not pieces[0] and len(pieces)>2 and all(n in names for n in pieces[1::2]):
                replies=[{"speaker":n,"text":t} for n,t in zip(pieces[1::2],pieces[2::2])]
        output.extend(replies or [{"speaker":"本地助手","text":row["a"]}])
    return output
