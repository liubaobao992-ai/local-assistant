"""Pure task-board and mailbox primitives for autonomous team turns."""

import copy
import re
import threading
import time
from dataclasses import dataclass

from tool_catalog import function

VALID_STATUSES = ("pending", "in_progress", "blocked", "done", "cancelled")
_PLAN_STATUS = {"pending": "pending", "in_progress": "in_progress", "blocked": "blocked", "done": "completed", "cancelled": "completed"}


def _text(value, name, limit):
    if not isinstance(value, str):
        raise ValueError("%s需要是文字" % name)
    value = re.sub(r"\s+", " ", value).strip()
    if not 1 <= len(value) <= limit:
        raise ValueError("%s长度需为1至%d个字符" % (name, limit))
    return value


def _key(value):
    return re.sub(r"\s+", "", str(value)).casefold()


def _synchronized(method):
    def wrapped(self, *args, **kwargs):
        with self._lock:
            return method(self, *args, **kwargs)
    wrapped.__name__ = method.__name__
    return wrapped


class _Roster:
    def __init__(self, roster):
        self.by_id, self.id_by_key = {}, {}
        for item in roster or ():
            if isinstance(item, dict):
                mid, name = item.get("id"), item.get("name")
            else:
                mid = name = item
            if not isinstance(mid, str) or not mid:
                continue
            name = name if isinstance(name, str) and name else mid
            self.by_id.setdefault(mid, name)
            self.id_by_key[mid] = mid
            self.id_by_key[name] = mid

    @property
    def ids(self):
        return list(self.by_id)

    @property
    def names(self):
        return [self.by_id[x] for x in self.by_id]

    def resolve(self, value):
        if isinstance(value, dict):
            value = value.get("id") or value.get("name")
        if not isinstance(value, str) or value not in self.id_by_key:
            raise ValueError("成员不存在")
        return self.id_by_key[value]

    def name(self, value):
        return self.by_id.get(value, value)


class ConsultBudget:
    """公开的咨询配额状态。"""
    def __init__(self, max_consults=6, per_member_consults=3):
        if type(max_consults) is not int or not 0 <= max_consults <= 10:
            raise ValueError("咨询总上限必须为0至10，硬上限为10")
        if type(per_member_consults) is not int or not 0 <= per_member_consults <= 10:
            raise ValueError("成员咨询上限必须为0至10")
        self.max_consults, self.per_member_consults = max_consults, per_member_consults
        self.total, self._counts = 0, {}
        self._lock = threading.RLock()

    def per_member(self, member):
        return self._counts.get(member, 0)

    def allow(self, member):
        with self._lock:
            if self.per_member(member) >= self.per_member_consults:
                raise ValueError("每位成员每轮最多咨询%d次" % self.per_member_consults)
            if self.total >= self.max_consults:
                raise ValueError("本轮咨询次数已达到上限")

    def consume(self, member):
        with self._lock:
            self.allow(member)
            self._counts[member] = self.per_member(member) + 1
            self.total += 1


@dataclass(frozen=True, eq=False)
class Dispatch:
    """Process-local capability. T1 and its attempt number repeat across turns."""
    task_id: str
    member: str
    number: int

    @property
    def step_id(self):
        # A presentation key within the turn, never accepted as a capability.
        return "team-%s-%d" % (self.task_id, self.number)


