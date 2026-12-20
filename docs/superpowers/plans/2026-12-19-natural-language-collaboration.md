# 本地助手 Mac 版智能分工实施计划

> 2026 年 12 月 19 日已完成。六项任务均已提交并验证。打开[实机验收记录](../../orca-acceptance-20261219.md)查看实际成果、用时、限制和回退方式。另有[用户指南](../../orca-studio.md)和[六步图解](../../../build/本地助手-图解智能分工.html)。

**验收范围**　确认前不运行角色，确认后根据用户看到的顺序执行，读取材料另行授权，保存和重用时只沿用通用职责。安装版通过本地模型验收。故障、拒绝与重复操作用隔离服务计数，并单列界面观察和自动检查。原来的大模型曾加载失败，本轮实机交付采用自愿开启的单聊天省内存模式。

**Goal:** 一次描述任意任务，简单问题直接答，复杂任务按本次目标建议分工，用户确认后严格按所见步骤执行。

**Architecture:** 复用 Orca 原生输入框和聊天记录。提交时先在本机按语义信号判定，只有需要分工才调用隔离的文本建议器。主进程和本机 ACP 适配层校验单次确认凭据，现有交付引擎消费最终步骤并显示真实进度。固定团队与原有权限保持独立。

**Tech Stack:** Apple Silicon macOS，Electron / Orca，React，原生编辑器，Node.js，Python 3，本机模型，现有 esbuild 与签名工具。

**Spec:** [用户已确认的交互设计稿](../specs/2026-12-19-natural-language-collaboration-design.md)

## Global Constraints

- 普通聊天使用一个输入框。简单问题直接回答，适合拆分的任务自动建议分工，用户确认后才开始协作。用户也可以主动要求分工。
- 生成二至四项具体职责。每一步写清动作和交付物，最后一步负责整合。确认不会再次生成一份不同的计划。
- 先在本机判断，建议不读未授权材料、不联网、不运行工具、不创建团队。确认分工不授予文件、项目或系统操作权限。
- 保留固定团队、现有工作流、原生历史、附件、草稿、专属助手和完整工作区。不将用户资料、会话库或测试档打进安装包。
- 保留深浅色、系统字体、键盘焦点和减少动态效果选项。实际检查 600 × 400 小窗与 12 至 28 号字体。
- 在现有独立功能分支开发。修改前保存源码快照，按任务仅提交相关文件。验收使用隔离的本机测试档。禁止修改用户模型、登录、网络与系统代理配置。

## Review Focus

1. 口语里的多个限制、举例引用、同类备选、否定要求不应多调用一次模型。任务 1 验证。
2. 建议器可能返回格式正确却含命令、伪路径或额外权限的文字。任务 2、3 验证严格字段与运行边界。
3. 双击、确认后断线、切换会话再切回、相同原文和迟到的建议可能误触发。任务 3、4 验证作废与单次消费。
4. 中文输入法、粘贴块、文件芯片与编辑后的旧草稿不能被改写或丢失。任务 4、5 验证真实编辑器。
5. 字号放大、工具栏被折叠、无模型和重新打开应用时，仍能看到安全出口，保存分工不夹带原始材料。任务 5、6 验证。

### Task 1: 本次提交的意图判断

**Files:**
- Create: `desktop/orca/src/TaskIntent.js`
- Test: `desktop/orca/tests/task-intent.test.cjs`

**Interfaces:**
- Consumes: 原生提交正文与 `{manual,mode,hasContext,hasFiles}`。
- Produces: `classifyTask(text, options) -> {kind:'direct'|'clarify'|'suggest', question?:string}`。

- [x] 先写设计稿全部样例、引用、单一交付、明确选择、跨行业与缺材料断言。独立制作一组未参与开发的验收句。
- [x] 运行 `cd desktop/orca && node --test tests/task-intent.test.cjs` 确认缺少实现。
- [x] 实现只读本次正文的判断，过滤引用、材料与限制条件，识别不同交付、依赖、明确复核与补充问题。
- [x] 重跑该命令，记录独立样本的错判，针对原因复测。提交意图模块及测试。

### Task 2: 本机建议器与严格数据格式

**Files:**
- Create: `desktop/orca/src/planning.cjs`, `desktop/orca/src/studio_planning.py`
- Modify: `desktop/orca/src/bridge.cjs`, `desktop/orca/build.py`, `desktop/orca/source.py`
- Test: `desktop/orca/tests/planning.test.cjs`, `desktop/orca/tests/test_planning.py`

**Interfaces:**
- Consumes: 任务 1 的 suggest，当前选定本机模型与本次用户文字。
- Produces: `chat(token,'plan',{text,model,requestId})` 与 `chat(token,'cancelPlan',{requestId})`。结果为 `{outcome,reason,steps:[{name,role}]}` 或单一澄清、无法拆分提示。

- [x] 断言多余字段、越权指令、空步骤、重复角色和过期请求失败，模型只收到文字且不启用工具。
- [x] 运行 `node --test desktop/orca/tests/planning.test.cjs` 与 `/usr/bin/python3 -B -m unittest discover -s desktop/orca/tests -p test_planning.py` 观察失败。
- [x] 隔离本机模型请求，按会话与请求号取消；限制时长、字数和可接受结构。可重试，禁止失败时自动执行。
- [x] 复跑两组测试，再向真实本机服务发送合成需求，检查不同目标得到不同职责。仅提交隔离建议器与打包映射。

### Task 3: 单次确认和执行

