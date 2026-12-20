# 群聊团队自治协作 · 设计与实施计划

架构师：Claude（调度）｜实现：Codex｜日期：2026-12-12

## 1. 问题

当前 `group_chat._round` 是「主持人预排顺序的流水线」：
- `smart_plan` 一次性决定发言顺序，之后成员只能被动轮流发言。
- 成员之间唯一的协作手段：`handoff_to_member`（单向、每轮最多额外 2 次、每条边一次）和 `request_revision`（最多 2 次）。
- 没有共享任务池：成员不能拆分子任务、认领任务、给同事派活。
- 没有成员间通信：不能向同事提问并拿到答复，也没有留言/信箱。

目标：让成员在一轮内**自主交流、自主拆分和分配工作**，同时保留现有安全边界（只有当前用户消息能授权写操作、只有执行人能写、预算/中途控制/验收门禁照常生效）。

## 2. 总体方案：新增「团队自治」模式 `mode == "team"`

不改动现有 smart / discussion / mention / independent / debate / workflow 的行为（现有 278 项测试必须全部保持通过）。新增一个模式，由用户在群设置中选择，或由 `smart_plan` 返回 `"mode":"team"` 时启用（仅当多人、任务需要拆分时）。

新模块：`team_board.py`（纯数据与工具，无模型调用，便于单测）＋ `team_loop.py`（调度循环）。`group_chat._round` 只在 `mode == "team"`（或 planner 选择 team）时把控制权交给 `team_loop.run_team(...)`。

### 2.1 共享任务板 `TaskBoard`（team_board.py）

```
Task: id("T1".."Tn"), title(≤120), detail(≤600), creator, assignee(成员id或None),
      status: pending | in_progress | blocked | done | cancelled,
      depends_on: [task id], result(≤1500), needs_write(bool), attempts(int)
```
方法：`add / claim / assign / start / complete / block / cancel / ready_tasks() / snapshot() / is_settled()`。
约束：每轮任务上限 `rules.maxTasks`（默认 8，硬上限 12）；依赖必须已存在且无环；同一任务最多 `attempts` 2 次；`needs_write` 任务只能分给执行人（actor），否则拒绝并给出原因。
每次变化通过 `emit("team_board", tasks=snapshot)` 推送，并同步到现有 `WorkPlanTracker`（复用 UI 的计划面板：任务→step，status 映射 pending/in_progress/completed/blocked）。

### 2.2 成员可用的协作工具（conversation_tools，形如 `{name: (spec, fn)}`，与 handoff_tool 同一约定）

| 工具 | 作用 |
| --- | --- |
| `create_task(title, detail, assignee?, depends_on?, needs_write?)` | 拆分子任务并可直接指派给某位同事；不指派则进入待认领 |
| `claim_task(task_id)` | 认领一个待认领且依赖已完成的任务 |
| `complete_task(task_id, result)` | 交付结果（只能完成分给自己的任务） |
| `block_task(task_id, reason)` | 标记受阻并说明需要谁提供什么 |
| `list_tasks()` | 查看任务板 |
| `send_message(to, text)` | 给同事留言（异步），对方下次发言时在「收到的留言」里看到；`to` 可为成员名或 "全体" |
| `ask_member(to, question)` | **同步咨询**：立即以对方身份、只读、无协作工具地运行一次简短推理，答复作为工具结果返回。每轮每人最多 3 次、全轮最多 `rules.maxConsults`（默认 6），不可嵌套（被咨询者不再拥有 ask_member），计入 TurnBudget |

所有工具的参数与回执都是**数据**，不能授权写操作——沿用现有原则。

### 2.3 调度循环 `run_team`（team_loop.py）

1. **开局拆解**：主持人（members[0]）带 `create_task` 等工具做一次发言，把用户目标拆成任务并按职责指派（不回答问题本身）。若主持人没建任何任务，回退为把整个目标作为 T1 指派给最合适成员（执行人或 members[1]）。
2. **派发循环**（最多 `rules.maxTeamRounds`，默认 6，硬上限 10）：
   - 取所有 `ready_tasks()`（依赖已 done，有 assignee 或可自动分配）。无 assignee 的任务：按「职责关键词匹配 → 当前负载最少」自动分配；`needs_write` 只给执行人。
   - 只读任务可按 `rules.parallelism` 并行（复用 `parallel_answers` 或同样的线程模型）；写任务串行且只由执行人运行，工具权限与现有 `allowed` 规则一致（`wants_mutation` 且 member==actor 才 `allowed=None`）。
   - 每位成员发言时上下文包含：用户消息、自己的任务、任务板快照、收到的留言、本轮工具回执、已完成任务的结果。拥有 2.2 的全部工具。
   - 成员发言结束但未 `complete_task`：自动把其回复作为 result 标记 done（并记录 `auto_completed`）。
   - 新留言会唤醒收件人：若收件人当前没有任务，为其生成一个「回复留言」的轻量任务（计入上限）。
   - `control.checkpoint()` 在每次派发前调用，以支持中途 Redirect / 停止；预算耗尽（TurnBudget）时停止派发。
