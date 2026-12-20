# P4 桌面端团队自治 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 让桌面端和远程伴侣识别、保存并展示 Python 团队自治模式的任务板、成员留言与同步咨询，同时保持旧群聊存档和未知模式的兼容性。

**Architecture:** 在现有 `Turn` 中增加可 Codable 的团队事件模型，`Workspace.handle` 将 `team_board`、`team_message`、`team_consult` 归档到当前轮并更新运行态；SwiftUI 复用工作计划卡片的视觉语言，在轮次消息下方显示任务板和通信记录。`GroupMode` 使用自定义解码回退 `.smart`，规则扩展沿用已有 `TeamRules`/`TeamPanel` 编辑路径；远程伴侣继续消费 `activityMessages`，仅增加消息类型图标/文案兼容。

**Tech Stack:** Swift 5 / SwiftUI / Codable / 现有 bash + swiftc 测试脚本；Python 侧只做只读验证。

**Spec:** `docs/team-autonomy-plan.md` §2.4、§3 P4、§4。

## Global Constraints

- 不改动 Python 侧行为；仅读取 `team_board.py`、`team_loop.py`、`group_chat.py` 确认实际事件字段。
- `maxTasks` 默认 8、范围 1–12；`maxTeamRounds` 默认 6、范围 1–10；`maxConsults` 默认 6、范围 0–10。
- 未知 `GroupMode` 解码回退 `.smart`；已知值编码保持原 raw value。
- 不安装或覆盖 `/Applications` 中应用，不签名发布，不 git commit。
- 最终执行 `bash desktop/tests/run.sh`、安全的 Swift 编译检查、`/usr/bin/python3 -B -m unittest discover -p 'test_*.py'`。

## Review Focus

- 旧归档中缺失或未知 `mode` 不应导致整个 `GroupDefinition` 解码失败；由 `GroupMode` 容错测试覆盖。
- 事件字段可能缺少名字、依赖或可选结果；解析应以 ID/name 回退且不丢弃整轮；由事件 fixture 覆盖。
- `cancelled`、`blocked`、`unreachable` 状态必须在任务板上有明确可见语义；由模型/渲染 fixture 覆盖。
- 同步咨询答复应折叠，留言和咨询应在活动时间线出现且不重复追加；由 activity 测试覆盖。
- 伴侣收到新 activity kind 时不得崩溃，旧 kind 的图标和正文保持不变；由 companion 协议/视图编译与 fixture 覆盖。

### Task 1: Codable 团队事件模型与模式/规则兼容

**Files:**
- Modify: `desktop/Groups.swift`
- Modify: `desktop/TeamBook.swift`
- Modify: `desktop/Workspace.swift`
- Test: `desktop/tests/ActivityTests.swift` or a focused fixture under `desktop/tests/`

- [x] 写 `GroupMode` 已知值编码、未知值解码回 `.smart`，以及团队规则默认值/范围的失败测试。
- [x] 实现 `GroupMode.team`、自定义 `init(from:)`，扩展 `TeamRules` 的三个字段及 payload。
- [x] 确保规则编辑 UI 在已有协作设置中仅对 team 显示三项选择器，值直接写入 `group.rules`。
- [x] 运行对应 Swift fixture，确认旧归档仍可解码。

### Task 2: Workspace 事件解析与持久化

**Files:**
- Modify: `desktop/Workspace.swift`
- Modify: `desktop/LiveGroup.swift`
- Modify: `desktop/WorkflowGraph.swift` only if event-backed reconstruction needs a no-op/annotation hook
- Test: `desktop/tests/ActivityTests.swift`

- [x] 先写 team_board/team_message/team_consult JSON fixture，断言当前 `Turn` 保存完整数据并随 Chat 编解码保留。
- [x] 增加 `TeamTaskSnapshot`、`TeamMessage`、`TeamConsult` 等 Codable 模型和 `Turn.teamBoard/teamMessages/teamConsults` 字段。
- [x] 在 `Workspace.handle` 中按实际事件字段解析，运行态同步当前轮，保存；对坏/缺字段采用安全默认，不影响后续普通事件。
- [x] 将 `Activity.activityMessages` 增加任务板摘要、留言和咨询条目；咨询答复保留可折叠所需的数据来源。

### Task 3: 群聊轮次展示

**Files:**
- Modify: `desktop/ConversationTurn.swift`
- Modify: `desktop/LiveGroup.swift` or create a focused `desktop/TeamActivity.swift` if keeping view code isolated is cleaner
- Test: `desktop/tests/ActivityTests.swift` fixture assertions and existing Swift compile tests

- [x] 先写包含多状态任务、留言和咨询的轮次模型 fixture。
- [x] 实现任务板卡片：状态图标/颜色、负责人、依赖、结果摘要展开；明确显示受阻、取消、不可达。
- [x] 实现留言 `A → B：内容` 与咨询 `A 咨询 B：问题`，答复使用 `DisclosureGroup` 折叠。
- [x] 在当前轮次与旧历史中均从同一持久化模型渲染，空数据不占位。

### Task 4: 远程伴侣与文档

**Files:**
- Modify: `companion/Shared/ConversationView.swift`
- Modify: `README.md`
- Modify: `PRODUCT.md`
- Test: `companion/QA/TransportChecks.swift` or existing desktop/companion fixture path

- [x] 增加新 activity kind 的图标/辅助文案，未知 kind 保持通用消息渲染；不引入新的 mode 强制解码路径。
- [x] README 的 AI 群聊章节补充使用时机、协作工具、安全边界和三项上限。
- [x] PRODUCT.md 的 AI 群聊段落补充团队自治一句。

### Task 5: 全量验证

- [x] 运行 `bash desktop/tests/run.sh`。
- [x] 只执行 `desktop/build.sh` 中不安装、不覆盖、不签名的 Swift 编译步骤；跳过打包、签名和安装替换步骤。
- [x] 运行 `/usr/bin/python3 -B -m unittest discover -p 'test_*.py'`。
- [x] 检查 `git diff` 和 `git status`，确认无 Python 修改、无提交。
