# 本地助手 Mac 版 · 智能分工实测记录

2026 年 12 月 19 日 · 实测系统 macOS 27.2.1，Apple 芯片，96 GB 统一内存。应用包声明的最低系统版本为 macOS 14。本轮验证本机普通聊天、任务协作和相关的文件授权。在用户常用资料目录只核对元数据，原有文件标识在验收前后保留，测试使用隔离的资料目录和合成内容。

**本次结论**　同一输入框中的普通问答、建议与修改、确认后执行、单独读取授权、交付复核和重启复用，在这台 Mac 的安装版上通过。用户无需先创建团队。协作由同一个模型依序处理，重要数字仍需核对。本机默认大模型有加载失败记录，以下计时是在每个测试聊天里主动开启省内存模式后得到的单次观察。

| 安装版操作 | 实测耗时 | 复核结果 |
| --- | --- | --- |
| [半天活动](../build/verification/intent/desk21-plan.png) | 约 55 秒给出三步建议，改成两步后从点击确认到见到成果约 45 秒 | [流程、邀请和预算](../build/verification/intent/desk21-delivered.png)共 61 个字符，人均 100 元 |
| [续问算术](../build/verification/intent/desk21-follow.png) | 应用显示 22 秒 | 16 加 7 等于 23，没有重用前一次分工 |
| [比较报价并写询价邮件](../build/verification/intent/quote21-full.png) | 约 55 秒给出两步建议，授权读文件后约 115 秒交付 | B 比 A 少 400 元。邮件含换行共 86 个字符，未发送 |
| [查粘贴材料末行](../build/verification/intent/pasteReal21-delivered.png) | 授权读材料后约 37 秒 | 249 行中只在末行出现的编号 742913，直接回答正确 |

## 打开应用后

1. 新建对话，在「你想完成什么？」下写需求。想试试建议，可以写「给 20 人排 60 分钟读书会，茶点每人 6 元、场租 90 元，算费用并写邀请」。
2. 保持「自动判断」即可。简短问题直接答。缺少比较对象或原文时，先补一项。也可以写完直接点「帮我分工」。
3. 看要交付的内容、每一步和顺序。要增加、删除或调换步骤，点「调整分工」。选择「按此分工开始」才让角色执行。选择「直接回答」只发送原始需求。取消会留下原稿。
4. 成果旁可展开步骤，或点「保存分工」核对通用职责。下次通过「自动判断 → 已保存的分工」使用，重新提供任务材料并确认。

[打开六步图解](../build/本地助手-图解智能分工.html) · [首次使用](../build/verification/intent/desk21-welcome.png) · [主界面](../build/verification/intent/desk21-home.png) · [全部操作说明](orca-studio.md)

## 安装版实机测试

### 从一句话开始，到下一轮普通聊天

在个人「应用程序」目录启动已签名的新版，使用新的空白测试资料目录。测试专用的主目录里仅存放样例和运行所需数据。真实模型使用这台 Mac 上已有的服务。对话、草稿、审批和材料均为测试专用。以下耗时是本次的窗口实测，受冷启动、模型和其他任务影响。