3. **收敛**：`is_settled()`（无 pending/in_progress 且无未读留言）或轮数/预算耗尽 → 主持人以 `summary` 阶段总结，上下文包含任务板与各任务结果，并如实列出未完成/受阻项。
4. **验收门禁**：若 `delivery` 存在且执行人发生了写入，沿用现有 `delivery.verify` 流程。

### 2.4 事件（供桌面端/手机显示）

新增 `control.emit` 事件：`team_board`（任务板快照）、`team_message`（from, to, text）、`team_consult`（from, to, question, answer 摘要）。已有 `speak` / `handoff` / `schedule` 照常使用。trace 记录这些工具调用但不放进 evidence（与 handoff 相同处理）。

### 2.5 防失控

- 任务数、轮数、咨询数、每人发言次数（复用 `maxReplies`）全部有上限。
- 循环检测：同一 (from,to,text 归一化) 留言重复不投递；任务标题归一化去重。
- 任何时候 `state.readonly` / `state.discussion_only` 为真时：无写权限、无工作区工具，但协作工具保留。

## 3. 分阶段实施（每阶段：先写测试 → 实现 → 全量测试通过 → 停下汇报）

- **P1 任务板与工具**：`team_board.py` + `test_team_board.py`。纯逻辑，覆盖：增删改状态、依赖/环检测、上限、needs_write 只能给执行人、去重、留言信箱、snapshot、与 WorkPlanTracker 的同步。
- **P2 调度循环**：`team_loop.py` + `test_team_loop.py`，用假模型（参照 test_team.py / test_smart_group.py 的 fake model 写法）覆盖：主持人拆解并指派、成员互相 create_task 派活、send_message 唤醒、ask_member 同步问答与次数限制、并行只读、写任务只给执行人、预算/轮数耗尽收敛、Redirect 中断、主持人总结包含任务结果。
- **P3 接入群聊**：`group_chat` 增加 `"team"` 模式（participants 的合法 mode 列表、smart_plan 可返回 team），bridge/远程协议若校验 mode 列表需同步；现有测试全部通过。
- **P4 桌面端**：Swift 侧群设置可选「团队自治」，LiveGroup 展示任务板与成员间留言/咨询事件；`desktop/tests/run.sh` 通过；README 增补使用说明。

## 4. 约束

- Python 3.9（不可用 `match`、`X | Y` 类型注解等 3.10+ 语法）。
- 运行测试：`/usr/bin/python3 -B -m unittest discover -p 'test_*.py'`；桌面：`bash desktop/tests/run.sh`。
- 不要提交 git、不要改动无关文件、不要删除现有测试。

## 5. P6 实时协作

P6 把「团队自治」从有共享任务板的有界调度，升级为成员能够同时思考、实时问答、交叉复核的协作循环。消息、问答和互评仍只是数据，不扩大任何工具或写入授权。

### 5.1 同时思考：开局并行脑暴

- 主持人宣布目标后，所有非主持人成员以 `phase: "kickoff"` **并行**发言一次。
- 每位成员说明自己对目标的理解与可贡献部分，可使用 `create_task`（指派给自己或他人）、`send_message`、`ask_member`。Kickoff 工具面不暴露 `claim_task` / `complete_task` / `block_task`，防止脑暴时提前把任务改成 `in_progress` 而跳过正式执行。
- 主持人在所有脑暴完成后同时看到脑暴内容与当前任务板，负责去重、补缺和调整指派，然后进入执行。
- `TaskBoard` 增加主持人可取消重复任务和改派任务的能力；主持人的工具显式受身份检查，普通成员不能借用。
- `rules.kickoff` 默认 `true`；关闭时保留 P1–P4 的主持人先拆解兼容路径。

### 5.2 并发执行

