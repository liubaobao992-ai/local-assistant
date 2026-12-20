---
name: 本地助手
description: 灰黑色毛玻璃的原生 macOS 工作台，集成多角色群聊、定制中心（Rules / Skills / Plugins / MCP）与动态交互体验。
colors:
  page: "light-dark(#F6F6F6, #141414)"
  rail: "light-dark(#ECECEC, #1B1B1B)"
  field: "light-dark(#FFFFFF, #252525)"
  text: "light-dark(#1C1C1C, #F2F2F2)"
  secondary: "light-dark(#555555, #B1B1B1)"
  line: "light-dark(#CECECE, #3C3C3C)"
  focus: "light-dark(#525252, #B8B8B8)"
  accent: "light-dark(#343434, #D8D8D8)"
  onAccent: "light-dark(#FFFFFF, #191919)"
  tint: "light-dark(#DDDDDD, #353535)"
  received: "light-dark(#EBEBEB, #212121)"
  sent: "light-dark(#3B3B3B, #3A3A3A)"
  onSent: "light-dark(#FAFAFA, #F6F6F6)"
  summaryFill: "light-dark(#E6E6E6, #2A2A2A)"
  summaryLine: "light-dark(#999999, #606060)"
  caution: "light-dark(#9C5718, #F2B263)"
  badgeInk: "#1A1A1A"
  badgePaper: "#E0E0E0"
typography:
  group-welcome: { fontFamily: system-ui, fontSize: 32pt, fontWeight: 700 }
  solo-welcome: { fontFamily: system-ui, fontSize: 31pt, fontWeight: 700 }
  heading: { fontFamily: system-ui, fontSize: 16pt, fontWeight: 600 }
  body: { fontFamily: system-ui, fontSize: 15pt, fontWeight: 400 }
  speaker: { fontFamily: system-ui, fontSize: 13pt, fontWeight: 600 }
  summary: { fontFamily: system-ui, fontSize: 12pt, fontWeight: 600 }
  record: { fontFamily: system-ui, fontSize: 12pt, fontWeight: 500 }
  annotation: { fontFamily: system-ui, fontSize: 11pt, fontWeight: 400 }
  code: { fontFamily: ui-monospace, fontSize: 13pt, fontWeight: 400 }
rounded:
  row: 10pt
  approval: 14pt
  approval-capsule: 22pt
  outgoing: "15pt 5pt 15pt 15pt"
  incoming: "5pt 15pt 15pt 15pt"
  composer: 16pt
  welcome-member: 14pt
  extension-card: 13pt
spacing:
  nav-rail: 64pt
  chat-rail: 244pt
  inspector-compact: 336pt
  inspector-expanded: 432pt
  turn: 24pt
  transcript-inset: 32pt
components:
  brand-badge: { size: 34pt }
  selected-chat: { backgroundColor: "{colors.tint}", height: 56pt, rounded: "{rounded.row}" }
  user-message: { backgroundColor: "{colors.sent}", textColor: "{colors.onSent}", typography: "{typography.body}", padding: "11pt 15pt", rounded: "{rounded.outgoing}" }
  group-reply: { backgroundColor: "{colors.received}", textColor: "{colors.text}", typography: "{typography.body}", padding: "12pt 15pt", rounded: "{rounded.incoming}" }
  group-summary: { backgroundColor: "{colors.summaryFill}", textColor: "{colors.text}", typography: "{typography.body}", padding: "12pt 15pt", rounded: "{rounded.incoming}" }
  composer: { backgroundColor: "{colors.field}", padding: 12pt, rounded: "{rounded.composer}" }
  approval: { backgroundColor: "{colors.tint}", padding: "13pt 15pt", rounded: "{rounded.approval}" }
  extension-card: { backgroundColor: "{colors.field}", padding: "13pt 15pt", rounded: "{rounded.extension-card}" }
---

# 本地助手设计规范（Dark-First Translucent Studio）

## Overview