| 步骤 | 看到的结果 | 可查证的记录 |
| --- | --- | --- |
| 第一次打开 | 首页写着「你想完成什么？」和「简单问题直接答，需要分工先问你。」输入框旁直接显示「自动判断」「帮我分工」。点击指南可以回到本聊天的模型与权限面板，没有改模式、发消息或换对话 | [首页](../build/verification/intent/desk21-home.png) · [指南](../build/verification/intent/desk21-guide.png) · [模型入口](../build/verification/intent/desk21-guide-path.png) |
| 描述目标 | 在第二个空白聊天中，先点「更多 → 模型与权限 → 开启省内存模式」。确认开启时没有提交消息，再输入「周六给30人办亲子活动，预算3000元。帮我排半天流程、算费用，写一段能发到群里的邀请。」 | [选项](../build/verification/intent/desk21-compact.png) · [启用后](../build/verification/intent/desk21-enabled.png) · [临时服务设置](../build/verification/intent/desk21-budget.log) |
| 先看建议 | 手动提交后约 55 秒出现预览。应用先说会给流程、预算和群发文案，再列出流程策划师、预算核算员、文案撰写人。预览没有开始工作 | [原始建议](../build/verification/intent/desk21-plan.png) |
| 改成两步 | 删除一步，调换其余两步，修改为活动策划和费用复核。要求只有两个环节、一句邀请、人均费用，成品限 120 字并以「待定地点」结束。点击「按此分工开始」后才显示第 1 步正在运行 | [调整](../build/verification/intent/desk21-edit.png) · [确认前](../build/verification/intent/desk21-ready.png) · [执行中](../build/verification/intent/desk21-running.png) |
| 收到结果 | 从点击确认到观察到成果约 45 秒，应用记录工作时间为 42 秒。两个环节为亲子手工、趣味游戏，邀请保持中性，预算 3,000 元，按 30 人分摊得 100 元，末尾为「待定地点」。展开步骤看到执行顺序和两项实际设置的职责。没有向任何群发消息 | [交付](../build/verification/intent/desk21-delivered.png) · [展开记录](../build/verification/intent/desk21-steps.png) |
| 继续聊 | 点「保存分工」，确认只保留可复用的职责。随即在同一聊天问 16 加 7，约 22 秒后直接回答 23，原分工没有再次运行 | [保存](../build/verification/intent/desk21-save.png) · [普通追问](../build/verification/intent/desk21-follow.png) · [完整运行记录](../build/verification/intent/desk21-live.log) |

**默认模型的加载问题**　在上一份安装构建上，默认模型首次提交后约 61 秒提示加载内存不足。点提示开启本聊天的省内存模式，原文完整保留。等到手动再次提交才重试，连同失败和切换共约 130 秒见到建议。确认后约 44 秒收到成品。原有模型和服务配置没有更改。当前安装版的实机任务主动选择了省内存模式，不能据此推断大模型在默认设置下一定能装入内存。

[当时的错误](../build/verification/intent/desk20-default-issue.png) · [省内存选项](../build/verification/intent/desk20-low-option.png) · [保留原稿](../build/verification/intent/desk20-enabled.png) · [重试和交付](../build/verification/intent/desk20-live.log)

### 选中哪条答复，就核对哪一轮

较早的真实测试把预算写成了总价，还增加了「限30人」「速报名」。在同一轮开发中用改进后的核对功能打开这条答复，后面已有新的算术问题。点「复核这条答复 → 用本轮需求核对」，应用使用当时的亲子活动需求，标出以上三处，保留人均 100 元。点标记准确选中待发稿里的文字，改完重查，提示从三处变为零。原聊天和输入框未变动。对本次新答复也做了同一操作，没有误报预算及人均值。

这个功能使用本机规则，只有依据合适时才显示一键核对。依据在文件里或涉及其他记录时，可以手动粘贴。它只提示可能的差异，不能保证所有内容正确。发给其他人前仍需核对事实、单位和承诺。

[上一版原答复](../build/verification/intent/desk16-delivered.png) · [三处提示](../build/verification/intent/proof17-small.png) · [定位原句](../build/verification/intent/proof17-target.png) · [改稿后](../build/verification/intent/proof17-clean.png) · [操作记录](../build/verification/intent/proof17.log) · [本次安装版重查](../build/verification/intent/desk21-proof-checked.png) · [核对日志](../build/verification/intent/desk21-proof.log)

### 用两份材料比价，还要写一封邮件

第一次打开空白聊天，从「使用指南」进入本次分工说明，再沿模型指南回到「模型与权限」，主动开启文字省内存模式。选择 @ 提示中的两份报价，写下「请对比两家供应商的报价，再给供应商 A 写一封询价邮件，核实运费和交期。邮件要有称呼，100 字以内。」文件标记位于第一行最前面。

- 在个人应用目录运行的最新签名版上，约 55 秒后看见报价分析师、商务专员的建议，尚未请求读文件。点「按此分工开始」后单独询问本轮是否允许读取这两个文件。选「允许一次」后约 115 秒看到表格、说明和邮件。
- 独立重算。A 的 9,800 元加 800 元运费为 10,600 元，交期 3 天。B 的 10,200 元已含运费，交期 5 天。两家均含安装费。B 便宜 400 元。点击 A 可以查到运费来自原文第 5 行。
- 第二步运行中点开第一步原稿，能查看两家报价、另收项、合计、交期和原文位置。交付后再次点开核对，第一步没有抢写邮件。第二步给出称呼「供应商A」，引用报价号、800 元运费和 3 天交期，要求对方核实金额和其他未列明费用。邮件含换行 86 个字符，没有角色落款。未发送邮件，未导出文件。