class TaskBoard:
    def __init__(self, actor=None, roster=None, emit=None, tracker=None, max_tasks=8, max_attempts=2):
        if type(max_tasks) is not int or not 0 <= max_tasks <= 12:
            raise ValueError("任务上限必须为0至12，硬上限为12")
        if type(max_attempts) is not int or not 1 <= max_attempts <= 2:
            raise ValueError("任务尝试次数上限必须为1至2")
        self.roster, self._roster = list(roster or ()), _Roster(roster)
        self.actor = self._roster.resolve(actor) if actor is not None and self._roster.ids else actor
        self.emit, self.tracker = emit, tracker
        self.max_tasks, self.max_attempts, self._tasks = max_tasks, max_attempts, []
        self._active = {}
        self._reports = {}
        self.summary_brief = ""
        self._failed = set()
        # Created once by team_tools with the run's limits; never recreate per member.
        self.consult_budget = None
        self._lock = threading.RLock()

    def _member(self, value):
        return self._roster.resolve(value) if self._roster.ids else value

    def _get(self, task_id):
        task = next((x for x in self._tasks if x["id"] == task_id), None)
        if task is None:
            raise ValueError("任务不存在")
        return task

    def _check_graph(self):
        graph = {x["id"]: x["depends_on"] for x in self._tasks}
        visiting, visited = set(), set()
        def visit(node):
            if node in visiting:
                raise ValueError("任务依赖不能形成环")
            if node in visited:
                return
            visiting.add(node)
            for parent in graph[node]:
                if parent not in graph:
                    raise ValueError("依赖的任务不存在")
                visit(parent)
            visiting.remove(node)
            visited.add(node)
        for node in graph:
            visit(node)

    def _terminal_blocked(self, task):
        return task["status"] == "blocked" and (
            task["id"] in self._failed or task["attempts"] >= self.max_attempts)

    def _unreachable_ids(self):
        unreachable = set(x["id"] for x in self._tasks if x["status"] == "cancelled" or self._terminal_blocked(x))
        changed = True
        while changed:
            changed = False
            for task in self._tasks:
                if task["id"] not in unreachable and any(dep in unreachable for dep in task["depends_on"]):
                    unreachable.add(task["id"])
                    changed = True
        return unreachable

    def _publish(self):
        snapshot = self.snapshot()
        if self.tracker is not None:
            items = []
            for task in snapshot:
                item = {"id": task["id"], "title": task["title"], "status": _PLAN_STATUS[task["status"]]}
                if task.get("assignee"):
                    item["owner"] = task["assignee_name"]
                if task.get("result"):
                    note = task["result"]
                    if task["status"] == "cancelled":
                        note = "已取消：" + note
                    elif self._terminal_blocked(task):
                        note = "受阻：" + note
                    item["note"] = note[:240]
                items.append(item)
            self.tracker.seed_team_steps(items)
        if self.emit:
            self.emit("team_board", tasks=snapshot)

    @_synchronized
    def plan(self, creator, rows, summary=""):
        """Publish one validated, topologically ordered initial plan or nothing."""
        if self._tasks:
            raise ValueError("任务板已有分工，请用 create_task 补充，不能重建整组任务")
        if not isinstance(rows, list) or not 1 <= len(rows) <= self.max_tasks:
            raise ValueError("一次计划需要 1 至 %d 个任务" % self.max_tasks)
        creator = self._member(creator)
        brief = _text(summary, "汇总要求", 360) if summary != "" else ""
        scratch = TaskBoard(actor=self.actor, roster=self.roster, max_tasks=self.max_tasks,
                            max_attempts=self.max_attempts)
        for i, row in enumerate(rows, 1):
            try:
                if not isinstance(row, dict) or row.keys() - {"title", "assignee", "detail", "depends_on", "needs_write", "reply_to_task"}:
                    raise ValueError("任务字段无效")
                if self._member(row.get("assignee")) in (None, creator):
                    raise ValueError("请选择主持人以外的执行成员")
                host = re.escape(self._roster.name(creator))
                if re.match(r"^(?:由|请)?(?:主持人|" + host + r")(?:负责|来|最终)?(?:汇总|总结|收尾)", str(row.get("title", ""))):
                    raise ValueError("主持人的汇总要求应放入 summary，不能转交执行成员")
                deps = row.get("depends_on", [])
                if not isinstance(deps, list) or not all(isinstance(d, str) for d in deps):
                    raise ValueError("depends_on 需要由前序任务编号组成")
                scratch.add(row.get("title"), row.get("detail", ""), creator, row["assignee"],
                            deps, row.get("needs_write", False))
                if len(scratch._tasks) != i:
                    raise ValueError("任务标题重复")
                # Some local structured-output models include "" for an
                # unused optional field. It declares no incoming request.
                if row.get("reply_to_task", "") != "":
                    source = next((t for t in scratch._tasks[:-1] if t["id"] == row["reply_to_task"]), None)
                    receiver = scratch._tasks[-1]
                    if not source:
                        raise ValueError("发信任务排在前面，省略 reply_to_task。只有后面的回信任务填写发信编号，如 T2 回答 T1 时只在 T2 填 T1")
                    if (source["assignee"] == receiver["assignee"] or receiver["needs_write"]
                            or source.get("reply_to_task")):
                        raise ValueError("回信只能由另一位成员处理前面一项普通任务的请求，不可串联或要求写入")
                    if any(t.get("reply_to_task") == source["id"] for t in scratch._tasks):
                        raise ValueError("一项任务的异步请求只需指派一位回信人")
                    receiver["reply_to_task"] = source["id"]
            except ValueError as exc:
                raise ValueError("计划未提交，T%d 需要修正。%s" % (i, exc)) from exc
        self._tasks = scratch._tasks
        self.summary_brief = brief
        self._publish()
        return self.snapshot()

    @_synchronized
    def add_once(self, *args):
        """Detect duplicates under the same lock as insertion, including concurrent kickoff."""
        before = len(self._tasks)
        task = self.add(*args)
        return task, len(self._tasks) == before

    @_synchronized
    def add(self, title, detail="", creator=None, assignee=None, depends_on=None, needs_write=False):
        title = _text(title, "任务标题", 120)
        detail = "" if detail is None else ("" if detail == "" else _text(detail, "任务详情", 600))
        creator = self._member(creator) if creator is not None else creator
        assignee = self._member(assignee) if assignee is not None else None
        if type(needs_write) is not bool:
            raise ValueError("needs_write必须是布尔值")
        if needs_write and assignee is not None and assignee != self.actor:
            raise ValueError("需要写入的任务只能指派给执行人")
        existing = next((x for x in self._tasks if _key(x["title"]) == _key(title)), None)
        if existing:
            return copy.deepcopy(existing)
        if len(self._tasks) >= self.max_tasks:
            raise ValueError("已达到任务上限")
        deps = list(depends_on or [])
        if len(set(deps)) != len(deps):
            raise ValueError("依赖任务不能重复")
        task = {"id": "T%d" % (len(self._tasks) + 1), "title": title, "detail": detail,
                "creator": creator, "creator_name": self._roster.name(creator) if creator else creator,
                "assignee": assignee, "assignee_name": self._roster.name(assignee) if assignee else None,
                "status": "pending", "depends_on": deps, "result": "", "needs_write": needs_write, "attempts": 0}
        self._tasks.append(task)
        try:
            self._check_graph()
        except Exception:
            self._tasks.pop()
            raise
        self._publish()
        return copy.deepcopy(task)

    @_synchronized
    def update(self, task_id, **changes):
        task = self._get(task_id)
        if task["status"] not in ("pending", "blocked") or self._terminal_blocked(task):
            raise ValueError("只能调整未开始或能重试的任务")
        candidate = copy.deepcopy(task)
        for key in ("title", "detail"):
            if key in changes:
                candidate[key] = _text(changes[key], "任务标题" if key == "title" else "任务详情", 120 if key == "title" else 600)
        if "depends_on" in changes:
            candidate["depends_on"] = list(changes["depends_on"])
            if len(set(candidate["depends_on"])) != len(candidate["depends_on"]):
                raise ValueError("依赖任务不能重复")
        if "assignee" in changes:
            candidate["assignee"] = self._member(changes["assignee"]) if changes["assignee"] is not None else None
            candidate["assignee_name"] = self._roster.name(candidate["assignee"]) if candidate["assignee"] else None
        if "needs_write" in changes:
            if type(changes["needs_write"]) is not bool:
                raise ValueError("needs_write必须是布尔值")
            candidate["needs_write"] = changes["needs_write"]
        if candidate["needs_write"] and candidate.get("assignee") not in (None, self.actor):
            raise ValueError("需要写入的任务只能指派给执行人")
        index = self._tasks.index(task)
        old = self._tasks[index]
        self._tasks[index] = candidate
        try:
            self._check_graph()
        except Exception:
            self._tasks[index] = old
            raise
        self._publish()
        return copy.deepcopy(candidate)

    @_synchronized
    def assign(self, task_id, assignee):
        return self.update(task_id, assignee=assignee)

    def _can_start(self, task):
        if task["status"] not in ("pending", "blocked"):
            raise ValueError("任务已在执行或已结束")
        if any(self._get(dep)["status"] != "done" for dep in task["depends_on"]):
            raise ValueError("任务依赖尚未完成")
        if self._terminal_blocked(task):
            raise ValueError("任务已达到尝试次数上限")

    def _start(self, task_id, member):
        member = self._member(member)
        task = self._get(task_id)
        if task.get("assignee") not in (None, member):
            raise ValueError("任务已指派给其他成员")
        if task["needs_write"] and member != self.actor:
            raise ValueError("需要写入的任务只能由执行人执行")
        self._can_start(task)
        task["assignee"], task["assignee_name"] = member, self._roster.name(member)
        task["status"], task["attempts"] = "in_progress", task["attempts"] + 1
        return task

    @_synchronized
    def start(self, task_id, member):
        task = self._start(task_id, member)
        self._publish()
        return copy.deepcopy(task)

    @_synchronized
    def dispatch(self, task_id, member):
        """Reserve one worker slot. Only the scheduler receives the capability."""
        member = self._member(member)
        if any(d.member == member for d in self._active.values()):
            raise ValueError("同一成员已有任务在执行")
        task = self._start(task_id, member)
        dispatch = Dispatch(task_id, member, task["attempts"])
        self._active[task_id] = dispatch
        self._publish()
        return dispatch, copy.deepcopy(task)

    @_synchronized
    def check_dispatch(self, dispatch, member):
        if dispatch.member != self._member(member) or self._active.get(dispatch.task_id) is not dispatch:
            raise ValueError("本次派工已结束或已失效")

    @_synchronized
    def report(self, dispatch, member, task_id, status=None, value=None):
        """Keep a worker proposal private until its Session and checks finish."""
        if dispatch.task_id != task_id or dispatch.member != self._member(member) or self._active.get(task_id) is not dispatch:
            raise ValueError("只能回报当前正在执行的这一次任务")
        task = self._get(task_id)
        if status is None:  # claiming the scheduled task is idempotent
            return {"task": copy.deepcopy(task)}
        if status not in ("done", "blocked"):
            raise ValueError("任务结果无效")
        text = _text(value, "任务结果" if status == "done" else "受阻原因", 1500)
        if self._reports.setdefault(dispatch, (status, text)) != (status, text):
            self._reports[dispatch] = ("blocked", "同一次执行收到了冲突的结果，请先核对。")
            self._failed.add(task_id)
            raise ValueError("本次任务已提交其他回报")
        return {"task": copy.deepcopy(task), "submitted": status, "note": "已收到。请结束本次回复，系统将在执行及验收结束后更新任务板。"}

    @_synchronized
    def settle(self, dispatch, answer, failure=None, *, keep_layout=False):
        """Exactly one terminal transition. Late results never touch a retry."""
        if self._active.get(dispatch.task_id) is not dispatch:
            return None
        task = self._get(dispatch.task_id)
        if failure:
            status, result = "blocked", failure
            self._failed.add(dispatch.task_id)
        else:
            status, result = self._reports.get(dispatch, ("done", answer))
        result = (result or "").strip() if keep_layout else re.sub(r"\s+", " ", result or "").strip()
        if not result:
            self._failed.add(dispatch.task_id)
            status, result = "blocked", "成员没有返回有效内容"
        # Keep the full answer in chat, only the bounded handoff on the board.
        task["status"] = status
        task["result"] = result if len(result) <= 1500 else result[:1499] + "…"
        self._retire(dispatch.task_id)
        self._publish()
        return copy.deepcopy(task)

    def _retire(self, task_id):
        self._reports.pop(self._active.pop(task_id, None), None)

    @_synchronized
    def abandon_dispatches(self):
        """An interrupted scheduler cannot publish a result into its replacement."""
        for tid in self._active:
            self._get(tid).update(status="blocked", result="本次派工已中断")
            self._failed.add(tid)
        self._active.clear()
        self._reports.clear()

    def _manual_task(self, task_id):
        if task_id in self._active:
            raise ValueError("执行中的派工只能由本次调度结算")
        return self._get(task_id)

    @_synchronized
    def claim(self, task_id, member):
        return self.start(task_id, member)

    @_synchronized
    def complete(self, task_id, member, result):
        member = self._member(member)
        task = self._manual_task(task_id)
        if task.get("assignee") != member:
            raise ValueError("只能完成自己负责的任务")
        if task["status"] != "in_progress":
            raise ValueError("任务当前不能完成")
        task["result"], task["status"] = _text(result, "任务结果", 1500), "done"
        self._publish()
        return copy.deepcopy(task)

    @_synchronized
    def block(self, task_id, member, reason):
        member = self._member(member)
        task = self._manual_task(task_id)
        if task.get("assignee") != member:
            raise ValueError("只能阻塞自己负责的任务")
        if task["status"] != "in_progress":
            raise ValueError("任务当前不能标记受阻")
        task["result"], task["status"] = _text(reason, "受阻原因", 1500), "blocked"
        self._publish()
        return copy.deepcopy(task)

    @_synchronized
    def fail(self, task_id, member, reason):
        """Terminally block a task whose member Session itself failed."""
        member = self._member(member)
        task = self._manual_task(task_id)
        if task.get("assignee") != member:
            raise ValueError("只能标记自己负责的任务")
        if task["status"] != "in_progress":
            raise ValueError("任务当前不能标记受阻")
        task["result"], task["status"] = _text(reason, "受阻原因", 1500), "blocked"
        self._failed.add(task_id)
        self._publish()
        return copy.deepcopy(task)

    @_synchronized
    def cancel(self, task_id, member=None, reason=None):
        task = self._get(task_id)
        if member is not None and self._member(member) != task.get("creator"):
            raise ValueError("只有任务创建者可以取消任务")
        if task["status"] == "cancelled":
            return copy.deepcopy(task)
        if task["status"] == "done" or self._terminal_blocked(task):
            raise ValueError("已结束的任务不能再次取消")
        detail = "取消任务及其下游依赖" if reason is None else _text(reason, "取消原因", 600)
        task["status"], task["result"] = "cancelled", detail
        cancelled = {task["id"]}
        changed = True
        while changed:
            changed = False
            for child in self._tasks:
                if child["status"] not in ("done", "cancelled") and any(dep in cancelled for dep in child["depends_on"]):
                    child["status"], child["result"] = "cancelled", "因依赖任务已取消"
                    cancelled.add(child["id"])
                    changed = True
        for key in cancelled:
            self._retire(key)
        self._publish()
        return copy.deepcopy(task)

    @_synchronized
    def ready_tasks(self):
        return [copy.deepcopy(x) for x in self._tasks
                if (x["status"] == "pending" or (x["status"] == "blocked" and not self._terminal_blocked(x)))
                and all(self._get(dep)["status"] == "done" for dep in x["depends_on"])]

    @_synchronized
    def unreachable_tasks(self):
        ids = self._unreachable_ids()
        return [copy.deepcopy(x) for x in self._tasks if x["id"] in ids]

    @_synchronized
    def snapshot(self):
        unreachable = self._unreachable_ids() if self._tasks else set()
        return [dict(copy.deepcopy(x), **({"unreachable": True} if x["id"] in unreachable else {})) for x in self._tasks]

    @_synchronized
    def is_settled(self, mailbox=None):
        unreachable = self._unreachable_ids()
        settled = not any(x["id"] not in unreachable and x["status"] in ("pending", "in_progress", "blocked") for x in self._tasks)
        if mailbox is not None:
            # The host reads the mailbox only while building the final summary;
            # an unread host note must not keep the worker loop alive forever.
            recipients = mailbox.members[1:] if mailbox.members else ()
            settled = settled and not any(mailbox.has_unread(member) for member in recipients)
        return settled


