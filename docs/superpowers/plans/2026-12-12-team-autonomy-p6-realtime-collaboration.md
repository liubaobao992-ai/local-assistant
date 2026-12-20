# P6 团队自治实时协作 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让团队自治模式中的成员能并行脑暴和执行、向正在工作的真实同事实时提问、交叉复核并追加修复，同时保持 actor-only 写入、全部上限和中途控制。

**Architecture:** 在 `team_board.py` 扩展可等待的线程化 `Mailbox` 和主持人任务管理工具；在 `team_loop.py` 引入运行成员/waits-for 协调器，用三个显式并行阶段驱动 kickoff、execute 和 review。所有工具回执通过现有 `Session.trace` 就地附加信箱数据，不修改 `agent.py`；Swift 层宽松持久化新字段并把问答按 `reply_to` 组线程。

**Tech Stack:** Python 3.9 `threading` / `concurrent.futures` / `unittest`；Swift 5 / SwiftUI / Codable；本机 OpenAI-compatible Sushi Qwen 冒烟。

**Spec:** `docs/team-autonomy-plan.md` §5。

## Global Constraints

- Python 3.9；不使用 `match`、`X | Y` 等 3.10+ 语法。
- `rules.parallelism` 在 team 模式默认 `min(4, 成员数 - 1)`，硬上限 4；`askTimeout` 默认 90，硬上限 300。
- kickoff 与 peerReview 默认开启；peer review 最多一轮，互评修复最多再派发一轮。
- 消息、问答和互评不授权写入；只有当前用户消息 + actor 可写；同时写任务最多 1。
- 保留 smart / discussion / mention / independent / debate / workflow 和旧存档行为。
- 不修改用户真实配置，不安装或覆盖 `/Applications` 应用，不 git commit。

## Review Focus

- 目标在 HTTP 模型请求中而不是工具续转中时，新问题要么由下一次工具回执携带，要么会话结束后追加回复，不得静默丢失。
- Redirect/停止恰好发生在 `Condition.wait` 时，等待者应在短周期内 checkpoint 并解开，不遗留 waits-for 边。
- 多个 ready 写任务指派给同一 actor 时不应重入会话或同时获得写权；只读任务不应被全局串行。
- review 中作者作为答疑者与复核者同时在线时，轮转配对不自评，新修复任务不引发第二轮 review。
- 旧 Swift 存档的 `team_message/team_consult` 缺少 id/kind/reply_to/mode/phase 时仍能加载，无主问题的答案仍可见。

---

### Task 1: 线程化 Mailbox 与主持人任务管理

**Files:**
- Modify: `team_board.py`
- Test: `test_team_board.py`

**Interfaces:**
- Produces: `Mailbox.send(..., kind="message", reply_to=None) -> dict | False`；`Mailbox.reply(member, message_id, text) -> dict`；`Mailbox.wait_for_answer(question_id, timeout, checkpoint) -> dict | None`；`Mailbox.pending_questions(member) -> list`。
- Produces: `team_tools(..., host=None, live_ask=None, checkpoint=None)` 中的 `check_messages/reply_message/cancel_task/reassign_task`。

- [x] 先写消息字段、回复关联、Condition 等待、非收件人不得回复、主持人取消/改派权限的失败测试。
- [x] 运行 `/usr/bin/python3 -B -m unittest test_team_board.py`，确认因缺少 P6 行为而 RED。
- [x] 最小实现 Mailbox 与工具，保留旧 `send/unread/peek` 兼容调用。
- [x] 重跑 `test_team_board.py`，确认 GREEN。

### Task 2: 并行 kickoff 与主持人规划

**Files:**
- Modify: `team_loop.py`
- Test: `test_team_loop.py`

**Interfaces:**
- Consumes: Task 1 的线程安全任务板和信箱工具。
- Produces: `team_phase` kickoff/plan 事件；`run_team(...)["kickoff"]`。

- [x] 用两个成员共用 `threading.Barrier(2)` 的可控模型写并发 kickoff RED 测试。
- [x] 实现并行 kickoff，提示成员必须先说明理解/可贡献部分，再按需调用协作工具。
- [x] 实现主持人读取完整 kickoff + board 后去重/补缺/取消/改派；关闭 kickoff 时走旧规划路径。
- [x] 运行相关 Python 测试至 GREEN。

### Task 3: 实时问答协调器与工具回执信箱

**Files:**
- Modify: `team_loop.py`
- Modify: `team_board.py` only for API adjustments driven by tests
- Test: `test_team_loop.py`
- Test: `test_team_board.py`