[样例 A](../build/verification/intent/样例/QuoteA.md) · [样例 B](../build/verification/intent/样例/QuoteB.md) · [分工](../build/verification/intent/quote21-preview.png) · [读取许可](../build/verification/intent/quote21-permission.png) · [边执行边查看](../build/verification/intent/quote21-active-detail.png) · [第一步](../build/verification/intent/quote21-record-one.png) · [第二步原稿](../build/verification/intent/quote21-record-last.png) · [完整表格与邮件](../build/verification/intent/quote21-full.png) · [费用出处](../build/verification/intent/quote21-detail.png) · [实测](../build/verification/intent/realquote21.log) · [独立复算](../build/verification/intent/observed-outputs21.log) · [切换聊天后核对](../build/verification/intent/persist21-read.log)

做完活动和算术题再回到报价对话，整张表与邮件仍在，去除空白后和交付时逐字一致。再回到[活动对话](../build/verification/intent/desk21-restored.png)，两轮记录都在，两个聊天的输入框也都保持为空。

### 在 249 行材料里直接查找

在新对话粘贴 34,412 字节的虚构展览记录，问「请只回答记录最后一行的寄存柜编号。」文本被应用转换为附件。应用显示「粘贴的文本 1」，未把内部路径放入标题。这个单项查询直接进入读取确认，没有出现角色建议。点「允许一次」后约 37 秒收到正确的 742913，编号只出现在材料最后一行。

[粘贴后](../build/verification/intent/pasteReal21-input.png) · [读取提示](../build/verification/intent/pasteReal21-permit.png) · [答复](../build/verification/intent/pasteReal21-delivered.png) · [记录](../build/verification/intent/paste-real21.log)

### 关闭和重开后继续使用

本轮由隔离的安装版启动临时服务。另开新对话，省内存模式未启用。回到开启过它的对话仍能继续使用。正常退出应用后，临时服务随之关闭，原有服务进程身份不变。重启后默认服务保持原样，临时模式已关闭。

在新任务中选取刚保存的「活动安排与复核」，改用社区舞蹈需求。界面恢复了保存时确认的通用职责，不含亲子活动、周六、原来的预算、旧附件或补充要求。没有自动开始，取消后新需求还在。

[换对话](../build/verification/intent/pasteReal21-other.png) · [重开后复用](../build/verification/intent/desk21-reused.png) · [重启验收](../build/verification/intent/desk21-restart.log) · [正常退出与资源释放](../build/verification/intent/desk21-quit.log)

### 每一步究竟做了什么

在较早一份安装版里，比价最终数字和 85 字符邮件都正确，允许读取后用时 209 秒。但点开步骤记录，发现负责比价的第一步也起草了邮件。用户在最终答复里只看见一封，实际两位角色重复做了部分工作。新版保留全部需求、已确认的限制和步骤列表，在每个中间步骤的输入末尾单列本步编号、角色和职责。最后一步的输入仍以原始需求与总要求收尾，负责完整交付。没有增加模型调用，也没有引入指定行业的角色表。

用同一临时服务比较两种输入。原方式这一次用 47 秒写了 53 个字符，只列出报价、运费和交期。新方式用 50 秒写了 97 个字符，还给出含运费合计、安装费条件及交期取舍。两组都未提前写信。另测首步明确需要写欢迎信时，模型给出一封写明周二晚 7 点、地点待定的欢迎信。三步自动测试则检查前一份草稿中即使写了「现在只完成这一步」，也不能覆盖当前已确认的角色和职责。上述均为有限样例，不能据此承诺每次输出都不会重复。

[改进前的第一步](../build/verification/intent/quote19-record-one.png) · [改进前的最终答复](../build/verification/intent/quote19-result.png) · [当时的计时](../build/verification/intent/realquote19.log) · [同一服务对照](../build/verification/intent/scope-probe.log) · [新增测试最初失败](../build/verification/intent/scope-red.log) · [修正后通过](../build/verification/intent/scope-green.log)

