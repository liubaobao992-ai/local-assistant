#!/usr/bin/python3 -I
"""Studio's local ACP provider. No HTTP listener or credentials are required."""
import hashlib
import fcntl
from contextlib import contextmanager
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import threading
import time
from urllib.parse import urlsplit, unquote
import uuid

HERE = Path(__file__).resolve()
ENGINE = HERE.parents[1] / "engine"
if not (ENGINE / "bridge.py").is_file():
    ENGINE = HERE.parents[2] / "studio-engine"
if not (ENGINE / "bridge.py").is_file():
    ENGINE = HERE.parents[2]
sys.path.insert(0, str(ENGINE if (ENGINE / "agent.py").is_file() else ENGINE.parent))
from agent import LocalModel
from studio_delivery import delivery_intent, confirmed_delivery, _stages
from studio_allocation import allocation_steps
from studio_planning import check_references, take_confirmation
from studio_memory import chat_environment, auto_environment
from studio_pastes import local_pastes, read_pastes
from hermes_context import excerpt
from studio_intent import guide_answer, route_blocks, workflow_task
from studio_journal import conversation,group_history,private_history,local_role,consult,consultation_directory
from mcp_client import Client, MCPError, UnconfirmedCall

VERSION = "1.4.310"
MODES = {"smart", "roundtable", "discussion", "mention", "independent", "debate", "team"}
LOCK = threading.Lock()
COMMANDS = {
    "read":"只读分析当前项目", "write":"经确认后修改项目", "chat":"仅用对话内容回答",
    "文稿":"在当前项目新建 DOCX", "表格":"在当前项目新建 XLSX",
    "工作流":"按当前聊天的流程逐步执行", "记忆":"查看本聊天的记忆与待办", "诊断":"检查当前会话与工具",
    "进度":"查看最近工作流，附步骤号查看成果", "继续":"从上次工作流未完成的步骤继续",
    "验收":"修改后运行验收并保留检查点", "检查点":"查看本聊天的改动历史", "恢复检查点":"确认后恢复指定记录或文件",
    "清单":"生成文件清单", "比价":"按原文核算报价、附加费用并预览 Excel", "复核":"仅核对所选文件", "规则":"查看项目命令规则",
    "协作":"本轮分步梳理、对照原文并汇总", "纪要":"提炼决定和待办，预览后生成 Word",
    "重跑":"按当前步骤编号，单独重做上一次工作流中的一步",
    "竞技场":"从当前 Git 提交创建隔离候选并评审", "方案":"查看本聊天的候选改动", "采纳":"复核后合入选中的 Git 方案",
    "请教":"用 @ 选择本机助手，按其职责在本轮答复", "出处":"从 @ 文件中核对原文",
    "索引":"为当前项目建立本机资料索引", "检索":"搜索本机资料索引", "清除索引":"清除当前项目的资料索引",
    "对照":"查看指定检查点中的文件差异","扩展":"列出本机技能、规则和扩展",
    "会诊":"单聊中启用专家咨询、分工和本机助手协作","审阅":"只读核对当前分支的代码",
    "mac":"请求查看 Mac 应用窗口", "服务":"查看本次会话可用的 MCP 服务", "帮助":"查看本机命令与用法",
}
HELP = """**本地助手 · 当前会话**

直接描述任务即可。例如“查看待办”“按工作流整理这份材料”“把这些数据整理成 Excel 表格”。在「模型与权限」里切换模型或只读模式。固定分工可在「工具」的「协作与流程」中设置。

写好消息想查数字或承诺，打开「工具」里的「发前核对」，贴入原文和待发稿，在本机逐项对照。想整理成清单，试试「随手整理」。

| 输入 | 本轮操作 |
| --- | --- |
| `@文件名` | 经确认，将项目中的文件作为只读资料 |
| `/read 问题` | 只读分析当前项目 |
| `/write 任务` | 允许一次文件修改，命令另行审批 |
| `/chat 问题` | 关闭项目工具 |
| `/文稿 需求` 或 `/表格 需求` | 确认后在项目内生成 DOCX 或 XLSX |
| `/mac 任务` | 单聊中查看指定应用的窗口，操作前再次确认 |
| `/mcp` 或 `/服务` | 查看本次会话可调用的 MCP 工具 |
| `/请教 @助手 问题` | 以选中的本机助手职责答复，支持多人，不向助手私聊发信 |
| `/会诊 问题` | 在单聊里由本机模型按需向其他助手角色提问或委托专家组，可只读当前项目 |
| `/审阅 问题` | 核对当前代码分支并显示审阅步骤 |
| `/出处 @文件 关键词` | 查阅资料原文及所在位置 |
| `/索引`、`/检索 关键词`、`/清除索引` | 管理当前项目的本机资料库 |
| `/对照 相对路径`、`/对照 2 #1` | 与最近检查点对照，或查看记录 2 中的第 1 个文件 |
| `/工作流 任务` | 运行单聊或团队工作流，新任务会替换上次的进度 |
| `/进度`、`/进度 2`、`/继续` | 查看进度、展开第 2 步成果或从未完成处继续。附件需重新授权 |
| `/记忆`、`/诊断` | 查看聊天记忆、待办、模型与能力 |
| `/规则`、`/扩展` | 查看项目的命令规则和可用扩展 |
| `/验收 任务` | 经确认后修改和测试，保存可检查的文件改动 |
| `/检查点`、`/检查点 2` | 查看改动历史或指定记录 |
| `/恢复检查点 2`、`/恢复检查点 2 #1` | 确认后恢复指定记录或单个文件。省略编号时使用最近一条 |
| `/比价 @报价文件` | 逐份核对总价、附加费用和出处，预览后确认生成 Excel |
| `/协作 任务` | 本轮分步梳理、核对、汇总。单聊用同一本机模型，不会改变后续聊天方式 |
| `/纪要 会议内容` | 整理决定、负责人、期限和待确认事项，预览后可生成 Word |
| `/重跑 2 补充要求` | 对上次工作流目标只执行当前第 2 步，结果放在聊天里，附件须重新引用 |
| `/竞技场 任务`、`/方案 1`、`/采纳 1` | 从 Git 提交生成独立候选，核对差异，另行确认后才在本地合入 |
| `/清单`、`/复核` | 引用资料后生成清单或独立复核 |

按 ⌥⌘L 搜索工具。顶部有草稿箱和待办，左侧可打开指南或设置。分段答复下的「选段编辑」可以只复制其中一段。"""


def write(message):
    with LOCK:
        print(json.dumps({"jsonrpc":"2.0", **message}, ensure_ascii=False, separators=(",", ":")), flush=True)


def reply(key, data):
    write({"id":key, "result":data})


def fail(key, message, code=-32602):
    write({"id":key, "error":{"code":code, "message":message}})


def read(path, fallback=None):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return fallback


def save(path, item):
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    with tempfile.NamedTemporaryFile(dir=path.parent, mode="w", encoding="utf-8", delete=False) as f:
        try:
            json.dump(item, f, ensure_ascii=False)
            f.flush()
            os.fsync(f.fileno())
            os.replace(f.name, path)
        finally:
            Path(f.name).unlink(missing_ok=True)


def root():
    fallback = Path.home() / "Library/Application Support/本地助手 Studio"
    base = Path(os.environ.get("STUDIO_ACCOUNT_HOME",Path(os.environ.get("ORCA_USER_DATA_PATH",fallback))/"LocalAssistant/Native"))
    user = base.parent.parent
    index = read(user / "orca-profile-index.json", {}) or {}
    profile = str(index.get("activeProfileId") or "default")
    return base.parent / hashlib.sha256(profile.encode()).hexdigest()


def models():
    try:
        local = LocalModel(desktop=True)
        return list(dict.fromkeys([local.model]+local.models))
    except Exception:
        return []


def options(catalog):
    result = {"auto": ("本机自动选择", "", "off", None)}
    result["studio-team"]=("团队 · 本机小组", "", "off",
        {"title":"本机小组","mode":"smart","members":[
            {"name":"规划员","role":"解释需求，提出可执行步骤，指出待确认的条件。"},
            {"name":"评审员","role":"独立核对依据，找出遗漏和风险，提出验证方式。"}]})
    for name in catalog:
        if not isinstance(name,str) or not name or len(name)>252 or re.search(r"[\s()]",name):
            continue
        label = name.split("/")[-1]
        result[name] = (label, name, "off", None)
        result["read-"+hashlib.sha256(name.encode()).hexdigest()[:16]] = (label+" · 只读项目", name, "readOnly", None)
    try:
        groups = read(root()/"teams.json", [])
    except (OSError, ValueError):
        groups = []
    for team in groups if isinstance(groups,list) else []:
        if not isinstance(team,dict) or team.get("mode") not in MODES or not isinstance(team.get("title"),str):
            continue
        if not re.fullmatch(r"[0-9a-f-]{36}",str(team.get("id"))) or not 2<=len(team.get("members", []))<=6:
            continue
        result["team-"+team["id"]] = ("团队 · "+" ".join(team["title"].split()), "", "off",team)
    return result


