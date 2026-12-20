"""Structured Codex-style work plan tracking and single-turn / team execution checklists."""

import copy
import re
import threading
import uuid

from tool_catalog import function

VALID_STATUSES = ("pending", "in_progress", "completed", "blocked")
STATUS_LABELS = {
    "pending": "待处理",
    "in_progress": "进行中",
    "completed": "已完成",
    "blocked": "受阻",
}
MAX_PLAN_STEPS = 12


def needs_structured_plan(prompt):
    """Heuristic: encourage an upfront work plan on multi-stage engineering or verification tasks."""
    text = (prompt or "").strip()
    if len(text) < 6:
        return False
    if re.search(r"计划|规划|步骤|分步|拆解|路线图|plan|roadmap|checklist", text, re.I):
        return True
    if len(text) < 16:
        return False
    action_hits = len(re.findall(
        r"读取|定位|搜索|修改|重构|新增|实现|编写|修复|补全|测试|验证|编译|构建|检查|核对|对比|分析|优化|迁移",
        text,
    ))
    return action_hits >= 2 or (len(text) >= 72 and action_hits >= 1)


PLAN_GUIDANCE = (
    "\n处理跨文件修改、实现再验证或多步排查任务时，先调用 update_plan 建立 2 至 8 步简明工作计划（将第一步设为 in_progress），"
    "每完成关键阶段及时更新状态（同时最多一步为 in_progress），并在改动代码后安排测试或核对步骤，收尾前将已完成项标为 completed。"
    "简单问答、寒暄或单步查询无需调用 update_plan。"
)


def normalize_plan_steps(raw_steps, known_owners=None, default_owner=None):
    if not isinstance(raw_steps, list) or not 1 <= len(raw_steps) <= MAX_PLAN_STEPS:
        raise ValueError(f"计划步骤需要 1 至 {MAX_PLAN_STEPS} 项")
    normalized = []
    active_seen = False
    for idx, item in enumerate(raw_steps, 1):
        if not isinstance(item, dict):
            raise ValueError(f"第 {idx} 项步骤须为对象")
        title = str(item.get("step") if "step" in item else item.get("title", "")).strip()
        title = re.sub(r"\s+", " ", title)
        if not 1 <= len(title) <= 160:
            raise ValueError(f"第 {idx} 项步骤说明需为 1 至 160 个字符")
        status = str(item.get("status") or "pending").strip()
        if status not in VALID_STATUSES:
            raise ValueError(f"第 {idx} 项步骤状态无效：{status}")
        # Keep Codex discipline: at most one in_progress step unless parallel owners are distinct.
        owner = str(item.get("owner") or "").strip()[:24]
        if known_owners is not None and owner and owner not in known_owners:
            owner = ""
        if not owner and default_owner:
            owner = default_owner[:24]
        if status == "in_progress":
            if active_seen and not owner:
                status = "pending"
            active_seen = True
        step_id = str(item.get("id") or f"step-{idx}")[:36]
        note = str(item.get("note") or "").strip()[:240]
        entry = {"id": step_id, "title": title, "status": status}
        if owner:
            entry["owner"] = owner
        if note:
            entry["note"] = note
        normalized.append(entry)
    return normalized