下一版用相同的自动分工实际复测，准备建议约 37 秒，授权后约 115 秒交付。第一步只有两家报价的事实和出处，第二步才写 84 字符的邮件，两个角色都按职责工作。一次在运行中点开记录的脚本因页面仍在滚动没有点中。等到同一轮完成后重新点开两份原稿，无需重发。邮件称呼为「供应商A」，早期脚本只认「尊敬」等问候词，误报称呼缺失。对照原文重新检查称呼、费用、交期和字数时发现，模型把「商务专员」单列为落款，并没有得到这样的署名要求。

[上轮首次验收记录](../build/verification/intent/check-quote20.log) · [重新核对](../build/verification/intent/observed-outputs20.log) · [第一步](../build/verification/intent/quote20-record-one.png) · [第二步](../build/verification/intent/quote20-record-last.png) · [运行中点击记录](../build/verification/intent/quote20-checkearly.log)

### 保留原稿，避免误用角色署名

仅针对已确认分工中要求起草信件的任务，应用在展示成稿前检查末尾是否有一个只包含最后角色名的独立段落。在命中该规则、且没有明确署名要求或原文保留要求时，成稿去掉这个段落，步骤原稿仍可查看。核对岗位清单、要求保留署名和末尾为其他姓名时，保留原文。该规则无法识别所有格式的落款，也不会核验发件人的真实身份。用户转发前仍要自己检查。

在最终签名应用内使用受控服务回放同一份真实模型原稿，逐字核对成稿仅去掉末尾的角色名。第二步记录仍含该段落。共一次建议、两次角色请求，工具数为零。另在个人「应用程序」安装版中用真实模型重新提交两份测试报价，结果见上文。

[原样回放](../build/verification/intent/letter-window21.log) · [成稿](../build/verification/intent/stub21-result.png) · [同一轮的第二步原稿](../build/verification/intent/stub21-record-last.png) · [调用记录](../build/verification/intent/letter-events21.jsonl) · [新增测试最初失败](../build/verification/intent/letter-red.log) · [保留原文的反例](../build/verification/intent/letter-red-keep.log) · [修正后](../build/verification/intent/letter-green.log)

### 输入示例之外的任务，检查汇总有没有漏项

「我想整理家里的书架。小说有32本，科普18本，漫画10本。每格最多放15本，允许混放。帮我算出最少用几格，安排每格放哪些书，再给每格写一张标签。」

这句话不在原先的 225 句回归样本内。测试没有选模板、打开手动分工、指定角色或调整系统建议。首轮自动推荐空间规划师和标签设计师，用时约 20 秒。第一步的原始记录已列明 60 本书怎样分到 4 格。最后一位只交付了四张标签，遗漏逐格数量。应用认为执行完毕，实际交付未通过。

[原始建议](../build/verification/intent/shelf17-plan.png) · [第一步已有的数字](../build/verification/intent/shelf17-initial-detail.png) · [遗漏明细的答复](../build/verification/intent/shelf17-result.png) · [第一次执行记录](../build/verification/intent/shelf17-execute.log)

修正后，最后一位先对原始需求的所有交付内容负责，再补自己的职责，不额外调用模型。以前面的分配结果为例，要求把每份数量及对应说明放在一起。多份较长的过程稿共享 6,000 字符的交接空间，保留短稿与长稿首尾，超出部分用省略提示。成果旁保留「查看 N 步记录」，即使计时详情折叠也能直接核对前面的输出。没有增加针对书架、标签或特定数字的产品规则。

**第一次修正**　在前一份签名包中使用完全相同的需求、模型、两项职责和顺序。数量和四张标签已交齐，每格 15 本，四格共 60 本。模型额外附了重复的备选方案。临时服务按可用内存设置 12 GB 缓存，确认到交付耗时约 470 秒。初次点击验收在列表滚动未停时没有点中记录，保留了脚本报错。滚动停止后，在同一轮中点开记录再选第一步即可查看原稿，没有重新执行任务。

[过程与结果](../build/verification/intent/shelf18stage-execute.log) · [前一版完整答复](../build/verification/intent/shelf18stage-result.png) · [重测分步记录](../build/verification/intent/shelf18stage-record.log)

**第二次调整**　取消把中间输出写成多段说明的默认引导。过程稿优先提供实际成果与必要依据，短任务尽量在 150 字内写清。汇总时把相互对应的数据与文字放在一起。需要长文、详解和多套方案时仍按要求输出，不在界面强制截断。