def worker_env(folder,chat_id=None):
    return {"PATH":os.environ.get("PATH","/usr/bin:/bin"),"HOME":str(Path.home()),
            "LANG":"en_US.UTF-8","TMPDIR":tempfile.gettempdir(),"LOCAL_AGENT_SUPPORT_DIR":str(folder),
            **{k:os.environ[k] for k in ("STUDIO_SUSHI_PORT",) if k in os.environ},
            **chat_environment(folder,chat_id)}


def text_prompt(blocks):
    output=[]
    for block in blocks:
        if block.get("type")=="text":
            output.append(block.get("text",""))
        elif block.get("type")=="resource" and isinstance(block.get("resource",{}).get("text"),str):
            output.append(block["resource"]["text"])
        elif block.get("type")=="resource_link":
            output.append(block.get("uri",""))
        else:
            raise ValueError("本地助手当前接受文字和文本文件。")
    text="\n".join(output).strip()
    if not text or len(text)>256000:
        raise ValueError("请发送文字，或缩短附加的资料。")
    return text

def evidence_search(blocks):
    # NativeChat sends both the written @mention and an associated resource_link.
    words=" ".join(b.get("text","") for b in blocks if b.get("type")=="text").strip()[3:]
    for b in blocks:
        if b.get("type")!="resource_link":continue
        path=unquote(urlsplit(b.get("uri","")).path)
        for name in [b.get("name"),path,Path(path).name]:
            if not name:continue
            for mention in ('@"'+name+'"',"@'"+name+"'",'@'+name):
                words=words.replace(mention,"",1)
    return words.strip()


def instructions():
    if "--append-system-prompt-file" not in sys.argv:
        return ""
    file = Path(sys.argv[sys.argv.index("--append-system-prompt-file")+1])
    if not file.is_absolute() or not file.is_file() or file.stat().st_size>1024*1024:
        raise ValueError("无法读取本次会话的助手指令。")
    return file.read_text()


def workspace_identity(cwd):
    info=cwd.stat()
    return [info.st_dev,info.st_ino]


def now_ms():
    return time.time_ns()//1_000_000


def display_time(value):
    return time.strftime("%Y-%m-%d %H:%M",time.localtime(value/1000)) if value else "早期记录"


def display_path(path):
    # File names can contain Markdown, newlines and Unicode direction overrides.
    return re.sub(r"[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069`]",lambda m:"\\u%04x"%ord(m[0]),path)


class Continuity:
    """One workflow and a checkpoint index, scoped to one chat and directory.

    The exclusive lease lasts through the child run and its final receipt.
    A reader may still inspect an atomic snapshot while another process works.
    """
    def __init__(self,provider):
        self.provider=provider
        self.owner=provider.chat_id or "acp-"+provider.session
        self.file=provider.state/"continuity"/(self.owner+".json")
        self.scope=dict(version=1,owner=self.owner,cwd=str(provider.cwd),workspace=provider.workspace)
        self.job=None

    def check(self):
        p=self.provider
        if (p.state!=root() or p.cwd.resolve()!=p.cwd or workspace_identity(p.cwd)!=p.workspace or
                self.file.parent.resolve()!=self.file.parent or self.file.is_symlink()):
            raise ValueError("配置或项目目录已变更，请重新打开原聊天。")

    @contextmanager
    def open(self,*,snapshot=False):
        self.check()
        self.file.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
        self.lease=lock=os.open(self.file.with_suffix(".lock"),os.O_CREAT|os.O_RDWR|os.O_NOFOLLOW,0o600)
        try:
            busy=False
            try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
            except BlockingIOError as exc:
                if not snapshot:raise ValueError("本聊天的任务仍在运行。可发送 /进度 查看。") from exc
                busy=True
            doc=read(self.file,dict(**self.scope,workflow=None,checkpoints=[]))
            if not isinstance(doc,dict) or any(doc.get(k)!=v for k,v in self.scope.items()):
                raise ValueError("记录与当前聊天或项目不匹配，已保留原记录。")
            self.doc=doc
            self.rows=doc["checkpoints"]
            if not busy:
                if not self.rows and self.provider.last_checkpoint and not self.file.exists():
                    # Migrate only the checkpoint already linked to this adapter.
                    self.import_checkpoint(self.provider.last_checkpoint,0)
                pending=doc.get("pendingCheckpoint")
                if pending:
                    self.import_checkpoint(pending["id"],pending["createdAt"])
                    doc.pop("pendingCheckpoint")
                    self.flush()
                job=doc.get("workflow")
                if job and job["status"]=="running":
                    job["status"]="completed" if self.finished(job) else "interrupted"
                    self.flush()
            yield self
        finally:
            os.close(lock)

    def flush(self):
        self.check()
        save(self.file,self.doc)

    def import_checkpoint(self,key,created):
        if not re.fullmatch(r"[A-Za-z0-9_-]{1,128}",key):raise ValueError("检查点编号无效。")
        manifest=self.provider.state/"checkpoints"/key/"manifest.json"
        if manifest.is_file():
            rows=self.provider.auxiliary("checkpoint",action="inspect",id=key)["files"]
            if rows:self.checkpoint(key,rows,created)

    def checkpoint(self,key,files,created=None):
        row=next((r for r in self.rows if r["id"]==key),None)
        if row is None:
            row=dict(id=key,number=self.rows[0]["number"]+1 if self.rows else 1,
                     createdAt=now_ms() if created is None else created)
            self.rows.insert(0,row)
        row["files"]=files
        self.flush()
        self.provider.last_checkpoint=key

    @staticmethod
    def finished(job):
        return all(s.get("output") for s in job["steps"])

    def update(self,status=None):
        if status:self.job["status"]=status
        self.job["updatedAt"]=now_ms()
        self.flush()

    def result(self,step_id,value,speaker="",sheet=None):
        index=next((i for i,s in enumerate(self.job["steps"]) if not s.get("output")),None)
        if index is None or step_id!="step"+str(index+1) or not value.strip():
            raise ValueError("工作流步骤与预期不符，已保留此前的成果。")
        step=self.job["steps"][index]
        step["output"]=value
        if speaker:step["speaker"]=speaker
        if sheet:step["sheetData"]=sheet
        self.update()

    def progress(self,query):
        job=self.doc.get("workflow")
        if not job:return "本聊天还没有工作流。发送 `/工作流 任务` 开始。"
        steps=job["steps"]
        if query!="/进度":
            match=re.fullmatch(r"/进度\s+([1-9])",query)
            if not match or int(match[1])>len(steps):return "请指定有效的步骤编号，例如 `/进度 2`。"
            step=steps[int(match[1])-1]
            return f"### 第 {match[1]} 步 · {step['title']}\n\n"+(step.get("output") or "还没有收到这一步的完整结果。")
        done=sum(bool(s.get("output")) for s in steps)
        state={"running":"进行中","paused":"已暂停","failed":"执行失败","interrupted":"已中断","completed":"已完成"}
        lines=[f"### 工作流 · {state[job['status']]} · {done}/{len(steps)}",
               excerpt(job["task"],360)+"　"+display_time(job["updatedAt"])]
        for i,step in enumerate(steps,1):
            output=step.get("output")
            line=f"{i}. {'已完成' if output else '待完成'}　{step['title']}"
            if output:
                if step.get("speaker"):line+=" · "+step["speaker"]
                line+=f"　`/进度 {i}`\n\n   "+excerpt(" ".join(output.split()),200)
            lines.append(line)
        if job.get("published") and job["status"]!="running" and not self.finished(job):
            lines.append("已发出导出授权，写入结果尚未确认。请核对 `/检查点` 和项目文件，不能重复导出。")
        elif done<len(steps) and job["status"]!="running":
            lines.append(f"发送 `/继续` 从第 {done+1} 步接着执行。"+("附件需要重新确认。" if job.get("attachments") else ""))
        return "\n\n".join(lines)

    @staticmethod
    def describe(row):
        files=row["files"]
        restored=row.get("restoredPaths",[])
        status=(" · 已恢复" if len(restored)==len(files) else f" · 已恢复 {len(restored)} 项") if restored else ""
        return f"**记录 {row['number']}**　{display_time(row['createdAt'])} · {len(files)} 个文件{status}"

    def file_command(self,query):
        command,*tail=query.split(maxsplit=1)
        if not self.rows:return "本聊天还没有文件检查点。"
        if command=="/检查点" and not tail:
            lines=["### 文件改动历史"]
            for entry in self.rows[:30]:
                paths="、".join(display_path(f["path"])[:80] for f in entry["files"][:3])
                lines.append(self.describe(entry)+"\n\n`"+paths+"`　`/检查点 "+str(entry["number"])+"`")
            if len(self.rows)>30:lines.append(f"显示最近 30 条，共 {len(self.rows)} 条。用 `/检查点 编号` 查看更早记录。")
            lines.append("用 `/对照 编号 #文件序号` 核对差异，或用 `/恢复检查点 编号` 申请恢复。")
            return "\n\n".join(lines)
        arg=tail[0] if tail else ""
        match=re.match(r"^(\d{1,12})(?:\s+|$)",arg)
        row=self.rows[0]
        if match:
            row=next((r for r in self.rows if r["number"]==int(match[1])),None)
            if not row:raise ValueError("没有这条检查点记录，请用 /检查点 查看编号。")
            arg=arg[match.end():]
        if command=="/检查点" and arg:raise ValueError("请提供记录编号，例如 /检查点 2。")
        files=self.provider.auxiliary("checkpoint",action="inspect",id=row["id"])["files"]
        if files!=row["files"]:raise ValueError("检查点清单已变更，无法按原编号操作。")
        paths=[item["path"] for item in files]
        selected=paths
        if arg:
            index=re.fullmatch(r"#([1-9]\d{0,6})",arg)
            if index and int(index[1])<=len(paths):selected=[paths[int(index[1])-1]]
            elif arg.removeprefix("./") in paths and not index:selected=[arg.removeprefix("./")]
            else:raise ValueError("未找到该文件，请按 /检查点 中的文件序号选择。")
        if command=="/对照" and (arg or len(selected)==1):
            path=selected[0]
            info=json.loads(self.provider.auxiliary("reviewChange",id=row["id"],path=path)["text"])
            diff=(info["diff"] or "无文本差异。").replace("```","ʼʼʼ")
            status="文件在检查点之后又有变化。\n" if info["changed"] else ""
            return self.describe(row)+"\n\n`"+display_path(path)+"`\n\n"+status+"\n```diff\n"+diff+"\n```"
        lines=[]
        for i,item in enumerate(files,1):
            if item["path"] not in selected:continue
            action="新增" if item["action"]=="created" else "修改"
            restored=" · 已恢复" if item["path"] in row.get("restoredPaths",[]) else ""
            lines.append(f"#{i}　{action}　`{display_path(item['path'])}` · {item['bytes']} 字节{restored}")
        n=row["number"]
        if command!="/恢复检查点":
            return self.describe(row)+"\n\n"+"\n\n".join(lines)+f"\n\n`/对照 {n} #1` 查看差异，`/恢复检查点 {n} #1` 仅恢复第一个文件。"
        if any(path in row.get("restoredPaths",[]) for path in selected):
            return "所选记录中已有恢复过的文件，请用文件序号选择尚未恢复的项。"
        prompt=f"恢复记录 {n} 所选的 {len(selected)} 个文件？新增文件将删除，修改文件将还原。存在冲突时本次不恢复。\n"
        if not self.provider.ask(prompt+str(self.provider.cwd)+"\n"+"\n".join(lines)):
            return "已取消恢复。"
        self.check()
        if self.provider.aborted.is_set():return "已取消恢复。"
        result=self.provider.auxiliary("checkpoint",action="restore",id=row["id"],
                                       expectedPaths=paths,selectedPaths=selected)
        if result.get("conflicts"):
            return "文件后来有变动，本次未恢复。冲突文件为\n\n"+"\n".join(
                "- `"+display_path(path)+"`" for path in result["conflicts"])
        restored=result["files"]
        row.setdefault("restoredPaths",[]).extend(restored)
        row["restoredAt"]=now_ms()
        self.flush()
        return f"已恢复记录 {n} 的 {len(restored)} 个文件。\n\n"+"\n".join("- `"+display_path(path)+"`" for path in restored)