- 每轮从所有 `ready_tasks()` 中选出可运行任务，不同成员的任务同时运行。
- 团队模式中 `rules.parallelism` 默认 `min(4, 成员数 - 1)`，硬上限为 4。
- 写任务同一时刻最多一个，且只能由 `actor` 执行；写任务可与其他成员的只读任务并发。
- 当本轮 `can_write` 为真、任务已指派给 `actor`，且标题/详情经 `group_chat.asks_to_act` 判定需要操作时，调度器自动将漏填的 `needs_write` 提升为真。此容错只对 `actor` 生效，不会给其他成员扩权。
- 同一成员一批只执行一项任务，后续就绪任务进入下一轮，避免同一会话身份并发重入。

### 5.3 实时信箱

- `Mailbox` 增加 `threading.Condition`。消息具有稳定 `id`、`kind: message | question | answer` 和可选 `reply_to`，并保留 `from/from_name/to/to_name/text`。
- 正在运行的成员在**每一次工具调用回执**中自动收到新到的未读消息，统一放在回执字段 `新消息`。
- 新增 `check_messages()` 与 `reply_message(message_id, text)`。回复必须引用一条发给自己的 `question`，不能伪造关联。
- `send_message`、`ask_member` 和 `reply_message` 都拒绝给自己发送或自问自答；全体广播仍不会回流给发件人。
- 不修改 `agent.py` 的通用工具循环。`team_loop` 在 `Session.trace` 包装层修改当次回执字典，为协作工具和工作区工具统一附加未读消息；`check_messages` 则直接返回同一信箱数据。这是能覆盖工作区工具回执的最小侵入方案。

### 5.4 实时提问 `ask_member(to, question)`

- 若对方当前正在运行：以 `kind: "question"` 投递到对方信箱，提问者等待对方用 `reply_message` 回答。等待期间每个短轮询调用提问者 `checkpoint`，使 Stop / Redirect 可及时生效。
- `rules.askTimeout` 默认 90 秒，硬上限 300 秒。
- 运行期维护 waits-for 图。若对方直接或间接正在等待提问者，或对方不在运行，则不阻塞，改走既有「以对方身份 + 只读」的同步咨询回退。
- `ask_member` 回执明确标注 `mode: "live" | "consult" | "timeout" | "failed"`，并包含 `question_id`、问题与答复。咨询会话、实时等待或结束补答的普通异常转为 `{ok:false, mode:"failed", error}`，不拖垮整轮。
- 同步咨询严格只读，最多允许 4 次查证工具调用，之后强制无工具直接作答。咨询者不得探查权限或代替原任务执行。
- 对方会话结束时若仍有未回答提问，先在对方原 `Session` 上追加一次简短的「回复未答提问」调用，保留原上下文并使用 `reply_message`。若仍未回复，则用同步咨询回退并投递答案；若超过等待上限，返回明确超时说明。
- 不论 `live`、`consult`、`timeout` 或 `failed`，调用尝试都受共享 `ConsultBudget` 约束；追加回复会占用 `TurnBudget` 的模型调用，但不重复消耗一次咨询配额。`BudgetExceeded` / Redirect / 取消是控制流，仍必须向上中止。

### 5.5 互评与追问

- `rules.peerReview` 默认 `true`，每轮最多一轮互评。
- 首轮任务收敛后，每位参与成员并行复核另一位成员的结果；按成员顺序轮转配对，不复核自己。Review 同样不暴露 `claim_task` / `complete_task` / `block_task`，只能建修复任务、读任务板、留言和问答。
- 互评上下文包含被复核者的任务与结果。复核者可用 `ask_member` 追问作者；作者在互评阶段以「答疑」身份在线。它的主要复核生成完成后，原 `Session` 仍保留到同轮其他复核者收敛，期间循环处理晚到问题，避免「检查一次就离线」的竞态。
- 复核者可用 `create_task` 提出修复任务，仍受 `maxTasks`、写入执行人与依赖约束限制。
- 若互评产生新的就绪修复任务，再运行一轮派发；不再启动第二轮互评，然后进入总结。

### 5.6 主持人总结上下文

主持人的 `summary` 上下文在 P1–P4 任务板与验收信息之上新增：

- 脑暴要点（成员、理解、拟贡献内容）。
- 问答记录（`question → answer`，含 `mode`）。
- 互评配对与互评意见。
- 任务结果之间的分歧、未回答问题、受阻、取消和其他未解决项。主持人必须如实列出，不能用流畅总结隐去分歧。
- 程序会扫描任务结果、脑暴与互评文本中的 `M\d+`，对照当轮信箱的真实 ID。不存在的引用会进入「协作证据校验」，主持人必须显式标注为不可信，不得当作交叉确认。