在下一版签名包中原样重试，自动建议用时 40.8 秒。从确认到交付用时 89.4 秒，模型给出一套 125 字符的结果。独立提取每一格的数量，前两格分别放 15 本小说，第三格放 2 本小说和 13 本科普，第四格放 5 本科普和 10 本漫画。每格恰好 15 本，4 格是最少格数，小说、科普、漫画的总数分别为 32、18、10，四张标签都与书目对应。从「查看 2 步记录」再点第一步就能看到空间规划师的原始分配。两次修正的验证均使用 12 GB 缓存。计时是这台机器的单次观察，不能推算一般速度。

同一窗口还验证了「把这段话翻译成英文。」没有提供原文时会先提示补充材料。按 Esc 返回仍保留原文，没有提交给模型。

[此次建议](../build/verification/intent/shelf19stage-plan.png) · [成品](../build/verification/intent/shelf19stage-result.png) · [打开记录](../build/verification/intent/shelf19stage-record-entry.png) · [角色原稿](../build/verification/intent/shelf19stage-record-one.png) · [核算数量](../build/verification/intent/shelf19-counts.log) · [三次观察](../build/verification/intent/timing-report19.log) · [两次点击](../build/verification/intent/shelf19stage-record.log) · [补充材料](../build/verification/intent/shelf19stage-clarify.png) · [操作](../build/verification/intent/shelf19stage-entry.log)

**调整各步职责后复测**　增加中间角色的职责说明后，在签名包里重测。这是最后一次信件落款修正之前的构建。临时服务本次自动选择 16 GB 缓存。原样输入 40.3 秒后出现同样的两项分工，确认后约 75.9 秒显示完整答复。第一步仅算格数、安排每格内容，未代写标签。第二步据此给出 4 格的完整分配和 4 张标签，逐格复算均为 15 本，实际总数 60 本。另一次缺原文翻译测试在 198 毫秒内给出补充提示。

[建议](../build/verification/intent/shelf20stage-plan.png) · [逐步执行](../build/verification/intent/shelf20stage-run.png) · [第一步原文](../build/verification/intent/shelf20stage-record-one.png) · [最终答复](../build/verification/intent/shelf20stage-result.png) · [核算](../build/verification/intent/shelf20-counts.log) · [实际记录](../build/verification/intent/shelf20stage-all.log) · [缓存](../build/verification/intent/shelf20stage-budget.log) · [缺少原文](../build/verification/intent/shelf20stage-clarify.png)

## 跨场景和真实模型

以下任务在本机运行的 Mac 应用中用测试资料和真实模型提交。建议、角色执行、附件审批和普通回答分别观察。本轮重点路径在最终安装版复测。表内其余样例在同一轮开发的不同构建上完成，保留当时的记录。不同角色共用同一本机模型，按顺序工作，不能当作多个独立模型的交叉验证。

| 需求或操作 | 实际观察 | 证据 |
| --- | --- | --- |
| 天文馆夜游 | 首次能执行建议的三个角色，但将用户指定的三行写成一段，还自行设定了报名限额。调整最后一步的输入顺序，将前面成员的意见放进单独字段，把原需求与确认要求放在末尾。原样重测，得到三行共 100 个字符，依次为 25 分钟动线、三件器材及一句招募语，没有额外报名条件。未添加针对天文馆的业务规则 | [最初输出](../build/verification/intent/museum-delivered.png) · [重新测试](../build/verification/intent/trial13b-delivered.png) · [过程](../build/verification/intent/trial13b.log) |
| 读书会流程、总费用和邀请 | 没有手动改分工。成品按要求交付三行，五段时间为 5、15、25、10、5 分钟。20 份茶点合计 120 元，另加 90 元场租，总计 210 元。没有添加未要求的收费方式 | [成品](../build/verification/intent/mem11-delivered.png) · [实测](../build/verification/intent/mem11-flow.log) |
| 后续提问和切换 | 紧接着问 71 减 24，直接回答 47。新聊天未继承模式，切回原聊天仍在。关闭省内存模式时未发送的草稿完整保留 | [回答](../build/verification/intent/mem11-plain.png) · [操作记录](../build/verification/intent/mem11-journey.log) |
| 海底图书馆 | 借阅、应急分流、广播。取消后原需求仍在 | [建议](../build/verification/intent/aux10-cross-library.png) |
| 日语学习 | 30 天按周安排练习并设计验收小测。没有额外的日期、地点确认环节 | [建议](../build/verification/intent/aux10-cross-study.png) |
| 极夜巡演 | 依路线规划、供暖备用量、延误广播分别安排工作 | [建议](../build/verification/intent/aux10-cross-strange.png) |
| 社区旧物交换会 | 输入单项说明后手动点「帮我分工」，可以预览并撤回 | [建议](../build/verification/intent/aux10-cross-manual.png) |
| 需求没有具体对象 | 比较电脑时询问要比哪几款。「帮我看看这个」提示粘贴或添加材料 | [比较对象](../build/verification/intent/aux10-cross-computer.png) · [待补材料](../build/verification/intent/aux10-cross-vague.png) |
| 复用与停止 | 重新打开应用后，保存的分工不带旧任务、旧材料或补充要求。按新目标确认执行，再点击停止，未执行项没有记为成功 | [复用](../build/verification/intent/sign-reused.png) · [停止](../build/verification/intent/sign-stopped.png) |