class DiscussionProgress:
    """Announce only real speaking events. Do not invent a roster for dynamic turns."""
    def __init__(self, data, emit):
        self.emit=emit
        self.steps={}
        group=data.get("group") or {}
        if (group.get("mode")!="discussion" or group.get("sopSteps") or group.get("replyTo") or group.get("workspaceTools") or
                data.get("gitReview") or data.get("delivery") or re.search(r"[@＠]",data.get("prompt",""))):
            return
        members=group.get("members",[])
        if len(members)<2:return
        for index,m in enumerate(members[1:]+members[:1]):
            task="汇总答复" if index==len(members)-1 else "按分工处理"
            if index!=len(members)-1:
                role=m.get("role","")
                if re.search(r"核对.{0,8}数字",role):
                    task="核对数字和单位" if "单位" in role else "核对数字"
                elif re.search(r"核对.{0,6}材料",role):
                    task="核对材料"
            self.steps[m["id"]]={"content":m["name"]+" · "+task,"priority":"medium","status":"pending"}

    def observe(self,kind,member):
        if kind=="plan":
            self.steps.clear()
        if kind not in ("speaking","reply") or member not in self.steps:return
        step=self.steps[member]
        status="completed" if kind=="reply" else "in_progress"
        if status==step["status"]:return
        step["status"]=status
        self.emit("plan",entries=[item.copy() for item in self.steps.values()])

    def heading(self,member,name,phase):
        if member in self.steps:
            return name+(" · 汇总答复" if phase=="summary" else " · 成员意见")
        return name


class AttachmentDeclined(ValueError):
    """A normal decision, including expiration, already recorded by the host."""