### 5.7 事件与桌面端

- `team_message` 增加 `id/kind/reply_to/from_name/to_name`，保留旧的 `from/to/text` 字段。由于事件包顶层 `kind` 已用于判别 `team_message`，线上 JSON 将消息子类型传为 `message_kind`；Mailbox 和 Swift 归档模型仍命名为 `kind`。
- 新增 `team_phase { phase: kickoff | plan | execute | review | summary }`。
- `team_consult` 增加 `id`、`mode`、可选 `reply_to/error`，并保留旧的 `from/to/question/answer/from_name/to_name`。桌面端将 `failed` 显示为失败并展示错误，旧存档的 `error` 默认为空。
- `desktop/Engine.swift` 宽松解码新字段；`Workspace` 将协作阶段、线程化问答与旧事件一起持久化，缺失新字段的旧存档仍可解码。
- `desktop/TeamActivity.swift` 显示当前协作阶段；问题为主行，答案按 `reply_to` 缩进挂在对应问题下。普通留言继续独立显示，无法关联的旧答案以兼容行显示而不丢弃。

### 5.8 安全、上限与中断

- 消息、提问、答案、脑暴和互评都是模型可见数据，不能授权工作区写入、命令、MCP 或应用操作。
- 只有当前用户消息可以授权行为；只有 `actor` 可获得当前用户已授权的写入工具。
- `maxTasks/maxTeamRounds/maxConsults/perMemberConsults/maxReplies/maxCalls/maxTokens/seconds`、写任务单槽和并发硬上限全部继续生效。
- 所有 `Condition` 等待都使用短超时循环并调用 `checkpoint`。Stop 导致进程/工作线程取消时不继续投递；Redirect 通过 checkpoint 异常及时解开整个当前团队轮次。
- 普通成员任务的 `Session` 如达到步数上限等而抛出非控制流 `AgentError`，只将该任务终止性标记为 `blocked`，其他并发成员继续，总结如实列出原因。
- 主持人规划会话如因任务上限后重复调用等非控制流 `AgentError` 受阻，保留已创建的任务并继续执行；告警写入总结上下文。Redirect、用户停止、并发取消与 `TurnBudget` 耗尽仍立即中止。提示词要求主持人看到“已达任务上限”回执后立即停止建任务。

### 5.9 TDD 与验收

先用可控假模型和 `Event/Barrier` 写回归测试，分别确定性验证：

1. 两位非主持人成员在 kickoff 进入同一 `Barrier`，证明脑暴确实并发。
2. A 询问正在运行的 B，B 在工具回执的 `新消息` 中看到问题并用 `reply_message`回复，A 拿到 `mode: live` 的答案。
3. 成员互相等待时命中 waits-for 检测，改走 `consult` 而不死锁。
4. 等待超时返回 `mode: timeout`，不伪造答案。
5. B 原会话结束前没回答时，同一 `Session` 的追加调用回答未答问题。
6. 互评轮转配对不出现自评，互评生成的修复任务会再派发一轮。
7. 并发运行时写任务的同时占用数不超过 1，只读任务可与它重叠。
8. Stop/Redirect 在 `ask_member` 等待中可及时生效。
9. Python 事件具有新字段；Swift fixture 可同时解码新事件和缺少新字段的旧存档。
10. 咨询与成员会话普通失败不拖垮整轮，但预算、Redirect 和取消仍向上传播。
11. kickoff 创建但漏填 `needs_write` 的 actor 修复任务在 execute 获得写权，非 actor 始终只读。
12. 自发消息被拒绝，虚构消息 ID 被总结校验捕获，互评晚到追问仍走 `live`。

自动验证命令：

- `/usr/bin/python3 -B -m unittest discover -p 'test_*.py'`
- `bash desktop/tests/run.sh`
- 只执行 Swift 编译检查，不安装、签名或覆盖 `/Applications` 中的应用。

最后使用当前可用的本机 Sushi 回环 Qwen（或 README 默认提供方）在 `/tmp/team_smoke/` 运行 4 人团队双场景冒烟：A 只读分析，B 修复 `calc.py` 并补测试。脚本固定放在 `/tmp/team_smoke_run.py`，事件写入 `/tmp/team_smoke_events.jsonl`，统计并行 kickoff、`live/consult/timeout` 问答、互相派活、互评意见、实际写入人、测试结果、耗时和模型调用数。冒烟暴露的「不调用工具、不回复提问、主持人直接代答」等问题，需先改进提示词或有界容错、补回归测试，再重跑并对比。