本地助手采用中性灰黑色与原生 macOS 毛玻璃（`NSVisualEffectView`）构建单窗口统一工作台（Unified Studio）。最左侧 `64pt` 半透明图标轨在「对话」「Agent」「多任务」「定制」「监控」间切换。对话模式下展开 `244pt` 会话列、居中对话画布以及右侧三档阻尼橡皮筋检查器抽屉（记忆、任务、结论、上下文与协作规则），辅以菜单栏状态入口与屏幕边缘流光胶囊 `EdgeHUD`。

## Colors

工作台使用中性灰黑色。主画布为炭黑 `#141414`，侧栏为 `#1B1B1B`，输入区为 `#252525`。成员气泡使用 `#212121`，自己的消息使用较亮的 `#3A3A3A`。正文为 `#F2F2F2`，次要文字为 `#B1B1B1`，常规主按钮使用银灰色 `#D8D8D8` 搭配深色文字。系统输入框沿用原生键盘焦点。头像、角色光环、运行流光、完成与审批反馈沿用原来的颜色。毛玻璃的材质、透光程度和动效参数沿用上一版。

## Typography

摒弃衬线展示字体与全大写小号导语（eyebrow/kicker），全界面统一采用原生 SF Pro（`system-ui`）紧凑字重阶梯：欢迎标题 `31–32pt Bold`（tracking `-0.6`），顶栏与详情标题 `16pt Semibold`，正文 `15pt Regular`（行距 `+4pt`），角色署名 `13pt Semibold`，徽标与辅助注释 `11–12pt`。等宽字体（`ui-monospace`）严格限定于命令原文、工作区路径、Token 指标与配置键值；所有滚动计数器均启用 `.monospacedDigit()` 防止数字跳动抖动。

## Layout

主窗口默认 `1160 × 744 pt`，最小 `720 × 500 pt`，采用隐藏标题栏一体式布局：

1. **一级导航轨（64 pt）**　从上往下依次是「对话 ⌘1」「Agent ⌘3 / ⇧⌘A」「多任务 ⌘5」「定制 ⌘2 / ⌘,」「监控 ⌘4 / ⇧⌘J」。底部保留电脑控制及本机连接状态。
2. **会话列（244 pt）**　保留搜索、私聊和群聊，底部可新建 Agent。窗口窄于 850 pt 时收起，通过顶栏按钮展开。打开记录抽屉时，收起阈值为 1070 pt。
3. **对话区**　消息区最大宽度 820 pt，输入区最大宽度 780 pt。群聊回复用「模型和来源、姓名、正文」的顺序，头像与前两行对齐。输入框内保留添加、群聊点名、草稿和发送，附件与审批按需出现在上方。输入框下方左边选模型，右边打开执行设置。窄窗先收起跟随人数和文字标签，长型号中间省略。
4. **右侧阻尼检查器抽屉（`0 / 336 / 432 pt`）**：`⇧⌘I` 或顶栏按钮触发，支持拖拽橡皮筋阻尼与速度投影吸附（收起 / 紧凑 / 展开三档）。收起时禁用命中测试并隐藏无障碍焦点。

## Elevation & Depth

层级通过材质透光度、表面明度差与 `0.85 pt` 细边线表达，而非厚重阴影或嵌套框中框：
- 导航轨与检查器使用 `.sidebar` 毛玻璃叠加半透明 `rail`；
- 顶栏使用 `.headerView` 毛玻璃；
- 悬浮输入舱、定制详情卡、审批舱与 `EdgeHUD` 使用 `.hudWindow` 毛玻璃；
- 角色回复卡在 `received` 玻璃底上叠加角色专属 `28%` 辉光细边线，主持总结卡使用 `summaryFill` 与 `summaryLine` 区分权威结论。

## Shapes & Avatars

保留五套 `64 × 64` 矢量手绘角色（叶片天线机器人、面罩机器人、猫头鹰、水母、猫），底盘升级为深黑曜石圆盘（`#141925`）并围绕 `1.35 pt` 角色专属辉光外环。用户气泡右上角收至 `5 pt`、成员气泡左上角收至 `5 pt`，其余圆角 `15 pt`；悬浮输入舱圆角 `16 pt`，紧凑审批胶囊与 `EdgeHUD` 胶囊圆角 `20–22 pt`。

## Customization Center (`agy-customizations`)