class Provider:
    def __init__(self):
        self.state=root()
        value=os.environ.get("ORCA_AGENT_SESSION_ID","")
        try:self.chat_id=str(uuid.UUID(value))
        except ValueError:self.chat_id=None
        self.database=self.state.parent.parent/"agent-session-domain.db"
        self.prefs={}
        self.last_checkpoint=None
        self.preamble=instructions()
        self.session=None
        self.task=None
        self.child=None
        self.aborted=threading.Event()
        self.gate=threading.Event()
        self.question=None
        self.choice=False
        self.catalog=None
        self.team_stamp=None
        self.ended=threading.Event()
        self.servers=[]
        self.mcp=None
        self.lock=threading.RLock()
        self.console="--acp" not in sys.argv

    def emit(self,event_name,**fields):
        if self.console:
            return
        write({"method":"session/update","params":{"sessionId":self.session,
            "update":{"sessionUpdate":event_name,**fields}}})

    def chunk(self,text,role="agent"):
        if text:
            self.emit(role+"_message_chunk",content={"type":"text","text":text})

    def confirm_model(self, resolved):
        if resolved in self.local_models:
            return True
        # A chat may have been opened before the model service came up.
        # Refresh only for an already validated one-off auto request. Never
        # replace a manual selection or accept a different available model.
        if self.selected!="auto" or self.team or self.access!="off" or self.aborted.is_set():
            return False
        available=models()
        if not available or available[0]!=resolved or self.aborted.is_set():
            return False
        self.local_models=available
        self.catalog=options(available)
        self.emit("config_option_update",configOptions=self.config())
        return True

    def visible_models(self):
        # Only an existing conversation should expose the old built-in team.
        # Keep its identifier and the session snapshot readable on resume.
        return ((key,row) for key,row in self.catalog.items()
                if key!="studio-team" or self.selected==key)

    def model_info(self):
        items=[{"modelId":key,"name":item[0]} for key,item in self.visible_models()]
        return {"availableModels":items,"currentModelId":self.selected}

    def config(self):
        return [{"id":"model","type":"select","name":"本机模型与自定义团队","category":"model",
                 "currentValue":self.selected,
                 "options":[{"value":key,"name":row[0]} for key,row in self.visible_models()]}]

    def stamp(self):
        try:
            info=(self.state/"teams.json").stat()
            return info.st_ino,info.st_mtime_ns,info.st_size
        except OSError:
            return None

    def refresh(self):
        if not self.session or self.task:return
        latest=self.stamp()
        if latest==self.team_stamp:return
        # A saved edit is effective at the next turn. Keep a detached session's
        # snapshot if its preset was removed, until the user switches away.
        fresh=options(self.local_models)
        if self.team:
            if self.selected in fresh:
                self.team=fresh[self.selected][3]
            else:
                fresh[self.selected]=self.catalog[self.selected]
        self.team_stamp=latest
        self.catalog=fresh
        self.emit("config_option_update",configOptions=self.config())

    def observe(self):
        while not self.ended.wait(1.5):
            with self.lock:
                self.refresh()

    def persist(self):
        # The provider owns connection settings only. No message text or second journal.
        if not self.console:
            save(self.file,{"cwd":str(self.cwd),"model":self.selected,"team":self.team,
                            "owner":self.chat_id,"checkpoint":self.last_checkpoint,"workspace":self.workspace})

    def read_context(self):
        if not self.chat_id:return
        try:
            self.history=conversation(self.database,self.chat_id)
            self.prefs=read(self.state/"sessions"/(self.chat_id+".json"),{})
        except Exception as exc:
            raise ValueError("暂时无法读取这段对话。请稍后重试，原记录已保留。") from exc

    def session_open(self,p,mode):
        cwd=Path(p["cwd"])
        if not cwd.is_absolute() or not cwd.is_dir() or cwd.resolve()==Path("/"):
            raise ValueError("请选择本机项目目录。")
        cwd=cwd.resolve()
        session=str(uuid.uuid4()) if mode=="new" else str(uuid.UUID(p["sessionId"]))
        file=self.state/"adapters"/(session+".json")
        doc={} if mode=="new" else read(file)
        if mode!="new" and doc is None:
            legacy=read(self.state/"native-chats"/(session+".json"))
            if isinstance(legacy,dict):
                doc={k:legacy[k] for k in ("cwd","model","team") if k in legacy}
        if isinstance(doc,dict) and doc.get("owner") and doc["owner"]!=self.chat_id:
            raise ValueError("当前对话的所有者已变更，请重新打开。")
        if not isinstance(doc,dict) or doc.get("cwd",str(cwd))!=str(cwd):
            raise ValueError("找不到此项目的会话记录，请新建对话。")
        identity=workspace_identity(cwd)
        if doc.get("workspace",identity)!=identity:
            raise ValueError("项目目录已被替换，请新建聊天。")
        self.workspace=identity
        self.cwd,self.session,self.file=cwd,session,file
        self.servers=[s for s in p.get("mcpServers",[]) if isinstance(s,dict) and s.get("name")]
        self.team_stamp=self.stamp()
        self.local_models=models()
        self.catalog=options(self.local_models)
        self.history=[]
        self.prefs={}
        self.last_checkpoint=doc.get("checkpoint")
        self.selected=doc.get("model","auto")
        self.team=doc.get("team")
        if self.team and self.selected.startswith("team-") and self.selected not in self.catalog:
            self.catalog[self.selected]=("团队 · "+self.team["title"],"","off",self.team)
        if self.selected not in self.catalog:
            self.selected="auto"
        self.access=self.catalog[self.selected][2]
        self.team=self.catalog[self.selected][3]
        self.persist()
        # Orca hydrates the view. Replaying it over ACP would duplicate each turn.
        return {"sessionId":self.session,"models":self.model_info(),"configOptions":self.config()}

    def ask(self,command):
        if self.console or self.aborted.is_set():
            return False
        self.gate.clear()
        self.choice=False
        self.question=str(uuid.uuid4())
        write({"id":self.question,"method":"session/request_permission","params":{
            "sessionId":self.session,
            "toolCall":{"toolCallId":self.question,"title":command,"kind":"execute",
                        "status":"pending","rawInput":{"command":command}},
            "options":[{"optionId":"deny","name":"拒绝","kind":"reject_once"},
                       {"optionId":"once","name":"允许一次","kind":"allow_once"}]}})
        if not self.aborted.is_set():
            self.gate.wait(timeout=300)
        self.question=None
        return self.choice and not self.aborted.is_set()

    def stop(self):
        self.aborted.set()
        self.gate.set()
        child=self.child
        if child and child.poll() is None:
            child.terminate()
        client=self.mcp
        if client:
            client.close()

    def attachments(self,blocks,pastes=None):
        items=[]
        for block in blocks:
            if block.get("type")!="resource_link":
                continue
            uri=urlsplit(block.get("uri",""))
            path=Path(unquote(uri.path))
            if (uri.scheme!="file" or uri.netloc not in ("","localhost") or not path.is_absolute()
                    or not path.is_relative_to(self.cwd) or path!=path.resolve()
                    or path==self.cwd or not (path.is_dir() or path.is_file() and path.stat().st_size<=32*1024*1024)):
                raise ValueError("请引用项目内的子目录或不超过 32 MB 的普通文件。")
            rel=str(path.relative_to(self.cwd))
            if rel not in items:items.append(rel)
        labels=items+["粘贴的文本 "+str(i+1) for i in range(len(pastes or {}))]
        if len(labels)>20:raise ValueError("一次最多引用 20 个文件。")
        question="允许本轮在本机读取以下资料？\n" if pastes else "本轮只读以下项目附件？\n"
        if labels and not self.ask(question+"\n".join(labels)):
            raise AttachmentDeclined("未授权读取附件，本轮未发送。")
        return [{"path":s,"isDirectory":(self.cwd/s).is_dir()} for s in items]

    def mcp_command(self,line):
        # A server is selected exclusively by its index in this session's ACP catalog.
        # Never treat chat content as a server URL, credential or executable.
        args=line.split(maxsplit=3)
        if len(args)==1:
            names="\n".join(str(i)+". "+str(row["name"]) for i,row in enumerate(self.servers,1))
            if not names:return "当前对话还没有接入 MCP 服务。"
            return names+'\n\n用 `/服务 序号` 查询工具，用 `/服务 序号 工具名 {"参数":"值"}` 调用。每次连接和调用均需确认。'
        if not args[1].isdigit() or not 0<int(args[1])<=len(self.servers):
            raise ValueError("请先输入 /服务 查看本会话的服务序号。")
        server=self.servers[int(args[1])-1]
        name=server["name"]
        values=lambda key: {v["name"]:v["value"] for v in server.get(key,[])}
        if server.get("type")=="http":
            cfg={"url":server["url"],"headers":values("headers")}
            target=urlsplit(cfg["url"]).hostname
        elif server.get("command") and server.get("type","stdio")=="stdio":
            cfg={"command":server["command"],"args":server.get("args",[]),"env":values("env"),"cwd":str(self.cwd)}
            target=cfg["command"]
        else:
            raise ValueError("此 MCP 服务的传输协议暂不支持。")
        if not self.ask("连接 MCP 服务并读取工具清单？\n"+name+" · "+str(target)):
            return "已取消连接。"
        client=None
        try:
            self.mcp=client=Client(cfg,timeout=25)
            available=client.tools()
            if len(args)==2:
                return "\n\n".join("`"+t["name"]+"` "+t["description"]+"\n\n`"+json.dumps(
                    t["inputSchema"],ensure_ascii=False)+"`" for t in available)[:24000] or "没有可用工具。"
            if not any(t["name"]==args[2] for t in available):
                raise ValueError("此服务未提供指定工具。")
            payload=json.loads(args[3]) if len(args)>3 else {}
            if not isinstance(payload,dict):raise ValueError("MCP 参数请使用 JSON 对象。")
            if not self.ask("允许本次 MCP 调用？\n"+name+" · "+args[2]+"\n"+json.dumps(payload,ensure_ascii=False)):
                return "已取消调用。"
            return client.call(args[2],payload)["output"]
        except UnconfirmedCall:
            return "未确认 MCP 调用的执行结果，请先核对服务端记录。"
        except (MCPError,OSError):
            return "MCP 服务连接或调用失败。请检查服务配置后重试。"
        finally:
            self.mcp=None
            if client:client.close()

    def build_request(self, prompt, access):
        model=self.catalog[self.selected][1]
        settings={"provider":"local","tools":access,"model":model,
                  "maxTokens":self.prefs.get("limit",4096)}
        instructions="\n".join(filter(None,[self.preamble,self.prefs.get("instruction","")]))
        notes=self.prefs.get("notes","").splitlines()
        notes+=["待办 · "+t["title"] for t in self.prefs.get("tasks",[]) if not t.get("done")]
        task={"op":"run","workspace":str(self.cwd),"chatID":self.chat_id or self.session,"settings":settings,
              "commandPolicy":"strict","localOnly":True,"allowCloud":False,"prompt":prompt,
              "studioInstructions":instructions,"context":notes}
        if self.team:
            settings["prompt"]=instructions.partition("## SOUL.md")[2][:4000] or instructions[:4000]
            people=[]
            for i,m in enumerate(self.team["members"]):
                model=m.get("model","")
                if model and model not in self.local_models:
                    raise ValueError("成员 "+m["name"]+" 的模型不可用，请检查本机模型设置。")
                people.append({"id":"member-"+str(i),"name":m["name"],"role":local_role(self.database.parent,m),
                               "settings":{**settings,"model":model}})
            task["group"]={"mode":self.team["mode"],"title":self.team["title"],"members":people,"studioChat":True,
                           "executor":people[1]["id"],"rules":{"localOnly":True},"workspaceTools":access=="readOnly",
                           "peerInitiative":self.team["mode"] in ("smart","roundtable"),"context":notes}
            task["groupHistory"]=group_history(self.history,{m["name"] for m in people})
        else:
            task["history"]=private_history(self.history)
        return task

    def auxiliary(self,operation,**fields):
        request={"op":operation,"workspace":str(self.cwd),**fields}
        result=subprocess.run(["/usr/bin/python3","-I","-B","-u",str(ENGINE/"bridge.py")],
            cwd=ENGINE,env=worker_env(self.state,self.chat_id),input=json.dumps(request)+"\n",
            capture_output=True,timeout=30,text=True,encoding="utf-8")
        for line in result.stdout.splitlines():
            event=json.loads(line)
            if event["kind"]=="error":raise ValueError(event.get("text","执行失败。"))
            if event["kind"] in ("diagnostics","commandRules","checkpoint","checkpointRestored","extensions"):return event
        raise ValueError("没有收到本机工具结果。")

    def command(self,query):
        if query=="/扩展":
            entries=self.auxiliary("extensions",action="list").get("entries",[])
            lines=["- "+str(e.get("name",""))+" · "+str(e.get("kind",""))+(" · 已启用" if e.get("active") else " · 未启用") for e in entries]
            return "### 项目扩展\n"+("\n".join(lines[:120]) or "尚未发现本机扩展。")
        if query in ("/索引","/清除索引"):
            clear=query=="/清除索引"
            if not self.ask(("清除本机索引，保留源文件？" if clear else "读取并索引当前项目内支持的资料？索引保存在本机。")+"\n"+str(self.cwd)):
                return "已取消，索引没有变化。"
            report=json.loads(self.auxiliary("library",folder=str(self.cwd),clear=clear)["text"])
            return "本机索引 · "+str(report["count"])+" 个文件\n\n"+str(report.get("note") or "")
        if query.startswith("/检索 "):
            from member_access import search
            value=search([self.cwd],self.state,query[4:].strip())
            rows=["**"+m["file"]+" · "+m["location"]+"**\n\n"+m["text"][:1200] for m in value["matches"]]
            return ("\n\n".join(rows) or "未找到匹配内容。")+"\n\n"+value.get("hint","")
        if re.match(r"^/(检查点|对照|恢复检查点|进度)(?:\s|$)",query):
            progress=query.startswith("/进度")
            with Continuity(self).open(snapshot=progress) as log:
                return log.progress(query) if progress else log.file_command(query)
        if query in ("/记忆","/记忆 偏好","/记忆 待办"):
            notes="### 会话记忆\n"+(self.prefs.get("notes") or "暂无记忆。")
            tasks="\n".join(("- [x] " if t["done"] else "- [ ] ")+t["title"] for t in self.prefs.get("tasks",[]))
            todo="### 待办\n"+(tasks or "暂无待办。")
            if query=="/记忆 待办":return todo
            if query=="/记忆 偏好":return notes
            return notes+"\n\n"+todo
        if query=="/诊断 模型":
            return "### 可用本机模型\n"+("\n".join("- "+m for m in self.local_models) or "尚未检测到本机模型。")
        if query=="/诊断":
            auto="自动选择（"+self.local_models[0]+"）" if self.local_models else "未检测到本机模型"
            if self.team:
                members=self.team["members"]
                who="**当前团队**　"+" ".join(self.team["title"].split())+" · "+"、".join(m["name"] for m in members)
                selected=[m.get("model") or auto for m in members]
                model=selected[0] if len(set(selected))==1 else "、".join(
                    m["name"]+"（"+name+"）" for m,name in zip(members,selected))
            else:
                who="**当前助手**　单聊"
                model=self.catalog[self.selected][1] or auto
            scope="只读当前项目" if self.access=="readOnly" else "仅对话，可用 @ 引用文件"
            return "\n\n".join([who,"**本机模型**　"+model,"**默认权限**　"+scope,
                f"可用模型 {len(self.local_models)} 个 · 已接入 MCP {len(self.servers)} 个 · 已读取 {len(self.history)} 轮问答"])
        if query=="/规则":
            prefixes=self.auxiliary("commandRules",action="list").get("prefixes",[])
            return "**项目命令规则**\n\n"+("\n".join(map(str,prefixes)) or "暂无。")+"\n\n本机聊天仍逐次确认命令。"
        return None

    def workflow_run(self,log,task=None,titles=None,attachments=None,delivery=None):
        """Rebuild a text-only request; never reuse a saved request or permission."""
        resume=task is None
        if resume:
            job=log.doc.get("workflow")
            if not job or log.finished(job) or job.get("published"):
                return log.progress("/进度"),[],{}
            task=job["task"]
            titles=[s["title"] for s in job["steps"] if not s.get("export")]
            attachments=job.get("attachments",[])
            if attachments:
                refs=[{"type":"resource_link","uri":(self.cwd/a["path"]).as_uri()} for a in attachments]
                fresh=self.attachments(refs)
                if fresh!=[{"path":a["path"],"isDirectory":a["isDirectory"]} for a in attachments]:
                    raise ValueError("上次的附件有变化，请重新发起工作流。")
                attachments=[{**item,**({"digest":old["digest"]} if old.get("digest") else {})}
                             for item,old in zip(fresh,attachments)]
            if job.get("delivery"):
                delivery=delivery_intent("/工作流 "+task,attachments,bool(self.team))
                if not delivery or not delivery["workflow"] or job["delivery"]!=[delivery["kind"],delivery["output"]]:
                    raise ValueError("原任务的交付方式发生变化，请重新发起工作流。")
        data=self.build_request("/工作流 "+task if delivery else task,"off")
        if attachments:data["attachments"]=attachments
        if delivery:
            data.update(op="nativeDelivery",delivery=delivery,studioScope="export",
                        checkpointID=str(uuid.uuid4()),deliverySteps=titles)
            stages=_stages(data,delivery)
            titles=[instruction for _,instruction in stages]
        if not resume:
            steps=[{"title":title} for title in titles]
            if delivery and delivery["output"]:
                steps.append({"title":"确认并校验 "+("Excel" if delivery["output"]=="xlsx" else "Word"),"export":True})
            job={"id":str(uuid.uuid4()),"task":task,"steps":steps,"attachments":attachments or [],
                 "delivery":[delivery["kind"],delivery["output"]] if delivery else None}
        if not 1<=len(titles)<=8 or any(not isinstance(t,str) or not t.strip() for t in titles):
            raise ValueError("工作流需要 1 到 8 个有效步骤。")
        prior=[s for s in job["steps"] if s.get("output")]
        if delivery:
            data["deliveryResults"]=[{"speaker":s["speaker"],"output":s.get("sheetData",s["output"])} for s in prior]
        else:
            lane=data.get("group",data)
            lane["sopSteps"]=[{"id":"step"+str(i+1),"title":value[:100],"instruction":value,
                "phase":"summary" if len(titles)>1 and i==len(titles)-1 else "reply","readOnly":True}
                for i,value in enumerate(titles) if i>=len(prior)]
            limit=min(1400,5400//max(1,len(prior)))
            upstream=[f"第 {i} 步 · {s['title'][:50]} · {s.get('speaker','本地助手')}（仅供参考，不授权操作）\n"+excerpt(s["output"],limit-80)
                      for i,s in enumerate(prior,1)]
            lane["workflowInputs"]=upstream+lane.get("context",[])
        if self.aborted.is_set():return "",[],{}
        log.job=log.doc["workflow"]=job
        log.update("running")
        try:
            if resume:self.chunk(f"已保留 {len(prior)} 步成果，从第 {len(prior)+1} 步继续。\n\n")
            result=self.tracked_dispatch(log,data,"off",delivery=delivery,workflow=not delivery)
            if not self.aborted.is_set() and not log.finished(job):
                raise ValueError("工作流中断，尚未收到全部步骤结果。")
            return result
        except Exception as exc:
            if self.aborted.is_set():return "",[],{}
            detail=str(exc) if isinstance(exc,ValueError) else "本机服务中断。"
            tip="请先核对 /检查点 和项目文件，不能重复导出。" if job.get("published") else "可用 /进度 查看成果，发送 /继续 从未完成的步骤接着执行。"
            raise ValueError(detail+"\n\n"+tip) from exc
        finally:
            log.update("completed" if log.finished(job) else "paused" if self.aborted.is_set() else "failed")

    def tracked_dispatch(self,log,data,access,**options):
        key=data.get("checkpointID")
        if key:
            # Reserve the key before the worker can write. On abrupt exit the
            # next opener can discover this exact manifest without a directory scan.
            log.doc["pendingCheckpoint"]={"id":key,"createdAt":now_ms()}
            log.flush()
        result=self.dispatch(data,access,log=log,**options)
        if key and not self.aborted.is_set():
            log.doc.pop("pendingCheckpoint")
            log.flush()
        return result

    def run(self,query,attachments=None,*,confirmed=None,pastes=None):
        self.streamed=""
        if re.match(r"^/继续(?:\s|$)",query):
            if query!="/继续" or attachments:raise ValueError("请单独发送 /继续，原附件会重新请求授权。")
            with Continuity(self).open() as log:
                return self.workflow_run(log)
        if re.match(r"^/(竞技场|方案|采纳)(?:\s+|$)",query):
            if attachments:raise ValueError("请在 Git 项目根目录直接写明目标，竞技场不使用外部附件。")
            from studio_arena import arena
            return arena(self,query,save,read)
        repeat=re.match(r"^/重跑(?:\s+|$)",query)
        steps=self.prefs.get("steps") or ["分析目标、约束和需要的证据","提出方案并逐项核对","总结结果和未解决的问题"]
        step_number=None
        if repeat:
            chosen=re.match(r"^/重跑\s+([1-8])(?:\s+|$)",query)
            if not chosen or int(chosen[1])>len(steps):
                raise ValueError("请输入当前步骤编号，例如 /重跑 2。")
            step_number=int(chosen[1])
            with Continuity(self).open(snapshot=True) as log:
                previous=(log.doc.get("workflow") or {}).get("task")
            if not previous:
                previous=next((task for row in reversed(self.history[-24:]) if (task:=workflow_task(row["q"]))),None)
            if not previous:
                raise ValueError("本聊天最近 24 轮还没有工作流。请先发送 /工作流 和任务内容。")
            steps=[steps[step_number-1]]
            extra=query[chosen.end():].strip()
            previous=re.sub(r"(?m)^file://.*$","",previous).strip()
            query="/工作流 仅在聊天中回答，不执行其他步骤，不生成文件。上一次的任务是\n"+previous
            if extra:query+="\n本轮补充要求\n"+extra
        delivery=(confirmed_delivery(query,attachments) if confirmed else
                  None if repeat else delivery_intent(query,attachments,bool(self.team)))
        access="off" if delivery else self.access
        match=None if delivery else re.match(r"^/(read|write|chat|读项目|改项目|仅对话|mac|工作流|验收|复核|会诊|审阅)(?:\s+|$)",query)
        mac=bool(match and match[1]=="mac")
        workflow=bool(match and match[1]=="工作流")
        verify=bool(match and match[1]=="验收")
        review=bool(match and match[1]=="复核")
        if match:
            access={"read":"readOnly","读项目":"readOnly","write":"inherit","改项目":"inherit"}.get(match[1],"off")
            if match[1] in ("会诊","审阅"):
                if self.team:raise ValueError("请先切换为单聊，再发起会诊或代码审阅。")
                access="readOnly"
            if mac or verify:access="inherit"
            query=query[match.end():].strip()
        if not query:
            raise ValueError("请在权限指令后面写下本次任务。")
        if access=="inherit":
            if self.team:
                raise ValueError("团队可用 /协作、/比价、/表格 或 /文稿 交付文件。修改项目或操作 Mac 请先切回单聊。")
            if mac:
                if not self.ask("允许本轮查看任务指定的 Mac 应用窗口？操作控件将另行确认。\n"+query):
                    return "未获得本轮 Mac 窗口访问授权。",[],{}
            elif not self.ask("允许本轮直接修改项目文件？终端命令仍需单独确认。\n"+str(self.cwd)):
                return "未获得本轮文件修改授权。",[],{}
        if (workflow and not repeat) or (delivery and delivery.get("workflow")):
            with Continuity(self).open() as log:
                if delivery:
                    return self.workflow_run(log,delivery["task"],self.prefs.get("steps",[])[:8],attachments,delivery)
                if attachments:
                    query=re.sub(r"(?m)^file://.*$","",query).strip() or "处理所选附件"
                return self.workflow_run(log,query,steps,attachments)
        data=self.build_request(query,access)
        if pastes:
            if access!="off" or self.team:raise ValueError("请在本机单聊中以仅对话模式发送粘贴的文本。")
            data["studioPastes"]=pastes
        if delivery:
            data.update(op="nativeDelivery",delivery=delivery,studioScope="export",checkpointID=str(uuid.uuid4()))
        if confirmed:
            data["settings"]["model"]=confirmed["resolved"]
            data["confirmedPlan"]={k:confirmed[k] for k in ("steps","requirement")}
        if match and match[1]=="会诊":
            data["squadDirectory"]=consultation_directory(self.database.parent,self.cwd,read(self.state/"teams.json",[]),self.local_models)
            data["prompt"]="请按需调用专家会诊或委派同事处理，依据真实返回结果答复。\n"+query
        if match and match[1]=="审阅":data["gitReview"]=True
        if access=="inherit":
            data["studioScope"]="mac" if mac else "project"
        if attachments:data["attachments"]=attachments
        if access=="inherit" and not mac:data["checkpointID"]=str(uuid.uuid4())
        if verify:data["verificationGate"]={"enabled":True,"command":self.prefs.get("quality",""),"autoRepair":False}
        if review:data["materialReview"]=True
        if repeat:
            lane=data.get("group",data)
            lane["sopSteps"]=[{"id":"step"+str(step_number),"title":steps[0][:100],"instruction":steps[0],
                               "phase":"reply","readOnly":True}]
            lane["workflowInputs"]=lane.get("context",[])
        if "checkpointID" in data:
            with Continuity(self).open() as log:
                return self.tracked_dispatch(log,data,access,delivery=delivery)
        return self.dispatch(data,access,mac=mac,workflow=workflow)

    def automatic_discussion(self,data):
        """Use the same cache as single chat only for an entirely default local discussion."""
        team=self.team
        group=data.get("group") or {}
        if (not isinstance(team,dict) or not isinstance(team.get("id"),str) or not team["id"] or
                not isinstance(group,dict) or self.selected!="team-"+team["id"] or
                len(self.local_models)!=1 or team.get("mode")!="discussion" or group.get("mode")!="discussion" or
                data.get("op")!="run" or data.get("localOnly") is not True or data.get("allowCloud") is not False or
                data.get("settings",{}).get("model") or re.search(r"[@＠]",data.get("prompt","")) or
                any(data.get(k) for k in ("attachments","studioPastes","delivery","gitReview","squadDirectory")) or
                any(group.get(k) for k in ("workspaceTools","sopSteps","replyTo"))):
            return False
        members=team.get("members",[])
        resolved=group.get("members",[])
        if (not isinstance(members,list) or not isinstance(resolved,list) or
                not 2<=len(members)<=6 or len(members)!=len(resolved)):
            return False
        for saved,current in zip(members,resolved):
            if not isinstance(saved,dict) or not isinstance(current,dict):
                return False
            settings=current.get("settings") or {}
            if (not isinstance(settings,dict) or saved.get("botId") or saved.get("model") or saved.get("name")!=current.get("name") or
                    settings.get("provider")!="local" or settings.get("tools")!="off" or settings.get("model")):
                return False
        return True

    def dispatch(self,data,access,*,mac=False,delivery=None,workflow=False,arena=False,log=None):
        # If the adapter is killed during a write, keep the lease alive until
        # this worker exits, so a replacement process cannot miss its manifest.
        # Pure inventories, unstaffed quotes and exact mixed allocations are
        # completed by local code after the ordinary approval checks.
        # They still use the normal worker, file approvals and export receipts.
        arithmetic_only=(delivery is not None and (
            delivery.get("kind") in ("inventory","quotes") and not _stages(data,delivery)
            or allocation_steps(data) is not None))
        environment=worker_env(self.state,None if arithmetic_only else self.chat_id)
        selection=data.get('settings',{})
        model=selection.get('model') or (self.local_models[0] if self.local_models else 'auto')
        # A model selected by name, an attached assistant, a pinned endpoint
        # and teams with individual model choices retain their existing route.
        automatic=(self.selected=='auto' and not self.team) or self.automatic_discussion(data)
        eligible=(not arithmetic_only and automatic and access=='off' and not (mac or workflow or arena)
                  and selection.get('provider')=='local' and 'STUDIO_SUSHI_PORT' not in environment
                  and not any(Path(item.get('path','')).suffix.lower() in
                      {'.jpg','.jpeg','.png','.webp','.gif','.heic','.heif','.mov','.mp4','.mp3','.wav'}
                      for item in data.get('attachments',[])))
        if self.aborted.is_set():return "",[],{}
        with auto_environment(self.state,self.chat_id,model if eligible else None) as adaptive:
            if self.aborted.is_set():return "",[],{}
            return self.dispatch_ready(data,access,{**environment,**adaptive},mac,delivery,workflow,arena,log)

    def dispatch_ready(self,data,access,environment,mac,delivery,workflow,arena,log):
        child=subprocess.Popen(["/usr/bin/python3","-I","-B","-u",str(ENGINE/"bridge.py")],
            cwd=ENGINE,env=environment,stdin=subprocess.PIPE,stdout=subprocess.PIPE,
            pass_fds=(log.lease,) if log else (),
            universal_newlines=True, encoding="utf-8")
        self.child=child
        text=""
        job=log.job if log else None
        prior=[s for s in job["steps"] if s.get("output")] if job and workflow else []
        responses=[]
        tools={}
        discussion=DiscussionProgress(data if not (workflow or arena or delivery) else {},self.emit)
        usage={"inputTokens":0,"outputTokens":0}
        try:
            if self.aborted.is_set(): return "",[],{}
            child.stdin.write(json.dumps(data,ensure_ascii=False)+"\n")
            child.stdin.flush()
            for line in child.stdout:
                event=json.loads(line)
                kind=event.get("kind")
                value=event.get("text","")
                if kind=="checkpoint" and event.get("files") and not arena:
                    if not log or event.get("id")!=data.get("checkpointID"):
                        raise ValueError("收到不属于本轮的检查点。")
                    log.checkpoint(event["id"],event["files"])
                    self.persist()
                    continue
                if self.aborted.is_set():break
                discussion.observe(kind,event.get("member"))
                if kind=="approval":
                    expected="macUI" if mac else "command"
                    if delivery:
                        granted=bool(delivery["output"] and event.get("name")=="nativeExport" and self.ask(event["command"]))
                        if job and granted:
                            if job.get("published"):raise ValueError("本轮已经发出导出授权。")
                            # The worker may exit after the write but before its
                            # receipt. Persist this barrier BEFORE sending allow.
                            job["published"]=True
                            log.update()
                    else:
                        granted=access=="inherit" and event.get("name")==expected and self.ask(event["command"])
                    if self.aborted.is_set():break
                    child.stdin.write(json.dumps({"op":"decision","id":event["id"],"allow":granted})+"\n")
                    child.stdin.flush()
                elif kind=="deliveryPreview" and delivery:
                    # Orca folds this preview into the approval activity. Only
                    # the final answer belongs in the completed transcript.
                    self.chunk(value+"\n\n")
                elif kind=="materials" and job:
                    for item,entry in zip(job["attachments"],event["materials"]):
                        if entry.get("digest") and entry.get("state")=="ready":
                            item["digest"]=entry["digest"]
                    log.update()
                elif kind=="squadStart":
                    self.emit("tool_call",toolCallId=event["id"],kind="think",title="请教 "+event["name"],status="in_progress")
                elif kind=="squadReply":
                    self.emit("tool_call_update",toolCallId=event["id"],status="in_progress",
                              content=[{"type":"content","content":{"type":"text","text":event["member"]+"\n"+value}}])
                elif kind=="squadDone":
                    self.emit("tool_call_update",toolCallId=event["id"],status="completed" if event.get("ok") else "failed",
                              content=[{"type":"content","content":{"type":"text","text":value}}])
                elif kind=="plan" and isinstance(event.get("plan"),list):
                    if arena:continue
                    completed=[{"content":s["title"][:100],"priority":"medium","status":"completed"} for s in prior]
                    self.emit("plan",entries=completed+[{"content":step.get("title","步骤"),"priority":"medium",
                        "status":step["status"] if step.get("status") in ("completed","in_progress") else "pending"}
                        for step in event["plan"]])
                elif kind=="stepOutput":
                    if job:log.result(event.get("stepID"),value)
                    number=str(event.get("stepID","")).removeprefix("step")
                    if workflow and job and not self.team:
                        # Preserve intermediate results both in the run and in
                        # the chat journal. Only the final answer is prose.
                        if log.finished(job):
                            self.chunk(value)
                        else:
                            entry=str(uuid.uuid4())
                            title=f"第 {number} 步 · "+job["steps"][int(number)-1]["title"][:100]
                            self.emit("tool_call",toolCallId=entry,kind="other",title=title,status="in_progress")
                            self.emit("tool_call_update",toolCallId=entry,title=title,status="completed",
                                      content=[{"type":"content","content":{"type":"text","text":value}}])
                    else:
                        self.chunk("**步骤 "+number+"**\n\n"+value+"\n\n")
                elif kind=="delta" and not arena and not self.team and access=="off" and not workflow:
                    self.chunk(value)
                    self.streamed+=value
                elif kind=="answer":
                    text=value
                    if delivery and job and delivery["output"]:
                        if not job.get("published"):job["steps"][-1]["title"]="保留预览，未导出文件"
                        log.result("step"+str(len(job["steps"])),value)
                elif kind=="reply":
                    name=next((m["name"] for m in data["group"]["members"] if m["id"]==event.get("member")),"成员")
                    if job:log.result(event.get("stepID"),value,name)
                    responses.append({"speaker":name,"text":value})
                    heading=discussion.heading(event.get("member"),name,event.get("phase"))
                    part=("\n\n" if text else "")+"**"+heading+"**\n\n"+value
                    text+=part
                    self.chunk(part)
                elif kind=="usage":
                    for key in usage: usage[key]+=event.get(key,0)
                elif kind=="error":
                    if "内存不足" in (value or ""):
                        issue=value if data.get("confirmedPlan") else "模型运行时内存不足。"
                        if "STUDIO_SUSHI_SESSION" in environment:
                            raise ValueError(issue+"已使用省内存模式。请等其他任务结束后再试，不会自动重发。")
                        if "STUDIO_SUSHI_PORT" not in environment:
                            raise ValueError(issue+"请等其他任务结束后再试，或在「模型与权限」选择较小的本机模型。")
                    raise ValueError(value or "本机模型不可用。")
                elif kind in ("toolStart","tool"):
                    label=event.get("name","tool")
                    title=event.get("label") or label
                    if data.get("confirmedPlan") and re.fullmatch(r"role-[0-3]",label):
                        # The plan event already displays the live role. A short,
                        # expandable receipt is sufficient when it finishes.
                        if kind=="toolStart":continue
                        index=int(label[5:])
                        title=f"第 {index+1} 步记录 · "+data["confirmedPlan"]["steps"][index]["name"]
                    if label not in tools:
                        tools[label]=str(uuid.uuid4())
                        self.emit("tool_call",toolCallId=tools[label],kind="read" if "read" in label else "other",
                                  title=title,status="in_progress")
                    if kind=="tool":
                        if job and delivery and event.get("ok") and re.fullmatch("role-[0-7]",label):
                            index=int(label[5:])
                            speaker=_stages(data,delivery)[index][0]["name"]
                            log.result("step"+str(index+1),event["detail"],speaker,event.get("sheetData"))
                        self.emit("tool_call_update",toolCallId=tools.pop(label),title=title,
                                  status="completed" if event.get("ok") else "failed",
                                  content=[{"type":"content","content":{"type":"text","text":str(event.get("detail") or "")[:4000]}}])
            if workflow and not self.team and text:self.streamed=text
            if not text and not self.aborted.is_set():raise ValueError("本机引擎没有返回有效结果，请检查模型服务。")
            return text,responses,usage
        finally:
            self.child=None
            try:child.stdin.close()
            except BrokenPipeError:pass
            if child.poll() is None: child.terminate()
            try:child.wait(timeout=3)
            except subprocess.TimeoutExpired:
                child.kill()
                child.wait()
            child.stdout.close()

    def prompt(self,key,p):
        usage={}
        failure=None
        execution=False
        try:
            original=p["prompt"]
            raw=text_prompt(original)
            blocks,pastes=((original,{}) if raw.startswith("/") or self.team
                           else local_pastes(self.database,self.chat_id,original))
            execution=raw.startswith("/") or bool(self.team)
            confirmed=take_confirmation(self,p,pastes)
            execution=execution or bool(confirmed)
            if pastes:raw=text_prompt(blocks)
            meta=p.get("_meta") or {}
            # Bypassing a proposal can only reduce access. Quoted content and
            # slash commands never mint approval or change a permanent team.
            direct=(not self.team and not raw.startswith("/") and isinstance(meta,dict)
                and re.fullmatch(r"\d{13}-57ad10d1ec70[0-9a-f]{20}",str(meta.get("studioClientMessageId",""))))
            guide=None if confirmed or direct or pastes else guide_answer(blocks,raw)
            if guide is not None:
                self.chunk(guide)
                return
            query=raw if confirmed else "/chat "+raw if direct or pastes else route_blocks(blocks,raw)
            if not self.team and not raw.startswith("/") and query.startswith("/协作 "):
                # A natural-language shortcut must never bypass the proposal.
                query="/chat "+raw
            self.read_context()
            if query.startswith("/出处"):
                items=self.attachments(p["prompt"])
                if len(items)!=1 or items[0]["isDirectory"]:raise ValueError("请用 @ 选择一个项目文件。")
                words=evidence_search(p["prompt"])
                data=json.loads(self.auxiliary("evidence",item=items[0],query=words)["text"])
                rows=["**"+str(r["label"])+"**　"+r["text"] for r in data["rows"]]
                self.chunk("### "+items[0]["path"]+"\n\n"+("\n\n".join(rows)[:16000] or "未找到匹配原文。")+
                           ("\n\n还有更多内容，请缩小关键词范围。" if data["pages"]>1 or sum(map(len,rows))>16000 else ""))
                return
            if query.startswith("/导入旧记录\n"):
                history=query.partition("\n")[2].strip()
                if not history:raise ValueError("没有可导入的记录。")
                self.chunk("已将旧问答作为这段聊天的上下文。后续消息直接在这里发送。")
                return
            result=None if confirmed else self.command(query)
            if result is not None:
                self.chunk(result)
                return
            if query in ("/帮助","/help","/本机"):
                self.chunk(HELP)
                return
            if query in ("/mcp","/服务") or query.startswith(("/mcp ","/服务 ")):
                result=self.mcp_command(query)
                if not self.aborted.is_set():self.chunk(result)
                return
            picked=None if confirmed or direct or pastes else consult(self.database.parent,query)
            attachments=[] if raw.startswith(("/chat ","/仅对话 ")) else self.attachments(blocks,pastes)
            if self.aborted.is_set():return
            if confirmed:
                # A file may have changed while its permission dialog was open.
                check_references(self.cwd,original,confirmed["files"],pastes)
            materials={"pastes":read_pastes(self.database,self.chat_id,pastes)} if pastes else {}
            if confirmed:
                text,replies,usage=self.run(query,attachments,confirmed=confirmed,**materials)
            elif picked:
                people,question=picked
                original=self.team
                try:
                    if len(people)==1:
                        person=people[0]
                        self.team=None
                        self.chunk("**"+person["name"]+"**\n\n")
                        question="按以下本机助手的职责回答本轮问题。\n"+person["name"]+" · "+person["role"]+"\n\n"+question
                    else:
                        self.team={"title":"本轮请教","mode":"discussion","members":people}
                    text,replies,usage=self.run("/chat "+question,attachments)
                finally:self.team=original
            else:
                text,replies,usage=self.run(query,attachments,**materials)
            if not self.aborted.is_set():
                if not replies:
                    self.chunk(text[len(self.streamed):] if text.startswith(self.streamed) else "\n\n"+text)
                if not self.chat_id:
                    self.history.append({"q":query[-8000:],"a":text[-16000:],**({"responses":replies} if replies else {})})
                self.persist()
        except Exception as exc:
            if not self.aborted.is_set():
                message=str(exc) if isinstance(exc,ValueError) else "本机服务异常，请检查模型连接和工作目录。"
                # A successful RPC ends the task as 'completed', even when its
                # final text describes an error. Return a typed failure for
                # explicit jobs. A refusal keeps its own decision and wording.
                if execution and not isinstance(exc,AttachmentDeclined):
                    failure=message[:500]
                else:
                    self.chunk(message)
        finally:
            with self.lock:
                self.task=None
                result={"stopReason":"cancelled" if self.aborted.is_set() else "end_turn"}
                if usage and sum(usage.values())>0:
                    result["usage"]={**usage,"totalTokens":sum(usage.values())}
                if failure is not None and not self.aborted.is_set():
                    fail(key,failure,-32603)
                else:
                    reply(key,result)

    def handle(self,message):
        key=message.get("id")
        method=message.get("method")
        p=message.get("params") or {}
        if not method:
            if self.question and key==self.question:
                outcome=(message.get("result") or {}).get("outcome") or {}
                self.choice=outcome.get("outcome")=="selected" and outcome.get("optionId")=="once"
                self.gate.set()
            return
        if method=="session/cancel":
            if p.get("sessionId")==self.session:self.stop()
            return
        if key is None:return
        if method=="initialize":
            return reply(key,{"protocolVersion":1,"agentInfo":{"name":"studio-local","title":"本地助手","version":VERSION},
                "agentCapabilities":{"loadSession":True,"promptCapabilities":{"embeddedContext":True},"mcpCapabilities":{"http":True},
                                     "sessionCapabilities":{"resume":{}}},"authMethods":[]})
        with self.lock:
            if self.task:raise ValueError("上一轮还没有结束。")
            if method in ("session/new","session/load","session/resume"):
                reply(key,self.session_open(p,method.split("/")[1]))
                self.emit("available_commands_update",availableCommands=[
                    {"name":cmd,"description":label,**({"input":{"hint":"任务内容"}} if cmd not in ("帮助","服务","诊断","记忆","检查点","恢复检查点","规则","扩展","索引","清除索引","进度","继续") else {})}
                    for cmd,label in COMMANDS.items()])
                return
            if not self.session or p.get("sessionId")!=self.session:
                return fail(key,"无效的本机会话。")
            if method in ("session/set_model","session/set_config_option"):
                self.refresh()
                if method=="session/set_config_option" and p.get("configId")!="model":
                    raise ValueError("没有此本机选项。")
                which=p["modelId"] if method=="session/set_model" else p["value"]
                if which not in self.catalog:
                    self.local_models=models()
                    self.catalog.update(options(self.local_models))
                if which not in self.catalog:raise ValueError("当前没有此本机模型或团队。")
                previous=self.selected
                self.selected=which
                _,_,self.access,self.team=self.catalog[which]
                if previous!=which and previous.startswith("team-"):
                    self.catalog=options(self.local_models)
                self.persist()
                return reply(key,{"configOptions":self.config()} if method=="session/set_config_option" else {})
            if method=="session/prompt":
                self.refresh()
                self.aborted.clear()
                self.task=threading.Thread(target=self.prompt,args=(key,p),daemon=True)
                self.task.start()
                return
        fail(key,"Method not found",-32601)


def main():
    os.umask(0o077)
    if "--version" in sys.argv:
        print(VERSION)
        return
    if "--list-models" in sys.argv:
        for key,data in options(models()).items():
            if key=="studio-team":continue
            print(data[0]+" ("+key+")")
        return
    provider=Provider()
    if "--acp" not in sys.argv:
        provider.session_open({"cwd":str(Path.cwd())},"new")
        question=" ".join(sys.argv[1:]).strip()
        if not question:
            print("本地助手 · 输入问题后回车，输入 /exit 退出")
        while True:
            try: item=question or input("› ")
            except (KeyboardInterrupt,EOFError):return
            if item=="/exit":return
            if item:
                if item.startswith(("/write","/改项目")):print("请在原生聊天窗口确认文件修改。")
                else:
                    text,_,_=provider.run(item)
                    print(text)
                    provider.history.append({"q":item[-8000:],"a":text[-16000:]})
                    provider.persist()
            if question:return
    else:
        threading.Thread(target=provider.observe,daemon=True).start()
        try:
            for line in sys.stdin:
                msg={}
                try:
                    msg=json.loads(line)
                    if isinstance(msg,dict):provider.handle(msg)
                except (ValueError,TypeError,KeyError,OSError) as exc:
                    if isinstance(msg,dict) and "id" in msg:fail(msg["id"],str(exc)[:500])
        finally:
            provider.ended.set()
            provider.stop()
            task=provider.task
            if task:task.join(timeout=4)


if __name__=="__main__":
    main()