class Mailbox:
    def __init__(self, roster=None, emit=None):
        self._roster = _Roster(roster)
        self.members, self.emit = self._roster.ids, emit
        self._messages, self._next_id = [], 1
        self.arrival = threading.Event()
        self._lock = threading.RLock()
        self.condition = threading.Condition(self._lock)

    def _recipient(self, value, allow_all=False):
        if allow_all and value == "全体":
            return value
        return self._roster.resolve(value)

    def _visible(self, recipient, unread_only=False):
        result = []
        for message in self._messages:
            if unread_only and recipient in message["read_by"]:
                continue
            if message["to"] in (recipient, "全体") and message["from"] != recipient:
                visible = copy.deepcopy(message)
                visible.pop("read_by", None)
                result.append(visible)
        return result

    @_synchronized
    def send(self, sender, to, text, kind="message", reply_to=None, *, source_task=None):
        sender, to = self._recipient(sender), self._recipient(to, allow_all=True)
        if sender == to:
            raise ValueError("不能给自己发消息或提问")
        text = _text(text, "留言", 1500)
        if kind not in ("message", "question", "request"):
            raise ValueError("消息类型无效")
        if kind == "request" and to == "全体":
            raise ValueError("需要回信的异步请求只能指定一位收件人")
        if reply_to is not None:
            raise ValueError("只有答复可以引用消息")
        if any((m["from"], m["to"], m["kind"], _key(m["text"])) ==
               (sender, to, kind, _key(text)) for m in self._messages):
            return False
        message = {"id": "M%d" % self._next_id, "from": sender, "from_name": self._roster.name(sender),
                   "to": to, "to_name": "全体" if to == "全体" else self._roster.name(to),
                   "text": text, "kind": kind, "reply_to": None, "read_by": set()}
        if kind == "request" and source_task:
            # Only the current dispatch can supply this association, never a
            # model argument or a task number mentioned in the text.
            message["source_task"] = source_task
        self._next_id += 1
        self._messages.append(message)
        if kind == "request":
            self.arrival.set()
        if self.emit:
            event = {k: message[k] for k in
                     ("id", "reply_to", "from", "from_name", "to", "to_name", "text")}
            event["message_kind"] = message["kind"]
            self.emit("team_message", **event)
        self.condition.notify_all()
        visible = copy.deepcopy(message)
        visible.pop("read_by", None)
        return visible

    @_synchronized
    def reply(self, member, message_id, text):
        member = self._recipient(member)
        question = next((row for row in self._messages if row["id"] == message_id), None)
        if question is None or question.get("kind") not in ("question", "request"):
            raise ValueError("需要回复存在的问题")
        if question.get("from") == member:
            raise ValueError("不能回复自己发出的问题")
        if question["to"] != member:
            raise ValueError("只有问题收件人可以回复")
        if any(row.get("kind") == "answer" and row.get("reply_to") == message_id for row in self._messages):
            raise ValueError("问题已回复")
        answer = {"id": "M%d" % self._next_id, "from": member, "from_name": self._roster.name(member),
                  "to": question["from"], "to_name": self._roster.name(question["from"]),
                  "text": _text(text, "答复", 1500), "kind": "answer", "reply_to": message_id,
                  "read_by": set()}
        self._next_id += 1
        self._messages.append(answer)
        if self.emit:
            event = {k: answer[k] for k in
                     ("id", "reply_to", "from", "from_name", "to", "to_name", "text")}
            event["message_kind"] = answer["kind"]
            self.emit("team_message", **event)
        self.condition.notify_all()
        visible = copy.deepcopy(answer)
        visible.pop("read_by", None)
        return visible

    @_synchronized
    def pending_questions(self, recipient, kind="question"):
        recipient = self._recipient(recipient)
        answered = {row.get("reply_to") for row in self._messages if row.get("kind") == "answer"}
        return [copy.deepcopy({k: value for k, value in row.items() if k != "read_by"})
                for row in self._messages
                if row.get("kind") == kind and row["to"] == recipient and row["id"] not in answered]

    def pending_requests(self, recipient):
        # Reading a message in a tool receipt is not an acknowledgement.
        return self.pending_questions(recipient, "request")

    @_synchronized
    def threads(self):
        answers = {row["reply_to"]: row["text"] for row in self._messages if row["kind"] == "answer"}
        return [{"id": m["id"], "from": m["from_name"], "to": m["to_name"], "request": m["text"],
                 "answered": m["id"] in answers, "answer": answers.get(m["id"], "")}
                for m in self._messages if m["kind"] == "request"]

    @_synchronized
    def message_ids(self):
        return {row["id"] for row in self._messages}

    def wait_for_answer(self, question_id, timeout, checkpoint):
        if type(timeout) not in (int, float) or timeout < 0:
            raise ValueError("等待时间无效")
        deadline = time.monotonic() + timeout
        while True:
            checkpoint()
            with self.condition:
                answer = next((row for row in self._messages
                               if row.get("kind") == "answer" and row.get("reply_to") == question_id), None)
                if answer is not None:
                    visible = copy.deepcopy(answer)
                    visible.pop("read_by", None)
                    return visible
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    return None
                self.condition.wait(min(.05, remaining))

    @_synchronized
    def peek(self, recipient):
        return self._visible(self._recipient(recipient), unread_only=True)

    @_synchronized
    def has_unread(self, recipient):
        return bool(self.peek(recipient))

    @_synchronized
    def unread(self, recipient):
        recipient = self._recipient(recipient)
        result = self._visible(recipient, unread_only=True)
        for message in self._messages:
            if message["to"] in (recipient, "全体") and message["from"] != recipient and recipient not in message["read_by"]:
                message["read_by"].add(recipient)
        return result