### 文件、审批和既有能力

| 检查 | 结果 | 证据 |
| --- | --- | --- |
| 当前聊天内添加文件 | 文件消失或审批时已被改动则不继续。拒绝读取没有执行角色。允许后，按材料中 300 元和 80 元两笔支出、20 人，算出 380 元、人均 19 元 | [改动](../build/verification/intent/sign-attachment-changed.png) · [拒绝](../build/verification/intent/sign-attachment-denied.png) · [允许](../build/verification/intent/sign-attachment-allowed.png) |
| 大段粘贴与普通问答 | 当原生输入框把长文本转成「粘贴的文本」时，过去会报附件无法关联，或直接回答时漏掉材料。现在只在当前聊天授权后读入资料，文件在审批时被更换则停止。自动标题显示实际问题。以下为受控服务的权限测试，正文质量另测 | [允许读取](../build/verification/intent/big19-approved-permission.png) · [发生变化](../build/verification/intent/big19-changed-end.png) · [拒绝](../build/verification/intent/big19-denied-end.png) · [调用次数](../build/verification/intent/app19-materials.log) |
| 三份报价 | 核对总计 10,200 元、10,400 元和 10,600 元，能查到 C 的额外安装费行。只读时没有导出 | [操作记录](../build/verification/intent/sign-regress.log) |
| 写 Excel | 拒绝后保留预览，没有文件。允许一次后只写一份。单独解开工作簿，读取 XML 核对两列及铅笔 12、纸张 20 | [拒绝](../build/verification/intent/export-denied.png) · [保存](../build/verification/intent/export-saved.png) · [独立回读](../build/verification/intent/check-export.log) |
| 修订与固定团队 | 周报保留 12 人试用、8 人建议、修复 3 项。单次复核的样品通知把 3 处差异修正到 0，复制内容与修订稿相同 | [团队交付](../build/verification/intent/weekly-result.png) · [修订核对](../build/verification/intent/revision-proof.png) |
| 断开、恢复和连续使用 | 没有连接到模型时能试用模板、核对文本和查看说明。重新连通后复用原分工。重启后可找回只含草稿或待办的原对话 | [离线](../build/verification/intent/p8-off.log) · [重新连接](../build/verification/intent/testfixtureretry9-retry.log) · [恢复](../build/verification/intent/p8-resume.log) |


## 故障注入和操作边界

以下检查使用真实应用窗口和受控的本机测试服务。测试服务只接收合成内容，不转发。它可以按需延迟、断开、返回错误格式或在特定步骤失败，用于精确计数。模型输出的内容质量另看上面的实机案例。

