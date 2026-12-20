# 本地助手 · 任务视图设计与验收

2026 年 12 月 19 日　·　Mac Studio，M3 Ultra，96 GiB，macOS 27.2.1

[图解与工具索引](../build/本地助手-图解任务视图.html) · [完整指南](orca-studio.md) · [安装包](../build/本地助手-20261219-任务视图-AppleSilicon.zip) · [可编辑工程](../build/LocalAssistant-Fold-20261219/) · [源代码压缩包](../build/LocalAssistant-Fold-20261219-Source.zip)

## 第一次打开

第一次使用点「开始对话」，在「新任务」里说想做的事。已有用户若停留在项目里，点左上角「回到任务视图」。按回车后，简单问题直接答，缺少材料时先提示补充，需要几项成果时先给分工。要自己决定，点「帮我分工」或「直接回答」。要用完整项目功能，点左下角「工作区」。

![浅色任务首页](../build/verification/ready/onmac45-light-15-home-1180x790.png)

## 设计和实施

| 遇到的困难 | 现在的操作 | 实测画面 |
| --- | --- | --- |
| 要先知道功能叫「本机小组」，还得找入口 | 一个输入框接收任意需求。空白时可以换一个示例，输入后提示会随需求更新。原有草稿核对和周报仍可从「看看例子」进入。 | [初次引导](../build/verification/ready/onmac45-real-welcome.png) · [项目入口](../build/verification/ready/onmac45-project.png) |
| 没看见结果就要挑人 | 先列出成果、顺序、职责和汇总人。可修改角色、增删步骤、重排或直接回答。取消保留原文。 | [短片分工](../build/verification/ready/folio45-case-movie.png) · [调整后](../build/verification/ready/folio45-movie-adjusted.png) |
| 不清楚正在做什么 | 当前步骤显示职责和已写字数。汇总后可逐步看过程稿，也可复核答复。 | [执行中](../build/verification/ready/folio45-craft-next.png) · [步骤记录](../build/verification/ready/folio45-craft-records.png) |
| 下一次还要从头配置 | 「接着做」找回任务和草稿。保存分工前先看通用名称和职责，复用时换新需求，重新确认。 | [保存前](../build/verification/ready/folio42-save.png) · [为旧书义卖复用](../build/verification/ready/folio42-reuse.png) |
| 看不懂内存设置 | 默认自动判断本机运行条件。常用选项分成外观、本次对话、通知与权限、数据与关于，保留完整设置。 | [对话设置](../build/verification/ready/onmac45-prefs-chat.png) · [最小窗口](../build/verification/ready/onmac45-small-prefs-display.png) |

本轮用 UIplus 内置 Impeccable 流程。按新手首次输入、看到结果、继续做事三段重新排版。深绿导航、折纸鸟、暖白画布、单列任务与分步记录构成主界面。完整工作区、快捷键、设置与原有会话继续共用同一份状态。[产品约定](../desktop/orca/PRODUCT.md)和[设计规范](../desktop/orca/DESIGN.md)记录了响应式布局和交互边界。

