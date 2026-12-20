---
trigger: model_decision
description: 本地助手 macOS 桌面工作台（Dark-First Translucent Studio）视觉规范、动态交互契约与定制中心优先级规则。
---

# 本地助手 UI 架构与交互规范

修改 `desktop/*.swift` 或 `extensions.py` 时遵循以下约束：

## 1. 统一单窗口工作台（Unified Studio）

- 桌面端保持单一主窗口（`64pt` 毛玻璃导航栏 + `244pt` 可折叠会话列 + 主画布 + `0 / 336 / 432pt` 右侧阻尼橡皮筋检查器抽屉），辅以菜单栏图标与屏幕边缘 `EdgeHUD`。不要新增额外独立设置窗口。
- 主画布使用炭黑 `#141414`，侧栏使用 `#1B1B1B`，输入区使用 `#252525`，正文与次要文字分别使用 `#F2F2F2` 和 `#B1B1B1`。常规操作使用银灰色。保留原生毛玻璃的材质和透明度、角色头像和光环、运行流光与状态提示色。
- 严禁使用渐变文字、标题上方的全大写小号导语（kicker/eyebrow）或无功能意义的嵌套幽灵卡片；等宽字体仅用于命令、路径、Token 指标与配置键值。

## 2. 动态交互契约（`StudioMotion.swift`）

- 所有连续动效、流光边框、3D 视差倾斜、弹性交错入场必须读取 `@Environment(\.accessibilityReduceMotion)` 并提供零位移/静态降级。
- `AsyncCompleteButton` 仅在真实异步操作返回成功后才绘制对勾与径向微粒；失败时必须回退原按钮状态。
- 右侧阻尼检查器在收起（`InspectorSnap.collapsed`）时必须保持 `.allowsHitTesting(false)` 与 `.accessibilityHidden(true)`，避免隐藏控件抢占键盘焦点。

## 3. 定制中心优先级（`P1 工作区 > P2 全局 > P3 内置`）

- 定制中心支持 `Rules`、`Skills`、`Plugins` 与 `MCP` 四类扩展。
- 自动发现当前会话工作区下的 `AGENTS.md`、`GEMINI.md`、`.agents/rules/*.md` 与 `.agents/skills/*/SKILL.md`，并按 `P1 工作区 > P2 全局 > P3 内置` 排序和标记同名覆盖关系。