**Interfaces:**
- Produces: run-scoped coordinator with `online/offline/ask/finish_session`；waits-for 图与 `mode` 结果。
- Produces: trace wrapper that mutates every tool receipt with `新消息` before `Session` serializes it back to the model.

- [x] 写 A 等 B、B 的工具回执看到问题并 `reply_message`、A 收到 live 答复的 Event/Barrier RED 测试。
- [x] 写互相等待走 consult、立即超时走 timeout、会话结束追加原 Session 回答的 RED 测试。
- [x] 写 checkpoint 抛 Redirect/Stop 异常能打断 wait 且清除 waits-for 的 RED 测试。
- [x] 最小实现协调器、`ask_member` 模式、会话收尾回答与 trace 回执注入。
- [x] 运行聚焦测试及 `test_agent.py`，确认未修改通用 Session 行为。

### Task 4: 并发 execute、写单槽与互评修复

**Files:**
- Modify: `team_loop.py`
- Test: `test_team_loop.py`
- Test: `test_team_mode.py`

**Interfaces:**
- Produces: team-default parallelism；每批 one-task-per-member 调度；写槽；rotation review pairings；`run_team(...)["reviews"]`。

- [x] 写写任务峰值为 1且与只读任务重叠的 Barrier/Event RED 测试。
- [x] 写 review 轮转配对不自评、作者答疑在线、review 新建修复任务仅再派发一轮的 RED 测试。
- [x] 实现并发 execute/review 和有界 repair dispatch，继续使用 actor-only 的 `allowed=None`。
- [x] 将 kickoff、question→answer、review、分歧/未解决项放入 summary context，调整提示词禁止主持人隐去缺口。
- [x] 运行 `test_team_loop.py test_team_mode.py`至 GREEN。

### Task 5: Swift 协议兼容与原生阶段/问答线程 UI

**Files:**
- Modify: `desktop/Engine.swift`
- Modify: `desktop/Workspace.swift`
- Modify: `desktop/Activity.swift`
- Modify: `desktop/TeamBook.swift`
- Modify: `desktop/TeamPanel.swift`
- Modify: `desktop/TeamActivity.swift`
- Test: `desktop/tests/ActivityTests.swift`

**Interfaces:**
- Produces: `TeamMessage.kind/replyTo` with legacy defaults；`TeamConsult.mode/replyTo`；`Turn.teamPhase`；`EngineEvent` 新字段宽松解码。

- [x] 先扩展 Swift fixture：新事件线程字段、team_phase 持久化、旧 JSON 缺字段的兼容 RED。
- [x] 实现 Codable 模型、Workspace 去重/归档和 Activity 摄取。
- [x] 按 UIplus 原生 Operate 流程局部修改 TeamActivity：阶段标签，问题主行 + 答案缩进，普通消息不混入问答。
- [x] 增加 kickoff/peerReview/askTimeout 规则的旧存档默认与有界 payload。
- [x] 运行 `bash desktop/tests/run.sh` 和非安装 Swift 编译检查至 GREEN。

### Task 6: 全量回归与真实模型双场景冒烟

**Files:**
- Modify: `README.md` if P6 user-facing behavior is undocumented
- Create outside repo: `/tmp/team_smoke_run.py`
- Create outside repo: `/tmp/team_smoke/calc.py`
- Create outside repo: `/tmp/team_smoke/test_calc.py`
- Create outside repo: `/tmp/team_smoke_events.jsonl`

- [x] 运行 `/usr/bin/python3 -B -m unittest discover -p 'test_*.py'`。
- [x] 运行 `bash desktop/tests/run.sh` 和非安装 Swift 编译检查。
- [x] 读取 `agent.py/model_providers.py/README.md` 并现场探测本机回环模型；不改用户配置。
- [x] 写 `/tmp/team_smoke_run.py`，运行 4 人 A 只读分析和 B 写入修复两场景，把逐事件 JSONL 写入指定路径。
- [x] 统计 kickoff 重叠、live/consult/timeout、互相派活、review、写入人、测试、耗时和模型调用数，提取典型问答片段。
- [x] 如冒烟暴露工具不调用/问题不回复/主持人代答，先写回归 RED，再改进提示词或有界容错并重跑对比。
- [x] 运行 UIplus 的原生源码/编译验收；机械 detector 仅对受支持的 web 目标适用，SwiftUI 不用 HTML 检查代替。