交互参考了 [Apple 的首次使用指引](https://developer.apple.com/design/human-interface-guidelines/onboarding)、[T3 Code 的输入与草稿](https://github.com/pingdotgg/t3code/blob/main/docs/user/composer.md)、[侧边对话](https://t3.codes/docs/thread-sidebar#side-chats)、[活动记录](https://t3.codes/docs/activity-log)以及 [Vercel 的键盘与交互指南](https://vercel.com/design/guidelines)。临时提问、带回草稿、就地查看记录和审批按本机权限边界实现。[Orca 上游许可](../third_party/orca/LICENSE)保留在工程和应用里，可从设置的数据与关于查看。

## 实际 Mac 窗口

使用 Apple Silicon 发布包和隔离的测试资料，在真实 Electron 窗口逐项操作。截图来自桌面应用。全部测试请求和文件均使用专门的样例。界面与原入口在最终安装版复查，文件、写入、分工复用和异常处理另有各轮实测，文件名中的编号代表测试轮次。正常用户资料只核对目录标识与在途任务数量，不用真实聊天发送测试请求。

最后直接从安装目录打开，通过 macOS 只截取这个测试进程的窗口。尺寸为 1920 × 978 点、2 倍显示。另用桌面版的渲染进程调整可视区域测小窗，未改系统分辨率。可查看[初次引导](../build/verification/ready/onmac45-window-welcome.png)、[浅色首页](../build/verification/ready/onmac45-window-light.png)、[深色首页](../build/verification/ready/onmac45-window-dark.png)、[分工建议](../build/verification/ready/onmac45-window-plan.png)和[窗口记录](../build/verification/ready/onmac45-windows.log)。

- [原功能对照](../build/verification/ready/onmac45-features-0.json)涵盖 9 组 45 个入口。[兼容性测试](../desktop/orca/tests/tool-compatibility.test.cjs)按改版前的清单核对原名、精确的命令前缀与 99 组关键词和功能的对应关系。逐个搜索并打开 19 个面板，其余 26 个命令逐个核对填入的草稿，再清空。没有执行这些命令。项目、对话切换和原有两种小组场景另行点验。[窗口操作记录](../build/verification/ready/onmac45-features.log)
- [外观与设置记录](../build/verification/ready/onmac45-ui.log)覆盖 90 个场景。深浅两色、12 至 28 的五档字号、600 × 400 至 1180 × 790 的八组尺寸和补充信息提示。在 600 × 400 和普通窗口分别检查四个对话入口、六个详细设置、键盘切换与原草稿。程序检查可见性、边界、交互目标与文字对比度，另行查看实际截图。[浅色小窗](../build/verification/ready/onmac45-light-15-home-600x400.png) · [深色大字](../build/verification/ready/onmac45-dark-28-clarify-600x400.png)
- [分工复查](../build/verification/ready/folio45-focus.log)覆盖短片、露营、社区活动、两种评估角度、两种讲题方法、杂志定价、搬家、软件测试、物料清单和目标缺失。修改角色、职责及总要求后可复看，再取消不会开始执行。分工仍有可能判断错误，请先看交付清单。
- [文件授权与费用出处](../build/verification/ready/onmac42-quote.log)使用两份虚构报价。拒绝后无读取结果，另开测试只同意读取这两份材料。A 的 9,800 元加第 5 行的 800 元运费为 10,600 元，B 为 10,200 元。[费用详情](../build/verification/ready/onmac42-detail.png)与询价草稿都留在聊天。未发送邮件。转发前请自行复核语气、署名及条件。
- [Excel 导出](../build/verification/ready/onmac42-export.log)使用独立样例。拒绝后没有新文件。允许一次后只写入一个新文件，另行解包读取工作表，表头为物料和数量，铅笔 12，纸张 20。
- [工作区终端](../build/verification/ready/onmac45-terminal.log)在隔离目录中运行了一条只读算式，实机显示 365 加 265 的结果为 630，随后点「回到任务视图」。本机临时签名没有提供独立终端服务要求的签名标识。日志显示终端由应用自身启动，能输入指令和显示结果，未验证退出后终端持续运行，也未实测 GitHub 账号联动。

## 原功能在什么地方

左侧点「工具」，可按原名或用途搜索。以下两列分别记录点击后的行为。打开面板后仍需选择具体操作，填入的命令可继续编辑。完整工程功能从左下角「工作区」进入，回到日常问答点「回到任务视图」。

| 分组 | 点击后打开 | 填入命令，等待用户发送 |
| --- | --- | --- |
| 工具 | — | 生成文稿、生成表格、会议纪要、报价对比、文件清单、复核资料 |
| 输入辅助 | 随手整理、发前核对、临时提问、草稿箱 | — |
| 协作与流程 | 分工协作、工作流、自定义团队 | 分步复核、请教助手、专家会诊 |
| 资料与检索 | — | 查看出处、检索资料、建立索引、清除索引 |
| 项目与电脑 | 分析窗口、Git 多方案 | 只读分析、审阅代码、修改项目、修改并验收、操作 Mac |
| 改动记录 | — | 查看改动、对照文件、恢复文件 |
| 对话设置 | 记忆、回复偏好、窗口与快捷键、设备共享、系统设置、扩展与服务 | — |
| 扩展与服务 | — | 会话信息、本机扩展、MCP 服务、命令规则、使用帮助 |
| 当前聊天 | 使用指南、模型与权限、常用模板、待办 | — |

## 响应速度

首轮建议使用本机规则。测试在应用前台从回车、点击发送或主动分工开始计时，到建议卡的确认按钮可用且中心位置命中为止。另测两次刷新回调结束和取得窗口截图的时点。后者含截图处理开销。下列数字都不含生成正文所用的时间。切到后台时渲染可能受系统限速，曾观察到第二次回调等了一秒以上。

| 前台测量，每轮 10 次 | 确认可点的中位数 | 可点范围 | 两次刷新中位数 | 截图返回中位数 |
| --- | ---: | ---: | ---: | ---: |
| [改版期间](../build/verification/ready/onmac42-times.json) | 9.65 ms | 6.3–26.6 ms | 44.3 ms | 87.5 ms |
| [最终安装版](../build/verification/ready/onmac45-times.json) | 6.85 ms | 5.9–8.6 ms | 29.15 ms | 72.85 ms |

两轮都用五个固定输入各测两次，包含按回车、点击发送和手动要求分工。时间按应用内事件与控件命中测量，可看[最终安装版日志](../build/verification/ready/onmac45-time.log)。不包括键入、读完文字或看懂方案的时间，也不代表每台电脑都能达到这个速度。

输入检查在本机进行。没有加载模型也可看建议。对话回复和确认后的协作仍会受到模型、上下文、可用内存和磁盘速度的影响。

| 真实本机模型 | 观察结果 |
| --- | --- |
| [先前一次冷启动](../build/verification/ready/onmac42-direct.log) | 发出月球问题后，27.2 秒内看到相关文字，31.2 秒看到完整答复。 |
| [社区天文馆夜游](../build/verification/ready/folio42-live.log) | 确认后约 124 秒得到方案。独立核对时长为 5 加 10 加 10 分钟，含三件器材和一句招募语。随后保存分工，换成旧书义卖，取消后没有发起下一轮。 |
| [短片初稿](../build/verification/ready/onmac42-film.log) | 约 94 秒。要求三行共 120 字、15 秒短片，首稿给了八行，没有完整标明分镜时间。在同一对话[手动追问](../build/verification/ready/onmac42-follow.log)后约 29 秒得到三行和三个时间段。 |
| [加入格式检查后](../build/verification/ready/folio43-movie.log) | 首次给出三行和连续的 15 秒分镜，但写了 150 字。应用显示超出 120 字上限，[核对并发送修改要求](../build/verification/ready/folio43-review.png)后约 40 秒得到[三行 120 字](../build/verification/ready/folio43-revision.log)。成稿还混入了标题评价。 |
| [一次低缓存预算下的短片生成](../build/verification/ready/folio44-movie.log) | 7 GiB 缓存上限，确认后约 174 秒写了三行共 151 字，超过 120 字。手动在系统准备好的修改要求中补充「第一行只写剧情，第二行写镜头和起止秒数，第三行只放片名」，[同一对话修订](../build/verification/ready/folio44-revision.log)约 40 秒后得到[三行 58 字](../build/verification/ready/folio44-corrected.png)。 |
| [亲子手工课](../build/verification/ready/folio45-craft.log) | 用同一发布包的签名应用，确认后约 107 秒完成。先算费用再写招募语，核对卡纸 24 元、画笔 12 元、合计 36 元。[分工确认](../build/verification/ready/folio45-craft-preview.png) · [两步记录](../build/verification/ready/folio45-craft-records.png) |
| [安装版新会话](../build/verification/ready/onmac45-direct.log) | 初始设置下直接回答月球问题，26.5 秒内看到相关文字，约 35.3 秒收到[完整答复](../build/verification/ready/onmac45-answer.png)。[自动选定 7 GiB](../build/verification/ready/onmac45-budget.log) 缓存上限。 |

**总成本和参加者应付的费用要分开核对。** 手工课初稿把 36 元写成对外的费用。打开「复核这条答复」再点「用本轮需求核对」，[规则标出四个金额](../build/verification/ready/folio45-proof.png)，包括正确算出的金额。点最后一项能定位到招募语里的第二个 36 元。在测试待发稿里手动删去收费措辞后，[重新核对](../build/verification/ready/folio45-proof-fixed.png)保留了三处计算明细。关闭时确认放弃待发稿修改，原答复仍保留。没有发布或发信。

针对输出，把全文限制放到汇总说明后面，分开标题创作、标题解读和起名。对于有限字要求的短稿，标题默认只写标题本身，明确要求分析时保留说明。格式检查不会剪掉原文、自动重发或替用户决定是否采用。实际输出仍需核对。

自动调节适用于可验证的默认 Sushi 本机服务、单个兼容的混合专家模型和普通文字任务。按物理内存、可用内存、内存压力和模型加载状态选择路径。原本已加载的模型优先复用，原服务保持运行。不同负载下的抽样记录包括 [7 GiB](../build/verification/ready/live-budget42.log)、[11 GiB](../build/verification/ready/onmac42-budget.log)、[14 GiB](../build/verification/ready/live-budget39.log) 和 [20 GiB](../build/verification/ready/live-budget43.log) 的自动预算。这里测量的是临时服务的缓存上限，实际进程还需要上下文等内存。极高内存压力下会暂停新加载。图片、其他服务和固定团队继续按原路径运行。

## 脚本与异常路径

| 检查 | 结果 | 证据 |
| --- | --- | --- |
| 任务视图与本机引擎 | JavaScript 291 项、桌面端 Python 91 项、根目录 Python 721 项分别通过。套件各自统计，未去重相加。 | [JS](../build/verification/ready/js45.log) · [桌面](../build/verification/ready/py45.log) · [根目录](../build/verification/ready/root45.log) |
| 意图判断 | 三批样例分别为 425、72、24 条。最后一批首次对上 22 条。修正后按预期直接答复、追问或建议分工的条数分别为 425、72、24。已参与调试的样例只说明回归结果，不能推断所有自然语言输入的正确率。 | [分类检查](../build/verification/ready/suite45.log) · [最后一批原题](../build/verification/ready/ordinary-firstuse40.json) |
| 可控模型测试 | 本轮开发中使用隔离的故障模拟服务检查中文输入法选字、连按回车、重复确认、失效建议、取消后迟到响应、调整模型或会话、第二步失败、内存错误和重启。失败后没有自动提交下一步。离线能预览，重连后保留编辑内容。 | [故障用例](../build/verification/ready/testfixture36-edges.log) · [恢复](../build/verification/ready/testfixture36-reopen.log) · [离线](../build/verification/ready/fixture31-offline.log) |
| UIplus 和图解 | 界面静态扫描未报问题。终验另查桌面应用实图。离线图解在 320、390、1024 和 1320 像素四档宽度检查了 9 页、45 个工具、缩放、键盘和空搜索。 | [静态报告](../build/verification/ready/ui-audit45.json) · [图解复测](../build/verification/ready/guide-final45.log) |

用户可编辑内容以[桌面客户端源码](../desktop/orca/src/)和[验收用例](../desktop/orca/tests/)为准。首轮预览只用本机规则解析文字，不调用模型，也不读取附件正文。需要模型重新建议时可点「用模型细化」。前后步骤可能沿用同一个错误，数字、附件、对外承诺、时长与署名仍需人工核对。模型有时不遵守篇幅。普通文字提问若写明全文限字或精确行数（1 至 10 行），应用会在答复完成后核对。字数含标点与格式符，不计空白。只计非空行，显示折行不计。引用材料或逐项限字等容易误判的情况会跳过。发现不符合时可点「填入精简要求」或「填入调整要求」。修改请求可以编辑，用户手动发送后才会重写。原稿保留。[字数调整实测](../build/verification/ready/testfixture34-real-shorten.log) · [原样回放八行答复](../build/verification/ready/testfixture45-small-lines.png) · [已有草稿的选择](../build/verification/ready/testfixture45-draft-choice.png) · [模拟回放记录](../build/verification/ready/fixture45-rerun.log)

## 安装、回退与范围

- 安装在 `~/Applications/本地助手.app`。Apple Silicon、macOS 14 及以上。保留原有应用标识、会话库和偏好目录。采用本机临时签名，未做发行公证。重新启动后 macOS 可能要求重新选择系统权限。包内不含权重、测试资料和用户账号。
- 本轮使用校验过的 Orca 1.4.310 发行组件、离线源码和重新编译的应用资源。[安装校验](../build/verification/ready/verified-installed45.log)逐一检查签名、资源、应用包、解压结果、原版回退包。直接与改版前的应用备份比对，[原有 5,059 个文件或链接](../build/verification/ready/Application-from-initial-45.json)、[7,526 个归档条目](../build/verification/ready/ASAR-from-initial-45.json)都保留了相应路径。菜单对照与文件清单仅覆盖存在性和已测试入口。
- [源码包校验](../build/verification/ready/source45-package.log)核对 46,844 个文件的内容和权限。[转译检查](../build/verification/ready/source45-verified.log)覆盖 108 个新增或变动的文件。限定范围的 13 个 TypeScript 文件中，上游与本版都缺少本机 `react-i18next` 类型依赖，其余诊断数为零。未执行上游完整 pnpm 构建。
- [应用校验值](../build/本地助手-20261219-任务视图-AppleSilicon.zip.sha256) · [源码校验值](../build/LocalAssistant-Fold-20261219-Source.zip.sha256) · [改版前的应用备份](../build/.rollback/recovery-20261219-174624-279520.zip) · [普通启动检查](../build/verification/ready/normal45.log)
- 如需回退，先正常退出应用。解压备份到独立目录，保留当前应用副本后再替换程序。备份只含应用，聊天和配置仍在原资料目录。
- 本机曾弹出[通知权限提示](../build/verification/ready/testfixture45-transition.png)，可能短暂遮住小窗口的输入区。没有代改系统通知设置。提示消失后已复测草稿与按钮。
- 本轮没有实测手机、手表、跨机网络或第三方登录，26 条命令按菜单逐项检查时只验证填入内容，另有文件和表格流程的独立实测。没有连接真实外部账号或替用户发布内容。