- 输入法组合期间按回车不会误发。连续回车只准备一次建议。按 Esc 回到输入框。取消、换模型、切聊天、修改原文和关闭应用时，迟到的建议不会执行角色。
- 直接回答、仅留一步、无效返回和服务断开都不会擅自分工。点击两次开始，只观察到一次建议调用和两个修改后的角色调用，两个角色都获得了补充要求。
- 故意令第二步失败，第三步调用次数为零。第一步运行时停止，后面各步显示未完成。未确认的建议经过重启只恢复原稿。
- 执行第二步和第三步时，上一步的内容归到「查看步骤记录」，可展开再折叠。第 2 步失败时明确显示「第 2 步未完成 · 查看记录」。未结束或混有真实工具的记录保留原有状态。
- 将 46,870 字节的样例粘贴成附件。只准备建议时，测试服务未收到任何样例正文。确认并允许本轮读取后，三个角色均收到材料，工具数均为零。点「直接回答」或问一句「材料费是多少」都只调用一次普通回答。拒绝权限和等待授权时替换文件两种情况下，都没有任何后续角色或回答调用。另用自动化覆盖其他聊天、软链接、硬链接、文件消失和指纹不符。
- 将报价文件放在开头并使用「请对比」时，旧判断会漏掉比价之外的书信任务。增加礼貌用语测试，自动标题先提取任务再截短，手工重命名不变。程序计算金额，最后一步额外提交文字成果。

[运行记录](../build/verification/intent/app19-edges.log) · [失败步骤](../build/verification/intent/edge19-failed-step.png) · [已停止](../build/verification/intent/edge19-stopped.png) · [展开记录](../build/verification/intent/details19-detail-3.png) · [重启和显示检查](../build/verification/intent/app19-layout.log)

**短句的边界**　自动判断只根据本轮文字和材料状态决定是否先提议分工，倾向于让简单问题直接回答。用同一组书架数据，只写「帮我安排书架，每格写一张标签」走直接回答。明确同时要求最少格数、摆放方案和标签会给出建议。需要强制预览时，直接点输入框旁的「帮我分工」。[同一数据的三种输入](../build/verification/intent/wording19.log)

## 界面验收

**实际视觉检查**　在 macOS 的 Electron 应用观察首次启动、主界面、输入和确认、编辑、菜单、执行、停止、交付、权限与错误状态。通过调试协议对隔离的真实应用窗口模拟不同视口，用 Chromium 中文组合输入事件验证候选词确认行为。没有使用真实用户对话、系统钥匙串或调试端口打开用户的常用资料。

**自动几何检查**　浅色和深色分别使用 12、15、18、22、28 号字体。首页每种组合检查 600 × 400、600 × 490、690 × 520、780 × 600、865 × 630、920 × 690、1050 × 740、1180 × 790，共 80 组。小窗追问另测 10 组。还检查四步长文滚动到底、最后一个输入框可见、编辑和确认按钮可点、菜单位置和对比度。本轮两类指定检查均为 0 项异常。显示与故障测试使用本轮较早的签名包、隔离资料目录与受控本机服务完成。逐文件核对确认它和最终版使用相同的界面、主进程代码和权限模块。后续调整涉及中间角色的文字要求和成稿里的角色落款，分别重新安装并在 Mac 验证。需求核对另在 600 × 400 小窗重测。大字编辑截图保留了新增但尚未填写的第四步，因此确认键显示为禁用。仅表示这些具体检查通过，未进行第三方无障碍认证或实体输入法兼容性普测。

[浅色首页](../build/verification/intent/layout19-light-15-home-1180x790.png) · [深色小窗](../build/verification/intent/layout19-dark-15-home-600x400.png) · [小窗建议](../build/verification/intent/geometry19-dark-15-plan-small.png) · [大字编辑](../build/verification/intent/geometry19-dark-28-bottom.png) · [28 号字追问](../build/verification/intent/layout19-light-28-clarify-600x400.png) · [文件审批](../build/verification/intent/confirm-actual-600-400.png) · [UIplus 静态检查](../build/verification/intent/detect-p19.json)

**离线图解**　使用最终安装版的六幅操作截图和一幅可展开的省内存设置截图。在单独浏览器中断开外部网络访问，验证 1,320 × 895、1,024 × 730、390 × 844、320 × 660 四个视口下的页面、键盘、放大和关闭操作。初次测试脚本在页面尚未就绪时就点击了标签。加上页面和六个标签初始化完成的等待条件后，两次完整运行都通过了。手机尺寸使用浏览器视口模拟，仅检查图解网页。

