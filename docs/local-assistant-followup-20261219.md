# 本地助手 · 任务视图增强版

2026 年 12 月 19 日在 Mac Studio 上验证，Apple M3 Ultra，96 GiB，macOS 27.3。

[离线图解和工具索引](../build/本地助手-图解任务视图增强版.html) · [完整使用说明](orca-studio.md) · [Apple 芯片版](../build/本地助手-20261219-任务视图增强版-AppleSilicon.zip) · [可编辑工程](../build/LocalAssistant-FoldPlus-20261219/) · [源码包](../build/LocalAssistant-FoldPlus-20261219-Source.zip)

## 第一次打开

点「开始对话」。在「新任务」里直接写目标、限制和希望拿到的结果。按回车后，简单问题直接答，缺关键信息时提示补充，多项成果先给分工。建议出来后仍能调整、取消或改成直接回答。**点「按此分工开始」才执行这次协作。** 文件读取和导出另有确认。

![安装版新任务，输入框下方可预览分工](../build/verification/ready/onmac54-light-15-home-1180x790.png)

| 想做什么 | 入口 | 实测 |
| --- | --- | --- |
| 现在就想看如何分工 | 写下要求，点「帮我分工」。也可先在「试一试分工」换例子、看预览 | [分工建议](../build/verification/ready/installedbooks54-shelf-suggestion.png) |
| 只拿走一部分 | 点「选段编辑」，或拖选连续正文，点「编辑选中内容」。离开前先复制 | [只改邀请](../build/verification/ready/onmac54-team-invite.png) · [只改标题](../build/verification/ready/onmac54-edit-title.png) |
| 同一套分工经常用 | 一次完成后点「保存分工」。在「已保存的分工」里选「在自定义团队中沿用分工」，查看职责，再选择只保存或启用 | [创建团队](../build/verification/ready/onmac51-team-preview.png) · [换题执行](../build/verification/ready/installed54-repeat-done.png) |
| 下一次接着做 | 左侧「接着做」查看任务和草稿。顶栏有「草稿箱」和「待办」 | [重启后恢复草稿](../build/verification/ready/onmac54-restored-draft.png) · [团队与分工留存](../build/verification/ready/onmac51-after-restart.log) |
| 用原来的功能 | 打开「工具」搜名称或用途。输入「本机小组」也能找到自定义团队。项目、终端等在左下角「工作区」 | [全部 45 个入口](../build/本地助手-图解任务视图增强版.html#index) · [项目视图](../build/verification/ready/onmac54-project.png) |

启用固定团队后，输入框上方会说明谁先发言、谁汇总。之后点发送就按这套顺序工作。点「切回单聊」即可恢复普通判断。用分工建立团队时只带入核对过的名称、职责和顺序。原附件、文件权限、聊天记录和补充要求不会复制到新聊天。请先检查自定义职责中是否留有私人细节。

## 两个实际发现

### 书架上的 60 本书

[第一次模型作答](../build/verification/ready/onmac52-shelf.log)算出了 60 本和 4 格，按格复算却只有 58 本。现在满足条件时，在确认以后直接计算每格放什么，按类别复算总量，并验证格数、每格容量和标签。

> 我想整理家里的书架。小说有32本，科普18本，漫画10本。每格最多放15本，允许混放。帮我算出最少用几格，安排每格放哪些书，再给每格写一张标签。

| 容器 | 小说 | 科普 | 漫画 | 总数 |
| --- | ---: | ---: | ---: | ---: |
| 第 1 格 | 15 | 0 | 0 | 15 |
| 第 2 格 | 15 | 0 | 0 | 15 |
| 第 3 格 | 2 | 13 | 0 | 15 |
| 第 4 格 | 0 | 5 | 10 | 15 |
| 合计 | 32 | 18 | 10 | 60 |

[完整答复](../build/verification/ready/installedbooks54-shelf-answer.txt)和[单独取标签的画面](../build/verification/ready/installedbooks54-labels.png)都来自安装版。第二道题改为红笔 17 支、蓝笔 11 支、黑笔 5 支，每盒上限 8 支。独立检查从界面显示的文字逐行回算，得到 [8、8、8、8、1](../build/verification/ready/installedpens54-shelf-answer.txt)，每种笔和每张标签都能对上。[原始验收记录](../build/verification/ready/onmac54-verified.log)

[程序核算](../studio_allocation.py)适用范围很窄。要求短而完整的独立任务，物品有 2 到 12 类，正整数数量、单位一致、上限明确、允许混放，最多 24 个容器，依次要求最少格数、分配和标签。附加限制、改动职责、引用附件或其他资料时保留用户确认的正常模型流程。程序计算也需要确认。测试覆盖先前的 58 本漏算、400 组组合和前端建议与实际执行的一致性。[计算测试](../desktop/orca/tests/test_studio_allocation.py) · [前后端分工测试](../desktop/orca/tests/allocation-contract.cjs)

### 旧书交换的签到时间

用咖啡店试营业时保存的分工，新开聊天安排社区书店的旧书交换。第一次答复排了 14:30 签到，原定时段是 15:00 到 16:00。升级后重开这条测试记录，只有 14:30 被标出。点标记能选中待发稿里的对应文字，改后可复查。编辑邀请时，流程里的冲突不会打断编辑。

[原答复的提醒](../build/verification/ready/onmac54-time.png) · [小窗口](../build/verification/ready/onmac54-time-small.png) · [定位时间](../build/verification/ready/onmac54-proof.png) · [改完重新核对](../build/verification/ready/onmac54-proof-recheck.png)

成员和汇总人现在都按原定起止时间排程。再次把相同需求交给安装版的真实本机团队，得到两个成员意见和一份 114 字符汇总。时间依次为 15:00、15:10、15:20、15:50、16:00，另有物资与邀请。切回单聊保留未发草稿。时段核对适用于单一、明确、当天的活动时段。复杂日程、分项是否合理以及未给出的承诺仍需人工判断。

![书店换书任务的实际汇总，输入框上方保留切回单聊](../build/verification/ready/installed54-repeat-done.png)

## 响应时间

计时来自前台应用和独立测试聊天。首次启动、机器负载、内存压力、模型及回复长度都会改变结果。这里记录输入到建议、点击确认到成稿等不同阶段。

| 场景 | 观测结果 | 如何计时 |
| --- | --- | --- |
| 分工预览 | 可点击中位数 6.25 毫秒，范围 5.4 到 16.1 毫秒 | [10 次回车、点击发送和手动分工](../build/verification/ready/onmac54-times.json)。记录前台输入事件到按钮可用且中心能被点击。两次刷新回调中位数 12.35 毫秒，截图返回中位数 54.35 毫秒，含截图开销 |
| 单个问题 | 约 13.47 秒看到相关文字，约 14.00 秒结束工作状态 | [月球上为什么没有风](../build/verification/ready/onmac54-direct.log)，[完整回答](../build/verification/ready/onmac54-answer.png)共 25 个字符，已从隔离会话独立确认保存 |
| 物品分配 | 书架 1.265 秒，文具 1.277 秒 | [点击确认到观察到完成](../build/verification/ready/onmac54-verified.log)，含界面轮询。仅为上文适用的本地计算 |
| 固定团队 | 约 45.20 秒 | [书店任务](../build/verification/ready/onmac54-verified.log)从发送到三次模型工作完成。之前同题约 40.26 秒，见[候选包记录](../build/verification/ready/stage54-repeat.log) |
| 纯报价与清单预览 | 约 0.48 秒和 0.48 秒 | [只计点击允许一次之后](../build/verification/ready/parser54.log)，不含选择文件、确认或起草邮件。读取前、授权处和返回后均未发现测试应用的临时推理进程 |

保持「本机 · 自动调节」即可。应用检查物理内存、可用页、内存压力、已加载状态和模型体积。已有兼容服务优先沿用，必要时按需启动临时文字服务，压力过大时保留原要求，避免自动重发。本次[真实运行](../build/verification/ready/installed54-repeat-auto.png)显示缓存上限 24 GB，进程还有上下文和其他开销。默认本机单聊和符合条件的全员文字讨论可用。依赖可验证的 Sushi 安装和单个兼容模型，不含权重。指定模型、专属助手、点名、附件及其他协作模式另行处理。

## 使用原有能力的实测

| 路径 | 做了什么 | 结果 |
| --- | --- | --- |
| [报价和信件](../build/verification/ready/onmac54-letter.log) | 在普通文字需求中引用两份样例报价。先试[拒绝](../build/verification/ready/onmac54-quote-rejected.png)，再新开一条任务，看到[列出两个文件的申请](../build/verification/ready/onmac54-permission.png)才允许一次 | 拒绝后没有比价结果。允许后 A 为 9,800 + 800 = 10,600 元，B 为 10,200 元。点 A 显示[运费来自第 5 行](../build/verification/ready/onmac54-detail.png)。约 33.2 秒看到包含运费与交期的[询价邮件草稿](../build/verification/ready/onmac54-result.png)，未对外发信 |
| [补齐输入](../build/verification/ready/parser54.log) | 只发「/表格」，点[补充按钮](../build/verification/ready/onmac54-recovery.png) | 恢复命令并聚焦输入框，点[填入示例](../build/verification/ready/onmac54-restored.png)仍需手动发送。已有内容时保留原稿 |
| [Excel](../build/verification/ready/onmac54-files.log) | 在测试目录分别点拒绝和允许一次 | [拒绝后](../build/verification/ready/onmac54-export-denied.png)只留预览。允许后只新增[指定的工作簿](../build/verification/ready/onmac54-export-saved.png)，另行解压读取单元格 XML，表头为物料、数量，铅笔 12、纸张 20 |
| [Word](../build/verification/ready/onmac54-word-created.png) | 申请写入之前先检查预览和完整路径，同意后只新增这一份文档 | 用文档 XML 和 macOS textutil 独立读回。正文为「天文社活动通知：周六上午十点在活动室集合。」 |
| [恢复聊天](../build/verification/ready/onmac54-after-restart.log) | 在已回答的聊天中[暂存草稿](../build/verification/ready/onmac54-stored-draft.png)，完整退出并重开 | 会话、原答复和[恢复到输入框的未发文字](../build/verification/ready/onmac54-restored-draft.png)均保留，没有自动提交。用旧测试资料还验证了分工和团队分别保留 |
| [终端](../build/verification/ready/onmac54-term-answer.png) | 从工作区的真实终端输入算式并回车 | 终端输出 QA-630。更早还验证了[重开终端后读取同一变量](../build/verification/ready/onmac51-term-after-answer.png) |
| [选段操作](../build/verification/ready/onmac54-replay.log) | 对同段三项成果分别识别标题，取出 31 字符开业邀请。另一次在短片答复上用鼠标拖选「初雪初遇」并改名 | [只带入选中的标题](../build/verification/ready/onmac54-drag.png)，用这轮对应的需求核对，放弃修改后原文未变。复制测试拦截了应用交给剪贴板的文本，未改系统剪贴板，未验证在其他应用中粘贴 |

前一轮还做了三项实际生成。咖啡店试营业的[流程、采购、邀请](../build/verification/ready/onmac51-cafe-delivery.png)用时约 35.3 秒。亲子课的[费用和招募语](../build/verification/ready/onmac51-craft-delivered.png)约 22.2 秒，12 张卡纸每张 2 元，3 支画笔每支 4 元，材料费 36 元。未承诺向家长收取这笔钱。15 秒的[小狗看雪短片文案](../build/verification/ready/onmac51-delivered.png)约 29.7 秒，交付 3 行、79 个非空白字符，三个镜头覆盖 0 到 15 秒。这些分别是单次生成记录。收费提醒另用[有意含错的样例](../build/verification/ready/q51-real-fee-evidence.png)测试，并检查了删除短语和撤销。

## 设计依据

使用 UIplus 内置的 Impeccable 流程。日常视图围绕写任务、确认、取用、继续安排。侧栏采用深绿底、折纸鸟和固定的中文入口，输入区突出手头这件事。项目树、终端、文件和多标签集中在完整工作区。界面细节和约束见[设计说明](../desktop/orca/DESIGN.md)与[产品说明](../desktop/orca/PRODUCT.md)。

- 借鉴 [T3 Code 的输入框与草稿](https://github.com/pingdotgg/t3code/blob/main/docs/user/composer.md)、[侧边对话](https://t3.codes/docs/thread-sidebar#side-chats)和[活动记录](https://t3.codes/docs/activity-log)，保留临时提问、取回草稿、展开过程记录和就地确认。
- 参考 [Vercel 界面指南](https://vercel.com/design/guidelines)和 [W3C 关于纠错建议的说明](https://www.w3.org/WAI/WCAG22/Understanding/error-suggestion.html)，错误提示尽量给出可立即采取的动作。缺数据能回到输入框，核对时间可以直接定位到那几个字。
- 会话内核和完整工作区仍基于 [Orca](https://github.com/stablyai/orca)。安装包保留上游许可和署名，设置可以查看来源。日常布局和入口由本项目重新设计。

## 验收记录和交付范围

### 实际界面

从安装目录启动同一份应用，使用隔离的测试资料做交互、截图和重启测试。检查过[初次使用](../build/verification/ready/onmac54-window-welcome.png)、[浅色首页](../build/verification/ready/onmac54-window-light.png)、[深色首页](../build/verification/ready/onmac54-window-dark.png)和[分工确认](../build/verification/ready/onmac54-window-plan.png)的原生窗口，大小为 2560 × 1570。也查看了小窗口的时间提醒、原文定位、选段、汇总和书架结果。独立审阅了 6 张关键画面，未发现阻碍操作的布局问题。没有做面向公众的留存率测试。

- [布局和设置](../build/verification/ready/onmac54-ui.log)覆盖两种主题、12 到 28 的五档字号、600 × 400 到 1180 × 790 的八种首页尺寸，以及最小尺寸的补充需求界面。90 个组合均通过。另在两种尺寸下实点 4 个对话设置与 6 个完整设置页面，返回后草稿不变。
- [工具入口](../build/verification/ready/onmac54-features.log)逐个打开 45 项，检查项目快捷操作、收起和恢复、工作区切换与草稿保持。[新手指南](../build/verification/ready/onmac54-guide.log)检查 11 个入口、步骤与按钮指向。这些检查不触发发送。
- [26 条命令](../build/verification/ready/commands46-qa54release-result.log)分别验证 16 条缺材料提示、4 条只读查询、隔离目录扩展、3 项空检查点状态以及两项拒绝索引操作。没有清除真实索引或恢复用户文件。
- [离线图解](../build/verification/ready/guide-final54b.log)在 320 至 1440 像素的 10 种宽度验证预览稿和交付稿。检查 15 个场景、45 项工具、搜索别名、图片缩放、键盘、快速翻页、单章直达和复制受限时的手动选择。

### 脚本检查

| 检查 | 结果 |
| --- | --- |
| [界面逻辑](../build/verification/ready/js54b.log)、[桌面集成](../build/verification/ready/py54.log)、[本地引擎](../build/verification/ready/root54.log) | 分别通过 321、108 和 722 项 |
| [功能索引和任务判断](../build/verification/ready/suite54.log) | 9 组 45 项操作，原有名称和检索词无遗漏。三组共 521 个预设输入均按预期直接答、建议分工或先补充。这些用例不能代表任意输入的正确率 |
| UIplus | [源文件](../build/verification/ready/ui-audit54.json)和[浅色页面](../build/verification/ready/ui-audit54light.json)无报告项。[深色页面](../build/verification/ready/ui-audit54word.json)提示一处绿色发光。[检查运行时样式](../build/verification/ready/onmac54-word-theme.log)后确认页面主体无文字和盒子阴影，实际渲染的阴影也没有该颜色。该色值来自浅色主题，目视未见光晕 |
| [可编辑源码](../build/verification/ready/source54-package.log) | 源码压缩包核对 46,848 个文件与权限。109 个改动或新增文件通过 esbuild 转译与相对引用检查。[与上游对读](../build/verification/ready/source54-expanded.log)的 TypeScript 诊断 33 项、无法解析的依赖导入 28 项，两边相同，未新增。没有在完整安装上游依赖后运行全仓类型检查 |

### 使用与回退

应用安装在 `~/Applications/本地助手.app`。仅面向 Apple 芯片和 macOS 14 及以上版本。本机临时签名通过深度严格校验，未使用 Developer ID 签名或办理 Apple 公证。复制到其他 Mac 时仍可能受到系统限制。压缩包不含模型权重或个人资料。

[安装前后比对](../build/verification/ready/archive54-originals.log)确认原应用和内部归档的文件路径没有缺项。[隔离测试结束复核](../build/verification/ready/profile54-final.log)确认安装版的 5,061 个文件与链接仍与验收包一致。关闭测试进程后[正常启动](../build/verification/ready/normal54-confirm.log)，核对了原资料目录、索引、会话数据库等位置与文件标识，未指定替代用户目录或调试端口。未在个人会话中发送验收内容。

- [应用包校验值](../build/本地助手-20261219-任务视图增强版-AppleSilicon.zip.sha256) · [源码包校验值](../build/LocalAssistant-FoldPlus-20261219-Source.zip.sha256)
- [上一个安装版](../build/.rollback/recovery-20261219-205023-557053.zip) · [本轮继续改版前](../build/.rollback/recovery-20261219-200417-611985.zip) · [更早的起始版本](../build/.rollback/recovery-20261219-174624-279520.zip)。这些恢复包只保存应用。需要回退时先退出应用，解压到独立目录核对版本，仅替换应用本体。个人资料需另行备份。

**仍需留意的限制**　启动日志中出现了原生窗口监听器数量警告、GitHub 拉取请求刷新处理程序尚未就绪，以及本地签名下独立终端宿主回退的提示。工作区内置终端实际运行正常。未实测远程拉取请求、跨机器协作、iPhone 与 Apple Watch、外部服务登录、向外发送或真实破坏性操作。响应耗时只对应本机上述任务。