def team_tools(board, mailbox, member, roster, actor, consult=None, max_consults=6, per_member_consults=3,
               on_handoff=None, host=None, live_ask=None, checkpoint=None, dispatch=None, verify_reply=None):
    tool_roster = _Roster(roster)
    current, actor_id = tool_roster.resolve(member), tool_roster.resolve(actor)
    current_budget = getattr(board, "consult_budget", None)
    if (current_budget is None or
            (current_budget.total == 0 and
             (current_budget.max_consults, current_budget.per_member_consults) != (max_consults, per_member_consults))):
        board.consult_budget = ConsultBudget(max_consults, per_member_consults)

    def result(call):
        if checkpoint:
            checkpoint()
        try:
            if dispatch is not None:
                board.check_dispatch(dispatch, current)
            return {"ok": True, **call()}
        except (KeyError, TypeError, ValueError) as exc:
            return {"ok": False, "error": str(exc) or "参数无效"}

    def create(args):
        def run():
            task, duplicate = board.add_once(args.get("title"), args.get("detail", ""), current,
                                             args.get("assignee"), args.get("depends_on", []),
                                             args.get("needs_write", False))
            if not duplicate and task.get("assignee") and task["assignee"] != current and on_handoff:
                on_handoff(current, task["assignee"], task["title"])
            reply = {"task": task}
            if duplicate:
                reply.update({"duplicate": True, "task_id": task["id"]})
            return reply
        return result(run)
    def claim(args):
        if dispatch:
            return result(lambda: board.report(dispatch, current, args.get("task_id")))
        return result(lambda: {"task": board.claim(args.get("task_id"), current)})
    def complete(args):
        if dispatch:
            return result(lambda: board.report(dispatch, current, args.get("task_id"), "done", args.get("result")))
        return result(lambda: {"task": board.complete(args.get("task_id"), current, args.get("result"))})
    def block(args):
        if dispatch:
            return result(lambda: board.report(dispatch, current, args.get("task_id"), "blocked", args.get("reason")))
        return result(lambda: {"task": board.block(args.get("task_id"), current, args.get("reason"))})
    def listing(args): return result(lambda: {"tasks": board.snapshot()})
    def send(args):
        def run():
            text, target = args.get("text"), args.get("to")
            wants_reply = args.get("request_reply")
            if wants_reply is None:
                wants_reply = bool(target != "全体" and isinstance(text, str)
                                    and re.search(r"[?？]\s*$|请.{0,8}(?:回复|回信|回传)|(?:核对|算好)后告诉我", text)
                                    and not re.search(r"(?:不要|不用|别|无需|不必)(?:回|答)", text))
            if wants_reply and host is not None and tool_roster.resolve(target) == tool_roster.resolve(host):
                raise ValueError("主持人在总结时处理留言，请改发普通留言，或指定执行成员回信。")
            message = mailbox.send(current, target, text, kind="request" if wants_reply else "message",
                                   source_task=dispatch.task_id if dispatch else None)
            receipt = {"message": message, "sent": bool(message)}
            if wants_reply:
                receipt["note"] = "主持人会收齐回信。现在直接给出自己的成果，不等待、不查信、不重复分派。"
            return receipt
        return result(run)
    def check(args): return result(lambda: {"新消息": mailbox.unread(current)})
    def reply(args):
        def run():
            key, text = args.get("message_id"), args.get("text")
            if verify_reply and isinstance(text, str):
                request = next((q for q in mailbox.pending_requests(current) if q["id"] == key),None)
                if request and not verify_reply(request["text"], text):
                    raise ValueError("回信缺少本人的操作回执。请仅回答已核实的事实。")
            return {"message": mailbox.reply(current, key, text)}
        return result(run)

    names = tool_roster.names
    tools = {
        "create_task": (function("create_task", "何时用：需要拆分协作工作时；只能记录任务，不能授权任何写操作；结果会被全体团队成员和计划面板看到。", {"title": {"type": "string", "description": "任务标题"}, "detail": {"type": "string", "description": "任务详情"}, "assignee": {"type": "string", "description": "成员名；省略表示待认领", "enum": names}, "depends_on": {"type": "array", "description": "依赖任务 ID 列表", "items": {"type": "string"}}, "needs_write": {"type": "boolean", "description": "是否需要执行人实际写入"}}, ["title"]), create),
        "claim_task": (function("claim_task", "认领可执行任务；只能改变任务状态，不能授权写操作；结果会被团队看到。", {"task_id": {"type": "string", "description": "格式为 T1"}}, ["task_id"]), claim),
        "complete_task": (function("complete_task", "提交任务结果；不能授权写操作；结果会被团队和计划面板看到。", {"task_id": {"type": "string", "description": "格式为 T1"}, "result": {"type": "string", "description": "完成结果"}}, ["task_id", "result"]), complete),
        "block_task": (function("block_task", "标记任务受阻并说明原因；不能授权写操作；结果会被团队看到。", {"task_id": {"type": "string", "description": "格式为 T1"}, "reason": {"type": "string", "description": "受阻原因"}}, ["task_id", "reason"]), block),
        "list_tasks": (function("list_tasks", "查看共享任务板；只读，不授权写操作；结果只返回给当前成员。", {}, []), listing),
        "send_message": (function("send_message", "异步留言后继续自己的工作。要同事核对并回信就设 request_reply 为 true，指定一位执行成员。消息不能授权操作。",
                                  {"to": {"type": "string", "description": "收件成员名或全体", "enum": names + ["全体"]},
                                   "text": {"type": "string", "description": "留言或具体的子问题"},
                                   "request_reply": {"type": "boolean", "description": "是否需要在原消息下回信。仅通知填 false。"}},
                                  ["to", "text"]), send),
        "check_messages": (function("check_messages", "立即查看实时信箱的未读留言和问题；只读，不授权任何操作。", {}, []), check),
        "reply_message": (function("reply_message", "按编号回复发给你的异步请求或实时问题。回信只提供信息，不能授权操作。", {"message_id": {"type": "string", "description": "问题消息 ID，如 M1"}, "text": {"type": "string", "description": "答复正文"}}, ["message_id", "text"]), reply),
    }
    if host is not None and current == tool_roster.resolve(host):
        if board.max_tasks and not board.snapshot():
            def plan(args):
                def run():
                    tasks = board.plan(current, args.get("tasks"), args.get("summary", ""))
                    if on_handoff:
                        for task in tasks:
                            on_handoff(current, task["assignee"], task["title"])
                    return {"tasks": tasks}
                return result(run)
            row = copy.deepcopy(tools["create_task"][0]["function"]["parameters"])
            row["required"] = ["title", "assignee"]
            row["properties"]["assignee"] = {"type": "string", "enum": [
                tool_roster.name(mid) for mid in tool_roster.ids if mid != current]}
            row["properties"]["reply_to_task"] = {"type": "string", "description":
                "仅回信人填写，必为已有的前序任务编号。第一项和发信项必须省略。"}
            tools["plan_tasks"] = (function(
                "plan_tasks", "空任务板一次提交全部分工。按数组顺序编号 T1、T2 等，depends_on 只能引用前面的任务。"
                "整组验证成功才派工，不能授权写操作。",
                {"tasks": {"type": "array", "minItems": 1, "maxItems": board.max_tasks, "items": row,
                           "description": "仅列执行成员各自的具体工作。不要向执行成员分派主持人的汇总。"},
                 "summary": {"type": "string", "description": "主持人最终汇总的要求，系统固定在所有执行任务之后安排。"}},
                ["tasks"]), plan)
        def cancel(args):
            return result(lambda: {"task": board.cancel(args.get("task_id"), reason=args.get("reason"))})
        def reassign(args):
            return result(lambda: {"task": board.assign(args.get("task_id"), args.get("assignee"))})
        tools["cancel_task"] = (function("cancel_task", "主持人取消重复或不再需要的任务；不授权写操作。", {"task_id": {"type": "string", "description": "任务 ID"}, "reason": {"type": "string", "description": "取消原因"}}, ["task_id", "reason"]), cancel)
        tools["reassign_task"] = (function("reassign_task", "主持人调整任务负责人；需写入的任务仍只能交给执行人。", {"task_id": {"type": "string", "description": "任务 ID"}, "assignee": {"type": "string", "description": "新负责人", "enum": names}}, ["task_id", "assignee"]), reassign)
    if consult is not None:
        def ask(args):
            def run():
                to, question = board._member(args.get("to")), _text(args.get("question"), "问题", 1000)
                if to == current:
                    raise ValueError("咨询对象不存在或不能咨询自己")
                # Reserve before a potentially blocking live question.  Kickoff and
                # review calls run concurrently, so checking now and consuming only
                # after the answer would let several callers oversubscribe the same
                # bounded budget.
                board.consult_budget.consume(current)
                response = live_ask(to, question) if live_ask is not None else consult(to, question)
                if isinstance(response, dict) and "answer" in response:
                    answer = response.get("answer")
                    extra = {key: response[key] for key in
                             ("mode", "question_id", "reply_to", "ok", "error") if key in response}
                else:
                    answer, extra = response, {"mode": "consult"}
                return {"to": to, "to_name": board._roster.name(to), "question": question,
                        "answer": answer, **extra}
            return result(run)
        tools["ask_member"] = (function("ask_member", "同步咨询另一位成员；只能获得只读答复，不能授权写操作；答复会返回当前成员并记录团队事件。", {"to": {"type": "string", "description": "被咨询成员名", "enum": names}, "question": {"type": "string", "description": "咨询问题"}}, ["to", "question"]), ask)
    return tools