[图解小窗口](../build/verification/intent/guide-verified-390-1.png) · [放大和关闭](../build/verification/intent/guide-verified-zoom-320.png) · [首次点击记录](../build/verification/intent/guide-load-first-click.log) · [省内存设置](../build/verification/intent/guide-verified-memory-320.png) · [独立重测](../build/verification/intent/guide-retest21.log) · [最终验证](../build/verification/intent/guide-final.log)

## 工程检查和发布

| 检查 | 结果 |
| --- | --- |
| 自动化回归 | [Node 135 项](../build/verification/intent/node-p21.log)、[界面组件 84 项](../build/verification/intent/ui-p21.log)、[桌面 Python 74 项](../build/verification/intent/desktop-p21.log)、[引擎 Python 716 项](../build/verification/intent/root-p21.log)，共 1,009 项通过。这些计数与独立的窗口实测分开 |
| 意图分类 | 3 批独立编写的合成样本首次分别命中 34/60、26/45、43/60。追加的首次使用样本起初为 43/60。修正后形成 [225 句回归样本](../desktop/orca/tests/intent-examples.json)，均通过。另加 [28 句日常需求](../build/verification/intent/acceptance-cases17.json)，与上述 225 句逐字查重。第一次漏掉一句没有提供原文的翻译要求，[修正前](../build/verification/intent/intent-sample17.log) 为 27/28，[最终复测](../build/verification/intent/intent-sample19.log) 为 28/28。两批都已用于调整规则，不能据此推断新任务的准确率或大众满意度 |
| 源码 | 106 个变更文件通过转译和相对导入检查，核对 JSX、CSS 及本轮使用的本地模块与导出目录一致。12 个关键 TypeScript 文件和上游对照未出现新增诊断，两边均缺 react-i18next 的类型声明，未从零安装上游全部依赖。实际应用使用本地缓存的 Orca 1.4.310 构建，并单独导出可编辑源码 |
| 安装和回退 | 进行了旧包原件校验、运行状态检查、回退归档、同盘替换、安装内容比对。原配置索引、资料目录和会话数据库路径及文件标识保留。安装包和旧版回退 ZIP 均重新解压，校验严格代码签名和 ASAR 摘要。对 ZIP 文件名标记 UTF-8，检查原始字节、条目数、文件属性与 CRC，避免中文目录乱码 |
| 适用范围 | 面向 Apple 芯片 Mac 的本机签名构建。没有开发者证书签名、公证、外部分发或 App Store 提交。本轮未验证终端全部功能、真实多人市场偏好和外部网络服务 |

**已有环境提示**　在升级前和本版的隔离启动中，日志都记录了窗口就绪监听器数量超过提示值、终端改用应用子进程，以及 GitHub 拉取请求刷新处理程序缺失。未观察到这些提示阻断本轮验收路径。单次监听器数量提示不足以判断存在内存泄漏。本轮只对照了启动记录，未对上述辅助模块作完整验收。[两次启动对照](../build/verification/intent/launch-comparison21.log)

[图解浏览检查](../build/verification/intent/guide-final.log) · [前端源码检查](../build/verification/intent/verify-source.log) · [类型检查对照](../build/verification/intent/types21-vite.log) · [应用包](../build/verification/intent/archive-check.log) · [分工调整前后的逐文件对照](../build/verification/intent/compare19to20.log) · [落款调整前后的逐文件对照](../build/verification/intent/compare20to21.log) · [安装和回退](../build/verification/intent/install21.log) · [首次安装和旧版回退](../build/verification/intent/p12-artifacts/install-check.log) · [源码包](../build/verification/intent/source-check.log) · [常规启动](../build/verification/intent/normal-launch.log)

**本机构建文件**

- [应用安装包](../build/本地助手-20261219-智能分工-AppleSilicon.zip) · [SHA-256](../build/本地助手-20261219-智能分工-AppleSilicon.zip.sha256)
- [可编辑源码](../build/LocalAssistant-Intent-20261219-Source.zip) · [SHA-256](../build/LocalAssistant-Intent-20261219-Source.zip.sha256)
- [更新前的本机应用](../build/.rollback/recovery-20261219-125316-039212.zip) · [SHA-256](../build/verification/intent/rollback-sha256.txt)

如需恢复旧程序，先退出本地助手，单独解压回退包，再将其中的应用放回个人「应用程序」目录。回退包只含应用，不含用户数据。不要删除「本地助手 Studio」资料目录。