定制中心统一管理 **Rules（规则）**、**Skills（技能）**、**Plugins（插件）** 与 **MCP 服务**：
- **优先级链可视化**：顶栏常驻展示 `[P1 工作区 > P2 全局 > P3 内置]`，左侧提供按作用域（全部 / 工作区 / 全局 / 内置）与按类型过滤。
- **工作区自动发现**：自动扫描当前会话目录中的 `AGENTS.md`、`GEMINI.md`、`.agents/rules/*.md` 与 `.agents/skills/*/SKILL.md`；工作区同名 Skill 覆盖全局或内置项时明确标注覆盖提示。
- **渐进披露标签**：每张卡片清晰标识加载机制——`常驻注入`（`always_on` 规则）、`按需触发`（带描述的 `model_decision` 规则）、`渐进披露`（Skill 仅常驻摘要、命中后再加载 `SKILL.md` 正文）、`逐次审批`（MCP 工具）与 `组合包`（Plugin）。
- **共享元素展开与内联规则编辑**：点击任意定制卡片通过 `matchedGeometryEffect` 原位展开详情面板（支持 `Esc` 或「收起详情」逆向还原）；工作区与全局 Markdown 规则可直接内联编辑或新建保存。

## Dynamic Interactions (`StudioMotion.swift`)

工作台内置 9 组物理手感与状态驱动的动态交互，全部支持 `accessibilityReduceMotion` 降级与高频防抖：
1. **胶囊流体形变（`morph`）**：`EdgeHUD` 在 `228×42` 状态胶囊与 `352×404` 控制面板之间平滑插值窗口尺寸与圆角；聊天内审批栏可在紧凑胶囊与完整命令预览面板间无缝切换。
2. **阻尼橡皮筋抽屉（`sheet`）**：右侧检查器拖拽越界时施加对数橡皮筋阻尼，松手按水平速度与位移投影吸附至 `0 / 336 / 432 pt` 档位。
3. **共享元素卡片展开（`shared`）**：定制中心网格卡片与展开详情共享容器、标题与图标几何锚点，焦点平滑过渡且可逆关闭。
4. **圆环里程碑清单（`checklist`）**：检查器「任务」分页顶栏配备圆环进度仪与滚轮计数，勾选或恢复待办事项时同步驱动圆环弧度与完成态着色。
5. **真实异步确认按钮（`complete`）**：规则保存、MCP 连通性测试与审批放行按钮在点击后收缩加载，仅在底层异步调用真实返回成功后绘制对勾笔迹与 6 枚径向微粒，失败则立即恢复可点击原状。
6. **呼吸流光、交错入场与按压回弹（`glow` / `stagger` / `press`）**：运行中的输入舱、待审批舱与运行态 `EdgeHUD` 呈现柔和旋转呼吸流光边框，空闲或失焦时自动停帧零开销；新抵达的角色消息卡片采用弹性微距上浮入场（历史消息重绘不重复播放）；核心按钮统一具备 `0.96x` 按压触觉回弹。
7. **磁吸游标滚轮用量图（`chart`）**：监控页「用量」分段内置会话 Token 柱状图，指针悬停或拖拽时磁吸锁定最近会话柱并驱动顶部滚轮计数器联动刷新。
8. **并发多角色卡片叠层（`stack`）**：多位成员并行思考输出时渲染可展开/折叠的错位层叠卡片组，单卡点击即可在叠层预览与平铺全文间可逆切换。
9. **3D 视差高光欢迎卡（`tilt`）**：群聊欢迎页成员立绘卡与单聊起步提示卡响应鼠标位置产生克制的双轴透视微倾与高光扫掠，移出即弹簧归零。

## Do's and Don'ts

- 保持单一统一工作台窗口，通过左轨与快捷键切换四大视图，不弹出零散的二级管理窗口。
- 同一角色在会话列、欢迎页、并发叠层、消息流与检查器中始终共用同一矢量立绘与角色色相。
- 终端命令与 MCP 调用始终逐次审批，点名与起步提示写入可编辑草稿由用户确认发送。
- 所有动画必须服务于空间连续性与真实状态反馈，开启「减弱动态效果」时保持零位移瞬时响应。