class WorkPlanTracker:
    """Thread-safe work plan state shared within a direct turn or across a group turn."""

    def __init__(self, emit=None, known_owners=None):
        self._emit = emit
        self._known_owners = set(known_owners) if known_owners else None
        self._lock = threading.Lock()
        self._steps = []
        self._explanation = ""
        self._revision = 0

    @property
    def steps(self):
        with self._lock:
            return copy.deepcopy(self._steps)

    @property
    def summary_counts(self):
        with self._lock:
            total = len(self._steps)
            done = sum(1 for s in self._steps if s["status"] == "completed")
            active = next((s["title"] for s in self._steps if s["status"] == "in_progress"), "")
            return total, done, active

    def seed_team_steps(self, items, explanation=""):
        """Initialize or replace the plan from the team coordinator's structured decomposition."""
        cleaned = normalize_plan_steps(items, known_owners=self._known_owners)
        with self._lock:
            self._steps = cleaned
            self._explanation = (explanation or "").strip()[:240]
            self._revision += 1
            snapshot = copy.deepcopy(self._steps)
            note = self._explanation
        self._publish(snapshot, note, member=None)
        return snapshot

    def set_step_status(self, step_ids, status, note=""):
        """Publish a coordinator-owned transition, including all members starting a layer."""
        ids = set(step_ids)
        if status not in VALID_STATUSES:
            raise ValueError("无效的计划状态")
        with self._lock:
            targets = [step for step in self._steps if step["id"] in ids]
            if len(targets) != len(ids):
                raise ValueError("工作计划中找不到指定步骤")
            if not targets:
                return
            for step in targets:
                step["status"] = status
                if note:
                    step["note"] = note[:240]
                else:
                    step.pop("note", None)
            self._revision += 1
            snapshot = copy.deepcopy(self._steps)
            explanation = self._explanation
        self._publish(snapshot, explanation, member=None)

    def advance_owner(self, owner_name, phase="reply"):
        """Sync team schedule transitions onto matching owner steps if the model hasn't already."""
        if not owner_name:
            return
        with self._lock:
            if not self._steps:
                return
            changed = False
            if phase == "summary":
                for step in self._steps:
                    if step["status"] in ("pending", "in_progress"):
                        step["status"] = "completed"
                        changed = True
            else:
                target_idx = next(
                    (i for i, s in enumerate(self._steps)
                     if s.get("owner") == owner_name and s["status"] in ("pending", "in_progress")),
                    None,
                )
                if target_idx is not None:
                    for i, step in enumerate(self._steps):
                        if i < target_idx and step["status"] == "in_progress":
                            step["status"] = "completed"
                            changed = True
                        elif i == target_idx and step["status"] != "in_progress":
                            step["status"] = "in_progress"
                            changed = True
            if not changed:
                return
            self._revision += 1
            snapshot = copy.deepcopy(self._steps)
            note = self._explanation
        self._publish(snapshot, note, member=None)

    def complete_owner(self, owner_name):
        if not owner_name:
            return
        with self._lock:
            if not self._steps:
                return
            changed = False
            for step in self._steps:
                if step.get("owner") == owner_name and step["status"] == "in_progress":
                    step["status"] = "completed"
                    changed = True
                    break
            if not changed:
                return
            self._revision += 1
            snapshot = copy.deepcopy(self._steps)
            note = self._explanation
        self._publish(snapshot, note, member=None)

    def update(self, raw_steps, explanation="", *, actor_name=None, actor_id=None):
        cleaned = normalize_plan_steps(raw_steps, known_owners=self._known_owners, default_owner=actor_name)
        note = str(explanation or "").strip()[:240]
        with self._lock:
            # Preserve existing stable step IDs when titles match so SwiftUI animates smoothly.
            by_title = {s["title"]: s["id"] for s in self._steps}
            used_ids = set()
            for idx, item in enumerate(cleaned, 1):
                reused = by_title.get(item["title"])
                if reused and reused not in used_ids:
                    item["id"] = reused
                elif item["id"] in used_ids:
                    item["id"] = f"step-{idx}-{uuid.uuid4().hex[:6]}"
                used_ids.add(item["id"])
            self._steps = cleaned
            if note:
                self._explanation = note
            self._revision += 1
            snapshot = copy.deepcopy(self._steps)
            current_note = self._explanation
        self._publish(snapshot, current_note, member=actor_id)
        done = sum(1 for s in snapshot if s["status"] == "completed")
        active = next((s["title"] for s in snapshot if s["status"] == "in_progress"), None)
        return {
            "ok": True,
            "total": len(snapshot),
            "completed": done,
            "active": active,
            "plan": snapshot,
        }

    def context_snapshot(self):
        with self._lock:
            if not self._steps:
                return None
            return [
                {
                    "步骤": s["title"],
                    "状态": STATUS_LABELS.get(s["status"], s["status"]),
                    **({"负责人": s["owner"]} if s.get("owner") else {}),
                    **({"备注": s["note"]} if s.get("note") else {}),
                }
                for s in self._steps
            ]

    def _publish(self, snapshot, explanation, member=None):
        if self._emit:
            payload = {"plan": snapshot}
            if explanation:
                payload["detail"] = explanation
            if member:
                payload["member"] = member
            self._emit("plan", **payload)


def plan_tool(tracker, *, actor_name=None, actor_id=None):
    """Return a conversation_tools entry for `update_plan` bound to this speaker."""
    spec = function(
        "update_plan",
        "创建或更新当前任务的结构化工作计划。多步任务先建立 2 至 8 个清晰步骤并将当前步设为 in_progress；每次推进后更新状态，收尾前将完成项标为 completed。",
        {
            "explanation": {
                "type": "string",
                "description": "可选，一句话说明本次计划拆解或调整原因（限 240 字）",
            },
            "plan": {
                "type": "array",
                "minItems": 1,
                "items": {
                    "type": "object",
                    "properties": {
                        "step": {"type": "string", "description": "简明可核对的步骤标题，限 160 字"},
                        "status": {
                            "type": "string",
                            "enum": list(VALID_STATUSES),
                            "description": "pending 待处理 · in_progress 进行中 · completed 已完成 · blocked 受阻",
                        },
                        "owner": {"type": "string", "description": "可选，负责该步骤的成员名字"},
                        "note": {"type": "string", "description": "可选，简短进展或阻塞说明"},
                    },
                    "required": ["step", "status"],
                    "additionalProperties": False,
                },
            },
        },
        ["plan"],
    )

    def execute(args):
        try:
            return tracker.update(
                args["plan"],
                args.get("explanation", ""),
                actor_name=actor_name,
                actor_id=actor_id,
            )
        except ValueError as exc:
            return {"ok": False, "code": "invalid_arguments", "error": str(exc)}

    return {"update_plan": (spec, execute)}