**Files:**
- Modify: `desktop/orca/src/planning.cjs`, `desktop/orca/src/bridge.cjs`, `desktop/orca/src/studio_planning.py`, `desktop/orca/src/studio_acp.py`, `studio_delivery.py`
- Test: `desktop/orca/tests/planning.test.cjs`, `desktop/orca/tests/test_confirmed_plan.py`

**Interfaces:**
- Consumes: `chat(token,'confirmPlan',{text,model,steps,requirement,...})`，仅用户点击后调用。
- Produces: 限时、单次、会话绑定的确认信息。ACP 验证后将 `confirmedPlan` 交给 `_stages(request,spec)`，沿用 plan、toolStart、tool、deliveryPreview 事件。

- [x] 先测跨聊天、换模型、过期、重放、步骤顺序、补充要求、权限拒绝、第二步失败与后续普通问答。
- [x] 运行 `/usr/bin/python3 -B -m unittest discover -s desktop/orca/tests -p test_confirmed_plan.py` 和 Node 建议器测试，确认失败。
- [x] 核对批准上下文，单次读取后销毁。角色与职责严格按最终选择；仅最后一步汇总，显示已完成与失败步骤；文件读写沿用独立授权。
- [x] 重跑测试及原 ACP、交付、工作流测试。提交执行引擎和协议测试。

### Task 4: 同一输入框的确认、修改和复用

**Files:**
- Create: `desktop/orca/src/Proposal.jsx`, `desktop/orca/src/proposal.css`
- Modify: `desktop/orca/draft_patch.py`, `desktop/orca/src/Assistant.jsx`, `desktop/orca/src/Results.jsx`, `desktop/orca/src/planning.cjs`, `desktop/orca/src/bridge.cjs`
- Test: `desktop/orca/tests/proposal-ui.cjs`, `desktop/orca/tests/planning.test.cjs`

**Interfaces:**
- Consumes: 任务 1 至 3 的分类、建议、取消、确认与原生提交回调，编辑器的草稿和材料快照。
- Produces: `createProposal(React)` 提供本会话控制器和建议界面，交付后用户可主动保存、复用去除本次材料的结构。

- [x] 写界面失败用例，覆盖手动、自动、返回编辑、上下调整、增删、改职责、直接回答、迟到、超时、连按、单步与保存。
- [x] 用本机 React、jsdom、esbuild 运行 `cd desktop/orca && node --test tests/proposal-ui.cjs` 确认失败。
- [x] 让键盘和鼠标共用原生发送前判断。核对原会话、项目、正文、文件和模型。取消不清空；一次确认只交回一次原生流程；独立于固定团队。
- [x] 复跑界面与协议测试，验证打包和导出源码中的同一入口。提交输入与建议界面。

### Task 5: 首页、导航、引导与结果排版

**Files:**
- Modify: `desktop/orca/src/Assistant.jsx`, `desktop/orca/src/Desk.jsx`, `desktop/orca/src/Shell.jsx`, `desktop/orca/src/Welcome.jsx`, `desktop/orca/src/Guidance.jsx`, `desktop/orca/src/guide.json`, `desktop/orca/src/assistant.css`, `desktop/orca/src/desk.css`, `desktop/orca/src/shell.css`, `desktop/orca/src/welcome.css`
- Test: `desktop/orca/tests/discovery-ui.cjs`, `desktop/orca/tests/guidance-ui.cjs`, `desktop/orca/tests/shell.test.cjs`, `desktop/orca/tests/welcome-ui.cjs`

**Interfaces:**
- Consumes: 任务 4 的开始分工、当前模式与方案状态。保留原生 `launch`、工具和固定团队切换。
- Produces: 新首页、就地澄清、可编辑例子、明确工作方式、待确认与运行状态、交付后操作。

- [x] 先测首页文案、隐藏示例、点例子仅填入、旧工具可达、固定团队退出和键盘操作。
- [x] 运行 `node --test tests/*-ui.cjs tests/shell.test.cjs` 核对预期失败。
- [x] 首页突出需求输入，次级工具归入更多，侧栏保留新建、继续、搜索和最近记录。窄屏留出可操作空间，首屏与旧会话使用同一入口。
- [x] 复跑全部前端测试与 UIplus 脚本，实看 Mac 深浅色大小窗，修复问题后提交界面。

### Task 6: 发布验收与恢复保障

**Files:**
- Modify: `desktop/orca/src/bundles.json` 和对应生成文件，`README.md`, `docs/orca-studio.md`, `desktop/orca/PRODUCT.md`, `desktop/orca/DESIGN.md`
- Test: `build/verification/intent/` 中的隔离档 Mac 自动化和验收记录。

**Interfaces:**
- Consumes: 任务 1 至 5 的源码、现有编译与签名脚本和安装更新器。
- Produces: 可运行 App、Apple Silicon 压缩包和 SHA-256、可编辑源码、回退包、实测报告和截图。

- [x] 先在隔离档跑新版脚本，记录旧版本无法满足的原生行为，检查无真实用户数据。
- [x] 编译、校验前端资源，运行完整 Node 和 Python 回归及源码导出检查。
- [x] 用真实本机模型走普通提问、复杂任务、修改确认、取消、停止、拒绝权限、复用、重启、离线恢复与下一轮。区分脚本、注入故障、真实界面和最终安装实测。
- [x] 签名、解压、校验、备份；确认没有活跃工作再更新 Mac，复核原目录身份、安装内容、正常启动。复核最终差异并提交验收文档。
