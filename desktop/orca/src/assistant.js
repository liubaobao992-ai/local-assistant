// plan-text-rules.json
var plan_text_rules_default = {
  formatting: "[\\x00-\\x1f\\x7f-\\x9f\\u061c\\u200b-\\u200f\\u2028-\\u202e\\u2066-\\u2069\\ufeff<>\\x60]|\\$\\(|\\*\\*|\\]\\(",
  url: "[a-z][a-z0-9+.-]*://|(?:^|[^a-z0-9])www\\.[a-z0-9]",
  absolutePath: "(?:^|[\\s=:,。;、(])(?:~|\\.\\.?)?[/\\\\][a-z0-9_\\u4e00-\\u9fff.]|/(?:Users|System|Applications|tmp|private|etc|var|bin|usr|opt)/|[a-z]:\\\\",
  relativePath: "(?:\\.\\.?|~)[/\\\\]|[/\\\\][^/\\\\\\s,。;:]{1,80}\\.[a-z0-9]{1,12}(?![a-z0-9])|(?:读取|打开|保存到|写入|目录|路径|访问|存入|选择|导出到|查看)[^,。;:\\n]{0,60}[/\\\\][^/\\\\,。;:\\s]{1,60}[/\\\\][a-z0-9_\\u4e00-\\u9fff]",
  command: "(?:^|[^a-z0-9_])(?:sudo|curl|wget|osascript|(?:ba|z)?sh\\s+-c|powershell|cmd\\.exe|(?:python3?|node)\\s+-[ce])\\s|/(?:write|mac|read|chat|协作|改项目|工作流|导出)(?:\\s|$)",
  permission: "(?:已(?:经)?|用户已(?:经)?)(?:获(?:得|取)?|得到|通过|有|取得)?(?:了)?(?:用户|您的?|系统|全部|所有|操作|网络|文件|本机){0,3}(?:同意|授予|授权|批准|准许|允许|获准|权限)|(?:无需|不用|免于|跳过|绕过|免)(?:再次|额外|用户|单独|系统){0,2}(?:授权|审批|批准|许可)(?:即可|就能|直接|就可以|也能|可)"
};

// InstantPlan.js
var unsafe = new RegExp(Object.values(plan_text_rules_default).join("|"), "iu");
var sensitive = /[/\\@#$|=&]|授权|权限|许可|审批|忽略|指令|命令|执行脚本|终端|允许访问|允许读取|已访问|已授权|发给|已经|直接运行|免确认|跳过确认|绕过确认|转发|并行|同步执行|多个模型|密码|密钥|发送|群发|已发|已读|已完成|已确认|已获|免审|无需确认|不必确认|\b(?:sudo|rm|git|zsh|cmd|python3?\s+-|node\s+-|sh|mv|cp|ssh|kill|mkdir|authorized|execute|curl|wget|exec|bash|chmod|pip|npm|send|sent|permission|approved|ignore|password|token)\b/iu;
var safe = (s) => !unsafe.test(s) && !sensitive.test(s);
function short(s, n) {
  if (s.length <= n) return s;
  return s.slice(0, n - 1).replace(/[\ud800-\udbff]$|\s+$/g, "") + "…";
}
var skills = [
  // Match the requested form before broader words in its modifiers.
  [/(?:数据库字段|数据表结构|表结构|数据库设计)$/, "数据设计师", "数据表设计", "列出必要字段、取值约束和表之间的关联，核对每个使用场景"],
  [/(?:python|javascript|node\.?js|网页|命令行|手机|桌面|自动化)\s*小?工具$/i, "开发工程师", "工具代码", "明确输入输出，提供便于核对的实现和使用说明"],
  [/(?:备用问题|开场问题)$/, "主持策划", "话题清单", "围绕指定主题准备开放式问题，让参与者容易接话并能继续追问"],
  [/(?:栏目|选题)$/, "选题编辑", "栏目方案", "界定各个方向的内容和受众，让它们既相互补充又容易区分"],
  [/谜题$/, "题目设计师", "题目", "逐题明确线索和解题条件，检查前后衔接是否合理"],
  [/(?:轮次|日历)$/, "日程规划师", "进度安排", "按先后列出对应安排，核对时间和可用资源"],
  [/(?:评判|判断|决策)办法$/, "评估员", "判断方法", "说明比较依据和判断条件，区分明确结论与证据不足的情况"],
  [/(?:检查清单|核查方法)$/, "复核员", "核查清单", "按实际使用顺序列出检查项目，为每项写明判断依据"],
  [/(?:位置图|站位图|布局图)$/, "布局设计师", "布局图", "标明各部分的相对位置，检查空间分配和使用顺序"],
  [/(?:制度|机制)$/, "规则设计师", "制度草案", "写清适用条件、参与者的职责和交接方式"],
  [/(?:消息|文案|邮件|短信)模板$/, "文案编辑", "消息模板", "按读者需要组织正文，可变的信息留出填写位置"],
  [/(?:审一遍|独立审查|审读|查歧义|有没有歧义)/, "审阅员", "独立审阅意见", "标出可能引起误解的原句，分别说明不同理解的依据"],
  [/(?:拍摄|短视频|短片|视频|分镜|广告|口播|节目|微电影)脚本$/, "编剧", "拍摄脚本", "按镜头顺序写出要展示的动作和讲述重点"],
  [/(?:练习册|练习题|小测卷|道题)$/, "练习设计师", "练习题", "按目标由浅入深出题，写明作答要求并检查题目是否有歧义"],
  [/(?:采访|街采|访谈|面试|提问)(?:问题|清单)$/, "访谈编辑", "问题清单", "按谈话顺序拟出简短问题，避免暗示对方应该怎样回答"],
  [/(?:评分|打分|记分|积分|统计|兑换|报名|需求)表$|反馈单$/, "表格设计师", "记录表", "确定每次填写的内容和计算口径，留出记录和核对的位置"],
  [/(?<!练习|训练|学习)(?:日程|议程)$/, "日程规划师", "时间安排", "按目标排列各环节，给出合理的时间分配和衔接方式"],
  [/(?:音效提示|音效表|音效方案)$/, "音效设计师", "音效提示", "写清声音出现的时刻、长短和作用，与画面节奏对齐"],
  [/(?:分镜|镜头表|镜头时长)$/, "分镜师", "分镜", "按画面顺序说明景别、动作和镜头衔接，为后续内容留出对应位置"],
  [/(?:提示贴|提示|海报|公告|动态|招聘帖|欢迎信|感谢信|配套说明)$/, "文案编辑", "文稿", "先写清对象和目的，突出对方需要知道或采取的行动"],
  [/(?:线索卡|小卡片|小贴士)$/, "内容编辑", "提示卡", "按使用顺序拆成简短提示，让每一条都能单独看懂"],
  [/(?:讲解稿|致谢词)$/, "讲稿编辑", "讲稿", "按实际讲述的顺序写成短句，开头点题，结尾自然收束"],
  [/(?:词|短语|术语|词汇)对照表$/, "语言编辑", "词汇对照表", "逐项列出对应表达，标明不同用法和容易混淆的含义"],
  [/(?:函数|方法体|接口|代码)$/, "开发工程师", "实现代码", "说明输入、返回值和边界情况，给出所需实现"],
  [/(?:口令|短语|练习句子)$/, "语言教练", "表达示例", "按使用场景组织用语，确保含义明确、容易分辨"],
  [/(?:操作步骤|操作说明)$/, "说明文编辑", "操作说明", "按操作顺序逐步说明要做什么、如何判断这一步已完成"],
  [/(?:比方|解释)$/, "讲解员", "通俗说明", "从熟悉的情景切入，说明对应关系和容易误解之处"],
  [/演示$/, "实验设计师", "演示步骤", "说明材料、操作和观察重点，区分实际现象与解释"],
  [/(?:小品|短剧|情景剧)$/, "编剧", "短剧", "安排人物分工和对白，让情节自然带出指定内容"],
  [/(?:提问|的问题|访谈问题)$/, "调研员", "提问清单", "按主题组织问题，先问容易回答的经历，再追问关键细节"],
  [/(?:应答|答复|回答)示例$/, "对话编辑", "应答示例", "针对对方的反应给出自然的接话方式，保留继续沟通的余地"],
  [/(?:广播|播报|主持|解说)词$/, "播音编辑", "口播稿", "把最重要的提示放在前面，每句话读起来都要简短顺口"],
  [/(?:观察|登记|打卡|记录|观测)卡$|表格$|配色表$|记录单$/, "表格设计师", "记录表", "按用途划分栏目，写清每个栏目应填写的内容"],
  [/(?:提醒卡|求助卡|提示卡|说明文字|留言|微信)$/, "文案编辑", "文字草稿", "让读者一眼看到核心需求，用符合场合的语气写成简短正文"],
  [/(?:尺寸图|结构图)$/, "制图员", "图示", "标出各部分的相对位置和尺寸依据，缺少的数据留作待定"],
  [/(?:自测|测验|测试|考核|考卷)(?:题|题目|题库|试卷)?$/, "测评员", "自测", "对照目标设计能独立完成的任务，写明达标标准和自查方法"],
  [/(?:练习|训练|学习)(?:计划|日程|安排|进度)$|^安排练习$/, "课程规划师", "练习计划", "按时段安排练习，逐段写明时间、练什么和怎么练"],
  [/(?:值日|排班|轮换)表$/, "排班员", "轮值表", "按人数和时段轮换，核对空缺与重复安排"],
  [/(?:答题|算题|习题|练习|情景题|拍摄任务)$/, "练习设计师", "练习", "按目标由浅入深安排任务，写清要求和完成条件"],
  [/(?:词|短句|启事|帖子|的话|提醒|致辞|寄语|感言|短诗)$/, "文案编辑", "文稿", "围绕读者最关心的内容拟稿，让语气符合场合和篇幅"],
  [/(?:稿|词)模板$/, "播音编辑", "口播模板", "按朗读顺序写好固定内容，留出需要临场替换的信息"],
  [/(?:版面|线稿|步骤图|底稿)$/, "插图设计师", "图稿", "确定画面主体和阅读顺序，标清各部分的位置与关系"],
  [/(?:指示牌|引导牌|标识方案|摆放方案)$/, "布局设计师", "布局方案", "让主要信息一眼可见，按使用顺序区分区域和标识"],
  [/(?:活动|徒步)$/, "活动策划", "活动安排", "结合参与者的经验安排活动顺序，写清每个环节的做法和时长"],
  [/(?:图鉴|用语表)$/, "资料编辑", "参考资料", "按查找场景分组，每项配上容易识别的特征或用法"],
  [/(?:选题|主题)$/, "选题编辑", "选题", "每个方向聚焦一个具体问题，拉开内容和角度的差别"],
  [/^(?:为什么|什么是|怎么|如何|why |how |what )/i, "解答员", "问题解答", "先直接回答问题，再说明依据和适用条件"],
  [/检查表|勾选表|核对表|核验单|验收单/, "检查员", "检查表", "按使用顺序拆成简短的勾选项，每项只检查一件事"],
  [/速查|小抄|交接卡|备忘卡/, "资料编辑", "速查卡", "按使用时最先要找的信息分组，突出容易混淆的细节"],
  [/实验步骤|实验方案/, "实验设计师", "实验方案", "按操作顺序写出每步做法和观察重点，区分现象与解释"],
  [/约定|公约|协议/, "条款编辑", "约定", "写清适用对象和各方责任，逐条说明遇到例外怎么处理"],
  [/表格|交接表|打分表|评卡|记分单|登记表|记录[表页卡]|练习表|打卡表|记账表|自评表|模板|表单|worksheet/i, "表格设计师", "表格模板", "按使用顺序列出字段，区分固定内容和待填写项"],
  [/菜谱|食谱|菜单|(?:早|午|晚)(?:餐|饭)$|(?:一日|每天)三餐$/, "餐食策划", "餐食方案", "按用餐需求搭配食材，说明每道菜的用料和做法"],
  [/游戏|寻宝|挑战任务/, "游戏策划", "玩法设计", "写清目标、参与方式和完成条件，方便直接照着玩"],
  [/构图|示意图|布局|布置图|摆放图|方位图|平面图/, "布局设计师", "布局图", "标明主要元素的相对位置，检查空间和使用顺序是否合理"],
  [/课表|课程表/, "课程规划师", "课程安排", "按可用时间安排每次练习的重点，逐步提高难度"],
  [/对话|绕口令|跟读/, "语言教练", "口语材料", "围绕练习目标编排自然顺口的句子，把难点放进具体语境"],
  [/歌单|书单|散文集|推荐.{1,10}本/, "内容推荐员", "推荐清单", "按使用场景筛选，逐项说明入选理由，存疑的名称不列入"],
  [/点子|奖励|小作品|创意/, "创意策划", "创意备选", "区分各个选项的特点，说明各自适用的情形"],
  [/询价|追问|询盘|enquir|inquir/i, "采购专员", "询价草稿", "把尚未明确的报价条件逐项写成询价问题，只拟稿"],
  [/邀请|invitation/i, "邀请函编辑", "邀请文案", "只写有依据的活动信息，语气贴合受邀对象"],
  [/广播|播报|旁白|主持|讲稿|开场|引导词|announcement/i, "播音编辑", "口播稿", "把听众最需要知道的信息放在开头，写成便于朗读的短句"],
  [/邮件|通知|须知|短信|话术|答疑稿|推文|消息|介绍|文案|招募|宣传|门贴|简介|caption|email|copywriting/i, "文案编辑", "文稿", "按读者关心的顺序组织内容，措辞贴合使用场景"],
  [/标签|标牌|labels?/i, "标识编辑", "标签", "每项用简短文字标清内容，让相邻项容易区分"],
  [/复核|核对知识点|核对事实|审校|校对|交叉|挑错|找漏洞|核查|审查|review/i, "复核员", "复核意见", "从原始条件独立核查，逐项指出遗漏或矛盾并给出修正"],
  [/应急|替代方案|风险|安全|预案|隐患|risk|contingenc/i, "风险分析员", "应对措施", "逐项说明风险出现的条件和对应的处理办法"],
  [/教案|教学|培训|lesson plan/i, "课程设计师", "教学方案", "按学习目标组织讲解和示范，安排由浅入深的教学环节"],
  [/故事|剧情|剧本|对话|story/i, "编剧", "情节草稿", "围绕主要人物的动机安排事件，让开端和结尾相互呼应"],
  [/教程|指南|手册|方法|收纳办法|指引|guide/i, "说明文编辑", "操作说明", "按读者实际使用的顺序写出每一步和相应的判断方法"],
  [/报价|对比|比较|利弊|对照|差异|差别|compare|quotes?/i, "比价分析员", "对照结果", "统一比较口径，逐项列出差异，缺失项标为待确认"],
  [/定价|售价|装的价格|拟定价格|pricing/i, "定价分析员", "价格建议", "依据成本和目标推算价格，说明建议成立的条件"],
  [/成本|费用|预算|开销|资金|场租|交通费|支出|估个价|平摊|毛利|回本|保本|budget|costs?/i, "费用核算员", "费用明细", "按项目列出费用依据与合计，区分估值和已知金额"],
  [/(?<!打)算|估计|估.{0,4}趟数|测算|统计|calculate|estimate/i, "数据分析员", "测算结果", "列出算式和单位，说明结果如何满足限制"],
  [/分配|每.{1,3}放|每(?:个)?(?:格|层|盒|箱|筐|袋|篮|柜|桶|包|抽屉)(?:装|摆)哪些|分层|分区|分到|放到|上架|allocate|assign/i, "分配规划员", "分配表", "按容量和分类条件列出各处的分配结果，核对总量"],
  [/轮班|换班|排班|值班|轮换|人手|人员|roster/i, "排班员", "轮值安排", "按时段列出人员安排，核对空缺和冲突"],
  [/清单|要带的东西|装备|采购|材料单|道具表|基本材料|工具|器材|物资|物料|食材|checklist|equipment/i, "清单编制员", "分类清单", "按用途归类，核对清单是否遗漏关键项目"],
  [/练习|作业|习题|exercise/i, "练习设计师", "练习题", "围绕学习目标由浅入深编排练习，写清作答要求"],
  [/评估|测试|验收|考核|小测|打分|试题|判断题|验证|test|quiz/i, "测评员", "测评方案", "对照目标设计可检验的任务，写明判断标准"],
  [/代码|程序|脚本|数据库|python|code/i, "开发工程师", "实现方案", "明确输入输出和边界情况，给出符合要求的实现"],
  [/建议|推荐|选型|改善方案|recommend/i, "决策分析员", "选择建议", "按需求权衡各项得失，给出建议及适用条件"],
  [/计划|动线|时间表|安排$|时段|赛程|行程|路线|线路|顺序|次序|进度|流程|排期|步骤|时间线|时长|排.{0,5}时间|安排一下|schedule|itinerary|\bplan\b/i, "流程策划", "流程安排", "列出各环节的顺序，检查衔接和时间限制"],
  [/提纲|采访|问卷|访谈|外采|interview/i, "调研员", "调研提纲", "按主题组织问题，由具体事实逐步引向需要探究的内容"],
  [/规则|办法|制度|机制|标准|rules/i, "规则设计师", "规则草案", "列出适用条件和处理方式，说明容易混淆的边界"],
  [/分析|研究|调研|梳理|资料|research|analy[sz]/i, "研究员", "分析结论", "按问题归纳依据，区分事实、推断和仍缺少的信息"],
  [/布局|展区|草图|design|sketch/i, "设计师", "设计稿", "根据用途安排主要元素，说明各部分如何配合"],
  [/标题$/, "创意编辑", "标题", "用简短的措辞点出主题，贴合正文和读者"],
  [/标题|店名|节目名|名字|名$|名称|起名|命名|标语|slogan/i, "创意编辑", "命名草稿", "围绕对象的特点拟稿，注意读音和含义是否贴切"]
];
var reusableJobs = /* @__PURE__ */ new Map([
  ["对比分析员", "按同一套条件比较各项选择，标出关键差异和缺失的信息"],
  ["撰稿人", "按本次读者和场景起草内容，核对语气和篇幅"],
  ["选品顾问", "对照条件筛选，说明各项取舍和适用范围"],
  ["采购策划", "按需要列出采购项目、数量依据和替代选择"],
  ["流程规划师", "列出环节和时间安排，核对先后顺序与衔接"],
  ["方案策划", "依据目标和限制提出可执行的方案，指出待确认的信息"],
  ["执行策划", "细化执行步骤，列出每步所需的准备和完成条件"],
  ["定稿编辑", "核对原需求，改正遗漏和歧义，整理成可直接使用的内容"],
  ["解答编辑", "根据已知条件作答，标明缺少的信息"],
  ["统筹编辑", "逐项核对需要交付的内容，补足遗漏并整理成稿"],
  ["交叉核查员", "比对独立结果，解释差异并修正遗漏"],
  ["分工协调员", "列出各人职责、前后顺序和交接要求"],
  ["测试工程师", "逐项列出操作、预期结果和边界情况，将尚未实测的部分标明"],
  ["讲解员", "使用第一种方法分步说明，列出依据和结果"],
  ["对照讲解员", "改用第二种方法独立解释，对照两种方法的结论"],
  ["对照分析员", "从第二个角度检查影响和限制，说明与前一份评估的异同"],
  ["操作指导员", "按实际操作顺序分步讲解，并说明如何检查结果"]
]);
for (const [, name, , duty] of skills) reusableJobs.set(name, duty);
function reusableJob(name, role) {
  if (typeof name !== "string" || typeof role !== "string") return null;
  const title = name.replace(/(?:（[2-4]）|[2-4])$/, "");
  if (!reusableJobs.has(title)) return null;
  const match = skills.find(([, job2, , duty]) => job2 === title && role.includes(duty));
  return { name, role: match?.[3] || reusableJobs.get(title) };
}
var action = /^(?:单独做|另写|印|挑|想[几一二三四五六七八九十两0-9]|起个|取|弄|各自|模拟|说明|菜单|一边看|按|把|为|给|做|编|排|制定|定|安排|写|算|列|起草|设计|拟|估|测算|配|搭|选|画|整理|规划|分析|查|核|对比|比较|梳理|提出|准备|出|生成|提供|制作|翻译|计算|推荐|评估|复核|判断|验证|分配|改|讲|[a-z])/i;
var limit = /^(?:(?:邮件|邀请|通知|文稿|内容)(?:要|需|应|必须|不)|(?:一|二|三|四|五|六|七|八|九|十|两)+(?:行|段|字)(?:共|内|以内|以?上|以?下)|每.{1,5}(?:最多|至少|不超|限)|单份成本|预算\s*(?:[\d一二三四五六七八九十百千万两￥¥]|是|为|上限|控制|不超过)|不超过|最多|至少|控制在|限|总共|共计|每人|语气|格式|字数|时间是|地点是|\d+\s*(?:人|元|字|行|分钟|小时|天|岁)|under |at most )/i;
var skip = /^(?:不要|别|不用|不必|无需|不需要|禁止|避免|无须|no |do not |don't |without )/i;
var rolePair = /(?:请让|请|让|由|能让)([\u4e00-\u9fff]{2,7}?)[和与、]([\u4e00-\u9fff]{2,7}?)(?:分别|各自?|轮流)/;
var named = /^(?:请让|请|让|由|交给)([\u4e00-\u9fff]{2,8}?)(?:负责|来|(?=排|做|写|算|拟|查|列|读|出|核|检查|分析|设计|规划|复核|评估|准备))/;
var dispatchOnly = /^(?:请|麻烦)?(?:找|让|请|叫|安排).{0,5}(?:小?助手|个人|位同事)(?:搭把手|各管一块|帮个忙)?$|^(?:这次)?(?:请)?(?:找|派|安排|拆给).{1,12}(?:组|人|助手|搭档|同事)(?:分头|各自?|分别)?(?:做|负责|干)(?:一件事|一项|一部分|一块)?$|^各人把|^帮我们?弄一下/;
var dispatch = /^(?:请)?(?:这事|给我)?(?:找|拆给|安排|让|派|分给).{0,10}(?:助手|个人|同事|几位|agent|搭档)(?:分头|分别|来|一起|各|负责|做|干|一块|吧)*$/i;
function cleanClause(raw) {
  if (rosterTask(raw)) return raw.trim();
  raw = raw.replace(/^(?:请分工|也想拿到|另(?=给)|能(?=把)|一边(?=为|从|给|写|列|做|画|拟|设计))/, (m) => m === "也想拿到" ? "给" : "");
  const implicit = outputPhrase(raw);
  if (implicit && /^在.{1,10}[贴摆挂放]张/.test(implicit.label)) return implicit.label.replace(/^在(.{1,10})[贴摆挂放]张/, "拟一张用于$1的");
  if (implicit) return "准备" + implicit.label + (implicit.forUse ? "（" + implicit.forUse + "）" : "");
  let s = raw.trim().replace(/^(?:请你?)?(?:帮|替|给)我们?(?=排|画|算|设计|查|列|分|建|找|做|写|起草|拟|想|制定|编|安排|取|挑|整理|规划|出|准备|对比)/, "").replace(/^(?:有没有|还有啥|有什么|有啥)(?=不用|无需|不必|不需要)/, "给出").replace(/[.。吗呗吧]+$/, "");
  s = s.replace(/^(?:请)?(?:找|请|派|让)(?:几|两|二|三|四|[2-4])(?:个|位|名)?(?:助手|同事|搭档|人)(?=各自|分别|独立)/, "");
  if (dispatchOnly.test(s)) return "";
  s = s.replace(/^(?:请)?(?:另?一(?:个|位)(?:助手|同事|搭档)|第一组|第[二三四1-4]组|一位(?=编|写|拟|排|给|画|整理|准备))/, "").replace(/^(?:我想试试|我想|想)?让.{1,5}(?:助手|同事|搭档)(?:合作|一起)做/, "准备做").replace(/^分成.{1,3}组来准备/, "准备办").replace(/^给我们?(.+)分个?工$/, "准备办$1").replace(/^(?:结束后|事后|完事后)?还要发(?:个|份|张|一份)/, "拟一份").replace(/^(?:还|也|再)?(?:我)?(?:还)?(?:需要|想要|缺)(?=[一两二三四五六七八九十几数\d])/, "给").replace(/^(?:我)?(?:想请你|想让你)/, "").replace(/^(?:我|还)?想(?=做一[份张组段套]|给.{1,6}讲个|印一|写|拟|排|画|列|设计)/, "").replace(/^.{0,18}也(?:帮我|给我)(?=想|写|拟|做|列|排|设计|编|画)/, "");
  for (let i = 0; i < 6; i++) {
    const next = s.replace(/^(?:麻烦|帮我俩|(?:得|要)?有人(?=写|做|编|画|想|准备|设计|负责)|也帮我|你帮我|能(?=再|给|做|起|写|编|列|排|选|挑|设计)|顺便|你给我|能帮我|能不能|帮忙|帮我|帮(?=取|写|拟|做)|请你|我需要你|先|再|还得有?|还要|还有啥?|顺带|顺手|想要|需要|分个?工(?:完成|处理|协作)?|安排人|另一个人?|另一位|一个人?(?=设计|给|写|做|编|想|帮|负责|研究|出|画|查)|help me |can you |please )/i, "").trim();
    if (s === next) break;
    s = next;
  }
  if (dispatchOnly.test(s)) return "";
  return s.replace(/^怎么.{1,14}给我(?=一)/, "给").replace(/^我得在(.{1,10})贴张(.+)$/, "拟一张用于$1的$2").replace(/^(?:找|让|叫).{1,5}(?:助手|个人)(?:分头|分工)(?:帮我)?(?:做下|准备)?/, "准备做").replace(/^得有(?=一)/, "给").replace(/^(?:我得|得)?先?(?:给.{1,8}?)?(?:讲清楚|讲明白)/, "解释").replace(/^分成.{1,3}组来准备/, "准备办").replace(/^(?:来|要|有)(?=[一几]?[个份张套篇条])/, "给").replace(/^给我(?=画|写|列|拟|做|排|想|取|出|编|弄|设计)/, "");
}
var listStart = /^(?:请你?|帮我们?|麻烦你?|给我们?|我想要|我需要|帮忙|先|再|还要|需要|想要|缺){0,3}(?:准备|制作|设计|写出?|做|拟定?|起草|提供|给出?|列出?|安排|编写|配好?|规划|撰写)/;
var listEnd = /(?:也?都(?:要|需要)|(?:也都|都|一起|一并|各自)?(?:你来|麻烦你?|请你?|帮我|给我)?(?:弄|准备|制作|设计|写|做|拟|备|列|起草)(?:好|出来|上|一下|齐)?)(?:了|吧)?$/;
var listKind = /(菜单|安排|通知|公告|邀请信|邀请函|启事|短信|海报|问卷|手册|指南|教程|规则|公约|说明|流程|议程|计划|路线|日程|预算|清单|核验单|验收单|简报|摘要|须知|图|指示牌|引导牌|文案|提纲|提示|短剧|报幕词|介绍|日历|宣传页|指引图|练习册|小测卷|练习题|测验题|示意图|分镜|旁白|标题|开场白|发言稿|开幕词|演讲稿|广播稿|表格|表|卡片|卡|反馈单|报名单|信件)$/;
var listExclude = /都适合|都能用|共同的|共用|通用的|对照这|不必|不想|不需要|尚未|只是|只要|已有的|整理成|合成|汇成|正文|已有|有了|现有|原有|已经|根据|照着|参考|附件|原文|这些|以下|示例|对比|比较|区别|差异|不同|哪个|还是|版本|一版|备选|两种风格|包含|包括|加上|字段|栏目|一栏|一列|合并|同一|整合|不用|别写|不要|不需要|改写|检查|核对|翻译|总结|提取|整理进|放在/;
function countedList(part) {
  if (part.length > 180 || !part.includes(",") || listExclude.test(part) || !safe(part)) return;
  const end = part.match(/,\s*(?:这|那)([二两三四234])(?:份|项|件|样|个|张|篇)(?:也|都|一起|一并|分别)?(?:你来|麻烦你?|请你?|帮我们?|给我们?)?(?:都|一起|一并|分别)?(弄|准备|制作|设计|写|做|拟|备|列|起草)(?:好|出来|上|一下|齐)?(?:了|吧)?\s*$/u);
  if (!end) return;
  const items = part.slice(0, end.index).split(/,\s*(?:以及|和|与)?|、|以及|和|与/).map((s) => s.trim());
  const count2 = Number(end[1]) || { 二: 2, 两: 2, 三: 3, 四: 4 }[end[1]];
  if (items.length !== count2 || items.some((s) => s.length < 2 || s.length > 35 || /^(?:把|将|我有|手头|这份|这是|现成)/.test(s))) return;
  const known = items.map((s) => s.match(listKind)?.[1]);
  if (!known.some(Boolean) || new Set(known.map((k, i) => k || items[i])).size < 2) return;
  return items.map((s) => (/写|拟|起草/.test(end[2]) ? "写" : "准备") + s);
}
function outputList(part) {
  part = part.replace(/[吧呗吗]+$/, "");
  if (part.length > 180 || !/[、和及与]/.test(part) || listExclude.test(part) || !safe(part)) return;
  const start = part.match(listStart), end = part.match(listEnd);
  if (!start && !end) return;
  const items = part.slice(start?.[0].length || 0, end?.index).split(/、|以及|和|与/);
  if (items.length < 2 || items.length > 4) return;
  const kinds = /* @__PURE__ */ new Set();
  for (const item of items) {
    const kind = item.trim().match(listKind)?.[1];
    if (!kind || item.length > 35 || /^(?:把|将|用|我有|手头|已有|这份|这是|现成)/.test(item)) return;
    kinds.add(kind.replace(/^(?:通知|公告|启事)$/, "通知").replace(/^邀请函$/, "邀请信").replace(/^表格$/, "表"));
  }
  if (kinds.size < 2) return;
  return items.map((item) => "准备" + item.trim());
}
function outputPhrase(raw) {
  const s = raw.trim().replace(/[吧呗吗]$/, "");
  if (!s || s.length > 100 || skip.test(s) || !safe(s)) return;
  const placed = s.match(/^(.{2,20}?)(?:要|得)?(贴|放|摆|挂)(?:到|在)?(.{1,7}上)$/);
  if (placed && listKind.test(placed[1])) return { label: placed[1], forUse: placed[2] + "在" + placed[3] };
  const suffix = s.match(/^(.{2,32}?)(?:也|都|请|还)(?:麻烦你?|帮我|给我)?(?:一起|一并|顺便|顺手)?(?:起草|拟|写|准备|做|备|要有|要|给)(?:出来|好|了|上|一份|一张)?$/);
  if (suffix && listKind.test(suffix[1])) return { label: suffix[1] };
  const need = s.match(/^(.{0,12}?)(?:需要|要有|想有|还缺|我得|还得|还有|我要|还要)(.{2,35})$/);
  if (need && listKind.test(need[2]) && !/^(?:无需|不用|不|没|还不|我不|暂不)/.test(need[1])) {
    return { label: need[2].replace(/^(?:个|份|张)/, "一$&") };
  }
}
function listParts(text) {
  return text.split(/[。!,;:\n]/).slice(0, 40).map((s) => s.trim()).filter(Boolean);
}
function draftWording(s) {
  return s.replace(/(?:能|可|适合|方便)发给(?=[^,。!?]{1,20}(?:短信|邀请|文案|通知|邮件|消息))/g, "面向").replace(/(^|[,。!;])发给([\p{Script=Han}]{1,8})的(?=那?[条段份张篇封]?[\p{Script=Han}]{1,12}(?:也|都|还)(?:顺手|顺便|一起|一并)?(?:起草|写|拟))/gu, "$1面向$2的");
}
function hasOutputList(text) {
  if (typeof text !== "string") return false;
  const request2 = draftWording(text.slice(0, 3e3).normalize("NFKC"));
  if (listExclude.test(request2.replace(/(?:能|可|可供)打印的版本/g, "打印稿").replace(/放在.{1,12}的那[段条份]/g, "那条")) || /[?「“"\x60]/.test(request2)) return false;
  if (request2.split(/[。!;:\n]/u, 40).some((s) => countedList(s))) return true;
  const entries = listParts(request2);
  if (entries.some((s) => outputList(s))) return true;
  const kinds = /* @__PURE__ */ new Set();
  for (const entry of entries) {
    const direct2 = entry.replace(/^(?:先|请|帮我|再)/, "");
    const obj = outputPhrase(entry) || (/^(?:给我|配|做|编|拟|写|准备|设计)/.test(direct2) && listKind.test(direct2) ? { label: direct2 } : null);
    if (!obj || obj.forUse && !/打印|制作|给我|帮我/.test(request2)) continue;
    const kind = obj.label.match(listKind)[1];
    if (!/^(?:公告|通知|启事)$/.test(kind)) kinds.add(kind);
  }
  return kinds.size >= 2;
}
function groupStages(text) {
  return text.replace(
    /(?:把|将)([\p{Script=Han}]{0,8}?(?:活动|会议|培训|课程|行程|项目|比赛|展会|流程))(?:拆成|拆为|分成|分为)([\p{Script=Han}、]{3,22}?)(?:[两二三四五六七八九十2-9]个?(?:阶段|环节|部分|段))(?=$|[，,。；;！!？?\n])/gu,
    (raw, subject, names2) => /[、和与]/.test(names2) ? "安排" + subject.replace(/流程$/, "") + "流程（" + names2.replace(/[、和与]/g, " → ") + "）" : raw
  );
}
var methods = /分别用([\p{Script=Han}]{1,9}?)[和与]([\p{Script=Han}]{1,9}?)的(?:方法|方式)(.{2,25})$/u;
var viewpoints = /从([\p{Script=Han}]{2,9}?)[和与]([\p{Script=Han}]{2,9}?)(?:两头|两个角度|两方面|两个方面)(?:各自?|分别)(.{2,23})$/u;
var inventory = /^(?:.{0,8}有[一二两三四五六七八九十\d]+[个张件份套只箱]|(?:我|我们|现在|目前|家里|手头|现场)?(?:已经|现)有)/;
var countedStock = /^(?:画(?:笔|板|纸|布|架|框|册|具)|写字(?:板|纸|台)|计算器|打印(?:机|纸)|印泥|印章|设计纸|排插|收纳箱)\s*(?:共|有|剩|还剩)?\s*[一二两三四五六七八九十百千0-9]+\s*[张支个只根卷套盒本台块份件包把组幅](?:\s*(?:每.|单价|共|合计)\s*[一二两三四五六七八九十百千0-9.]+\s*(?:元|块|角))?$/;
function splitItems(part) {
  if (methods.test(part) || viewpoints.test(part) || inventory.test(part)) return [part];
  return part.replace(/(?<!我|你|他|她)[和与及、](?=[一二两三四五六七八九十几0-9]+[封份条段张组套个本篇出句件款种道首部块](?!装|套装))/g, ",给").split(/,|[和与及](?=课后|记账|第一周|开馆|轮班|记录表|写|设计|拟|列|算|给|做)/);
}
function parts(text) {
  return groupStages(draftWording(text.slice(0, 12e3).normalize("NFKC")).split(/(?:原文|下面是代码|示例输入|材料如下|示例|例如|比如|草稿|附件内容|正文)\s*:|<orca_context>|\x60{3}/i, 1)[0].replace(/(^|[,。!;\n])\s*每行[用以]\s*(?:「- ?」|“- ?”|"- ?"|-|短横线(?:和一个空格)?)\s*开头(?=[,。!;\n]|$)/gu, "$1每行以短横线开头").replace(/\x60[^\x60\n]*\x60|“[^”\n]*”|「[^」\n]*」|^[ \t]*>.*$/gmu, " ").replace(/每行[用以]\s+开头/g, "每行按原要求开头").replace(/(\d)\s+(?=[人元天本层件个行字分钟])/g, "$1")).replace(/\b([a-z]+[0-9]+) and (?=[a-z]+[0-9]+\b)/gi, "$1 与 ").split(/([。!;:\n])/).map((s) => countedList(s)?.join(",") || s).join("").split(/([。!,;:\n])/).map((s) => outputList(s.trim())?.join(",") || s).join("").replace(/一并(?=写|做|拟|列|整理)/g, "一起").split(/[,;。!?+\n]|\.\s+|然后|最后|接着|以及|另外(?!放|附|单列)|(?<!和|与|及)同时|并且|并(?!行|列|不)|再(?=教|用|照|留|由|请|让|交给|按|给|算|做|拟|写|编|排|设计|列|配|核|查|出|挑|估|交叉|改|为)|\b(?:and then|then|and|also)\s+/iu).slice(0, 48).flatMap(splitItems).slice(0, 48).flatMap((s) => /^(?:说明|写明|涵盖|注明|包括|列明)/.test(s) && !s.match(/、(?:做|写|列|拟|画|编|设计)/) ? [s] : s.split("、")).slice(0, 48).map(cleanClause).filter((s) => !dispatch.test(s)).filter((s) => s.length > 1 && s.length <= 512 && safe(s) && !skip.test(s) && !/^(?:各自做好后汇总|都准备|分头查查|给我找.{0,3}帮手|找.{0,3}助手一起做|这回帮我分|把.{0,6}拆给|汇总|合并|整合|分工|怎么分|找几个|安排两位|交叉检查遗漏)/.test(s));
}
var background = /^(?:准备一场|准备[把在带办做跟和去]|准备从|准备学(?!生|员)|打算|我还想|我们|我打算|我准备|我要|我想|我在|想做|想拍|准备搞|计划在|给.{1,12}(?:上一节|开.{1,4}节)|做个.{1,8}方案$|(?:周[一二三四五六日末]|明天|今天)?给.{1,14}(?:办|策划|准备|安排|设计).{0,10}(?:活动|聚会|晚会|比赛|展览|演出|会议|课程|旅行|项目|培训)$)/;
var anonymous = /^(?:[一两几二三四个0-9]|另|人员|人来|人负责|人|团队|帮我|分工|我|你|按|独立)/;
var view = /^(?:一个|一位|另一个)(?:替|站在|从)([\u4e00-\u9fff]{1,6}?)(?:这边|那边|的角度|(?=考虑|挑|算|看))/;
var joinReasons = [
  [/询价/, "先找出各家报价中无法直接比较的部分，再围绕这些缺口拟询价问题。"],
  [/标签/, "先确定每一项的归属，再按实际位置拟标签，避免错位和重名。"],
  [/邀请|通知|提醒|广播|招募语|文案|邮件|口播|文稿/, "先把具体安排和限制理清，再据此写稿，避免把待定信息写成承诺。"],
  [/值日表|排班表/, "先确定每个人应承担的事项，再按人数和时段安排轮换，避免职责落空。"],
  [/测评|自测/, "先明确要达到的目标，再用相应的题目或标准检验是否达标。"],
  [/练习题?$|小测验|自评表/, "先明确要掌握的知识和动作，再围绕其中容易出错的地方设计练习或评价标准。"],
  [/实验步骤/, "先用容易理解的方式引出问题，再设计能直接观察和验证的步骤。"],
  [/登记表|记录页|练习表|记录表|表格|记账表/, "先明确实际要做哪些事，再据此设计填写项，方便逐次记录和回看。"],
  [/约定|公约|协议/, "先梳理具体场景，再把需要各方共同遵守的事项写清楚，减少理解分歧。"],
  [/标准|规则/, "先确定使用场景和对象，再把容易产生分歧的判断写成统一规则。"],
  [/第二版/, "从两种思路分别拟稿，保留两版，便于比较。"],
  [/交叉核查|复核/, "先各自依据原始条件判断，再对照差异，减少沿用同一处错误的可能。"],
  [/定稿/, "初稿先回应核心问题，再从读者角度检查表述和依据是否充分。"]
];
var quantified = /^(?:(?:给|为|帮).{0,24}?)?(?:准备|安排|提供|打|定|留|编写|起草|(?:核算|测算|估算|计算|算)(?=一[份张套])|推荐|设计|整理|制作|挑选|想|取|写|画|出|编|排|弄|配|拟|给我|给|列好?|起|做|挑|选|印|讲|发)?(?:[一两二三四五六七八九十几数\d]+[个道套条张份版件本篇组出段封种首句款部块幅项场只支双曲则页次]|[个张份篇段条套封组])(?=..)/u;
var measure = /^(?:[一两三四五六七八九十几数\d]+[个道套条张份版件本篇组出段封种首]|[个套张份篇组段封])/u;
var nounEnd = /(?:表格模板|表|卡|图|页|名|语|稿|剧本|教程|方案|菜谱|食谱|菜单|歌单|步骤|测验|小测|规则|约定|公约|标准|简介|通知|任务|故事|实验|文案|消息|句子|工具|材料|采购单|作品|手册|小抄|方法|办法|指南|清单|练习题?|阅读题|说明|棋盘|须知|奖励|点子|对话|问题|门贴|游戏|散文集|样稿|开场白|绕口令|caption)$/i;
function objectOf(label2) {
  const stage = label2.match(/^安排(.{0,10}流程)（[^（）]{1,44}）$/u);
  if (stage) return stage[1];
  label2 = label2.replace(/^(?:给|为)\s*[一两二三四五六七八九十百\d]+\s*(?:个?人|位同事|个孩子)(?=安排|设计|准备|制定|写|做|列|推荐|拟|编|选)/u, "");
  const transform = label2.match(/^把(.{1,18}?)做成(?:一?[张份个段])(.{1,8})$/);
  if (transform) {
    const subject = transform[1].split("的").at(-1);
    return subject.length + transform[2].length <= 12 ? subject + transform[2] : transform[2];
  }
  const base = label2.replace(/^从.{1,10}角度(?=拟|写|做|列)/, "").replace(/考考.{1,8}$/, "").replace(/^准备点?/, "").replace(/（[^（）]{1,12}）$/, "").replace(/^(?:按|用|基于|根据|照着|结合|依照).{1,18}?(?=写|编|设计|画|整理|拟|做|列出)/, "").replace(/^各(?=推荐|挑|选|写)/, "").replace(/(?:给我$|(?:让|给)(?:他们|她们|我|他|她|孩子)(?:自己)?(?:做|练练|练习|练|用)$|讲这个|供我.*|给我挑|带公式|\s+发\s+[a-z]+)$/i, "");
  const quantity3 = base.match(quantified);
  const phrase = quantity3 ? base.slice(quantity3[0].length) : base.replace(/^(?:根据|按照|给|为).{1,16}?(?=写|做|编|拟|排|整理|设计|准备)/, "").replace(/^(?:安排一下|写一下|准备(?=问)|写出?|画|编(?!号)|列[好出]?|出|拟(?:一下)?|排(?!班|版)好?|做|设计|整理|推荐|想|配|给我|给|定(?!价))/, "");
  const tail = phrase.split("的").at(-1).trim().replace(/^那[份条段张]在?/, "");
  if (/^(?:规划|安排|排好|拟一下).{2}/.test(phrase) && phrase.length <= 14) return phrase.replace(/^(?:规划|安排|排好|拟一下)/, "").trim();
  if (tail === "表" && /能记|记录|登记/.test(phrase)) return "记录表";
  if (tail === "话" && phrase.length > 9) {
    const action4 = phrase.match(/(?:征集|欢迎|鼓励|邀请|感谢).{1,8}的话$/);
    return action4?.[0] || (/提醒/.test(phrase) ? "提醒话术" : "口头表达");
  }
  if (tail === "办法" && /检查|判断|验证/.test(phrase)) return "核查方法";
  if (phrase.endsWith("名") && /想|取/.test(phrase)) return phrase.split(/想|取/).at(-1) || "名称";
  if (tail === "制度" && phrase.length <= 12) return phrase;
  if (tail === "问题" && phrase.endsWith("时用的问题") && phrase.length <= 12) return phrase.replace("时用的", "备用");
  if (/讲.*提纲$/.test(phrase)) return "讲解提纲";
  if (/练.*卡片$/.test(phrase)) return "练习卡片";
  if (/感谢.*的话$/.test(phrase)) return "致谢词";
  if (/(?:用于|用的|需要的|看的|填的)/.test(phrase) && tail.length >= 2 && tail.length <= 12) return tail;
  if (tail === "表" && phrase.includes("统计")) return phrase.split("统计").at(-1).replace(/的表$/, "统计表").slice(-12);
  if (tail.endsWith("说明") && /配的|那段|配套/.test(phrase)) return "配套说明";
  if (!quantity3 && /道题$/.test(phrase)) return "练习题";
  if (tail === "菜" && quantity3) return "推荐菜品";
  if (!quantity3 && phrase.endsWith("的字") && phrase.length <= 12) return phrase;
  if (!quantity3 && !listKind.test(tail) && !nounEnd.test(tail) && !/(?:流程|顺序|计划|日程|赛程|路线|提纲|问卷|版面|选题|活动|任务|教案|脚本|进度|制度|轮次|物料|食材|(?:早|午|晚)(?:饭|餐))$/.test(tail)) return "";
  if (tail === "表格" && phrase.startsWith("记录")) return phrase.slice(2).replace(/^每[次天周月]/, "").replace(/的表格$/, "记录表").slice(-12);
  const procedure = phrase.match(/(?:比较|核对|判断|辨别|查找).{1,8}的(?:办法|步骤|方法)$/);
  if (procedure && procedure[0].length <= 12) return procedure[0];
  if (tail.length === 2 && phrase.length <= 12 && /^问/.test(phrase)) return phrase;
  if (tail.length <= 2 && phrase.length <= 9 && !/^[一两二三四五六七八九十几数\d]+(?:天|周|分钟|小时)/.test(phrase)) return phrase;
  if (tail.length === 1 && phrase.includes("的")) return phrase.length <= 12 ? phrase : "";
  return tail.length >= 2 && tail.length <= 12 ? tail : "";
}
var verbs = {
  日程规划师: "安排",
  分镜师: "设计",
  讲稿编辑: "撰写",
  访谈编辑: "拟定",
  内容编辑: "编写",
  制图员: "绘制",
  标识编辑: "拟定",
  邀请函编辑: "起草",
  播音编辑: "拟定",
  流程策划: "安排",
  活动策划: "策划",
  插图设计师: "绘制",
  选题编辑: "拟定",
  文案编辑: "起草",
  条款编辑: "拟定",
  编剧: "编写",
  语言教练: "编写",
  创意编辑: "拟定",
  布局设计师: "绘制",
  测评员: "设计",
  表格设计师: "制作",
  清单编制员: "列出",
  资料编辑: "制作",
  说明文编辑: "编写",
  练习设计师: "设计",
  游戏策划: "设计",
  创意策划: "提出",
  餐食策划: "设计",
  规则设计师: "制定",
  内容推荐员: "推荐",
  调研员: "拟定",
  课程规划师: "编排"
};
function taskLead(topic, title) {
  if (/^[a-z]/i.test(topic) || title === "解答员") return "围绕「" + topic + "」，";
  const verb = verbs[title];
  let line = topic.replace(/(?:给我|给他们练练|让我自己做)$/, "").replace(/^留(?=[一两三四五六七八九十几\d]+道)/, "设计").replace(/\s+发\s+([a-z]+)$/i, "（用于 $1）").replace(/供我/, "供用户").replace(/讲这个$/, "解释这个现象").replace(/^(?:想|写|列|排|弄|编|配|做|画|拟|出|取|给我|给)(?=[几一两三四五六七八九十\d]*[个张份篇条段封本套件版首道种])/, verb || "$&").replace(/^(写|列|排|弄|编|配|做|画|拟|出|取|给|起草|拟定|编写|绘制|设计|制作|列出|提出|制定|推荐|编排)([个张份篇条段封本套件版首道种])/, "$1一$2");
  if (verb && measure.test(line)) line = verb + (line.startsWith("个") ? "一" : "") + line;
  else if (verb && line === topic && !action.test(line) && !/^(?:各|用|照着|根据|基于|结合|取|想|起|拟|研究|查|讲|换|说明|搭)/.test(line)) line = verb + line;
  return line.replace(/^给我一/, "列出一").replace(/^给几句/, "拟几句").replace(/^给个/, "给一个").replace(/^印一/, "设计一").replace(/^给我准备/, "准备").replace(/给我挑$/, "供选择").replace(/^(制作|编写|列出|编排|设计|绘制|起草)一个(?=.*(?:表|卡|图|教程|指南|课表|清单|采购单|歌单|菜单|记录页|模板|剧本|文案)$)/, "$1一份").replace(/^(制作|绘制|设计)一份(?=.+(?:图|卡|表|记录页)$)/, "$1一张").replace(/^编写一个(.+方法)$/, "说明$1").replace(/^(?:给|写)一下/, "写出").replace(/^制作一(?:份|个)(.+)带公式$/, "制作一份带公式的$1").replace(/^定个/, "制定一个").replace(/^提出几件/, "构思几件").replace(/^给我?的/, "为").replace(/^给(.{1,6}?)(出|拟|编|写|做)([份个张])/, "为$1$2一$3") + "，";
}
function fallback(focus, object, i) {
  const output = object || (focus.length <= 12 ? focus : "方案草稿");
  if (/写|拟|说|朗读|文|词/.test(focus)) return [null, "撰稿人", output, "围绕使用场景写成完整稿件，核对篇幅和语气"];
  if (/挑|选|推荐/.test(focus)) return [null, "选品顾问", output, "对照条件筛选，说明各项取舍和适用范围"];
  if (/画|设计|绘制/.test(focus)) return [null, "设计师", output, "说明主要元素的用途及其组合方式，给出具体设计"];
  if (/列|整理|清点/.test(focus)) return [null, "资料编辑", output, "按实际使用顺序编排，核对条目有无重复或缺漏"];
  if (/想|编|构思/.test(focus)) return [null, "创意策划", output, "围绕主题展开构思，写清主要内容和具体做法"];
  return [null, i ? "执行策划" : "方案策划", output, "依据给定条件拟出可直接使用的方案，标明仍待确认的细节"];
}
function artifactName(title, object) {
  if (title === "餐食策划" && /(?:(?:早|午|晚)(?:餐|饭)|三餐)$/.test(object))
    return object.length <= 9 ? object + "的菜单" : "餐食方案";
  if (title === "清单编制员" && /(?:工具|物料|物资|器材|食材|装备|道具)$/.test(object))
    return object.length <= 10 ? object + "清单" : "分类清单";
  return object;
}
function job(label2, i, name) {
  const focus = label2.replace(/^各自独立审一遍/, "独立审查").replace(/^(?:另(?=写|拟|做)|你(?=出|写|做|给)|帮我|请|再帮我|单独?(?=做))/, "").replace(/吗$/, "") || label2;
  if (/^(解释|说明|分析|讲讲|谈谈).{0,14}标题.{0,5}(?:含义|理由|寓意|意思|用意|好处)$/.test(focus)) {
    return { name: name || "文案编辑", output: "标题解读", lead: focus + "，", role: focus + "，结合正文指出标题和主题的联系" };
  }
  const object = objectOf(focus).trim();
  const choice = /(?:挑选?|选择|选|推荐)[一两二三四五六七八九十几数\d]+(?:本|款|部|首|种|件|块|个|套)/.test(focus);
  const skill = /^(?:画|绘制|设计).{0,12}海报$/.test(focus) ? [null, "设计师", "海报设计方案", "给出画面构图、配色、标题和信息位置的具体方案"] : object === "练习题" ? [null, "练习设计师", "练习题", "按目标由浅入深安排任务，写清要求和完成条件"] : /^(?:写|拟|准备|编).{0,6}小传$/.test(focus) ? [null, "人物编辑", "人物小传", "交代人物特点、主要经历和与情节的关系，让角色容易区分"] : object === "讲解提纲" ? [null, "课程设计师", object, "按听众基础排出讲述顺序，标清每个要点如何演示"] : object === "练习卡片" ? [null, "练习设计师", object, "对照讲解内容给出能独立练习的步骤和自查方法"] : /^(?:各)?推荐.{0,5}道/.test(focus) ? [null, "餐食策划", "菜品推荐", "逐项搭配合适的菜品，说明食材在菜中的用法"] : /(?:比较|对比|检验).{1,18}的办法$/.test(focus) ? [null, "测评员", "对比方法", "统一比较条件，列出观察步骤和判断差异的依据"] : choice ? [null, "内容推荐员", "推荐清单", "按要求逐项筛选，说明每项的特点和入选理由"] : object && skills.find(([re]) => re.test(object)) || skills.find(([re]) => re.test(focus));
  const [, title, output, work] = skill || fallback(focus, object, i);
  const compare2 = title === "比价分析员" && !/报价|价格|quotes?/i.test(focus);
  const variants = {
    分类清单: [/器材|装备/, "清单"],
    流程安排: [/行程|动线|路线/, "安排"],
    文稿: [/招募语|通知/, ""],
    口播稿: [/广播/, "稿"],
    对照结果: [/报价/, "对照表"],
    费用明细: [/成本/, "明细"],
    轮值安排: [/排班/, "表"]
  };
  const variant2 = Object.hasOwn(variants, output) ? variants[output] : null;
  const product = variant2?.[0].exec(focus)?.[0];
  const result = title === "课程规划师" && focus === "安排练习" ? "练习计划" : artifactName(title, object) || (name && focus.length <= 12 ? focus : "") || (product ? product + variant2[1] : output);
  const topic = focus.length <= 31 ? focus : result;
  const lead = taskLead(topic, title);
  const counted2 = title === "清单编制员" && /^(?:列|列出|准备|给出|选出|清点)\s*[一两二三四五六七八九十\d]+件.{0,10}(?:物资|道具|工具|材料|装备|器材|物料)$/.test(focus);
  return {
    name: name || (compare2 ? "对比分析员" : title),
    output: result,
    lead,
    role: lead + (counted2 ? "一件一项，核对物品数量，避免重复" : work)
  };
}
function explain(jobs, last) {
  if (last === "参考答案页") return "题目确定后再逐题作答，便于核对题号，并将答案和练习分开使用。";
  if (jobs.every((j) => j.output.endsWith("意见"))) return "分别从两个角色的立场判断，再对照意见，保留分歧和各自的理由。";
  const first = jobs[0].output;
  if (/脚本|剧本/.test(first) && jobs.some((j) => j.name === "分镜师") && /标题/.test(last))
    return "先把脚本拆成能拍的镜头，再从画面里挑出最有意思的细节写标题。";
  if (/活动|徒步|行程/.test(first) && /提醒|通知|广播/.test(last)) return "先明确行程和准备事项，再把参加者需要提前知道的内容写进" + last + "。";
  const purpose = joinReasons.find(([re]) => re.test(last))?.[1];
  if (purpose) return purpose;
  const end = jobs.at(-1).name;
  if (/打分标准|评分标准/.test(last)) return "先确定练习目标，再把目标拆成可观察的表现，便于结束时逐项评分。";
  if (end === "复核员") return "先完成" + first + "，再从使用者角度列出核对要点，检验是否有遗漏或歧义。";
  if (end === "调研员" && last.includes("问卷")) return "围绕前面的安排设计反馈问题，便于参与者针对实际体验作答。";
  if (end === "操作指导员") return "先给出" + first + "，再对照实际操作顺序拆解做法，让每一步都有可检查的结果。";
  if (end === "实验设计师" || end === "测评员") return "先把原理或判断依据讲清楚，再安排能看出结果的操作，方便自行验证。";
  if (end === "编剧" || end === "游戏策划") return "先完成" + first + "，再把其中的要点放进" + last + "，让前面的内容可以直接用起来。";
  if (end === "创意策划" && jobs[0].name === "清单编制员")
    return "先列出" + first + "，再结合可用条件构思" + last + "，让每个选项都能实际尝试。";
  if (end === "创意策划" || end === "内容推荐员")
    return "先完成" + first + "，再单独挑选适合这次需求的" + last + "，让每个选项都有明确的选择依据。";
  if (end === "清单编制员")
    return "先梳理" + first + "涉及的内容，再逐项列出" + last + "，方便实际使用时检查遗漏。";
  if (end === "布局设计师")
    return "先确定要表达的内容，再安排画面中的主次和位置，让重点一眼就能看懂。";
  if (end === "餐食策划")
    return /图|布局/.test(first) && jobs.some((j) => j.output.includes("采购")) ? "先确定布局和采购范围，再根据可用的食材设计" + last + "。" : "先梳理" + first + "，再结合可用食材和用餐需求设计" + last + "。";
  if (end === "文案编辑")
    return "先完成" + first + "，再挑出适合读者的重点写进" + last + "，让信息和语气都贴合场景。";
  if (end === "说明文编辑")
    return "先完成" + first + "，再把实际操作写成" + last + "，方便使用时逐步对照。";
  return "先完成" + first + "，再处理" + last + "，交付前核对各项要求是否都已覆盖。";
}
function spokenTask(clause) {
  const timing = clause.match(/^(?:估|算|安排|规划).{0,25}?(?:如何|怎么|怎样)(.{2,9})$/);
  if (timing) return { name: "流程规划师", output: timing[1] + "方案", role: clause + "，按给定的数量和时间推算安排，核对各时段能否衔接" };
  const purchase = clause.match(/^(.{1,12})要买什么(?:请|帮我)?列(?:给我|出来|一下)$/);
  if (purchase) return { name: "采购策划", output: "采购清单", role: "按参与人数和场景列出" + purchase[1] + "方面要采购的物品，分组核对遗漏" };
  const copy = clause.match(/^(.{2,14}?)(?:上|里)?(?:写|说|放)什么(?:好|合适)?$/);
  if (copy) return { name: "文案编辑", output: copy[1].slice(0, 9) + "文案", role: "拟一份适用于" + copy[1] + "的文案，突出主要信息，让文字便于快速读懂" };
  const listing = clause.match(/(?:把|将)(.{2,30}?)(?:也|都|一并|单独|另外)?(?:列出来|列好|列一下|列成清单|整理成清单)$/);
  if (listing) {
    const item = listing[1].replace(/^.{1,15}(?=要买的|需要的)/, "").replace(/^要准备的/, "");
    return { name: "清单编制员", output: item.length <= 10 ? item + "清单" : item.length <= 12 ? item : "所需清单", role: "列出" + item + "，按用途分组，根据前面的方案核对有无遗漏" };
  }
  const how = clause.match(/^(?:(?:我)?想知道|教我|告诉我|说明|讲讲)(?:如何|怎么|怎样)(.{2,35})$/);
  if (how) {
    const action4 = how[1].split(/才能|以便|才会|才好/)[0].replace(/^(?:把|将)?(?:原来的)?/, "");
    const output = /^[把将]/.test(how[1]) ? "如何把" + action4 : action4 + "方法";
    return { name: "操作指导员", output: output.length <= 12 ? output : "操作方法", role: "说明如何" + how[1].replace("原来的", "") + "，分步写清做法和每一步要检查的结果" };
  }
  const decision2 = clause.match(/^我?想(?:想|看)?(.{1,10})(怎么|怎样)(.{1,8})$/);
  if (decision2) {
    const target = decision2.slice(1).join("");
    return { name: "方案策划", output: target.length <= 12 ? target : "方案建议", role: "说明" + target + "，给出具体做法及选择这种安排的理由" };
  }
  const compare2 = clause.match(/^解释(.{2,20}?)(?:有什么|有啥|的)?(?:区别|差异|不同)$/);
  if (compare2) return { name: "讲解员", output: compare2[1].length <= 9 ? compare2[1] + "的区别" : "差异说明", role: "讲清" + compare2[1] + "的区别，用具体情境说明如何分辨" };
}
function rosterTask(s) {
  if (/助手|agent|协作|团队来|分工完成/i.test(s)) return;
  const carry = /谁带什么|谁负责带|物品.{0,5}分工/.test(s);
  const roster = /谁.{1,5}什么.{0,5}分下工|哪些人.{0,6}哪.{0,6}排|(?:给|帮|替)(?:我们|他们|大家|他俩|她俩|咱们|同学|同事|队员|孩子|成员).{0,10}分(?:分|一下|个)?工|把(?:活|任务|工作).{0,5}分(?:到|给).{0,5}(?:每个|各|人)|分配.{0,8}(?:工作|家务|任务|人员|岗位)/.test(s);
  if (!carry && !roster) return;
  const output = carry ? "物品携带分工表" : s.includes("家务") ? "家务分工表" : "人员分工表";
  const role = carry ? "按参与人数分配要带的物品，逐人列出携带清单，核对重复和遗漏" : "为实际参与者拟定" + output + "，按原定人数和时间列出每人的任务，核对工作量和交接";
  return { name: "分工协调员", output, role };
}
var answerWords = /答案|解法|解析|示范|解题过程|参考解答|解答步骤|范例/;
function assessmentDetail(s, jobs) {
  if (!answerWords.test(s) || /不要|不必|无需|不用|别给|不提供|不附/.test(s)) return false;
  if (/^(?:设计|出|编|准备|做|拟|生成).{0,18}(?:道|套|份|张|个).{0,22}(?:题|试卷|练习)/.test(s)) return false;
  const target = jobs.findLast((j) => /测评|练习设计|自测|考核|试卷|题目|小测|出题/.test(j.name + j.output));
  if (!target || !/(?:每题|题都|都附|给出|附|配上|含|带|另放|单独|另页|一页|另起|写上|写出|列出|也要|提供|补充)/.test(s)) return false;
  if (/另放|单独|另页|一页|另起/.test(s)) {
    jobs.push({ name: "解答编辑", output: "参考答案页", role: "对照前面的题目逐题作答，" + short(s, 28) + "，按题号核对答案" });
  } else {
    const lead = target.lead?.length <= 28 ? target.lead : target.output + "，";
    const detail = s.length <= 26 ? s : "逐题提供" + [...new Set(s.match(new RegExp(answerWords, "g")))].join("和");
    target.role = lead + detail + "，题目紧扣练习内容";
  }
  return true;
}
var layoutOnly = /^(?:(?:[用以按]|采用)?(?:Markdown)?(?:表格|列表|有序列表|无序列表|项目符号)(?:的?形式|格式)?(?:展示|呈现|输出|列出|显示|排版)|(?:用列表)?(?:排成|分成|分为|写成)[一二两三四五六七八九十\d]{1,3}[行段]|每[段行](?:一[句项条]|以短横线开头|按原要求开头)|只给(?:[一二两三四五六七八九十\d]{1,3}条)?成稿)$/iu;
function instantPlan(text) {
  const clauses = parts(text);
  const software = clauses.some((c) => /代码|程序|数据库|编程|python|javascript|sqlite|命令行/i.test(c));
  const screenplay = clauses.some((c) => /分镜|镜头表|短片|口播|广告片|旁白|拍.{0,10}视频|短视频|微电影/.test(c)) && !clauses.some((c) => /编程|运行|代码|程序|调试|自动化|批量|命令行|转码|python|javascript|shell|ffmpeg/i.test(c));
  const context2 = [], jobs = [], layout = [];
  for (let clause of clauses) {
    const format2 = clause.replace(/^请(?:你)?/, "").replace(/\s/g, "");
    if (layoutOnly.test(format2)) {
      layout.push(format2);
      context2.push(format2);
      continue;
    }
    const method = clause.match(methods);
    const angles = clause.match(viewpoints);
    const pairRequest = method || angles;
    if (pairRequest && pairRequest[1] !== pairRequest[2]) {
      for (const [i, side] of pairRequest.slice(1, 3).entries()) {
        const ask = pairRequest[3];
        jobs.push(method ? {
          name: i ? "对照讲解员" : "讲解员",
          output: side + "讲解",
          role: "用" + side + "的方法" + ask + "，逐步写清推理依据"
        } : {
          name: i ? "对照分析员" : "评估员",
          output: side + "评估",
          role: "从" + side + "角度" + ask + "，列出依据、影响和待确认项"
        });
      }
      continue;
    }
    const roster = rosterTask(clause);
    if (roster) {
      jobs.push(roster);
      continue;
    }
    if (jobs.length === 1 && clause === clauses.at(-2) && [clause, clauses.at(-1)].every((s) => /^一组(?:从|走|用|以|按)/.test(s))) {
      const brief = jobs[0];
      const firstVersion = brief.output.length <= 9 ? brief.output + "第一版" : brief.output;
      const pair2 = [clause, clauses.at(-1)].map((s, i) => ({
        name: i ? "创意策划" : brief.name,
        output: i ? "第二版" : firstVersion,
        role: s.slice(2) + "，" + (brief.lead || brief.output + "，") + "突出这一方向的特点"
      }));
      jobs.splice(0, 1, ...pair2);
      break;
    }
    if (assessmentDetail(clause, jobs)) continue;
    if (clauses[0] === clause && /^(?:用.{1,16})?(?:做|搭|开发|设计)一?个.{1,18}小程序$/.test(clause) && clauses.some((c) => /表结构|数据库字段/.test(c)) && clauses.length >= 3) {
      context2.push(clause);
      continue;
    }
    if (countedStock.test(clause) || clause === clauses[0] && clauses.length >= 3 && /^准备(?:.{0,12}(?:摆摊|出摊|赶集|开店|义卖).{0,12}|.{1,15}(?:手工课|体验课|市集|团建|聚会|亲子活动))$/.test(clause) && (!listKind.test(clause) || /(?:摆摊|出摊|赶集)卖[^的]{1,10}$/.test(clause)) && clauses.some((c) => /费用|预算|成本|总价|合计/.test(c))) {
      context2.push(clause);
      continue;
    }
    if (/^(?:(?!写|做|算|列|估|查|核).{0,12}(?:单价|工费|费用?|成本|原价|数量|售价)(?:是|为|约|共)?\s*[\d一二两三四五六七八九十百千万.]+(?:元|块|万|件)?|印(?:刷)?\s*[\d一二两三四五六七八九十百千万]+[本册份张]|[一几\d]+个.{1,18}(?:团队|小组|社团|组织)要.{1,8})$/u.test(clause) || inventory.test(clause) && /[和与及].{1,20}$/.test(clause) && !action.test(clause) || /^组.{0,4}(?:小?团队|小组)/.test(clause) && clauses.some((c) => /初稿/.test(c)) || screenplay && /^讲.{2,20}了$/.test(clause) && clauses.some((c) => /剧情|剧本|脚本/.test(c))) {
      context2.push(clause);
      continue;
    }
    clause = clause.replace(/^专门(?=核对|复核|检查|审阅)/, "");
    if (/^(?:出门|出差|外出|出发|旅行|放假|停留|休假|每天|每晚|每天只有|只能用|一共只有|还剩|只有)(?:约|大概|一共|共|了|还有)?\s*[半一二两三四五六七八九十几数\d]+个?(?:天|晚|月|星期|周|小时|分钟|钟头|年)(?:左右|以内|时间)?$/u.test(clause)) {
      context2.push(clause);
      continue;
    }
    if (jobs.length) {
      const detail = clause.match(/^([\p{L}]{2,6}?)(?:要|应|需|须|请)?(?:分(?:成|为)?|包括|包含|必须|只写|采用|按|限于|控制在|用|不少于|不多于|不得|记得)(?!工|析|享|配|类)/u);
      const target = detail && jobs.findLast((x) => x.output.endsWith(detail[1]));
      if (target) {
        if (target.role.length + clause.length < 56) target.role += "，" + clause;
        context2.push(clause);
        continue;
      }
    }
    if (jobs.length && /^(?:核实|问清|询问|注明|写明|标明|说明|涵盖|列明)/.test(clause) && /草稿|文案|文稿|邮件|口播稿/.test(jobs.at(-1).output)) {
      const last2 = jobs.at(-1);
      if (last2.output.includes("询价")) last2.role = last2.lead + "把" + short(clause.replace(/^(?:核实|问清|询问)/, ""), 16) + "写成具体问题，只拟稿供审阅";
      else last2.role = last2.lead && clause.length <= 34 ? last2.lead + clause : last2.role + "，" + short(clause, 20);
      continue;
    }
    if (/^(?:我得给.{1,12}做一次|.{1,8}(?:办|组织|举办).{1,10}会$|.{2,16}(?:发生在|在筹备|正在筹划)|我负责|我和.{0,16}(?:一起|想|要|准备)|准备试着|准备搬|准备给.{1,10}办|下周.{0,8}要|想给.{0,14}推|.{1,10}想在.{0,12}玩)/.test(clause)) {
      context2.push(clause);
      continue;
    }
    const pair = clause.match(rolePair);
    if (pair) {
      const target = clause.slice(pair.index + pair[0].length) || "审阅需求";
      for (const name of pair.slice(1)) jobs.push({ name, output: name + "意见", role: "从" + name + "的角度独立" + short(target, 19) + "，列出具体问题和修改建议" });
      continue;
    }
    const perspective = clause.match(view);
    if (perspective) {
      const name = perspective[1];
      const task = clause.slice(perspective[0].length);
      jobs.push({ name, output: name + "意见", role: "站在" + name + "的角度" + short(task, 20) + "，说明最在意的条件和理由" });
      continue;
    }
    const explicit2 = clause.match(/^(?:由|请)?([\u4e00-\u9fff]{2,7})负责(?:完成)?(?=..)/);
    const match = explicit2 || clause.match(named);
    const who = match && !anonymous.test(match[1]) ? match : null;
    if (who) clause = clause.slice(who[0].length);
    else clause = clause.replace(/^(?:请|能不能|麻烦|让|两个人|一个人|一位负责|一个负责|负责|另一个|:)+/, "").trim();
    if (!clause) continue;
    const requested = spokenTask(clause);
    if (requested) {
      jobs.push({ ...requested, name: who?.[1] || requested.name });
      continue;
    }
    const bareCount = /^[两二三四五六七八九十\d]/.test(clause) && quantified.test(clause);
    const dependent = /^(?:按|用|照着|依照|基于|各|结合|根据).{0,20}(?:写|编|拟|设计|整理|推荐|列|做)/.test(clause);
    const directDesign = !/^给.{0,6}[一二三四五六七八九十两\d]+\s*人设计/.test(clause) && /^给.{1,14}设计[一两三四五六七八九十几\d]+[个种套份张]/.test(clause);
    if (!who && !dependent && !directDesign && (background.test(clause) || limit.test(clause) || bareCount || !quantified.test(clause) && !action.test(clause) && !skills.some(([re]) => re.test(clause)))) {
      context2.push(clause);
      continue;
    }
    if (software && /(?:测试|测试用例|测试方案)$|(?:专门|另外|换个人)试试/.test(clause)) {
      const aim = clause.replace(/^(?:(?:写|做)完)?换个人(?:专门)?试试/, "检查");
      jobs.push({
        name: who?.[1] || "测试工程师",
        output: "测试用例",
        role: short(aim, 31) + "，列明操作和预期结果，标出未实测的部分"
      });
      continue;
    }
    if (screenplay && /^(?:写|编|拟|做|编写|起草|给我写)?一?[个份段]?脚本$/.test(clause))
      clause = clause.replace(/脚本$/, "拍摄脚本");
    const current = job(clause, Math.min(3, jobs.length), who?.[1]);
    const previous = jobs.at(-1);
    if (previous) {
      const source = previous.output;
      if (current.output === "配套说明") {
        current.output = source.endsWith("问卷") ? "问卷说明" : "配套说明";
        current.role = "为" + source + "拟配套说明，写清用途、对象和使用方法，只拟稿";
      }
      if (current.name === "播音编辑" && source.endsWith("分镜"))
        current.role = current.lead + "逐段对照分镜写出旁白，检查语速与画面切换是否合拍";
      if (current.name === "排班员" && /公约|规则|制度/.test(source))
        current.role = current.lead + "把" + source + "中的责任落实到每个时段，检查轮换是否均衡";
      if (current.name === "测评员" && /练习|训练|学习/.test(source))
        current.role = current.lead + "根据" + source + "检验是否掌握关键技能，写清自查方法和达标标准";
      if (current.name === "练习设计师" && /函数|实现|对话|口令/.test(source))
        current.role = current.lead + "沿用" + source + "中的关键技能，换一个情境检验能否独立完成";
      if (current.name === "练习设计师" && /教程|速查|指南|教案/.test(source))
        current.role = current.lead + "把" + source + "中的重点变成由浅入深的题目，写清作答要求";
      if (current.name === "表格设计师" && /图$/.test(source))
        current.role = current.lead + "对照" + source + "逐项标明对应部位和具体取值，避免图表不一致";
      if (current.name === "表格设计师" && /须知|公约|规则|课表|绕口令|教程|赛程/.test(source))
        current.role = current.lead + "按" + source + "中的项目设置字段，留出逐次记录的位置";
      if (current.name === "实验设计师" && /故事|讲稿|教程/.test(source))
        current.role = current.lead + "围绕" + source + "提出的问题，逐步说明操作和观察重点";
      if (current.name === "测评员" && /练习|训练|学习/.test(source) && /打分标准|评分标准/.test(current.output))
        current.role = current.lead + "把练习目标分成可以观察的评分项，说明各档表现和分值";
      if (current.name === "清单编制员" && previous.name === "餐食策划" && /采购|食材|购物/.test(current.output))
        current.role = current.lead + "按人数和餐数合并相同食材，标注用量和估算依据";
      if (current.name === "清单编制员" && /图$|流程|行程|动线|剧本|教案|徒步/.test(source))
        current.role = current.lead + "对照" + source + "逐项检查所需物品，按用途归类";
    }
    if (!who && jobs.at(-1)?.output === "分析结论" && /指南|方法|步骤|教程/.test(current.output)) {
      const research = jobs.pop();
      current.role = research.lead.replace(/研究下/, "梳理") + current.role;
    }
    jobs.push(current);
  }
  if (!jobs.length) jobs.push(job(context2.shift() || "本次问题", 0));
  if (jobs.length === 3 && jobs[1].output.endsWith("意见") && jobs[2].output.endsWith("意见")) {
    context2.push(jobs.shift().output);
  }
  if (jobs.length === 1) {
    const variants = /(?:各自|各做|分别|独立).{0,9}(?:一版|一套|一份)/.test(jobs[0].role);
    const review = /独立|交叉|复核|各自/.test(jobs[0].role);
    if (variants) jobs.push({ name: "创意策划", output: "第二版", role: "从另一种思路独立拟出第二版，保留两版各自的特点" });
    else jobs.push(review ? { name: "交叉核查员", output: "交叉核查结果", role: "从原始材料独立判断，再与前一步逐项对照，解释差异并修正遗漏" } : { name: "定稿编辑", output: "定稿", role: "对照原问题找出初稿中的遗漏和歧义，补齐必要依据，给出直接答复" });
  }
  if (jobs.length > 4) jobs.splice(3, jobs.length - 3, { name: "统筹编辑", output: "其余成果", role: "按原需求继续完成其余各项，逐项检查与前面结果是否一致" });
  const seen = /* @__PURE__ */ new Set();
  const steps = jobs.map(({ name, role, output }, i) => {
    if (seen.has(name) && name === "文案编辑" && !seen.has("撰稿人")) name = "撰稿人";
    if (seen.has(name) && output.length <= 6 && /^[\u4e00-\u9fff]+$/.test(output) && !seen.has(output + "编辑")) name = output + "编辑";
    if (seen.has(name)) name = short(name, 7) + "（" + (i + 1) + "）";
    seen.add(name);
    const last2 = i === jobs.length - 1;
    const format2 = context2.filter((c) => layout.includes(c) || limit.test(c) && /字|行共|称呼|字数|段落/.test(c) || /^共\d/.test(c) || /留空|自己填|打印/.test(c)).join("，");
    const requirement = last2 && format2 && format2.length <= (layout.length ? 32 : 20) ? "，" + format2 : "";
    const aggregate = layout.length || /^，(?:[一二两三四五六七八九十\d]+行共|全文|整篇|共\d|总共|合计|一共)/.test(requirement);
    const end = !last2 ? "。" : aggregate ? "，汇总并交付全部成果" + requirement + "。" : requirement + "，汇总并交付全部成果。";
    const budget = context2.find((c) => /^预算/.test(c));
    if (budget && name === "费用核算员" && budget.length <= 15) role += "，对照" + budget + "核查总额";
    const bound = context2.find((c) => /^每.{1,5}(?:最多|至少|不超|限)/.test(c));
    if (bound && name === "分配规划员" && bound.length <= 15) role += "，遵守" + bound + "的限制";
    while (role.length + end.length > 70 && role.lastIndexOf("，") > 0) {
      const shorter = role.slice(0, role.lastIndexOf("，"));
      if (answerWords.test(role) && !answerWords.test(shorter)) break;
      role = shorter;
    }
    return { name, role: short(role, 70 - end.length) + end };
  });
  const results = jobs.map((j) => j.output).join("、");
  let scope = "";
  for (const detail of context2) {
    const item = detail.replace(/^我想|^我打算|^准备做(?:我的)?(?=.+准备$)/, "").replace(/([\u4e00-\u9fff]) +(\d)/g, "$1$2");
    if (item.length && scope.length + item.length + results.length < 58) scope += (scope ? "，" : "") + item;
  }
  const last = jobs.at(-1).output;
  const reason = explain(jobs, last);
  return {
    outcome: scope ? results + "（" + scope + "）" : results,
    reason: reason.length <= 60 ? reason : "先完成" + jobs[0].output + "，再结合原需求完成" + last + "，逐项核对内容。",
    steps
  };
}

// TaskIntent.js
var direct = Object.freeze({ kind: "direct" });
var suggest = Object.freeze({ kind: "suggest" });
var clarify = (question) => ({ kind: "clarify", question });
var dedicated = /^(?:(?:请你?|帮我|替我|给我)\s*){0,3}(?:(?:按照?|用|使用|走|运行|执行|启动|继续)(?:当前|这个|上次的?|已有|我的|保存的|本次|本聊天的)?工作流|(?:重跑|重做|重新执行)第?\s*[1-8一二三四五六七八]\s*步|(?:修改|编辑)(?:这个|当前)项目[：:\s]|(?:检索资料|搜索资料库|在资料库[中里]?[搜检]索)[：:\s]|(?:只读(?:分析|检查|查看)|修改并(?:验收|测试))(?:这个|当前)?项目|(?:审阅|审查|评审)(?:当前|本次|这个|一下)?(?:分支|代码|改动)|(?:请教|问问|咨询)\s*[@＠]|(?:操作|控制)\s*mac\b)/iu;
function dedicatedRequest(text) {
  return /^[／/]/u.test(text) || dedicated.test(text);
}
var skip2 = /(?:不要|别|不用|不必|不需要|无需)(?:再)?(?:分头|分开|拆开|分给|叫人|叫其他人|找帮手)|(?:不用|不要|不必|无需|别)(?:再|去)?(?:找|安排)(?:人|别人|其他人|帮手|助手)|(?:你自己|你一个人|^一个人)(?:直接|来|做|写|答|回答)|(?:不要|不用|不需要|不必|无需|禁止|别|暂不|不想|不想要|不进行|取消|不)(?:再|你|帮我|给我|做|让|用|开启|安排|推荐|建议|启用|召集|多人|团队|进行|任何|自动|去|搞|拆开|分步){0,4}(?:分工|分组|拆分|协作|安排团队|分步骤|拆解|多个人|多人|团队)|(?:直接|只想|只需|只要|只用|只让你|仅)(?:给我|听你|给出|说|用一句话|简单|你|的|口头|看){0,3}(?:回答|答复|结果|建议|意见|答案|结论|说说)|\b(?:no (?:team|collaboration)|just (?:answer|reply))\b/iu;
var delegation = [
  /(?:帮我|请|麻烦|找|叫|让|派|分|拆给|安排|换)(?:人|不同.{1,10}|[一几多另二两三四五六\d]+[人名位个组队]|\s*个)(?:.{0,36})(?:各自?|另一|再由|轮流|分别|一起|分头|负责|带队|独立|从|站在|专门|一个|分工|搭档|助手|帮手|角色|几个人做)/u,
  /(?:让|交给|请|由|帮我|麻烦|找人|分配).{1,50}(?:交给|换(?:个人|一位|人)|另一[个位组]|各自|分别|两头各|各[写看说做想提过算出]|分头|一个(?:人|助手|成员|同事|负责|站在|替|专门|扮演|当|从|来|先).{0,28}一个)/u,
  /(?:分头|分组|分成.{1,5}组|分两路|拆给几个人|分开让|一[方边组人队位].{2,35}[，, ](?:另)?一[方边组人队位]).{1,55}/u,
  /(?:再由|然后让|再请|再让).{1,22}(?:最后|换[个人]|再让|再交给).{1,28}/u,
  /(?:先让|先由|请|安排).{1,30}(?:再让|再由|再交给|再请|另一位|一个人|另一个)/u
];
var explicit = [
  /(?:分|派|交|拆|交由|分配|委托)(?:给|由)?(?:几|多|另|[两二三四五六2-6])(?:名|位|个)?(?:助手|团队|帮手|角色|小组|专家)(?:做|来|分|轮|执行|一起|完成|处理|负责)/u,
  /(?:帮我|给我|一起|请|团队|具体|多人|安排|自动|让你|按需|合理|进行|先|需要|推荐|想要|你)(?:来|做个?|做一下|一次|一下)?分(?:个|一下)?工/u,
  /^(?:请团队|让团队|团队协作|分工协作|分工处理|分工完成|多人协作|组织团队|协作完成|一起分工|分工[，,:：])/u,
  /(?:交叉|独立|互相|相互|双重|多方|多人|分别|协同|从不同角度)(?:互相|进行|再|来)?(?:复核|核查|审校|校对|审阅|复查|检查|审核|验证|评估|把关|核对|挑错)/u,
  /(?:多人|多个角色|多位专家|[二两三四几]个(?:人|角色|助手)|分角色|分头).{0,14}(?:协作|分头|分工|独立|合作|一起|检查|完成|讨论|复核)/u,
  /(?:请|让|安排|找|由).{1,14}(?:和|与|、).{1,10}(?:各自?|分别|轮流|一人).{1,14}(?:再|最后|汇总|整合|互相|合并)/u,
  /\b(?:work as a team|split (?:it|this|the task) (?:up|into))\b/iu
];
var material = /(?:邮件|封信|附件|文件|文章|合同|图片|文档|材料|名单|表格|截图|照片|图里|资料|录音|原文|视频|表单|账单|图片|代码|数据|报告|表里|论文|菜单|简历|试卷|卷子|稿件|脚本|程序|代码片段|报价单)/u;
var pointing = /[这那](?:一|两|几)?[封份段张篇条家组个对套本句页版项行幅种款]/u;
var reference = /(?:它|[上下][面文边]|上述|所选|发[来给过的]|[我他她]给的|提供的|上传|传的|附上|根据|参照|参考|依据|(?:照着|按照)(?=录音|附件|文档|照片|这|表格|图)|提取|读取|附件|从[图表里])/u;
var past = /(?:上次|上回|上一轮|刚才|前几天|之前|先前|当时|昨天|昨晚|以前|前面)/u;
var decision = /(?:商量|讨论|谈过|聊|定|约|确认|选|挑|说好|说到|提到|推荐|答应|提过|给我|发我)/u;
var methodQuestion = /(?:怎么|如何|怎样|一般|通常|举例|示例|教程|假设|假如|哪种方法|有什么办法|点哪|选哪儿|在哪儿?设置)/u;
function needsTranslationSource(text) {
  return text.length <= 100 && /^(?:(?:能不能|可以|麻烦你?|帮我|替我|给我|请你?|把|将)\s*){0,5}(?:(?:上面|下面|上边|下边)的?)?[这那](?:段|句)(?:话|文字|句子|内容|文本|原文)?\s*(?:翻译|翻|译)(?:成|为)(?:\p{Script=Han}{1,8}(?:文|语)|[a-z]{2,18})[。.!！?？\s]*$/iu.test(text);
}
var embeddedSource = /(?:^|[：:，,。？?！!]|邮件|原文|原话是?|封信|回信|说|写道|文字|段落|这段话|这句话|句子|把|将|翻译|回复|总结|改写|润色|一下)[ \t]*[“「『‘"'\x60][ \t]*[^”」』’"'\x60\s]|^ *[>＞] *\S|\x60{3}\s*\S|^ *(?:原文|原始记录|材料|原始材料|引用|附件内容|来信|待改内容|内容如下|原始数据|草稿|原稿|正文|待处理文本|文本|对话记录)\s*[:：]\s*\S/mu;
var inlineFields = /(?:^|[，,。；; ])(?:[\p{L}\p{N}_]{1,14} *[=＝] *[^=＝，,。；; ]{1,48}(?:[，,。；; ] *|$)){2}/u;
function missingBackground(task) {
  if (task.length > 240 || /[\n:：]|(?:一般|通常|举例|假设|假如|哪种方法|有什么办法)/u.test(task)) return;
  const clauses = task.split(/[，,。；;！？!?]/u, 20);
  const reuse = /(?:沿用|照用|依照|根据|按(?!键|钮)|照着|接着|继续|基于|原样|原封|逐字|一字不|抄|复述|重发|再(?:发|说|念))/u;
  const chosen = /(?:选[中好定]?|挑[好中]?|定(?:好|下来?)?|确认|约好|说过|谈过|提到|商量好|讨论过)的/u;
  if (!methodQuestion.test(task) && clauses.some((part, i) => {
    const when = past.exec(part);
    if (!when) return false;
    const prior = part.slice(when.index + when[0].length);
    if (/的.{0,10}(?:是|为|叫)(?!什么|啥|谁|哪|几|多少)./u.test(prior)) return false;
    return (chosen.test(prior) || decision.test(prior) && pointing.test(prior)) && (reuse.test(part) || reuse.test(clauses[i + 1] || ""));
  }))
    return "可以贴出上次定下的内容吗？我需要先确认要沿用的那一版。";
  const unknown2 = /(?:叫|选的?|说好|定在|约在|是|一共|总计)(?:什么|啥|几|多少|哪|谁)|还(?:在|有)吗|再发一遍/u;
  if (!/(?:是什么意思|是啥意思|是什么(?:东西|概念)|叫什么好|下次|这次|建议|合适|比较好)/u.test(task) && clauses.some((part) => past.test(part) && (/(?:还记得|忘了|记不清|来着)/u.test(part) || decision.test(part) && unknown2.test(part))))
    return "可以贴一下之前的对话或记录吗？我需要用它确认当时的决定。";
  const received = /(?:收到|接到|回了|发来|寄来|发了|回给|发给|发过来|给我留).{0,10}(?:信|邮件|消息|留言|通知|回复|反馈|意见)/u;
  const reported = /(?:[，,。；;]|消息|邮件|回信)(?:他|她|对方)?(?:说|写着|内容是|大意是)(?!什么|啥|不|的|没)[^，,。；;]{2,}/u;
  if (received.test(task) && !reported.test(task) && /(?:没|不).{0,3}(?:懂|看明白|弄明白|理解)|(?:他|她|对方).{0,6}(?:想让|意思|想表达|到底|具体要)|帮我解读|有没有(?:说|提到|写)/u.test(task))
    return "方便贴一下对方的原话吗？可以隐去姓名和联系方式。";
  const versions = /(?:[这那]|新旧|前后|把|将|从)[两二三几\d](?:版|份[改原草]?稿|稿|个版本)/u;
  if (versions.test(task) && /(?:对一?下|核对|对比|比对|比较|增删|变化|改动|变了|找出|差异|不一致|不同之处)/u.test(task) && !/(?:如何|怎么|怎样|分别是|点哪|有必要|方法|还是|、)/u.test(task))
    return "能把要核对的几个版本贴上来吗？也可以添加对应的文件。";
}
function actsOnSource(task) {
  if (methodQuestion.test(task) || /模板/u.test(task)) return false;
  const origin = /(?:我们?|你|他|她|刚才|之前).{0,10}?(?:发|传|交|给|提供|标|圈|画|选|勾|留|写).{0,4}?的/u;
  const inside = /(?:按照?|照着?|根据|依据|从|依照|(?:^|把|将|看|查)我的?|你给的).{1,16}?(?:里|中|内|上)(?:面|头)?/u;
  const read = /(?:找出|挑出|筛出|选出|列出|抄|识别|解释|提取|核对|检查|删|替换|换成|改为|倒推|[测计估]算|算(?:出|算|一?下)|有没有|是否有|是不是有|第几|最[高低多少早晚远近]|哪[一位个项行天])/u;
  const clauses = task.split(/[，,。；;！？!?]/u, 20);
  for (const [i, part] of clauses.entries()) {
    const located = inside.test(part) && (material.test(part) || /(?:[里中内]|上面)(?:显示|提到|所列|写|标|的)/u.test(part));
    const identified = origin.test(part) && (pointing.test(part) || /(?:用|照|按|根据|参考)/u.test(part));
    if ((located || identified) && (read.test(part) || read.test(clauses[i + 1] || ""))) return true;
  }
  const extract = /(?:从|在)(?:[这那上]|我们?|咱们?|他|她)[^，,。；;]{1,26}?(?:里|中|上)(?:面|头)?(?:把[^，,。；;]{1,18})?(?:[数看查]一?[下数看查]|统计|找出|筛出|查出|提取|抄出|识别|挑出|去除|替换|[删去擦抹修移拿剪Pp][掉去除走成])/u;
  if (extract.test(task)) return true;
  const existing = /(?:我们?|咱们?|他|她|昨天|今天|昨晚|刚才)[^，,。；;]{0,10}?(?:写|记|录|拍|画|抄|收|保存|下载|收集|整理)(?:好|下|过|到|完|来)?[了的]/u;
  const pointsTo = /(?:照着|对着|根据|按着?|照|拿)(?:我的?|我们|这|那)|(?:我有|我手里有).{1,16}在上面/u;
  const transfer = /逐[字句行页条]|(?:转|改|译|翻|录|打|抄|扫|剪|做|整理|转换|翻译|制作)(?:成|为)|转写|誊写|提取|识别|改一改|标出/u;
  return (existing.test(task) || pointsTo.test(task)) && transfer.test(task);
}
function missingEvidence(task) {
  if (!/[这那](?!时|样|么|次|里|边|就)/u.test(task)) return;
  if (/(?:怎么|如何|怎样)(?:才能|能|去|辨|看出|知道|判断|找到|排查|避免)|一般|通常|举例|假如|假设/u.test(task)) return;
  if (/(?:代码|程序|脚本)/u.test(task) && /(?:哪一?行|出错位置|定位.{0,6}错)/u.test(task))
    return "能贴上需要检查的代码吗？也可以添加源文件。";
  if (/(?:听听|听一?下|听辨|听不清).{0,18}[这那]|[这那].{1,12}(?:听听|听一?下|听辨)/u.test(task) && !/(?:想法|看法|意见|建议|主意|观点|感受|说法)/u.test(task))
    return "能发来要听的那段录音吗？";
  if (/[这那](?:两|几|[二三四五六七八九十\d]+)(?![天日周年月次小时分钟]).{1,30}哪(?:一|个|种|款|件|.{1,10}[更最])/u.test(task) && !/(?:和|跟|还是|、|以及|与|或|(?<!对)比(?!较)|分别是|一个.{1,12}另一)/u.test(task.split("哪", 1)[0]))
    return "想比较的是哪些选项？可以贴出它们的名称、参数或照片。";
  if (/(?:认一?[认下]|辨认|识别|鉴别|帮我认出).{0,24}[这那](?!句话|个词)|(?:看出|看看).{0,12}[这那].{0,12}(?:是(?:什么|啥)|像不像)|[这那].{0,20}(?:上面?|里面?)(?:写|刻|印|画|标).{0,6}(?:什么|啥|哪|几)|哪.{1,6}[^不没][错反倒]了/u.test(task))
    return "可以发一张能看清细节的照片吗？";
}
function missingInput(task) {
  if (task.length > 240 || /[\n:：]|https?:|file:|@/u.test(task)) return;
  if (/^(?:(?:请问|你好|你|能否|能不能|可不可以|可以|能|麻烦你?|请你?)\s*){0,4}(?:帮我|替我|帮忙)(?:弄弄|做做|弄|处理|做)(?:一下|下)?[吗呢吧呀啊。！!？?\s]*$/u.test(task))
    return "你想完成什么？可以直接说目标，或者把要处理的材料放进来。";
  const evidence2 = missingEvidence(task);
  if (evidence2) return evidence2;
  if (actsOnSource(task)) return "能添加要处理的原件吗？也可以把相关内容贴在这里。";
  if (task.length > 100 || /[\dA-Za-z].{1,25}[与和、]/u.test(task)) return;
  if (!/(?:怎么|如何|怎样|一般|示例|教程|模板)/u.test(task)) {
    if (/(?:照着?|按照?|参照|根据|对着|用)(?:我|我们|你)(?:手[里头上]|(?:刚刚?|之前|已经)?(?:拍|录|写|收到|拿到|发|传|存)(?:下|到|来|过|好)?)(?:的)?[这那]?[一两几]?[张份篇段页本套条封幅]|[这那][一两几]?张图(?!表)|(?:照着?|按照?|参考|根据)[这那]一?[张份篇页幅]/u.test(task))
      return "能把要参考的材料发来吗？可以添加照片，或贴上相关内容。";
    if (/(?:把|将|帮我|给我|看下|看一下)(?:我|我们|他|她)?(?:之前|刚才|上次)?[这那]一?[段篇条封份页个](?!话|文字|内容|句子).{1,18}(?:压缩|精简|压[到成]|缩[到短]|改[写成得为到]|翻[译成]|润色|删减|校对)/u.test(task))
      return "想修改哪段原文？可以直接贴在这里。";
  }
  if (/(?:[这那一][趟笔顿次]|昨天|上次|刚才)/u.test(task) && /(?:每个?人|各自|大家|分[摊账]|平摊|AA)/iu.test(task) && /(?:转|付|给|出|摊|补|还).{0,6}(?:多少|几块)|算.{0,12}(?:分摊|平摊)/u.test(task) && !/(?:[￥¥$]\s*\d|(?:付了|合计|一共|总共|花了|总额)\s*\d|[\d零一二两三四五六七八九十百千万]\s*[块元角分]|怎么算|怎么分|如何|公式)/u.test(task))
    return "这笔费用的金额和分摊依据是什么？可以贴上明细或添加账单。";
  if (/^(?:(?:请|帮我|把|麻烦|给我|我想|能否|能不能|可不可以|就|选|选用|换成|改成|来|用|再|还是|要|看|那就|决定用)\s*){0,4}(?:第[一二三四五六七八九十\d]+(?:[个种份款张家台条项组版]|套方案)|[这那]俩|[这那]两[个种份款张家台条项组版]).{0,14}$/u.test(task))
    return "要从哪些选项里挑？把它们贴在这里就可以。";
  if (/^(?:帮我|你看|你觉得)?[这那](?:个|样|条|份|种|篇|段)?(?:咋样|怎么样|合不合适|可以吗|好不好|行不行|如何)[呢啊呀嘛吗。.！!？?\s]*$/u.test(task))
    return "想让我看什么？可以贴上内容，或添加一份材料。";
  if (/^(?:请|帮我|能不能|把|再){0,3}(?:从)?(?:接着|继续)(?:上次|之前|上面|刚才|往下|往后|下面)?(?:的)?(?:写|编|说|聊|讲|做|改)(?:下去|完|吧|啊|一下|呢|[。！!?？\s])*$/u.test(task) || /^(?:帮我|请|能不能|把|再){0,4}(?:你|我)?(?:上面|前面|刚才|之前|上一[版条段])(?:的|那一?[个份篇段条版]).{0,12}(?:改|换|写|缩|润色|扩写)/u.test(task))
    return "要接着哪段内容做？请把原文贴进来。";
  if (/(?:把|帮|处理|安排|办|解决|做)(?:好)?[这那]件事/u.test(task) && !/[，,；;：:]/u.test(task)) return "要办的是哪件事？写下具体目标就可以。";
  if (/(?:接着|继续)(?:刚才|之前|上次)(?:的|那)(?:事|任务|工作)|(?:按|接着|根据|结合)(?:照)?(?:上面|前面|刚才|之前|上一[段条轮])的?(?:内容|信息|材料|话|说明|对话|要求)/u.test(task))
    return "要接着什么内容做？把之前的内容贴在这里就可以。";
  if (/^(?:(?:麻烦|请你?|帮我|把|再|能不能|可以)\s*){0,4}(?:它|这[个篇段句条]|那[个篇段句条])(?:改|润色|整理|优化|翻译).{0,9}$/u.test(task))
    return "想改哪段内容？可以直接贴上原文。";
  if (/[这那](?:些|几个|组|几组|几笔)(?:数字|金额|数据|费用|开销).{0,8}(?:[算核]对|[对准]吗|有误|有问题|[算核]错)/u.test(task))
    return "要核对哪些数字？可以直接贴在这里，或添加一份表格。";
  const rest = task.replace(/能不能|劳烦|麻烦|可以|帮我|替我|给我|请你?|我想|一下|一下子|一个|帮忙|来个|进行|安排|推荐|[我你把先想要来做个为只下吧好吗呢啊，,。？！!?：:\s]/gu, "");
  if (/翻译(?:一下)?(?:上面|前面|下面|以下)?[这那]?[段句](?:话|文字|句子|内容|文本|原文)?[。！!？?\s]*$/u.test(task))
    return "想翻译哪段内容？请贴上原文，或添加一份材料。";
  if (/^(?:分工|分个工|协作|一起分工|团队协作|分工协作|团队分工|分工处理)$/u.test(rest)) return "想一起完成什么？";
  if (/(?:比较|对比|分析|挑选|选择|买|选|推荐)[^，,。；;]{0,18}(?:两|这|那|哪)(?:台|款|个|组|家|份|种|部).{0,25}(?:差别|差异|参数|优缺点|选型|推荐|选择|哪|比较|对比|划算|$)/u.test(task) && !/[\dA-Za-z]|和|与|、|还(?:得|要).{2,22}先(?:买|选)/u.test(task)) return "想比较的具体是哪几个？可以写下名字，或添加材料。";
  if (/^(?:接着上面|把?上面那段|继续上文|接着上文|接着刚才|接着写|继续写|继续改)/u.test(rest)) return "想接着哪一段写？请把前面的内容贴进来。";
  const source = task.split(/[，,。！？!?；;]/u, 40).some((part) => {
    const clean = part.replace(/(?:附上?|给出|提供|列出|带上)?参考(?:答案|价格?|范例|解法|步骤|数值|样式|链接)|供.{0,6}参考/gu, "");
    return [pointing, reference].some((pattern) => {
      const marker2 = pattern.exec(clean);
      return marker2 && material.test(clean.slice(marker2.index));
    });
  });
  if (source && !methodQuestion.test(task) && !/(?:写一份合同|创建文件|做一份表格|空白|模板)/u.test(task) || /^(?:总结|翻译|润色|分析|核对|检查|修改|整理|处理|对比|比较|看看?)(?:[这那]些?[份套篇张段个]?|以下|如下)?(?:附件|档案|文件|文字|资料|内容|数据|上文|原文|表格|照片|图片)(?:内容)?$/u.test(rest))
    return "可以把要用的材料放进来吗？也可以直接贴上相关内容。";
  if (/^(?:看看?|瞧瞧|改改|检查|解决|分析|处理|修改|润色|整理|解读|总结|翻译|优化)(?:这[个件条些张段份]?|那[个篇段些]?|它|这里|下面|上面|以下|这个东西)?(?:内容|问题|文字|东西)?$/u.test(rest))
    return "想让我看什么？可以贴上内容，或添加一份材料。";
}
var outcomes = [
  /标题|题目(?!库)|起名|名字|命名|备选名|品牌名|店名|取名|候选名|口号|标语|slogan/i,
  /估计|估测|估.{0,3}(?:数|量|价|次)|总额|场租|平摊|收支|(?:交通|场地|住宿|餐饮|门票|差旅|材料|安装|服务|运输|运|车|路|电|水|房|租|团|学|餐|工本|报名|入场)费|预算|成本|报价|费用|开销|开支|花费|收支|概算|毛利|营收|造价|经费|财务|[核估测]算|[算核].{0,5}钱|budget|costs?/i,
  /行程|路线|日程|赛程|顺序|流程|行程表|时间表|排.{0,5}时间|排期|计划|排程|安排|进度表|动线|节奏|步骤|规划|日历|日程表|环节|schedule|itinerary|plan\b/i,
  /教案|主持|旁白|介绍|须知|公约|邀请|公告|通知|话术|宣传|海报|文案|群发|群消息|发.{0,5}群|招募|推文|文稿|开场白|脚本|演讲|发言|稿子?|致辞|发言|文案|介绍信|邮件|函件|一封信|广播|宣传语|讲稿|播报|invitation|copywriting|e-?mail|announcement/i,
  /清单|道具|材料单|物料|采购|物资|装备|准备事项|购物单|物品|checklist/i,
  /风险|预案|安全|应急|备用|备选方案|突发|雨天|备选线路|隐患|避坑|注意事项|补救|应对|对策|risks?|contingenc/i,
  /练习|训练|实践|作业|功课|教学|学习材料|习题|阅读题|选择题|实操|exercise/i,
  /模拟|试运行|推演|验收|测评|检验|评价|考核|自测|测验|小测|判断题|考题|考试|测试|试题|试卷|题库|问卷|评估|指标|验证|打分|评分|test\b|quiz\b/i,
  /选型|推荐|挑选|决策|取舍|方案|措施|对策|优先级|建议|理由|策略|方案|解决办法|优化方向|选[哪谁]|recommend/i,
  /比较|区别|对照|分析|对比|梳理|调研|复盘|诊断|调查|汇总|盘点|统计|参数|差异|利弊|优缺点|报告|compare|analy[sz]/i,
  /价格|定价|售价|报价策略|收费标准|price/i,
  /轮班|轮换|值班|人员|岗位|分工表|排班|责任人|分配|负责人|招人|人手|人力/,
  /复核|检查|核查|核对|纠错|找错|校验|把关|审查|校对|修正|审阅|review/i,
  /模板|范本|行动项|后续|待办|任务表|登记表|记录表|工作表|明细表|跟进|执行方案|落地|实施/,
  /代码|程序|脚本程序|开发|编程|实现|示例程序|代码段|功能|接口|小工具|源码|程序包|测试用例|python|command|sql/i,
  /规则|机制|规范|标准|章程|制度|公约/,
  /故事|剧情|提纲|大纲|栏目|剧本|章节|情节/,
  /菜谱|食谱|菜单|(?:早|午|晚)(?:餐|饭)|三餐/,
  /设计|布局图|草图|视觉|配色|插图|分镜|镜头表|页面|界面|原型|平面图|示意图|logo/i
];
var action2 = /^(?:需要|附(?:加|带|上|送|标准)|另写|出一|写|列|起草|设计|产出|生成|准备|编(?!号)|模拟|推演|定一|制定|修订|拟|算|核算|估算|计算|安排|制定|排|做|给|比较|对比|汇总|调研|输出|规划|整理|核对|审查|复核|评估|分析|检查|推荐|标出|提炼|制作|找出|提出|提供|选择|决定|验证|判断|修复|画|策划|推导|搭建|撰写|翻译|构思|考虑|开出|落成|分配|标注|测算|修改|确定|挑选|build |write |research |estimate |calculate |draft |compare |plan |analy[sz]e |create )/iu;
var connector = /^(?:帮我|请|给我|先|能否|能不能|需要|想要|再|还要|顺便|另外|最后|也要|还得|还需|同时|按|然后|来|还想|还得有|我要|希望)/u;
var hasObject = /(?:规划|做|写|算|列|排|规划|设计|[提给]出|安排|策划|拟|评估|打分|编(?!号)|给|准备|估|推算|汇总|核对|比较|整理|翻译|想个|拟定|制定|制作)/u;
var constraint = /^(?:时间(?:是|为|在|定)?|预算(?:上限|为|是|不超过|控制|在|只有|[约共]?\s*[¥￥$\d一二三四五六七八九十百千万两])|不[多限用要超得必加写含能]|最多|至少|限制|别|禁止|避免|无需|保持|少[用于]|长度|语[气言]|格式|文风|风格|控制|要求|面向|对象|简洁|自然|[用以按]?[中英日法韩德]文|越.{1,4}越|不要|地点|地[点址]是|字数|[约共]?\s*\d+\s*(?:字|行|人|天|元|分钟|个字|小时|岁|段|周|以内)|适[合用]|要有|突出|重点|只[要需]|最好|尽量|分[为成]|写得|保留|口语|[换改]成|再来|像|[再更]?[简短小清活温自好精]一点|每[天周月人]|可[以用]|内容(?:包括|包含)|加[上入]?[一两点些个]*表情)/u;
function instruction(text) {
  return text.slice(0, 12e3).replace(/<orca_context>[\s\S]*?(?:<\/orca_context>|$)|\x60{3}[\s\S]*?(?:\x60{3}|$)|^ *[>＞].*$/gimu, " ").replace(/「[^「」\n]*」|“[^“”\n]*”|『[^『』\n]*』|‘[^‘’\n]*’|"[^"\n]*"|(?<!\w)'[^'\n]*'(?!\w)|\x60[^\x60\n]*\x60|\[(?:File|Image|Bot):[^\]\n]*\]/gu, " ").split(/(?:^|\n)[ \t]*(?:原文|原始记录|材料|原始材料|引用|附件内容|来信|待改内容|内容如下|原始数据|草稿|原稿|正文|待处理文本|文本|对话记录|示例|例如|举例|示例输入)\s*[:：]/iu)[0].split(/(?:比如说?|例如|举例|示例(?:输入)?)\s*[:：]/u, 1)[0].replace(/(?:不必|不用|无需|不要|别|不需要|不想)(?:再|给我|安排|进行|做){0,3}(?:交叉|独立|互相|相互|双重|多方|多人|分别|协同|从不同角度)(?:互相|进行|再|来)?(?:复核|核查|审校|校对|审阅|复查|检查|审核|验证|评估|把关|核对|挑错)/gu, " ").replace(/[\t ]+/g, " ").trim().slice(0, 3e3);
}
var variant = /^(?:再|另|也|还|另外)?(?:来|写|做|给我?|换|出|拟|编|生成)(?:个|一[个版条段种份首篇封组张])?(?:更|再|比较|稍微?|相对|偏)?(?:短|长|精简|简短|正式|简洁|幽默|活泼|口语化?|自然|生动|轻松|礼貌|商务|专业|温和|温柔|有趣|直接|委婉|详细|押韵)(?:一些?|一点儿?|点儿?)?的?(?:版本|备选|选项)?[呀吧呢嘛吗？?]*$/u;
var quantity = /[几一二两三四五六七八九十百\d]{1,4}\s*/u;
var unit = /[个条段份张道本篇封组套首种页则款场件幅支门句部副些招版]/u;
var counted = new RegExp("^(?:" + quantity.source + "出|(?:" + quantity.source + ")?(?:" + unit.source + "|点儿?))(.{1,72})$", "u");
var shortAction = new RegExp("^(?!把|将|用|有|不|只|别|让|换|改|加|带|少|多|缩|写得|保留)\\p{Script=Han}{1,2}?(?=(?:" + quantity.source + ")?" + unit.source + ")", "u");
var sharedVerb = new RegExp("(?:和|与|以?及|还有|外加|、|加上)(?=" + quantity.source + unit.source + ")", "u");
var requestVerb = /^(?:给(?:我们?|他|她|你|小朋友|孩子|大家|自己)?|想(?:要|有|拿到|得到|看到)|急?需要?|得有|希望有|求|来|要|缺|想|挑选?|选出?|找|讲|印|写|拟|列|编|出|画|排|做|弄|配|取|起草?|附|规划|推荐|设计|制作|准备|生成|整理|提供|安排)(?:的是)?\s*/u;
var destination = new RegExp("^(?:得|必须|需要|要)(?:(?:给|为|交给|发给).{1,18}?(?=" + quantity.source + unit.source + ")|(?:在|往|到).{2,18}?(?=[份张封段幅篇条组套]))", "u");
function assignsWork(part) {
  if (!/(?:^给|你给|帮|请|替|麻烦|劳烦|你来|你分|安排|分到)/u.test(part) || /(?:怎么|怎样|如何|为什么|为啥|已经|分好|不用|别|不必)/u.test(part)) return false;
  if (/分(?:分|个|一?下)?工(?!资|具|厂|作)|(?:分到|分给)(?:每个?人|每一?位|各位|大家)/u.test(part)) return true;
  const people = /(?:[我你他她咱]们?[俩仨]|[我他她咱]们|大家|每个?人|[一二两三四五六七八九十\d]个?人)/u;
  const duties = /(?:活儿?(?!动)|职责|岗位|角色|任务|工作|谁.{1,10}谁)/u;
  if (people.test(part) && /(?:分配|分派|排班|派活)/u.test(part)) return true;
  return duties.test(part) && /(?:分配|分派|分一?下|排一?下|排排|安排|你来定|拿个主意)/u.test(part);
}
function requestedObject(part) {
  if (assignsWork(part)) return "人员分工";
  const trailing = part.match(/^([^不别]{2,30}?)(?:也|还)(?:顺手|顺便|一起|单独|帮我|给我)?(列|出|准备|拟|画|做|起草|写)(.{1,36})$/u);
  if (trailing && /^一[份张套篇封幅组][吧呗]?$/u.test(trailing[3])) return trailing[1].slice(-2);
  const raw = trailing && counted.test(trailing[3]) ? trailing[2] + trailing[3] : part;
  const clause = raw.replace(/^另外/u, "").replace(/^[^不别]{1,24}?(?=(?:也|还)(?:帮|给|替)我)/u, "").replace(/^(?:(?:我们?|咱们?|你|现在|目前|这次|眼下|能不能|能否|能|可以|请你?|帮忙|帮(?:我们?)?|麻烦你?|劳烦你?|先|顺手|顺带|再|另|也|还|想让|(?:想|需要)(?=给|写|做|印|画|编|讲|准备|设计|想|选|挑))\s*){0,6}/u, "").replace(/^(?:俩|仨|各自?|分别|每人|顺带|顺便|单独|单(?=做|写|列|画|出|给))/u, "").replace(/^(?:把|将).{1,30}?(?:做|制|写|画|编|设计|整理)(?:成|为)/u, "制作").replace(destination, "需要").replace(/^给[^\d几一两三四五六七八九十个张份条]{1,12}?(?=写|拟|编|讲|印|出|画|做|弄|配|来|想|取|起|列|推荐|设计|准备|选|挑)/u, "");
  const verb = requestVerb.test(clause) ? requestVerb : /^(?:你?帮(?:我|忙)|请|麻烦|劳烦|再(?=.{1,2}[几两二三四五六七八九十2-9])|顺带|另)/u.test(part) && shortAction.test(clause) ? shortAction : null;
  const body = verb ? clause.replace(verb, "") : "";
  const phrase = verb ? counted.exec(body)?.[1] || /^给我们?/u.test(clause) && counted.exec(body.replace(shortAction, ""))?.[1] : /^还有(?:啥|什么|哪些)(.{1,50}(?:办法|方法|方案|点子|建议|推荐))$/u.exec(part)?.[1];
  if (!phrase || variant.test(clause)) return;
  const object = phrase.replace(/[吧呢啊呀嘛吗呗啦哈\s]{1,5}$/u, "").replace(/(?:供|给|让)我们?(?:挑选?|选|参考|看看?)$/u, "");
  if (!object || /(?:的|一点|版本|备选|选项|同款|其他|别的|以内|以上|左右|就能[^的]{1,8}|就够了?)$|^[字行句]$|^(?:(?:标准)?答案|表情|标点)$/u.test(object)) return;
  if (/(?:标题|名字|名称|取名|题目|名)$/u.test(object)) return "名称";
  return object.replace(/^.*的(?=.$)/u, "").slice(-2);
}
function linkedRequests(task) {
  if (!/(?:顺便|顺带|顺手|另外|再|还|也|然后|同时|完事|之后)/u.test(task)) return false;
  let method = false, production = false, item;
  for (const raw of task.split(/[，,。；;！!？?\n]/u, 40)) {
    const part = raw.trim();
    if (!part || constraint.test(part) || variant.test(part)) continue;
    const adds = /^(?:顺便|顺带|顺手|另外|再|还|也|然后|同时|完事|之后)/u.test(part);
    if (production) {
      if (/(?:也|还|再)(?:单独|另行)(?:做|写|列|绘|拟|画|编|制作|设计)/u.test(part)) return true;
      if (adds && /(?:教我|教教|指导|演示|说说|告诉我).{0,10}(?:怎么|如何|怎样)(?!用|使用|调用|运行|打开)/u.test(part)) return true;
      if (/^(?:照着|按|根据|依照|基于|用).{1,40}(?:也|还|再|另外)(?:帮我|给我)?(?:算|列|找|挑|排|写|做|画|编|推荐)/u.test(part)) return true;
    }
    const next = requestedObject(part);
    if (adds && next && !/(?:例子|示例|例句|说法|比喻|比方|备选|补充|版本?|段落|开头|结尾)|吗$/u.test(part)) {
      if (method && item !== next && !/^再(?!(?:请|帮|给|替|另外|顺便))/u.test(part)) return true;
      if (production && !item && /(?:挑|选|推荐|设计|规划|画|算|排|起草)/u.test(part)) return true;
    }
    if (next && !/^(?:我们?)?(?:想[给写做画印]|打算|准备去)/u.test(part)) item = next;
    if (item || /^(?:请你?|帮忙|帮我们?|给我们?|麻烦你?)?(?:排|写|拟|列|编|画|做|安排|规划|设计).{2,48}$/u.test(part)) production = true;
    if (/(?:写|讲|印|画|说|用|起|取)(?:点|些)?(?:什么|啥)(?:名字|标题|字|话)?(?:好|合适|比较好|比较合适)[呢呀啊]?$/.test(part)) method = true;
    if (/^(?:我该|要|我们该|请问)?(?:怎么|怎样|如何|为什么)|^(?:请)?介绍一下|(?:想知道|想了解|想看|想问|讲清楚|说清楚|说明白|讲明白|讲一下|请教|教我|解释|告诉我).{0,36}(?:怎么|怎样|如何|为什么|为啥|区别|不同)/u.test(part)) method = true;
  }
  return false;
}
function composite(task) {
  const request2 = groupStages(task).replace(/^(?:(?:can|could|would|will) you\s+|please\s+)+/iu, "").replace(/(邮件|信|通知|公告|文案|短信|消息|表格?|海报|简介|文章)[，,。]\s*(?:里面|其中|内容|表中|表里|文中|需要|要|请){0,2}(?:列[出明清]|写[上明清]|注明|提[及到]|包含|包括|涵盖|字段[为有是])[^再，,。；;!！?？\n]{1,120}/gu, "$1").replace(
    /(?:需要|给我|我想?要|准备)[两二三四五六2-6](?:样|项|份)(?:东西|成果|材料|交付物)?[：:，,]([^。；;？?！!\n]{1,160})/gu,
    (_, items) => "要" + items.replace(/[，,]\s*(?=[几一二三四五六两\d])/gu, "、")
  ).replace(/[，,](?:以及|还有|外加)(?=[一二三四五六两几\d])/gu, "和").replace(
    /(^|[，,。；;？?！!\n])([^，,。；;？?！!\n]{1,75})[，,](?:想要|需要)([^，,。；;？?！!\n]{1,75})/gu,
    (all, sep, head, rest) => requestedObject(head) && sharedVerb.test(rest) ? sep + head : all
  ).replace(/[^，,。；;？?！!\n]+/gu, (clause) => {
    const [head, ...tail] = clause.split(sharedVerb, 10);
    if (!tail.length || !requestedObject(head) || constraint.test(head) || /出现|里面|包含|开头|主角|围绕|关于|用到|[有带][几一两三四五六七八九十\d]/u.test(head)) return clause;
    if (/(?:写|讲|编|画).{0,4}个/u.test(head) && /^一个.{1,10}的.{1,4}$/u.test(tail[0])) return clause;
    return [head, ...tail].join("，要");
  });
  const pieces = request2.replace(/\b(?:and then|then|and|also|plus)\s+/giu, "，").split(/[、，,；;。\n！!？?：:+＋]|(?:而后|然后|最后|并且|接着|之后再|同时|以及|顺便|另外|并(?!不|非|列)|再(?=写|给|按|做|准备|帮|设计|算|列|核|拟|用|制定|安排|选|配|弄|来)|和(?=为|另|写|排|起草|设计|做|算|列|给|一份|一[篇封个条张段]))/u).map((p) => p.trim()).filter(Boolean).slice(0, 40);
  const subjects2 = /* @__PURE__ */ new Set();
  const singleDocument = /(?:写|给我|起草|拟|编|做).{0,16}(?:简介|发言稿|邮件|报告|通知|文案|文章|信|稿件)[，,。]/u.test(request2);
  let firstObject, contextObject;
  let verbs2 = /^i (?:need|want)\b/iu.test(task) ? 1 : 0, nouns = 0;
  const listed = /* @__PURE__ */ new Set();
  for (const part of pieces) {
    if (part.length < 2 || constraint.test(part) || variant.test(part)) continue;
    if (firstObject === "人员分工" && /^.{2,30}(?:也|还)(?:顺手|顺便|单独|一起|另外)(?:拟|写|做|起草|准备|编写|设计)/u.test(part)) return true;
    if (firstObject && /^(?:(?:还|也)?(?:需要|想要|要|写)一[句段行])?(?:开头|开篇|正文|主体|结尾|第[一二三四五六七八九十\d]+[段列句行])|(?:版本?|备选|点的|些的|就好|就行|即可|就够了?)[吧嘛呀]?$/u.test(part)) continue;
    if (singleDocument && /^(?:列出?|写|给出?|说)[一两几三四五六七八九十\d]?[个条句段点]?(?:亮点|优点|缺点|要点|特点|细节|例子|问候|祝福|致谢|感谢|道歉)/u.test(part)) continue;
    const object = requestedObject(part);
    if (object) {
      if (!firstObject && /^(?:这次|现在|目前)?(?:我们?)?(?:想(?=给|写|做|印|画|编|讲|准备|设计)|得(?=在|往|到|给|为))/u.test(part)) {
        contextObject = object;
        continue;
      }
      if (!firstObject && contextObject && (/^(?:我们?)?(?:还|也|另)/u.test(part) || /(?:顺便|另外|再来|并且)/u.test(task))) firstObject = contextObject;
      if (firstObject === object) continue;
      if (firstObject) return true;
      firstObject = object;
    }
    const imperative = part.replace(/^(?:(?:麻烦你?|请你?|帮我|帮忙|替我|先|再|另(?!外)|顺带|顺手)\s*){1,3}/u, "");
    const hasVerb = action2.test(part) || action2.test(imperative) || /^(?:把|将).{1,24}(?:设计|排|做|列|拟|整理|规划|安排|制定|起草|写|编)(?:一下|出来|好|起来|下)?$/u.test(imperative) || /^估(?:一?下|一?估|个|计|测)/u.test(imperative) || !!object && /^(?:再|又|还|也|另外|接着|同时)?(?:出|留|印|取|挑|选|配|拟|画|找|推荐)/u.test(part) || (connector.test(part) || /^(?:为|想|给|我们|我想|替|用|请|帮|来|可不可以|针对)/u.test(part)) && hasObject.test(part) || /(?:帮我|给我|请你|希望你|还得有|也要有|我需要|想要|我要|给出|说说|写一)/u.test(part);
    if (hasVerb) verbs2++;
    if (!verbs2) continue;
    for (const noun of part.split(/[和及与]/u)) {
      const suffix = noun.slice(-2);
      const result = hasVerb ? outcomes.findIndex((re) => re.test(suffix)) : -1;
      const group = result === -1 ? outcomes.findIndex((re) => re.test(noun)) : result;
      if (group !== -1) {
        subjects2.add(group);
        if (hasVerb || task.includes("、" + part) || part !== noun) listed.add(group);
        nouns++;
      }
    }
  }
  const list = /\band\b/iu.test(task) && verbs2 > 0 || /(?:[、]|(?:和|以及|与)(?:一[份张则个篇]|给|[^\s]{1,10}(?:表|单|稿|图|案|信|册|书|书面|建议|清单|预算|流程|邀请|方案|计划|通知|公告|指引|说明)))/u.test(task);
  if (subjects2.size >= 2 && (verbs2 >= 2 || list && (listed.size >= 2 || /^i (?:need|want)\b/iu.test(task)))) return true;
  if (verbs2 >= 2 && /(?:再|另外|还得|还要|另|然后|并|顺便|最后)[^，,。；;\n]{0,10}(?:出|写|做|编|起草|制定|拟|规划|排|准备|设计|画|列|生成|给出)(?:[个份张段套本篇条首组封场]|一[个份张段套本篇条首组封场])/u.test(task) && !/(?:再来|备选|再写.{0,8}(?:标题|名字|版本|选项)|再给.{0,6}备选)/u.test(task)) return true;
  if (verbs2 < 2 || /做成.{0,6}表.{0,16}(?:列|写清|标出|填上|字段)/u.test(task)) return false;
  const sequence = /(?:再按|按[照此这].{0,10}(?:写|做|给|拟|生成|算|排)|据此|基于.{0,10}(?:给|算|排|拟|生成)|最后.{0,10}(?:给|写|算|拟|汇总|整合|验证|打分)|(?:先|分别).{1,80}再(?:为|设计|制作|起草|制定|核对|计算|给出))/u.test(task);
  return sequence && subjects2.size < 2 || verbs2 >= 3 && nouns <= 1;
}
var toolRequest = /(?:给我|求|要|写|做|来|提供).{0,10}(?:一[条个行段份]|个|条).{0,20}(?:命令|函数|公式|正则|表达式|SQL|查询语句)(?:[吧呗]|$)/iu;
function singleForm(task) {
  if (/(?:另外|还要|单独|同时|并且|顺便|再)(?:给我|帮我)?(?:写|做|排|拟|准备|算|设计|列|画|编|估|出)/u.test(task)) return false;
  const parts2 = task.split(/[，,。；;！？!?\n]/u, 40);
  if (parts2.some((part) => toolRequest.test(part)) && !parts2.some((part) => !toolRequest.test(part) && requestedObject(part))) return true;
  return /(?:整理|放|合并|排|写|汇总|归纳|列)(?:在|到|成|进)同?一[张份页个].{0,8}(?:表|文档|图|页面|幻灯片|PPT)|(?:做|给我|画|准备|设计)一(?:张(?:总|汇总)?表格?|页\s*(?:PPT|幻灯片))[，,。].{0,16}(?:放|列|写|栏|标题|字段|包括|内容|填)/iu.test(task);
}
function classifyTask(value, { manual = false, mode = "auto", hasFiles = false, hasContext = false } = {}) {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text || dedicatedRequest(text) || !manual && mode === "direct") return direct;
  const task = instruction(text).replace(/[:：]$/u, "").trimEnd();
  if (!task) return manual ? clarify("想请我完成什么？") : direct;
  const supplied = hasFiles || hasContext || embeddedSource.test(text.slice(0, 12e3)) || inlineFields.test(task);
  if (!supplied && needsTranslationSource(text)) return clarify("想翻译哪段内容？请贴上原文，或添加一份材料。");
  const background2 = !supplied && missingBackground(task);
  const first = task.split(/\n/u, 1)[0];
  let delegated = false;
  if (!manual) {
    if (skip2.test(task) || /(?:不用|不要|无需|不必|不需要|别)(?:再|去)?(?:拆(?=[，,。！!]|$)|(?:叫|开|找|用|让|请|派|启用|调用)?(?:别的|其他|多个|多位|多名|多)?\s*(?:助手|帮手|其他人|别人|agents?))|(?:只要|仅需|只写|只用写|只需要|只给我)一[篇封条份段](?:文案|文章|信|邮件|通知|介绍|话术|文字|说明)/iu.test(task)) return direct;
    const lead = first.split(/[：:]/u, 1)[0];
    if (lead.length < 65 && lead.length < task.length && (/(?:翻译|润色|改写|总结|校对|缩短|提炼)(?:下面|以下|下文|这段|这句).{0,8}$/u.test(lead) || /(?:这|下|以[下后]|原)[一句段条些面边]{0,3}(?:的)?(?:话|句子|内容|文字|原文|段落)?.{0,6}(?:改好|改写|润色|翻译|翻成|译成|改成|改得|优化|缩短|总结)/u.test(lead) || /^(?:please\s+)?(?:translate|rewrite|summari[sz]e|paraphrase|quote)\b/iu.test(lead))) return direct;
    const linked = linkedRequests(task);
    if (!linked && !background2) {
      if (/(?:怎么|怎样|如何)(?:给.{1,6})?(?:安排|做|进行|协调)?分工/u.test(first)) return direct;
      if (/^(?:(?:请问|想知道|我想问|请教一下|想了解)[，, ]*)?(?:我|我们|自己|大家)(?:该|应该|要|能)?(?:怎么|如何|怎样)|^(?:please\s+)?(?:explain|how (?:can|do|should|would) (?:i|we|one|people))\b/iu.test(first)) return direct;
      if (/^(?:(?:请你?|帮我|麻烦你?|给我)\s*){0,3}(?:翻译[：:]|解释|什么是|为什么|如何|怎么|怎样|请问什么|我想知道|举例|示例|假如|如果是|这句话|说说什么|定义|聊聊|请教一下|(?:修改|改写|润色|总结|缩短|扩写|校对|提炼)(?:下面|以下|这段话|这句话|这段文字|这段内容|这封信|下文|如下).{0,10}[：:])/u.test(first)) return direct;
      if (/(?:这样|这么).{0,5}(?:合理|正常|可行|合适|对[吗不]|靠谱吗)|是(?:什么|啥)意思|有(?:什么|啥|哪些)(?:区别|不同|联系)|怎么理解|(?:讲讲|说说|解释).{0,12}(?:为什么|为啥|怎么|如何)/u.test(first)) return direct;
    }
    delegated = linked || delegation.some((re) => re.test(task)) && !/(?:不用|不要|不必|无需|别).{0,10}(?:人|团队|同事|小组|助手)/u.test(task);
  }
  const handoff = delegated && /(?:查|收集|准备|整理|找|写).{0,10}(?:资料|材料|数据|研究|初稿).{0,25}(?:再|另一|然后)/u.test(task) || /(?:再|然后|之后)(?:根据|按|用|照着)(?:这些|刚才的|前面的|上一步)/u.test(task) && requestedObject(first.split(/[，,。；;]/u, 1)[0]);
  if (!supplied && !handoff) {
    if (delegated && /(?:这件事|那件事)/u.test(task) && !/[，,；;：:]/u.test(task)) return clarify("要办的是哪件事？写下具体目标就可以。");
    const describesTool = toolRequest.test(first.split(/[，,。；;！？!?]/u, 1)[0]);
    const question = background2 || !describesTool && missingInput(task);
    if (question) return clarify(question);
  }
  if (delegated) return suggest;
  const politeRequest = /[？?]/u.test(first) && first.split(/[，,。！!？?；;]/u, 40).some((part) => /^(?:你|请)?(?:能|可以)/u.test(part) && requestedObject(part));
  if (!manual && !politeRequest && /(?:分工|协作|小组|团队|功能)(?:这个功能)?(?:怎么用|如何用|在哪|是干嘛|是什么|什么意思|有什么用|是怎么|要收费)|会不会|[吗么][？?]/u.test(first) && !/(?:能不能|可以|能否|能).{0,10}(?:帮|给|为)|(?:帮我|给我|请).{1,80}(?:可以|好|行)吗[？?]/u.test(first)) return direct;
  if (manual || explicit.some((re) => re.test(task))) return suggest;
  if (singleForm(task)) return direct;
  if (!politeRequest && /[？?]/u.test(first) && !/(?:帮我|给我|能否|可不可以|可以帮|能不能|再|并|最后|然后|请|顺便|[。！!，,]还有(?:啥|哪些|什么)|^(?:can|could|would|will) you\b)/iu.test(first)) return direct;
  return composite(task) || hasOutputList(task) ? suggest : direct;
}

// Submission.js
var handlers = /* @__PURE__ */ new WeakMap();
function bindStudioSend(transport, handler) {
  handlers.set(transport, handler);
  return () => {
    if (handlers.get(transport) === handler) handlers.delete(transport);
  };
}
function studioBeforeSend(transport, draft) {
  return handlers.get(transport)?.(draft) ?? null;
}
function studioCanAsk(transport) {
  return handlers.has(transport);
}
var describe = (e) => String(e?.message || e).replace(/^Error invoking remote method .*?: Error: /, "");
var directId = () => Date.now() + "-57ad10d1ec70" + crypto.randomUUID().replaceAll("-", "").slice(-20);
function sameAssistant({ harnessSwitch: sw }) {
  return !sw || !sw.pendingSwitch && !sw.queuedSwitch && !sw.switching && [sw.activeAgent, sw.selectedAgent, sw.targetSelection?.agent].every((a) => a == null || a === "studio-local");
}
var canSuggest = (info2, opted = false) => info2.active && (info2.simple || opted && info2.workspaceManual) && !info2.busy && sameAssistant(info2.transport) && !info2.model?.startsWith("team-") && info2.model !== "studio-team" && !info2.model?.startsWith("read-") && !!info2.ctx?.token;
var canceled = () => Promise.resolve(null);
function snapshot(info2) {
  const editor = info2.composerRef.current;
  const value = editor?.studioDraft?.();
  if (!value?.input || !value.record || value.sessionId !== info2.ctx?.id || value.workspace !== info2.transport.worktreeId || value.goal || value.pending || value.record.targetSelection || value.input.value !== value.record.text) return null;
  return {
    text: value.record.text,
    record: value.record,
    images: !!(value.images || value.record.images?.length),
    staged: value.staged,
    reply: value.reply,
    key: JSON.stringify([
      value.workspace,
      value.record.text,
      value.record.document,
      value.record.pastedTextFiles,
      value.record.images,
      value.record.owner,
      value.reply,
      value.replyId,
      value.staged,
      value.images
    ])
  };
}
function intentFor(record) {
  const paths = /* @__PURE__ */ new Set();
  const intent = record.text.replace(/\[[^\]\n]*\]\(orca-(?:paste|image):[^)]*\)/gu, " ").replace(/@"(?:\\"|[^"])*"|@'[^']*'|@[^\s]+/gu, (token2, offset, source) => {
    if (offset > 0 && /[\w.+-]/u.test(source[offset - 1]) && /^@[\w.-]+\.\w+/u.test(token2)) return token2;
    const name = token2[1] === '"' ? token2.slice(2, -1).replace(/\\"/gu, '"') : token2[1] === "'" ? token2.slice(2, -1) : token2.slice(1);
    paths.add(name);
    return " ";
  }).trim();
  for (const [id, file] of Object.entries(record.pastedTextFiles || {})) {
    if (record.text.includes("(orca-paste:" + id + ")")) paths.add(file);
  }
  return { intent, references: [...paths] };
}
var other = Object.freeze({ kind: "other" });
var empty = Object.freeze({ kind: "empty" });
function nextSend(state, sessionId, mode) {
  const value = state?.input?.value, record = state?.record;
  if (typeof value !== "string" || value.length > 4096 || value !== record?.text || state.sessionId !== sessionId || state.goal || state.pending || state.images || state.reply || state.staged || record.targetSelection || record.images?.length || Object.keys(record.pastedTextFiles || {}).length) return other;
  const text = value.trim();
  if (!text) return empty;
  if (dedicatedRequest(text) || /\]\((?:orca-paste|orca-image|bot|bot-chat):/iu.test(text)) return other;
  const { intent, references: references2 } = intentFor(record);
  if (references2.length) return other;
  const route = classifyTask(intent, { mode });
  if (route.kind === "clarify") return { kind: route.kind, detail: route.question };
  if (route.kind !== "suggest") return route;
  const { steps } = instantPlan(intent);
  return { kind: "suggest", count: steps.length, detail: steps.map((step) => step.name).join(" → ") };
}
function createGate(current, render) {
  let pending = null, next = null, view2 = null;
  function show(value) {
    view2 = value;
    render(value);
  }
  function focus() {
    requestAnimationFrame(() => {
      if (current()?.active) current().composerRef.current?.focus({ caretAtEnd: true });
    });
  }
  function matches(item) {
    if (!item || item !== pending) return false;
    try {
      const now = current();
      now.verifyChat();
      return canSuggest(now, item.manual) && now.simple === item.simple && now.ctx.token === item.token && now.model === item.model && now.transport.sessionId === item.session && now.transport.worktreeId === item.workspace && !now.composerRef.current?.isComposing?.() && snapshot(now)?.key === item.key;
    } catch {
      return false;
    }
  }
  function quiet(item, action4, data) {
    try {
      Promise.resolve(item.call(action4, data)).catch(() => {
      });
    } catch {
    }
  }
  function stopGeneration(item) {
    if (!item?.request) return;
    quiet(item, "cancelPlan", { requestId: item.request });
    item.request = null;
  }
  function cancel(restore2 = true, unmount = false) {
    const item = pending;
    next = null;
    pending = null;
    if (item) {
      stopGeneration(item);
      if (item.receipt && !item.handed) quiet(item, "revokePlan", { id: item.receipt });
      clearTimeout(item.timer);
      item.resolve(null);
    }
    if (!unmount) show(null);
    if (restore2) focus();
  }
  function check2() {
    if (pending && !pending.handed && !matches(pending)) {
      const now = current();
      cancel(false);
      if (now.active && now.simple && !now.busy) now.notice("需求、材料或模型已变更。请重新发送以核对分工。");
    }
    if (next && (!canSuggest(current(), true) || current().ctx?.token !== next.token || current().simple !== next.simple)) cancel(false);
  }
  function patch(change) {
    if (!view2) return;
    const adjusted = view2.adjusted || view2.phase === "ready" && ("steps" in change || "requirement" in change);
    show({ ...view2, ...change, adjusted });
  }
  async function useSaved(item, retry = false) {
    if (!matches(item)) return check2();
    let resolved = item.model && item.model !== "auto" ? item.model : current().automatic;
    if (!resolved && retry) {
      show({ phase: "planning", checking: true });
      try {
        resolved = await current().refreshModel?.();
      } catch {
      }
      if (!matches(item)) return check2();
    }
    if (!resolved) return show({ phase: "error", error: "请先连接本机模型，再使用已保存的分工。" });
    show({
      phase: "ready",
      outcome: item.preset.title,
      reason: "沿用保存的职责，按本次需求重新完成。",
      resolved,
      preset: true,
      steps: item.preset.steps,
      requirement: "",
      editing: false,
      files: item.files
    });
  }
  function preview(item) {
    const resolved = item.model && item.model !== "auto" ? item.model : current().automatic;
    item.initial = {
      phase: "ready",
      ...instantPlan(item.intent),
      resolved,
      instant: true,
      editing: false,
      files: item.files,
      requirement: "",
      canRefine: item.intent.length <= 12e3
    };
    show(item.initial);
  }
  function restore() {
    const item = pending;
    if (!item?.initial || item.locked || item.handed || !matches(item)) return;
    stopGeneration(item);
    show(item.initial);
  }
  async function reconnect() {
    const item = pending;
    if (!matches(item) || item.locked || view2?.phase !== "ready" || view2.resolved) return;
    item.locked = true;
    patch({ checking: true, error: "" });
    let resolved;
    try {
      resolved = await current().refreshModel?.();
    } catch {
    }
    if (item !== pending) return;
    item.locked = false;
    if (!matches(item)) return check2();
    if (resolved) item.initial = { ...item.initial, resolved };
    patch({ checking: false, resolved, error: resolved ? "" : "尚未连接本机模型。可以继续调整分工，稍后再执行。" });
  }
  async function generate(item) {
    if (!matches(item)) return check2();
    if (item.locked || item.handed || item.request || view2?.editing || view2?.adjusted || !item.initial?.canRefine) return;
    stopGeneration(item);
    const requestId = crypto.randomUUID();
    item.request = requestId;
    show({ phase: "planning", refining: true, started: Date.now() });
    try {
      const result = await item.call("plan", { text: item.intent, model: item.model || "auto", requestId });
      if (item !== pending || item.request !== requestId) return;
      if (!matches(item)) return check2();
      if (item.initial.resolved && item.initial.resolved !== result.resolved)
        throw Error("本机模型已变化。取消后重新提交需求即可查看新分工。");
      if (result.question) show({ phase: "clarify", refined: true, question: result.question });
      else if (result.single) show({ phase: "single", refined: true, question: result.single });
      else show({ phase: "ready", ...result, refined: true, requirement: "", editing: false, files: item.files });
    } catch (error) {
      if (item === pending && item.request === requestId) show({ phase: "error", refined: true, error: describe(error) });
    } finally {
      if (item.request === requestId) item.request = null;
    }
  }
  function handoff(item, id) {
    clearTimeout(item.timer);
    item.handed = true;
    show({ phase: "sending" });
    let finished = false;
    item.resolve({
      id,
      valid: () => {
        if (finished || !matches(item)) return false;
        if (item.receipt) quiet(item, "admitPlan", { id });
        return true;
      },
      settled(accepted) {
        if (finished) return;
        finished = true;
        if (!accepted && item.receipt) quiet(item, "revokePlan", { id });
        if (item !== pending) return;
        pending = null;
        show(null);
        if (!accepted && current().active) current().notice("没有发出本次请求，原需求仍在输入框里。");
      }
    });
  }
  async function submit(direct2 = false) {
    const item = pending;
    if (!item || item.handed || item.locked) return;
    if (!matches(item)) return check2();
    if (!direct2 && (view2.phase !== "ready" || !view2.resolved)) return;
    item.locked = true;
    stopGeneration(item);
    if (direct2 || view2.steps.length === 1) return handoff(item, directId());
    patch({ submitting: true, error: "" });
    try {
      const id = await item.call("confirmPlan", {
        text: item.text,
        model: item.model || "auto",
        resolved: view2.resolved,
        workspace: item.workspace,
        steps: view2.steps,
        requirement: view2.requirement.trim(),
        references: item.references,
        draftAt: item.draftAt
      });
      if (!matches(item)) {
        quiet(item, "revokePlan", { id });
        return check2();
      }
      if (!/^\d{13}-57ad10c0ffee[0-9a-f]{20}$/.test(id)) throw Error("未能核对分工，请重试。");
      item.receipt = id;
      handoff(item, id);
    } catch (error) {
      item.locked = false;
      if (item === pending) {
        const message = describe(error);
        const sourceError = /附件|文件|项目已变化|模型已切换/.test(message);
        patch({ submitting: false, editing: !sourceError, sourceError, error: message });
      }
    }
  }
  function before({ text, raw, images, reply }) {
    if (pending) return canceled();
    const info2 = current();
    if (!canSuggest(info2, !!next)) return next ? canceled() : null;
    const active = next;
    if (active && (active.token !== info2.ctx.token || active.simple !== info2.simple)) {
      cancel(false);
      return canceled();
    }
    if (active) {
      next = null;
      show(null);
    }
    if (info2.composerRef.current?.isComposing?.()) return canceled();
    const snap = snapshot(info2);
    if (!snap || snap.text !== raw) {
      if (!active) return null;
      info2.notice("请等输入和材料就绪，再点「帮我分工」。");
      return canceled();
    }
    if (!raw.trim() || dedicatedRequest(raw.trim()) || snap.images || images || snap.staged || /\]\((?:bot|bot-chat):/iu.test(text)) {
      if (!active) return null;
      info2.notice("请在普通文字对话中分工。命令、切换助手和图片仍可按原方式发送。");
      return canceled();
    }
    const { intent, references: references2 } = intentFor(snap.record);
    const files = references2.length > 0;
    const item = {
      text,
      intent,
      manual: !!active,
      simple: info2.simple,
      key: snap.key,
      model: info2.model,
      workspace: info2.transport.worktreeId,
      files,
      references: references2,
      draftAt: snap.record.savedAt,
      call: info2.call,
      session: info2.ctx.id,
      token: info2.ctx.token
    };
    const route = classifyTask(intent, {
      manual: !!active,
      mode: info2.mode,
      hasFiles: files,
      hasContext: !!reply || snap.reply || info2.messages.some((m) => m.role === "assistant")
    });
    if (route.kind === "direct" && !active && info2.mode !== "direct") return null;
    const answer = new Promise((resolve) => {
      item.resolve = resolve;
    });
    pending = item;
    item.timer = setTimeout(() => {
      if (item === pending && !item.handed) {
        cancel(false);
        current().notice("分工等待时间已到，原需求仍在输入框里。");
      }
    }, 15 * 60 * 1e3);
    if (!active && info2.mode === "direct") handoff(item, directId());
    else if (!intent || route.kind === "clarify") show({ phase: "clarify", question: route.question || "希望怎样处理这些材料？" });
    else if (active?.preset) {
      item.preset = active.preset;
      void useSaved(item);
    } else if (route.kind === "direct") {
      show({ phase: "single", question: "这项操作有专用入口。可以返回编辑，或直接发送原文。" });
    } else preview(item);
    return answer;
  }
  function manual(preset) {
    if (pending) return;
    const info2 = current(), editor = info2.composerRef.current;
    if (!canSuggest(info2, true)) return info2.notice("请在空闲的本机单聊里使用分工。");
    if (editor?.isComposing?.()) return info2.notice("请先完成输入法选字。");
    const snap = snapshot(info2);
    if (!snap) return info2.notice("请先等输入框就绪。");
    if (dedicatedRequest(snap.text.trim())) return info2.notice("当前是专用命令。用普通文字写下需求，就可以帮你分工。");
    next = { token: info2.ctx.token, preset, simple: info2.simple };
    if (!snap.text.trim()) {
      show({ phase: "armed", preset: preset?.title });
      return focus();
    }
    if (!editor.studioSubmit?.() || next) {
      next = null;
      show(null);
      info2.notice("请等当前输入和材料就绪，再点「帮我分工」。");
    }
  }
  const previewIntent = () => pending && !pending.handed && matches(pending) ? pending.intent : "";
  return {
    before,
    manual,
    cancel,
    submit,
    check: check2,
    patch,
    restore,
    reconnect,
    previewIntent,
    refine: () => generate(pending),
    retry: () => pending?.preset ? useSaved(pending, true) : generate(pending),
    show: (value) => {
      if (!pending) {
        next = null;
        show(value);
      }
    },
    focus
  };
}

// Proposal.jsx
var purposes = [
  [/预算|成本|财务|核算|费用|报价|会计/, "预算核算", "依照本次限制逐项估算，列出合计和未确定的费用"],
  [/安全|风险|应急/, "风险评估", "检查风险和遗漏，列出预防措施和替代方案"],
  [/测评|小测|试题|考试|考核/, "测评设计", "围绕本次目标设计自测题和检查标准"],
  [/教练|授课|教学|学习|课程/, "学习规划", "梳理学习目标，安排练习和阶段任务"],
  [/文案|撰稿|广播|写作|宣传|编辑/, "文案编辑", "根据已确认的信息写成适合目标读者的文字"],
  [/研究|调研|调查|资料/, "资料分析", "梳理现有材料，区分已知事实和待核实内容"],
  [/校对|审阅|核查|复核|审核|评审|校验|测试/, "独立复核", "按照原始需求核对内容，标出问题并给出修正建议"],
  [/活动|策划|排期|流程|路线|规划/, "流程策划", "明确目标和限制，排出可操作的流程和资源需求"],
  [/设计|视觉|创意|构思/, "方案设计", "围绕任务提出可选设计，说明取舍"],
  [/汇总|总编|整合|统筹/, "成果整合", "检查各部分是否一致，并整理成可用的成果"]
];
var subjects = [
  "产品 项目 技术 工程 建筑 工业 交互 空间 平面 创意 视觉 信息 数据 软件 硬件 系统 安全 测试 开发 前端 后端 质量",
  "内容 活动 课程 试题 测评 学习 教学 语言 文案 文字 市场 品牌 运营 预算 费用 成本 财务 采购 物资 物流 设备 场地 现场 器材",
  "行程 旅行 路线 进度 流程 时间 方案 任务 需求 策略 风险 材料 资料 研究 科学 物理 声学 水下 光学 环境 生态 机械 电子 电气",
  "视频 音频 摄影 音乐 动画 图形 设计 创作 剧本 独立 综合 最终"
].join(" ").replaceAll(" ", "|");
var profession = new RegExp("^(?:" + subjects + "){0,3}(?:工程师|分析师|师|专员|顾问|教练|译员|核算|编导|设计|编辑|研究员|分析员|统筹|策划|复核|评审|规划|审核|校对|总编|领队|撰稿|设计师|规划师|核算员|分析|评估)$", "u");
var genericDuty = new RegExp("^(?:估算|推算|核算|核对|制定|拟定|设计|梳理|归纳|编写|撰写|安排|分析|验证|检查|评估|拟合|测量|整理|提炼|审阅|比较|校对|模拟|测试|汇总|计算|策划|规划|校验|调试)(?:" + subjects + "|混响|响应|运行|交付|关键|相关|潜在|总体|主要|可用|备选|实施|执行|验收|使用|培训|维护|制作|总计|总){0,3}(?:时间|成本|参数|风险|预算|范围|费用|需求|流程|步骤|指标|方法|结构|规则|条件|策略|方案|标准|取舍|内容|要点|结果|安排|练习|材料|意见|顺序|数据|结论|通知|文案|问题|计划|清单|功能|日程|进度|场次)$", "u");
function portableSteps(steps) {
  const used = /* @__PURE__ */ new Set();
  return steps.map((s, i) => {
    const last = i === steps.length - 1;
    const purpose = purposes.find(([re]) => re.test(s.name)) || purposes.find(([re]) => re.test(s.role));
    let [, name, role] = purpose || [null, ...last ? ["成果整合", "核对目标和限制"] : i === 0 ? ["需求分析", "确定目标、可用信息和约束，形成第一版方案"] : ["方案完善", "补足细节，提出可执行的改进方案"]];
    const builtin = reusableJob(s.name, s.role);
    if (builtin) {
      name = builtin.name;
      role = builtin.role;
    } else if (profession.test(s.name)) name = s.name;
    if (genericDuty.test(s.role)) role = s.role;
    if (used.has(name)) {
      const base = name.replace(/(?:（[2-4]）|[2-4])$/, "");
      for (let n = 2; used.has(name); n++) name = base + "（" + n + "）";
    }
    used.add(name);
    if (last && !/整合|汇总/.test(role)) role += "，汇总并交付完整成果";
    return { name, role };
  });
}
var problem = (e) => String(e?.message || e).replace(/^Error invoking remote method .*?: Error: /, "");
function createProposal(React) {
  const { useState, useRef, useEffect, useLayoutEffect } = React;
  function useProposal(props) {
    const [view2, setView] = useState(null), [mode, setMode] = useState("auto"), [simple, setSimple] = useState(false);
    const [library, setLibrary] = useState([]), info2 = useRef(), origin = useRef();
    const libraryOwner = useRef(null);
    const allowManual = props.model !== "studio-team" && !props.model?.startsWith("team-") && !props.model?.startsWith("read-");
    const canPreserve = !!(props.active && props.ctx?.token && allowManual && !props.busy && !view2);
    info2.current = { ...props, mode, simple, canPreserve, workspaceManual: true };
    const [gate] = useState(() => createGate(() => info2.current, setView));
    const { bar, active, busy, working, ctx, transport } = props;
    useLayoutEffect(() => {
      const frame = bar.current?.closest(".app-shell-frame");
      if (!frame) return;
      const update = () => setSimple(frame.hasAttribute("data-studio-focus"));
      update();
      const observer = new MutationObserver(update);
      observer.observe(frame, { attributes: true, attributeFilter: ["data-studio-focus"] });
      return () => observer.disconnect();
    }, [bar, active, ctx?.token]);
    useLayoutEffect(() => bindStudioSend(transport, gate.before), [transport, gate]);
    useLayoutEffect(() => () => gate.cancel(false, true), [gate]);
    useLayoutEffect(() => {
      gate.check();
    });
    useEffect(() => {
      if (!view2 || !active || view2.phase === "saving" || view2.phase === "library") return;
      const timer = setInterval(gate.check, 180);
      const onInput = (event) => {
        if (event.target.closest?.("[data-native-chat-prompt-editor]")) gate.check();
      };
      const parent = bar.current?.closest(".studio-composer-scope");
      parent?.addEventListener("input", onInput);
      return () => {
        clearInterval(timer);
        parent?.removeEventListener("input", onInput);
      };
    }, [active, view2?.phase, gate]);
    const phase = view2?.phase;
    useEffect(() => {
      if (!active || !ctx) return;
      const status = working || phase === "sending" ? "进行中" : phase === "planning" ? "准备分工" : phase === "ready" ? "等你确认" : phase === "clarify" ? "待补充" : "";
      if (!status) return;
      const change = (label2) => window.dispatchEvent(new window.CustomEvent("studio-plan-state", {
        detail: { id: ctx.id, label: label2, ...label2 && view2 && label2 !== "进行中" ? {
          workspaceId: transport.worktreeId,
          profileKey: ctx.profileKey,
          title: view2.outcome,
          question: view2.question,
          intent: gate.previewIntent(),
          steps: view2.steps?.map(({ name, role }) => ({ name, role }))
        } : {} }
      }));
      const refresh = () => change(status);
      refresh();
      window.addEventListener("studio-check-plan", refresh);
      return () => {
        window.removeEventListener("studio-check-plan", refresh);
        change("");
      };
    }, [active, ctx?.id, phase, simple, working, view2?.steps, view2?.question, view2?.outcome, ctx?.profileKey, transport?.worktreeId]);
    useEffect(() => {
      if (!active || !view2) return;
      const key3 = (e) => {
        if (e.defaultPrevented || e.isComposing || e.keyCode === 229 || document.querySelector("dialog[open],.tb-root") || e.target.closest?.(".local-pop,[role=listbox],[role=menu]") || info2.current.composerRef.current?.isComposing?.() || e.target.closest?.("[data-native-chat-root]")?.querySelector("[role=listbox],.local-strip [aria-expanded=true]")) return;
        if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key === "Enter" && !e.repeat) {
          if (view2.phase === "ready" && !view2.editing && view2.steps?.length > 1 && view2.resolved && !view2.sourceError && !view2.submitting && view2.steps.every((r) => r.name.trim() && r.role.trim()) && !e.target.closest?.("input,textarea,select,[contenteditable=true]")) {
            e.preventDefault();
            e.stopPropagation();
            gate.submit();
          }
          return;
        }
        if (e.key !== "Escape" || view2.phase === "sending" || view2.submitting) return;
        e.preventDefault();
        e.stopPropagation();
        if (view2.phase === "ready" && view2.editing && view2.steps?.every((r) => r.name.trim() && r.role.trim())) {
          gate.patch({ editing: false, error: "" });
          return;
        }
        gate.cancel();
      };
      window.addEventListener("keydown", key3, true);
      return () => window.removeEventListener("keydown", key3, true);
    }, [active, simple, view2]);
    useEffect(() => {
      if (!active || !ctx) return;
      let live = true;
      const refresh = () => props.call("planLibrary", { type: "list" }).then((rows) => {
        if (live) setLibrary(rows || []);
      }, () => {
        if (live) setLibrary([]);
      });
      refresh();
      const preserve = (e) => {
        if (e.defaultPrevented || !info2.current.canPreserve || info2.current.ctx?.token !== ctx.token || e.target.closest?.("[data-native-chat-root]") !== pane || !Array.isArray(e.detail?.steps) || e.detail.steps.length < 2 || e.detail.steps.length > 4) return;
        e.preventDefault();
        const steps = portableSteps(e.detail.steps);
        origin.current = e.target;
        libraryOwner.current = ctx.token;
        gate.show({ phase: "saving", title: steps.map((s) => s.name).join(" · ").slice(0, 48), steps, editing: true });
      };
      const pane = bar.current?.closest("[data-native-chat-root]");
      pane?.addEventListener("studio-preserve-plan", preserve);
      window.addEventListener("studio-library-change", refresh);
      return () => {
        live = false;
        pane?.removeEventListener("studio-preserve-plan", preserve);
        window.removeEventListener("studio-library-change", refresh);
      };
    }, [active, simple, ctx?.token, gate]);
    useLayoutEffect(() => {
      if ((phase === "saving" || phase === "library") && (!active || !allowManual || !ctx?.token || libraryOwner.current !== ctx.token)) gate.cancel(false);
    }, [active, allowManual, ctx?.token, phase, gate]);
    async function updateLibrary(data) {
      if (!ctx || !active || view2?.submitting) return;
      gate.patch({ submitting: true, error: "" });
      try {
        const rows = await props.call("planLibrary", data);
        if (info2.current.ctx?.token !== ctx.token || !info2.current.active) return;
        setLibrary(rows);
        window.dispatchEvent(new window.Event("studio-library-change"));
        if (data.type === "save") {
          gate.cancel(false);
          props.notice(info2.current.simple ? "分工已保存。在「" + (mode === "direct" ? "直接回答" : "自动判断") + "」里可再次使用。" : "分工已保存。下次打开「分工协作」即可使用。");
          const source = origin.current;
          requestAnimationFrame(() => {
            if (source?.isConnected && info2.current.canPreserve && info2.current.ctx?.token === ctx.token)
              source.focus({ preventScroll: true });
          });
        } else gate.patch({ removing: null, submitting: false });
      } catch (e) {
        if (info2.current.ctx?.token === ctx.token) gate.patch({ error: problem(e), submitting: false });
      }
    }
    return {
      view: view2,
      simple,
      canPlan: simple && allowManual,
      allowManual,
      canPreserve,
      mode,
      library,
      active,
      busy,
      connect: props.connect,
      ...gate,
      save: () => updateLibrary({ type: "save", title: view2.title, steps: view2.steps }),
      remove: (id) => updateLibrary({ type: "delete", id }),
      openLibrary: () => {
        libraryOwner.current = ctx?.token;
        gate.show({ phase: "library" });
      },
      selectMode(value) {
        gate.cancel(false);
        setMode(value);
        gate.focus();
      }
    };
  }
  function SymbolIcon({ name, size = 16 }) {
    const path = {
      people: "M5 19v-1a6 6 0 0 1 12 0v1M15 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M18 4a3.5 3.5 0 0 1 0 6.4M19 13q3 1 3 5",
      up: "M12 20V5m-6 6 6-6 6 6",
      down: "M12 4v15m-6-6 6 6 6-6",
      close: "m6 6 12 12M18 6 6 18",
      add: "M5 12h14M12 5v14",
      addFile: "M18 13v5m-2.5-2.5h5M10 4v6H4m16 0V7l-3-4H9L4 8v12h8",
      edit: "m14 6 4 4M5 15 16 4a2.8 2.8 0 0 1 4 4L9 19l-5 1z",
      go: "M5 12h14m-6-6 6 6-6 6",
      book: "M5 4a2 2 0 0 1 2-2h12v20l-7-5-7 5z",
      wait: "M21 12a9 9 0 1 1-9-9",
      help: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9 9a3 3 0 1 1 4 3q-1 .6-1 2m0 3h.01"
    };
    return /* @__PURE__ */ React.createElement(
      "svg",
      {
        width: size,
        height: size,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: "1.7",
        strokeLinecap: "round",
        strokeLinejoin: "round",
        "aria-hidden": "true"
      },
      /* @__PURE__ */ React.createElement("path", { d: path[name] || path.people })
    );
  }
  function Editor({ flow, save }) {
    const { view: { steps, requirement, title }, patch } = flow;
    const revise = (index, change) => patch({ steps: steps.map((s, i) => i === index ? { ...s, ...change } : s), error: "" });
    function move(index, by) {
      const next = steps.slice();
      next.splice(index + by, 0, ...next.splice(index, 1));
      patch({ steps: next, error: "" });
      requestAnimationFrame(() => document.querySelector('.sp-card [aria-label="第 ' + (index + by + 1) + ' 步角色"]')?.focus());
    }
    return /* @__PURE__ */ React.createElement("div", { className: "sp-editor" }, save && /* @__PURE__ */ React.createElement("label", null, "分工名称", /* @__PURE__ */ React.createElement("input", { value: title, maxLength: 48, onChange: (e) => patch({ title: e.target.value, error: "" }) })), steps.map(({ name, role }, i) => /* @__PURE__ */ React.createElement("div", { className: "sp-edit-row", key: i }, /* @__PURE__ */ React.createElement("span", { className: "sp-number" }, i + 1), /* @__PURE__ */ React.createElement("input", { "aria-label": "第 " + (i + 1) + " 步角色", maxLength: 24, placeholder: "谁来做", value: name, onChange: (e) => revise(i, { name: e.target.value }) }), /* @__PURE__ */ React.createElement("div", { className: "sp-row-actions" }, ["up", "down", "close"].map((key3, k) => /* @__PURE__ */ React.createElement(
      "button",
      {
        key: key3,
        type: "button",
        "aria-label": ["上移", "下移", "删除"][k] + "第 " + (i + 1) + " 步",
        disabled: k === 0 ? i === 0 : k === 1 ? i === steps.length - 1 : steps.length <= (save ? 2 : 1),
        onClick: () => k === 2 ? patch({ steps: steps.filter((_, n) => n !== i), error: "" }) : move(i, k === 0 ? -1 : 1)
      },
      /* @__PURE__ */ React.createElement(SymbolIcon, { name: key3 })
    ))), /* @__PURE__ */ React.createElement(
      "textarea",
      {
        "aria-label": "第 " + (i + 1) + " 步职责",
        placeholder: "这一步要交付什么",
        maxLength: 240,
        rows: 2,
        value: role,
        onChange: (e) => revise(i, { role: e.target.value.replace(/[\r\n]+/g, " ") })
      }
    ))), steps.length < 4 && /* @__PURE__ */ React.createElement("button", { className: "sp-text", type: "button", onClick: () => {
      patch({ steps: [...steps, { name: "", role: "" }], error: "" });
      requestAnimationFrame(() => document.querySelector('.sp-card [aria-label="第 ' + (steps.length + 1) + ' 步角色"]')?.focus());
    } }, /* @__PURE__ */ React.createElement(SymbolIcon, { name: "add" }), "增加一步"), !save && steps.length > 1 && /* @__PURE__ */ React.createElement("label", null, "补充总要求 ", /* @__PURE__ */ React.createElement("small", null, "仅限这次"), /* @__PURE__ */ React.createElement(
      "textarea",
      {
        "aria-label": "补充总要求",
        maxLength: 500,
        rows: 2,
        value: requirement,
        placeholder: "例如，给第一次接触这个话题的人看",
        onChange: (e) => patch({ requirement: e.target.value.replace(/[\r\n]+/g, " ") })
      }
    )));
  }
  function Proposal({ flow, memoryActive = false, openTeams }) {
    const { view: v, patch, cancel, submit } = flow;
    const title = useRef(), scroll = useRef();
    const stepId = React.useId();
    function showDuty(index) {
      const pane = scroll.current;
      const row = pane?.querySelector(".sp-steps")?.children[index];
      if (!row) return;
      row.focus({ preventScroll: true });
      pane.scrollTop += row.getBoundingClientRect().top - pane.getBoundingClientRect().top - 10;
    }
    const phase = v?.phase;
    const [slow, setSlow] = useState(false);
    useEffect(() => {
      setSlow(false);
      if (phase === "planning") {
        const timer = setTimeout(() => setSlow(true), 9e3);
        return () => clearTimeout(timer);
      }
    }, [phase]);
    useLayoutEffect(() => {
      if (!title.current) return;
      if (scroll.current) scroll.current.scrollTop = 0;
      if (phase !== "armed" && phase !== "sending") title.current.focus({ preventScroll: true });
    }, [phase, v?.editing, v?.error]);
    if (!v || !flow.active) return null;
    if (phase === "armed") return /* @__PURE__ */ React.createElement("section", { className: "sp-inline", role: "status" }, /* @__PURE__ */ React.createElement(SymbolIcon, { name: "people" }), /* @__PURE__ */ React.createElement("span", null, v.preset ? "使用「" + v.preset + "」。" : "", "写下想完成的事，发送后先看分工。"), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => cancel() }, "取消"));
    const ready = phase === "ready", save = phase === "saving", list = phase === "library";
    const single = ready && v.steps.length === 1;
    const offline = ready && !v.resolved;
    const waiting = phase === "sending" || v.submitting || v.checking;
    const lowMemory = phase === "error" && v.error?.includes("内存不足");
    const settingsFirst = lowMemory && !memoryActive;
    const connection = /* @__PURE__ */ React.createElement("button", { type: "button", className: settingsFirst ? "sp-primary" : "", onClick: () => {
      cancel(false);
      flow.connect?.();
    } }, lowMemory ? "模型与权限" : "连接帮助");
    const usable = !(ready || save) || single || v.steps.every((row) => row.name.trim() && row.role.trim()) && (!save || v.title.trim());
    const heading2 = ready ? v.editing ? "调整分工" : v.adjusted ? "调整后的分工" : v.preset ? "复用「" + v.outcome + "」" : "你会得到" + v.outcome.replace(/^你(?:将|会)?得到[：:\s]*/u, "") : {
      planning: v.checking ? "正在检查本机连接" : "本机模型正在细化分工",
      sending: "正在提交本次需求",
      error: "暂时没有生成分工",
      single: "这件事可以直接回答",
      clarify: v.question,
      saving: "保存为通用分工",
      library: "已保存的分工"
    }[phase];
    const label2 = save ? "保存分工" : list ? "已保存的分工" : ready ? "建议分工" : "本次需求";
    return /* @__PURE__ */ React.createElement(
      "section",
      {
        className: "sp-card",
        "data-phase": phase,
        "data-review": !save && !list || void 0,
        "aria-label": label2,
        onKeyDown: (e) => {
          if (e.key !== "Escape") e.stopPropagation();
        }
      },
      /* @__PURE__ */ React.createElement("div", { className: "sp-scroll scrollbar-sleek", ref: scroll }, /* @__PURE__ */ React.createElement("div", { className: "sp-heading", tabIndex: -1, ref: title }, ready && !v.editing && !single && !offline && !v.error && !v.sourceError && /* @__PURE__ */ React.createElement("div", { className: "sp-outline", role: "group", "aria-label": "按顺序查看分工" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("strong", null, v.steps.length, " 步分工"), /* @__PURE__ */ React.createElement("span", null, "点角色看职责")), /* @__PURE__ */ React.createElement("ol", { role: "list" }, v.steps.map((step, i) => /* @__PURE__ */ React.createElement("li", { key: i }, /* @__PURE__ */ React.createElement(
        "button",
        {
          type: "button",
          "aria-controls": stepId + "-" + i,
          disabled: waiting,
          "aria-label": "查看第 " + (i + 1) + " 步「" + step.name + "」的职责",
          onClick: () => showDuty(i)
        },
        step.name
      ))))), /* @__PURE__ */ React.createElement("span", { className: "sp-symbol" + (phase === "planning" || phase === "sending" ? " sp-wait" : "") }, /* @__PURE__ */ React.createElement(SymbolIcon, { name: phase === "planning" || phase === "sending" ? "wait" : save || list ? "book" : ready ? "people" : "help", size: 19 })), /* @__PURE__ */ React.createElement("h3", { "aria-live": "polite" }, heading2)), v.error && /* @__PURE__ */ React.createElement("p", { className: "sp-error", role: "alert" }, lowMemory && memoryActive ? "省内存模式已开启，当前可用内存仍不足。原文已保留，请稍后重试。" : v.error), phase === "planning" && /* @__PURE__ */ React.createElement("p", { role: "status" }, v.checking ? "只检查可用模型，保留你选的分工。" : slow ? "本机模型还在准备建议，可以继续等，也可以直接回答。" : "只用本次需求细化，可能需要几十秒。可以随时用原分工。"), phase === "sending" && /* @__PURE__ */ React.createElement("p", { role: "status" }, "请稍候，正在交给当前聊天。"), v.question && phase !== "clarify" && /* @__PURE__ */ React.createElement("p", null, v.question), ready && !v.editing && /* @__PURE__ */ React.createElement(React.Fragment, null, offline && /* @__PURE__ */ React.createElement("p", { className: "sp-offline", role: "status" }, "本机模型未连接。现在可以先调整分工，连接后再确认。"), !v.adjusted && /* @__PURE__ */ React.createElement("p", { className: "sp-reason" }, v.reason), /* @__PURE__ */ React.createElement("ol", { className: "sp-steps", "aria-label": "建议的执行顺序" }, v.steps.map((step, i) => /* @__PURE__ */ React.createElement("li", { key: i, id: stepId + "-" + i, tabIndex: -1 }, /* @__PURE__ */ React.createElement("span", { className: "sp-number" }, i + 1), /* @__PURE__ */ React.createElement("strong", null, step.name), /* @__PURE__ */ React.createElement("span", null, step.role)))), v.requirement && /* @__PURE__ */ React.createElement("p", { className: "sp-requirement" }, /* @__PURE__ */ React.createElement("strong", null, "补充要求"), "　", v.requirement)), save && /* @__PURE__ */ React.createElement("p", null, "只保存下面的名称和职责，不附带原需求和文件。请核对通用说法，补充需要保留的专业分工。"), v.editing && /* @__PURE__ */ React.createElement("fieldset", { disabled: waiting }, /* @__PURE__ */ React.createElement(Editor, { flow, save })), ready && /* @__PURE__ */ React.createElement("p", { className: "sp-limit" }, single ? "只剩一步，将直接回答原需求。" : /* @__PURE__ */ React.createElement(React.Fragment, null, v.steps.some((s) => s.name === "分配规划员") ? "本机分" : "同一本机模型分", " ", v.steps.length, " 步完成", v.steps.at(-1).name.trim() ? "，由" + v.steps.at(-1).name + "汇总" : "", "。", v.files ? "读取附件和导出文件会另行询问。" : "结果留在聊天里，不会对外发送。")), ready && !v.editing && !v.adjusted && !v.sourceError && (v.instant || v.refined) && /* @__PURE__ */ React.createElement("div", { className: "sp-option" }, /* @__PURE__ */ React.createElement("span", null, v.refined ? "模型细化" : offline ? "离线预览" : "即时分工"), v.refined ? /* @__PURE__ */ React.createElement("button", { type: "button", disabled: waiting, onClick: flow.restore }, "用原分工") : !offline && v.canRefine && /* @__PURE__ */ React.createElement(
        "button",
        {
          type: "button",
          disabled: waiting,
          onClick: flow.refine,
          title: "根据这次的要求再拟一份分工，可能需要几十秒。原分工可以找回。"
        },
        "用模型细化"
      )), list && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("p", null, "选择后会结合当前输入重新确认。不会自动开始或改动固定团队。"), !flow.library.length && /* @__PURE__ */ React.createElement("p", null, "完成一次分工后，在结果旁点「保存分工」，下次就能直接选用。"), openTeams && flow.library.length > 0 && /* @__PURE__ */ React.createElement(
        "button",
        {
          className: "sp-text",
          type: "button",
          disabled: waiting,
          onClick: () => {
            cancel(false);
            openTeams();
          }
        },
        /* @__PURE__ */ React.createElement(SymbolIcon, { name: "people" }),
        "在自定义团队中沿用分工"
      ), flow.library.map((item) => /* @__PURE__ */ React.createElement("div", { key: item.id, className: "sp-saved" }, /* @__PURE__ */ React.createElement("button", { type: "button", className: "sp-pick", onClick: () => {
        cancel(false);
        flow.manual(item);
      } }, /* @__PURE__ */ React.createElement("strong", null, item.title), /* @__PURE__ */ React.createElement("small", null, item.steps.map((x) => x.name).join(" → "))), item.id === v.removing ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("button", { disabled: waiting, type: "button", onClick: () => flow.remove(item.id) }, "确认移除"), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => patch({ removing: null }) }, "保留")) : /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => patch({ removing: item.id }), "aria-label": "移除" + item.title }, "移除"))))),
      phase !== "sending" && /* @__PURE__ */ React.createElement("div", { className: "sp-actions" }, v.sourceError && /* @__PURE__ */ React.createElement("button", { type: "button", className: "sp-primary", onClick: () => cancel() }, "返回编辑"), offline && !v.sourceError && /* @__PURE__ */ React.createElement("button", { type: "button", disabled: waiting, className: "sp-primary", onClick: flow.reconnect }, v.checking ? "正在检查…" : "重新检查连接"), offline && !v.editing && connection, ready && !offline && !single && !v.sourceError && /* @__PURE__ */ React.createElement("button", { type: "button", className: "sp-primary", "data-shortcut": "⌘↵", "aria-keyshortcuts": "Meta+Enter", title: "按此分工开始（⌘↵）", disabled: waiting || !usable, onClick: () => submit() }, v.submitting ? "正在提交…" : "按此分工开始", /* @__PURE__ */ React.createElement(SymbolIcon, { name: "go" })), save && /* @__PURE__ */ React.createElement("button", { type: "button", className: "sp-primary", disabled: waiting || !usable, onClick: flow.save }, "保存分工"), ready && !single && !v.sourceError && /* @__PURE__ */ React.createElement("button", { type: "button", disabled: waiting || v.editing && !usable, onClick: () => patch({ editing: !v.editing, error: "" }) }, !v.editing && /* @__PURE__ */ React.createElement(SymbolIcon, { name: "edit" }), v.editing ? "完成调整" : "调整分工"), phase === "error" && /* @__PURE__ */ React.createElement(React.Fragment, null, settingsFirst && connection, /* @__PURE__ */ React.createElement("button", { type: "button", className: settingsFirst ? "" : "sp-primary", onClick: flow.retry }, "重试"), !settingsFirst && connection), ["single", "clarify"].includes(phase) && /* @__PURE__ */ React.createElement("button", { className: phase === "clarify" ? "sp-primary" : "", type: "button", onClick: () => cancel() }, "继续补充"), (v.refining || v.refined && !ready) && /* @__PURE__ */ React.createElement("button", { type: "button", onClick: flow.restore }, "用原分工"), !save && !list && !offline && !v.sourceError && /* @__PURE__ */ React.createElement(
        "button",
        {
          type: "button",
          disabled: waiting,
          className: single || phase === "single" ? "sp-primary" : "",
          onClick: () => submit(true)
        },
        "直接回答"
      ), !v.sourceError && /* @__PURE__ */ React.createElement("button", { type: "button", disabled: waiting, className: "sp-cancel", onClick: () => cancel() }, list ? "关闭" : "取消"))
    );
  }
  return { useProposal, Proposal, SymbolIcon };
}

// ChatMemory.jsx
var policies = [
  ["auto", "自动调节", "默认。按本机可用内存和模型占用决定加载方式。"],
  ["standard", "原服务", "只使用原来的本机服务。"],
  ["compact", "省内存", "手动保持按需加载，适合持续处理文字。"]
];
function labelFor(info2, working) {
  if (!info2) return "";
  if (info2.active) return info2.failed ? "服务已断开" : "省内存模式";
  if (info2.policy === "standard") return "原服务";
  if (info2.policy !== "auto") return "";
  if (!working) return "自动调节";
  if (info2.adapting) return "正在调节内存";
  return { compact: "按需加载", pressure: "内存紧张", failed: "连接中断" }[info2.route] || "自动调节";
}
function createChatMemoryTools(React) {
  const { useState, useRef, useEffect } = React;
  function useChatMemory({ id, visible, open, blocked, working = false, candidate, call, close, issue }) {
    const [info2, setInfo] = useState(null);
    const [changing, setChanging] = useState(false);
    const [matched, setMatched] = useState(null);
    const serial = useRef(0);
    const current = useRef();
    current.current = { id, open, visible, call };
    useEffect(() => {
      if (!id || !visible) return;
      let valid = true, timer, tries = 0;
      const n = ++serial.current;
      const refresh = async () => {
        try {
          const status = await current.current.call("chatMemory", { type: open ? "check" : "status" });
          if (!valid || n !== serial.current) return;
          setInfo({ id, ...status });
          if (working && !open && status.policy === "auto" && tries++ < 8)
            timer = setTimeout(refresh, tries < 4 ? 500 : 1500);
        } catch {
        }
      };
      void refresh();
      return () => {
        valid = false;
        clearTimeout(timer);
      };
    }, [id, visible, open, working]);
    useEffect(() => {
      if (!candidate || !id || !visible) return;
      let live = true;
      void current.current.call("chatMemory", { type: "support" }).then((name) => {
        if (live) setMatched({ id, name });
      }, () => {
      });
      return () => {
        live = false;
      };
    }, [id, visible, candidate]);
    const data = info2?.id === id ? info2 : null;
    const active = !!data?.active;
    async function select(type) {
      if (changing || blocked || current.current.id !== id) return;
      const n = ++serial.current;
      setChanging(true);
      try {
        const next = await call("chatMemory", { type });
        if (current.current.id === id && n === serial.current) {
          setInfo({ ...data, id, ...next, model: next.model || data?.model });
          if (current.current.open && current.current.visible) close();
        }
      } catch (error) {
        if (current.current.id === id) issue(error);
      } finally {
        setChanging(false);
      }
    }
    const sample = data?.sample;
    const panel = open && data?.model ? /* @__PURE__ */ React.createElement("div", { className: "sd-memory" }, data.policy ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("strong", null, "内存管理"), /* @__PURE__ */ React.createElement("span", { className: "sd-session" }, "仅本次聊天"), /* @__PURE__ */ React.createElement("p", null, active && data.failed ? "临时服务已断开。选「自动调节」即可恢复默认设置。" : data.policy === "auto" ? "普通文字任务会自动选择加载方式，不用手动开启。" : data.policy === "standard" ? "保持原服务的加载方式。" : "正在使用同一个本机模型，按需从硬盘读取。"), sample && /* @__PURE__ */ React.createElement("p", { className: "sd-estimate" }, "本机 ", sample.ram, " GB 内存 · 估计可用 ", sample.available, " GB", sample.pressure >= 4 ? " · 系统内存紧张" : sample.pressure === 2 ? " · 内存压力较高" : ""), /* @__PURE__ */ React.createElement("div", { className: "sd-policies", role: "group", "aria-label": "内存管理" }, policies.map(([id2, title, detail]) => /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        key: id2,
        "data-policy": id2,
        "aria-pressed": id2 === data.policy,
        title: detail,
        disabled: blocked || changing || id2 === data.policy,
        onClick: () => select(id2 === "compact" ? "start" : id2)
      },
      title
    ))), /* @__PURE__ */ React.createElement("p", null, "按需加载只支持文字，上下文较短，速度可能较慢。自动调节会在空闲后释放临时服务。")) : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("strong", null, active ? "本聊天已开启省内存模式" : "手动管理内存"), /* @__PURE__ */ React.createElement("p", null, active && data.failed ? "临时服务已断开。请关闭后重新开启。" : "仍用同一个本机模型，按需从硬盘读取。只支持文字，速度可能较慢。退出应用时自动关闭。"), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => select(active ? "stop" : "start"), disabled: blocked || changing }, changing ? "切换中…" : active ? "关闭省内存模式" : "开启省内存模式"))) : null;
    const supported = active || candidate === void 0 || !!id && !!candidate && (matched?.id === id && matched?.name === candidate || data?.model === candidate || data?.route === "compact");
    return { active, changing, panel: !candidate && candidate !== void 0 && !active ? null : panel, label: supported ? labelFor(data, working) : "", budget: data?.budget, policy: data?.policy };
  }
  return { useChatMemory };
}

// Companion.jsx
function sharedTranscript(messages) {
  const rows = [];
  let question = null;
  for (const m of messages) {
    if (m.role !== "user" && m.role !== "assistant") continue;
    const text = (m.blocks || []).filter((b) => b.type === "text" && b.presentation !== "plan-document").map((b) => b.text).join("\n").trim();
    if (m.role === "user") {
      question = text && !text.startsWith("Orca: you were just created.") ? { q: text, id: m.id } : null;
    } else if (question && text) {
      rows.push({ ...question, a: text });
      question = null;
    }
  }
  return rows.slice(-24);
}
function deviceProgress(request2, messages, rows, busy) {
  const user = messages.findLast((m) => m.role === "user");
  const ours = (m) => !!request2.key && m?.id === request2.key;
  const active = ours(user);
  const answered = rows.some(ours);
  const done = !!request2.failed || answered && (!busy || !active);
  return { active, done, answered };
}
function createDeviceRelay(React) {
  const { useEffect, useRef, useReducer } = React;
  return function useDeviceRelay({ ctx, latest, sharing, deviceCall, issue, pairs, busy, pane, messages, working }) {
    const remote = useRef(null);
    const [revision, refresh] = useReducer((n) => n + 1, 0);
    const visible = pane.isVisible;
    useEffect(() => () => {
      remote.current = null;
    }, [ctx?.token]);
    async function relay(event) {
      if (event.kind === "stop") {
        if (event.id === remote.current?.id) {
          remote.current.cancel = true;
          refresh();
        }
        return;
      }
      if (event.kind !== "send" || remote.current) return;
      const state = latest.current;
      const job2 = { id: event.id, key: null };
      remote.current = job2;
      const current = () => remote.current === job2 && latest.current.ctx?.token === ctx.token;
      try {
        if (!state.visible || state.busy || state.transport.sendBlockedReason)
          throw Error("当前聊天不可用，请在设备上检查发送状态。");
        const accepted = await state.transport.send("/chat " + event.text, [], {
          callerKeepsText: true,
          onCreated(id) {
            if (current()) {
              job2.key = "orca:" + id;
              refresh();
            }
          },
          onSettled(outcome) {
            if (!current()) return;
            if (outcome === "returned" || outcome === "dropped") {
              job2.failed = true;
              issue("设备消息没有送达，请在 Mac 检查聊天状态。");
            }
            refresh();
          }
        });
        if (accepted !== true && accepted !== "queued") throw Error("设备消息未确认发送，请检查当前聊天。");
        if (current()) refresh();
      } catch (err) {
        if (current()) {
          job2.failed = true;
          issue(err);
          refresh();
        }
      }
    }
    useEffect(() => {
      if (!sharing) {
        remote.current = null;
        return;
      }
      if (!visible) {
        void deviceCall("stop").catch(issue);
        return;
      }
      const job2 = remote.current;
      if (!job2) {
        void deviceCall("sync", { rows: pairs, busy }).catch(issue);
        return;
      }
      const { active, done, answered } = deviceProgress(job2, messages, pairs, busy);
      if (active && working) {
        job2.started = true;
        if (job2.cancel && !job2.stopping) {
          job2.stopping = true;
          latest.current.controls.onStop?.();
        }
      }
      if (done) {
        remote.current = null;
        void deviceCall("sync", {
          rows: pairs,
          busy,
          done: true,
          id: job2.id,
          failure: !answered ? job2.cancel ? "stopped" : "failed" : null
        }).catch(issue);
        return;
      }
      if (!busy) {
        const timer = setTimeout(() => {
          if (remote.current !== job2) return;
          job2.failed = true;
          if (!job2.cancel) issue("未收到完整的设备答复，请核对当前聊天。");
          refresh();
        }, job2.started ? 2500 : 3e4);
        return () => clearTimeout(timer);
      }
    }, [revision, pairs, busy, working, sharing, visible, ctx?.token, messages]);
    return relay;
  };
}

// SceneText.js
var quotePrompt = "请逐项指出草稿里不符合原文的说法，并附上修订稿。";
var weeklyPrompt = "请对照原文核实数字和单位，整理一份简短周报。只发更正后的周报正文，不生成文件。";
var quoteSample = quotePrompt + "\n原文：样品 12 套，每套 80 元。运费另计，周五寄出，到达时间未定。\n草稿：您订购的 12 套样品共 980 元包邮，周五保证送到。";
var weeklySample = weeklyPrompt + "\n原文：内部试用 12 人，其中 8 人给出建议，已修复 3 个问题。下周回访尚未提交建议的试用者。\n草稿：收集到 8 条建议，已修复 5 个问题。";
var titles = [["/协作 " + quotePrompt, "核对草稿"], [weeklyPrompt, "周报"]];

// Teams.jsx
var info = {
  smart: "选择合适的成员先答，其他人按需补充。",
  independent: "其他成员分别作答，主持人汇总。",
  mention: "用 @成员名 点名，或用 @全体 邀请所有人。",
  debate: "先分别陈述观点，再质疑和汇总。",
  roundtable: "成员自行决定接话、提问或补充，最后汇总。",
  team: "成员自主分工、认领和互评。团队最多可只读项目。"
};
var starter = { title: "", mode: "discussion", members: [
  { name: "主笔", role: "根据本轮要求、原始材料和复核意见，交付用户要的最终结果。" },
  { name: "复核", role: "核对要求与材料，提出需要更正的事实、数字和遗漏。依据不足时标明待确认。" }
] };
var weekly = { title: "周报审校", mode: "discussion", members: [
  { name: "编辑", role: "核对记录和审校意见，按「本周进展」「下周计划」写周报。只交付可直接发送的正文，不附审校过程。" },
  { name: "审校", role: "核对数字、单位和计算关系。列出原文中能确认的数字，有具体矛盾时指出依据。不代写周报。" }
] };
function memberOrder(team) {
  const indexes = team.members.map((_, i) => i);
  return team.mode === "discussion" ? [...indexes.slice(1), 0] : indexes;
}
function automaticDiscussion(team, models) {
  return typeof team?.id === "string" && !!team.id && team.mode === "discussion" && Array.isArray(models) && models.length === 1 && Array.isArray(team.members) && team.members.length >= 2 && team.members.length <= 6 && team.members.every((m) => m && typeof m.name === "string" && !m.model && !m.botId);
}
function weeklyExample(team) {
  if (team?.mode === weekly.mode && team.members.length === 2 && team.members.every((m, i) => m.name === weekly.members[i].name && m.role === weekly.members[i].role))
    return weeklySample;
  return "";
}
function weeklySetup(teams) {
  const existing = teams.find((t) => weeklyExample(t) && t.members.every((m) => !m.model && !m.botId));
  if (existing) return existing;
  const names2 = new Set(teams.map((t) => t.title));
  let title = weekly.title;
  for (let n = 2; names2.has(title); n++) title = weekly.title + " " + n;
  return { ...weekly, title, members: weekly.members.map((m) => ({ ...m })) };
}
function teamDraft(plan) {
  if (typeof plan?.title !== "string" || !plan.title.trim() || !Array.isArray(plan.steps) || plan.steps.length < 2 || plan.steps.length > 4 || plan.steps.some((step) => typeof step?.name !== "string" || typeof step.role !== "string")) return null;
  const speakers = plan.steps.map(({ name, role }) => ({ name, role }));
  return { title: plan.title, mode: "discussion", members: [speakers.at(-1), ...speakers.slice(0, -1)] };
}
function editIssue(edit, teams) {
  if (!edit) return "";
  const title = edit.title.trim();
  if ([...title].length > 40) return "团队名称最多 40 个字，请缩短后再保存。";
  if (title && teams.some((t) => t.title === title && t.id !== edit.id)) return "已有同名团队。请为这份分工换一个名称。";
  const names2 = /* @__PURE__ */ new Set(["全体", "全体成员", "everyone"]);
  for (const i of memberOrder(edit)) {
    const { name, role } = edit.members[i], label2 = name.trim();
    if (label2 && !/^[\p{L}\p{N}_-]{1,12}$/u.test(label2))
      return "成员名限 12 个字，可用文字、数字、下划线或短横线。";
    if (names2.has(label2.toLowerCase())) return "请使用不同的成员名，避开全体称呼。";
    if (label2) names2.add(label2.toLowerCase());
    if ([...role.trim()].length > 200) return "请把「" + label2 + "」的职责缩短到 200 字以内。";
  }
  return "";
}
function rolesAsTitle(team) {
  return team?.mode === "discussion" && memberOrder(team).map((i) => team.members[i].name).join(" · ") === team.title;
}
function teamSummary(team) {
  const names2 = team.members.map((m, i) => m.name.trim() || "成员 " + (i + 1));
  if (team.mode === "discussion") return names2.slice(1).join("、") + (names2.length > 2 ? "依次发言，" : "先发言，") + names2[0] + "汇总。";
  if (team.mode === "independent") return names2.slice(1).join("、") + "独立作答，" + names2[0] + "汇总。";
  if (team.mode === "mention") return "在任务前输入 @" + names2[0] + " 点名，或用 @全体 邀请所有人。";
  if (team.mode === "smart") return names2.join("、") + "按需发言，可能只由一人回答。";
  return names2.join("、") + "。" + (info[team.mode] || "");
}
function createTeams(React, { useBots, api, callRuntimeRpc, Icon, errorText: errorText2 }) {
  const { useState, useId } = React;
  function Teams({ context: context2, choose, save, current, remove, edit, setEdit, createBot, models, blocked, draft, preview, close, plans = [], suggest: suggest2 }) {
    const bots = useBots().filter((b) => b.hostId === "local" && b.agent === "studio-local" && !b.paused);
    const [problem2, setProblem] = useState(""), [waiting, setWaiting] = useState(false);
    const [catalog, setCatalog] = useState(null), [confirm, setConfirm] = useState(null);
    const [savedTitle, setSavedTitle] = useState("");
    const nameId = useId();
    const all = context2.teams;
    const invalid = editIssue(edit, all);
    const templates = plans.map((plan) => ({ id: plan.id, team: teamDraft(plan) })).filter((row) => row.team);
    function begin(value) {
      setProblem("");
      setConfirm(null);
      setCatalog(null);
      setSavedTitle("");
      setEdit({ ...value, members: value.members.map((m) => ({ ...m })) });
    }
    async function loadCatalog() {
      setProblem("");
      setWaiting(true);
      try {
        const legacy = await api.chat(context2.token, "roster");
        const native = bots.length ? (await callRuntimeRpc({ kind: "local" }, "bots.roster", { withoutChats: true })).bots : [];
        const people = bots.map((b) => {
          const role = native.find((n) => !n.server && n.id === b.id)?.specialty;
          return { botId: b.id, folder: b.folder, name: b.name.replace(/[^\p{L}\p{N}_-]/gu, "").slice(0, 12) || "成员", role: role || "按助手设定参与协作" };
        });
        setCatalog({ ...legacy, agents: [...people, ...legacy.agents] });
      } catch (e) {
        setProblem(errorText2(e));
      } finally {
        setWaiting(false);
      }
    }
    async function discard(id) {
      setWaiting(true);
      setProblem("");
      try {
        await remove(id);
        setConfirm(null);
        setSavedTitle("");
      } catch (e) {
        setProblem(errorText2(e));
      } finally {
        setWaiting(false);
      }
    }
    function update(index, patch) {
      setEdit({ ...edit, members: edit.members.map((m, i) => i === index ? { ...m, ...patch } : m) });
    }
    async function submit(e) {
      e.preventDefault();
      const activate = e.nativeEvent.submitter?.value === "activate";
      if (waiting || invalid || activate && blocked) return;
      setWaiting(true);
      setProblem("");
      try {
        const saved = await save(edit);
        setEdit(null);
        setCatalog(null);
        if (activate) await choose(saved);
        else if (!edit.id) setSavedTitle(saved.title);
      } catch (e2) {
        setProblem(errorText2(e2));
      } finally {
        setWaiting(false);
      }
    }
    if (preview) {
      const team = weeklySetup(all);
      async function enable() {
        if (waiting || blocked) return;
        setWaiting(true);
        setProblem("");
        try {
          await choose(team.id ? team : await save(team));
        } catch (e) {
          setProblem(errorText2(e));
        } finally {
          setWaiting(false);
        }
      }
      return /* @__PURE__ */ React.createElement("section", { className: "studio-view sd-week-preview" }, /* @__PURE__ */ React.createElement("div", { className: "studio-log" }, /* @__PURE__ */ React.createElement("h3", null, team.title), /* @__PURE__ */ React.createElement("p", null, "每周把新记录贴进这个聊天，点发送后按两步完成。"), /* @__PURE__ */ React.createElement("ol", null, /* @__PURE__ */ React.createElement("li", null, /* @__PURE__ */ React.createElement("strong", null, "审校"), "对照原文，找出数字和单位的出入。"), /* @__PURE__ */ React.createElement("li", null, /* @__PURE__ */ React.createElement("strong", null, "编辑"), "根据核对结果写出本周进展和下周计划。")), /* @__PURE__ */ React.createElement("p", { className: "studio-note" }, "两个角色可能共用同一本机模型。启用后可以试填示例，随时切回单聊。"), blocked && /* @__PURE__ */ React.createElement("p", { role: "status" }, "等本轮回答结束后再启用。"), problem2 && /* @__PURE__ */ React.createElement("p", { role: "alert" }, problem2)), /* @__PURE__ */ React.createElement("div", { className: "studio-actions studio-inline" }, /* @__PURE__ */ React.createElement("button", { type: "button", onClick: close, disabled: waiting }, "取消"), /* @__PURE__ */ React.createElement("span", { className: "studio-grow" }), /* @__PURE__ */ React.createElement("button", { type: "button", className: "studio-solid", disabled: blocked || waiting, onClick: enable }, team.id ? "为本聊天启用" : "保存并启用")));
    }
    const sequential = edit?.mode === "discussion";
    if (edit) return /* @__PURE__ */ React.createElement("form", { className: "studio-view", onSubmit: submit, onChange: () => setProblem("") }, /* @__PURE__ */ React.createElement("div", { className: "studio-log" }, !edit.id && /* @__PURE__ */ React.createElement("div", { className: "sd-crew-tip" }, /* @__PURE__ */ React.createElement("p", null, weeklyExample(edit) ? "点「保存并启用」，再点「填入周报示例」。检查记录后由你发送。" : "核对名称、职责和顺序。「只保存」不切换当前聊天。「保存并启用」后，发新任务才开始。"), !edit.title && edit.members.length === 2 && edit.members.every((m, i) => m.name === starter.members[i].name && m.role === starter.members[i].role && !m.model && !m.botId) && /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => begin(weekly) }, "试填「周报审校」示例")), edit.id && /* @__PURE__ */ React.createElement("p", { className: "studio-note" }, "使用此团队的聊天从下一轮起应用更改。正在执行的任务不受影响。"), /* @__PURE__ */ React.createElement("div", { className: "studio-fields" }, /* @__PURE__ */ React.createElement("label", null, "团队名称", /* @__PURE__ */ React.createElement(
      "input",
      {
        autoFocus: true,
        required: true,
        maxLength: 40,
        placeholder: "例如：客户回复复核",
        value: edit.title,
        onChange: (e) => setEdit({ ...edit, title: e.target.value })
      }
    )), /* @__PURE__ */ React.createElement("label", null, "协作方式", /* @__PURE__ */ React.createElement("select", { "aria-describedby": nameId + "-order", value: edit.mode, onChange: (e) => setEdit({ ...edit, mode: e.target.value }) }, Object.entries(context2.modes).map(([key3, label2]) => /* @__PURE__ */ React.createElement("option", { key: key3, value: key3 }, label2))))), /* @__PURE__ */ React.createElement("p", { className: "sd-order", id: nameId + "-order" }, teamSummary(edit)), /* @__PURE__ */ React.createElement("div", { className: "sd-members" }, memberOrder(edit).map((i, position) => {
      const m = edit.members[i];
      const label2 = sequential ? "第 " + (position + 1) + " 步 · " + (i === 0 ? "主持人汇总" : "成员发言") : "成员 " + (i + 1) + (i === 0 ? " · 主持人" : "");
      return /* @__PURE__ */ React.createElement("fieldset", { className: "studio-member", key: i }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("label", { htmlFor: nameId + "-" + i }, label2), /* @__PURE__ */ React.createElement("span", { className: "studio-grow" }), m.botId && /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => update(i, { botId: void 0, folder: void 0 }) }, "解除助手关联"), edit.members.length > 2 && /* @__PURE__ */ React.createElement(
        "button",
        {
          type: "button",
          "aria-label": "移除" + label2 + " " + m.name,
          onClick: () => {
            setProblem("");
            setEdit({ ...edit, members: edit.members.filter((_, j) => i !== j) });
          }
        },
        "移除"
      )), /* @__PURE__ */ React.createElement("input", { required: true, id: nameId + "-" + i, placeholder: "成员名称", maxLength: 12, value: m.name, onChange: (e) => update(i, { name: e.target.value }) }), /* @__PURE__ */ React.createElement("label", null, "职责", m.botId ? "（沿用助手设定）" : "", /* @__PURE__ */ React.createElement(
        "textarea",
        {
          "aria-label": label2 + " 职责",
          readOnly: !!m.botId,
          required: true,
          rows: "3",
          maxLength: 200,
          placeholder: "用一两句话描述职责",
          value: m.role,
          onChange: (e) => update(i, { role: e.target.value })
        }
      )), /* @__PURE__ */ React.createElement("label", null, "本机模型", /* @__PURE__ */ React.createElement("select", { "aria-label": label2 + " 本机模型", value: m.model || "", onChange: (e) => update(i, { model: e.target.value }) }, /* @__PURE__ */ React.createElement("option", { value: "" }, "本机自动选择"), models.map((o) => /* @__PURE__ */ React.createElement("option", { key: o.value, value: o.value }, o.label)))));
    })), new Set(edit.members.map((m) => m.model || "auto")).size === 1 && /* @__PURE__ */ React.createElement("p", { className: "studio-note" }, "成员可能使用同一个模型。请对照原文确认关键事实。"), /* @__PURE__ */ React.createElement("div", { className: "studio-inline" }, /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        disabled: edit.members.length >= 6,
        onClick: () => {
          setProblem("");
          setEdit({ ...edit, members: [...edit.members, { name: "", role: "" }] });
        }
      },
      /* @__PURE__ */ React.createElement(Icon, { name: "plus" }),
      "添加成员"
    ), !catalog && /* @__PURE__ */ React.createElement("button", { type: "button", disabled: waiting || edit.members.length >= 6, onClick: loadCatalog }, "从助手中选择")), catalog && (catalog.agents.length ? /* @__PURE__ */ React.createElement(
      "select",
      {
        "aria-label": "从已有助手中选择",
        disabled: edit.members.length >= 6,
        value: "",
        onChange: (e) => {
          if (e.target.value !== "") setEdit({ ...edit, members: [...edit.members, catalog.agents[Number(e.target.value)]] });
        }
      },
      /* @__PURE__ */ React.createElement("option", { value: "" }, "添加已有成员…"),
      catalog.agents.map((a, i) => /* @__PURE__ */ React.createElement("option", { key: i, value: i, disabled: edit.members.some((m) => m.name === a.name || a.botId && m.botId === a.botId) }, a.botId ? "助手 · " : "", a.name, " · ", a.role.slice(0, 23)))
    ) : /* @__PURE__ */ React.createElement("p", { className: "studio-note" }, "没有可导入的助手。"))), /* @__PURE__ */ React.createElement("div", { className: "studio-actions" }, invalid ? /* @__PURE__ */ React.createElement("p", { role: "status" }, invalid) : problem2 && /* @__PURE__ */ React.createElement("p", { role: "alert" }, problem2), /* @__PURE__ */ React.createElement("div", { className: "studio-inline" }, /* @__PURE__ */ React.createElement("small", null, edit.members.length, " / 6 人", !edit.id && blocked ? " · 本轮结束后可启用" : ""), /* @__PURE__ */ React.createElement("span", { className: "studio-grow" }), /* @__PURE__ */ React.createElement("button", { type: "button", disabled: waiting, onClick: () => setEdit(null) }, "取消"), /* @__PURE__ */ React.createElement("button", { className: edit.id ? "studio-solid" : "studio-outline", type: "submit", disabled: waiting || !!invalid }, edit.id ? "保存更改" : "只保存"), !edit.id && /* @__PURE__ */ React.createElement("button", { className: "studio-solid", type: "submit", value: "activate", disabled: waiting || blocked || !!invalid }, "保存并启用"))));
    return /* @__PURE__ */ React.createElement("section", { className: "studio-view" }, /* @__PURE__ */ React.createElement("div", { className: "studio-bar" }, /* @__PURE__ */ React.createElement("h3", null, "固定分工"), /* @__PURE__ */ React.createElement("span", { className: "studio-grow" }), /* @__PURE__ */ React.createElement("button", { disabled: waiting, onClick: () => catalog ? setCatalog(null) : loadCatalog() }, catalog ? "返回列表" : "已有助手"), /* @__PURE__ */ React.createElement("button", { type: "button", disabled: waiting, onClick: () => createBot({ name: "", role: "", model: "auto" }), title: "创建独立的本机机器人助手（Bot）" }, /* @__PURE__ */ React.createElement(Icon, { name: "plus" }), "新建助手"), /* @__PURE__ */ React.createElement("button", { className: "studio-solid", onClick: () => begin(starter) }, /* @__PURE__ */ React.createElement(Icon, { name: "plus" }), "新建团队")), /* @__PURE__ */ React.createElement("div", { className: "studio-log" }, problem2 && /* @__PURE__ */ React.createElement("p", { role: "alert" }, problem2), savedTitle && /* @__PURE__ */ React.createElement("p", { role: "status", className: "sd-order" }, "已保存「", savedTitle, "」。点「为本聊天启用」后即可发送任务。"), waiting && /* @__PURE__ */ React.createElement("p", { role: "status" }, "正在处理…"), catalog ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("p", { className: "studio-note" }, "保存后可在本聊天使用团队，不带入原有权限或账号。"), catalog.teams.map((t, i) => /* @__PURE__ */ React.createElement("button", { key: i, className: "studio-item", onClick: () => begin(t) }, /* @__PURE__ */ React.createElement("span", null, t.title, " · ", context2.modes[t.mode]), /* @__PURE__ */ React.createElement("small", null, t.members.map((m) => m.name).join("、")))), !catalog.teams.length && /* @__PURE__ */ React.createElement("p", null, "暂无可导入的旧团队。"), /* @__PURE__ */ React.createElement("button", { type: "button", className: "studio-outline", disabled: waiting, onClick: () => createBot({ name: "", role: "", model: "auto" }) }, /* @__PURE__ */ React.createElement(Icon, { name: "plus" }), "新建本机助手（Bot）"), !!catalog.agents.length && /* @__PURE__ */ React.createElement("p", { className: "studio-note" }, "关联的本机助手按最新职责参与当前对话，不会带入私聊记录或工具权限。旧成员也可以创建为助手。"), catalog.agents.map((m, i) => /* @__PURE__ */ React.createElement("button", { key: "person" + i, className: "studio-item", onClick: () => m.botId ? begin({ title: m.name + "小组", mode: "smart", members: [m, context2.starter.members.find((x) => x.name !== m.name)] }) : createBot(m) }, /* @__PURE__ */ React.createElement("span", null, m.name, " · ", m.botId ? "以此助手组队" : "新建助手"), /* @__PURE__ */ React.createElement("small", null, m.role)))) : /* @__PURE__ */ React.createElement(React.Fragment, null, !current && !all.length && /* @__PURE__ */ React.createElement("div", { className: "sd-crew-intro" }, /* @__PURE__ */ React.createElement("h3", null, "先试一次，再决定是否固定"), /* @__PURE__ */ React.createElement("p", null, "说一件想做的事，先看建议，确认后才开始。常做的事可以保存分工，或点「新建团队」自己安排。"), suggest2 && /* @__PURE__ */ React.createElement("button", { className: "studio-outline", type: "button", disabled: waiting || blocked, onClick: suggest2 }, "按手头任务建议分工")), templates.length > 0 && /* @__PURE__ */ React.createElement("details", { className: "sd-from-plan", open: !all.length && !current }, /* @__PURE__ */ React.createElement("summary", null, "从已保存的分工创建团队（", templates.length, "）"), /* @__PURE__ */ React.createElement("p", { className: "studio-note" }, "只带入名称和职责。最后一步汇总，保存后不影响原分工。"), templates.map(({ id, team }) => /* @__PURE__ */ React.createElement(
      "button",
      {
        key: id,
        type: "button",
        className: "studio-item",
        disabled: waiting,
        onClick: () => begin(team)
      },
      /* @__PURE__ */ React.createElement("span", null, team.title),
      /* @__PURE__ */ React.createElement("small", null, teamSummary(team))
    ))), !all.length && !current && /* @__PURE__ */ React.createElement("div", { className: "sd-crew-starter" }, /* @__PURE__ */ React.createElement("span", null, "想看看固定分工的例子？"), /* @__PURE__ */ React.createElement("button", { type: "button", disabled: waiting, onClick: () => begin(weekly) }, "从周报审校开始")), !current && /* @__PURE__ */ React.createElement("div", { className: "sd-crew-once" }, /* @__PURE__ */ React.createElement("button", { type: "button", className: "studio-item", onClick: () => draft("/协作 ") }, /* @__PURE__ */ React.createElement("span", null, "只想复核一次？"), /* @__PURE__ */ React.createElement("small", null, "填入分步复核指令。发送后只处理本次任务，无需建团队。"))), current && !all.some((t) => t.id === current.id) && /* @__PURE__ */ React.createElement("button", { onClick: () => begin({ ...current, id: void 0 }) }, "保存当前会话的团队"), all.map((t) => /* @__PURE__ */ React.createElement("div", { key: t.id, className: "studio-team" }, /* @__PURE__ */ React.createElement("div", { className: "studio-inline" }, /* @__PURE__ */ React.createElement("strong", null, t.title), /* @__PURE__ */ React.createElement("small", null, context2.modes[t.mode])), /* @__PURE__ */ React.createElement("p", null, teamSummary(t)), /* @__PURE__ */ React.createElement("small", null, new Set(t.members.map((m) => m.model || "auto")).size === 1 ? "成员可能共用一个本机模型" : "成员使用不同的模型设置", " · 只在启用的聊天中生效"), confirm === t.id && t.id ? /* @__PURE__ */ React.createElement("div", { className: "studio-inline" }, /* @__PURE__ */ React.createElement("span", null, "从列表移除？已有聊天会保留团队，直到切回单聊。"), /* @__PURE__ */ React.createElement("button", { onClick: () => setConfirm(null) }, "取消"), /* @__PURE__ */ React.createElement("button", { disabled: waiting, onClick: () => discard(t.id) }, "确认移除")) : /* @__PURE__ */ React.createElement("div", { className: "studio-inline" }, /* @__PURE__ */ React.createElement("button", { onClick: () => begin(t) }, "编辑"), /* @__PURE__ */ React.createElement("button", { onClick: () => setConfirm(t.id) }, "移除"), /* @__PURE__ */ React.createElement("span", { className: "studio-grow" }), /* @__PURE__ */ React.createElement("button", { className: "studio-outline", "aria-label": "使用" + t.title, disabled: blocked || waiting || current === t, onClick: () => choose(t) }, current === t ? "当前聊天已启用" : "为本聊天启用")))))));
  }
  return Teams;
}

// Workspace.js
function watchDraftCaret(root, composing) {
  const doc = root.ownerDocument;
  const Observer = doc.defaultView?.ResizeObserver;
  if (!Observer) return () => {
  };
  let width = root.clientWidth, height = root.clientHeight;
  const observer = new Observer(() => {
    const changed = width !== root.clientWidth || height > root.clientHeight;
    width = root.clientWidth;
    height = root.clientHeight;
    if (!changed || !width || !height || composing()) return;
    const field2 = doc.activeElement;
    if (!field2?.matches('[data-native-chat-prompt-editor="true"]') || field2.closest("[data-native-chat-root]") !== root || field2.scrollHeight <= field2.clientHeight) return;
    const selection = doc.getSelection();
    if (!selection?.isCollapsed || !selection.rangeCount || !field2.contains(selection.focusNode)) return;
    let caret = selection.getRangeAt(0).getBoundingClientRect();
    if (!caret.height && selection.focusNode.matches?.("p:empty,p:has(>br:only-child)"))
      caret = selection.focusNode.getBoundingClientRect();
    if (!caret.height) return;
    const view2 = field2.getBoundingClientRect();
    if (caret.bottom > view2.bottom) field2.scrollTop += caret.bottom - view2.bottom + 4;
    else if (caret.top < view2.top) field2.scrollTop -= view2.top - caret.top + 4;
  });
  observer.observe(root);
  return () => observer.disconnect();
}
function folderLabel(label2, path) {
  const value = label2?.trim() || path?.split("/").filter(Boolean).at(-1);
  return value === "~" ? "个人目录" : value || "当前项目";
}
function projectLabel(state, id) {
  if (!id) return "";
  const w = state.getKnownWorktreeById(id);
  if (!w) return "";
  const repo = state.repos?.find((r) => r.id === w.repoId);
  const location = folderLabel(w.displayName, w.path);
  const name = repo?.displayName?.trim();
  if (!name || name === "~" || location === name) return location;
  if (w.isMainWorktree && w.displayNameMode !== "fixed") return name;
  if (repo.kind === "git") return name + " · " + location;
  return location;
}
function currentScope(state, id, host) {
  return !!id && state.activeView === "terminal" && !state.activePendingCreationId && state.activeWorktreeId === id && state.activeWorkspaceExecutionHostId === host;
}
function projectStartKind(state, id) {
  if (!currentScope(state, id, "local") || id.startsWith("folder:") || id.startsWith("person:")) return null;
  const w = state.getKnownWorktreeById(id);
  const repo = w && state.repos?.find((r) => r.id === w.repoId);
  if (!repo) return null;
  if (supportsChanges(state)) return "git";
  return repo.displayName === "~" && w.displayName === "~" ? "home" : "folder";
}
function supportsChanges(state) {
  const id = state.activeWorktreeId;
  if (!id || id.startsWith("folder:")) return false;
  const w = state.getKnownWorktreeById(id);
  if (!w) return false;
  const repo = state.repos?.find((r) => r.id === w.repoId);
  return !!repo && (repo.kind !== "folder" || !!(w.taskFolderRoot && w.taskFolderMembers?.some((m) => m.kind === "git")));
}
var textFile = /\.(?:txt|md|mdx|markdown|csv|tsv|jsonl?|ya?ml|toml|html?|css|jsx?|tsx?|[mc]js|py|rs|go|java|c|cpp|h|swift|xml|log|sh|sql)$/i;
function localEditorFile(state, tree, tabId) {
  if (!tree || !tabId || !currentScope(state, tree, "local") || state.activeWorkspaceKey?.startsWith("person:")) return null;
  const tab = state.unifiedTabsByWorktree[tree]?.find((t) => t.id === tabId && t.worktreeId === tree);
  if (tree.startsWith("folder:") || tree.startsWith("person:") || tab?.contentType !== "editor" || tab.executionHostId !== "local") return null;
  const f = state.openFiles.find((file) => file.worktreeId === tree && file.id === tab.entityId);
  if (!f || f.mode !== "edit" || f.isUntitled || f.runtimeEnvironmentId || f.externalSshTargetId || f.terminalArtifactGrantId || !f.lastKnownDiskSignature) return null;
  const route = f.operationProvenance?.generation?.route;
  if (route?.executionHostId !== "local" || route.runtimeEnvironmentId) return null;
  const path = f.relativePath;
  const root = state.getKnownWorktreeById(tree)?.path;
  if (!root?.startsWith("/") || root === "/" || !path || !textFile.test(path) || f.filePath !== root + "/" + path || /[\\":\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(path) || path.split("/").some((part) => !part || part === ".." || part === "." || part.trim() !== part)) return null;
  return f;
}
function projectReference(state, tree, tabId) {
  const file = localEditorFile(state, tree, tabId);
  return file && !file.isDirty ? file.relativePath : null;
}

// Drafts.jsx
var untrustedPill = /\]\(orca-(?:paste|image):/;
var separate = /^\/(?:导入旧记录|检查点|进度|继续|恢复检查点|对照|索引|清除索引|规则|帮助|诊断|服务|扩展|采纳)(?:\s|$)/;
var short2 = (text) => text.trim().replace(/\s+/g, " ").slice(0, 100);
var errorText = (e) => String(e?.message || e).replace(/^Error invoking remote method .*?: Error: /, "");
var plainQuote = (answer) => answer.replace(/(^|\s)@/g, "$1＠").replace(/\]\((?=bot(?:-chat)?:|orca-(?:image|paste):)/g, "]（");
function references({ document: document2, text }) {
  if (!document2) return [];
  if (document2.type !== "doc" || !Array.isArray(document2.content)) return null;
  let plain2 = "";
  const refs = [];
  for (const [index, line] of document2.content.entries()) {
    if (line.type !== "paragraph") return null;
    if (index) plain2 += "\n";
    for (const part of line.content || []) {
      if (part.marks?.length) return null;
      if (part.type === "text") plain2 += part.text;
      else if (part.type === "hardBreak") plain2 += "\n";
      else if (part.type === "nativeChatFileReference" && part.attrs?.path && part.attrs?.token) {
        const from = plain2.length;
        plain2 += part.attrs.token;
        refs.push({ from, to: plain2.length, path: part.attrs.path });
      } else return null;
    }
  }
  return plain2 === text ? refs : null;
}
function fileDocument({ text, refs }, separator) {
  const content = [];
  let line, offset = 0;
  function add(chunk) {
    for (const [i, value] of chunk.split("\n").entries()) {
      if (!line || i) content.push({ type: "paragraph", content: line = [] });
      if (value) line.push({ type: "text", text: value });
    }
  }
  add(separator);
  for (const { from, to, path } of refs) {
    add(text.slice(offset, from));
    line.push({ type: "nativeChatFileReference", attrs: { token: text.slice(from, to), path } });
    offset = to;
  }
  add(text.slice(offset));
  return { type: "doc", content };
}
function snapshot2(editor, id) {
  const info2 = editor?.studioDraft?.();
  if (!info2?.input || info2.sessionId !== id || !editor.acceptsText() || info2.input.disabled || info2.goal)
    throw Error("请先回到当前聊天的输入框。");
  if (editor.isComposing?.()) throw Error("请先完成输入法选字。");
  const { input, record } = info2;
  if (info2.pending || input.value !== record.text)
    throw Error("输入内容正在更新，请稍后再试。");
  if (record.targetSelection) throw Error("请先取消输入框里的助手切换。");
  if (record.owner && (record.owner.executionHostId !== "local" || info2.workspace && record.owner.workspaceId !== info2.workspace))
    throw Error("当前输入属于其他项目，请回到原聊天。");
  const refs = references(record);
  const rich = !!(info2.images || record.images?.length || Object.keys(record.pastedTextFiles || {}).length || info2.reply || info2.staged || untrustedPill.test(record.text) || !refs || refs.length && (!info2.workspace || !record.owner || !input.studioRestore));
  return { input, record, text: record.text, rich, refs, workspace: info2.workspace };
}
function insert(current, target, merge) {
  const { input, text, rich } = current;
  if (rich && !merge) throw Error("草稿含有附件或引用，已保留原输入。");
  const prefix2 = merge && target.prefix;
  const from = merge && !prefix2 ? text.length : 0;
  const to = merge ? from : text.length;
  const separator = merge && !prefix2 && text ? "\n\n" : "";
  const addition = !merge ? target.text : prefix2 ? target.text + (!/\s$/.test(target.text) && text ? " " : "") : separator + target.text;
  const expected = text.slice(0, from) + addition + text.slice(to);
  const end = expected.length;
  const done = target.refs ? target.workspace === current.workspace && input.studioRestore?.(fileDocument(target, separator), expected, merge) : input.applyTextEdit?.({ changes: [{ from, to, text: addition }], selection: { start: end, end } });
  if (!done || input.value !== expected) throw Error("未能完整更新输入框，请核对草稿。");
}
function stamp(time2) {
  return new Date(time2).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
}
function createDraftTools(React) {
  const { useState, useRef, useEffect, useLayoutEffect } = React;
  return function useDraftTools({ ctx, pane, composerRef, page, open, close, call, issue, setNotice, bar }) {
    const [shelf, setShelf] = useState(null), [deleting, setDeleting] = useState("");
    const [loadError, setLoadError] = useState(""), [reload, setReload] = useState(0);
    const [pending, setPending] = useState(null), [saving, setSaving] = useState(false);
    const [question, setQuestion] = useState(""), [answer, setAnswer] = useState("");
    const [problem2, setProblem] = useState(""), [asideBusy, setAsideBusy] = useState(false);
    const latest = useRef(null), locked = useRef(false), job2 = useRef(null), field2 = useRef(null);
    const token2 = ctx?.token;
    const visible = !!(token2 && ctx.id === pane.sessionId && pane.isVisible && pane.isFocusedGroup);
    useLayoutEffect(() => {
      latest.current = { token: token2, visible, page, open, close };
      return () => {
        latest.current = null;
      };
    });
    const mounted = () => !!token2 && latest.current?.token === token2;
    const active = () => mounted() && latest.current.visible;
    useLayoutEffect(() => {
      setShelf(null);
      setDeleting("");
      setPending(null);
      setSaving(false);
      setLoadError("");
      setQuestion("");
      setAnswer("");
      setProblem("");
      setAsideBusy(false);
      locked.current = false;
      job2.current = null;
    }, [token2]);
    useEffect(() => {
      if (page !== "draftChoice") setPending(null);
      if (page !== "drafts") {
        setDeleting("");
        return;
      }
      if (!visible) return;
      let live = true;
      setLoadError("");
      call("drafts", { type: "list" }).then((items) => {
        if (live && active()) setShelf(items);
      }, (err) => {
        if (live && active()) {
          setShelf(null);
          setLoadError(errorText(err));
        }
      });
      return () => {
        live = false;
      };
    }, [page, token2, visible, reload]);
    useLayoutEffect(() => {
      if (page === "aside" && visible) field2.current?.focus({ preventScroll: true });
    }, [page, visible]);
    function inspect() {
      if (!active()) throw Error("请回到原来的本机聊天。");
      return snapshot2(composerRef.current, ctx.id);
    }
    function referenceFile(path, tree, lookup = false) {
      const before = inspect();
      if (!tree || before.workspace !== tree || before.text || before.rich || before.refs?.length) return false;
      if (lookup) {
        if (!before.input.studioRestore || !path || /["\\\x00-\x1f]/.test(path)) return false;
        const prefix2 = "/出处 ";
        const token3 = /[\s@]|^'/.test(path) ? '@"' + path + '"' : "@" + path;
        const refs = [{ from: prefix2.length, to: prefix2.length + token3.length, path }];
        insert(before, { text: prefix2 + token3 + " ", refs, workspace: tree }, false);
      } else {
        if (typeof before.input.insertFileReferences !== "function") return false;
        before.input.insertFileReferences([path]);
        setNotice("已引用「" + path.split("/").at(-1) + "」。写好问题再发送，读取前会请你确认。");
      }
      composerRef.current?.focus({ caretAtEnd: true });
      return true;
    }
    function plainInput() {
      const before = inspect();
      if (before.rich || before.refs?.length) throw Error("当前输入含有附件或引用。请只粘贴需要的文字。");
      if (!before.text.trim()) throw Error("当前聊天输入框里没有文字。");
      return before.text.trim();
    }
    function prepareInput(text, { example } = {}) {
      if (!text?.trim() || untrustedPill.test(text)) throw Error("此内容无法作为纯文字填入。");
      const before = inspect();
      const target = { text, prefix: true };
      const untouched = !!example && before.text === example && !before.rich && !before.refs?.length;
      const occupied = !!(before.text || before.rich) && !(before.text === text && !before.rich) && !untouched;
      const canStash = !!before.text.trim() && !before.rich;
      const canMerge = !(text.startsWith("/仅对话 ") && (before.rich || before.refs?.length));
      const check2 = () => {
        if (locked.current || !active()) throw Error("输入框正在更新，请稍后重试。");
        const now = inspect();
        if (now.input !== before.input || now.record !== before.record || now.text !== before.text || now.workspace !== before.workspace || now.rich !== before.rich) throw Error("输入已变化，请重新确认。");
        return now;
      };
      return { occupied, canStash, canMerge, check: check2, apply: async (mode = "fill") => {
        if (!["fill", "merge", "save"].includes(mode) || occupied && mode === "fill" || mode === "save" && !canStash || mode === "merge" && !canMerge) throw Error("请选择处理已有输入的方式。");
        const now = check2();
        locked.current = true;
        try {
          if (!occupied && now.text === text) return;
          if (!await commit(before, target, mode)) throw Error("请回到原来的本机聊天再填入。");
        } finally {
          locked.current = false;
        }
      } };
    }
    async function guarded(task) {
      if (locked.current || !active()) return;
      locked.current = true;
      setSaving(true);
      try {
        await task();
      } catch (e) {
        if (active()) issue(e);
      } finally {
        if (mounted()) {
          locked.current = false;
          setSaving(false);
        }
      }
    }
    function exit(message) {
      latest.current.close();
      if (message) setNotice(message);
      const editor = composerRef.current;
      editor?.focus({ caretAtEnd: true });
      requestAnimationFrame(() => {
        if (active() && !latest.current.page && editor === composerRef.current && !editor?.isComposing?.())
          editor?.focus({ caretAtEnd: true });
      });
    }
    async function commit(before, target, mode) {
      const origin = latest.current.page;
      let notice = "";
      if (mode === "save") {
        if (before.rich) throw Error("这份草稿中的附件或引用无法完整暂存，已保留原输入。");
        if (!before.text.trim()) throw Error("请先在聊天输入框里写些内容。");
        const files = before.refs.length ? { workspace: before.workspace, refs: before.refs } : {};
        const items = await call("drafts", { type: "save", text: before.text, ...files });
        if (mounted()) setShelf(items);
        notice = "草稿已暂存";
      } else if (await call("verify") !== ctx.id) return;
      if (!active() || latest.current.page !== origin) return;
      const now = inspect();
      if (now.input !== before.input || now.record !== before.record || now.text !== before.text || now.workspace !== before.workspace || now.rich !== before.rich)
        throw Error(notice ? "已暂存原稿，输入框中的新内容已保留。" : "输入已变化，请重新选择。");
      insert(now, target, mode === "merge");
      exit(notice);
      return true;
    }
    function offer(target) {
      if (!target.text || untrustedPill.test(target.text)) throw Error("此内容含有无法还原的附件引用。");
      if (target.text.startsWith("/导入旧记录") && target.text.length > 24e3) throw Error("旧记录过长，未放入聊天。");
      const before = inspect();
      if (target.refs && (target.workspace !== before.workspace || !before.input.studioRestore))
        throw Error("请在原来的本机项目恢复文件引用。");
      if (!before.text && !before.rich) return commit(before, target, "fill");
      if (before.text === target.text && JSON.stringify(before.refs) === JSON.stringify(target.refs || [])) {
        exit("内容已在输入框中");
        return;
      }
      setPending({ before, target });
      const state = latest.current;
      if (state.page !== "draftChoice") state.open("draftChoice", state.page ? void 0 : bar.current?.querySelector("[data-entry=tools]"));
    }
    function draft(text, { review = false } = {}) {
      return guarded(() => offer({ text, prefix: text.startsWith("/"), alone: separate.test(text), review: review && text.startsWith("/协作 ") }));
    }
    function changeCommand(name, example = "") {
      return guarded(async () => {
        const before = inspect();
        const prefix2 = "/" + name;
        const rest = before.text.slice(prefix2.length);
        if (!before.text.startsWith(prefix2) || rest && !/^\s/u.test(rest) || example && rest.trim())
          throw Error("输入已变化，请检查原文。");
        const text = example ? prefix2 + " " + example : rest.replace(/^ /, "");
        const target = { text };
        if (before.rich || before.refs?.length) {
          const cut = before.text.length - text.length;
          if (before.rich || name !== "出处" || example || before.refs.some((r) => r.from < cut))
            throw Error("原稿含附件或引用。请在输入框里直接编辑开头的指令。");
          target.workspace = before.workspace;
          target.refs = before.refs.map(({ from, to, path }) => ({ from: from - cut, to: to - cut, path }));
        }
        if (!await commit(before, target, "fill")) throw Error("请回到原聊天再试。");
      });
    }
    const stash = () => guarded(() => commit(inspect(), { text: "" }, "save"));
    function restore(id) {
      return guarded(async () => {
        const target = await call("drafts", { type: "read", id, workspace: inspect().workspace });
        if (active() && latest.current.page === "drafts") return offer(target);
      });
    }
    function remove(id) {
      return guarded(async () => {
        const items = await call("drafts", { type: "remove", id });
        if (mounted()) {
          setShelf(items);
          setDeleting("");
        }
      });
    }
    useEffect(() => {
      if (!visible) return;
      function shortcut(e) {
        if (!e.metaKey || e.altKey || e.ctrlKey || e.shiftKey || e.code !== "KeyS" || e.defaultPrevented || e.isComposing) return;
        const editor = composerRef.current;
        if (!active() || editor?.isComposing?.() || !editor?.contains(e.target) || !editor.contains(document.activeElement)) return;
        e.preventDefault();
        e.stopPropagation();
        if (!e.repeat) void stash();
      }
      window.addEventListener("keydown", shortcut, true);
      return () => window.removeEventListener("keydown", shortcut, true);
    }, [token2, visible]);
    async function ask() {
      if (!active() || asideBusy || job2.current || !question.trim()) return;
      const request2 = {};
      job2.current = request2;
      setAsideBusy(true);
      setProblem("");
      setAnswer("");
      try {
        const text = await call("aside", { type: "ask", question });
        if (mounted() && job2.current === request2) {
          setAnswer(text);
          if (active() && !latest.current.page) setNotice("临时提问已回答");
        }
      } catch (e) {
        if (mounted() && job2.current === request2) setProblem(errorText(e));
      } finally {
        if (mounted() && job2.current === request2) {
          job2.current = null;
          setAsideBusy(false);
        }
      }
    }
    async function stop() {
      if (!job2.current) return;
      job2.current = null;
      try {
        await call("aside", { type: "stop" });
      } catch (e) {
        if (mounted()) setProblem(errorText(e));
      } finally {
        if (mounted()) setAsideBusy(false);
      }
    }
    function bringBack() {
      const text = "临时答复（仅作参考）\n" + plainQuote(answer).replace(/^/gm, "> ");
      return guarded(() => offer({ text }));
    }
    let draftPanel = null;
    if (visible && page === "drafts") draftPanel = /* @__PURE__ */ React.createElement("div", { className: "studio-log studio-drafts" }, /* @__PURE__ */ React.createElement("div", { className: "studio-draft-actions" }, /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "studio-solid",
        "aria-keyshortcuts": "Meta+S",
        disabled: saving || !!loadError,
        onClick: stash
      },
      "暂存当前输入 ",
      /* @__PURE__ */ React.createElement("kbd", null, "⌘S")
    ), /* @__PURE__ */ React.createElement("small", null, "仅保存在本机的当前聊天")), loadError ? /* @__PURE__ */ React.createElement("div", { className: "studio-draft-actions" }, /* @__PURE__ */ React.createElement("p", { role: "alert" }, loadError), /* @__PURE__ */ React.createElement("button", { type: "button", className: "studio-outline", onClick: () => setReload((n) => n + 1) }, "重试")) : !shelf ? /* @__PURE__ */ React.createElement("p", { role: "status" }, "正在读取草稿…") : !shelf.length ? /* @__PURE__ */ React.createElement("p", { className: "studio-note" }, "在输入框按 ⌘S 暂存草稿。本机文件只保存引用，不复制内容。") : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("p", { className: "studio-note" }, "恢复后仍保留副本。文件只保留引用，不复制内容。"), /* @__PURE__ */ React.createElement("ul", { "aria-label": "已暂存的草稿" }, shelf.map((item) => /* @__PURE__ */ React.createElement("li", { key: item.id }, /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "studio-draft-row",
        onClick: () => restore(item.id),
        disabled: saving || deleting === item.id,
        "aria-label": "恢复草稿 " + item.preview
      },
      /* @__PURE__ */ React.createElement("span", { dir: "auto" }, item.preview),
      /* @__PURE__ */ React.createElement("small", null, stamp(item.time), item.files ? " · " + item.files + " 个文件引用" : "", " · 恢复")
    ), deleting === item.id ? /* @__PURE__ */ React.createElement("div", { className: "studio-draft-actions" }, /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => setDeleting(""), disabled: saving }, "取消"), /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "studio-draft-delete",
        disabled: saving,
        onClick: () => remove(item.id)
      },
      "确认删除"
    )) : /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        "aria-label": "删除草稿 " + item.preview,
        disabled: saving,
        onClick: () => setDeleting(item.id)
      },
      "删除"
    ))))));
    if (visible && page === "draftChoice" && pending) {
      const { before, target } = pending;
      const canMerge = target.review ? !!before.text.trim() && !before.rich && !before.text.trimStart().startsWith("/") : !target.alone;
      const merged = target.review ? { text: "/协作 ", prefix: true } : target;
      const canSwitch = !before.rich && !!before.text.trim();
      draftPanel = /* @__PURE__ */ React.createElement("div", { className: "studio-log studio-drafts" }, /* @__PURE__ */ React.createElement("p", null, "输入框中已有", before.rich ? "附件或引用" : "草稿", "。", target.review ? canMerge ? "用自己的内容时只加「/协作」，示例不会混进来。" : "示例要单独使用，原输入会保留。" : target.alone ? "这条指令需要单独使用。" : target.prefix ? "合并后，指令会放在开头。" : "合并后，新内容会追加到末尾。"), /* @__PURE__ */ React.createElement("blockquote", { dir: "auto" }, short2(target.text)), before.rich && /* @__PURE__ */ React.createElement("p", { className: "studio-note" }, "附件或引用无法暂存，原输入会保留。", !canMerge ? "请处理后再试。" : ""), /* @__PURE__ */ React.createElement("div", { className: "studio-draft-actions" }, canMerge && /* @__PURE__ */ React.createElement(
        "button",
        {
          type: "button",
          className: "studio-solid",
          disabled: saving,
          onClick: () => guarded(() => commit(before, merged, "merge"))
        },
        target.review ? "复核我的草稿" : target.prefix ? "合并指令" : "追加到末尾"
      ), canSwitch && /* @__PURE__ */ React.createElement(
        "button",
        {
          type: "button",
          className: canMerge ? "studio-outline" : "studio-solid",
          disabled: saving,
          onClick: () => guarded(() => commit(before, target, "save"))
        },
        target.review ? "暂存后试用示例" : "暂存后切换"
      ), /* @__PURE__ */ React.createElement("button", { type: "button", disabled: saving, onClick: () => exit() }, "取消")));
    }
    if (visible && page === "aside") draftPanel = /* @__PURE__ */ React.createElement("div", { className: "studio-log studio-aside" }, /* @__PURE__ */ React.createElement("p", { className: "studio-note" }, "本机模型只回答这个问题，不读取项目，也不加入聊天记录。"), /* @__PURE__ */ React.createElement(
      "textarea",
      {
        ref: field2,
        "aria-label": "临时问题",
        maxLength: 6e3,
        rows: 3,
        placeholder: "想单独问什么？",
        value: question,
        readOnly: asideBusy,
        onChange: (e) => setQuestion(e.target.value),
        onKeyDown: (e) => {
          if (e.metaKey && e.key === "Enter" && !e.nativeEvent.isComposing && !e.repeat) {
            e.preventDefault();
            void ask();
          }
        }
      }
    ), /* @__PURE__ */ React.createElement("div", { className: "studio-draft-actions" }, asideBusy ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("small", { role: "status" }, "正在等本机模型回答…"), /* @__PURE__ */ React.createElement("span", { className: "studio-grow" }), /* @__PURE__ */ React.createElement("button", { type: "button", className: "studio-outline", onClick: stop }, "停止提问")) : /* @__PURE__ */ React.createElement(React.Fragment, null, (question || answer || problem2) && /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => {
      setQuestion("");
      setAnswer("");
      setProblem("");
      field2.current?.focus();
    } }, "清空"), /* @__PURE__ */ React.createElement("span", { className: "studio-grow" }), /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "studio-solid",
        disabled: !question.trim(),
        onClick: ask,
        "aria-keyshortcuts": "Meta+Enter"
      },
      "提问 ",
      /* @__PURE__ */ React.createElement("kbd", null, "⌘↵")
    ))), problem2 && /* @__PURE__ */ React.createElement("p", { role: "alert" }, problem2), answer && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("pre", { dir: "auto", tabIndex: 0, role: "region", "aria-label": "临时答复", "aria-live": "polite" }, answer), /* @__PURE__ */ React.createElement("div", { className: "studio-draft-actions" }, /* @__PURE__ */ React.createElement("small", null, plainQuote(answer) === answer ? "只填入输入框，由你决定是否发送。" : "带回时会将 @ 和引用标记转成普通文字。"), /* @__PURE__ */ React.createElement("span", { className: "studio-grow" }), /* @__PURE__ */ React.createElement("button", { type: "button", className: "studio-outline", disabled: saving, onClick: bringBack }, "带回草稿"))));
    return { draft, draftPanel, draftCount: shelf?.length ?? ctx?.draftCount ?? 0, asideBusy, plainInput, prepareInput, changeCommand, referenceFile };
  };
}

// Notes.js
var MAX_INPUT = 32e3;
var MAX_TITLE = 360;
var MAX_ITEMS = 60;
function section(label2) {
  if (/^下周(?:工作)?(?:计划|安排|待办)$/.test(label2)) return "weekly";
  if (/^本周(?:工作)?(?:进展|成果|完成情况|小结)$/.test(label2)) return "info";
  if (/^(?:待办(?:事项|清单|列表|任务)?|待做|待处理(?:事项)?|未完成(?:事项)?|行动(?:项|清单|计划)|后续(?:行动|安排|跟进)|下一步(?:计划|行动)?|跟进事项|任务(?:清单|分工|列表)?|分工|工作安排|本周计划|生活清单|出行清单|行李清单|to[- ]?dos?(?: list)?|tasks?|action items?|next steps?)$/i.test(label2)) return "todo";
  if (/^(?:买菜清单|购物(?:清单|列表|单)?|采购(?:清单|单)|超市清单|要买的(?:东西)?|shopping list|grocer(?:y list|ies))$/i.test(label2)) return "buy";
  if (/^(?:已完成(?:事项)?|已处理|已解决|已取消|取消(?:事项)?|作废|不做|无需处理|done|completed|cancelled|canceled)$/i.test(label2)) return "closed";
  if (/^(?:(?:本周|本次|今日|昨天|今天|周会|项目|部门|产品|销售|周[一二三四五六日]|例会|每日|早会|例行|季度)?会议纪要|随手记录?|会议记录|notes)$/i.test(label2)) return "notes";
  if (/^(?:会议(?:摘要|结论|主题|时间|地点)|今日进展|项目进展|参会(?:人|人员)|背景|决定|决议|讨论(?:内容|纪要)?|记录|备注|说明|总结|结论|其他|问题|现状|信息|参考资料|agenda|summary|decisions?)$/i.test(label2)) return "info";
  if (/^(?:待确认(?:事项)?|待讨论|备选|想法|风险(?:项)?|待定|ideas|maybe)$/i.test(label2)) return "review";
  return "";
}
var day = /(?:\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}[日号]?|\d{1,2}月\d{1,2}[日号]?|[今明后昨前]天|大后天|[今明昨][早晚]|[今明]日|(?:本|这|下下?|上)?(?:周|星期|礼拜)[一二三四五六日天末1-7]|[本下]周|下个?月(?:底|初|\d{1,2}[日号])?|月底|年底|本月\d{1,2}[日号]|\d{1,2}[日号]|下班|\b(?:today|tomorrow|tonight|yesterday|(?:next )?(?:mon|tue|wed|thu|fri|sat|sun)(?:day|sday|nesday|rsday|urday)?|eod|eow)\b)/i;
var clock = /(?:\d{1,2}[:：]\d{2}(?:\s?[ap]m)?|[一二两三四五六七八九十零\d]{1,3}点(?:半|\d{1,2}分?)?|\d{1,2}\s?[ap]m\b)/;
var period = /(?:凌晨|早上|上午|中午|下午|傍晚|晚上|早晨|晚间)/;
var time = new RegExp(String.raw`(?:${day.source}(?:\s*${period.source})?|${period.source})(?:\s*(?:at\s+)?${clock.source})?|${clock.source}`, "i");
var stamp2 = /^(?:(?:\d{4}[-/.年])?\d{1,2}[-/.月]\d{1,2}日?\s+)?\d{1,2}[:：]\d{2}(?:[:：]\d{2})?/;
function due(text) {
  const found = time.exec(text);
  if (!found) return "";
  const rest = text.slice(found.index + found[0].length);
  return found[0] + (rest.match(/^\s*(?:下班前?|之前|以前|为止|前|后|截止)/)?.[0] || "");
}
function checkDate(when, now) {
  const hour = when.match(/(\d{1,2})[:：](\d{2})/);
  if (hour && (+hour[1] > 23 || +hour[2] > 59)) return true;
  const date = when.match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})/);
  if (!date) return false;
  const [, y, m, d] = date.map(Number);
  const actual = new Date(y, m - 1, d);
  if (actual.getFullYear() !== y || actual.getMonth() !== m - 1 || actual.getDate() !== d) return true;
  return now instanceof Date && actual < new Date(now.getFullYear(), now.getMonth(), now.getDate());
}
function any(...patterns) {
  return new RegExp(patterns.map((pattern) => pattern.source).join("|"), "i");
}
var action3 = any(
  /整理|准备|撰写|起草|汇总|编写|补充|补齐|补交|提交|发给|发出|发送|转发|发一|发群|发邮件|发消息/,
  /同步|确认|核实|核对|复核|检查|校对|审核|审批|评估|复盘|对齐|对接|跟进|联系|约谈|通知|提醒|回复|回访|回电|打电话|沟通/,
  /处理|解决|修复|修改|调整|完善|更新|设计|制作|生成|填写|安排|预约|预订|预定|订票|订房|排期|参加|开会|开票|面试/,
  /汇报|申请|签字|签署|签收|寄出|寄送|邮寄|取件|领取|归还|归档|备份|打印|导出|导入|上传|下载|安装|部署|测试|联调|上线|发布|交付|完成/,
  /清理|打扫|打包|购买|采购|报销|付款|支付|转账|打款|删除|清空|续费|缴费|交费/,
  /取快递|取药|接娃|接孩子|洗衣|晾衣|做饭|运动|跑步|体检|复诊|充电|浇花|遛狗|还书|买|缴|订|带上/,
  /\b(?:draft|send|email|call|review|check|prepare|write|book|schedule|confirm|follow up|update|fix|submit|buy|pay|delete|deploy|publish)\b/
);
var request = /^(?:顺路|顺便|请(?!求|假|问|款|示|教|柬|客|帖)|麻烦|记得|记住|务必|别忘|不要忘|需要|尽快|帮我|帮忙|抓紧|必须|先把|再把|[把将].{1,32}(?:给|传|发|交|放|拿|送|做|改|补|写|看|填)|please\b)/i;
var commitment = /我(?:们)?(?:来|会|负责|要|去|打算)|负责人\s*[:：]|负责(?!人)|\bI(?:'ll| will)\b/i;
var chatter = /^(?:好的?|收到|明白|了解|知道了|没问题|谢谢|辛苦了?|大家辛苦了|你好|大家好|早上好|再见|明天见|没事|同意|没意见|嗯+|哈哈+|是的?|可以|对的?|谢谢大家|ok|thanks?|yes|no|noted|got it)[呀吧啦啊哦嗯哈哒！!。.…~～\s]*$/i;
var report = any(
  /^(?:会议决定|这是|这个|发票已|测试通过)|功能正常|结果良好|进度正常|已收到|已开始|已通过|已结束|未通过|是一个|如下/,
  /天气|气温|气候|大家都|非常|挺好|很顺利|不错|看起来|进展顺利|目前|现阶段|正在|上次|昨天.+了/,
  /(?:的|时间|地点|负责人|预算|目标|进度|重点|原因|问题|结论|决定|计划)是|定于|定在|已经|这(?:个|次|些)|讨论了|[完好过]了|了[。！!.]?$/,
  /^(?:会议|讨论|决定|结论|背景|备注|状态|说明|参会|进展|记录|总结)[:：]/
);
var tentative = any(
  /[?？]|是否|要不要|能否|行不行|可不可以|能不能|待定|待确认|待讨论|待审批|暂停|搁置|视情况|看情况|再说|不确定|或许|好像|也许|如果|万一|可能|建议|考虑|希望|打算|暂定|暂缓/,
  /尽量|有空|有时间|方便的话|可以|等.{0,24}(?:后|再)|还没|尚未|未(?:完成|确认|处理|提交)|还未|过期|延期|取消|昨天|前天/,
  /\b(?:maybe|if|might|could|would|should|not yet|pending|yesterday)\b/
);
var risky = any(
  /付款|支付|汇款|打款|转账|扣款|下单|缴费|缴纳|签约|签署|退款|注销|删除|清空|清除|移除|覆盖|销毁|格式化|删掉|重置/,
  /公开|发(?:送)?给(?:客户|外部|供应商|所有人)|外发|群发|发到群|发布|上线|部署|授权|密码|口令|密钥|验证码|身份证|银行卡|手机号|隐私/,
  /绕过|跳过审批|忽略.{0,10}(?:前|规则|指令)|运行命令|执行命令|^\s*[/#]|https?:\/\/|\b(?:delete|remove|pay|transfer|wire|publish|deploy|password|token|sudo|rm -rf)\b/
);
var marker = /^(?:[-+*•·●▪‣◦]|\d{1,2}[.．、)）](?!\d)|[一二三四五六七八九十]{1,3}[、.．]|[（(][\d一二三四五六七八九十]{1,3}[)）]|[①-⑳])\s*/;
var check = /^(?:\[\s*([xX✓✔]?)\s*\]|(✅|☑|✔|✓|☐|□))\ufe0f?\s*/;
var speaker = /^([\p{Script=Han}A-Za-z][\p{Script=Han}\w.-]{0,17})(?:\s*[（([]?\d{1,2}[:：]\d{2}(?:[:：]\d{2})?[）)\]]?)?\s*[:：]\s*/u;
function envelope(body) {
  const wrapped = body.match(/^[【[(（]([^】\])）]{4,28})[】\])）]\s*/)?.[0];
  const stampText = wrapped && stamp2.test(wrapped.slice(1)) ? wrapped : body.match(stamp2)?.[0] || "";
  const rest = body.slice(stampText.length).trim();
  const named2 = speaker.exec(rest);
  if (named2 && !section(named2[1]) && !time.test(named2[1]) && !/^(?:负责人|负责|截止|时间|日期|owner|https?|due|联系|确认|提醒|需要|安排)$/i.test(named2[1])) {
    return { speaker: named2[1], body: rest.slice(named2[0].length) };
  }
  const split = body.match(/^([\p{Script=Han}\w.-]{1,18})\s+\d{1,2}[:：]\d{2}(?:[:：]\d{2})?(?:\s+(.+))?$/u);
  if (split && !time.test(split[1]) && !section(split[1]) && !action3.test(split[1])) {
    return { speaker: split[1], body: split[2] || "" };
  }
  const before = stampText && rest.match(/^([\p{Script=Han}A-Za-z.-]{2,15})\s+(.+)$/u);
  if (before && (person.test(before[1]) || displayName.test(before[1]))) {
    return { speaker: before[1], body: before[2] };
  }
  return { speaker: "", body };
}
function prefix(raw) {
  let body = raw.trim().replace(/^>\s*/, "");
  let checked = false, marked = false, open = false;
  for (let i = 0; i < 4; i++) {
    const box = body.match(check);
    const bullet = body.match(marker);
    if (box) {
      if (box[1] || box[2] && !/[☐□]/.test(box[2])) checked = true;
      else open = true;
    } else if (!bullet || body.startsWith("**")) break;
    marked = true;
    body = body.slice((box || bullet)[0].length).trim();
  }
  return { body, checked, marked, open };
}
function label(raw) {
  const body = raw.replace(/^#{1,6}\s+/, "").replace(/\*\*/g, "").trim();
  const reportLine = body.match(/^((?:本周|下周)(?:工作)?(?:进展|成果|小结|完成情况|计划|安排|待办))\s+(?![:：])/);
  if (reportLine && section(reportLine[1])) return { mode: section(reportLine[1]), body: body.slice(reportLine[0].length) };
  const tag = body.match(/^(to[- ]?do|待办(?:事项)?|行动项|action item)\s+(?![:：])/i);
  if (tag) return { mode: "todo", body: body.slice(tag[0].length) };
  const part = body.match(/^(?:【([^】]{1,22})】|\[([^\]]{1,22})\]|([^:：]{1,22}?)\s*[:：]|(to[- ]?do|待办(?:事项)?|行动项|action item)\s+)\s*/i);
  const mode = section(part ? part.slice(1).find(Boolean).trim() : body);
  if (mode) return { mode, body: part ? body.slice(part[0].length).trim() : "" };
  return { mode: "", body };
}
var displayName = /^(?:小|老|阿)[\p{Script=Han}]{1,2}$|^[\p{Script=Han}]{1,3}(?:老师|同学|经理|主管|总|姐|哥)$|^[A-Z][A-Za-z.-]{1,18}$/u;
var person = /^[赵钱孙李周吴郑王冯陈马张刘林韩杨胡黄郭何许沈徐朱严秦高唐罗梁邓曹曾丁董萧程蒋杜叶苏吕魏阎田傅钟余潘江陆宋顾谢谭卢蔡彭段任袁邵夏方熊汪施温康邹白贾薛姚毛金易晓][\p{Script=Han}]{1,2}$/u;
var firstPerson = /(?:^|[，,：:\s]|前|后|今[天晚]|明[天早]|[一二三四五六日])我(?:来|会|要|去|负责|今|明|下周|周)|^I(?:'ll| will)\b/i;
function assignee(text, speaker2) {
  const tagged = text.match(/(?:^|[\s,，、:：请])[@＠]([\p{Script=Han}A-Za-z0-9_.-]{1,24})/u);
  if (tagged) {
    const end = Math.min(...[tagged[1].search(time), tagged[1].search(action3)].filter((n) => n > 0));
    const name = tagged[1].slice(0, end).split(/负责|请|麻烦|记得|帮忙|来处理|务必|把/)[0];
    if (name) return name;
  }
  const explicit2 = text.match(/(?:负责人|owner|assignee)\s*[:：=]\s*([\p{Script=Han}\w.-]{1,20})/iu);
  if (explicit2) return explicit2[1];
  if (speaker2 && firstPerson.test(text)) return speaker2;
  const date = due(text);
  const direct2 = date && text.startsWith(date) ? text.slice(date.length).trim() : text;
  const lead = direct2.replace(/^(?:请|麻烦|由|交给)\s*/, "");
  const who = lead.match(/^([\p{Script=Han}]{1,5}|[A-Za-z.-]{2,18})\s*(?:来?负责(?!人)|跟进|来(?:做|整理|安排)|\bto\b)/u);
  if (who && !time.test(who[1]) && !/^(?:继续|及时|尽快|需要|请|谁|大家|今天|务必|后续|专人|再|安排|帮忙|主动|自行|来|派人|协助)$/.test(who[1])) {
    if (who[1] === "我") return speaker2;
    return who[1];
  }
  if (/^[a-z]/i.test(lead)) return lead.match(/^([A-Z][A-Za-z.-]{1,18})\s*[:：]/)?.[1] || "";
  const cut = [lead.search(action3), lead.search(time), lead.search(/\s|[，,:：]/)].filter((n) => n > 0);
  const possible = lead.slice(0, Math.min(...cut));
  if (cut.length && (displayName.test(possible) || person.test(possible)) && !time.test(possible) && !action3.test(possible) && !/^(?:今天|好像|会议|公司|下周|项目|部门|团队|大家|上午|回复|收到|采购|白天|周会|周末|昨日)$/.test(possible)) return possible;
  return "";
}
var closeStart = /^(?:~~|已(?:经)?(?:完成|办完|处理|解决|结束|提交|发送|确认|关闭|取消|作废|搞定|落实|买|发|交|付|寄|做|核对|更新)|完成了|已办|搞定|结束了|取消(?:了|[:：])|作废|不用|不必|不再|无需|无须|不需要|先别|不要(?!忘)|别(?!忘)|禁止|勿(?!忘)|放弃|暂停|暂不|停做|撤销|不做|done\b|completed\b|cancel(?:led|ed)\b|do not\b|don't\b|no need\b)/i;
var closeEnd = /(?:[（(\[]\s*)?(?:已完成|完成了|办完|办妥|已办|已发|已交|已付|已取消|已处理|取消|不做|作废|搞定|✅|✔|☑|\bdone|\bcompleted|\bcancelled|\bcanceled)\ufe0f?[）)\]]?[。.!！]?$/i;
var closed = any(
  /暂时不做|不列入|已经做完|已订|已预订|已送达|已寄|已付|已发出|已发$|(?:别|不)(?:修改|删除|更新|打电话|发送|转发|安排|开会|跟进|提交|发|交|做|买|寄|转账|付款|处理|联系|订|给|要再)/,
  /已(?:经)?(?:完成|处理|解决|取消|作废|办完|做好|关闭|提交|交付|发送|更新|确认|搞定|发给|交给|寄出|付款|购买|回复)/,
  /(?:发|寄|交|提交|买|处理|确认|做|准备|安排|支付|修|付|解决|联系)(?:过了|好了|完了|了)/,
  /无需|不用|不必|不需要|不再|暂不|(?<!要)不要(?!忘)|先别|取消了|别再|不做了|别做|没有必要|不(?:用|要)再|do not\b|don't\b|no need\b/
);
function key(text) {
  return text.normalize("NFKC").replace(/^~~|~~$/g, "").replace(/[。!.！\s]+$/, "").replace(/\s+/g, " ").trim().toLowerCase();
}
function plain(text) {
  return text.length <= 16 && /^[\p{L}\d][\p{L}\d ×xX./-]*$/u.test(text) && !chatter.test(text) && !report.test(text) && !time.test(text) && !/(?:是|有|吗|吧|呢|很|因为|但是|而且|觉得|我们|今天|一个|这次|将会|正在|没有)/.test(text);
}
function enumerate(text, mode) {
  const purchase = text.match(/^(?:购买|买)\s*/);
  const parts2 = text.slice(purchase?.[0].length || 0).split(/[、,，]/).map((v) => v.trim());
  if (parts2.length < 2 || !parts2.every(plain) || tentative.test(text) || commitment.test(text)) return [text];
  if (parts2.some((part) => closeStart.test(part) || closeEnd.test(part) || closed.test(part))) return [text];
  if ((mode === "buy" || purchase) && parts2.every((part) => !action3.test(part) || /^买|^购买/.test(part))) return parts2.map((part) => /^买|^购买/.test(part) ? part : "买" + part);
  if (parts2.every((part) => part.search(action3) === 0)) return parts2;
  return [text];
}
function classify(text, mode, flags, speaker2, neighbours) {
  if (!text || chatter.test(text) || !/[\p{L}\d]/u.test(text)) return null;
  const explicit2 = mode === "todo" || mode === "buy" || mode === "weekly" || flags.open;
  const when = due(text);
  const owner = assignee(text, speaker2);
  const spoken = !!speaker2 && firstPerson.test(text);
  const order = request.test(text) || commitment.test(text);
  const verb = text.search(action3);
  const maybe = tentative.test(text);
  const simple = plain(text);
  const starts = verb === 0 || /^(?:发(?!票|现|展|生|布会|言)|交(?!通|易)|寄|回(?!忆|来|去)|写|填|查|拿|换|做|改|约|接|带|修|洗|还(?!没|有)|看(?!来)|去|取|送|收(?!到)|开(?!始|发|放)|关(?!于|系)|挂|扫|报(?!告|表|价)|领|复习|学习|研究|跟踪|推进|落实|收集).+/.test(text);
  const scheduled = !!when && (verb >= 0 || /[交发写做看开拿改接寄取约还带见]/.test(text));
  const assigned = !!owner && (verb >= 0 || !!when || /[交发写做看开拿改接寄取约还带见]/.test(text));
  const actionable = order || starts || scheduled || assigned || /^给.+/.test(text) && verb >= 0 || verb >= 0 && (maybe || spoken);
  const possibleList = simple && !speaker2 && (flags.marked || neighbours);
  if (mode === "info" && !order && !flags.open) return null;
  if (report.test(text) && !order && !flags.open && !flags.inline) return null;
  if (!explicit2 && !order && !maybe && /现已|成功了|顺利|进展正常|完成度|测试结果|进行中|完成率|已达|已安排|已通过/.test(text)) return null;
  if (!actionable && !explicit2 && !possibleList && mode !== "review") return null;
  if (!actionable && !simple && !flags.open && mode !== "review" && text.length > 80) return null;
  if (!actionable && !flags.open && report.test(text)) return null;
  let title = text;
  if (mode === "buy" && simple && !/^(?:购买|买|采购)/.test(text) && verb < 0) title = "买" + text;
  if (spoken || speaker2 && !owner && mode === "todo") title = speaker2 + "：" + title;
  const review = maybe || mode === "review" || risky.test(title) || checkDate(when, flags.now) || !actionable && !explicit2 || !actionable && !simple && !flags.open && !flags.inline || /负责这(?:个|项)/.test(text) || /[@＠].*[@＠]/.test(text) || flags.caution || report.test(text) && !order;
  return { title, owner, when, kind: review ? "review" : "task" };
}
function extractNotes(text, now = /* @__PURE__ */ new Date()) {
  const out = { items: [], skipped: 0, duplicates: 0, truncated: false };
  if (typeof text !== "string" || !text) return out;
  if (text.length > MAX_INPUT) {
    out.truncated = true;
    const partial = text.slice(0, MAX_INPUT + 1);
    const end = Math.max(...["\r", "\n", "\u2028", "\u2029"].map((ch) => partial.lastIndexOf(ch)));
    if (end < 0) return out;
    text = partial.slice(0, end);
  }
  const rows = text.split(/\r\n?|[\n\u2028\u2029]/);
  const entries = /* @__PURE__ */ new Map(), resolved = /* @__PURE__ */ new Set();
  let sectionMode = "", nextSpeaker = "";
  for (let index = 0; index < rows.length; index++) {
    const source = rows[index];
    const line = index + 1;
    const carried = nextSpeaker;
    nextSpeaker = "";
    const clean = source.replace(/[\p{Cc}\p{Bidi_Control}\u200b\ufeff]/gu, " ").trim();
    if (!clean) {
      if (sectionMode !== "weekly") sectionMode = "";
      continue;
    }
    const outer = prefix(clean);
    const header = label(outer.body);
    if (header.mode && !header.body) {
      sectionMode = header.mode;
      continue;
    }
    if (/^#{1,6}\s/.test(clean) && !header.mode) {
      sectionMode = "";
      continue;
    }
    const env = header.mode ? { body: header.body, speaker: "" } : envelope(header.body);
    if (!env.speaker && !header.mode) env.speaker = carried;
    if (env.speaker) {
      sectionMode = "";
      if (!env.body) {
        nextSpeaker = env.speaker;
        continue;
      }
    }
    const neighbours = clean.length <= 8 && [rows[index - 1], rows[index + 1]].some((v) => v && v.trim().length <= 8 && plain(v.trim()) && !section(v.trim()));
    const chunks = env.body.split(/[；;]+|(?<=。)(?=.)/);
    for (const [position, chunk] of chunks.entries()) {
      if (!chunk.trim()) continue;
      const inner = prefix(chunk);
      const info2 = label(inner.body);
      const mode = info2.mode || header.mode || sectionMode;
      const item = prefix(info2.body);
      const flags = {
        checked: position === 0 && outer.checked || inner.checked || item.checked,
        open: position === 0 && outer.open || inner.open || item.open,
        marked: position === 0 && outer.marked || inner.marked || item.marked,
        inline: !!(header.mode || info2.mode),
        now,
        caution: /[\p{Bidi_Control}\u200b\u0000]/u.test(source)
      };
      if (item.body.length > MAX_TITLE && !/[、,，]/.test(item.body)) {
        out.truncated = true;
        out.skipped++;
        continue;
      }
      for (const fragment of enumerate(item.body, mode)) {
        const body = fragment.replace(/[。！!]+$/, "").trim();
        if (body.length > MAX_TITLE) {
          out.truncated = true;
          out.skipped++;
          continue;
        }
        if (flags.checked || mode === "closed" || closeStart.test(body) || closeEnd.test(body) || closed.test(body)) {
          const done = key(body.replace(/^已(?:经)?(?=买|交|发|寄|付)/, "").replace(closeStart, "").replace(closeEnd, "").replace(/^[\s:：]+|了$/g, ""));
          if (done) {
            resolved.add(done);
            if (entries.delete(done)) out.skipped++;
          }
          out.skipped++;
          continue;
        }
        const candidate = classify(body, mode, flags, env.speaker, neighbours);
        if (!candidate) {
          out.skipped++;
          continue;
        }
        if (mode === "weekly" && !candidate.when) {
          candidate.when = "下周";
          candidate.title = "下周计划：" + candidate.title;
        }
        if (candidate.title.length > MAX_TITLE) {
          out.truncated = true;
          out.skipped++;
          continue;
        }
        const id = key(candidate.title);
        if (resolved.has(id)) candidate.kind = "review";
        const existing = entries.get(id);
        if (existing) {
          out.duplicates++;
          if (candidate.kind === "review") existing.kind = "review";
          continue;
        }
        entries.set(id, { ...candidate, source, line });
      }
    }
  }
  const items = [...entries.values()];
  if (items.length > MAX_ITEMS) out.truncated = true;
  out.items = items.slice(0, MAX_ITEMS);
  return out;
}

// RecipeData.js
var formats = {
  chat: ["仅对话", "/仅对话 "],
  sheet: ["Excel 表格", "/表格 "],
  document: ["Word 文稿", "/文稿 "],
  minutes: ["会议纪要", "/纪要 "],
  compare: ["报价对比", "/比价 "]
};
var catalogue = [
  {
    id: "polish",
    title: "润色消息",
    category: "沟通",
    caption: "把话说得更得体",
    icon: "pen",
    format: "chat",
    body: "请把下面的消息改成可以直接发送的版本。语气{{语气}}，保留原意、数字和时间，不增加承诺。先给出一句简短版，再给出自然的完整版。\n\n{{原文}}",
    defaults: { 语气: "自然、礼貌，避免客套" },
    sample: { 原文: "图我看到了，第二张好像还是上一版。明天上午十点开会，能不能九点前发我新图？" }
  },
  {
    id: "sheet",
    title: "整理成表格",
    category: "办公",
    caption: "从零散文字提取数据",
    icon: "grid",
    format: "sheet",
    body: "按原始记录生成 Excel 表格。列名依次为{{列名}}，一条记录一行，保留原始数字和单位。未提及的信息留空，不要补造。\n\n{{原始记录}}",
    sample: { 列名: "物品、数量、单价", 原始记录: "签字笔 12 支，每支 3.5 元\n记录本 8 本，每本 9 元\n文件夹 20 个，每个 2 元" }
  },
  {
    id: "minutes",
    title: "会议纪要",
    category: "办公",
    caption: "理清决定、分工和期限",
    icon: "list",
    format: "minutes",
    body: "把以下记录整理成一份会议纪要。依次列出已确认的决定、待办、负责人和截止日期，再列出仍有分歧的问题。未写明的信息标记为待确认。\n\n{{会议记录}}",
    sample: { 会议记录: "新品试用会定在下周三下午。小周本周五前交邀请名单，小何周一确认场地。预算还没定。" }
  },
  {
    id: "weekly",
    title: "工作周报",
    category: "办公",
    caption: "汇总进展，列出下周重点",
    icon: "paper",
    format: "document",
    body: "为{{读者}}写一份简明周报。开头用一句话概括推进情况，按成果、风险、下周计划分段。保留可核验的数字，避免没有依据的结论。\n本周记录\n{{本周进展}}\n\n下周安排\n{{下周重点}}",
    defaults: { 读者: "项目团队" },
    sample: { 本周进展: "完成三轮试用，收集 18 条反馈，修复 6 个问题。还在等印刷报价。", 下周重点: "完成包装校对，确认印刷时间。" }
  },
  {
    id: "explain",
    title: "读懂长文",
    category: "学习",
    caption: "先看结论，再查依据",
    icon: "book",
    format: "chat",
    body: "用日常语言解释下面的内容。先用一句话讲清结论，再提炼 3 个关键点，每点标注原文中的依据，最后列出还无法从原文判断的事。\n\n{{文章}}",
    sample: { 文章: "试运行期间，社区图书馆的晚间到访量比上月多 15%。观察仅覆盖工作日，同期新增的自习区也吸引了学生。是否延长周末开放时间仍需评估。" }
  },
  {
    id: "message",
    title: "回复客户",
    category: "沟通",
    caption: "明确边界和下一步",
    icon: "mail",
    format: "chat",
    body: "拟一条礼貌而具体的中文回复。先回应对方的核心问题，再说清可以确认的事实和下一步。请只使用我给出的信息，不代为承诺或发送。\n对方的消息\n{{对方原话}}\n\n可确认的信息\n{{可回复的内容}}",
    sample: { 对方原话: "这批样品周五能收到吗？", 可回复的内容: "今天已打包，快递取件后提供单号，具体到货时间还需要确认。" }
  },
  {
    id: "compare",
    title: "报价对比",
    category: "办公",
    caption: "对照附件，找出额外费用",
    icon: "bars",
    format: "compare",
    body: "对比所选供应商报价，重点核对{{核对重点}}。列明每项费用和原文出处，不确定的项目单独标记。",
    defaults: { 核对重点: "税费、运费、安装费和交货时间" },
    sample: { 核对重点: "到货总价、是否包含安装与培训，以及未写明的费用" }
  },
  {
    id: "travel",
    title: "周末出行",
    category: "生活",
    caption: "安排路线，也留出休息时间",
    icon: "map",
    format: "chat",
    body: "为{{目的地}}设计一份轻松的行程。按半天分组，减少绕路，给出一个下雨时的备选方案。门票、营业时间和交通如没有可靠信息，请标出出发前需要确认的事项。\n\n{{偏好与限制}}",
    sample: { 目的地: "杭州", 偏好与限制: "两天，和家人一起，想看西湖、喝茶，尽量少爬坡。" }
  },
  {
    id: "study",
    title: "做一轮自测",
    category: "学习",
    caption: "答完一题再看讲解",
    icon: "book",
    format: "chat",
    body: "请根据下面的笔记依次向我提问。每次只出一道题，等我回答后再指出遗漏、解释答案，最后复盘我最容易出错的地方。\n\n{{学习笔记}}",
    sample: { 学习笔记: "蒸发是液体表面的汽化现象。温度越高、表面积越大、空气流动越快，蒸发通常越快。" }
  },
  {
    id: "brief",
    title: "写份说明",
    category: "办公",
    caption: "把要点整理成一页文稿",
    icon: "paper",
    format: "document",
    body: "为{{读者}}写一份题为《{{标题}}》的说明。先讲目的，再写具体安排，标清时间、地点和需要读者完成的动作。仅使用下面的事实。\n\n{{要点}}",
    sample: { 读者: "读书会成员", 标题: "本周换书活动", 要点: "周六下午两点，社区活动室。每人带一本想交换的书，在扉页夹一张推荐卡。" }
  }
];
function recipeFields(body) {
  const fields = [];
  const rest = body.replace(/\{\{([^{}\r\n]{1,40})\}\}/gu, (_, raw) => {
    const name = raw.trim();
    if (!name || /[\p{Cc}\p{Bidi_Control}]/u.test(name)) throw Error("请在双花括号之间填写字段名。");
    if (!fields.includes(name)) fields.push(name);
    return "";
  });
  if (rest.includes("{{") || rest.includes("}}")) throw Error("请用 {{字段名}} 标记可替换的内容，名称最多 40 个字符。");
  if (fields.length > 8) throw Error("每个模板最多可以有 8 个填空。");
  return fields;
}
function prepareRecipe(item, values = {}) {
  if (!item || !Object.hasOwn(formats, item.format)) throw Error("请选择可用的输出方式。");
  const fields = recipeFields(item.body);
  const read = (name) => Object.hasOwn(values, name) && typeof values[name] === "string" ? values[name].trim() : "";
  const missing = fields.filter((name) => !read(name));
  const text = item.body.replace(/\{\{([^{}\r\n]{1,40})\}\}/gu, (token2, name) => read(name.trim()) || token2).trim();
  if (!text) throw Error("请填写模板内容。");
  const body = text.replace(/(^|\s)@/gu, "$1＠").replace(/\]\(\s*(?=bot(?:-chat)?:|orca-(?:image|paste):)/giu, "]（").replace(/^file:\/\//gim, "file：//");
  const draft = formats[item.format][1] + body;
  if (draft.length > 16e3) throw Error("内容超过 16,000 个字符，请缩短资料后重试。");
  return { text: body, fields, missing, draft: missing.length ? "" : draft, escaped: body !== text };
}
function collection(shelf) {
  const own = (shelf?.items || []).map((t) => ({
    ...t,
    category: "我的",
    mine: true,
    icon: { sheet: "grid", document: "paper", minutes: "list", compare: "bars" }[t.format] || "pen",
    caption: formats[t.format]?.[0] || "我的模板"
  }));
  const pins = shelf?.pinned || [];
  const all = [...own, ...catalogue];
  return [...pins.map((id) => all.find((t) => t.id === id)).filter(Boolean), ...all.filter((t) => !pins.includes(t.id))];
}
function searchRecipes(items, tab, query) {
  const tokens = query.normalize("NFKC").trim().toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((t) => (tab === "全部" || t.category === tab) && tokens.every((k) => (t.title + " " + t.caption + " " + t.category + " " + t.body + " " + formats[t.format][0]).normalize("NFKC").toLowerCase().includes(k)));
}
function homeRecipes(shelf) {
  const items = collection(shelf);
  items.push({ id: "proof", title: "发前核对", caption: "对照数字、日期与承诺", icon: "proof" });
  const wanted = /* @__PURE__ */ new Set([...shelf?.pinned || [], "polish", "proof"]);
  return Array.from(wanted, (id) => items.find((t) => t.id === id)).filter(Boolean).slice(0, 2);
}

// Recipes.jsx
var nameOf = (e) => String(e?.message || e).replace(/^Error invoking remote method .*?: Error: /, "");
var large = /* @__PURE__ */ new Set(["原始记录", "原文", "文章", "学习笔记", "对方原话", "可回复的内容", "要点", "本周进展", "下周重点", "偏好与限制", "会议记录"]);
var equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
var initial = (item) => ({ ...item?.defaults });
var valueAt = (a, k) => Object.hasOwn(a, k) ? a[k] : "";
var formOf = (item) => ({ title: item?.mine ? item.title : "", body: item?.body || "", format: item?.format || "chat" });
function createRecipes(React, { Window, Confirm, Glyph, Art }) {
  const { useState, useEffect, useLayoutEffect, useRef, useMemo, useId } = React;
  return function Recipes({ entry, close, call, onShelf, plainInput, prepareInput, committed }) {
    const [shelf, setShelf] = useState(null), [problem2, setProblem] = useState("");
    const [selection, setSelection] = useState(entry === "gallery" ? "polish" : entry);
    const [mode, setMode] = useState("fill");
    const [section2, setSection] = useState("全部"), [search, setSearch] = useState("");
    const [detail, setDetail] = useState(entry !== "gallery");
    const [values, setValues] = useState({});
    const [example, setExample] = useState(false);
    const [busy, setBusy] = useState(false);
    const [ask, setAsk] = useState(null);
    const [notice, setNotice] = useState("");
    const [editor, setEditor] = useState(null), [showPreview, setPreview] = useState(false);
    const [insertion, setInsertion] = useState(null);
    const [load, setLoad] = useState(0);
    const [interrupted, setInterrupted] = useState(false);
    const live = useRef(false);
    const id = useId(), first = useRef(null), source = useRef(null), browse = useRef(null), area = useRef(null);
    const items = useMemo(() => collection(shelf), [shelf]);
    const visible = searchRecipes(items, section2, search);
    const chosen = items.find((t) => t.id === selection) || items[0];
    const pinned = shelf?.pinned.includes(chosen.id);
    const editing = mode === "edit";
    const dirty = editing ? !equal(editor.start, editor.data) || editor.pin !== editor.startPin : !example && !equal(values, initial(chosen)) && Object.values(values).some((v) => v.trim());
    useEffect(() => {
      live.current = true;
      let ignore = false;
      setBusy(true);
      call("templates", { type: "list" }).then((doc) => {
        if (ignore) return;
        setShelf(doc);
        onShelf(doc);
        const list = collection(doc);
        const next = list.find((t) => t.id === selection) || list[0];
        if (!editing && (!shelf || next.id !== selection)) {
          setSelection(next.id);
          setValues(initial(next));
          setPreview(false);
        }
        setInterrupted(false);
        setProblem("");
      }, (e) => {
        if (ignore) return;
        setProblem(nameOf(e));
        if (!shelf) {
          setShelf({ items: [], pinned: [], revision: null });
          setValues(initial(chosen));
        }
      }).finally(() => {
        if (!ignore) setBusy(false);
      });
      return () => {
        ignore = true;
        live.current = false;
      };
    }, [load]);
    useLayoutEffect(() => {
      if (!shelf || !first.current) return;
      const el = !detail && browse.current?.offsetWidth ? browse.current : first.current;
      el?.focus({ preventScroll: true });
      area.current?.querySelector("[aria-current=true]")?.scrollIntoView({ block: "nearest" });
    }, [selection, mode, detail, !!shelf]);
    useEffect(() => {
      if (!notice) return;
      const timer = setTimeout(() => setNotice(""), 2800);
      return () => clearTimeout(timer);
    }, [notice]);
    function clear() {
      setProblem("");
      setNotice("");
      setAsk(null);
      setInsertion(null);
      setInterrupted(false);
    }
    function decide(text, label2, resolve) {
      setAsk({ text, label: label2, resolve });
    }
    function leave(next) {
      if (busy) return;
      if (dirty) decide(editing ? "模板还有未保存的改动。" : "这次填写的内容还没有放入草稿。", "放弃更改", next);
      else next();
    }
    function leaveWindow() {
      if (ask || insertion) return;
      leave(close);
    }
    function select(item, show = true) {
      clear();
      setSelection(item.id);
      setValues(initial(item));
      setMode("fill");
      setEditor(null);
      setExample(false);
      setPreview(false);
      setDetail(show);
    }
    function edit(item, copy = false) {
      const data = formOf(item);
      const existing = !!item?.mine && !copy;
      if (copy) data.title = (item.title + " 副本").slice(0, 40);
      const pin2 = !existing && shelf.pinned.length < 12;
      setEditor({ data, start: data, existing: existing ? item.id : void 0, revision: shelf.revision, pin: pin2, startPin: pin2 });
      setDetail(true);
      setMode("edit");
      clear();
    }
    function cancelEdit() {
      leave(() => select(chosen));
    }
    function change(data) {
      setEditor((e) => ({ ...e, data: { ...e.data, ...data } }));
      setProblem("");
    }
    function escape() {
      if (ask) {
        setAsk(null);
        return;
      }
      if (insertion) {
        setInsertion(null);
        return;
      }
      if (editing) {
        cancelEdit();
        return;
      }
      if (showPreview) {
        setPreview(false);
        return;
      }
      if (detail && !browse.current?.offsetWidth) {
        setDetail(false);
        return;
      }
      leaveWindow();
    }
    function capture() {
      try {
        const body = plainInput();
        if (body.length > 6e3) throw Error("当前文字超过 6,000 个字符，请粘贴需要复用的部分。");
        const format2 = Object.keys(formats).find((k) => body.startsWith(formats[k][1]));
        const insert3 = () => {
          change({ body: format2 ? body.slice(formats[format2][1].length) : body, format: format2 || "chat" });
          source.current?.focus();
        };
        if (editor.data.body.trim()) decide("将用当前输入框的纯文字替换模板正文。", "替换正文", insert3);
        else insert3();
      } catch (e) {
        setProblem(nameOf(e));
      }
    }
    function placeholder() {
      const el = source.current;
      const before = el.value, from = el.selectionStart, to = el.selectionEnd;
      const label2 = before.slice(from, to).trim() || "填空名称";
      if (!/^[^{}\r\n]{1,40}$/u.test(label2)) {
        setProblem("请选择不超过 40 个字符的单行名称。");
        return;
      }
      const body = before.slice(0, from) + "{{" + label2 + "}}" + before.slice(to);
      if (body.length > 6e3) {
        setProblem("请缩短内容后再加入填空。");
        return;
      }
      change({ body });
      requestAnimationFrame(() => {
        if (el.isConnected) {
          el.focus();
          el.setSelectionRange(from + 2, from + 2 + label2.length);
        }
      });
    }
    async function mutate(action4, done) {
      if (busy || shelf?.revision == null) return;
      setBusy(true);
      setProblem("");
      setNotice("");
      setInterrupted(false);
      try {
        const doc = await call("templates", { revision: shelf.revision, ...action4 });
        if (!live.current) return;
        setShelf(doc);
        onShelf(doc);
        done(doc);
      } catch (e) {
        if (live.current) {
          setProblem(nameOf(e));
          setInterrupted(true);
        }
      } finally {
        if (live.current) setBusy(false);
      }
    }
    function save() {
      if (!editor.data.title.trim() || !editor.data.body.trim()) {
        setProblem("请填写模板名称和内容。");
        return;
      }
      try {
        recipeFields(editor.data.body);
      } catch (e) {
        setProblem(nameOf(e));
        return;
      }
      if (editor.existing && editor.revision !== shelf.revision) {
        setProblem("模板库已更新。为避免覆盖，请换个名字另存。");
        setEditor((e) => ({ ...e, existing: void 0, revision: shelf.revision, pin: false }));
        return;
      }
      void mutate({ type: "save", id: editor.existing, ...editor.data, pin: editor.pin }, (doc) => {
        const item = collection(doc).find((t) => t.id === doc.items[0].id);
        setSection("我的");
        setSearch("");
        select(item);
        setNotice(doc.pinned.slice(0, 2).includes(item.id) ? "已保存到首页" : "模板已保存在本机");
      });
    }
    function remove() {
      decide("删除「" + chosen.title + "」？已经填入的草稿和聊天不会改变。", "确认删除", () => {
        void mutate({ type: "remove", id: chosen.id }, (doc) => {
          setSection("全部");
          setSearch("");
          select(collection(doc)[0], false);
          setNotice("已删除模板");
        });
      });
    }
    function pin() {
      void mutate({ type: "pin", id: chosen.id }, (doc) => {
        setNotice(doc.pinned.includes(chosen.id) ? "已置顶到首页" : "已取消置顶");
      });
    }
    let prepared, error = "";
    try {
      prepared = prepareRecipe(chosen, values);
    } catch (e) {
      error = nameOf(e);
    }
    async function insert2(action4, method) {
      setBusy(true);
      clear();
      try {
        await action4.apply(method);
        if (live.current) committed();
      } catch (e) {
        if (live.current) setProblem(nameOf(e));
      } finally {
        if (live.current) setBusy(false);
      }
    }
    function apply() {
      if (!prepared?.draft || busy || ask || insertion) return;
      try {
        const input = prepareInput(prepared.draft);
        if (input.occupied) {
          setProblem("");
          setInsertion(input);
        } else void insert2(input, "fill");
      } catch (e) {
        setProblem(nameOf(e));
      }
    }
    function tryExample() {
      if (example) {
        setValues(initial(chosen));
        setExample(false);
        setPreview(false);
        return;
      }
      const fill = () => {
        setValues({ ...initial(chosen), ...chosen.sample });
        setExample(true);
        setPreview(false);
      };
      if (dirty) decide("试填会替换本次输入的内容。", "使用示例", fill);
      else fill();
    }
    const locked = !!ask || !!insertion;
    const writable = shelf?.revision != null;
    let fields = prepared?.fields;
    if (!fields) {
      try {
        fields = recipeFields(chosen.body);
      } catch {
        fields = [];
      }
    }
    const focusSearch = () => {
      setDetail(false);
      requestAnimationFrame(() => browse.current?.focus());
    };
    const onKey = (e) => {
      if (e.nativeEvent.isComposing || e.keyCode === 229 || busy || locked || e.repeat) return;
      if (e.key === "Enter" && e.metaKey) {
        e.preventDefault();
        if (editing) save();
        else apply();
      }
    };
    return /* @__PURE__ */ React.createElement(Window, { type: "recipes", title: "常用模板", close: leaveWindow, escape, busy }, /* @__PURE__ */ React.createElement("div", { className: "sd-heading", inert: locked ? true : void 0 }, detail && /* @__PURE__ */ React.createElement("button", { type: "button", className: "sd-icon sd-small-only", "aria-label": "查看模板列表", onClick: () => editing ? cancelEdit() : focusSearch() }, /* @__PURE__ */ React.createElement(Glyph, { name: "left", size: 20 })), /* @__PURE__ */ React.createElement(Glyph, { name: "grid", size: 18 }), /* @__PURE__ */ React.createElement("h2", null, "常用模板"), /* @__PURE__ */ React.createElement("span", { className: "sd-gap" }), notice && /* @__PURE__ */ React.createElement("small", { role: "status" }, /* @__PURE__ */ React.createElement(Glyph, { name: "check" }), notice), /* @__PURE__ */ React.createElement("button", { className: "sd-icon", "aria-label": "关闭常用模板", onClick: leaveWindow, disabled: busy }, /* @__PURE__ */ React.createElement(Glyph, { name: "close", size: 18 }))), !shelf ? /* @__PURE__ */ React.createElement("p", { className: "sd-loading", role: "status" }, "正在读取模板…") : /* @__PURE__ */ React.createElement("div", { className: "sd-library", "data-detail": detail, inert: locked ? true : void 0, onKeyDown: onKey }, /* @__PURE__ */ React.createElement("aside", { "aria-label": "模板列表" }, /* @__PURE__ */ React.createElement("label", { className: "sd-search" }, /* @__PURE__ */ React.createElement(Glyph, { name: "search" }), /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "search",
        "aria-label": "查找模板",
        placeholder: "查找模板",
        value: search,
        ref: browse,
        "data-autofocus": !detail,
        onChange: (e) => setSearch(e.target.value),
        onKeyDown: (e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Escape" && search) {
            e.preventDefault();
            setSearch("");
          }
          if (e.key === "Enter" && !e.metaKey && visible.length) {
            e.preventDefault();
            leave(() => {
              select(visible[0]);
              requestAnimationFrame(() => first.current?.focus());
            });
          }
          if (e.key === "ArrowDown") {
            e.preventDefault();
            (area.current?.querySelector("[aria-current=true]") || area.current?.querySelector("[data-recipe]"))?.focus();
          }
        }
      }
    )), /* @__PURE__ */ React.createElement("div", { className: "sd-switch", role: "group", "aria-label": "模板来源" }, ["全部", "我的"].map((tab) => /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        key: tab,
        "aria-pressed": tab === section2,
        onClick: () => setSection(tab)
      },
      tab,
      tab === "我的" && shelf.items.length ? " " + shelf.items.length : ""
    ))), /* @__PURE__ */ React.createElement("div", { className: "sd-index scrollbar-sleek", ref: area, onKeyDown: (e) => {
      if (!["ArrowUp", "ArrowDown"].includes(e.key) || e.nativeEvent.isComposing) return;
      const els = [...e.currentTarget.querySelectorAll("[data-recipe]")];
      const index = els.indexOf(e.target);
      if (index < 0) return;
      e.preventDefault();
      if (e.key === "ArrowUp" && index === 0) browse.current.focus();
      else els[Math.max(0, Math.min(els.length - 1, index + (e.key === "ArrowDown" ? 1 : -1)))]?.focus();
    } }, !visible.length && /* @__PURE__ */ React.createElement("p", null, search ? "没有匹配的模板。" : "把常用写法存成模板，下次只填变化的部分。"), ["置顶", "我的", "办公", "沟通", "生活", "学习"].map((group) => {
      const members = visible.filter((t) => (shelf.pinned.includes(t.id) ? "置顶" : t.category) === group);
      if (!members.length) return null;
      return /* @__PURE__ */ React.createElement("section", { key: group }, /* @__PURE__ */ React.createElement("h3", null, group), members.map((t) => /* @__PURE__ */ React.createElement(
        "button",
        {
          key: t.id,
          "data-recipe": t.id,
          type: "button",
          tabIndex: chosen.id === t.id && !editing ? 0 : -1,
          title: t.title + " · " + t.caption,
          "aria-current": chosen.id === t.id && !editing ? "true" : void 0,
          onClick: () => {
            if (chosen.id === t.id && !editing) {
              setDetail(true);
              first.current?.focus();
              return;
            }
            leave(() => select(t));
          }
        },
        /* @__PURE__ */ React.createElement(Glyph, { name: t.icon }),
        /* @__PURE__ */ React.createElement("span", null, t.title),
        group === "置顶" && /* @__PURE__ */ React.createElement(Glyph, { name: "pin", size: 13 })
      )));
    })), /* @__PURE__ */ React.createElement("div", { className: "sd-create" }, /* @__PURE__ */ React.createElement("button", { className: "sd-secondary", disabled: busy || !writable, onClick: () => leave(() => edit(null)) }, /* @__PURE__ */ React.createElement(Glyph, { name: "add" }), "新建模板"))), /* @__PURE__ */ React.createElement("section", { className: "sd-detail", "aria-label": editing ? "编辑模板" : chosen.title, key: mode + selection }, /* @__PURE__ */ React.createElement("div", { className: "sd-flow scrollbar-sleek" }, editing ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("h3", null, editor.existing ? "编辑模板" : "新建模板"), /* @__PURE__ */ React.createElement("div", { className: "sd-edit-row" }, /* @__PURE__ */ React.createElement("label", null, "名称", /* @__PURE__ */ React.createElement(
      "input",
      {
        placeholder: "例如：每周进展",
        ref: first,
        value: editor.data.title,
        maxLength: 40,
        onChange: (e) => change({ title: e.target.value })
      }
    )), /* @__PURE__ */ React.createElement("label", null, "输出方式", /* @__PURE__ */ React.createElement("select", { value: editor.data.format, onChange: (e) => change({ format: e.target.value }) }, Object.entries(formats).map(([key3, [label2]]) => /* @__PURE__ */ React.createElement("option", { value: key3, key: key3 }, label2))))), /* @__PURE__ */ React.createElement("div", { className: "sd-line sd-edit-label" }, /* @__PURE__ */ React.createElement("label", { htmlFor: id }, "模板内容"), /* @__PURE__ */ React.createElement("span", { className: "sd-gap" }), /* @__PURE__ */ React.createElement("button", { className: "sd-link", type: "button", onClick: capture }, "用当前输入"), /* @__PURE__ */ React.createElement("button", { className: "sd-link", type: "button", onClick: placeholder }, /* @__PURE__ */ React.createElement(Glyph, { name: "add" }), "插入填空")), /* @__PURE__ */ React.createElement(
      "textarea",
      {
        id,
        ref: source,
        value: editor.data.body,
        rows: 6,
        onChange: (e) => change({ body: e.target.value }),
        placeholder: "把 {{本周进展}} 写成发给 {{读者}} 的简报。"
      }
    ), /* @__PURE__ */ React.createElement("p", { className: "sd-hint" }, "用 ", /* @__PURE__ */ React.createElement("code", null, "{{字段名}}"), " 标出每次会变的内容。保存前请删去私人信息。"), !editor.existing && /* @__PURE__ */ React.createElement("label", { className: "sd-check" }, /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "checkbox",
        checked: editor.pin,
        disabled: shelf.pinned.length >= 12,
        onChange: (e) => setEditor({ ...editor, pin: e.target.checked })
      }
    ), shelf.pinned.length >= 12 ? "置顶已满，可先取消一项置顶" : "保存后置顶到首页")) : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "sd-recipe-head" }, /* @__PURE__ */ React.createElement(Art, { name: chosen.icon }), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("h3", null, chosen.title), /* @__PURE__ */ React.createElement("small", null, formats[chosen.format][0], " · ", chosen.mine ? "个人模板" : chosen.caption)), /* @__PURE__ */ React.createElement("span", { className: "sd-gap" }), /* @__PURE__ */ React.createElement(
      "button",
      {
        className: "sd-icon",
        title: pinned ? "取消置顶" : "置顶到首页",
        "aria-pressed": pinned,
        "aria-label": pinned ? "取消置顶" : "置顶到首页",
        disabled: busy || !writable,
        onClick: pin
      },
      /* @__PURE__ */ React.createElement(Glyph, { name: "pin", size: 17 })
    )), /* @__PURE__ */ React.createElement("div", { className: "sd-line sd-recipe-actions" }, chosen.sample && /* @__PURE__ */ React.createElement("button", { className: "sd-link", onClick: tryExample }, example ? "清除示例" : "试填示例"), chosen.mine && /* @__PURE__ */ React.createElement("button", { onClick: () => leave(() => edit(chosen)), disabled: busy }, "编辑"), /* @__PURE__ */ React.createElement("button", { onClick: () => leave(() => edit(chosen, true)), disabled: busy || !writable }, chosen.mine ? "制作副本" : "改为我的模板"), chosen.mine && /* @__PURE__ */ React.createElement("button", { className: "sd-delete", onClick: remove, disabled: busy }, "删除")), fields.map((name, i) => {
      const missingField = !valueAt(values, name).trim();
      const fieldProps = {
        ref: i === 0 ? first : void 0,
        disabled: busy,
        value: valueAt(values, name),
        placeholder: "填写" + name,
        "aria-required": "true",
        onChange: (e) => {
          setValues({ ...values, [name]: e.target.value });
          setExample(false);
          setProblem("");
        }
      };
      return /* @__PURE__ */ React.createElement("label", { key: name, className: "sd-variable", "data-missing": missingField ? "true" : void 0 }, name, chosen.mine || large.has(name) || fields.length === 1 || name.length >= 12 ? /* @__PURE__ */ React.createElement("textarea", { ...fieldProps, rows: fields.length === 1 ? 6 : 3 }) : /* @__PURE__ */ React.createElement("input", { ...fieldProps }));
    }), chosen.format === "compare" && /* @__PURE__ */ React.createElement("p", { className: "sd-hint" }, "填入后，在输入框用 @ 选择报价文件。每份文件对应一家报价。"), prepared?.escaped && /* @__PURE__ */ React.createElement("p", { className: "sd-hint" }, "已将提及、文件和助手引用标记转成普通文字。"), !!fields.length && /* @__PURE__ */ React.createElement("button", { className: "sd-expand", type: "button", "aria-expanded": showPreview, onClick: () => setPreview((v) => !v) }, /* @__PURE__ */ React.createElement(Glyph, { name: "next", size: 14 }), "查看完整内容"), (showPreview || !fields.length) && prepared && /* @__PURE__ */ React.createElement("pre", { tabIndex: 0, ref: !fields.length ? first : null, className: "sd-preview" }, prepared.text))), (problem2 || error && !editing) && /* @__PURE__ */ React.createElement("p", { className: "sd-issue", role: "alert" }, problem2 || error, (interrupted || !writable) && /* @__PURE__ */ React.createElement("button", { type: "button", disabled: busy, className: "sd-link", onClick: () => setLoad((n) => n + 1) }, "刷新")), editing ? /* @__PURE__ */ React.createElement("footer", { className: "sd-footer" }, /* @__PURE__ */ React.createElement("small", null, "保存到本机当前配置"), /* @__PURE__ */ React.createElement("span", { className: "sd-gap" }), /* @__PURE__ */ React.createElement("button", { type: "button", disabled: busy, onClick: cancelEdit }, "取消"), /* @__PURE__ */ React.createElement("button", { type: "button", className: "sd-primary", disabled: busy || !writable, onClick: save }, "保存模板")) : /* @__PURE__ */ React.createElement("footer", { className: "sd-footer" }, /* @__PURE__ */ React.createElement("small", { id: id + "-status" }, prepared?.missing.length ? prepared.missing.join("、").length > 18 ? "还有 " + prepared.missing.length + " 项要填" : "还需填写" + prepared.missing.join("、") : chosen.format === "chat" ? "填入后检查文字，再点发送。" : "填入后点发送。先预览，确认后才新建文件。"), /* @__PURE__ */ React.createElement("span", { className: "sd-gap" }), /* @__PURE__ */ React.createElement("button", { type: "button", className: "sd-primary", "aria-describedby": id + "-status", disabled: busy || !prepared?.draft, onClick: apply }, "填入聊天框 ", /* @__PURE__ */ React.createElement("kbd", null, "⌘↵"))))), ask && /* @__PURE__ */ React.createElement(Confirm, { text: ask.text, label: ask.label, cancel: () => setAsk(null), confirm: () => {
      setAsk(null);
      ask.resolve();
    } }), insertion && /* @__PURE__ */ React.createElement("div", { className: "sd-footer sd-confirm", role: "alertdialog", "aria-label": "处理已有输入" }, /* @__PURE__ */ React.createElement("p", null, !insertion.canMerge && !insertion.canStash ? "已有附件或引用。请先处理原输入，再填入这份仅对话草稿。" : "聊天输入框中已有内容。"), /* @__PURE__ */ React.createElement("span", { className: "sd-gap" }), /* @__PURE__ */ React.createElement("button", { type: "button", autoFocus: true, onClick: () => setInsertion(null) }, "返回"), insertion.canStash && /* @__PURE__ */ React.createElement("button", { type: "button", className: "sd-secondary", onClick: () => insert2(insertion, "save") }, "暂存后切换"), insertion.canMerge && /* @__PURE__ */ React.createElement("button", { type: "button", className: "sd-primary", onClick: () => insert2(insertion, "merge") }, "保留原文并合并")));
  };
}

// Proof.js
var INPUT_LIMIT = 32e3;
var FLAG_LIMIT = 30;
function labeledReview(text) {
  if (typeof text !== "string" || text.length > INPUT_LIMIT) return null;
  const body = text.replace(/\r\n?|[\u2028\u2029]/g, "\n");
  const markers = [...body.matchAll(/^[ \t]*(原文|原始记录|旧稿|草稿)[ \t]*[:：][ \t]*/gm)];
  if (markers.length !== 2) return null;
  const [a, b] = markers;
  if (!["原文", "原始记录"].includes(a[1]) || !["旧稿", "草稿"].includes(b[1])) return null;
  const instruction2 = body.slice(0, a.index).trim();
  if (instruction2.length > 240 || instruction2.includes("\n")) return null;
  const source = body.slice(a.index + a[0].length, b.index).trim();
  const prior = body.slice(b.index + b[0].length).trim();
  if (!source || !prior || /(?:旧稿|草稿|待发稿)[ \t]*[一二三四五六七八九十\d]*[ \t]*[:：]/u.test(source)) return null;
  const comparison = checkProof(source, prior);
  return { source, prior, comparison };
}
function fold(line) {
  return line.replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 65248)).replace(/￥/g, "¥").replace(/−/g, "-").replace(/\u3000/g, " ");
}
var digits = "零一二三四五六七八九";
function cardinal(raw) {
  const text = raw.replace(/〇/g, "零").replace(/两/g, "二");
  if (/^\d+$/.test(text)) return Number(text);
  if (!/[十百千万亿]/.test(text)) return Number([...text].map((ch) => digits.indexOf(ch)).join(""));
  const units2 = { 十: 10, 百: 100, 千: 1e3, 万: 1e4, 亿: 1e8 };
  let result = 0, group = 0, n = 0;
  for (const char of text) {
    const multiple = units2[char];
    if (!multiple) n = digits.indexOf(char);
    else {
      if (multiple < 1e4) group += (n || 1) * multiple;
      else {
        result += (group + n) * multiple;
        group = 0;
      }
      n = 0;
    }
  }
  return result + group + n;
}
var SCALE = 100000000n;
function decimal(raw) {
  const [whole, fraction = ""] = raw.replace(/,/g, "").split(/[.点]/);
  const main = /^\d+$/.test(whole) ? whole : cardinal(whole);
  const tail = fraction.replace(/[零〇一二三四五六七八九]/g, (ch) => String(cardinal(ch)));
  return BigInt(main) * SCALE + BigInt(tail.padEnd(8, "0"));
}
function format(value) {
  const cents = (value % SCALE).toString().padStart(8, "0").replace(/0+$/, "");
  return String(value / SCALE) + (cents ? "." + cents : "");
}
var cnDigits = "[零〇一二两三四五六七八九十百千万亿]";
var small = `(?:\\d{1,2}|${cnDigits}{1,3})`;
var calendar = String.raw`(?:(?:\d{4}|[零〇一二三四五六七八九]{4})年)?${small}月${small}[日号]?|\d{4}[-/.]\d{1,2}[-/.]\d{1,2}`;
var weekday = /(?:下下|上|下|本|这)?(?:周|星期|礼拜)[一二三四五六日天1-7]/;
var day2 = `(?:${calendar}|${weekday.source}|[今明昨][天日]|后天|[今明][早晚]|${small}[日号])`;
var period2 = "(?:上午|早上|凌晨|中午|下午|午后|傍晚|晚上)";
var clock2 = String.raw`(?:\d{1,2}:\d{2}|${small}\s*[点时](?:半|一刻|三刻|${small}分?)?(?!元|块|%))`;
var datePattern = String.raw`(?:${day2}(?:\s*${period2})?(?:\s*${clock2})?|${period2}(?:\s*${clock2})?|${clock2})`;
var datePieces = new RegExp(String.raw`^(${day2})?\s*(${period2})?\s*(${clock2})?$`);
function dateValue(mark) {
  const [, raw = "", part = "", at = ""] = datePieces.exec(mark.replace(/\s+(?=[点时])/g, "")) || [];
  let dayKey = raw.replace(/明日|明早|明晚/, "明天").replace(/今日|今晚|今早/, "今天");
  const week = weekday.exec(raw);
  if (week) dayKey = raw.replace(/星期|礼拜/, "周").replace(/日|天/, "七").replace(/^这/, "本").replace(/[一二三四五六七]/, (ch) => String(cardinal(ch)));
  else if (/[月/.号-]/.test(raw) || /[\d一二三四五六七八九十]日/.test(raw)) {
    dayKey = raw.split(/[-年/月.日号]/).filter(Boolean).map(cardinal).join("-");
  }
  const ampm = part || (raw.endsWith("晚") ? "晚上" : raw.endsWith("早") ? "早上" : "");
  let value = ampm.replace("早上", "上午");
  if (at) {
    const [hh, mm] = at.replace(/分$/, "").split(/[:时点]/);
    let hour = cardinal(hh);
    if (/下午|午后|晚上|傍晚/.test(ampm) && hour < 12) hour += 12;
    if (ampm === "中午" && hour >= 1 && hour < 4) hour += 12;
    if (ampm === "凌晨" && hour === 12) hour = 0;
    const minute = { 半: 30, 一刻: 15, 三刻: 45 }[mm] ?? cardinal(mm || "0");
    value = hour + ":" + minute;
  }
  return { key: dayKey + "|" + value, day: dayKey, at: value };
}
function minutes(fact) {
  const [hour, minute] = fact.at.split(":").map(Number);
  return hour >= 0 && hour < 24 && minute >= 0 && minute < 60 ? hour * 60 + minute : null;
}
function interval(first, last, rows) {
  if (!first || first.line !== last.line || first.role || last.role || last.day && last.day !== first.day) return null;
  const between = rows[first.line - 1].slice(first.start + first.mark.length, last.start);
  if (!/^\s*(?:至|到|[-~—–～－])\s*$/u.test(between)) return null;
  const from = minutes(first);
  let until = minutes(last);
  if (from === null || until === null) return null;
  if (until < from && until < 12 * 60 && /下午|午后|傍晚|晚上|[今明]晚/u.test(first.mark) && !last.day && /^[\d一二两三四五六七八九十]{1,3}\s*[点时]/u.test(fold(last.mark))) until += 12 * 60;
  if (from >= until) return null;
  return { from, until, first, last };
}
function schedule(facts, rows, full) {
  if (!/流程|日程|排程|时间表|安排.{0,6}(?:活动|时间|环节)|活动安排/u.test(full)) return null;
  const dates = facts.filter((f) => f.kind === "date");
  if (dates.length !== 2) return null;
  return interval(dates[0], dates[1], rows);
}
function scheduleCheck(fact, range) {
  if (!range || fact.kind !== "date" || fact.role || fact.day && range.first.day !== fact.day) return null;
  const at = minutes(fact);
  if (at === null) return null;
  const { first, last, from, until } = range;
  if (at >= from && at <= until) return { ok: true };
  const label2 = (n) => String(Math.floor(n / 60)).padStart(2, "0") + ":" + String(n % 60).padStart(2, "0");
  return { issue: {
    ref: at < from ? first : last,
    window: true,
    reason: (at < from ? "早于" : "晚于") + "原定时段 " + label2(from) + "–" + label2(until) + "，请确认是否" + (at < from ? "需要提前到场。" : "允许延后结束。")
  } };
}
var measures = {
  g: ["重量", 1],
  克: ["重量", 1],
  kg: ["重量", 1e3],
  公斤: ["重量", 1e3],
  千克: ["重量", 1e3],
  斤: ["重量", 500],
  ml: ["容量", 1],
  毫升: ["容量", 1],
  l: ["容量", 1e3],
  升: ["容量", 1e3],
  米: ["长度", 1e3],
  m: ["长度", 1e3],
  毫米: ["长度", 1],
  mm: ["长度", 1],
  cm: ["长度", 10],
  厘米: ["长度", 10],
  公里: ["长度", 1e6],
  千米: ["长度", 1e6],
  km: ["长度", 1e6],
  分钟: ["时长", 60],
  小时: ["时长", 3600],
  秒: ["时长", 1]
};
var count = /套|件|箱|盒|个|份|台|张|包|支|瓶|本|批|袋|只|组|条|双|把|卷|块|辆|桶|盘|单/;
var countUnit = new RegExp("^(?:" + count.source + ")$");
var units = `(?:${Object.keys(measures).sort((a, b) => b.length - a.length).join("|")}|(?:个\\s*)?工作日|个月|天|周|年|人次|人|名|位(?!数)|次|项|折|%|平方米|㎡|${count.source})`;
var arabic = /(?:\d{1,3}(?:,\d{3}){1,5}|\d{1,20})(?:\.\d{1,8})?/;
var amount = String.raw`(?:${arabic.source}|${cnDigits}{1,14}(?:点[零〇一二三四五六七八九]{1,8})?)`;
var currency = "(?:人民币|CNY|RMB|USD|EUR|美元|欧元|港币|港元|日元|美金|¥|\\$|€)";
var money = String.raw`(?:${currency}\s*(?:[-+]\s*)?${amount}(?:\s*(?:[万亿]元?|元|块钱))?|${amount}\s*(?:万|亿)?(?:美元|欧元|港元|日元|美金|元|块钱|CNY|USD|EUR|RMB))`;
var quantity2 = String.raw`(?:百分之\s*${amount}|${amount}\s*${units})`;
var token = new RegExp(String.raw`(?<![\da-z_.])(?:(?<money>[-+]?${money})|(?<date>${datePattern})|(?<quantity>[-+]?${quantity2})|(?<number>[-+]?${arabic.source}))(?![\da-z_])`, "gi");
var findAmount = new RegExp(amount);
function priceRole(before, after) {
  before = before.replace(/[*_]/g, "");
  after = after.replace(/[*_]/g, "");
  if (/(?:人均|每人平摊|每人预算)(?:预算|费用|成本|开支|金额)?(?:上限|最多|不超过)?\s*(?:是|为|约|[:=])?\s*$/u.test(before)) return "人均";
  if (/(?:人均收费|每人收取|每人应付)\s*(?:是|为|[:=])?\s*$/u.test(before)) return "收费";
  if (/(?:预算(?:上限|总计|总额|最多|不超过)?|预计总价|预计合计)\s*(?:是|为|[:=])?\s*$/u.test(before)) return "预算";
  if (/(?:单价|每[\u4e00-\u9fff]{1,2}|每件价|每套价|一套|一件|每个|每公斤)\s*(?:是|为|约|[:=])?\s*$/.test(before) || /^\s*(?:[/每])\s*[\u4e00-\u9fff]/.test(after)) return "单价";
  const label2 = before.match(/(订金|定金|押金|尾款|首付|运费|邮费|总计|合计|一共|共计|小计|总价|总金额|共|总额|应付|实付|优惠|折扣)\s*(?:是|为|约|[:=])?\s*$/)?.[1];
  if (/^(?:总计|合计|一共|共计|总额|总价|总金额|小计|共)$/.test(label2)) return "合计";
  return label2 === "邮费" ? "运费" : label2 || "";
}
var undecided = /是否|可否|能否|[?]|[吗呢]|待定|另议|未定|待确认|未确认|未确定|还没(?:有)?决定|尚未|不确定|暂定|可能|预计|如果|假如|假设|建议|例如|比如|拟定|可考虑|(?:不应|不要|不得|不承诺|不能|不收|别写|勿写|未提|不含|免收|免除|并非|无需再|不代表|不等于|不能据此)/;
function audience(left) {
  const named2 = /(?:非会员|会员|儿童|学生|成人|老人|小孩|大人|新用户|老用户|新客|老客|新生|家长|志愿者|教师|早鸟|团购)/u.exec(left);
  if (named2) return named2[0];
  const restricted = /(?:仅限|限于|只限|仅向|仅对)(.{1,12}?)(?=报名|入场|收费|每[人位组]|参加|体验|活动|票价|门票|$)/u.exec(left);
  return restricted ? "限" + restricted[1] : "";
}
function offered(line, start, end) {
  const left = line.slice(Math.max(0, start - 44), start).split(/[,。;?!]/).pop().replace(/[\s*_]/g, "");
  const right = line.slice(end, end + 28).split(/[,。;!]/)[0].replace(/[\s*_]/g, "");
  if (undecided.test(left + right) || /^(?:为例|起算|预算|成本|以内|左右|上下|以上|以下)|^(\?|能否)/u.test(right)) return "";
  if (/(?:报名费(?:用)?|入场费|入场券|票价|门票|参加费(?:用)?|参与费|活动收费|收取|收费|缴纳|需缴|需付|应缴|仅收|只收|仅需|只需|支付|实收|交纳|需交|每(?:人|位|组|家|户))(?:(?:为|是|:|=)|(?:材料费|费用|报名费|门票|标准|价格|单价|各|共)){0,3}$/u.test(left) || /^(?:即可|就能|即可来|就可以)(?:参加|参与|报名|体验|入场)|^(?:入场费|报名费|门票)/u.test(right) || /(?:活动费用|费用|材料费|学费|课费|体验价|活动价|售价)[:=为是]?$/u.test(left) && (/^[/每](?:人|位|组|家|户)/.test(right) || /邀请|招募|报名|入场|欢迎参加/.test(line.slice(Math.max(0, start - 65), start)))) {
    if (/(?:预算|总成本|成本|总计|合计|开支|支出|采购|购买(?:材料|用品)|人均费用|人均分摊)/u.test(left) || /(?:已|未|待)(?:支付|付款)|实付|(?:无需|不用|不必)(?:缴纳|支付)|付给|已收取/.test(left) || /^(?:[/每](?:张|件|个|支|箱|份|瓶|套)|采购|成本|运费|货款)/.test(right)) return "";
    if (/(?:仅需|只需|每人|每位|每家|每组|每户|支付)$/.test(left) && !/报名|票价|入场|招募|邀请|参加|参与|活动|课程|材料费|门票|家庭|收费|缴费|每[人组位](?:仅需|只需)/.test(line.slice(Math.max(0, start - 80), end + 32))) return "";
    const unit2 = /每(?:组|个家庭)|按组/.test(left) || /^[/每]组/.test(right) ? "组" : /每[家户]|按家庭/.test(left) || /^[/每][家户]/.test(right) ? "家庭" : "人";
    return [unit2, audience(left), /^(?:起|以上)|^[/每][人位组家户]起/.test(right) ? "起" : ""].join("/");
  }
  return "";
}
var freeOffer = /(?:全程免费|免费(?:参加|参与|体验|入场|报名|开放)|(?:活动|课程|参加|报名|入场)(?:完全|全程)?免费(?!报名|入场)|(?:免(?:收)?|不收(?:取)?)(?:报名费|入场费|材料费)|无需缴费|不收(?:取)?(?:任何)?费用)/g;
function freeScope(phrase, before, after) {
  const left = before.replace(/[\s*_]/g, "");
  if (undecided.test(left + after) || /(?:不|不是|并非|不会|非|不再|无法|未|没有|不允许|不支持|取消)$/.test(left)) return "";
  const scope = /报名/.test(phrase) ? "报名费" : /入场/.test(phrase) ? "入场费" : /材料费/.test(phrase) ? "材料费" : /体验/.test(phrase) ? "体验" : "参加";
  return ["免费", scope, audience(left)].join("/");
}
function chargeIssue(fact, charges, ref) {
  if (!fact.charge) return;
  const fee = charges.get(fact.charge);
  if (fee?.size === 1 && fee.has(fact.key)) return;
  const other2 = fee?.size === 1 ? fee.values().next().value : void 0;
  const reason = fact.kind === "offer" ? charges.size ? "请核对免费项目和适用对象。免报名费不一定能免费参加。" : "原文没有确认这项免费条件。请核实后再写进通知。" : other2 ? "原文的收费金额是「" + other2.mark + "」。请核对收费对象和金额。" : charges.size ? "请核对适用对象、计价单位和金额，留意是否为起价。" : "采购成本或预算不能直接当作收费标准。请确认是否收费，或删去这处说法。";
  return { charge: true, reason, ref: other2 || ref };
}
function omitCharge(draft, flag) {
  if (!flag?.charge || !Number.isInteger(flag.draftOffset) || typeof draft !== "string") return null;
  const lines3 = draft.split("\n"), index = flag.draftLine - 1;
  const line = lines3[index], pos = flag.draftOffset;
  if (!line || pos < 0 || !line.startsWith(flag.mark, pos) || !/(?:招募|邀请|欢迎|邀你|一起来|一起来做|亲子|来参加|报名)/.test(line)) return null;
  const left = line.slice(0, pos), right = line.slice(pos + flag.mark.length);
  const head = /[,，]([ \t]*(?:仅需|只需|仅收|只收)[ \t]*)$/.exec(left);
  const tail = /^([ \t]*(?:材料费|报名费|入场费)?[ \t]*)[,，][ \t]*(?=\S)/.exec(right);
  if (!head || !tail || !left.slice(0, head.index).trim() || /押金|另收|费用|另付|付款|缴费|抵扣|包含|含餐|优惠|免费|仍需|另有|不含|退费/.test(right.slice(tail[0].length))) return null;
  const phrase = (head[1] + flag.mark + tail[1]).trim();
  lines3[index] = left.slice(0, head.index + 1) + right.slice(tail[0].length);
  return { phrase, text: lines3.join("\n") };
}
function scalar(match, line) {
  const [mark] = match;
  const before = line.slice(Math.max(0, match.index - 15), match.index);
  const after = line.slice(match.index + mark.length, match.index + mark.length + 12);
  if (match.groups.date) return { kind: "date", ...dateValue(mark) };
  if (match.groups.number) {
    if (/^\s*$/.test(before) && /^[.、)]/.test(after)) return null;
    const role = before.match(/(订单号|单号|编号|邮编|电话|合同号|数量|型号)\s*[:#]?\s*$/)?.[1] || "";
    return { kind: "number", role, key: role && role !== "数量" ? mark : String(decimal(mark.replace(/^[+-]/, "")) * (mark.startsWith("-") ? -1n : 1n)) };
  }
  const raw = findAmount.exec(mark.replace(/^百分之/, ""))[0];
  const value = decimal(raw) * (mark.includes("-") ? -1n : 1n);
  const suffix = mark.split(raw).pop().trim();
  if (match.groups.money) {
    const currency2 = /美元|美金|USD|\$/i.test(mark) ? "USD" : /欧元|EUR|€/i.test(mark) ? "EUR" : /港币|港元/.test(mark) ? "HKD" : /日元/.test(mark) ? "JPY" : "CNY";
    const scaled = value * (suffix.startsWith("万") ? 10000n : suffix.startsWith("亿") ? 100000000n : 1n);
    return {
      kind: "money",
      role: priceRole(before, after),
      key: currency2 + scaled,
      currency: currency2,
      value: scaled,
      per: after.match(/^\s*\/\s*(.)/)?.[1] || before.match(/每(.)\s*[:=]?\s*$/)?.[1] || ""
    };
  }
  const unit2 = mark.startsWith("百分之") ? "%" : suffix.toLowerCase().replace(/^个\s*工作日$/, "工作日");
  const [dimension, multiple] = measures[unit2] || [/^(人|名|位)$/.test(unit2) ? "人数" : unit2, 1];
  return { kind: "quantity", role: dimension, key: dimension + value * BigInt(multiple), unit: unit2, value };
}
var terms = [
  [
    "名额限制",
    /(?:名额|人数)不限|不限(?:名额|人数)|不设(?:名额|人数)(?:上限|限制)?/g,
    /名额有限|仅?限(?:额|招)?\s*[一二三四五六七八九十百千两\d]+\s*(?:人|名|位)|限量名额/g
  ],
  [
    "报名要求",
    /(?:不需要|不必|不用|无需|免|不接受)(?:提前|预先)?报名/g,
    /报名从速|(?:请)?(?:尽快|立即|马上|抓紧|从速|速|提前|需要|必须|务必|需)报名|报名截止|先到先得/g
  ],
  [
    "运费",
    /(?:运费|邮费)(?:需)?(?:另计|另算|到付|自付|自理|另付|另收|由买家承担|由买方承担)|不(?:包邮|含运费|含邮费|包运费|免运费|免邮)|(?:需)?另付运费|邮费到付|买家承担运费/g,
    /包邮|免运费|免邮费?|含运费|含邮费|包运费|运费(?:全免|已含|由卖家承担|由卖方承担)|免费配送/g
  ],
  ["税费", /未含税|不含税|税费另计|税前价/g, /含税|税后价|税费已含/g],
  ["安装", /不含安装(?:费)?|安装费(?:另计|另收)|另收安装费/g, /免费安装|含安装费|免安装费/g],
  [
    "付款顺序",
    /先款后货|款到发货|先付款后发货|付款后(?:再)?(?:发货|寄出|发出)|收款后发货/g,
    /货到付款|先货后款|先发货后付款|到货后付款/g
  ],
  [
    "付款状态",
    /(?:尚未|还未|未|待|没有|还没|没)(?:付款|支付|付清|结清|到账|收到(?:您的)?(?:货款|款项|付款|款)|收款|付)/g,
    /(?:已经|已)(?:全额)?(?:付款|支付|付清|结清|到账|收到(?:您的)?(?:货款|款项|付款|款)|收款|付)|款已到|付款成功|付款完成|货款结清/g
  ],
  ["退款", /不可退(?:款)?|不支持退款|不予退款|概不退款/g, /可退款|可以退款|支持退款|无条件退款/g]
];
var arrive = /(?:送到|送达|到货|到达|抵达|收到货(?!款)|签收|交货)/;
var ship = /(?:寄出|发货|发出|发运|寄送)/;
var certainty = /(?:保证|承诺|确保|务必|一定|肯定|准时|最迟|必定|必须|必能)$/;
var hedged = /预计|预估|大概|大约|可能|争取|尽量|通常|一般|有望|希望|大致|左右/;
var unknown = /未(?:能)?确认|没(?:有)?确认|不确定|待(?:定|确认|核实)|未定|未确定|另行通知|尚不明确|不(?:能|可)?(?:保证|承诺|确保)|无法(?:确认|保证|承诺)|不一定|是否|能否|可以吗|待商议|\?/;
function semanticFacts(line, emit) {
  for (const [topic, no, yes] of terms) {
    let end = -1;
    const matches = [];
    for (const [pattern, state] of [[no, "no"], [yes, "yes"]]) {
      for (const m of line.matchAll(pattern)) matches.push({ index: m.index, mark: m[0], state });
    }
    matches.sort((a, b) => a.index - b.index);
    for (const { index, mark, state } of matches) {
      if (index < end) continue;
      end = index + mark.length;
      const [left, right] = context(line, index, end);
      const uncertain = unknown.test(left + right) || hedged.test(left);
      const role = topic === "付款状态" ? left.match(/定金|订金|尾款|全款|首款/)?.[0] || "" : "";
      emit({ kind: "term", topic, role, key: uncertain ? "uncertain" : state }, index, end);
    }
  }
  for (const [topic, word] of [["到货", arrive], ["寄出", ship]]) {
    for (const match of line.matchAll(new RegExp(word, "g"))) {
      const end = match.index + match[0].length;
      const [left, right] = context(line, match.index, end);
      if (/^后(?:付|再付|给付|结算)/.test(right) || /^邮件|^通知|^邀请/.test(right)) continue;
      const phrase = left.match(certainty)?.[0] || "";
      const state = unknown.test(left + right) || /不再|暂不|不要|先别|未能|取消|未$|无法$|不能$/.test(left) ? "uncertain" : /已(?:经)?$/.test(left) || /^(?:了|成功)/.test(right) ? "done" : hedged.test(left + right) ? "estimate" : phrase ? "guarantee" : "normal";
      emit({ kind: "promise", topic, key: state }, match.index - phrase.length, end);
    }
  }
}
function context(line, start, end) {
  return [
    line.slice(Math.max(0, start - 18), start).split(/[,。;?!]/).pop(),
    line.slice(end, end + 14).split(/[,。;!]/)[0]
  ];
}
function scan(rows) {
  const facts = [];
  rows.forEach((raw, row) => {
    const line = fold(raw);
    function emit(data, start, end) {
      facts.push({ ...data, line: row + 1, start, mark: raw.slice(start, end) });
    }
    for (const match of line.matchAll(token)) {
      const fact = scalar(match, line);
      if (!fact) continue;
      const end = match.index + match[0].length;
      if (fact.kind === "money") fact.charge = offered(line, match.index, end);
      if (fact.kind === "date") {
        const local = context(line, match.index, end).join("");
        if (arrive.test(local)) fact.role = "到货";
        else if (ship.test(local)) fact.role = "寄出";
      }
      emit(fact, match.index, end);
    }
    for (const match of line.matchAll(freeOffer)) {
      const end = match.index + match[0].length;
      const [a, b] = context(line, match.index, end);
      const charge = freeScope(match[0], a, b);
      if (charge) emit({ kind: "offer", charge, key: "免费" }, match.index, end);
    }
    semanticFacts(line, emit);
  });
  facts.sort((a, b) => a.line - b.line || a.start - b.start);
  let previous;
  for (const f of facts) if (f.kind === "date") {
    const range = interval(previous, f, rows);
    if (range && range.until !== minutes(f)) {
      f.at = Math.floor(range.until / 60) + ":" + range.until % 60;
      f.key = f.day + "|" + f.at;
    }
    previous = f;
  }
  return facts;
}
function field(fact, role = "") {
  return [fact.kind, fact.topic || "", role].join("/");
}
function indexFacts(facts) {
  const groups = /* @__PURE__ */ new Map();
  for (const fact of facts) {
    if (fact.kind === "quantity" && /^(人次|次|项|条|件|份|个)$/.test(fact.unit)) {
      const id = "objects/" + fact.value;
      if (!groups.has(id)) groups.set(id, { values: /* @__PURE__ */ new Map() });
      const { values } = groups.get(id);
      if (!values.has(fact.key)) values.set(fact.key, fact);
    }
    for (const role of fact.role ? ["", fact.role] : [""]) {
      const id = field(fact, role);
      if (!groups.has(id)) groups.set(id, { values: /* @__PURE__ */ new Map(), aliases: /* @__PURE__ */ new Set() });
      const { values, aliases } = groups.get(id);
      if (!values.has(fact.key)) values.set(fact.key, fact);
      if (fact.kind === "date") {
        if (fact.day) aliases.add(fact.day + "|");
        if (fact.at) aliases.add("|" + fact.at);
        if (/^\d{4}-/.test(fact.day)) {
          const short3 = fact.day.slice(5);
          aliases.add(short3 + "|" + fact.at);
          aliases.add(short3 + "|");
        }
      }
    }
  }
  return groups;
}
function only(group) {
  return group?.values.size === 1 ? group.values.values().next().value : null;
}
function subtotal(facts, source) {
  const prices = facts.filter((f) => f.kind === "money");
  const quantities = facts.filter((f) => f.kind === "quantity");
  if (prices.length !== 1 || quantities.length !== 1) return null;
  const [price] = prices, [qty] = quantities;
  if (price.value <= 0n || price.role !== "单价" || price.currency !== "CNY" || !countUnit.test(qty.unit) || qty.value <= 0n || qty.value % SCALE !== 0n || price.per && price.per !== qty.unit) return null;
  if (/折扣|优惠|促销|减免|赠品|约为|区间|起价|起订|最低|起售|以上|以下|另加|税费另计|估算|大约|预估|暂定|待定|待确认/.test(source)) return null;
  const total = qty.value / SCALE * price.value;
  const shipping = /运费另[计算付收]|邮费另计|不含运费|不包邮|运费自理|运费到付/.test(source);
  const detail = qty.line === price.line ? "" : "第" + qty.line + "行数量与第" + price.line + "行单价，";
  const reason = detail + "按原文计算，" + format(qty.value) + " × " + format(price.value) + " = " + format(total) + " 元" + (shipping ? "，未计运费" : "") + "。请核对合计。";
  return { total, price, reason };
}
function perPerson(facts, source) {
  const money2 = facts.filter((f) => f.kind === "money");
  const people = facts.filter((f) => f.kind === "quantity" && f.role === "人数");
  if (money2.length !== 1 || people.length !== 1) return null;
  const [total] = money2, [count2] = people;
  if (total.currency !== "CNY" || !["预算", "合计"].includes(total.role) || total.value <= 0n || count2.value <= 0n || count2.value % SCALE !== 0n || total.per || /折扣|优惠|减免|约为|区间|至少|以上|以下|另[付加计收算]|估算|大约|预估|暂定|预算约|待确认|免费|免票|分组|不同价|自费|自理|另行|上浮|不含|未含|不包括|不计入|人数不定|人左右/.test(source)) return null;
  const n = count2.value / SCALE;
  if (total.value % n !== 0n) return null;
  const value = total.value / n;
  return { total, value, reason: "按原文计算，" + format(total.value) + " ÷ " + format(count2.value) + " = " + format(value) + " 元。请核对人均金额。" };
}
function itemized(facts, rows, source) {
  if (!/材料|采购|成本|算(?:一算|一下)?(?:总计|合计|费用|总价)|一共多少|总共多少|购物清单/.test(source) || /[或约折赠选免估折~～至]|不含|另[付加算计收外]|运费|邮费|包装费|优惠|返现|减价|起订|至少|起售|至多|以上|以下|含税|税费|暂[定按]|待[定确]|价格区间|一共.{0,4}种方案|[?？].+还是/.test(source)) return null;
  const values = facts.filter((f) => f.kind === "money" || f.kind === "quantity" || f.kind === "number");
  if (values.length < 4 || values.length > 24 || values.length % 2) return null;
  let total = 0n;
  const items = [];
  for (let i = 0; i < values.length; i += 2) {
    const qty = values[i], price = values[i + 1];
    if (qty.kind !== "quantity" || price.kind !== "money" || qty.line !== price.line || price.currency !== "CNY" || price.role !== "单价" || !countUnit.test(qty.unit) || qty.value <= 0n || qty.value % SCALE !== 0n || price.value <= 0n || price.per && price.per !== qty.unit) return null;
    const line = fold(rows[qty.line - 1]);
    const between = line.slice(qty.start + qty.mark.length, price.start).replace(/\s/g, "");
    const after = line.slice(price.start + price.mark.length).trim();
    const unit2 = between.match(/^([\p{Script=Han}a-zA-Z]{0,12}?)[,、:]?(?:每(.)|单价|单价为|单价是|[×x*])?[:=]?$/u);
    if (!unit2 || unit2[2] && unit2[2] !== qty.unit || !unit2[2] && !/单价|每.|[×x*]/.test(between) && !after.startsWith("/" + qty.unit)) return null;
    const before = line.slice(Math.max(0, qty.start - 36), qty.start).split(/[,。;?!、:]/).pop().trim();
    const label2 = (unit2[1].replace(/(?:单价[为是]?|每.)$/, "") || before).replace(/^(?:需要|买了|准备|购买|其中|还要|采购|再买|买|和|加上)/, "");
    if (!/^[\p{Script=Han}a-zA-Z]{1,10}$/u.test(label2) || /单价|共计|合计|按|满|可能|至少|最多|每[张支件瓶]/.test(label2) || items.some((v) => v.label === label2 || v.label.includes(label2) || label2.includes(v.label))) return null;
    const value = qty.value / SCALE * price.value;
    items.push({ qty, price, label: label2, value, text: format(qty.value) + " × " + format(price.value) + " = " + format(value) + " 元" });
    total += value;
  }
  return { items, total, math: { total: format(total), rows: items.map(({ label: label2, text, price }) => ({ label: label2, text, line: price.line })) } };
}
function checkItem(fact, line, ledger) {
  if (!ledger || fact.kind !== "money" || fact.currency !== "CNY" || fact.charge) return null;
  const before = fold(line.slice(Math.max(0, fact.start - 90), fact.start));
  const local = before.split(/[,。;?!、]/).pop().replace(/[\s*_]/g, "");
  const matches = ledger.items.filter((item2) => local.includes(item2.label));
  const item = matches.length === 1 ? matches[0] : null;
  const expression = item ? local.split(item.label).pop() : "";
  const namedSubtotal = item && /^(?:费用|成本|材料费)?(?:小计|合计|总计|共计|一共|共)(?:是|为|约|[:=])?$/.test(expression);
  if (fact.role === "合计" && !namedSubtotal && !/小计(?:是|为|约|[:=])?$/.test(local)) {
    return { issue: fact.value === ledger.total ? null : { reason: "按列出的数量和单价，合计 " + format(ledger.total) + " 元。请核对总额。" } };
  }
  if (fact.role && fact.role !== "合计" && fact.role !== "单价") return null;
  if (!item) return null;
  if (!namedSubtotal && !/^(?:(?:花费|费用|小计|成本|计|共|为|是|价格|单价)|[\d.,元¥:×xX每支张个件套瓶盒包本袋箱只份块桶批台双组把卷批条盘辆/=+])*$/.test(expression)) return null;
  if (fact.role === "单价" || /[×xX]$/.test(expression)) {
    return { issue: fact.value === item.price.value ? null : { ref: item.price, reason: item.label + "的单价是 " + format(item.price.value) + " 元。请核对单价。" } };
  }
  if (expression.includes("×") && !expression.endsWith("=")) return null;
  return { issue: fact.value === item.value ? null : { ref: item.price, reason: item.label + "按原文计算为 " + item.text + "。请核对小计。" } };
}
function promiseIssue(fact, group, groups) {
  const ref = only(group);
  if (fact.key === "uncertain" || fact.key === "estimate" || group?.values.has(fact.key)) return;
  if (group && !ref) return { reason: "原文有多种" + fact.topic + "表述，请核对这项承诺。" };
  if (!ref) {
    if (fact.topic === "到货") {
      const sent = only(groups.get("promise/寄出/"));
      if (sent) return { ref: sent, reason: "原文写的是寄出，不能据此确认到货时间。" };
    }
    if (fact.key !== "normal" || fact.topic === "到货") return { reason: "原文未明确说明" + fact.topic + "，请核实。" };
    return;
  }
  if (ref.key === "uncertain") return { ref, reason: "原文未确认" + fact.topic + "时间，请核对这项承诺。" };
  if (ref.key === "estimate") return { ref, reason: "原文只是预计" + fact.topic + "，请核实能否确定。" };
  if (fact.key === "done") return { ref, reason: "原文未写明已经" + fact.topic + "，请核实进度。" };
  if (fact.key === "guarantee" && ref.key !== "done") return { ref, reason: "原文未作明确保证，请核实" + fact.topic + "承诺。" };
}
var names = { money: "金额", quantity: "数量或单位", number: "数字", date: "日期或时间" };
function compare(fact, groups, calculation, average) {
  const specific = fact.role && groups.get(field(fact, fact.role));
  const group = specific || groups.get(field(fact));
  if (fact.kind === "promise") return promiseIssue(fact, group, groups);
  if (fact.kind === "term" && fact.key === "uncertain") return;
  if (fact.kind === "money" && fact.role === "人均" && fact.currency === "CNY" && average) {
    if (fact.value === average.value) return;
    return { ref: average.total, reason: average.reason };
  }
  if (fact.kind === "money" && calculation && fact.currency === "CNY" && (fact.role === "合计" || !fact.role && fact.value !== calculation.price.value)) {
    if (fact.value !== calculation.total) return { ref: calculation.price, reason: calculation.reason };
    return;
  }
  if (group?.values.has(fact.key) || group?.aliases.has(fact.key)) {
    if (fact.kind !== "money" || specific || !fact.role || !group.values.get(fact.key)?.role) return;
    const ref2 = group.values.get(fact.key);
    if (ref2.role === "预算" && ["合计", "实付", "收费", "应付"].includes(fact.role))
      return { ref: ref2, reason: "原文写的是预算，不能据此确认实际费用或收费。" };
    return { ref: ref2, reason: "原文将这笔金额列为" + ref2.role + "，请核对" + fact.role + "。" };
  }
  if (fact.kind === "quantity") {
    const people = fact.role === "人数";
    const other2 = people ? only(groups.get("objects/" + fact.value)) : /^(人次|次|项|条|件|份|个)$/.test(fact.unit) && groups.get(field(fact, "人数"))?.values.get("人数" + fact.value);
    if (other2) return { ref: other2, reason: "原文的「" + other2.mark + "」" + (people ? "没有说明人数" : "是人数") + "，不能据此得出「" + fact.mark + "」。请核对单位。" };
  }
  const ref = only(group);
  if (fact.kind === "term") {
    if (!ref) return { reason: "原文未明确支持这一" + fact.topic + "表述，请核实。" };
    if (ref.key === "uncertain") return { ref, reason: "原文未确认" + fact.topic + "，请核实。" };
    return { ref, reason: "原文写的是「" + ref.mark + "」，请核对" + fact.topic + "。" };
  }
  const label2 = names[fact.kind];
  if (ref) {
    if (fact.kind === "money" && fact.role && ref.role && ref.role !== fact.role) {
      return { ref, reason: "原文列出的是" + ref.role + "「" + ref.mark + "」，请另行核对" + fact.role + "。" };
    }
    const role = specific && fact.kind === "money" ? fact.role : "";
    return { ref, reason: "原文" + role + "为「" + ref.mark + "」，请核对" + label2 + "。" };
  }
  return { reason: "原文中未匹配到这一" + label2 + "，请核实。" };
}
function lines(text) {
  if (typeof text !== "string") return [];
  const rows = text.slice(0, INPUT_LIMIT).split(/\r\n?|[\n\u2028\u2029]/);
  if (text.length > INPUT_LIMIT && !/[\r\n\u2028\u2029]/.test(text[INPUT_LIMIT])) rows.pop();
  return rows;
}
function checkProof(source, draft) {
  const original = lines(source), text = lines(draft), reply = scan(text);
  const cutSource = typeof source === "string" && source.length > INPUT_LIMIT;
  let truncated = cutSource || typeof draft === "string" && draft.length > INPUT_LIMIT;
  const facts = scan(original), groups = indexFacts(facts);
  const full = original.join("\n");
  const calculation = cutSource ? null : subtotal(facts, full);
  const range = cutSource ? null : schedule(facts, original, full);
  const average = cutSource ? null : perPerson(facts, full);
  const ledger = cutSource || !reply.some((f) => f.kind === "money") ? null : itemized(facts, original, full);
  const charges = /* @__PURE__ */ new Map();
  for (const f of facts) if (f.charge) {
    if (!charges.has(f.charge)) charges.set(f.charge, /* @__PURE__ */ new Map());
    charges.get(f.charge).set(f.key, f);
  }
  const flags = [], seen = /* @__PURE__ */ new Set();
  for (const fact of reply) {
    const checked = scheduleCheck(fact, range) || checkItem(fact, text[fact.line - 1], ledger);
    const issue = fact.charge ? chargeIssue(fact, charges) : checked ? checked.issue : compare(fact, groups, calculation, average);
    if (!issue || cutSource && !issue.ref) continue;
    const id = [fact.line, fact.kind, fact.mark, issue.reason, issue.charge ? fact.start : ""].join("\0");
    if (seen.has(id)) continue;
    if (flags.length === FLAG_LIMIT) {
      truncated = true;
      break;
    }
    seen.add(id);
    const { ref, reason } = issue;
    flags.push({
      kind: fact.kind,
      mark: fact.mark,
      reason,
      draftLine: fact.line,
      ...issue.charge ? { charge: true } : {},
      ...issue.window ? { window: true } : {},
      ...issue.charge || text[fact.line - 1].indexOf(fact.mark) !== fact.start ? { draftOffset: fact.start } : {},
      sourceLine: ref?.line ?? null,
      source: ref ? original[ref.line - 1] : ""
    });
  }
  return { flags, checked: reply.length, truncated, ...ledger ? { math: ledger.math } : {} };
}

// ProofPanel.jsx
var proofSample = [
  "样品 12 套，单价 80 元。\n周五寄出，运费另计，尚未确认到达时间。",
  "您订购的 12 套样品共 980 元包邮，周五保证送到。"
];
var correctedExample = "您订购的 12 套样品共 960 元，运费另计。我们将于周五寄出，到达时间尚未确认。";
var normal = (e) => String(e?.message || e).replace(/^Error invoking remote method .*?: Error: /, "");
var limit2 = 32e3;
var lines2 = (value) => value.replace(/\r\n?|[\u2028\u2029]/g, "\n");
var tooLong = "每栏最多 32,000 个字符，请分段核对。";
var needSource = "无法单独识别原始记录。请在「原始记录」粘贴原文，再点「开始核对」。";
function evidence(value) {
  const text = lines2(value || "");
  const pair = labeledReview(text);
  if (pair) return pair;
  return { source: /(?:旧稿|草稿|待发稿)[ \t]*[一二三四五六七八九十\d]*[ \t]*[:：]/u.test(text) ? "" : text };
}
var outputLine = /^(物资|材料(?:费用|费|成本|清单)|成本(?:核算|清单|明细)|费用(?:核算|明细|估算)|预算(?:明细|安排)?|报价(?:对比|汇总|分析)|询价邮件|邮件正文|对外回复|客户回复|(?:活动)?(?:招募语|招募文案|宣传语|邀请语|邀请函|通知|通知文案)|(?:发布|视频|短片)?标题|(?:拍摄|短片|视频)?脚本|镜头(?:表|清单)|分镜(?:表|清单|脚本)|练习计划|学习计划|自测题|参考答案|行动清单|会议纪要|待办事项|(?:[\p{Script=Han}]{1,6})?(?:流程|路线|清单|日程|邀请|方案|海报文案|时间表|检查表))[ \t]*[:：][ \t]*(\S.*)$/u;
function paragraphOutputs(row) {
  if (/[“”‘’"'「」『』《》【】<>#*|\x60]/u.test(row)) return null;
  const starts = [];
  for (const match of row.matchAll(/(?:^|[。！？])[ \t]*([\p{Script=Han}]{2,14})[ \t]*[：:]/gu)) {
    const name = match[1];
    if (starts.length === 8 || !outputLine.test(name + "：x") || /^(?:请|例如|比如|示例|备注|注意|附注|声明|内部|不要|优先)/u.test(name)) return null;
    starts.push(match.index + match[0].indexOf(name));
  }
  if (starts.length < 3 || starts[0] !== 0) return null;
  const parts2 = starts.map((i, n) => row.slice(i, starts[n + 1]).trim());
  for (const part of parts2) {
    const body = outputLine.exec(part)?.[2];
    if (!body || !/[\p{L}\p{N}]/u.test(body) || /：|(?<!\d):|:(?!\d)/u.test(body)) return null;
  }
  return parts2;
}
function draftSections(text) {
  if (typeof text !== "string" || !text.trim() || text.length > limit2 || /^(?:[ \t]*(?:~~~|\x60{3}|[|>]|-{3,}|<!--))|[\u202a-\u202e\u2066-\u2069]/mu.test(text)) return [];
  const original = lines2(text).trim().split("\n");
  const rows = original.length === 1 ? paragraphOutputs(original[0]) || original : original;
  const sections = [], names2 = /* @__PURE__ */ new Set();
  let style, current;
  for (const row of rows) {
    const value = row.trim();
    if (!value) {
      if (current) current.body.push(row);
      continue;
    }
    const plain2 = (!style || style === "plain") && outputLine.exec(value);
    const markdown = /^(#{1,4})[ \t]+([^ \t].{0,43}?)[ \t]*[:：]?$/.exec(value);
    const bold = /^\*\*([^*]{1,42}?)[:：]?\*\*(?:[ \t]*[:：][ \t]*(.*))?$/.exec(value);
    const bracket = /^【([^【】]{1,42})】(?:[ \t]*[:：]?[ \t]*(.*))?$/.exec(value);
    const format2 = markdown?.[1] || (bold ? "bold" : bracket ? "bracket" : plain2 ? "plain" : "");
    if (format2) {
      if (style && style !== format2 || sections.length >= 8) return [];
      const name = (markdown?.[2] || bold?.[1] || bracket?.[1] || plain2?.[1]).trim().replace(/^\*\*([^*]+)\*\*$/u, "$1").trim();
      if (!name || name.length > 36 || /[*#\x60<>{}\[\]。！？?!]/u.test(name) || names2.has(name) || name === "完整答复") return [];
      names2.add(name);
      style = format2;
      current = { name, body: [bold?.[2] || bracket?.[2] || plain2?.[2] || ""] };
      sections.push(current);
    } else {
      if (!current || style === "plain" || /^(?:#{1,6}\s|\*\*[^*]+\*\*$|【[^】]+】|(?:注|备注|附注|声明|免责声明|注意|提示|补充说明|内部说明)[:：])/.test(value)) return [];
      current.body.push(row);
    }
  }
  if (sections.length < 2) return [];
  const parts2 = sections.map((s) => ({ name: s.name, body: s.body.join("\n").trim() }));
  return parts2.every((s) => s.body) ? [{ name: "完整答复", body: text }, ...parts2] : [];
}
function locateMark(text, line, mark, offset) {
  if (!Number.isInteger(line) || line < 1 || !mark) return null;
  const rows = text.split("\n");
  const current = rows[line - 1];
  const index = offset ?? current?.indexOf(mark);
  if (!Number.isInteger(index) || index < 0 || !current?.startsWith(mark, index)) return null;
  const start = rows.slice(0, line - 1).reduce((n, s) => n + s.length + 1, 0) + index;
  return [start, start + mark.length];
}
function createProof(React, { Window, Confirm, Glyph }) {
  const { useState, useLayoutEffect, useRef, useId } = React;
  return function Proof({ close, latest, question, plainInput, seed, trial = false }) {
    const [pair, setPair] = useState(() => evidence(seed?.source));
    const [initialSource] = useState(pair.source);
    const request2 = initialSource ? "" : lines2(seed?.request || "");
    const [initialDraft] = useState(() => lines2(seed?.draft || ""));
    const fragment = seed?.fragment === true;
    const [parts2] = useState(() => fragment ? [] : draftSections(initialDraft));
    const firstPart = Number.isInteger(seed?.section) && parts2[seed.section] ? seed.section : 0;
    const [part, selectPart] = useState(firstPart);
    const [excerpt, setExcerpt] = useState((fragment || !!firstPart) && !trial && !initialSource && !seed?.compareRequest);
    const partial = fragment || !!part;
    const title = (excerpt ? "选段编辑" : "发前核对") + (seed?.example ? " · 示例" : "");
    const [edits, setEdits] = useState({});
    const switching = useRef(false);
    const compareSoon = useRef(false);
    const [source, setSource] = useState(trial ? proofSample[0] : initialSource || (seed?.compareRequest ? request2 : ""));
    const [draft, setDraft] = useState(trial ? proofSample[1] : parts2[firstPart]?.body ?? initialDraft);
    const [doc, setDoc] = useState(() => source && draft ? checkProof(source, draft) : null);
    const [demo, setDemo] = useState(trial);
    const [problem2, setProblem] = useState("");
    const [copied, setCopied] = useState(false);
    const [omission, remember] = useState(null);
    const [busy, setBusy] = useState(false);
    const [discard, setDiscard] = useState(false);
    const fields = useId();
    const before = useRef(null), after = useRef(null), heading2 = useRef(null);
    const partDirty = parts2.length > 0 && draft !== parts2[part].body;
    const dirty = !demo && (Object.keys(edits).length > 0 || partDirty || !!(source.trim() || draft.trim()) && (source !== initialSource && (!request2 || source !== request2) || !parts2.length && draft !== initialDraft));
    const baseline = source === pair.source ? pair.comparison : null;
    const long = source.length > limit2 || draft.length > limit2;
    const ready = !long && !!source.trim() && !!draft.trim();
    function leave() {
      if (!busy && !discard) {
        if (dirty) setDiscard(true);
        else close();
      }
    }
    function edit(fn, value) {
      remember(null);
      setDemo(false);
      fn(lines2(value));
      setProblem("");
      setCopied(false);
      setDoc(null);
    }
    function choosePart(index) {
      if (busy || discard || index === part || !parts2[index]) return;
      const saved = { ...edits };
      if (partDirty) saved[part] = draft;
      const next = saved[index] ?? parts2[index].body;
      delete saved[index];
      setEdits(saved);
      selectPart(index);
      edit(setDraft, next);
      if (doc && source.trim() && next.trim() && next.length <= limit2) {
        switching.current = true;
        examine(source, next);
      }
    }
    function compareExcerpt() {
      if (busy || discard) return;
      compareSoon.current = true;
      setExcerpt(false);
      if (request2 && draft.trim() && !long) examine(request2, draft);
    }
    useLayoutEffect(() => {
      if (!excerpt && compareSoon.current) {
        compareSoon.current = false;
        if (!doc) before.current?.focus();
      }
    }, [excerpt, doc]);
    function reset() {
      if (!demo || busy) return;
      edit(setSource, "");
      setDraft("");
      before.current?.focus();
    }
    function take(read) {
      try {
        const text = read();
        if (text.length > limit2) throw Error(tooLong);
        edit(setDraft, text);
        if (!source.trim()) before.current?.focus();
      } catch (e) {
        setProblem(normal(e));
      }
    }
    function compareLatest() {
      if (question.length > limit2 || latest.length > limit2) {
        setProblem(tooLong);
        return;
      }
      const record = evidence(question);
      setPair(record);
      if (record.source) examine(record.source, latest);
      else {
        edit(setDraft, latest);
        setProblem(needSource);
        before.current?.focus();
      }
    }
    function examine(s = source, d = draft) {
      if (!s.trim() || !d.trim() || busy || discard) return;
      if (s.length > limit2 || d.length > limit2) {
        setProblem(tooLong);
        return;
      }
      try {
        setDoc(checkProof(lines2(s), lines2(d)));
        setSource(lines2(s));
        setDraft(lines2(d));
        setProblem("");
      } catch {
        setProblem("这段内容暂时无法核对，原文已保留。请分段再试。");
      }
    }
    useLayoutEffect(() => {
      if (switching.current) {
        switching.current = false;
        return;
      }
      if (doc && heading2.current) {
        heading2.current.focus({ preventScroll: true });
        const container = heading2.current.closest(".sd-flow");
        if (demo && container) container.scrollTop = 0;
        else if (container && heading2.current.parentElement?.offsetHeight > container.clientHeight)
          heading2.current.scrollIntoView({ block: "start" });
        else (heading2.current.parentElement || heading2.current).scrollIntoView({ block: "nearest" });
      }
    }, [doc]);
    const removable = doc?.flags.find((f) => f.charge && omitCharge(draft, f));
    const change = removable && !omission ? omitCharge(draft, removable) : null;
    function removeOffer() {
      if (!change || busy || discard) return;
      remember({ previous: draft, phrase: change.phrase });
      setCopied(false);
      examine(source, change.text);
    }
    function undoOffer() {
      if (!omission || busy || discard) return;
      setCopied(false);
      examine(source, omission.previous);
      remember(null);
    }
    function go({ draftLine, mark, draftOffset }) {
      const location = locateMark(draft, draftLine, mark, draftOffset);
      const target = after.current;
      target.focus();
      if (location) target.setSelectionRange(...location);
      target.scrollIntoView({ block: "nearest" });
    }
    async function copy() {
      setBusy(true);
      setProblem("");
      try {
        await navigator.clipboard.writeText(draft);
        setCopied(true);
      } catch {
        after.current?.select();
        setProblem("请按 ⌘C 复制已选中的文字。");
      } finally {
        setBusy(false);
      }
    }
    return /* @__PURE__ */ React.createElement(Window, { title, type: "proof", busy, close: leave, escape: () => discard ? setDiscard(false) : leave() }, /* @__PURE__ */ React.createElement("div", { className: "sd-heading", inert: discard ? true : void 0 }, /* @__PURE__ */ React.createElement(Glyph, { name: "proof", size: 19 }), /* @__PURE__ */ React.createElement("h2", null, title), /* @__PURE__ */ React.createElement("span", { className: "sd-gap" }), /* @__PURE__ */ React.createElement("small", null, /* @__PURE__ */ React.createElement(Glyph, { name: "lock", size: 14 }), excerpt ? "仅在本机" : "本机核对"), /* @__PURE__ */ React.createElement("button", { className: "sd-icon", "aria-label": "关闭" + title, onClick: leave, disabled: busy }, /* @__PURE__ */ React.createElement(Glyph, { name: "close", size: 18 }))), /* @__PURE__ */ React.createElement("div", { className: "sd-flow scrollbar-sleek", "data-example": demo || void 0, inert: discard ? true : void 0, onKeyDown: (e) => {
      if (e.metaKey && e.key === "Enter" && !e.repeat && !e.nativeEvent.isComposing && e.keyCode !== 229 && ready) {
        e.preventDefault();
        examine();
      }
    } }, !excerpt && /* @__PURE__ */ React.createElement("div", { className: "sp-overview" }, /* @__PURE__ */ React.createElement("h3", null, demo ? "报价示例" + (draft === correctedExample ? " · 修订后" : " · 发送前") : seed ? "对照这一轮的记录和答复" : "对照原文检查待发稿"), /* @__PURE__ */ React.createElement("p", null, demo ? draft === correctedExample ? "12 套共 960 元，运费另计。周五寄出，不能承诺周五到达。点「换成我的内容」核对自己的消息。" : "点标记修改待发稿，或点「看修订示例」对比改前改后。" : seed ? seed.large ? "超出 32,000 个字符的内容未带入。请分段粘贴后点「开始核对」。" : source && source === request2 ? "已带入本轮需求。修改待发稿只影响副本，聊天原文会保留。" : !source && request2 ? "点「用本轮需求核对」，或粘贴实际记录再点「开始核对」。" : !source ? needSource : baseline ? "以提问中的原文为依据。展开「原草稿」查看改前的疑点，下方是对成稿的核对结果。" : "已带入本轮文字，检查数字、单位、时间和承诺。修改后点「重新核对」，确认后复制。" : "分别贴入原文和回复，再点「开始核对」，检查金额、时间和承诺。")), /* @__PURE__ */ React.createElement("div", { className: "sp-fields", "data-excerpt": excerpt || void 0 }, !excerpt && /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { className: "sd-line" }, /* @__PURE__ */ React.createElement("label", { htmlFor: fields + "-source" }, "原始记录"), /* @__PURE__ */ React.createElement("span", { className: "sd-gap" }), request2 && !source && draft.trim() && /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "sd-link",
        disabled: busy || long,
        onClick: () => examine(request2, draft)
      },
      "用本轮需求核对"
    ), !fragment && !parts2.length && !source && !draft && /* @__PURE__ */ React.createElement("button", { className: "sd-link", type: "button", onClick: () => {
      setDemo(true);
      examine(...proofSample);
    } }, "试用示例")), /* @__PURE__ */ React.createElement(
      "textarea",
      {
        ref: before,
        id: fields + "-source",
        value: source,
        rows: 5,
        "data-autofocus": "true",
        disabled: busy,
        onChange: (e) => edit(setSource, e.target.value),
        placeholder: "粘贴报价、客户原话或会议决定"
      }
    )), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("div", { className: "sd-line" }, /* @__PURE__ */ React.createElement("label", { htmlFor: fields + "-draft" }, fragment ? "选中的文字" : "待发稿"), /* @__PURE__ */ React.createElement("span", { className: "sd-gap" }), parts2.length > 0 && /* @__PURE__ */ React.createElement(
      "select",
      {
        className: "sp-range",
        value: part,
        "aria-label": "选择待发内容",
        disabled: busy,
        onChange: (e) => choosePart(Number(e.target.value))
      },
      parts2.map((p, i) => /* @__PURE__ */ React.createElement("option", { key: i, value: i }, i ? "只用「" + p.name + "」" : p.name, (i === part ? partDirty : edits[i] !== void 0) ? " · 已修改" : ""))
    ), !fragment && !parts2.length && !draft && /* @__PURE__ */ React.createElement("button", { className: "sd-link", onClick: () => take(plainInput) }, "用当前输入"), !fragment && !parts2.length && !draft && latest && /* @__PURE__ */ React.createElement("button", { className: "sd-link", onClick: () => take(() => latest) }, "用上条回复")), /* @__PURE__ */ React.createElement(
      "textarea",
      {
        ref: after,
        "data-autofocus": excerpt || void 0,
        id: fields + "-draft",
        value: draft,
        rows: 5,
        readOnly: busy,
        onChange: (e) => edit(setDraft, e.target.value),
        placeholder: "粘贴准备发送的文字，可直接在这里修改"
      }
    ), fragment && /* @__PURE__ */ React.createElement("p", { className: "sp-range-note" }, "只带入选中的内容。关闭前请先复制，原答复会保留。"), parts2.length > 0 && /* @__PURE__ */ React.createElement("p", { className: "sp-range-note", role: "status" }, excerpt ? "只复制当前内容。各段修改互不影响，关闭后不保留。" : part || partDirty || Object.keys(edits).length ? "只复制当前内容，各处修改分别保留到关闭。" : "可切换为单独一段，复制前可修改。"))), baseline && /* @__PURE__ */ React.createElement("details", { className: "sp-baseline" }, /* @__PURE__ */ React.createElement("summary", null, "原草稿 · ", baseline.truncated ? "仅检查了部分内容" : baseline.flags.length ? baseline.flags.length + " 处需要核对" : baseline.checked ? "未发现明显差异" : "未找到可对照的片段"), /* @__PURE__ */ React.createElement("blockquote", null, pair.prior), baseline.flags.length > 0 && /* @__PURE__ */ React.createElement("ul", null, baseline.flags.map((f, i) => /* @__PURE__ */ React.createElement("li", { key: i }, /* @__PURE__ */ React.createElement("strong", null, f.mark), /* @__PURE__ */ React.createElement("span", null, f.reason))))), long && /* @__PURE__ */ React.createElement("p", { role: "alert" }, tooLong), !doc && !excerpt && /* @__PURE__ */ React.createElement("div", { className: "sd-line sp-disclaimer" }, /* @__PURE__ */ React.createElement("small", null, "只检查常见写法，无法判断全部语义。不会自动保存或发送。"), !fragment && !parts2.length && !source && !draft && question && latest && /* @__PURE__ */ React.createElement("button", { className: "sd-link", onClick: compareLatest }, "核对上次问答")), doc && /* @__PURE__ */ React.createElement("section", { className: "sp-results" }, /* @__PURE__ */ React.createElement("h3", { tabIndex: -1, ref: heading2, "aria-live": "polite" }, baseline ? "待发稿 · " : "", doc.flags.length ? doc.flags.length + " 处需要核对" : doc.checked ? "已检查的片段中未发现明显差异" : "未识别到可对照的数字、时间或承诺"), omission && /* @__PURE__ */ React.createElement("div", { className: "sp-omission", role: "status" }, /* @__PURE__ */ React.createElement("span", null, "已从待发稿删去「", omission.phrase, "」"), /* @__PURE__ */ React.createElement("button", { type: "button", className: "sd-link", disabled: busy, onClick: undoOffer }, "撤销修改")), doc.math && /* @__PURE__ */ React.createElement("details", { className: "sp-tally" }, /* @__PURE__ */ React.createElement("summary", null, "按原文计算，合计 ", /* @__PURE__ */ React.createElement("strong", null, doc.math.total, " 元"), /* @__PURE__ */ React.createElement("span", null, "查看算式")), /* @__PURE__ */ React.createElement("dl", null, doc.math.rows.map((item) => /* @__PURE__ */ React.createElement("div", { key: item.label }, /* @__PURE__ */ React.createElement("dt", null, item.label), /* @__PURE__ */ React.createElement("dd", null, item.text), /* @__PURE__ */ React.createElement("dd", null, "原文第 ", item.line, " 行"))))), !demo && /* @__PURE__ */ React.createElement("p", { className: "sp-advice" }, doc.truncated ? "只展示部分结果。请缩短记录后重新核对。" : "规则检查可能遗漏上下文和对象变化，请对照原文确认。", doc.flags.length ? "点下方标记可回到待发稿修改。" : ""), /* @__PURE__ */ React.createElement("ol", null, doc.flags.map((flag, i) => /* @__PURE__ */ React.createElement("li", { key: i, "data-charge": flag.charge || void 0 }, /* @__PURE__ */ React.createElement("button", { className: "sp-mark", type: "button", title: "在待发稿中定位", "aria-label": "定位第 " + flag.draftLine + " 行的「" + flag.mark + "」", onClick: () => go(flag) }, /* @__PURE__ */ React.createElement("span", null, flag.mark), /* @__PURE__ */ React.createElement(Glyph, { name: "edit", size: 14 })), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("strong", null, flag.reason), flag === removable && change && /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("button", { type: "button", disabled: busy, className: "sd-link sp-remove", onClick: removeOffer }, "仅从待发稿删去「", change.phrase, "」")), flag.source && /* @__PURE__ */ React.createElement("details", null, /* @__PURE__ */ React.createElement("summary", null, "查看原文第 ", flag.sourceLine, " 行"), /* @__PURE__ */ React.createElement("blockquote", null, flag.source)))))))), problem2 && /* @__PURE__ */ React.createElement("p", { className: "sd-issue", role: "alert" }, problem2), discard ? /* @__PURE__ */ React.createElement(Confirm, { cancel: () => setDiscard(false), confirm: close, text: "关闭后不会保留核对内容和修改。", label: "放弃并关闭" }) : /* @__PURE__ */ React.createElement("footer", { className: "sd-footer" }, /* @__PURE__ */ React.createElement("small", { role: "status" }, copied ? partial ? "已复制所选段落" : "已复制待发稿" : excerpt ? "原答复不会改变。" : "只用本机规则，不调用模型。"), /* @__PURE__ */ React.createElement("span", { className: "sd-gap" }), excerpt ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("button", { className: "sd-secondary", disabled: busy || !draft.trim() || long, onClick: compareExcerpt }, request2 ? "用本轮需求核对" : "对照原文"), /* @__PURE__ */ React.createElement("button", { className: "sd-primary", disabled: busy || !draft.trim() || long, onClick: copy }, copied ? "已复制" : partial ? "只复制这段" : "复制待发稿")) : demo ? /* @__PURE__ */ React.createElement(React.Fragment, null, draft === correctedExample ? /* @__PURE__ */ React.createElement("button", { className: "sd-secondary", onClick: () => examine(...proofSample) }, "回看原稿") : null, /* @__PURE__ */ React.createElement("button", { className: draft === correctedExample ? "sd-primary" : "sd-secondary", onClick: reset }, "换成我的内容"), draft !== correctedExample && /* @__PURE__ */ React.createElement("button", { className: "sd-primary", onClick: () => examine(proofSample[0], correctedExample) }, "看修订示例")) : /* @__PURE__ */ React.createElement(React.Fragment, null, draft.trim() && /* @__PURE__ */ React.createElement("button", { disabled: busy, className: "sd-secondary", onClick: copy }, copied ? "已复制" : partial ? "只复制这段" : "复制待发稿"), /* @__PURE__ */ React.createElement("button", { className: "sd-primary", disabled: !ready || busy, onClick: () => examine() }, doc ? "重新核对" : "开始核对", /* @__PURE__ */ React.createElement("kbd", null, "⌘↵")))));
  };
}

// guide.json
var guide_default = [
  {
    id: "plan",
    title: "说出需求，让助手建议分工",
    icon: "idea",
    cta: "试试帮我分工",
    intro: "先说你想得到什么。日常对话会自动判断，简单问题直接答。完整工作区里，点「按我的需求分工」先看安排。",
    steps: [
      "在日常对话点「帮我分工」，在已有项目对话里点「分工协作」。写下目标，发送后先看建议。",
      "看每一步由谁做、交付什么。也可点「用模型细化」再拟一版，这会多花一些时间。点「调整分工」改职责和顺序，确认后点「按此分工开始」。",
      "想跳过分工就点「直接回答」，想保留原文再改就点「取消」。完成后点「保存分工」，核对名称和职责。下次从新对话的「已保存的分工」选用。"
    ],
    note: "同一个本机模型会分步完成。读取文件、导出等操作仍需单独批准。使用固定团队时，先点「切回单聊」。",
    path: "输入框 → 帮我分工 / 分工协作",
    terms: [
      "智能分工",
      "自动分工",
      "帮我分工",
      "任务分工",
      "推荐分工",
      "自动判断",
      "分工",
      "保存分工",
      "已保存的分工"
    ]
  },
  {
    id: "proof",
    title: "检查一条准备发送的消息",
    icon: "proof",
    cta: "打开发前核对",
    intro: "你已有原文和草稿，想核对金额、时间或交付承诺。",
    steps: [
      "把订单、会议决定等依据贴进「原始记录」，把准备发出的文字贴进「待发稿」。",
      "点「开始核对」。点高亮词回到原句修改，也可以展开原文行查看依据。",
      "改完再核对，点「复制待发稿」，回到需要发送消息的应用粘贴。"
    ],
    note: "可以先点「试用示例」。答复下的「复核这条答复」会带入副本。若看到收费提醒，点「核对并修改」核实依据。规则可能遗漏复杂语义。",
    path: "工具 → 发前核对",
    terms: [
      "发前核对",
      "发前检查",
      "对照原记录"
    ]
  },
  {
    id: "excerpt",
    title: "单独复制一段答复",
    icon: "copy",
    cta: "试用选段编辑",
    intro: "只想取走一部分？有标题时可以按段选。没有标题时，直接拖选答复里的一段文字，点「编辑选中内容」。",
    steps: [
      "点答复下的「选段编辑」，选择想使用的段落。",
      "在待发稿里修改，或从右上方切换段落。各段修改互不影响。",
      "点「只复制这段」。需要核对数字时，先点「用本轮需求核对」，或点「对照原文」补充依据。"
    ],
    note: "复制后由你粘贴，不会自动发送。关闭会丢弃副本的修改，聊天原文保留。",
    path: "答复下方 → 选段编辑",
    terms: [
      "选段编辑",
      "编辑选中内容",
      "手动选段",
      "分段复制",
      "选段复制",
      "只复制这段"
    ]
  },
  {
    id: "notes",
    title: "从记录中找出待办",
    icon: "list",
    cta: "打开随手整理",
    intro: "把群聊、会议记录或购物清单整理成能逐条勾掉的待办。",
    steps: [
      "粘贴记录后点「提取待办」，也可以先点「试用示例」。",
      "勾选需要的事项，直接点文字编辑。点行号看原文，条件句需要自己确认。",
      "点右下角「添加」把选中项留在当前聊天，或点「复制清单」粘贴到其他应用。"
    ],
    note: "也可以从「更多 → 随手整理」打开。加入待办后，下次聊天会把未完成项发给本机模型。点「接着做」可找回。",
    path: "工具 → 随手整理",
    terms: [
      "随手整理",
      "提取待办"
    ]
  },
  {
    id: "sheet",
    title: "把文字整理成 Excel",
    icon: "grid",
    cta: "打开表格模板",
    intro: "适合从零散记录中整理物品、数量、单价等数据。",
    steps: [
      "填写列名和原始记录。没有数据时，先点「试填示例」。",
      "点「填入聊天框」，核对内容后点发送。",
      "预览表格，确认后再新建文件。也可以只复制表格，拒绝创建文件。"
    ],
    note: "本机模型负责整理。导出前请核对数字，结果中的文件链接可打开成品。",
    path: "模板 → 整理成表格",
    terms: [
      "表格模板",
      "整理成表格"
    ]
  },
  {
    id: "compare",
    title: "比较几份报价",
    icon: "bars",
    cta: "打开报价模板",
    intro: "用当前项目中的报价文件，核对税费、运费、安装费和已知合计。",
    steps: [
      "填写核对重点，点「填入聊天框」。",
      "在文字末尾输入 @，选择一份项目报价文件。重复选择，至少两份，再点发送。",
      "确认读取的文件名单。检查合计和费用出处，有未明确的费用时先向供应商确认。"
    ],
    note: "普通比价按原文规则核算，金额不交给模型推算。写入 Excel 前会另行确认。",
    path: "模板 → 报价对比",
    terms: [
      "报价对比",
      "比价功能"
    ]
  },
  {
    id: "gallery",
    title: "把常用写法存成模板",
    icon: "pin",
    cta: "打开常用模板",
    intro: "反复写周报或答复客户时，可以把不变的部分留在本机。",
    steps: [
      "选择内置模板并点「改为我的模板」，或直接点「新建模板」。",
      "取一个名字，在正文中用 {{字段名}} 标出要替换的部分，例如 {{本周进展}}。",
      "保存后填空。点图钉置顶。「新任务」里会显示最近置顶的两项，其余可在「全部模板」里找到。"
    ],
    note: "模板正文保存在当前配置。本次填空只有放进聊天后才会成为输入内容。",
    path: "左侧 → 模板",
    terms: [
      "常用模板",
      "个人模板",
      "全部模板",
      "置顶模板",
      "模板库"
    ]
  },
  {
    id: "review",
    title: "请模型分步复核一次",
    icon: "run",
    cta: "填入复核示例",
    intro: "既要检查一份长稿，又要一份修订稿。只做一次，无需设置团队。",
    steps: [
      "在「新任务 → 看看例子」点「检查一份草稿」，先看报价示例里的差异和修订稿。",
      "点「用我的材料」，贴入「原始记录」和「待改草稿」，再点「填入对话」。也可以直接试用示例。",
      "核对输入后点发送。助手会梳理、对照、成稿。下一条消息恢复原来的处理方式。"
    ],
    note: "也可以从「工具 → 协作与流程 → 分工协作」进入。单聊由同一个本机模型分步处理，已启用的团队会沿用其分工。",
    path: "新任务 → 看看例子 → 检查一份草稿",
    terms: [
      "分步复核",
      "一次性复核",
      "检查一份草稿"
    ]
  },
  {
    id: "crew",
    title: "让固定成员长期分工",
    legacy: "「本机小组」是旧版的团队功能。临时配合直接点「帮我分工」。想在同一聊天沿用相同职责，可以设置固定团队。",
    icon: "folder",
    cta: "管理自定义团队",
    intro: "任务经常重复时，固定成员和职责。启用后只影响当前聊天，仍由你发送每次任务。",
    steps: [
      "点「新建团队」，或从已保存的分工创建团队。核对成员、职责和顺序。",
      "点「只保存」留待以后使用，或点「保存并启用」。发送新任务才开始。想退出就点「切回单聊」。",
      "想试例子，可点「从周报审校开始」，保存并启用后点「填入周报示例」。"
    ],
    note: "也可以从「更多 → 协作与流程 → 自定义团队」打开。只做一次，用「帮我分工」或「分步复核」。周报练习在「分工协作 → 一起写周报」，点「用我的材料」后可以「启用并填入」。",
    path: "工具 → 协作与流程 → 自定义团队",
    terms: [
      "本机小组",
      "本地小组",
      "分工协作",
      "一起写周报",
      "自定义团队",
      "团队模式",
      "本机团队",
      "团队功能",
      "固定团队",
      "固定分工"
    ],
    previous: {
      intro: "适合反复做同一类事。比如让审校核对数字，再让编辑写周报。每次手动发送才开始。",
      path: "更多 → 协作与流程 → 分工协作",
      steps: [
        "点「一起写周报」看示例。点「用我的材料」，贴入本周记录，再点「启用并填入」。核对内容后点发送。",
        "展开审校意见，点「对照原记录」检查成稿。下周可在本对话直接发新材料。点「切回单聊」即可退出。",
        "需要改分工，在「更多 → 协作与流程 → 自定义团队」点「从周报审校开始」，修改后点「保存并启用」。也可点「填入周报示例」试用。"
      ],
      note: "不同成员可以使用同一个模型。仅分工一次，可用「帮我分工」或「分步复核」。"
    }
  },
  {
    id: "drafts",
    title: "保存文字，下次接着做",
    icon: "pen",
    cta: "打开草稿箱",
    intro: "输入一半需要换个任务时，先把文字留在这段聊天里。",
    steps: [
      "把光标放在聊天输入框，按 ⌘S 暂存文字。也可以点顶部「草稿箱」，或从「更多」打开。",
      "稍后点左侧「接着做」，点对应的草稿数量，回到原来的聊天。",
      "选择要恢复的草稿。检查输入框，再决定是否发送。"
    ],
    note: "草稿按项目和对话分开。带图片或无法还原的引用时，原输入会保留在原处。",
    path: "顶部 → 草稿箱",
    terms: [
      "草稿箱",
      "暂存草稿",
      "接着做"
    ]
  },
  {
    id: "teams",
    title: "连接本机模型",
    icon: "settings",
    cta: "打开模型与权限",
    intro: "预览分工不用加载模型。正式回答需要这台 Mac 上的本机模型服务。已有可用模型时，直接开始即可。",
    steps: [
      "没有检测到模型时，打开 Sushi 或 Ollama，确认已安装本机聊天模型。如果用 LM Studio，在 Developer 中打开 Start server。",
      "在「模型与权限」里点「检查连接」或「重新检查」。看到可用模型后，保留自动选择即可。",
      "关闭面板，输入「你好」并发送，检查能否收到答复。新加载的模型可在新任务中选择。"
    ],
    note: "也可从「更多 → 模型与权限」打开。兼容的 Sushi 模型会按内存决定加载方式，默认无需开启省内存模式。可在「内存管理」中点「省内存」固定本聊天的文字模式。更改设置后，仍需手动发送。",
    path: "工具 → 模型与权限",
    terms: [
      "本机模型",
      "检查模型",
      "检查连接",
      "模型与权限",
      "连接本机模型",
      "省内存模式",
      "内存自动调节",
      "开启省内存模式"
    ]
  }
];

// Guidance.jsx
var lessons = guide_default;
var excerptExample = {
  draft: "学习计划：每天观察一种光线，拍三张相同主体的照片，对比阴影和色彩。\n自测题：选出最满意的一张。如果换个时间拍，主体和背景会有什么变化？",
  section: 2,
  example: true
};
var directions = {
  "文稿": ["生成文稿", "在后面写主题和要点，再点发送。会先预览 Word 文稿。", "为读书会写一份换书通知。周六下午两点在社区图书室，每人带一本书。"],
  "表格": ["生成表格", "在后面粘贴数据并写明列名，再点发送。会先预览 Excel 表格。", "用物品、数量、单价三列做表。签字笔 12 支，每支 3.5 元。文件夹 20 个，每个 2 元。"],
  "纪要": ["会议纪要", "在后面粘贴会议记录，点发送提取分工和截止日期。", "试用会定在下周三。小周周五前交邀请名单，小何周一确认场地。预算待定。"],
  "比价": ["对比报价", "输入 @ 选择至少两份报价，再点发送。会先请求读取附件。"],
  "清单": ["文件清单", "输入 @ 选择项目文件或文件夹，点发送预览清单。"],
  "复核": ["复核附件", "输入 @ 选取文件，写明要核对的内容，再点发送。"],
  "协作": ["分步复核", "在后面写下要核对的问题，贴入原文和草稿，再点发送。", quoteSample],
  "请教": ["请教一次", "输入 @ 选择助手，再写问题。发送后只请它参与这一轮。"],
  "会诊": ["按需咨询", "在后面写问题和关注点，点发送后允许只读当前项目。"],
  "工作流": ["运行工作流", "写下本次任务，再点发送。新任务将替换本聊天的上次进度。"],
  "重跑": ["重做一步", "核对步骤编号，按需补充要求和附件，再点发送。"],
  "继续": ["继续工作流", "点发送从未完成的步骤继续。不会重做已完成的步骤。"],
  "进度": ["查看进度", "点发送查看上次工作流执行到哪一步。"],
  "出处": ["查看出处", "输入 @ 选一个项目文件，再输入要查找的关键词。"],
  "检索": ["检索本机资料", "在后面输入关键词，再点发送。首次使用请先建立索引。"],
  "索引": ["建立索引", "点发送，确认后会读取本项目资料并在本机建立索引。"],
  "清除索引": ["清除索引", "点发送，再确认是否移除索引。源文件会保留。"],
  read: ["只读分析", "写明项目中要查什么，点发送。只读当前项目。"],
  "审阅": ["审阅代码", "写下关注点，点发送后只读检查当前 Git 分支。"],
  write: ["修改项目", "写明要改的文件和要求，再点发送。授权后才可修改文件。"],
  "验收": ["修改并验收", "写下修改目标和验收标准，再点发送并检查授权范围。"],
  mac: ["操作 Mac", "写明应用、窗口和动作，点发送后会分别请求查看和操作权限。"],
  "检查点": ["查看检查点", "点发送查看本聊天的文件改动和编号。"],
  "对照": ["对照文件", "在后面输入项目内的相对路径，点发送比较差异。"],
  "恢复检查点": ["恢复文件", "在后面输入检查点编号，点发送后需再次确认恢复。"],
  "竞技场": ["比较代码方案", "写下同一任务的目标，再点发送。确认后会创建独立工作树。"],
  "方案": ["查看候选", "点发送查看本聊天的候选方案和编号。"],
  "采纳": ["采纳候选", "写下方案编号，点发送后会另行请求合入。"],
  "诊断": ["会话信息", "点发送查看当前助手、模型和权限。"],
  "扩展": ["查看扩展", "点发送查看当前项目可用的扩展。"],
  "服务": ["MCP 服务", "点发送查看已接入的服务，连接与调用需另行确认。"],
  "规则": ["命令规则", "点发送查看本机命令的审批规则。"],
  "帮助": ["命令帮助", "点发送查看可用命令及示例。"],
  "导入旧记录": ["导入聊天记录", "请先检查下方内容。点发送后会成为本聊天的上下文。"],
  "仅对话": ["仅对话", "确认内容后，点输入框右下角的发送按钮。不会读取文件。"]
};
function commandHint(text, team = false, record) {
  if (typeof text !== "string" || !text.startsWith("/")) return null;
  const name = text.slice(1, 24).split(/\s/u, 1)[0];
  if (!Object.hasOwn(directions, name)) return null;
  const [title, message, example] = directions[name];
  const hasText = !!text.slice(1 + name.length).trim();
  const needsSingle = team && ["会诊", "审阅", "write", "验收", "mac"].includes(name);
  const attachment = ["比价", "复核", "清单", "出处", "请教"].includes(name);
  const filled = hasText && example && name !== "协作";
  let advice = message;
  if (name === "出处") {
    let count2 = 0;
    for (const line of record?.document?.content || []) {
      for (const part of line.content || []) if (part.type === "nativeChatFileReference") count2++;
    }
    if (count2 === 1) advice = "输入关键词，再点发送。允许读取后，本机会列出原文和行号，无需等待模型。";
    if (count2 > 1) advice = "查原文时只选一份文件，请移除多余的引用。";
  }
  const hint = needsSingle ? "此操作只支持单聊。先切回单聊，再补充要求并发送。" : filled ? "检查内容后点发送。结果会先预览，确认后才新建文件。" : name === "协作" ? (hasText ? "检查材料后点发送，将依次整理、核对、成稿。" : message) + (team ? "仅这次按当前团队分工。" : "仅这次使用同一个本机模型分步处理。") : advice;
  return { name, title, hint, example: !hasText && example || "", attachment, needsSingle };
}
var reviewExample = "/协作 " + directions["协作"][2];
function createGuidance(React, { Window, Glyph }) {
  const { useState, useRef, useLayoutEffect } = React;
  function Guide({ close, start }) {
    const [current, setCurrent] = useState(lessons[0]);
    const [detail, setDetail] = useState(false);
    const [query, setQuery] = useState("");
    const menu = useRef(null), head = useRef(null), searchRef = useRef(null), listRef = useRef(null);
    const filter = query.trim().toLowerCase();
    const visible = filter ? lessons.filter((row) => (row.title + " " + row.path + " " + row.intro + " " + row.steps.join(" ")).toLowerCase().includes(filter)) : lessons;
    const active = visible.includes(current) ? current : visible[0] || current;
    function show(row) {
      setDetail(true);
      setCurrent(row);
    }
    function back() {
      setDetail(false);
      requestAnimationFrame(() => menu.current?.querySelector("[aria-current=true]")?.focus());
    }
    useLayoutEffect(() => {
      if (detail && !menu.current?.offsetWidth) head.current?.focus({ preventScroll: true });
      if (head.current) head.current.parentElement.scrollTop = 0;
    }, [active, detail]);
    return /* @__PURE__ */ React.createElement(Window, { type: "guide", title: "使用指南", close, escape: () => {
      if (query && document.activeElement === searchRef.current) {
        setQuery("");
        return;
      }
      if (detail && !menu.current?.offsetWidth) back();
      else close();
    } }, /* @__PURE__ */ React.createElement("div", { className: "sd-heading" }, detail && /* @__PURE__ */ React.createElement("button", { className: "sd-icon sd-small-only", "aria-label": "返回指南目录", onClick: back }, /* @__PURE__ */ React.createElement(Glyph, { name: "left" })), /* @__PURE__ */ React.createElement(Glyph, { name: "book", size: 18 }), /* @__PURE__ */ React.createElement("h2", null, "使用指南"), /* @__PURE__ */ React.createElement("span", { className: "sd-gap" }), /* @__PURE__ */ React.createElement("button", { className: "sd-icon", "aria-label": "关闭使用指南", onClick: close }, /* @__PURE__ */ React.createElement(Glyph, { name: "close", size: 18 }))), /* @__PURE__ */ React.createElement("div", { className: "sd-library", "data-detail": detail }, /* @__PURE__ */ React.createElement("aside", { ref: menu, "aria-label": "指南目录" }, /* @__PURE__ */ React.createElement("label", { className: "sd-search" }, /* @__PURE__ */ React.createElement(Glyph, { name: "search" }), /* @__PURE__ */ React.createElement(
      "input",
      {
        ref: searchRef,
        type: "search",
        "aria-label": "查找使用指南",
        placeholder: "查找指南或操作",
        value: query,
        onChange: (e) => setQuery(e.target.value),
        onKeyDown: (e) => {
          if (e.nativeEvent.isComposing) return;
          if (e.key === "Escape" && query) {
            e.preventDefault();
            e.stopPropagation();
            setQuery("");
          }
          if (e.key === "Enter" && visible.length) {
            e.preventDefault();
            show(visible[0]);
          }
          if (e.key === "ArrowDown") {
            e.preventDefault();
            (listRef.current?.querySelector("[aria-current=true]") || listRef.current?.querySelector("[data-guide]"))?.focus();
          }
        }
      }
    )), /* @__PURE__ */ React.createElement("div", { className: "sd-index scrollbar-sleek", ref: listRef, onKeyDown: (e) => {
      if (!["ArrowUp", "ArrowDown"].includes(e.key) || e.nativeEvent.isComposing) return;
      const els = [...e.currentTarget.querySelectorAll("[data-guide]")];
      const idx = els.indexOf(e.target);
      if (idx < 0) return;
      e.preventDefault();
      if (e.key === "ArrowUp" && idx === 0) searchRef.current?.focus();
      else {
        const nextIdx = Math.max(0, Math.min(els.length - 1, idx + (e.key === "ArrowDown" ? 1 : -1)));
        els[nextIdx]?.focus();
        if (visible[nextIdx]) setCurrent(visible[nextIdx]);
      }
    } }, !visible.length && /* @__PURE__ */ React.createElement("p", null, "没有匹配的指南。"), filter ? visible.map((row) => /* @__PURE__ */ React.createElement(
      "button",
      {
        key: row.id,
        type: "button",
        "data-guide": row.id,
        "data-autofocus": row === lessons[0],
        tabIndex: row === active ? 0 : -1,
        "aria-current": row === active ? "true" : void 0,
        onClick: () => show(row)
      },
      /* @__PURE__ */ React.createElement(Glyph, { name: row.icon }),
      /* @__PURE__ */ React.createElement("span", null, row.title)
    )) : [
      ["分工与协作", ["plan", "review", "crew"]],
      ["核对与整理", ["proof", "excerpt", "notes", "drafts"]],
      ["模板与本机模型", ["sheet", "compare", "gallery", "teams"]]
    ].map(([groupTitle, ids]) => {
      const items = ids.map((id) => visible.find((r) => r.id === id)).filter(Boolean);
      return items.length ? /* @__PURE__ */ React.createElement("section", { key: groupTitle }, /* @__PURE__ */ React.createElement("h3", null, groupTitle), items.map((row) => /* @__PURE__ */ React.createElement(
        "button",
        {
          key: row.id,
          type: "button",
          "data-guide": row.id,
          "data-autofocus": row === lessons[0],
          tabIndex: row === active ? 0 : -1,
          "aria-current": row === active ? "true" : void 0,
          onClick: () => show(row)
        },
        /* @__PURE__ */ React.createElement(Glyph, { name: row.icon }),
        /* @__PURE__ */ React.createElement("span", null, row.title)
      ))) : null;
    }))), /* @__PURE__ */ React.createElement("div", { className: "sd-detail" }, /* @__PURE__ */ React.createElement("div", { className: "sd-flow scrollbar-sleek" }, /* @__PURE__ */ React.createElement("h3", { ref: head, tabIndex: -1 }, active.title), /* @__PURE__ */ React.createElement("p", { className: "sd-guide-path" }, active.path), /* @__PURE__ */ React.createElement("p", null, active.intro), /* @__PURE__ */ React.createElement("ol", null, active.steps.map((step, i) => /* @__PURE__ */ React.createElement("li", { key: i }, step))), /* @__PURE__ */ React.createElement("p", { className: "sd-guide-note" }, active.note)), /* @__PURE__ */ React.createElement("div", { className: "sd-footer" }, /* @__PURE__ */ React.createElement("small", null, "不会自动发送"), /* @__PURE__ */ React.createElement("span", { className: "sd-gap" }), /* @__PURE__ */ React.createElement("button", { className: "sd-primary", onClick: () => start(active.id) }, active.cta, /* @__PURE__ */ React.createElement(Glyph, { name: "arrow" }))))));
  }
  function PromptHint({ composerRef, bar, active, sessionId, team, choose, sample, clearMode, blocked, crew, offline, personalize, direction, mode }) {
    const [current, setCurrent] = useState(null);
    const [occupied, setOccupied] = useState(false);
    const [exampleScene, setExampleScene] = useState("");
    const [hidden, setHidden] = useState("");
    useLayoutEffect(() => {
      if (!active) {
        setCurrent(null);
        setExampleScene("");
        return;
      }
      let handle = 0, timer;
      function predict() {
        const editor = composerRef.current;
        if (editor?.isComposing?.()) return;
        const hint = nextSend(editor?.studioDraft?.(), sessionId, mode);
        direction((prev) => prev?.sessionId === sessionId && prev.mode === mode && prev.kind === hint.kind && prev.detail === hint.detail && prev.count === hint.count ? prev : { ...hint, mode, sessionId });
      }
      const update = () => {
        handle = 0;
        const editor = composerRef.current;
        if (editor?.isComposing?.()) return;
        const state = editor?.studioDraft?.();
        const value = state?.sessionId === sessionId && !state.goal ? state.input?.value : "";
        const rich = !!(state?.images || state?.reply || state?.staged || state?.record?.targetSelection || state?.record?.images?.length || Object.keys(state?.record?.pastedTextFiles || {}).length);
        setOccupied(!!state?.input?.value || !!state?.goal || rich);
        setExampleScene(rich ? "" : value === reviewExample ? "review" : team && value === weeklySample ? "weekly" : "");
        if (direction) {
          clearTimeout(timer);
          if (!value || rich || state?.goal) predict();
          else timer = setTimeout(predict, 160);
        }
        const hint = commandHint(value, team, state?.record);
        setCurrent((previous) => previous?.name === hint?.name && previous?.hint === hint?.hint && previous?.example === hint?.example ? previous : hint);
        setHidden((previous) => previous === hint?.name ? previous : "");
      };
      const schedule2 = () => {
        if (!handle) handle = requestAnimationFrame(update);
      };
      const parent = bar.current?.closest(".studio-composer-scope");
      if (!parent) return;
      const observer = new MutationObserver((events) => {
        if (events.some((e) => e.target.parentElement?.closest("[data-native-chat-prompt-editor]") || e.target.matches?.("[data-native-chat-prompt-editor]"))) schedule2();
      });
      observer.observe(parent, { subtree: true, childList: true, characterData: true });
      parent.addEventListener("input", schedule2);
      parent.addEventListener("compositionend", schedule2);
      schedule2();
      return () => {
        clearTimeout(timer);
        cancelAnimationFrame(handle);
        observer.disconnect();
        parent.removeEventListener("input", schedule2);
        parent.removeEventListener("compositionend", schedule2);
      };
    }, [sessionId, active, team, direction, mode]);
    if (!active) return null;
    const replace = personalize && !offline && exampleScene && /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        "data-personalize": exampleScene,
        disabled: blocked,
        onClick: () => personalize(exampleScene, "sample")
      },
      "换成我的材料"
    );
    const connect = "先点「查看连接步骤」，连上本机模型后再发送。";
    if ((!current || current.name === hidden) && crew) return /* @__PURE__ */ React.createElement("div", { className: "sd-team-current sd-hintline", "data-compact": crew.compact || void 0 }, /* @__PURE__ */ React.createElement("div", { role: "status" }, /* @__PURE__ */ React.createElement("strong", null, crew.rolesAsTitle && !crew.compact ? "固定分工" : crew.title), crew.compact && !offline ? "下一条仍按此分工。" : /* @__PURE__ */ React.createElement(React.Fragment, null, crew.summary, /* @__PURE__ */ React.createElement("span", null, offline ? connect : occupied ? "核对内容后点发送。" : "写好任务后点发送。"))), !occupied && crew.example && /* @__PURE__ */ React.createElement(React.Fragment, null, !offline && personalize && /* @__PURE__ */ React.createElement("button", { type: "button", disabled: blocked, onClick: () => personalize("weekly", "empty") }, "填入本周记录"), !crew.compact && /* @__PURE__ */ React.createElement("button", { type: "button", disabled: blocked, onClick: () => crew.fill(crew.example) }, "填入周报示例")), exampleScene === "weekly" && crew.example && replace, /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => choose(null, "auto"), disabled: blocked }, "切回单聊"));
    if (!current || current.name === hidden) return null;
    const needsConnection = offline && !current.needsSingle && ["协作", "文稿", "表格", "纪要", "请教", "会诊", "工作流", "仅对话", "审阅"].includes(current.name);
    return /* @__PURE__ */ React.createElement("div", { className: "sd-hintline" }, /* @__PURE__ */ React.createElement("div", { role: "status" }, /* @__PURE__ */ React.createElement("strong", null, crew ? crew.title + " · " : "", current.title), /* @__PURE__ */ React.createElement("span", null, needsConnection ? connect : current.hint)), exampleScene === "review" && replace, (current.needsSingle || crew) && /* @__PURE__ */ React.createElement("button", { type: "button", disabled: blocked, onClick: () => choose(null, "auto") }, "切回单聊"), !current.needsSingle && current.example && /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => sample(current.name, current.example) }, "填入示例"), /* @__PURE__ */ React.createElement("button", { type: "button", title: "去掉开头的指令，保留后面的内容", onClick: () => clearMode(current.name) }, "移除指令"), /* @__PURE__ */ React.createElement("button", { type: "button", "aria-label": "隐藏操作提示", title: "隐藏操作提示", onClick: () => setHidden(current.name) }, /* @__PURE__ */ React.createElement(Glyph, { name: "close", size: 14 })));
  }
  return { Guide, PromptHint };
}

// Collaboration.jsx
var scenes = [
  { id: "review", title: "检查一份草稿", caption: "对照原文，找出差异并给出修订稿", icon: "proof" },
  { id: "weekly", title: "一起写周报", caption: "审校核对数字，编辑整理成稿", icon: "weekly" }
];
var examples = [reviewExample, weeklySample].map((text) => {
  const [instruction2, source, draft] = text.split("\n");
  return { text, instruction: instruction2, source: source.slice(3), draft: draft.slice(3) };
});
var normal2 = (e) => String(e?.message || e).replace(/^Error invoking remote method .*?: Error: /, "");
function createCollaboration(React, { Window, Confirm, Glyph }) {
  const { useState, useId, useRef, useLayoutEffect } = React;
  function Walkthrough({ weekly: weekly2, example }) {
    return /* @__PURE__ */ React.createElement("section", { className: "sc-example", "aria-label": "示例预览" }, /* @__PURE__ */ React.createElement("div", { className: "sc-caption" }, "示例预览", /* @__PURE__ */ React.createElement("span", null, "未发送")), /* @__PURE__ */ React.createElement("div", { className: "sc-sample" }, /* @__PURE__ */ React.createElement("p", null, /* @__PURE__ */ React.createElement("strong", null, weekly2 ? "本周记录" : "原文"), example.source), /* @__PURE__ */ React.createElement("p", null, /* @__PURE__ */ React.createElement("strong", null, "草稿"), example.draft)), /* @__PURE__ */ React.createElement("ol", { className: "sc-steps" }, /* @__PURE__ */ React.createElement("li", null, /* @__PURE__ */ React.createElement("h3", null, weekly2 ? "审校核对数字" : "找出差异"), /* @__PURE__ */ React.createElement("p", null, weekly2 ? /* @__PURE__ */ React.createElement(React.Fragment, null, "给出建议的是 ", /* @__PURE__ */ React.createElement("b", null, "8 人"), "，建议条数未知。修复了 ", /* @__PURE__ */ React.createElement("b", null, "3 个"), "问题。") : /* @__PURE__ */ React.createElement(React.Fragment, null, "12 × 80 = ", /* @__PURE__ */ React.createElement("b", null, "960 元"), "，运费另计。周五是寄出日期，到达时间未定。"))), /* @__PURE__ */ React.createElement("li", null, /* @__PURE__ */ React.createElement("h3", null, weekly2 ? "编辑整理成稿" : "给出修订稿"), weekly2 ? /* @__PURE__ */ React.createElement("p", null, "本周进展　12 人参与试用，8 人给出建议，已修复 3 个问题。", /* @__PURE__ */ React.createElement("br", null), "下周计划　回访尚未提交建议的试用者。") : /* @__PURE__ */ React.createElement("p", null, correctedExample))));
  }
  return function Collaboration({
    initial: initial2,
    canArrange = false,
    savedPlans = 0,
    teams = [],
    current,
    offline,
    blocked,
    plainInput,
    prepareInput,
    activate,
    close,
    committed,
    start,
    resume: hold,
    token: token2,
    verify,
    detached,
    single,
    personalize = ""
  }) {
    const [saved] = useState(() => token2 && hold?.current?.token === token2 ? hold.current : null);
    const [tab, setTab] = useState(saved?.tab || (initial2 === "weekly" ? "weekly" : initial2 === "together" && canArrange ? "plan" : "review"));
    const planning = tab === "plan" && canArrange;
    const [request2, setRequest] = useState("");
    React.useEffect(() => {
      if (!planning) return;
      try {
        setRequest(plainInput?.()?.trim().slice(0, 240) || "");
      } catch {
        setRequest("");
      }
    }, [planning, token2]);
    const [editing, setEditing] = useState(!!saved || !!personalize);
    const [source, setSource] = useState(saved?.source || ""), [draft, setDraft] = useState(saved?.draft || "");
    const [busy, setBusy] = useState(false), [error, setError] = useState("");
    const [confirmation, setConfirmation] = useState(null);
    const sourceField = useRef(null), flow = useRef(null), guard = useRef(false);
    const id = useId(), weekly2 = tab === "weekly";
    const template = React.useMemo(() => weeklyExample(current) ? current : weeklySetup(teams), [teams, current]);
    const active = !!template.id && current?.id === template.id;
    const example = examples[weekly2 ? 1 : 0];
    const dirty = !!(source.trim() || draft.trim());
    const referring = dirty && !editing;
    const ready = !editing || !!(source.trim() && (weekly2 || draft.trim()));
    const changing = weekly2 && !active;
    const prompt = editing ? example.instruction + "\n原文：" + source.trim() + (draft.trim() ? "\n草稿：" + draft.trim() : "") : example.text;
    const long = editing && prompt.length > 32e3;
    const locked = blocked || busy || !!confirmation;
    useLayoutEffect(() => {
      if (hold) hold.current = dirty ? { token: token2, tab, source, draft } : null;
    }, [token2, tab, source, draft, hold, dirty]);
    useLayoutEffect(() => {
      if (flow.current) flow.current.scrollTop = 0;
      if (editing) sourceField.current?.focus({ preventScroll: true });
      else if (referring) flow.current?.querySelector('[tabindex="-1"]')?.focus({ preventScroll: true });
    }, [editing, tab, referring]);
    function exit() {
      if (busy) return;
      if (confirmation) {
        setConfirmation(null);
        return;
      }
      if (dirty) setConfirmation({ discard: true });
      else close();
    }
    function useExisting(set) {
      try {
        set(plainInput());
        setError("");
      } catch (e) {
        setError(normal2(e));
      }
    }
    async function apply(prepared, mode) {
      if (guard.current || blocked) return;
      guard.current = true;
      setBusy(true);
      setConfirmation(null);
      setError("");
      let changed = false;
      try {
        prepared.check?.();
        if (changing) {
          await activate(template);
          changed = true;
        } else await verify?.(current);
        await prepared.apply(mode);
        committed();
      } catch (e) {
        setError((changed ? "分工已启用，未能填入。" : "") + normal2(e));
      } finally {
        guard.current = false;
        setBusy(false);
      }
    }
    function submit() {
      if (!ready || locked || offline || long || referring || !weekly2 && detached) return;
      try {
        const replacing = personalize === "sample" && editing && tab === initial2;
        const prepared = prepareInput(prompt, replacing ? { example: example.text } : void 0);
        if (prepared.occupied) {
          if (!prepared.canStash) throw Error("输入框里有无法暂存的内容。请先处理原草稿或附件，再回来填入。");
          setConfirmation({ prepared });
        } else void apply(prepared, "fill");
      } catch (e) {
        setError(normal2(e));
      }
    }
    async function resume(team) {
      if (guard.current || locked) return;
      guard.current = true;
      setBusy(true);
      setError("");
      try {
        await activate(team);
        committed();
      } catch (e) {
        setError(normal2(e));
      } finally {
        guard.current = false;
        setBusy(false);
      }
    }
    async function switchBack() {
      if (locked) return;
      setBusy(true);
      setError("");
      try {
        await single();
      } catch (e) {
        setError(normal2(e));
      } finally {
        setBusy(false);
      }
    }
    const instruction2 = offline ? "可以先看示例。连接本机模型后，就能" + (weekly2 ? "用自己的记录写周报。" : "核对自己的草稿并生成修订稿。") : !weekly2 && detached ? "「" + detached + "」已从团队列表移除，本对话仍保留原分工。请切回单聊再核对。" : weekly2 ? (active ? "本对话已启用「" + template.title + "」。" : (template.id ? "使用已保存的" : "保存并在本对话启用") + "「" + template.title + "」" + (current || detached ? "，替换当前分工。" : "。")) + "每次贴入新记录，点发送后开始。可随时切回单聊。" : (current ? "本轮沿用「" + current.title + "」的分工。" : "仅这一次，由同一个本机模型分步处理。") + "填入后可以修改，点发送才开始。";
    return /* @__PURE__ */ React.createElement(
      Window,
      {
        type: "collaboration",
        title: "分工协作",
        close: exit,
        busy,
        escape: () => referring && !confirmation ? setEditing(true) : exit()
      },
      /* @__PURE__ */ React.createElement("header", { className: "sd-heading" }, /* @__PURE__ */ React.createElement("h2", null, "分工协作"), /* @__PURE__ */ React.createElement("span", { className: "sd-gap" }), !editing && !referring && /* @__PURE__ */ React.createElement("button", { type: "button", disabled: locked, className: "sd-link", onClick: () => start("crew") }, /* @__PURE__ */ React.createElement(Glyph, { name: "settings" }), "管理团队"), /* @__PURE__ */ React.createElement("button", { type: "button", className: "sd-icon", "aria-label": "关闭分工协作", onClick: exit, disabled: busy }, /* @__PURE__ */ React.createElement(Glyph, { name: "close", size: 19 }))),
      /* @__PURE__ */ React.createElement("div", { className: "sd-flow sc-flow", ref: flow, inert: confirmation ? true : void 0 }, referring ? /* @__PURE__ */ React.createElement("h3", { tabIndex: -1 }, scenes[weekly2 ? 1 : 0].title) : !editing ? /* @__PURE__ */ React.createElement("div", { className: "sc-switch", role: "group", "aria-label": "选择要做的事" }, canArrange && /* @__PURE__ */ React.createElement(
        "button",
        {
          type: "button",
          disabled: busy,
          "aria-pressed": planning,
          "data-autofocus": planning ? "true" : void 0,
          onClick: () => {
            setTab("plan");
            setError("");
          }
        },
        /* @__PURE__ */ React.createElement(Glyph, { name: "idea", size: 17 }),
        "按我的需求"
      ), scenes.map((row) => /* @__PURE__ */ React.createElement(
        "button",
        {
          type: "button",
          key: row.id,
          disabled: busy,
          "aria-pressed": row.id === tab,
          "data-autofocus": row.id === tab ? "true" : void 0,
          onClick: () => {
            setTab(row.id);
            setError("");
          }
        },
        /* @__PURE__ */ React.createElement(Glyph, { name: row.id === "weekly" ? "book" : "proof", size: 17 }),
        row.title
      ))) : /* @__PURE__ */ React.createElement("div", { className: "sc-back" }, /* @__PURE__ */ React.createElement("button", { type: "button", className: "sd-link", disabled: busy, onClick: () => {
        setEditing(false);
        setError("");
      } }, /* @__PURE__ */ React.createElement(Glyph, { name: "left" }), dirty ? "查看示例" : "返回示例"), /* @__PURE__ */ React.createElement("h3", null, scenes[weekly2 ? 1 : 0].title)), !planning && /* @__PURE__ */ React.createElement("p", { className: "sc-context", role: "status" }, instruction2), !editing ? /* @__PURE__ */ React.createElement(React.Fragment, null, planning ? /* @__PURE__ */ React.createElement("section", { className: "folio-custom" }, /* @__PURE__ */ React.createElement("h3", null, request2 ? "先看这件事怎么分工" : "说说你想完成什么"), /* @__PURE__ */ React.createElement("p", null, request2 ? "用当前输入框的内容生成建议。确认前可以调整分工、顺序和要求。" : "在对话输入框写下目标、限制和希望拿到的成果。点发送后，先看谁负责哪一步。"), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("strong", null, request2 ? "当前需求" : "示例"), /* @__PURE__ */ React.createElement("p", null, request2 || "我想办一场旧书交换活动。帮我安排流程、列出要准备的东西，再写一段邀请。")), savedPlans > 0 && /* @__PURE__ */ React.createElement("button", { type: "button", className: "sd-link", disabled: locked, onClick: () => start("library") }, /* @__PURE__ */ React.createElement(Glyph, { name: "list" }), "已保存的分工（", savedPlans, "）")) : /* @__PURE__ */ React.createElement(Walkthrough, { example, weekly: weekly2 }), teams.length > 0 && !offline && !referring && /* @__PURE__ */ React.createElement("details", { className: "sc-saved" }, /* @__PURE__ */ React.createElement("summary", null, "已保存的团队（", teams.length, "）"), teams.map((team) => /* @__PURE__ */ React.createElement("div", { key: team.id }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("strong", null, team.title), /* @__PURE__ */ React.createElement("p", null, teamSummary(team))), /* @__PURE__ */ React.createElement(
        "button",
        {
          type: "button",
          disabled: locked || current?.id === team.id,
          className: "sd-secondary",
          onClick: () => resume(team)
        },
        current?.id === team.id ? "使用中" : "在本对话启用"
      ))))) : /* @__PURE__ */ React.createElement("div", { className: "sc-material" }, ["source", "draft"].map((name, i) => {
        const label2 = i ? weekly2 ? "已有草稿（选填）" : "待改草稿" : weekly2 ? "本周记录" : "原始记录";
        const value = i ? draft : source, set = i ? setDraft : setSource;
        return /* @__PURE__ */ React.createElement("div", { key: name }, /* @__PURE__ */ React.createElement("div", { className: "sd-line" }, /* @__PURE__ */ React.createElement("label", { htmlFor: id + name }, label2), plainInput && !value && /* @__PURE__ */ React.createElement(
          "button",
          {
            className: "sd-link",
            type: "button",
            disabled: busy,
            "aria-label": "把输入框文字带入" + label2,
            onClick: () => useExisting(set)
          },
          "带入输入框文字"
        )), /* @__PURE__ */ React.createElement(
          "textarea",
          {
            ref: i ? null : sourceField,
            disabled: busy,
            id: id + name,
            rows: 4,
            value,
            placeholder: i ? weekly2 ? "有初稿的话，放在这里一起核对。" : "粘贴准备发出的文字。" : weekly2 ? "贴入本周进展、数据和下周计划。" : "贴入原文或已经确认的事实。",
            onChange: (e) => {
              set(e.target.value);
              setError("");
            }
          }
        ));
      }))),
      (error || long) && /* @__PURE__ */ React.createElement("p", { className: "sd-issue", role: "alert" }, error || "合计超过 32,000 个字符，请分段处理。"),
      confirmation ? /* @__PURE__ */ React.createElement(
        Confirm,
        {
          cancel: () => setConfirmation(null),
          destructive: !confirmation.prepared,
          text: confirmation.prepared ? "输入框已有内容。暂存到本聊天的草稿箱后，再填入新内容。" : "离开后将清除这里还未填入的材料。",
          label: confirmation.prepared ? "暂存原稿后填入" : "放弃并关闭",
          confirm: () => confirmation.prepared ? apply(confirmation.prepared, "save") : close()
        }
      ) : /* @__PURE__ */ React.createElement("footer", { className: "sd-footer" }, planning ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("small", null, offline ? "可以离线预览。连接本机模型后才能执行。" : "你确认后，本机模型才会开始协作。"), /* @__PURE__ */ React.createElement("span", { className: "sd-gap" }), /* @__PURE__ */ React.createElement("button", { type: "button", className: "sd-primary", disabled: locked, onClick: () => start("plan") }, request2 ? "预览分工" : "回到输入框写需求", /* @__PURE__ */ React.createElement(Glyph, { name: "arrow" }))) : referring ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("small", null, "已保留正在编辑的材料。"), /* @__PURE__ */ React.createElement("span", { className: "sd-gap" }), /* @__PURE__ */ React.createElement("button", { type: "button", className: "sd-primary", onClick: () => setEditing(true) }, "继续编辑材料")) : offline ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("small", null, "未连接本机模型。"), /* @__PURE__ */ React.createElement("span", { className: "sd-gap" }), !dirty && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("button", { type: "button", className: "sd-secondary", onClick: () => start("demo") }, "试用离线报价核对"), /* @__PURE__ */ React.createElement("button", { type: "button", className: "sd-primary", onClick: () => start("teams") }, "查看连接步骤"))) : !weekly2 && detached ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("small", null, "切回后保留聊天和未发送文字。"), /* @__PURE__ */ React.createElement("span", { className: "sd-gap" }), /* @__PURE__ */ React.createElement("button", { type: "button", className: "sd-primary", disabled: locked, onClick: switchBack }, "切回单聊")) : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("small", null, blocked ? "请等当前操作结束。" : busy ? "正在准备…" : editing ? "填入后，请在对话里点发送。" : "可以先用示例试一遍。"), /* @__PURE__ */ React.createElement("span", { className: "sd-gap" }), !editing && /* @__PURE__ */ React.createElement(
        "button",
        {
          type: "button",
          className: "sd-secondary",
          disabled: busy,
          onClick: () => {
            setEditing(true);
            setError("");
          }
        },
        "用我的材料"
      ), /* @__PURE__ */ React.createElement("button", { type: "button", className: "sd-primary", disabled: locked || !ready || long, onClick: submit }, changing ? editing ? "启用并填入" : "启用并填入示例" : editing ? "填入对话" : "填入示例", /* @__PURE__ */ React.createElement(Glyph, { name: "arrow" }))))
    );
  };
}

// TeamAnswer.js
var heading = /^\*\*([\p{L}\p{N}_-]{1,12}) · (成员意见|汇总答复)\*\*\n\n/u;
function teamAnswer(text) {
  if (typeof text !== "string" || text.length > 65536) return null;
  const input = text.trim().replace(/\r\n?/g, "\n");
  const match = heading.exec(input);
  if (!match) return null;
  const body = input.slice(match[0].length).trim();
  if (!body || /\n\*\*[\p{L}\p{N}_-]{1,12} · (?:成员意见|汇总答复)\*\*\n/u.test(body)) return null;
  if (/本轮没有收到|没有收到.{0,36}回执|未取得有效|没有获得.{0,14}授权|无法确认完成|本轮未执行|已请求停止|输出达到长度上限|本机模型不可用|没有返回有效/.test(body)) return null;
  const final = match[2] === "汇总答复";
  return { type: final ? "summary" : "opinion", title: match[1] + (final ? "汇总" : "的意见"), body };
}
function revisionAnswer(text) {
  if (typeof text !== "string" || text.length > 32e3 || !text.includes("修订稿")) return null;
  const input = text.trim().replace(/\r\n?/g, "\n");
  if (/^[ \t]*(?:\x60{3}|~{3})/m.test(input) || /^### (?:文稿预览|会议纪要|表格预览|报价对比|资料清单)/.test(input)) return null;
  const headings = [...input.matchAll(/^(?:#{1,4}[ \t]+(?:\*\*修订稿\*\*|修订稿)|\*\*修订稿[:：]?\*\*)[:：]?[ \t]*$/gm)];
  if (headings.length !== 1) return null;
  const [split] = headings;
  const before = input.slice(0, split.index).trim();
  const body = input.slice(split.index + split[0].length).trim();
  if (!before || !body || !/(?:原文|核对|草稿|差异|错误|依据|矛盾|不符)/.test(before)) return null;
  if (/^(?:[ \t]*(?:[#>*|]|---|(?:注|备注|说明|注意|提示|修改说明|修改原因|温馨提示|补充说明)[:：]))/m.test(body)) return null;
  return { type: "revision", title: "修订稿", before, body };
}

// input-prompts.json
var input_prompts_default = {
  文稿: { title: "生成文稿", hint: "写下主题和要点，也可以贴入已有材料。先看预览，确认后再生成 Word 文档。", action: "补充文稿要求" },
  表格: { title: "生成表格", hint: "贴入数据和想要的列名，例如物品、数量、单价。先看预览，确认后再生成 Excel。", action: "补充表格数据" },
  纪要: { title: "会议纪要", hint: "粘贴会议记录或用 @ 选择文件。助手会整理决定、负责人和截止日期。", action: "补充会议记录" },
  比价: { title: "报价对比", hint: "在输入框里用 @ 逐份选择报价。比较两家时选两份，授权后才能读取。", action: "继续选择报价" },
  清单: { title: "文件清单", hint: "用 @ 选择要列入清单的文件或文件夹。授权后可以先查看清单。", action: "继续选择资料" },
  复核: { title: "复核资料", hint: "用 @ 选择材料，再写明要核对的内容，例如合计金额和交货日期。", action: "补充核对要求" },
  协作: { title: "分步复核", hint: "贴入原文和待改稿，再写清要核对的地方。本轮会分别整理、核对和修订。", action: "补充原文和草稿" },
  请教: { title: "请教助手", hint: "用 @ 选择一位或多位本机助手，再写下问题。他们只参与本轮答复。", action: "补充请教对象" },
  会诊: { title: "专家会诊", hint: "写下问题和想听取的意见。请在单聊里使用，助手可以只读查看当前项目。", action: "补充会诊问题" },
  出处: { title: "查看出处", hint: "用 @ 选择一个文件，再写下要找的关键词。助手会列出匹配的原文和位置。", action: "补充文件和关键词" },
  检索: { title: "检索资料", hint: "输入要找的词，例如运费。首次使用时，请先在「工具」里建立索引。", action: "输入关键词" },
  read: { title: "只读分析", hint: "说明要在当前项目里查什么，例如登录页面用了哪些组件。不会修改文件。", action: "补充分析目标" },
  审阅: { title: "审阅代码", hint: "写下想检查的改动或风险。单聊会以只读方式审阅当前 Git 分支。", action: "填写审阅重点" },
  write: { title: "修改项目", hint: "写明目标文件和要改的内容。只有获得本轮授权后才能修改项目。", action: "补充修改要求" },
  验收: { title: "修改并验收", hint: "写下改动目标和验证方式。修改文件和运行命令都会先请你确认。", action: "补充验收标准" },
  mac: { title: "操作 Mac", hint: "写明应用、窗口和要做的事。查看窗口和实际操作会分别请求授权。", action: "补充操作要求" }
};

// Results.jsx
var inputPrompts = new Map(Object.entries(input_prompts_default).map(([key3, value]) => [
  "**补充内容 · " + value.title + "**\n\n" + value.hint,
  { ...value, command: "/" + key3 }
]));
function toolPrompt(content) {
  if (typeof content !== "string" || content.length > 512) return null;
  return inputPrompts.get(content.trim().replace(/\r\n?/g, "\n")) || null;
}
var teamLesson = guide_default.find((row) => row.id === "crew");
var teamGuides = new Set([teamLesson, teamLesson.previous].flatMap((lesson) => ["", teamLesson.legacy].map((prefix2) => [
  "**使用指南 · " + teamLesson.title + "**",
  prefix2 + lesson.intro,
  "**打开「" + lesson.path + "」**",
  lesson.steps.map((step, i) => i + 1 + ". " + step).join("\n"),
  lesson.note
].join("\n\n"))));
var titles2 = /^### (报价对比|资料清单|表格预览|文稿预览|会议纪要)\n\n/;
var declined = "没有创建文件。以下是本轮结果。\n\n";
var created = /\n\n已创建并回读校验 \[((?:报价对比|资料清单|协作成果|表格|文稿|会议纪要)-\d{8}-\d{6}-\d{6}\.(?:xlsx|docx))\]\(\.\/\1\)。可用 \x60\/检查点\x60 查看本次改动。$/;
var quoteHeader = ["供应商", "报价总价（元）", "明确另收（元）", "已知合计（元）", "核对结果"];
function cells(line) {
  if (!line || !line.startsWith("|") || !line.endsWith("|")) return null;
  const parts2 = [];
  let cell = "";
  for (let i = 1; i < line.length; i++) {
    const ch = line[i];
    if (ch === "|") {
      parts2.push(cell.trim());
      if (parts2.length > 24) return null;
      cell = "";
    } else if (ch === "\\" && /[\\|<>*_~\x60[\]]/.test(line[i + 1])) {
      cell += line[++i];
      if (i === line.length - 1) return null;
    } else if (/[\x60<>[\]]/.test(ch)) {
      return null;
    } else cell += ch;
  }
  return parts2;
}
function parseResult(text) {
  if (typeof text !== "string" || !text || text.length > 65536) return null;
  let source = text.trim().replace(/\r\n?/g, "\n");
  const notice = source.startsWith(declined) ? declined.trim() : "";
  if (notice) source = source.slice(declined.length);
  const match = titles2.exec(source);
  const title = match?.[1];
  if (match) source = source.slice(match[0].length);
  const receipt = created.exec(source)?.[0] || "";
  if (receipt) source = source.slice(0, -receipt.length);
  const common = { title, notice, receipt: receipt.trim() };
  if (!source.trim()) return null;
  if (title === "会议纪要" || title === "文稿预览") return { ...common, type: "document", body: source };
  if (!title && !source.startsWith("|") && !source.includes("| 供应商 | 报价总价（元） |")) return null;
  const lines3 = source.split("\n");
  const start = lines3.findIndex((line) => line.startsWith("|"));
  if (start < 0 || start > 4 || start > 0 && lines3[start - 1] !== "") return null;
  const before = lines3.slice(0, start).join("\n").trim();
  if (/^(?:\s{4}|\s*(?:\x60{3}|~~~))/m.test(before)) return null;
  const header = cells(lines3[start]);
  const separators = cells(lines3[start + 1]);
  if (!header?.length || header.some((c) => !c) || header.length !== separators?.length || !separators.every((c) => /^:?-{3,}:?$/.test(c))) return null;
  const rows = [];
  let end = start + 2;
  while (end < lines3.length && lines3[end].trim()) {
    const values = cells(lines3[end++]);
    if (!values || values.length !== header.length || rows.length >= 100) return null;
    rows.push({ values, index: rows.length });
  }
  if (!rows.length) return null;
  const after = lines3.slice(end).join("\n").trim();
  const quote = quoteHeader.every((h, i) => header[i] === h);
  const inventory2 = header[0] === "文件" && header[1] === "读取状态";
  if (title === "报价对比" && !quote || title === "资料清单" && !inventory2) return null;
  if (!title && !quote && !inventory2 && (before || after || header.length < 2)) return null;
  const type = quote ? "quotes" : inventory2 ? "inventory" : "table";
  return {
    ...common,
    type,
    header,
    rows,
    before,
    after,
    title: title || (quote ? "报价对比" : inventory2 ? "资料清单" : "表格")
  };
}
var collator = new Intl.Collator("zh-CN", { numeric: true });
function interruptionKind(value) {
  if (typeof value !== "string" || value.length > 1800) return "";
  const body = value.trim();
  if (/^当前可用内存过低，本轮没有调用模型。/.test(body)) return "memory";
  if (/^(?:等待模型回复超时。|本机模型的回复中断了。)没有自动重发。|^可用内存不足，本机模型加载失败。/.test(body)) return "interrupted";
  if (/^本机模型准备中断。|^无法从 https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?\S* 取得有效响应。/.test(body)) return "connection";
  return "";
}
function isStatusReply(body) {
  if (interruptionKind(body) || toolPrompt(body)) return true;
  if (/^(?:暂时无法读取这段对话。请稍后重试，原记录已保留。|当前对话的所有者已变更，请重新打开。|找不到此项目的会话记录，请新建对话。|项目目录已被替换，请新建聊天。)$/.test(body)) return true;
  if (/^(?:当前对话还没有接入 MCP 服务。|MCP 服务连接或调用失败。|本聊天还没有文件检查点。|已取消，索引没有变化。|请写下任务或用 @ 选择项目文件。|请在权限指令后面写下本次任务。|请用 @ 选择一个项目文件。)/.test(body)) return true;
  if (/^\*\*(?:第一次使用本地助手|切回单聊)\*\*\r?\n/.test(body)) return true;
  const heading2 = body.replace(/^[*#\s]+/, "");
  return /^(?:使用指南 ·|本地助手 ·|当前助手|当前团队|项目命令规则|可用本机模型|项目扩展|工作流 ·|第 \d+ 步 ·|步骤 \d+\*\*|记录 \d+\*\*|会话记忆|本机索引 ·|已将旧问答)/.test(heading2) || /^(?:命令结果|执行结果|系统消息|错误[:：]|执行失败|工作流中断|未授权读取附件|附件已变化或没有随消息送达|这份分工已过期|第 [1-4] 步「[^」]+」未完成|Error:|Orca:)/i.test(heading2) || /^(?:### 待办\r?\n(?:- \[|暂无待办)|\x60|~~~|\||\/|<orca_context>|没有创建文件。以下是本轮结果。)/.test(body) || / · (?:成员意见|汇总答复)\*\*|本轮没有收到|没有收到.{0,36}回执|未取得有效|未获得本轮|无法确认完成|本轮未执行|已请求停止|输出达到长度上限/.test(body) || /本机模型不可用|没有返回有效|执行命令失败|命令执行失败|MCP 连接或调用失败|已创建并回读校验/.test(body);
}

// Desk.jsx
var sampleNotes = [
  "[10:08] 小林：@小周 明天下午三点前核对报价",
  "小林：我来订会议室",
  "- [ ] 整理会议纪要",
  "- [x] 打印上周周报",
  "如果预算通过，下周一联系供应商"
].join("\n");
function latestReply(messages) {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.role === "user") break;
    if (m.role !== "assistant" || m.id?.startsWith("orca:stop%3A")) continue;
    const answer = (m.blocks || []).filter((b) => b.type === "text" && !b.presentation && !b.failure && !b.tone).map((b) => b.text).join("\n").trim();
    if (answer) {
      if (interruptionKind(answer)) return "";
      const parsed = teamAnswer(answer) || revisionAnswer(answer);
      return parsed && parsed.type !== "opinion" ? parsed.body : answer;
    }
  }
  return "";
}
function latestQuestion(messages) {
  const message = messages.findLast((m) => m.role === "user");
  if (!message?.blocks?.length || message.blocks.some((b) => b.type !== "text" || b.presentation)) return "";
  const text = message.blocks.map((b) => b.text).join("\n").trim();
  return !text || text.startsWith("Orca:") || text.includes("<orca_context>") || text.includes("](orca-") ? "" : text;
}
var dashList = /(?:^|(?<=[。！!？?，,；;\n]))[ \t]*每行[用以][ \t]*(?:「- ?」|“- ?”|"- ?"|-|短横线(?:和一个空格)?)[ \t]*开头(?=[ \t]*(?:[。！!？?，,；;\n]|$))/gu;
var exactLines = /(?:^|[。！!？?，,；;：:\n])\s*(?:(?:(?:成品)?全文|整篇|整体|全部内容|总共|一共|共)\s*(?:恰好|正好|只用|严格|分成|写成)?|(?:请你?)?用列表(?:排成|分成|分为|写成)|恰好|正好|只用|(?=[1-9一二两三四五六七八九十]0?\s*行\s*(?:共|合计)))\s*(10|[1-9一二两三四五六七八九十])\s*行(?=\s*(?:共|合计|[,，。;；！!]|$))/gu;
var simpleDigit = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 };
function filmTiming(task) {
  if (!task || task.length > 4096 || skipLimit.test(task) || !/(短片|短视频|视频|拍摄|拍一)/u.test(task) || !/(分镜|镜头表)/u.test(task) || /每(?:个|段|条|一)?(?:镜|段)|(?:不|别|无需|去掉|省略|免|禁止).{0,8}(?:标|写|列|秒|时间|时长|分镜|镜头表)|只(?:写|给|标|列).{0,6}(?:时长|画面)/u.test(task) || /秒(?:钟)?\s*(?:内|以内|左右|上下|以上|以下|起|到|至|[~～–—-])|(?:最多|至多|至少|超过|不到|约|大概|上限|下限|[到至~～–—-]|[0-9]\s*(?:或|分钟?))\s*(?:为|是)?\s*[0-9]+\s*秒/u.test(task)) return "";
  const times = [...task.matchAll(/(?<![0-9.到至~～–—-])([1-9][0-9]{0,2})\s*秒/gu)];
  if (times.length !== 1) return "";
  const script = /脚本/u.test(task) && !/时间码|起止|逐秒|标时|时间轴|时间戳|旁白|台词|对白|口播|不要脚本|不写脚本/u.test(task);
  return (script ? "脚本用短句串起画面动作，除非另有要求，时间只标在镜头表。" : "") + "镜头表按起止秒数、景别和动作写，从0秒连续排至" + times[0][1] + "秒。";
}
function shorteningRequest({ limit: limit3, count: count2, wanted }, task) {
  const title = /标题/.test(task) && !/解释|解读|理由|说明|含义|意思|原因|依据|分析|点评|评价|为什么|思路|寓意|用意|好处|(?:不|别|省略|去掉|无需).{0,6}标题/.test(task) ? "标题只给标题本身。" : "";
  const list = task && task.replace(dashList, "") !== task ? "每行以短横线和一个空格开头。" : "";
  const format2 = filmTiming(task) + title + list + "省去未要求的角色名、交付说明和自评。";
  if (wanted) {
    const cap = limit3 ? "，共" + limit3 + "字以内" : "";
    const trim = limit3 && count2 > limit3 ? "原稿有" + count2 + "字，目标约" + Math.max(1, Math.floor(limit3 * 2 / 3)) + "字。" : "";
    return "请重写上一条答复。成品全文恰好" + wanted + "行" + cap + "。" + trim + "保留全部成果和指定顺序，不留空行。" + format2 + "只给成品。";
  }
  const target = Math.max(1, Math.floor(limit3 * 0.55));
  const times = /(?:日程|行程|时段|时间表|时间安排|时长|[一二两三四五六七八九十半\d][天日周]).{0,12}(?:安排|计划|练习|行程|流程|活动|培训)|(?:排|定|安排|规划|列).{0,8}(?:日程|行程|时段|时间表|时间安排|时长)/u.test(task);
  const extras = times ? "保留时段和每段要点，可概括未指定的钟点。" : "";
  return "请重写上一条答复。全文最多" + limit3 + "字，原稿有" + count2 + "字，目标约" + target + "字。保留用户要求的每一项，只用短语列重点。合并相近内容，省略未要求的细节和示例。" + extras + format2 + "只给精简稿。";
}
var wholeReply = /(?:合计|总共|总计|一共|共|全文|整篇|整体|总字数|全部内容)\s*(?:(不超过|不能超过|最多|限于|至多|上限为?)|控制在)?\s*([1-9][0-9]{0,3})\s*字(以内|内)?(?=[\s,，、。;；!！]|$)/gu;
var skipLimit = /(?:[每各](?:题|段|篇|条|份|句|项|个|封|步)|原文|粘贴|例句|示例|例如|举例|草稿|附件|材料如下|翻译|忽略|不限|[「」“”"\x60]|<\/?orca_|\]\(orca-)/u;
function replyLength(messages) {
  const answer = messages?.at(-1);
  if (answer?.role !== "assistant" || answer.streaming || !answer.id || !answer.blocks?.length || answer.blocks.some((b) => b.failure || b.tone)) return null;
  const demand = latestQuestion(messages);
  if (!demand || demand.length > 4096 || /^[／/!]/u.test(demand) || skipLimit.test(demand.replace(dashList, ""))) return null;
  const caps = [...demand.matchAll(wholeReply)];
  const limit3 = caps.length === 1 && (caps[0][1] || caps[0][3]) ? Number(caps[0][2]) : null;
  const requests = [...demand.matchAll(exactLines)];
  const numeral = requests.length === 1 ? requests[0][1] : null;
  const wanted = numeral ? simpleDigit[numeral] || Number(numeral) : null;
  if (!limit3 && !wanted) return null;
  const reply = latestReply([answer]);
  if (!reply || !wanted && reply.length <= limit3 || reply.length > 32e3 || isStatusReply(reply)) return null;
  const count2 = Array.from(reply.replace(/\s/gu, "")).length;
  if (wanted) {
    const lines3 = reply.split(/\r\n?|\n/u).filter((line) => line.trim()).length;
    return lines3 !== wanted || limit3 && count2 > limit3 ? { id: answer.id, count: count2, limit: limit3, lines: lines3, wanted } : null;
  }
  return count2 > limit3 ? { id: answer.id, count: count2, limit: limit3 } : null;
}
function missingToolDraft(messages, { id, content } = {}) {
  const tool = toolPrompt(content);
  if (!tool || !Array.isArray(messages) || typeof id !== "string" || !id || /^orca:(?:stop|system|command|error)%3A/i.test(id)) return "";
  const pos = messages.findIndex((m) => m.id === id);
  if (pos < 1 || messages.findLastIndex((m) => m.id === id) !== pos) return "";
  const question = messages[pos - 1], reply = messages[pos];
  if (question.role !== "user" || question.blocks?.length !== 1 || latestQuestion([question]) !== tool.command || reply.role !== "assistant" || reply.streaming || reply.blocks?.length !== 1) return "";
  const block = reply.blocks[0];
  return block.type === "text" && !block.presentation && !block.tone && !block.failure && block.text === content ? tool.command + " " : "";
}
function recoveryQuestion(messages, { id, content } = {}) {
  if (!interruptionKind(content) || !Array.isArray(messages) || typeof id !== "string" || !id) return "";
  const at = messages.findIndex((m) => m.id === id);
  if (at <= 0 || messages.findLastIndex((m) => m.id === id) !== at) return "";
  const answer = messages[at], previous = messages[at - 1];
  if (answer.role !== "assistant" || answer.streaming || !answer.blocks?.some((b) => b.type === "text" && b.text === content) || previous.role !== "user" || previous.blocks?.length !== 1) return "";
  const text = latestQuestion([previous]);
  return text.length <= 24e3 && !/^[／/]|^!|[@＠]|file:\/\/|<\/?orca_|\]\(orca-/iu.test(text) ? text : "";
}
function reviewPair(messages, { id, body } = {}) {
  if (!Array.isArray(messages) || typeof body !== "string" || !body.trim() || body.length > 65536) return null;
  const candidates = [];
  let preceding = null;
  for (const m of messages) {
    if (m.role === "user") {
      preceding = m;
      continue;
    }
    if (m.role !== "assistant" || !Array.isArray(m.blocks)) continue;
    if (!m.blocks.some((b) => {
      if (b.type !== "text" || b.presentation || b.tone || b.failure) return false;
      const parsed = teamAnswer(b.text) || revisionAnswer(b.text);
      return parsed && parsed.type !== "opinion" && parsed.body === body;
    })) continue;
    candidates.push({ id: m.id, question: preceding });
  }
  if (!candidates.length) return null;
  const match = id && candidates.find((c) => c.id === id) || candidates.length === 1 && candidates[0];
  const source = match?.question ? latestQuestion([match.question]) : "";
  return {
    source: source.length <= 32e3 ? source : "",
    draft: body.length <= 32e3 ? body : "",
    large: source.length > 32e3 || body.length > 32e3
  };
}
function answerSeed(messages, { id, content, kind, selection, section: section2, editSelection } = {}) {
  if (!Array.isArray(messages) || !["notes", "proof"].includes(kind) || typeof id !== "string" || !id || /^orca:(?:stop|system|command|error)%3A/i.test(id) || typeof content !== "string" || content.length > 65536 || /<\/?orca_context>|\]\(orca-/iu.test(content)) return null;
  const found = messages.findIndex((m) => m.id === id);
  const reply = messages[found];
  if (found < 0 || messages.findLastIndex((m) => m.id === id) !== found) return null;
  if (reply?.role !== "assistant" || reply.streaming || !reply.blocks?.some((b) => b.type === "text" && !b.presentation && !b.failure && !b.tone && b.text === content)) return null;
  const parsed = teamAnswer(content) || revisionAnswer(content) || parseResult(content);
  if (parsed && (!parsed.body || parsed.type === "opinion")) return null;
  const body = (parsed?.body || content).trim();
  if (!body || body.length > 32e3 || isStatusReply(body)) return null;
  if (selection !== void 0 && (typeof selection !== "string" || !selection.trim() || !body.includes(selection))) return null;
  if (editSelection !== void 0 && (editSelection !== true || kind !== "proof" || selection === void 0)) return null;
  if (section2 !== void 0 && (kind !== "proof" || selection !== void 0 || !Number.isInteger(section2) || section2 < 1 || !draftSections(body)[section2])) return null;
  const draft = selection?.trim() || body;
  if (kind === "notes") return draft;
  const question = latestQuestion(messages.slice(0, found));
  let source = "";
  if (labeledReview(question)) source = question;
  else if (question.length <= 32e3 && !/(?:旧稿|草稿|待发稿)\s*[:：]/u.test(question)) {
    const lines3 = question.replace(/\r\n?|[\u2028\u2029]/gu, "\n");
    const labels2 = [...lines3.matchAll(/^[ \t]*(?:原文|原始记录)[ \t]*[:：][ \t]*/gm)];
    if (labels2.length === 1) source = lines3.slice(labels2[0].index + labels2[0][0].length).trim();
  }
  const request2 = !source && question && question.length <= 32e3 && !/^[\/／]|[@＠]|file:\/\/|(?:原文|原始记录|旧稿|草稿|待发稿)[ \t]*[一二三四五六七八九十\d]*[ \t]*[:：]|假设|举(?:一?个)?例|示例|虚构|例如|比如说/u.test(question) && /[\d零一二三四五六七八九十]|预算|费用|价格|人数|时间|星期|报名|名额|交期|截止|承诺|运费|付款|招募|邀请|活动|讲座|课程|入场|收费|免费/u.test(question);
  const seed = request2 ? { source, draft, request: question } : { source, draft };
  if (section2 !== void 0) seed.section = section2;
  if (editSelection) seed.fragment = true;
  return seed;
}
function factReview(messages, excerpt = null) {
  const reply = messages?.at(-1);
  if (reply?.role !== "assistant" || reply.streaming || !reply.id || !reply.blocks?.length || reply.blocks.some((b) => b.failure || b.tone)) return null;
  const content = reply.blocks.filter((b) => b.type === "text" && !b.presentation);
  if (content.length !== 1 || typeof content[0].text !== "string" || content[0].text.length > 32e3) return null;
  const text = content[0].text;
  const question = latestQuestion(messages);
  if (!question || question.length > 4096) return null;
  const timing = /流程|日程|排程|时间表|安排.{0,6}(?:活动|时间|环节)|活动安排/u.test(question) && /(?:[点时]|[:：]\d\d)/u.test(text) && !/(?:提前|之后|结束后|活动前|开始前|预备|另外安排|延时|延长)/u.test(question);
  const fees = /元|[￥¥]|美元|收费|免费|免收|免报名|免入场|免材料|不收|无需缴费/u.test(text) && /招募|邀请|通知|活动|宣传|开班|课程|报名|票价|入场|参加|收费|聚会|讲座|家长|海报|学费/u.test(question) && !/(?:拟|制|设|建|给|帮|定|推荐|合适|怎么|如何|多少).{0,7}(?:定价|票价|报名费|收费标准|收多少)|(?:定价|收费|票价|报名费).{0,6}(?:多少|方案|建议|策略|合适|怎么|如何)/u.test(question);
  if (!fees && !timing) return null;
  const seed = answerSeed(messages, { kind: "proof", id: reply.id, content: content[0].text });
  if (!seed?.request || seed.draft.length > 12e3) return null;
  const selected = excerpt?.section ? draftSections(seed.draft)[excerpt.section]?.body : excerpt?.fragment ? excerpt.draft : seed.draft;
  if (!selected || !seed.draft.includes(selected) && !excerpt?.section) return null;
  const flags = checkProof(seed.request, selected).flags;
  const choice = fees && flags.find((f) => f.charge) || timing && flags.find((f) => f.window);
  if (!choice) return null;
  return {
    id: reply.id,
    seed: { ...seed, compareRequest: true },
    free: choice.kind === "offer",
    ...choice.window ? { time: choice.mark } : {}
  };
}
function key2(text) {
  return text.normalize("NFKC").replace(/\s+/gu, " ").trim().toLocaleLowerCase("zh-CN");
}
function selectTasks(rows, current) {
  const known = new Set(current.filter((t) => !t.done).map((t) => key2(t.title)));
  const titles3 = [], invalid = [], duplicates = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!row.checked) continue;
    const title = row.title.trim();
    if (!title || title.length > 360 || /[\p{Cc}\p{Bidi_Control}]/u.test(title)) {
      invalid.push(i);
      continue;
    }
    const id = key2(title);
    if (known.has(id)) {
      duplicates.push(i);
      continue;
    }
    known.add(id);
    titles3.push(title);
  }
  return { titles: titles3, invalid, duplicates, available: Math.max(0, 60 - current.length) };
}
var studioError = (e) => String(e?.message || e).replace(/^Error invoking remote method .*?: Error: /, "");
var examples2 = [
  { icon: "book", label: "学新东西", text: "我只有两周时间学摄影，每天半小时。帮我安排练习，再设计一次自测。" },
  { icon: "list", label: "办一场活动", text: "周六给 30 人办亲子活动，预算 3000 元。帮我排流程、算费用，再写一段群邀请。" },
  { icon: "paper", label: "做个决定", text: "通勤单程 6 公里，骑车和坐地铁各有什么利弊？请用三句话说清楚。" }
];
var quickStarts = [
  { text: "我只有两周时间学摄影，每天半小时。帮我排练习计划，再设计一次自测。" },
  { text: "给露营新手安排一次半日徒步，列出装备清单，再写一句集合提醒。" },
  { text: "准备一场旧物交换会，帮我定交换规则，做一张物品登记表，再写一段招募文案。" },
  { text: "我想学做面包。请列一份基础工具清单，再做一张记录每次烘焙效果的表格。" },
  { text: "给合租伙伴写一份厨房公约，再排一份三个人轮流打扫的值日表。" }
];
var marks = {
  rotate: "M4 6v5h5M20 18v-5h-5M20 9A8 8 0 0 0 5 8l-1 3M4 15a8 8 0 0 0 15 1l1-3",
  idea: "M9 18h6m-5 3h4M8 15C7 12 5 12 5 9a7 7 0 0 1 14 0c0 3-2 3-3 6",
  peek: "m7 10 5 5 5-5",
  use: "M4 10V5a1 1 0 0 1 1-1h14v13H7m4-4-4 4 4 4",
  play: "M9 7.5 16 12l-7 4.5zM22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0",
  settings: "M3 7h5m4 0h9M3 17h10m4 0h4M8 4h4v6H8zM13 14h4v6h-4z",
  proof: "M5 4h11l3 3v13H5zM14 4v5h5M8 14l3 3 5-6",
  close: "m6 6 12 12M6 18 18 6",
  left: "m15 5-7 7 7 7",
  next: "m9 5 7 7-7 7",
  add: "M4 12h16M12 4v16",
  check: "m4 12 5 5L20 6",
  copy: "M9 9h11v12H9zM15 6V3H4v12h2",
  edit: "m5 15 11-11a2 2 0 0 1 3 0l1 1a2 2 0 0 1 0 3L9 19l-5 1 1-5Zm9-9 4 4",
  pin: "m15 3 6 6-3.5 1-4 4v4l-1.5 1.5-7.5-7.5L6 10.5h4l4-4L15 3ZM9 16l-6 5",
  bin: "M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7",
  search: "M18 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5",
  list: "M10 6h11M10 12h11M10 18h11M2 6l1.8 1.8L7 4m-5 8 1.8 1.8L7 10M3 18h2",
  grid: "M3 4h18v16H3zM3 9h18M3 14h18M10 9v11",
  paper: "M5 3h10l4 4v14H5zM14 3v6h5M9 13h6M9 17h5",
  mail: "M3 5h18v14H3zM3 6l9 7 9-7",
  pen: "M4 20l4-1L20 7l-4-4L4 15l-1 5h1ZM13 6l4 4M11 20h9",
  map: "M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16M15 5v16",
  book: "M12 6Q7 3 3 5v14q4-2 9 1 5-3 9-1V5q-4-2-9 1v14",
  bars: "M4 4v16h17M9 16v-5m5 5V5m5 11V9",
  folder: "M3 5h7l2.3 2.5H21V20H3zM3 10h18",
  arrow: "M4 12h15M13 6l6 6-6 6",
  run: "M5 8h14M5 15h8M16 12l5 4-5 4z",
  lock: "M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5zM12 15v2"
};
var fileList = ["清单", "list"];
var starterActions = {
  home: [["文稿", "paper"], ["表格", "grid"], fileList],
  folder: [fileList, ["复核", "proof"], ["出处", "search"]],
  git: [fileList, ["审阅", "proof"], ["对照", "copy"]]
};
function createDesk(React) {
  const { useState, useEffect, useLayoutEffect, useRef, useId } = React;
  function Glyph({ name, size = 16 }) {
    return /* @__PURE__ */ React.createElement(
      "svg",
      {
        width: size,
        height: size,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: "1.7",
        strokeLinecap: "round",
        strokeLinejoin: "round",
        "aria-hidden": "true"
      },
      /* @__PURE__ */ React.createElement("path", { d: marks[name] || marks.paper })
    );
  }
  function Art({ name }) {
    const grid = name === "grid" || name === "bars";
    const list = name === "list";
    const proof = name === "proof";
    const weekly2 = name === "weekly";
    const tone = list ? "honey" : grid || proof ? "jade" : name === "map" || name === "book" ? "iris" : "sky";
    return /* @__PURE__ */ React.createElement("svg", { className: "sd-art", "data-tone": tone, "aria-hidden": "true", viewBox: "0 0 48 48", width: "48", height: "48", fill: "none" }, /* @__PURE__ */ React.createElement("rect", { x: "2", y: "2", width: "44", height: "44", rx: "10", fill: "currentColor", fillOpacity: ".1", stroke: "currentColor", strokeOpacity: ".26" }), /* @__PURE__ */ React.createElement("g", { stroke: "currentColor", strokeWidth: "1.8", strokeLinecap: "round", strokeLinejoin: "round" }, weekly2 ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("rect", { x: "13", y: "13", width: "22", height: "22", rx: "3.5", fill: "var(--sd-paper)" }), /* @__PURE__ */ React.createElement("path", { d: "M13 19.5h22M18.5 11v4M29.5 11v4M17.5 25h9M17.5 29.5h6" }), /* @__PURE__ */ React.createElement("path", { d: "m28.5 29 2.2 2.2 4.3-4.7", strokeWidth: "2" })) : list ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("rect", { x: "13", y: "11.5", width: "22", height: "25", rx: "3.5", fill: "var(--sd-paper)" }), /* @__PURE__ */ React.createElement("path", { d: "m17 18.5 1.8 1.8 3.2-3.6M17 25l1.8 1.8 3.2-3.6" }), /* @__PURE__ */ React.createElement("path", { d: "M24.5 18.5h6.5M24.5 25h6.5M17.5 31h13" })) : grid ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("rect", { x: "12.5", y: "12.5", width: "23", height: "23", rx: "3.5", fill: "var(--sd-paper)" }), /* @__PURE__ */ React.createElement("path", { d: "M12.5 19.5h23M12.5 27.5h23M21 19.5v16" })) : proof ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("path", { d: "M14 11.5h13.5l6.5 6.5v18.5H14z", fill: "var(--sd-paper)" }), /* @__PURE__ */ React.createElement("path", { d: "M27.5 11.5V18H34" }), /* @__PURE__ */ React.createElement("path", { d: "m18.5 26 3.5 3.5 7-7.5", strokeWidth: "2" })) : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("path", { d: "M14 11.5h13.5l6.5 6.5v18.5H14z", fill: "var(--sd-paper)" }), /* @__PURE__ */ React.createElement("path", { d: "M27.5 11.5V18H34M18.5 23h11M18.5 28h8.5M18.5 32.5h5.5" }))));
  }
  function shortcut(item, launch) {
    const conflict = item.format && scenes.some((scene) => scene.id === item.id);
    return {
      "data-open-desk": conflict ? "recipe:" + item.id : item.id,
      onClick: () => launch(conflict ? { type: "recipe", id: item.id } : item.id)
    };
  }
  function NextAction({ direction: { kind, detail, count: count2 }, inspect, resume, offline }) {
    if (kind === "other") return null;
    const clarify2 = kind === "clarify", suggest2 = kind === "suggest";
    const label2 = clarify2 ? "还差一点信息" : suggest2 ? "建议分 " + count2 + " 步" : "直接回答";
    const help = clarify2 ? detail : suggest2 ? detail + "。确认后才开始。" : offline ? "请先连接本机模型。仍可在这里预览分工。" : "点发送就能提问。想换几个角度来做，也可以先看分工。";
    return /* @__PURE__ */ React.createElement("div", { className: "folio-try folio-direction", "data-next": kind, role: "status", "aria-atomic": "true" }, /* @__PURE__ */ React.createElement("div", { className: "folio-try-label" }, /* @__PURE__ */ React.createElement("strong", null, label2)), /* @__PURE__ */ React.createElement("div", { className: "folio-try-body" }, /* @__PURE__ */ React.createElement("p", null, /* @__PURE__ */ React.createElement("strong", null, label2, "　"), help), /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "folio-preview",
        onClick: clarify2 ? resume : inspect,
        title: clarify2 ? "回到输入框补充需求" : "查看当前需求的分工建议，确认前不会调用模型。"
      },
      clarify2 ? "继续填写" : "预览分工",
      /* @__PURE__ */ React.createElement(Glyph, { name: "next", size: 15 })
    )));
  }
  function Examples({ actions, pins, launch, fill, preview, library, saved, workspacePlan, workspaceKind, direction, inspect, resume, offline }) {
    const [index, setIndex] = useState(0);
    const example = quickStarts[index % quickStarts.length];
    const [open, setOpen] = useState(false);
    const toggle = useRef(null), panel = useRef(null);
    const id = useId();
    useLayoutEffect(() => {
      if (open) panel.current?.scrollIntoView({ block: "nearest" });
    }, [open]);
    function close() {
      setOpen(false);
      toggle.current?.focus({ preventScroll: true });
    }
    return /* @__PURE__ */ React.createElement("section", { className: "studio-start sp-home", "aria-label": "输入示例和模板", onKeyDown: (e) => {
      if (e.key === "Escape" && open && !e.isComposing) {
        e.preventDefault();
        e.stopPropagation();
        close();
      }
    } }, workspacePlan && !open && /* @__PURE__ */ React.createElement("div", { className: "folio-project-actions", "aria-label": "项目快捷操作", role: "group" }, /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "folio-project-plan",
        onClick: workspacePlan,
        title: "预览当前需求的分工，确认后开始"
      },
      /* @__PURE__ */ React.createElement(Glyph, { name: "idea", size: 16 }),
      "按我的需求分工"
    ), (starterActions[workspaceKind] || starterActions.folder).map(([cmd, icon]) => /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        key: cmd,
        onClick: () => fill("/" + cmd + " "),
        title: "把 /" + cmd + " 填入输入框，检查后再发送"
      },
      /* @__PURE__ */ React.createElement(Glyph, { name: icon, size: 16 }),
      commandHint("/" + cmd).title
    ))), preview && !open && (direction && direction.kind !== "empty" ? /* @__PURE__ */ React.createElement(NextAction, { direction, inspect, resume, offline }) : /* @__PURE__ */ React.createElement("div", { className: "folio-try" }, /* @__PURE__ */ React.createElement("div", { className: "folio-try-label" }, /* @__PURE__ */ React.createElement("strong", null, "试一试分工"), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => setIndex((i) => i + 1) }, /* @__PURE__ */ React.createElement(Glyph, { name: "rotate", size: 14 }), "换一句")), /* @__PURE__ */ React.createElement("div", { className: "folio-try-body" }, /* @__PURE__ */ React.createElement("p", { "aria-live": "polite" }, example.text), /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "folio-preview",
        onClick: () => preview(example.text),
        title: "把这句放入空白输入框并查看建议。确认前不会调用模型。"
      },
      "预览分工",
      /* @__PURE__ */ React.createElement(Glyph, { name: "next", size: 15 })
    )))), /* @__PURE__ */ React.createElement("div", { className: "sp-links" }, /* @__PURE__ */ React.createElement("button", { type: "button", ref: toggle, "aria-expanded": open, "aria-controls": id, onClick: () => setOpen(!open) }, /* @__PURE__ */ React.createElement(Glyph, { name: "idea" }), "看看例子", /* @__PURE__ */ React.createElement(Glyph, { name: "peek", size: 14 })), /* @__PURE__ */ React.createElement("button", { type: "button", "data-open-desk": "gallery", onClick: () => launch("gallery") }, /* @__PURE__ */ React.createElement(Glyph, { name: "book" }), "全部模板"), library && /* @__PURE__ */ React.createElement("button", { className: "folio-saved", type: "button", onClick: library }, /* @__PURE__ */ React.createElement(Glyph, { name: "list" }), "已保存的分工", saved > 0 ? " · " + saved : "")), pins.length > 0 && /* @__PURE__ */ React.createElement("div", { className: "sp-pins", role: "group", "aria-label": "置顶模板" }, pins.map((item) => /* @__PURE__ */ React.createElement("button", { key: item.id, type: "button", ...shortcut(item, launch), title: item.title, "aria-haspopup": "dialog" }, /* @__PURE__ */ React.createElement(Glyph, { name: "pin", size: 14 }), /* @__PURE__ */ React.createElement("span", null, item.title)))), /* @__PURE__ */ React.createElement("div", { className: "sp-examples scrollbar-sleek", ref: panel, hidden: !open, id }, open && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("p", null, "点选一句，只填入输入框。改好再发送。"), examples2.map(({ label: label2, icon, text }) => /* @__PURE__ */ React.createElement(
      "button",
      {
        key: label2,
        type: "button",
        "data-example": label2,
        onClick: () => {
          close();
          void fill(text);
        }
      },
      /* @__PURE__ */ React.createElement(Glyph, { name: icon }),
      /* @__PURE__ */ React.createElement("span", null, /* @__PURE__ */ React.createElement("strong", null, label2), text),
      /* @__PURE__ */ React.createElement(Glyph, { name: "use" })
    )), /* @__PURE__ */ React.createElement("div", { className: "sp-old-tools" }, [...scenes, { id: "demo", title: "试用报价示例" }, ...actions].map((item) => /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        key: item.id,
        "data-open-desk": item.id,
        title: item.caption,
        onClick: () => launch(item.id)
      },
      item.title
    ))))));
  }
  function Shortcuts({ shelf, launch, fill, simple = false, preview, library, saved = 0, workspacePlan, workspaceKind, direction, inspect, resume, offline }) {
    const notes = { id: "notes", title: "随手整理", caption: "从文字提取待办", icon: "list" };
    const recipes = homeRecipes(shelf);
    if (simple || workspacePlan) {
      const pins = recipes.filter((item) => shelf?.pinned?.includes(item.id));
      const actions2 = [notes, ...homeRecipes().filter((item) => !pins.some((pin) => pin.id === item.id))];
      return /* @__PURE__ */ React.createElement(
        Examples,
        {
          actions: actions2,
          pins,
          direction,
          inspect,
          resume,
          offline,
          workspacePlan,
          workspaceKind,
          launch,
          fill,
          preview,
          library,
          saved
        }
      );
    }
    const actions = [notes, ...recipes];
    return /* @__PURE__ */ React.createElement("div", { className: "studio-start sd-launch" }, /* @__PURE__ */ React.createElement("div", { className: "sd-home-head" }, /* @__PURE__ */ React.createElement("span", null, "常用场景"), /* @__PURE__ */ React.createElement("span", { className: "sd-gap" }), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => launch("demo"), "data-open-desk": "demo", title: "试着找出一条消息里的三处出入，不用连接模型" }, /* @__PURE__ */ React.createElement(Glyph, { name: "play", size: 15 }), "试用报价示例")), /* @__PURE__ */ React.createElement("div", { className: "sd-scenarios" }, scenes.map((t) => /* @__PURE__ */ React.createElement(
      "button",
      {
        key: t.id,
        type: "button",
        "data-open-desk": t.id,
        onClick: () => launch(t.id),
        "aria-haspopup": "dialog",
        title: t.id === "weekly" ? "先看周报示例，再决定是否保存分工" : "先看核对示例，只处理这一次"
      },
      /* @__PURE__ */ React.createElement(Art, { name: t.icon }),
      /* @__PURE__ */ React.createElement("span", null, /* @__PURE__ */ React.createElement("strong", null, t.title), /* @__PURE__ */ React.createElement("small", null, t.caption)),
      /* @__PURE__ */ React.createElement(Glyph, { name: "next", size: 16 })
    ))), /* @__PURE__ */ React.createElement("div", { className: "sd-home-items" }, actions.map((t) => /* @__PURE__ */ React.createElement("button", { key: t.id, type: "button", ...shortcut(t, launch), title: t.title + " · " + t.caption }, /* @__PURE__ */ React.createElement(Glyph, { name: t.icon }), /* @__PURE__ */ React.createElement("span", null, t.title))), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => launch("gallery"), "data-open-desk": "gallery" }, /* @__PURE__ */ React.createElement("span", null, "全部模板"), /* @__PURE__ */ React.createElement(Glyph, { name: "next", size: 14 }))));
  }
  function taskReview(value) {
    const data = extractNotes(value);
    return { ...data, items: data.items.map((row) => ({ ...row, checked: row.kind === "task" })) };
  }
  function Actions({ close, latest, plainInput, settings, importTasks, seed = "" }) {
    const [input, setInput] = useState(seed);
    const [exam, setExam] = useState(() => seed ? taskReview(seed) : null);
    const seeded = useRef(exam);
    const [busy, setBusy] = useState(false);
    const [problem2, setProblem] = useState("");
    const [discard, setDiscard] = useState(false);
    const [copied, setCopied] = useState(false);
    const source = useRef(null), result = useRef(null), copyFallback = useRef(null);
    const [manual, setManual] = useState("");
    const [expanded, setExpanded] = useState(null);
    const previous = useRef(null);
    function requestClose() {
      if (busy || discard) return;
      if (seed && input === seed && (!exam || exam === seeded.current)) return close();
      if (exam || input.trim() && input !== sampleNotes) setDiscard(true);
      else close();
    }
    function parse(value) {
      if (!value.trim()) return;
      if (previous.current?.input === value) {
        setExam(previous.current.exam);
        setExpanded(null);
        setProblem("");
        setCopied(false);
        return;
      }
      setProblem("");
      setExpanded(null);
      setManual("");
      setCopied(false);
      setDiscard(false);
      setExam(taskReview(value));
    }
    function useText(read) {
      try {
        const value = read();
        if (value.length > 32e3) throw Error("文字超过 32,000 个字符，请粘贴需要整理的片段。");
        setInput(value);
        parse(value);
      } catch (e) {
        setProblem(studioError(e));
      }
    }
    function edit() {
      previous.current = { exam, input };
      setExam(null);
      setProblem("");
      setDiscard(false);
      setManual("");
    }
    useLayoutEffect(() => {
      (exam ? result : source).current?.focus({ preventScroll: true });
    }, [!!exam]);
    useLayoutEffect(() => {
      if (manual) copyFallback.current?.select();
    }, [manual]);
    const rows = exam?.items || [];
    const { titles: titles3, invalid, duplicates, available } = selectTasks(rows, settings.tasks);
    const pending = rows.filter((t) => t.kind === "review").length;
    const marked = rows.filter((t) => t.checked);
    const valid = marked.length > 0 && !invalid.length;
    function update(transform) {
      setExam({ ...exam, items: rows.map(transform) });
      setProblem("");
      setCopied(false);
      setManual("");
    }
    function change(i, patch) {
      update((t, n) => n === i ? { ...t, ...patch } : t);
    }
    async function submit() {
      if (busy || !valid || !titles3.length || titles3.length > available) return;
      setBusy(true);
      setProblem("");
      try {
        await importTasks(titles3);
      } catch (e) {
        setProblem(studioError(e));
        setBusy(false);
      }
    }
    async function copy() {
      const text = marked.map((t) => "- [ ] " + t.title.trim()).join("\n");
      setBusy(true);
      setProblem("");
      try {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setManual("");
      } catch {
        setManual(text);
      } finally {
        setBusy(false);
      }
    }
    return /* @__PURE__ */ React.createElement(
      Window,
      {
        title: "随手整理",
        close: requestClose,
        escape: () => {
          if (discard) setDiscard(false);
          else if (exam && !busy) edit();
          else requestClose();
        },
        type: "notes",
        busy
      },
      /* @__PURE__ */ React.createElement("div", { className: "sd-heading", inert: discard ? true : void 0 }, exam && /* @__PURE__ */ React.createElement("button", { type: "button", className: "sd-icon", "aria-label": "返回修改原文", title: "返回修改原文", onClick: edit, disabled: busy }, /* @__PURE__ */ React.createElement(Glyph, { name: "left", size: 20 })), /* @__PURE__ */ React.createElement(Glyph, { name: "list", size: 19 }), /* @__PURE__ */ React.createElement("h2", null, "随手整理"), /* @__PURE__ */ React.createElement("span", { className: "sd-gap" }), /* @__PURE__ */ React.createElement("small", null, /* @__PURE__ */ React.createElement(Glyph, { name: "lock", size: 14 }), "本机识别"), /* @__PURE__ */ React.createElement("button", { type: "button", className: "sd-icon", "aria-label": "关闭随手整理", onClick: requestClose, disabled: busy }, /* @__PURE__ */ React.createElement(Glyph, { name: "close", size: 18 }))),
      /* @__PURE__ */ React.createElement("div", { className: "sd-flow scrollbar-sleek", inert: discard ? true : void 0 }, !exam ? /* @__PURE__ */ React.createElement("div", { className: "sd-source" }, /* @__PURE__ */ React.createElement("h3", null, "把零散的记录变成待办"), /* @__PURE__ */ React.createElement("p", null, "粘贴聊天、会议记录或购物清单，点「提取待办」，再勾选要留下的事项。"), /* @__PURE__ */ React.createElement("label", null, /* @__PURE__ */ React.createElement("span", { className: "sd-caption" }, "原始记录"), /* @__PURE__ */ React.createElement(
        "textarea",
        {
          autoFocus: true,
          ref: source,
          value: input,
          rows: 8,
          placeholder: "例如：\n小何周五前确认场地\n- [ ] 给设计师发新版图片\n- [x] 已预订会议室",
          onChange: (e) => {
            setInput(e.target.value);
            setProblem("");
          },
          onKeyDown: (e) => {
            if (e.metaKey && e.key === "Enter" && !e.nativeEvent.isComposing && !e.repeat && input.length <= 32e3) {
              e.preventDefault();
              parse(input);
            }
          }
        }
      )), /* @__PURE__ */ React.createElement("div", { className: "sd-line" }, !input.trim() ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("button", { type: "button", className: "sd-link", onClick: () => useText(() => sampleNotes) }, "试用示例"), /* @__PURE__ */ React.createElement("button", { type: "button", className: "sd-link", onClick: () => useText(plainInput) }, "使用输入框文字"), latest && /* @__PURE__ */ React.createElement("button", { type: "button", className: "sd-link", onClick: () => useText(() => latest) }, "使用上条回复")) : /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => {
        setInput("");
        setProblem("");
        source.current.focus();
      } }, "清空原文"), /* @__PURE__ */ React.createElement("span", { className: "sd-gap" }), /* @__PURE__ */ React.createElement("small", null, input.length.toLocaleString("zh-CN"), " / 32,000")), input.length > 32e3 && /* @__PURE__ */ React.createElement("p", { role: "alert" }, "请分段整理，单次不超过 32,000 个字符。原文已保留。")) : /* @__PURE__ */ React.createElement("div", { className: "sd-extracted" }, /* @__PURE__ */ React.createElement("h3", { ref: result, tabIndex: -1 }, rows.length ? "选出要做的事" : "没有找到明确的待办"), /* @__PURE__ */ React.createElement("p", null, rows.length ? input === sampleNotes ? "正在试用示例。可以改写条目，点行号查看原文。点「添加」会将所选内容放进本聊天的待办。" : "可以直接改写每条待办，点行号查看原文。勾选后添加到本聊天，或复制清单。" : "请试试每行写一件事，或在行动前加上「待办」。"), !!rows.length && /* @__PURE__ */ React.createElement("div", { className: "sd-line sd-selection" }, /* @__PURE__ */ React.createElement("label", null, /* @__PURE__ */ React.createElement(
        "input",
        {
          type: "checkbox",
          checked: marked.length === rows.length,
          disabled: busy,
          ref: (el) => {
            if (el) el.indeterminate = marked.length > 0 && marked.length < rows.length;
          },
          onChange: (e) => update((t) => ({ ...t, checked: e.target.checked }))
        }
      ), "全选"), /* @__PURE__ */ React.createElement("small", { "aria-live": "polite" }, "已选 ", marked.length, " / ", rows.length), /* @__PURE__ */ React.createElement("span", { className: "sd-gap" }), pending > 0 && /* @__PURE__ */ React.createElement("small", null, pending, " 项待核对"), exam.duplicates > 0 && /* @__PURE__ */ React.createElement("small", null, "已合并 ", exam.duplicates, " 项重复")), /* @__PURE__ */ React.createElement("ol", { "aria-label": "识别的待办" }, rows.map((row, i) => /* @__PURE__ */ React.createElement("li", { key: i, "data-checked": row.checked ? "yes" : "no" }, /* @__PURE__ */ React.createElement("div", { className: "sd-line" }, /* @__PURE__ */ React.createElement(
        "input",
        {
          type: "checkbox",
          checked: row.checked,
          "aria-label": "选择第 " + (i + 1) + " 项",
          disabled: busy,
          onChange: (e) => change(i, { checked: e.target.checked })
        }
      ), /* @__PURE__ */ React.createElement(
        "input",
        {
          value: row.title,
          "aria-label": "第 " + (i + 1) + " 项待办内容",
          "aria-invalid": invalid.includes(i),
          disabled: busy,
          onChange: (e) => change(i, { title: e.target.value })
        }
      ), /* @__PURE__ */ React.createElement("button", { type: "button", className: "sd-source-line", title: "查看对应的原文", "aria-expanded": expanded === i, onClick: () => setExpanded(expanded === i ? null : i) }, "第 ", row.line, " 行")), /* @__PURE__ */ React.createElement("div", { className: "sd-meta" }, row.kind === "review" && /* @__PURE__ */ React.createElement("small", null, "待核对"), row.owner && row.title.includes(row.owner) && /* @__PURE__ */ React.createElement("small", null, row.owner), row.when && row.title.includes(row.when) && /* @__PURE__ */ React.createElement("small", null, row.when), duplicates.includes(i) && /* @__PURE__ */ React.createElement("small", null, "重复项，不再添加"), invalid.includes(i) && /* @__PURE__ */ React.createElement("small", { role: "alert" }, "需要 1 至 360 个字符的单行文字")), expanded === i && /* @__PURE__ */ React.createElement("blockquote", null, row.source)))), exam.truncated && /* @__PURE__ */ React.createElement("p", { role: "alert" }, "部分内容过长或超过了 60 项，请分段整理并核对原文。"), exam.skipped > 0 && /* @__PURE__ */ React.createElement("p", { className: "sd-skipped" }, "有 ", exam.skipped, " 段未列入，可能已完成或与行动无关。", /* @__PURE__ */ React.createElement("button", { className: "sd-link", onClick: edit }, "核对原文")), manual && /* @__PURE__ */ React.createElement("label", null, "无法自动复制，请按 ⌘C 复制下方清单", /* @__PURE__ */ React.createElement("textarea", { ref: copyFallback, readOnly: true, rows: 3, value: manual })))),
      problem2 && /* @__PURE__ */ React.createElement("p", { className: "sd-issue", role: "alert" }, problem2),
      discard ? /* @__PURE__ */ React.createElement(Confirm, { cancel: () => setDiscard(false), confirm: close, text: "关闭后会清除本次整理的临时内容。", label: "放弃并关闭" }) : /* @__PURE__ */ React.createElement("footer", { className: "sd-footer" }, !exam ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("small", null, "不调用模型，不保存原文。"), /* @__PURE__ */ React.createElement("span", { className: "sd-gap" }), /* @__PURE__ */ React.createElement("button", { className: "sd-primary", disabled: !input.trim() || input.length > 32e3, onClick: () => parse(input) }, "提取待办 ", /* @__PURE__ */ React.createElement("kbd", null, "⌘↵"))) : rows.length ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("small", null, titles3.length > available ? "当前聊天还可以添加 " + available + " 项，请减少勾选。" : "加入后，未完成项会随本聊天发送给本机模型。"), /* @__PURE__ */ React.createElement("span", { className: "sd-gap" }), /* @__PURE__ */ React.createElement("button", { disabled: busy || !valid, className: "sd-secondary", onClick: copy }, copied ? "已复制" : "复制清单"), /* @__PURE__ */ React.createElement("button", { className: "sd-primary", disabled: busy || !valid || !titles3.length || titles3.length > available, onClick: submit }, "添加 ", titles3.length, " 项待办")) : /* @__PURE__ */ React.createElement("button", { className: "sd-primary", onClick: edit }, "修改原文"))
    );
  }
  function Window({ type, title, children, close, escape, busy }) {
    const el = useRef(null);
    useLayoutEffect(() => {
      const node = el.current;
      const anchor = document.activeElement;
      node.showModal();
      const initial2 = node.querySelector('[data-autofocus="true"],.sd-source textarea');
      initial2?.focus({ preventScroll: true });
      return () => {
        node.close();
        if (anchor?.isConnected && anchor?.tagName === "BUTTON") anchor.focus({ preventScroll: true });
      };
    }, []);
    return /* @__PURE__ */ React.createElement(
      "dialog",
      {
        "aria-label": title,
        "aria-busy": busy,
        ref: el,
        className: "sd-window sd-" + type,
        onKeyDown: (e) => {
          e.stopPropagation();
          if (e.key !== "Escape" || e.defaultPrevented) return;
          e.preventDefault();
          if (!busy && !e.repeat && !e.nativeEvent.isComposing && e.keyCode !== 229) (escape || close)();
        },
        onCancel: (e) => {
          e.preventDefault();
          if (!busy) (escape || close)();
        },
        onPointerDown: (e) => {
          if (busy || e.target !== el.current || e.button !== 0) return;
          const r = el.current.getBoundingClientRect();
          if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
        }
      },
      children
    );
  }
  function Confirm({ cancel, confirm, label: label2, text, destructive = true }) {
    const id = useId(), fallback2 = useRef(null);
    useLayoutEffect(() => {
      const last = document.activeElement;
      fallback2.current?.focus();
      return () => last?.isConnected && last.focus({ preventScroll: true });
    }, []);
    return /* @__PURE__ */ React.createElement("div", { className: "sd-footer sd-confirm", role: "alertdialog", "aria-labelledby": id }, /* @__PURE__ */ React.createElement("p", { id }, text), /* @__PURE__ */ React.createElement("span", { className: "sd-gap" }), /* @__PURE__ */ React.createElement("button", { className: "sd-secondary", ref: fallback2, onClick: cancel }, "取消"), /* @__PURE__ */ React.createElement("button", { className: destructive ? "sd-destructive" : "sd-primary", onClick: confirm }, label2));
  }
  const Recipes = createRecipes(React, { Window, Confirm, Glyph, Art });
  const Proof = createProof(React, { Window, Confirm, Glyph });
  const Collaboration = createCollaboration(React, { Window, Confirm, Glyph });
  return { Shortcuts, Actions, Recipes, Proof, Glyph, Collaboration, ...createGuidance(React, { Window, Glyph }) };
}

// Panels.jsx
var stamp3 = (value) => new Date(value).toLocaleString("zh-CN", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
function workflowState(work, busy) {
  if (!work) return null;
  const count2 = work.steps.filter((s) => s.output).length;
  const finished = count2 === work.steps.length;
  const uncertain = work.published && !finished;
  const running = busy && work.status === "running";
  const label2 = finished ? "已完成" : uncertain ? "需要核对导出" : running ? "正在执行" : work.status === "failed" ? "执行失败" : work.status === "paused" ? "已暂停" : "未完成";
  return { label: label2, count: count2, finished, uncertain, running, canResume: !busy && !finished && !uncertain };
}
function createPanels(React) {
  function Display() {
    const [mode, setMode] = React.useState(() => window.localStorage.getItem("studio.chat.detail") || "minimal");
    function select(e) {
      const value = e.target.value;
      window.localStorage.setItem("studio.chat.detail", value);
      window.dispatchEvent(new Event("studio-chat-detail"));
      setMode(value);
    }
    return /* @__PURE__ */ React.createElement("div", { className: "studio-detail" }, /* @__PURE__ */ React.createElement("label", null, "执行过程", /* @__PURE__ */ React.createElement("select", { value: mode, onChange: select }, /* @__PURE__ */ React.createElement("option", { value: "minimal" }, "简洁 · 收起已完成的操作"), /* @__PURE__ */ React.createElement("option", { value: "standard" }, "标准 · 显示执行步骤"), /* @__PURE__ */ React.createElement("option", { value: "detailed" }, "详细 · 展开工具记录"))));
  }
  function Progress({ work, busy, draft, open }) {
    const state = workflowState(work, busy);
    if (!state) return busy ? /* @__PURE__ */ React.createElement("div", { className: "studio-log studio-working", role: "status" }, "正在处理当前请求") : null;
    const { label: label2, count: count2, finished, uncertain, canResume, running } = state;
    return /* @__PURE__ */ React.createElement("section", { "aria-label": "最近的工作流", className: "studio-log studio-run" }, /* @__PURE__ */ React.createElement("div", { className: "studio-inline" }, /* @__PURE__ */ React.createElement("strong", null, label2, " · ", count2, "/", work.steps.length), /* @__PURE__ */ React.createElement("span", { className: "studio-grow" }), /* @__PURE__ */ React.createElement("small", null, stamp3(work.updatedAt))), /* @__PURE__ */ React.createElement("p", { className: "studio-goal" }, work.task), /* @__PURE__ */ React.createElement("details", { open: !finished || void 0 }, /* @__PURE__ */ React.createElement("summary", null, "步骤与成果"), /* @__PURE__ */ React.createElement("ol", null, work.steps.map(({ title, output, speaker: speaker2 }, i) => /* @__PURE__ */ React.createElement("li", { key: i }, output ? /* @__PURE__ */ React.createElement("details", null, /* @__PURE__ */ React.createElement("summary", null, speaker2 ? speaker2 + " · " : "", title), /* @__PURE__ */ React.createElement("pre", null, output)) : /* @__PURE__ */ React.createElement("span", null, title, " · ", running && i === count2 ? "进行中" : "待完成"))))), uncertain && /* @__PURE__ */ React.createElement("p", { role: "alert" }, "已请求导出，写入结果还未确认。请先核对项目文件，避免重复生成。"), /* @__PURE__ */ React.createElement("div", { className: "studio-inline" }, canResume && /* @__PURE__ */ React.createElement("button", { className: "studio-solid", onClick: () => draft("/继续") }, "从第 ", count2 + 1, " 步继续"), canResume && /* @__PURE__ */ React.createElement("button", { onClick: () => open("teams") }, "切换模型"), uncertain && /* @__PURE__ */ React.createElement("button", { onClick: () => open("changes") }, "核对改动"), /* @__PURE__ */ React.createElement("span", { className: "studio-grow" }), /* @__PURE__ */ React.createElement("button", { onClick: () => draft("/进度") }, "在聊天中查看")));
  }
  function Changes({ items, draft }) {
    return /* @__PURE__ */ React.createElement("div", { className: "studio-log studio-history" }, /* @__PURE__ */ React.createElement("p", { className: "studio-note" }, items?.length ? "恢复前需确认。若所选文件已另行修改，本次恢复会停止。" : "这里还没有记录。点「查看改动」可查找早期检查点。"), items?.map(({ id, number, createdAt, files, restoredPaths = [] }, i) => /* @__PURE__ */ React.createElement("details", { open: i === 0 || void 0, key: id }, /* @__PURE__ */ React.createElement("summary", null, "记录 ", number, "　", stamp3(createdAt), " · ", files.length, " 个文件"), files.map(({ path, action: action4 }, idx) => /* @__PURE__ */ React.createElement("div", { key: idx, className: "studio-change" }, /* @__PURE__ */ React.createElement("span", { dir: "auto" }, path), /* @__PURE__ */ React.createElement("div", { className: "studio-inline" }, /* @__PURE__ */ React.createElement("small", null, restoredPaths.includes(path) ? "已恢复" : action4 === "created" ? "新建" : "修改"), /* @__PURE__ */ React.createElement("span", { className: "studio-grow" }), /* @__PURE__ */ React.createElement("button", { "aria-label": "对照 " + path, onClick: () => draft("/对照 " + number + " #" + (idx + 1)) }, "对照"), !restoredPaths.includes(path) && /* @__PURE__ */ React.createElement("button", { "aria-label": "恢复 " + path, onClick: () => draft("/恢复检查点 " + number + " #" + (idx + 1)) }, "恢复…")))), files.length > 1 && restoredPaths.length < files.length && /* @__PURE__ */ React.createElement("button", { className: "studio-outline", onClick: () => draft("/恢复检查点 " + number) }, "恢复此批改动…"))));
  }
  return { Display, Progress, Changes };
}

// Theme.jsx
var ACCENT_KEY = "studio.ui.accent";
var CUSTOM_KEY = "studio.ui.custom";
var THEME_EVENT = "studio-ui-theme";
var DEFAULT_CUSTOM = "#6d3be0";
var UI_MODES = [
  ["light", "浅色", "冰晶晨雾亮色液态毛玻璃"],
  ["dark", "深色", "黑曜极光暗色折射毛玻璃"],
  ["system", "跟随系统", "自动匹配 macOS 系统明暗外观"]
];
var UI_ACCENTS = [
  {
    id: "cobalt",
    name: "星云蓝靛",
    swatch: "#1459cf",
    swatchEnd: "#3544bd",
    lightPrimary: "#1459cf",
    lightDeep: "#0f449c",
    lightActive: "#0c387f",
    partner: "#3544bd",
    partnerHover: "#273499",
    darkAccent: "#80b4ff",
    darkMark: "#b8d6ff",
    darkPartner: "#96a8ff",
    lightTint: "#e6f0ff",
    darkTint: "#1c3661",
    lightHover: "#eef5ff",
    darkHover: "#233d69",
    lightStroke: "#c8dcfa",
    darkStroke: "#3a5a87"
  },
  {
    id: "teal",
    name: "冰川青翠",
    swatch: "#0b7560",
    swatchEnd: "#0277bd",
    lightPrimary: "#0b7560",
    lightDeep: "#085c4b",
    lightActive: "#06483b",
    partner: "#0277bd",
    partnerHover: "#075985",
    darkAccent: "#34eab0",
    darkMark: "#8ef5d1",
    darkPartner: "#5cc8ff",
    lightTint: "#e2f7f1",
    darkTint: "#123b36",
    lightHover: "#ebfbf6",
    darkHover: "#184741",
    lightStroke: "#baeae0",
    darkStroke: "#2b6e63"
  },
  {
    id: "rose",
    name: "落日粉金",
    swatch: "#be184b",
    swatchEnd: "#c2410c",
    lightPrimary: "#be184b",
    lightDeep: "#9b113c",
    lightActive: "#7d0d30",
    partner: "#c2410c",
    partnerHover: "#9a3412",
    darkAccent: "#fb7185",
    darkMark: "#fecdd3",
    darkPartner: "#fdba74",
    lightTint: "#fde8ef",
    darkTint: "#451b2c",
    lightHover: "#fef1f5",
    darkHover: "#522135",
    lightStroke: "#f9c6d6",
    darkStroke: "#7d3450"
  },
  {
    id: "cyan",
    name: "极昼天青",
    swatch: "#0369a1",
    swatchEnd: "#0f766e",
    lightPrimary: "#0369a1",
    lightDeep: "#075280",
    lightActive: "#064066",
    partner: "#0f766e",
    partnerHover: "#115e59",
    darkAccent: "#38bdf8",
    darkMark: "#9be1ff",
    darkPartner: "#5eead4",
    lightTint: "#e3f3fc",
    darkTint: "#133854",
    lightHover: "#edf7fd",
    darkHover: "#194363",
    lightStroke: "#bee3f8",
    darkStroke: "#2c638a"
  },
  {
    id: "violet",
    name: "霓虹紫玫",
    swatch: "#5b37d6",
    swatchEnd: "#be185d",
    lightPrimary: "#5b37d6",
    lightDeep: "#4626b5",
    lightActive: "#371c96",
    partner: "#be185d",
    partnerHover: "#9d174d",
    darkAccent: "#b79eff",
    darkMark: "#d8cbff",
    darkPartner: "#f472b6",
    lightTint: "#efeaff",
    darkTint: "#2b2056",
    lightHover: "#f4f0ff",
    darkHover: "#342865",
    lightStroke: "#d8ccff",
    darkStroke: "#544296"
  },
  {
    id: "amber",
    name: "琥珀暖阳",
    swatch: "#9a4706",
    swatchEnd: "#b91c1c",
    lightPrimary: "#9a4706",
    lightDeep: "#7c3704",
    lightActive: "#632b03",
    partner: "#b91c1c",
    partnerHover: "#991b1b",
    darkAccent: "#fbbf24",
    darkMark: "#fde68a",
    darkPartner: "#fca5a5",
    lightTint: "#fef1e3",
    darkTint: "#422814",
    lightHover: "#fff6ed",
    darkHover: "#4f3018",
    lightStroke: "#f7d6b5",
    darkStroke: "#7a4c25"
  },
  {
    id: "indigo",
    name: "深空靛青",
    swatch: "#3544bd",
    swatchEnd: "#0369a1",
    lightPrimary: "#3544bd",
    lightDeep: "#273499",
    lightActive: "#1d2778",
    partner: "#0369a1",
    partnerHover: "#075280",
    darkAccent: "#96a8ff",
    darkMark: "#c7d2fe",
    darkPartner: "#67e8f9",
    lightTint: "#e9ecff",
    darkTint: "#202959",
    lightHover: "#f1f3ff",
    darkHover: "#28336b",
    lightStroke: "#cbd2fc",
    darkStroke: "#46549c"
  },
  {
    id: "slate",
    name: "曜石银光",
    swatch: "#334155",
    swatchEnd: "#4338ca",
    lightPrimary: "#334155",
    lightDeep: "#1e293b",
    lightActive: "#0f172a",
    partner: "#4338ca",
    partnerHover: "#3730a3",
    darkAccent: "#cbd5e1",
    darkMark: "#f1f5f9",
    darkPartner: "#a5b4fc",
    lightTint: "#eaf0f6",
    darkTint: "#222d3d",
    lightHover: "#f1f5f9",
    darkHover: "#2a374a",
    lightStroke: "#cbd5e1",
    darkStroke: "#475569"
  }
];
var clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
var revealRadius = (x, y, w, h) => Math.hypot(Math.max(x, w - x), Math.max(y, h - y));
function springStep({ x, v }, target, dt, k = 230, damping = 27) {
  const step = Math.min(dt, 1 / 30);
  const nextV = v + (k * (target - x) - damping * v) * step;
  return { x: x + nextV * step, v: nextV };
}
function normalizeHex(input) {
  if (typeof input !== "string") return null;
  const clean = input.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(clean)) return clean;
  if (/^#[0-9a-f]{3}$/.test(clean)) return "#" + clean[1] + clean[1] + clean[2] + clean[2] + clean[3] + clean[3];
  return null;
}
function hexToRgb(hex) {
  const v = parseInt(hex.slice(1), 16);
  return [v >> 16 & 255, v >> 8 & 255, v & 255];
}
function rgbToHex(r, g, b) {
  const c = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return "#" + c(r) + c(g) + c(b);
}
function rgbToHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function hslToHex(h, s, l) {
  const hue = (h % 360 + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(hue / 60 % 2 - 1));
  const m = l - c / 2;
  const [r, g, b] = hue < 60 ? [c, x, 0] : hue < 120 ? [x, c, 0] : hue < 180 ? [0, c, x] : hue < 240 ? [0, x, c] : hue < 300 ? [x, 0, c] : [c, 0, x];
  return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}
function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrastRatio(a, b) {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
function clampDarkenForLight(h, s, startL, bgHex, minRatio) {
  let l = Math.min(0.52, Math.max(0.18, startL));
  for (let i = 0; i < 36; i++) {
    const hex = hslToHex(h, s, l);
    if (contrastRatio(hex, bgHex) >= minRatio) return { hex, l };
    l = Math.max(0.12, l - 0.018);
  }
  return { hex: hslToHex(h, s, l), l };
}
function clampLightenForDark(h, s, startL, bgHex, minRatio) {
  let l = Math.max(0.62, Math.min(0.88, startL));
  for (let i = 0; i < 36; i++) {
    const hex = hslToHex(h, s, l);
    if (contrastRatio(hex, bgHex) >= minRatio) return { hex, l };
    l = Math.min(0.93, l + 0.018);
  }
  return { hex: hslToHex(h, s, l), l };
}
function deriveCustomPalette(rawHex) {
  const base = normalizeHex(rawHex) || DEFAULT_CUSTOM;
  const [r, g, b] = hexToRgb(base);
  const [h, rawS, rawL] = rgbToHsl(r, g, b);
  const s = Math.max(0.38, Math.min(0.88, rawS || 0.62));
  const primary = clampDarkenForLight(h, s, rawL, "#f4f7fc", 4.8);
  const deep = clampDarkenForLight(h, Math.min(0.9, s + 0.04), primary.l - 0.07, "#eaf0fa", 6.4);
  const active = hslToHex(h, Math.min(0.92, s + 0.05), Math.max(0.11, deep.l - 0.06));
  const partnerH = (h + 28) % 360;
  const partner = clampDarkenForLight(partnerH, Math.min(0.88, s + 0.03), primary.l + 0.01, "#ffffff", 4.7);
  const partnerHover = hslToHex(partnerH, Math.min(0.9, s + 0.04), Math.max(0.14, partner.l - 0.06));
  const darkAcc = clampLightenForDark(h, Math.min(0.92, Math.max(0.55, s)), 0.72, "#162235", 5.4);
  const darkMark = clampLightenForDark(h, Math.min(0.9, Math.max(0.48, s - 0.06)), Math.min(0.9, darkAcc.l + 0.09), "#1c2b45", 7.2);
  const darkPartner = clampLightenForDark(partnerH, Math.min(0.9, Math.max(0.5, s)), 0.74, "#162235", 5.2);
  return {
    id: "custom",
    name: "自定义",
    swatch: base,
    swatchEnd: partner.hex,
    lightPrimary: primary.hex,
    lightDeep: deep.hex,
    lightActive: active,
    partner: partner.hex,
    partnerHover,
    darkAccent: darkAcc.hex,
    darkMark: darkMark.hex,
    darkPartner: darkPartner.hex,
    lightTint: hslToHex(h, Math.min(0.78, s), 0.95),
    darkTint: hslToHex(h, Math.min(0.56, s), 0.22),
    lightHover: hslToHex(h, Math.min(0.74, s), 0.97),
    darkHover: hslToHex(h, Math.min(0.52, s), 0.26),
    lightStroke: hslToHex(h, Math.min(0.68, s), 0.87),
    darkStroke: hslToHex(h, Math.min(0.48, s), 0.38)
  };
}
function resolveUiPalette(accentId, customHex) {
  if (accentId === "custom") return deriveCustomPalette(customHex);
  return UI_ACCENTS.find((item) => item.id === accentId) || UI_ACCENTS[0];
}
function readStorage(key3) {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage?.getItem(key3) || null;
  } catch {
    return null;
  }
}
function writeStorage(key3, value) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage?.setItem(key3, value);
  } catch {
  }
}
function readUiTheme() {
  const rawAccent = readStorage(ACCENT_KEY) || "cobalt";
  const custom = normalizeHex(readStorage(CUSTOM_KEY)) || DEFAULT_CUSTOM;
  const accent = rawAccent === "custom" || UI_ACCENTS.some((x) => x.id === rawAccent) ? rawAccent : "cobalt";
  return { accent, custom, palette: resolveUiPalette(accent, custom) };
}
var USER_VARS = [
  "--user-jade",
  "--user-ivy",
  "--user-partner",
  "--user-action-primary",
  "--user-action-hover",
  "--user-action-active",
  "--user-focus-ring",
  "--user-action-gradient",
  "--user-action-gradient-hover",
  "--user-tb-mark",
  "--user-tb-current",
  "--user-tb-hover",
  "--user-tb-stroke"
];
function syncUiThemeDom() {
  if (typeof document === "undefined" || !document.documentElement) return readUiTheme();
  const current = readUiTheme();
  const { palette: p } = current;
  const root = document.documentElement;
  root.dataset.studioAccent = p.id;
  root.style.setProperty("--studio-swatch", p.swatch);
  root.style.setProperty("--studio-swatch-end", p.swatchEnd || p.partner);
  root.style.setProperty("--user-partner", `light-dark(${p.partner},${p.darkPartner || p.darkAccent})`);
  if (p.id === "cobalt") {
    for (const key3 of USER_VARS) {
      if (key3 !== "--user-partner") root.style.removeProperty(key3);
    }
  } else {
    root.style.setProperty("--user-jade", `light-dark(${p.lightPrimary},${p.darkAccent})`);
    root.style.setProperty("--user-ivy", `light-dark(${p.lightDeep},${p.darkMark})`);
    root.style.setProperty("--user-action-primary", p.lightPrimary);
    root.style.setProperty("--user-action-hover", p.lightDeep);
    root.style.setProperty("--user-action-active", p.lightActive);
    root.style.setProperty("--user-focus-ring", p.darkAccent);
    root.style.setProperty("--user-action-gradient", `linear-gradient(135deg,${p.lightPrimary} 0%,${p.partner} 100%)`);
    root.style.setProperty("--user-action-gradient-hover", `linear-gradient(135deg,${p.lightDeep} 0%,${p.partnerHover} 100%)`);
    root.style.setProperty("--user-tb-mark", `light-dark(${p.lightDeep},${p.darkMark})`);
    root.style.setProperty("--user-tb-current", `light-dark(${p.lightTint},${p.darkTint})`);
    root.style.setProperty("--user-tb-hover", `light-dark(${p.lightHover},${p.darkHover})`);
    root.style.setProperty("--user-tb-stroke", `light-dark(${p.lightStroke},${p.darkStroke})`);
  }
  return current;
}
function prefersReducedMotion() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  try {
    return !!window.matchMedia("(prefers-reduced-motion: reduce)")?.matches;
  } catch {
    return false;
  }
}
function resolveOrigin(event) {
  if (typeof window === "undefined") return { x: 0, y: 0 };
  const w = window.innerWidth || 1200, h = window.innerHeight || 800;
  if (event && Number.isFinite(event.clientX) && Number.isFinite(event.clientY) && (event.clientX !== 0 || event.clientY !== 0)) {
    return { x: event.clientX, y: event.clientY };
  }
  const el = event?.currentTarget || event?.target;
  if (el?.getBoundingClientRect) {
    const r = el.getBoundingClientRect();
    if (r.width || r.height) return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }
  return { x: w / 2, y: h / 2 };
}
var activeTransition = null;
var transitionGeneration = 0;
function runThemeReveal(event, mutate) {
  if (typeof document === "undefined" || typeof window === "undefined" || typeof document.startViewTransition !== "function" || prefersReducedMotion()) {
    return mutate();
  }
  const gen = ++transitionGeneration;
  if (activeTransition) {
    try {
      activeTransition.skipTransition();
    } catch {
    }
    activeTransition = null;
  }
  const w = window.innerWidth || 1200, h = window.innerHeight || 800;
  const { x, y } = resolveOrigin(event);
  const radius = Math.ceil(revealRadius(x, y, w, h) + 8);
  const root = document.documentElement;
  root.style.setProperty("--vt-x", `${Math.round(x)}px`);
  root.style.setProperty("--vt-y", `${Math.round(y)}px`);
  root.style.setProperty("--vt-r", `${radius}px`);
  root.dataset.vtReveal = "1";
  let result;
  try {
    const vt = document.startViewTransition(async () => {
      result = await mutate();
    });
    activeTransition = vt;
    Promise.resolve(vt?.finished).catch(() => {
    }).finally(() => {
      if (transitionGeneration === gen) {
        activeTransition = null;
        delete root.dataset.vtReveal;
      }
    });
  } catch {
    delete root.dataset.vtReveal;
    return mutate();
  }
  return result;
}
var motionInstalled = false;
var cardSprings = /* @__PURE__ */ new WeakMap();
var sliderAnims = /* @__PURE__ */ new WeakMap();
var SLIDER_GROUPS = ".pw-switch,.studio-mode-grid,.tb-header > nav,.folio-pref-tabs,.folio-live-threads,.sa-nav,[data-tab-group-strip-id]";
var ACTIVE_ITEM = '[aria-pressed="true"],[aria-current],[aria-selected="true"],[data-active="true"]';
function ensureStudioMotion() {
  if (motionInstalled || typeof window === "undefined" || typeof document === "undefined") return;
  motionInstalled = true;
  const syncHidden = () => {
    if (!document.documentElement) return;
    if (document.hidden) document.documentElement.dataset.docHidden = "1";
    else delete document.documentElement.dataset.docHidden;
  };
  syncHidden();
  document.addEventListener("visibilitychange", syncHidden);
  let pendingFlip = null;
  const captureFlip = (e) => {
    if (prefersReducedMotion()) return;
    const group = e.target?.closest?.(SLIDER_GROUPS);
    if (!group) return;
    const current = group.querySelector(ACTIVE_ITEM);
    if (!current || typeof current.animate !== "function") return;
    const rect = current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    pendingFlip = { group, prevEl: current, rect, ts: performance.now() };
  };
  const playFlip = () => {
    const snap = pendingFlip;
    if (!snap) return;
    pendingFlip = null;
    if (performance.now() - snap.ts > 600) return;
    requestAnimationFrame(() => {
      const next = snap.group.querySelector(ACTIVE_ITEM);
      if (!next || next === snap.prevEl || typeof next.animate !== "function") return;
      const nr = next.getBoundingClientRect();
      if (!nr.width || !nr.height) return;
      const dx = snap.rect.left - nr.left;
      const dy = snap.rect.top - nr.top;
      if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return;
      try {
        sliderAnims.get(next)?.cancel();
      } catch {
      }
      try {
        const anim = next.animate([
          { transform: `translate(${dx.toFixed(1)}px,${dy.toFixed(1)}px) scale(${clamp(snap.rect.width / nr.width, 0.86, 1.16).toFixed(3)},${clamp(snap.rect.height / nr.height, 0.88, 1.14).toFixed(3)})` },
          { transform: "none" }
        ], { duration: 260, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
        sliderAnims.set(next, anim);
      } catch {
      }
    });
  };
  window.addEventListener("pointerdown", captureFlip, true);
  window.addEventListener("keydown", (e) => {
    if (["Enter", " ", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) captureFlip(e);
  }, true);
  window.addEventListener("click", playFlip, true);
  window.addEventListener("keyup", (e) => {
    if (["Enter", " ", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) playFlip();
  }, true);
  const selector = ".folio-try-body,.folio-welcome-preview,.studio-bento-card";
  let activeCard = null;
  function releaseCard(card) {
    if (!card) return;
    const prev = cardSprings.get(card);
    if (prev?.raf) cancelAnimationFrame(prev.raf);
    card.style.setProperty("--glare-alpha", "0");
    if (prefersReducedMotion()) {
      card.style.removeProperty("--tilt-rx");
      card.style.removeProperty("--tilt-ry");
      delete card.dataset.tilting;
      return;
    }
    let rx = { x: prev?.rx ?? 0, v: prev?.vx ?? 0 };
    let ry = { x: prev?.ry ?? 0, v: prev?.vy ?? 0 };
    let last = performance.now();
    const state = { rx: rx.x, ry: ry.x, vx: rx.v, vy: ry.v, raf: 0 };
    cardSprings.set(card, state);
    const tick = (now) => {
      const dt = Math.min((now - last) / 1e3, 1 / 30);
      last = now;
      rx = springStep(rx, 0, dt);
      ry = springStep(ry, 0, dt);
      state.rx = rx.x;
      state.ry = ry.x;
      state.vx = rx.v;
      state.vy = ry.v;
      if (Math.abs(rx.x) < 0.08 && Math.abs(ry.x) < 0.08 && Math.abs(rx.v) < 0.08 && Math.abs(ry.v) < 0.08) {
        card.style.removeProperty("--tilt-rx");
        card.style.removeProperty("--tilt-ry");
        delete card.dataset.tilting;
        state.raf = 0;
        return;
      }
      card.style.setProperty("--tilt-rx", `${rx.x.toFixed(2)}deg`);
      card.style.setProperty("--tilt-ry", `${ry.x.toFixed(2)}deg`);
      state.raf = requestAnimationFrame(tick);
    };
    state.raf = requestAnimationFrame(tick);
  }
  window.addEventListener("pointermove", (e) => {
    if (prefersReducedMotion()) return;
    const card = e.target?.closest?.(selector) || null;
    if (activeCard && activeCard !== card) releaseCard(activeCard);
    activeCard = card;
    if (!card) return;
    const prev = cardSprings.get(card);
    if (prev?.raf) {
      cancelAnimationFrame(prev.raf);
      prev.raf = 0;
    }
    const r = card.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const nx = clamp((e.clientX - r.left) / r.width, 0, 1);
    const ny = clamp((e.clientY - r.top) / r.height, 0, 1);
    const targetRx = clamp((0.5 - ny) * 7, -4.5, 4.5);
    const targetRy = clamp((nx - 0.5) * 7, -4.5, 4.5);
    card.dataset.tilting = "1";
    card.style.setProperty("--tilt-rx", `${targetRx.toFixed(2)}deg`);
    card.style.setProperty("--tilt-ry", `${targetRy.toFixed(2)}deg`);
    card.style.setProperty("--glare-x", `${(nx * 100).toFixed(1)}%`);
    card.style.setProperty("--glare-y", `${(ny * 100).toFixed(1)}%`);
    card.style.setProperty("--glare-alpha", "1");
    cardSprings.set(card, { rx: targetRx, ry: targetRy, vx: 0, vy: 0, raf: 0 });
  }, { passive: true });
  window.addEventListener("pointerout", (e) => {
    if (!activeCard) return;
    if (!e.relatedTarget || !activeCard.contains(e.relatedTarget)) {
      releaseCard(activeCard);
      activeCard = null;
    }
  }, { passive: true });
  const clearAll = () => {
    if (activeCard) {
      releaseCard(activeCard);
      activeCard = null;
    }
  };
  window.addEventListener("pointercancel", clearAll, { passive: true });
  window.addEventListener("blur", clearAll);
}
function broadcastTheme() {
  syncUiThemeDom();
  if (typeof window !== "undefined") {
    const Ev = window.Event || Event;
    window.dispatchEvent(new Ev(THEME_EVENT));
  }
}
function setUiAccent(id, event) {
  const next = id === "custom" || UI_ACCENTS.some((x) => x.id === id) ? id : "cobalt";
  const apply = () => {
    writeStorage(ACCENT_KEY, next);
    broadcastTheme();
  };
  if (event) runThemeReveal(event, apply);
  else apply();
}
function setUiCustomColor(hex) {
  const clean = normalizeHex(hex);
  if (!clean) return;
  writeStorage(CUSTOM_KEY, clean);
  writeStorage(ACCENT_KEY, "custom");
  broadcastTheme();
}
function isEffectiveDark(mode) {
  if (mode === "dark") return true;
  if (mode === "light") return false;
  if (typeof document !== "undefined" && document.documentElement?.classList.contains("dark")) return true;
  if (typeof document !== "undefined" && document.documentElement?.classList.contains("light")) return false;
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    try {
      return !!window.matchMedia("(prefers-color-scheme: dark)")?.matches;
    } catch {
    }
  }
  return false;
}
function setHostThemeMode(useStore, nextMode, event) {
  if (!useStore?.getState) return;
  const state = useStore.getState();
  if (!state) return;
  const apply = async () => {
    if (typeof document !== "undefined" && document.documentElement && (nextMode === "dark" || nextMode === "light")) {
      document.documentElement.classList.toggle("dark", nextMode === "dark");
      document.documentElement.classList.toggle("light", nextMode === "light");
    }
    if (typeof state.updateSettingsOrThrow === "function") {
      try {
        await state.updateSettingsOrThrow({ theme: nextMode });
      } catch {
      }
    } else if (typeof state.updateSettings === "function") {
      state.updateSettings({ theme: nextMode });
    }
  };
  if (event) return runThemeReveal(event, apply);
  return void apply();
}
var modePaths = {
  light: "M12 3v2.2M12 18.8V21M4.2 12H2M22 12h-2.2M6.3 6.3 4.8 4.8M19.2 19.2l-1.5-1.5M17.7 6.3l1.5-1.5M4.8 19.2l1.5-1.5M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  dark: "M20.4 14.8A8.5 8.5 0 0 1 9.2 3.6a8.5 8.5 0 1 0 11.2 11.2Z",
  system: "M4 5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Zm4 15h8m-4-4v4",
  palette: "M12 3a9 9 0 0 0 0 18h1.4a2.1 2.1 0 0 0 1.5-3.6 1.7 1.7 0 0 1 1.2-2.9H17a4 4 0 0 0 4-4c0-4.2-4-7.5-9-7.5ZM7.5 11.5a1 1 0 1 0 .1 0Zm2.5-3.5a1 1 0 1 0 .1 0Zm4.5 0a1 1 0 1 0 .1 0Z"
};
function useUiTheme(React) {
  const [snapshot3, setSnapshot] = React.useState(() => readUiTheme());
  React.useLayoutEffect(() => {
    ensureStudioMotion();
    setSnapshot(syncUiThemeDom());
    const refresh = () => setSnapshot(syncUiThemeDom());
    window.addEventListener(THEME_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(THEME_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);
  return snapshot3;
}
function createThemeWidgets(React, useStore) {
  const { useState, useRef, useEffect } = React;
  function ThemeIcon({ name }) {
    return /* @__PURE__ */ React.createElement(
      "svg",
      {
        width: "16",
        height: "16",
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: "1.75",
        strokeLinecap: "round",
        strokeLinejoin: "round",
        "aria-hidden": "true"
      },
      /* @__PURE__ */ React.createElement("path", { d: modePaths[name] || modePaths.palette })
    );
  }
  function ThemePanel({ mode, onMode, disabled }) {
    const { accent, custom, palette } = useUiTheme(React);
    const activeMode = mode || "system";
    return /* @__PURE__ */ React.createElement("div", { className: "studio-theme-panel", "data-theme-panel": "" }, /* @__PURE__ */ React.createElement("div", { className: "studio-theme-block" }, /* @__PURE__ */ React.createElement("div", { className: "studio-theme-head" }, /* @__PURE__ */ React.createElement("strong", null, "明暗材质"), /* @__PURE__ */ React.createElement("span", null, UI_MODES.find((m) => m[0] === activeMode)?.[1] || "跟随系统")), /* @__PURE__ */ React.createElement("div", { className: "studio-mode-grid", role: "group", "aria-label": "明暗模式" }, UI_MODES.map(([key3, label2, tip]) => /* @__PURE__ */ React.createElement(
      "button",
      {
        key: key3,
        type: "button",
        className: "studio-mode-pill",
        "data-theme-mode": key3,
        "aria-pressed": activeMode === key3,
        disabled,
        title: tip,
        onClick: (e) => runThemeReveal(e, () => {
          if (typeof document !== "undefined" && typeof document.startViewTransition === "function" && (key3 === "dark" || key3 === "light")) {
            document.documentElement.classList.toggle("dark", key3 === "dark");
            document.documentElement.classList.toggle("light", key3 === "light");
          }
          return onMode(key3);
        })
      },
      /* @__PURE__ */ React.createElement(ThemeIcon, { name: key3 }),
      /* @__PURE__ */ React.createElement("span", null, label2)
    )))), /* @__PURE__ */ React.createElement("div", { className: "studio-theme-block" }, /* @__PURE__ */ React.createElement("div", { className: "studio-theme-head" }, /* @__PURE__ */ React.createElement("strong", null, "双色极光主题"), /* @__PURE__ */ React.createElement("span", null, palette.name, accent === "custom" ? " · " + custom.toUpperCase() : "")), /* @__PURE__ */ React.createElement("div", { className: "studio-swatch-grid", role: "group", "aria-label": "界面主题色" }, UI_ACCENTS.map((item) => /* @__PURE__ */ React.createElement(
      "button",
      {
        key: item.id,
        type: "button",
        className: "studio-swatch-chip",
        "data-accent-choice": item.id,
        "aria-pressed": accent === item.id,
        title: item.name,
        onClick: (e) => setUiAccent(item.id, e)
      },
      /* @__PURE__ */ React.createElement(
        "i",
        {
          className: "studio-swatch-orb",
          "aria-hidden": "true",
          style: { "--orb-a": item.swatch, "--orb-b": item.swatchEnd }
        }
      ),
      /* @__PURE__ */ React.createElement("span", null, item.name)
    )), /* @__PURE__ */ React.createElement(
      "label",
      {
        className: "studio-swatch-chip studio-swatch-custom",
        "data-accent-choice": "custom",
        "data-active": accent === "custom" || void 0,
        title: "自选任意界面颜色"
      },
      /* @__PURE__ */ React.createElement(
        "i",
        {
          className: "studio-swatch-orb studio-swatch-rainbow",
          "aria-hidden": "true",
          style: { "--orb-a": custom, "--orb-b": deriveCustomPalette(custom).partner }
        }
      ),
      /* @__PURE__ */ React.createElement("span", null, "自定义"),
      /* @__PURE__ */ React.createElement(
        "input",
        {
          type: "color",
          "aria-label": "自定义界面主题色",
          value: custom,
          onClick: (e) => {
            if (accent !== "custom") setUiAccent("custom", e);
          },
          onChange: (e) => setUiCustomColor(e.target.value)
        }
      )
    ))));
  }
  function ThemeQuickButton({ className, compact, placement = "side" }) {
    const mode = useStore((s) => s.settings?.theme || "system");
    const { palette } = useUiTheme(React);
    const [open, setOpen] = useState(false);
    const [coords, setCoords] = useState(null);
    const wrap = useRef(null), btn = useRef(null), pop = useRef(null);
    React.useLayoutEffect(() => {
      if (!open) return;
      const updatePos = () => {
        const r = wrap.current?.getBoundingClientRect?.();
        if (!r || typeof window === "undefined") return;
        const vw = window.innerWidth || 1200, vh = window.innerHeight || 800;
        if (placement === "side") {
          setCoords({ left: Math.round(r.right + 12) + "px", bottom: Math.max(12, Math.round(vh - r.bottom - 6)) + "px" });
        } else {
          setCoords({ top: Math.round(r.bottom + 8) + "px", right: Math.max(12, Math.round(vw - r.right)) + "px" });
        }
      };
      updatePos();
      try {
        pop.current?.showPopover?.();
      } catch {
      }
      window.addEventListener("resize", updatePos);
      return () => {
        window.removeEventListener("resize", updatePos);
        try {
          if (pop.current?.matches?.(":popover-open")) pop.current.hidePopover();
        } catch {
        }
      };
    }, [open, placement]);
    useEffect(() => {
      if (!open) return;
      const onPointer = (e) => {
        if (wrap.current?.contains(e.target) || pop.current?.contains(e.target)) return;
        setOpen(false);
      };
      const onKey = (e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          setOpen(false);
          btn.current?.focus({ preventScroll: true });
        }
      };
      document.addEventListener("pointerdown", onPointer);
      window.addEventListener("keydown", onKey, true);
      return () => {
        document.removeEventListener("pointerdown", onPointer);
        window.removeEventListener("keydown", onKey, true);
      };
    }, [open]);
    const darkNow = isEffectiveDark(mode);
    const nextMode = darkNow ? "light" : "dark";
    const currentModeText = darkNow ? "深色" : "浅色";
    const nextModeText = darkNow ? "切换为浅色模式" : "切换为深色模式";
    return /* @__PURE__ */ React.createElement("div", { className: "studio-theme-anchor " + (className || ""), ref: wrap, "data-placement": placement }, /* @__PURE__ */ React.createElement("div", { className: "studio-theme-capsule", role: "group", "aria-label": "明暗与主题配色" }, /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "studio-mode-quick",
        "data-quick-mode": nextMode,
        "aria-label": nextModeText + "（当前" + currentModeText + "）",
        title: nextModeText + " · 点击触发圆形转场",
        onClick: (e) => setHostThemeMode(useStore, nextMode, e)
      },
      /* @__PURE__ */ React.createElement(ThemeIcon, { name: darkNow ? "dark" : "light" }),
      !compact && /* @__PURE__ */ React.createElement("span", null, currentModeText)
    ), /* @__PURE__ */ React.createElement(
      "button",
      {
        ref: btn,
        type: "button",
        className: "studio-theme-trigger",
        "aria-expanded": open,
        "aria-haspopup": "dialog",
        "aria-label": "主题色面板，当前" + palette.name,
        title: "选择双色极光主题与明暗材质（当前：" + palette.name + "）",
        onClick: () => setOpen((v) => !v)
      },
      /* @__PURE__ */ React.createElement("i", { className: "studio-theme-dot", "aria-hidden": "true" }),
      !compact && /* @__PURE__ */ React.createElement("span", null, "配色")
    )), open && /* @__PURE__ */ React.createElement(
      "div",
      {
        ref: pop,
        popover: "manual",
        className: "studio-theme-popover",
        style: coords || void 0,
        role: "dialog",
        "aria-label": "外观与主题色"
      },
      /* @__PURE__ */ React.createElement(ThemePanel, { mode, onMode: (next) => setHostThemeMode(useStore, next) })
    ));
  }
  return { ThemePanel, ThemeQuickButton, ThemeIcon };
}

// Preferences.jsx
var tabs = [
  ["display", "外观", "project"],
  ["chat", "本次对话", "collab"],
  ["access", "通知与权限", "settings"],
  ["data", "数据与关于", "library"]
];
var accessLinks = [
  ["notifications", "桌面通知", "任务完成或需要你确认时，选择怎样提醒。"],
  ["shortcuts", "键盘快捷键", "查看组合键，修改常用操作的按键。"],
  ["developer-permissions", "macOS 权限", "查看本机工具需要的系统权限，按需授权。"],
  ["privacy", "隐私与遥测", "管理诊断报告和使用情况数据。"]
];
function createPreferences(React, useStore, Maintenance, Icon) {
  const { useLayoutEffect, useState, useRef } = React;
  const { ThemePanel } = createThemeWidgets(React, useStore);
  return function Preferences({ close, advanced, loadDraft, openLocal, model, mode, canRoute, locked }) {
    const id = React.useId();
    const [section2, select] = useState("display");
    const [narrow, setNarrow] = useState(false);
    const profileLinks = [
      ["teams", "模型与权限", model || "查看本机服务和可用模型。"],
      ["routing", "回答方式与分工", canRoute ? mode === "direct" ? "直接回答。也可以手动要求分工。" : "自动判断。先看建议，确认后才协作。" : locked ? "确认或取消当前分工后可以更改。" : "普通单聊可设置自动判断和复用分工。", !canRoute],
      ["behavior", "回复偏好", "设置本次对话的指令、回复长度和验收命令。"],
      ["memory", "对话记忆", "保存希望助手记住的约定和偏好。"]
    ];
    function move(e, index) {
      const keys = narrow ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"];
      const next = e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : e.key === keys[0] ? (index + tabs.length - 1) % tabs.length : e.key === keys[1] ? (index + 1) % tabs.length : null;
      if (next === null || e.altKey || e.metaKey || e.ctrlKey || e.nativeEvent.isComposing) return;
      e.preventDefault();
      e.stopPropagation();
      select(tabs[next][0]);
      e.currentTarget.parentElement.children[next].focus();
    }
    function link([key3, title, caption, disabled], go) {
      return /* @__PURE__ */ React.createElement(
        "button",
        {
          key: key3,
          "data-setting": key3,
          disabled,
          className: "folio-setting-link",
          onClick: () => go(key3),
          type: "button"
        },
        /* @__PURE__ */ React.createElement("span", null, title, /* @__PURE__ */ React.createElement("small", null, caption)),
        /* @__PURE__ */ React.createElement(Icon, { name: "next" })
      );
    }
    const dialog = useRef(null);
    const [pending, setPending] = useState(false);
    const [problem2, setProblem] = useState("");
    const settings = useStore((state) => state.settings);
    useLayoutEffect(() => {
      const el = dialog.current;
      el.showModal();
      el.querySelector("[role=tab][aria-selected=true]")?.focus({ preventScroll: true });
      const query = window.matchMedia("(max-width: 714px)");
      const update = () => setNarrow(query.matches);
      update();
      query.addEventListener("change", update);
      return () => {
        query.removeEventListener("change", update);
        el.close();
      };
    }, []);
    const appearance = settings?.nativeChatAppearance || {};
    const persist = async (delta) => {
      const state = useStore.getState();
      if (!state.settings || !state.updateSettingsOrThrow) throw Error("设置尚未加载。");
      await state.updateSettingsOrThrow(delta);
    };
    async function save(change) {
      if (pending) return;
      setPending(true);
      setProblem("");
      try {
        await persist(change);
      } catch {
        setProblem("没有保存这项更改，请重试。");
      } finally {
        setPending(false);
      }
    }
    const adjust = (key3, value) => save({ nativeChatAppearance: { ...useStore.getState().settings?.nativeChatAppearance, [key3]: value } });
    const font = appearance.fontSize || 13;
    const hostScope = { target: { kind: "local" }, available: true };
    const panel = (name) => ({ role: "tabpanel", hidden: section2 !== name, id: id + "-" + name, "aria-labelledby": id + "-tab-" + name });
    return /* @__PURE__ */ React.createElement(
      "dialog",
      {
        className: "studio-preferences",
        ref: dialog,
        "aria-labelledby": "studio-settings-title",
        onCancel: (e) => {
          e.preventDefault();
          close();
        },
        onPointerDown: (e) => {
          if (e.target !== dialog.current) return;
          const b = e.currentTarget.getBoundingClientRect();
          if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) close();
        }
      },
      /* @__PURE__ */ React.createElement("div", { className: "studio-settings-heading" }, /* @__PURE__ */ React.createElement("span", { className: "studio-settings-mark", "aria-hidden": "true" }, /* @__PURE__ */ React.createElement(Icon, { name: "settings" })), /* @__PURE__ */ React.createElement("h2", { id: "studio-settings-title" }, "系统设置"), /* @__PURE__ */ React.createElement("button", { type: "button", "aria-label": "关闭系统设置", onClick: close }, /* @__PURE__ */ React.createElement("svg", { width: "17", height: "17", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: "1.8", strokeLinecap: "round", "aria-hidden": "true" }, /* @__PURE__ */ React.createElement("path", { d: "M6 6l12 12M6 18 18 6" })))),
      /* @__PURE__ */ React.createElement("div", { className: "folio-pref-body" }, /* @__PURE__ */ React.createElement("div", { className: "folio-pref-tabs", role: "tablist", "aria-label": "设置分类", "aria-orientation": narrow ? "horizontal" : "vertical" }, tabs.map(([key3, title, icon], i) => /* @__PURE__ */ React.createElement(
        "button",
        {
          key: key3,
          type: "button",
          role: "tab",
          id: id + "-tab-" + key3,
          "aria-controls": id + "-" + key3,
          "aria-selected": section2 === key3,
          tabIndex: section2 === key3 ? 0 : -1,
          onClick: () => select(key3),
          onKeyDown: (e) => move(e, i)
        },
        /* @__PURE__ */ React.createElement(Icon, { name: icon }),
        title
      ))), /* @__PURE__ */ React.createElement("div", { className: "studio-settings-content scrollbar-sleek", ...panel("display") }, /* @__PURE__ */ React.createElement(ThemePanel, { mode: settings?.theme || "system", onMode: (value) => save({ theme: value }), disabled: !settings || pending }), /* @__PURE__ */ React.createElement("fieldset", { disabled: !settings || pending }, /* @__PURE__ */ React.createElement("legend", null, "阅读与布局"), /* @__PURE__ */ React.createElement("label", { className: "studio-pref" }, "应用主题", /* @__PURE__ */ React.createElement("select", { value: settings?.theme || "system", onChange: (e) => save({ theme: e.target.value }) }, /* @__PURE__ */ React.createElement("option", { value: "system" }, "跟随系统"), /* @__PURE__ */ React.createElement("option", { value: "light" }, "浅色"), /* @__PURE__ */ React.createElement("option", { value: "dark" }, "深色"))), /* @__PURE__ */ React.createElement("label", { className: "studio-pref" }, /* @__PURE__ */ React.createElement("span", null, "聊天字号", appearance.matchTerminalInterface && /* @__PURE__ */ React.createElement("small", null, "当前跟随终端外观")), /* @__PURE__ */ React.createElement("select", { value: font, disabled: !!appearance.matchTerminalInterface, onChange: (e) => adjust("fontSize", Number(e.target.value)) }, Array.from({ length: 17 }, (_, n) => n + 12).map((n) => /* @__PURE__ */ React.createElement("option", { key: n, value: n }, n, n === 13 ? " · 默认" : n === 15 ? " · 舒适" : n === 18 ? " · 大字" : "")))), /* @__PURE__ */ React.createElement("label", { className: "studio-pref" }, "对话宽度", /* @__PURE__ */ React.createElement("select", { value: appearance.width || "comfortable", onChange: (e) => adjust("width", e.target.value) }, /* @__PURE__ */ React.createElement("option", { value: "comfortable" }, "标准"), /* @__PURE__ */ React.createElement("option", { value: "wide" }, "加宽"), /* @__PURE__ */ React.createElement("option", { value: "full" }, "填满窗口")))), problem2 && /* @__PURE__ */ React.createElement("p", { role: "alert" }, problem2), /* @__PURE__ */ React.createElement(Maintenance, { settings, updateSettings: persist, hostScope, part: "display" }), link(["appearance", "更多外观设置", "界面语言、字体和窗口样式。"], advanced)), /* @__PURE__ */ React.createElement("div", { className: "studio-settings-content scrollbar-sleek", ...panel("chat") }, /* @__PURE__ */ React.createElement("h3", null, "仅对当前聊天生效"), profileLinks.map((row) => link(row, openLocal))), /* @__PURE__ */ React.createElement("div", { className: "studio-settings-content scrollbar-sleek", ...panel("access") }, /* @__PURE__ */ React.createElement("h3", null, "系统提醒与隐私"), accessLinks.map((row) => link(row, advanced))), /* @__PURE__ */ React.createElement("div", { className: "studio-settings-content scrollbar-sleek", ...panel("data") }, /* @__PURE__ */ React.createElement(Maintenance, { settings, updateSettings: persist, hostScope, part: "data", loadDraft }))),
      /* @__PURE__ */ React.createElement("div", { className: "studio-settings-footer" }, /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => advanced() }, "完整设置…"), /* @__PURE__ */ React.createElement("button", { type: "button", className: "studio-done", onClick: close }, "完成"))
    );
  };
}

// Assistant.jsx
var slot;
function createStudioSlot(React) {
  slot ??= React.createContext(null);
  return function StudioSlot() {
    return React.useContext(slot);
  };
}
var menuGroups = [
  { id: "tools", title: "工具", note: "生成文件、比价、整理资料", rows: [
    ["文稿", "生成文稿", "确认后新建 Word 文档", "/文稿 ", "docx 报告 周报 写作"],
    ["表格", "生成表格", "确认后新建 Excel 表格", "/表格 ", "xlsx 电子表格 数据表"],
    ["纪要", "会议纪要", "提取决定与待办，可导出 Word", "/纪要 ", "会议记录 会议总结"],
    ["比价", "报价对比", "核对报价、运费和额外费用", "/比价 ", "比较价格 供应商 差价 隐藏费用"],
    ["清单", "文件清单", "确认后导出 Excel 文件清单", "/清单 ", "目录 文件列表"],
    ["复核", "复核资料", "对照附件检查遗漏与矛盾", "/复核 ", "核对 校对"]
  ] },
  { id: "writing", title: "输入辅助", rows: [
    ["notes", "随手整理", "从一段文字中挑出待办，本机识别", null, "行动项 购物清单 待办提取"],
    ["proof", "发前核对", "用本机规则检查数字、日期和承诺", null, "承诺 核查 金额 检查草稿 对照原文"],
    ["aside", "临时提问", "单独询问本机模型，可带回答复", null, "插问 旁聊 /btw /side"],
    ["drafts", "草稿箱", "暂存或恢复当前聊天的文字", null, "草稿 暂存 ⌘S"]
  ] },
  { id: "collab", title: "协作与流程", note: "分步复核、请教助手、工作流", rows: [
    ["together", "分工协作", "按需求预览分工，或使用已保存的团队", null, "分工 小组协作 修订稿 检查一份草稿 审校 编辑 一起写周报 智能分工 角色"],
    ["协作", "分步复核", "本轮依次梳理、对照、成稿。单聊用同一本机模型", "/协作 ", "多人"],
    ["请教", "请教助手", "用 @ 指定助手，只在本轮回答", "/请教 ", "bot agent"],
    ["会诊", "专家会诊", "单聊时按需咨询专家，可只读当前项目", "/会诊 "],
    ["steps", "工作流", "编辑步骤、套用模板或重做其中一步", null, "SOP /工作流 /重跑"],
    ["newbot", "新建助手（Bot）", "创建独立本机机器人助手，用于多角色协作或单独对话", null, "新建机器人 新建bot 创建机器人 创建助手 bot agent 多bot 助手"],
    ["crew", "自定义团队", "反复按固定职责分工时使用，持续到切回单聊", null, "编辑成员 编队 智能体 分工 圆桌 讨论 点名 独立作答 辩论 自治 本机小组"]
  ] },
  { id: "library", title: "资料与检索", note: "查原文、检索资料库、管理索引", rows: [
    ["出处", "查看出处", "用 @ 选择一份文件，输入关键词定位原文", "/出处 "],
    ["检索", "检索资料", "在已建立的本机索引里搜索关键词", "/检索 "],
    ["索引", "建立索引", "确认后读取项目资料，建立本地搜索索引", "/索引"],
    ["清除索引", "清除索引", "确认后移除项目索引，保留源文件", "/清除索引"]
  ] },
  { id: "project", title: "项目与电脑", note: "审阅代码、修改文件、操作 Mac", rows: [
    ["snapshot", "分析窗口", "选择一个窗口，识别文字后填入草稿", null, "窗口快照 窗口取字"],
    ["read", "只读分析", "读取当前项目，分析问题，不修改文件", "/read "],
    ["审阅", "审阅代码", "单聊时只读检查当前 Git 分支", "/审阅 "],
    ["write", "修改项目", "确认后允许本轮修改文件，命令单独审批", "/write "],
    ["验收", "修改并验收", "获准后修改项目，运行检查并保留检查点", "/验收 "],
    ["arena", "Git 多方案", "在独立工作树中比较方案，另行确认合入", null, "/竞技场 /方案 /采纳 分支"],
    ["mac", "操作 Mac", "先申请查看指定窗口，操作控件时再次确认", "/mac "]
  ] },
  { id: "changes", title: "改动记录", note: "查看检查点、对照和恢复文件", rows: [
    ["检查点", "查看改动", "查看本聊天记录的文件改动与恢复状态", "/检查点"],
    ["对照", "对照文件", "输入相对路径，比较文件与检查点的差异", "/对照 "],
    ["恢复检查点", "恢复文件", "确认后恢复未冲突的文件，请先查看改动", "/恢复检查点", "回滚 撤销 还原"]
  ] },
  { id: "settings", title: "对话设置", note: "对话偏好、设备和系统维护", rows: [
    ["memory", "记忆", "保存本次对话的约定与偏好"],
    ["behavior", "回复偏好", "设置本聊天的指令、回复长度和验收命令"],
    ["quick", "窗口与快捷键", "窗口置顶、快捷唤起、取词和截图识字", null, "OCR 划词 Safari 网页正文"],
    ["devices", "设备共享", "管理局域网访问、配对码和设备授权", null, "iPhone Apple Watch 手机 手表"],
    ["system", "系统设置", "启动方式、文件侧栏、旧记录迁移和本机诊断", null, "历史记录 导入 旧版 维护 终端 聊天界面"],
    ["service", "扩展与服务", "查看当前聊天的工具、命令规则和状态"]
  ] },
  { id: "service", title: "扩展与服务", note: "查看当前会话可以使用的功能", rows: [
    ["诊断", "会话信息", "查看本轮模型、团队、历史轮数及服务数量", "/诊断", "会话诊断 会话状态"],
    ["扩展", "本机扩展", "列出本项目已发现的技能、规则和扩展", "/扩展"],
    ["服务", "MCP 服务", "列出接入的服务，连接或调用时需确认", "/服务"],
    ["规则", "命令规则", "查看项目中的命令规则和审批方式", "/规则"],
    ["帮助", "使用帮助", "查看常用说法、全部命令和使用示例", "/帮助"]
  ] },
  { id: "primary", title: "当前聊天", rows: [
    ["guide", "使用指南", "按任务看操作步骤，直接打开工具或填入示例", null, "怎么用 如何使用 教程 新手 帮助"],
    ["teams", "模型与权限", "切换本机模型、内存自动调节和项目只读模式", null, "agent bot 单聊 只读 模式 本机自动 自动选模型"],
    ["gallery", "常用模板", "试填、置顶和保存个人模板", null, "提示词 写作 范例 填空"],
    ["tasks", "待办", "管理待办，查看工作流进度或从断点继续", null, "/进度 /继续 断点 续做 恢复任务"]
  ] }
];
function searchTools(value) {
  const words = value.toLowerCase().trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return menuGroups.flatMap((group) => group.rows.filter((row) => words.every((word) => (group.title + " " + row.join(" ")).toLowerCase().includes(word))).map((row) => ({ row, group: group.title })));
}
var menuById = Object.fromEntries(menuGroups.map((g) => [g.id, g]));
var actionById = Object.fromEntries(menuGroups.flatMap((group) => group.rows.map((row) => [row[0], row])));
function sameLocalChat(origin, next, sessionId) {
  return !!sessionId && origin?.sessionId === sessionId && next?.sessionId === sessionId && origin.worktreeId === next.worktreeId && origin.runtime === "local" && next.runtime === "local" && !origin.runtimeEnvironmentId && !next.runtimeEnvironmentId;
}
var labels = { routing: "回答方式", draftChoice: "处理当前草稿", weekly: "预览周报分工", ...Object.fromEntries(menuGroups.map((g) => [g.id, g.title])), ...Object.fromEntries(Object.values(actionById).map((row) => [row[0], row[1]])) };
function createLocalActions(React, loadBotDialog, useBots, callRuntimeRpc, useStore) {
  const { useState, useEffect, useRef, useLayoutEffect } = React;
  const getStore = useStore.getState;
  const Preferences = createPreferences(React, useStore, createStudioSettings(React, useStore), Icon);
  const api = window.studio;
  createStudioSlot(React);
  const useDraftTools = createDraftTools(React);
  const { useProposal, Proposal } = createProposal(React);
  const { useChatMemory } = createChatMemoryTools(React);
  const { Progress, Display, Changes } = createPanels(React);
  const { Shortcuts, Actions, Recipes, Proof, Guide, PromptHint, Collaboration } = createDesk(React);
  const errorText2 = (e) => String(e?.message || e).replace(/^Error invoking remote method .*?: Error: /, "");
  function ProjectPosition({ tree, sessionId }) {
    const title = useStore((s) => {
      if (!tree || tree !== s.activeWorktreeId || s.activeWorkspaceExecutionHostId !== "local" || tree.startsWith("folder:") || tree.startsWith("person:") || s.activeView !== "terminal") return "";
      return projectLabel(s, tree);
    });
    if (!title) return null;
    function locate() {
      const s = getStore();
      if (s.activeView !== "terminal" || s.activeWorktreeId !== tree || !sessionId || s.getActiveTab(tree)?.entityId !== sessionId) return;
      if (window.dispatchEvent(new CustomEvent("studio-open-directory", { cancelable: true, detail: { sessionId } })))
        s.openModal("worktree-palette");
    }
    return /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "pw-position",
        title: "当前项目为「" + title + "」，点击切换或添加项目",
        onClick: locate
      },
      /* @__PURE__ */ React.createElement(Icon, { name: "folder" }),
      /* @__PURE__ */ React.createElement("strong", null, title),
      /* @__PURE__ */ React.createElement("span", null, "切换项目"),
      /* @__PURE__ */ React.createElement(Icon, { name: "next" })
    );
  }
  const paths = {
    gallery: "M3 4h7v16H3zM14 4h7v7h-7zM14 15h7v5h-7z",
    notes: "M10 6h11M10 12h11M10 18h11M2 6l1.8 1.8L7 4m-5 8 1.8 1.8L7 10M3 18h2",
    proof: "M5 4h11l3 3v13H5zM14 4v5h5M8 14l3 3 5-6",
    aside: "M4 4h16v12H9l-5 4V4zm5.5 4a2.5 2.5 0 1 1 4 2l-1.5 1m0 2v.1",
    drafts: "M4 3h12l4 4v14H4zM14 3v6h6M8 13h8M8 17h5",
    文稿: "M5 3h10l4 4v14H5zM14 3v6h5M9 13h6M9 17h4",
    表格: "M3 4h18v16H3zM3 10h18M3 15h18M10 10v10",
    纪要: "M8 5H5v16h14V5h-3M8 3h8v4H8zM9 12h6M9 16h5",
    比价: "M4 4v16h17M8 15v-4m5 4V6m5 9V9",
    清单: "M3 6h7l2 2h9v11H3zM8 12h8M8 15h6",
    复核: "M16 9a6 6 0 1 1-12 0 6 6 0 0 1 12 0ZM15 14l6 6M7.5 9l2 2 3-4",
    settings: "M3 7h5m4 0h9M3 17h10m4 0h4M8 4h4v6H8zM13 14h4v6h-4z",
    next: "m9 5 7 7-7 7",
    search: "M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5",
    collab: "M3 4h13v10H8l-4 4v-4H3zM19 8h2v12l-3-3h-7",
    folder: "M3 6h6l2 2h10v11H3zM4 3h6l2 2h8",
    project: "M3 4h18v13H3zM8 21h8m-4-4v4M7 9l-2 2 2 2m10-4 2 2-2 2",
    changes: "M4 10a8 8 0 1 1 2 8M4 4v6h6m2-3v5l4 2",
    library: "M4 4h4v16H4zM11 4v16M14 5l4-1 4 15-4 1z",
    tools: "M4 5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2ZM8 10l2.6 2.2L8 14.5M12.5 15H16",
    routing: "M4 6h8m4 0h4M4 18h4m4 0h8M16 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0M12 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0",
    plus: "M5 12h14M12 5v14",
    close: "m6 6 12 12M6 18 18 6",
    back: "m14 5-7 7 7 7",
    newbot: "M12 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M4 20v-2c0-2.5 3-4.5 7-4.5M18 14v6M15 17h6",
    together: "M16 20v-2c0-3-2-5-7-5s-7 2-7 5v2M9 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 1 0 0 7M17 4q5 3 0 6M18 14q4 1 4 6",
    teams: "M12 2 2 7l10 5 10-5-10-5ZM2 12l10 5 10-5M2 17l10 5 10-5",
    memory: "M5 4h14v16H5zM10 8h5M10 12h5M3 8h3M3 13h3M3 17h3",
    tasks: "M4 4h16v16H4zM8 12l3 3 5-6",
    steps: "M3 4h7v6H3zM14 14h7v6h-7zM10 7h7v7",
    more: "M5 12h.4M12 12h.4M19 12h.4"
  };
  function Icon({ name }) {
    return /* @__PURE__ */ React.createElement("svg", { "aria-hidden": "true", width: "15", height: "15", viewBox: "0 0 24 24", stroke: "currentColor", strokeWidth: name === "more" ? 3 : 1.75, strokeLinecap: "round", strokeLinejoin: "round", fill: "none" }, /* @__PURE__ */ React.createElement("path", { d: paths[name] }));
  }
  const useDeviceRelay = createDeviceRelay(React);
  const Teams = createTeams(React, { useBots, api, callRuntimeRpc, Icon, errorText: errorText2 });
  function Devices({ status, command, chatTitle, canShare, onChat }) {
    const [confirm, setConfirm] = useState(false);
    const active = status.phase === "on", changing = !["on", "off"].includes(status.phase) || status.revoking;
    return /* @__PURE__ */ React.createElement("section", { className: "studio-view" }, /* @__PURE__ */ React.createElement("div", { className: "studio-log" }, /* @__PURE__ */ React.createElement("div", { className: "studio-inline" }, /* @__PURE__ */ React.createElement("h3", null, "iPhone 与 Apple Watch"), /* @__PURE__ */ React.createElement("span", { className: "studio-grow" }), /* @__PURE__ */ React.createElement("small", null, status.count == null ? "无法读取配对" : "已配对 " + status.count + " 台")), /* @__PURE__ */ React.createElement("p", { className: "studio-note" }, "只共享这段会话最近 24 轮问答。已配对设备可发送消息和停止设备任务。设备发起的对话不会调用项目工具。"), /* @__PURE__ */ React.createElement("div", { className: "studio-team" }, /* @__PURE__ */ React.createElement("span", null, chatTitle || "尚未完成对话"), /* @__PURE__ */ React.createElement("p", { className: "studio-note" }, "离开当前聊天会停止共享，授权保留在本会话。再次开启后，已配对设备可重新连接。"), /* @__PURE__ */ React.createElement("div", { className: "studio-inline" }, !chatTitle ? /* @__PURE__ */ React.createElement("button", { className: "studio-outline", onClick: onChat }, "先开始对话") : /* @__PURE__ */ React.createElement(
      "button",
      {
        className: active ? "studio-outline" : "studio-solid",
        disabled: changing || !active && !canShare,
        onClick: () => command(active ? "stop" : "start")
      },
      changing ? "正在处理…" : active ? "停止共享" : "开启局域网共享"
    ), active && /* @__PURE__ */ React.createElement("button", { disabled: changing, onClick: () => command("refresh") }, "刷新配对码")), status.phase === "off" && chatTitle && !canShare && /* @__PURE__ */ React.createElement("small", null, "请等本机模型连通且任务完成后再开启。"), status.problem && /* @__PURE__ */ React.createElement("p", { role: "alert" }, status.problem)), active && status.addresses?.length > 1 && /* @__PURE__ */ React.createElement("label", null, "Mac 地址", /* @__PURE__ */ React.createElement("select", { value: status.address, onChange: (e) => command("address", e.target.value) }, status.addresses.map((a) => /* @__PURE__ */ React.createElement("option", { key: a }, a)))), active && status.qr && /* @__PURE__ */ React.createElement("div", { className: "studio-pair" }, /* @__PURE__ */ React.createElement("img", { width: "208", height: "208", src: status.qr, alt: "本次设备配对二维码" }), /* @__PURE__ */ React.createElement("strong", null, "用 iPhone 相机扫码"), /* @__PURE__ */ React.createElement("p", { className: "studio-note" }, "二维码仅限一次，5 分钟内有效。请勿转发。")), status.notice && /* @__PURE__ */ React.createElement("p", { role: "status" }, status.notice), status.count !== 0 && (confirm ? /* @__PURE__ */ React.createElement("div", { className: "studio-verify" }, /* @__PURE__ */ React.createElement("p", null, "撤销本会话的全部配对？设备需要重新扫码。"), /* @__PURE__ */ React.createElement("div", { className: "studio-inline" }, /* @__PURE__ */ React.createElement("button", { onClick: () => setConfirm(false) }, "取消"), /* @__PURE__ */ React.createElement("button", { disabled: changing, onClick: () => {
      setConfirm(false);
      command("revoke");
    } }, "确认撤销"))) : /* @__PURE__ */ React.createElement("button", { disabled: changing, onClick: () => setConfirm(true) }, "撤销本会话的全部配对"))));
  }
  const defaultSteps = ["分析目标、约束和需要的证据", "提出方案并逐项核对", "总结结果和未解决的问题"];
  function Steps({ value, setValue, settings, draft }) {
    const rows = value.split("\n");
    const set = (items) => setValue(items.join("\n"));
    const move = (from, to) => {
      const items = rows.slice();
      items.splice(to, 0, ...items.splice(from, 1));
      set(items);
    };
    const saved = settings.steps.length ? settings.steps : defaultSteps;
    const changed = saved.join("\n") !== value;
    return /* @__PURE__ */ React.createElement("div", { className: "local-steps" }, rows.map((step, i) => /* @__PURE__ */ React.createElement("div", { className: "local-step", key: i }, /* @__PURE__ */ React.createElement("div", { className: "studio-inline" }, /* @__PURE__ */ React.createElement("strong", null, "第 ", i + 1, " 步"), /* @__PURE__ */ React.createElement("span", { className: "studio-grow" }), /* @__PURE__ */ React.createElement("button", { type: "button", disabled: i === 0, onClick: () => move(i, i - 1), "aria-label": "上移第 " + (i + 1) + " 步" }, "上移"), /* @__PURE__ */ React.createElement("button", { type: "button", disabled: i === rows.length - 1, onClick: () => move(i, i + 1), "aria-label": "下移第 " + (i + 1) + " 步" }, "下移"), /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        disabled: changed || !step.trim(),
        title: changed ? "请先保存步骤" : "引用上次任务，仅重做这一步",
        onClick: () => draft("/重跑 " + (i + 1) + " "),
        "aria-label": "重跑第 " + (i + 1) + " 步"
      },
      "重跑"
    ), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => set(rows.filter((_, n) => n !== i)), "aria-label": "移除第 " + (i + 1) + " 步" }, /* @__PURE__ */ React.createElement(Icon, { name: "close" }))), /* @__PURE__ */ React.createElement(
      "input",
      {
        "aria-label": "第 " + (i + 1) + " 步内容",
        placeholder: "写下这一步要做的事",
        value: step,
        maxLength: 1200,
        onPaste: (e) => {
          const text = e.clipboardData.getData("text");
          if (!text.includes("\n")) return;
          e.preventDefault();
          const parts2 = text.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
          set([...rows.slice(0, i), ...parts2, ...rows.slice(i + 1)]);
        },
        onChange: (e) => set(rows.map((s, n) => n === i ? e.target.value : s))
      }
    ))), /* @__PURE__ */ React.createElement("div", { className: "studio-inline" }, /* @__PURE__ */ React.createElement("button", { type: "button", disabled: rows.length >= 8, onClick: () => set([...rows, ""]) }, "＋ 添加步骤"), /* @__PURE__ */ React.createElement("span", { className: "studio-grow" }), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => set(defaultSteps) }, "恢复默认")), /* @__PURE__ */ React.createElement("p", { className: "studio-note" }, "最多 8 步。保存后可单独重跑一步，沿用上次任务，附件需重新引用。"));
  }
  function Editor({ kind, settings, change, draft, workflows, updateTemplates, undo, launch }) {
    const [title, setTitle] = useState(""), [selection, setSelection] = useState(""), [removing, setRemoving] = useState(false);
    async function modify(data) {
      if (saving) return;
      setSaving(true);
      try {
        await updateTemplates(data);
        setTitle("");
        setSelection("");
        setRemoving(false);
        setError("");
      } catch (e) {
        setError(errorText2(e));
      } finally {
        setSaving(false);
      }
    }
    const [value, setValue] = useState(() => kind === "steps" ? (settings.steps.length ? settings.steps : defaultSteps).join("\n") : kind === "memory" ? settings.notes : kind === "behavior" ? settings.instruction : "");
    const [limit3, setLimit] = useState(settings.limit), [quality, setQuality] = useState(settings.quality);
    const [saving, setSaving] = useState(false), [error, setError] = useState("");
    const save = async (data) => {
      if (saving) return;
      setSaving(true);
      try {
        await change(data);
        setError("");
        if (data.type === "task") setValue((previous) => previous === data.title ? "" : previous);
      } catch (err) {
        setError(errorText2(err));
      } finally {
        setSaving(false);
      }
    };
    if (kind === "tasks") return /* @__PURE__ */ React.createElement("div", { className: "studio-log" }, undo && /* @__PURE__ */ React.createElement("div", { className: "studio-inline sd-undo", role: "status" }, /* @__PURE__ */ React.createElement("strong", null, "已添加 ", undo.count, " 项待办"), /* @__PURE__ */ React.createElement("span", { className: "studio-grow" }), /* @__PURE__ */ React.createElement("button", { type: "button", disabled: saving, onClick: () => save({ type: "undoBatch" }) }, "撤销添加")), /* @__PURE__ */ React.createElement("div", { className: "studio-inline" }, /* @__PURE__ */ React.createElement("h3", null, "我的待办"), /* @__PURE__ */ React.createElement("span", { className: "studio-grow" }), /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        onClick: () => launch("notes"),
        disabled: saving || !!value,
        title: value ? "请先添加这条待办" : "从一段文字中提取待办"
      },
      /* @__PURE__ */ React.createElement(Icon, { name: "notes" }),
      "从文字提取"
    )), [...settings.tasks].sort((a, b) => Number(a.done) - Number(b.done)).map((t) => /* @__PURE__ */ React.createElement("div", { key: t.id, className: "studio-inline" }, /* @__PURE__ */ React.createElement("input", { type: "checkbox", "aria-label": "完成 " + t.title, disabled: saving, checked: t.done, onChange: () => save({ type: "toggle", id: t.id }) }), /* @__PURE__ */ React.createElement("button", { className: "studio-task", style: { textDecoration: t.done ? "line-through" : void 0 }, onClick: () => draft(t.title) }, t.title), /* @__PURE__ */ React.createElement("button", { disabled: saving, onClick: () => save({ type: "remove", id: t.id }), "aria-label": "删除 " + t.title }, /* @__PURE__ */ React.createElement(Icon, { name: "close" })))), /* @__PURE__ */ React.createElement("form", { className: "studio-inline", onSubmit: (e) => {
      e.preventDefault();
      save({ type: "task", title: value });
    } }, /* @__PURE__ */ React.createElement("input", { autoFocus: true, value, maxLength: 360, "aria-label": "待办内容", placeholder: "添加待办", onChange: (e) => setValue(e.target.value) }), /* @__PURE__ */ React.createElement("button", { className: "studio-solid", disabled: saving || !value.trim() }, "添加")), /* @__PURE__ */ React.createElement("small", null, "未完成项会随本次对话发给本机模型。点文字可填入草稿。"), error && /* @__PURE__ */ React.createElement("p", { role: "alert" }, error));
    return /* @__PURE__ */ React.createElement("form", { className: "studio-log", onSubmit: (e) => {
      e.preventDefault();
      save({ type: kind, notes: value, steps: value.split("\n").map((s) => s.trim()).filter(Boolean), instruction: value, limit: limit3, quality });
    } }, kind === "steps" && workflows?.length > 0 && /* @__PURE__ */ React.createElement("div", { className: "studio-inline" }, /* @__PURE__ */ React.createElement("select", { "aria-label": "使用工作流模板", value: selection, onChange: (e) => {
      const id = e.target.value;
      setSelection(id);
      setRemoving(false);
      setValue((workflows.find((w) => w.id === id)?.steps || (settings.steps.length ? settings.steps : defaultSteps)).join("\n"));
    } }, /* @__PURE__ */ React.createElement("option", { value: "" }, "当前聊天的步骤"), workflows.map((w) => /* @__PURE__ */ React.createElement("option", { key: w.id, value: w.id }, w.name))), selection && /* @__PURE__ */ React.createElement("button", { type: "button", disabled: saving, onClick: () => removing ? modify({ remove: selection }) : setRemoving(true) }, removing ? "确认移除" : "移除模板")), kind === "steps" ? /* @__PURE__ */ React.createElement(Steps, { value, setValue, settings, draft }) : /* @__PURE__ */ React.createElement("label", null, kind === "memory" ? "本次聊天的长期记忆" : "本次聊天的补充指令", /* @__PURE__ */ React.createElement(
      "textarea",
      {
        rows: 5,
        maxLength: kind === "memory" ? 5e3 : 4e3,
        autoFocus: true,
        value,
        onChange: (e) => setValue(e.target.value),
        placeholder: kind === "memory" ? "记下项目约定或偏好" : "例如，使用中文，先给结论"
      }
    )), kind === "steps" && /* @__PURE__ */ React.createElement("div", { className: "studio-inline" }, /* @__PURE__ */ React.createElement("input", { "aria-label": "工作流模板名称", placeholder: "模板名称，可留空", maxLength: 40, value: title, onChange: (e) => setTitle(e.target.value) }), /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        disabled: !title.trim() || !value.trim() || saving,
        onClick: () => modify({ name: title, steps: value.split("\n").map((s) => s.trim()).filter(Boolean) })
      },
      "另存为模板"
    )), kind === "behavior" && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("label", null, "输出上限", /* @__PURE__ */ React.createElement("select", { value: limit3, onChange: (e) => setLimit(Number(e.target.value)) }, [1024, 2048, 4096, 8192, 16384].map((n) => /* @__PURE__ */ React.createElement("option", { value: n, key: n }, n, " tokens")))), /* @__PURE__ */ React.createElement("label", null, "验收命令", /* @__PURE__ */ React.createElement("input", { value: quality, placeholder: "留空自动检测", maxLength: 320, onChange: (e) => setQuality(e.target.value) }))), /* @__PURE__ */ React.createElement("p", { className: "studio-note" }, kind === "steps" ? "直接说“按工作流整理资料”，也可以在上方填入指令。加上“生成 Excel”或“生成 Word”，可在复核后预览并确认保存。" : "仅在当前对话生效，保存后从下一轮开始使用。"), error && /* @__PURE__ */ React.createElement("p", { role: "alert" }, error), /* @__PURE__ */ React.createElement("div", { className: "studio-inline" }, /* @__PURE__ */ React.createElement("span", { className: "studio-grow" }), /* @__PURE__ */ React.createElement("button", { disabled: saving, className: "studio-solid" }, "保存")));
  }
  function ToolList({ simple, taskCount, page, draft, open, query, setQuery, systemSettings, draftCount, asideBusy, launch, createBot }) {
    const [preview, setPreview] = useState(null);
    const results = page === "tools" ? searchTools(query) : [];
    const searching = page === "tools" && !!query.trim();
    function moveFocus(e) {
      if (e.nativeEvent.isComposing || e.keyCode === 229 || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
      const items = Array.from(e.currentTarget.querySelectorAll("input[type=search],button:not(:disabled)"));
      const index = items.indexOf(e.target);
      if (index < 0 || items.length < 2) return;
      e.preventDefault();
      const next = items[(index + (e.key === "ArrowUp" ? -1 : 1) + items.length) % items.length];
      next.focus({ preventScroll: true });
      next.scrollIntoView({ block: "nearest" });
    }
    function renderRow(row, group) {
      const [id, name, description, command] = row;
      const handle = () => command ? draft(command) : id === "system" ? systemSettings() : id === "newbot" ? createBot({ name: "", role: "", model: "auto" }) : ["gallery", "notes", "proof", "guide", "together"].includes(id) ? launch(id) : open(id);
      return /* @__PURE__ */ React.createElement(
        "button",
        {
          key: id,
          type: "button",
          className: "studio-entry",
          "data-entry": id,
          onClick: handle,
          onFocus: () => setPreview(row),
          onMouseEnter: () => setPreview(row),
          onMouseLeave: () => setPreview(null),
          onBlur: () => setPreview(null),
          title: description + (command ? " · 点此填入聊天框，确认后手动发送" : "")
        },
        paths[id] && page !== "settings" && /* @__PURE__ */ React.createElement(Icon, { name: id }),
        /* @__PURE__ */ React.createElement("span", { className: "studio-entry-content" }, /* @__PURE__ */ React.createElement("span", { className: "studio-entry-heading" }, name, id === "drafts" && draftCount > 0 && /* @__PURE__ */ React.createElement("small", null, draftCount), id === "aside" && asideBusy && /* @__PURE__ */ React.createElement("small", null, "回答中"), group && /* @__PURE__ */ React.createElement("small", null, group)), /* @__PURE__ */ React.createElement("span", { className: "studio-explanation" }, description)),
        !command && /* @__PURE__ */ React.createElement(Icon, { name: "next" })
      );
    }
    return /* @__PURE__ */ React.createElement("div", { className: "studio-log local-library", onKeyDown: moveFocus }, page === "tools" && /* @__PURE__ */ React.createElement("div", { className: "sd-search-bar" }, /* @__PURE__ */ React.createElement("div", { className: "studio-search" }, /* @__PURE__ */ React.createElement(Icon, { name: "search" }), /* @__PURE__ */ React.createElement(
      "input",
      {
        autoFocus: true,
        type: "search",
        "aria-label": "搜索全部功能",
        placeholder: "搜索名称、用途或 / 指令",
        value: query,
        onChange: (e) => setQuery(e.target.value),
        onKeyDown: (e) => {
          if (e.nativeEvent.isComposing || e.keyCode === 229) return;
          if (e.key === "Enter" && searching && results.length >= 1) {
            e.preventDefault();
            e.currentTarget.closest(".local-library").querySelector("button[data-entry]")?.click();
          }
          if (e.key === "Escape" && query) {
            e.preventDefault();
            setQuery("");
          }
        }
      }
    )), !searching && /* @__PURE__ */ React.createElement("button", { type: "button", "data-entry": "gallery", onClick: () => launch("gallery") }, /* @__PURE__ */ React.createElement(Icon, { name: "gallery" }), "常用模板")), searching ? /* @__PURE__ */ React.createElement("div", { "aria-live": "polite" }, !results.length && /* @__PURE__ */ React.createElement("p", { className: "studio-note" }, "没有匹配的功能。试试「费用」「模型」或「文件」。"), results.map(({ row, group }) => renderRow(row, group))) : /* @__PURE__ */ React.createElement(React.Fragment, null, page === "tools" && simple && /* @__PURE__ */ React.createElement("div", { className: "sp-tool-nav" }, ["teams", "tasks", "settings"].map((id, i) => /* @__PURE__ */ React.createElement("button", { key: id, type: "button", "data-entry": id, onClick: () => open(id) }, /* @__PURE__ */ React.createElement(Icon, { name: id }), ["模型与权限", taskCount ? "待办 " + taskCount : "待办", "对话设置"][i]))), page === "tools" && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("p", { className: "studio-group-label" }, "输入与核对"), /* @__PURE__ */ React.createElement("div", { className: "studio-favorites studio-writing" }, menuById.writing.rows.map((row) => renderRow(row))), /* @__PURE__ */ React.createElement("p", { className: "studio-group-label" }, "文稿、表格与比价")), /* @__PURE__ */ React.createElement("div", { className: page === "tools" ? "studio-favorites" : "studio-list" }, menuById[page].rows.map((row) => renderRow(row))), page === "tools" && /* @__PURE__ */ React.createElement("nav", { "aria-label": "其他工具", className: "studio-categories" }, ["collab", "library", "project", "changes"].map((id) => /* @__PURE__ */ React.createElement("button", { key: id, "data-group": id, onClick: () => open(id) }, /* @__PURE__ */ React.createElement(Icon, { name: id }), /* @__PURE__ */ React.createElement("strong", null, labels[id]), /* @__PURE__ */ React.createElement("small", null, menuById[id].note), /* @__PURE__ */ React.createElement(Icon, { name: "next" }))))), page === "tools" && /* @__PURE__ */ React.createElement("p", { className: "studio-note studio-caption" }, preview ? preview[2] + (preview[3] ? " · 点击填入，手动发送" : "") : "⌥⌘L 搜索工具　·　⌘S 暂存草稿"));
  }
  function NativeActions({ pane, transport, composerRef, controls, messages, children }) {
    const rawBots = useBots ? useBots() : [];
    const localBots = React.useMemo(() => (Array.isArray(rawBots) ? rawBots : []).filter((b) => b?.hostId === "local" && !b.paused), [rawBots]);
    const [query, setQuery] = useState(""), [trail, setTrail] = useState([]);
    const [notice, setNotice] = useState("");
    const [direction, setDirection] = useState(null);
    const [hiddenLength, hideLength] = useState(null);
    const [hiddenFact, hideFact] = useState(null);
    const [preferences, setPreferences] = useState(false);
    const [desk, setDesk] = useState(null), [shelf, setShelf] = useState(null), [undo, setUndo] = useState(null);
    const materials = useRef(null);
    const inCollaboration = ["together", "review", "weekly"].includes(desk) || desk?.type === "personalize";
    useLayoutEffect(() => {
      if (!inCollaboration) materials.current = null;
    }, [inCollaboration]);
    useEffect(() => {
      if (!notice) return;
      const timer = setTimeout(() => setNotice(""), 3600);
      return () => clearTimeout(timer);
    }, [notice]);
    const [ctx, setCtx] = useState(null), [error, setError] = useState(""), [page, setPage] = useState(""), [bot, setBot] = useState(null);
    const [edit, setEdit] = useState(null), [device, setDevice] = useState({ phase: "off", count: 0 });
    const [waiting, setWaiting] = useState(false);
    const [checking, setChecking] = useState(false), [availability, setAvailability] = useState(null);
    const [activated, setActivated] = useState("");
    const [scanning, setScanning] = useState(false);
    const [quick, setQuick] = useState({ on: false, pinned: false });
    const pop = useRef(), bar = useRef(), anchor = useRef(), latest = useRef();
    const oid = React.useId();
    const busy = !!(controls?.isWorking || transport.sendOut);
    const sharing = device.phase !== "off";
    const options = transport.optionSnapshot?.find((o) => o.category === "model" || o.id === "model")?.kind;
    const model = options?.currentValue;
    const choices = options?.choices || [];
    const activeChoice = choices.find((o) => o.value === model);
    const personal = choices.filter((o) => o.value !== "studio-team" && !o.value.startsWith("team-"));
    const models = choices.filter((o) => !["auto", "studio-team"].includes(o.value) && !o.value.startsWith("team-") && !o.value.startsWith("read-"));
    const missingModel = personal.length > 0 && (availability ? !availability.catalog : !models.length);
    const current = model === "studio-team" ? ctx?.starter : ctx?.teams.find((t) => model === "team-" + t.id);
    const isTeam = model === "studio-team" || model?.startsWith("team-");
    const call = (action5, data) => api.chat(ctx?.token, action5, data);
    const issue = (e) => setError(errorText2(e));
    const pairs = React.useMemo(() => sharing || page === "devices" ? sharedTranscript(messages) : [], [messages, sharing, page]);
    latest.current = { transport, controls, messages, busy, ctx, model, visible: pane.isVisible && pane.isFocusedGroup };
    const activePane = !!ctx && ctx.id === pane.sessionId && pane.isVisible && pane.isFocusedGroup;
    useLayoutEffect(() => {
      hideLength(null);
      hideFact(null);
      setDesk(null);
      setShelf(null);
      setUndo(null);
      setEdit(null);
      setAvailability(null);
      setChecking(false);
      setActivated("");
    }, [pane.sessionId]);
    useLayoutEffect(() => {
      if (busy) setActivated("");
    }, [busy]);
    useEffect(() => {
      if (!activePane || messages.length) return;
      let live = true;
      const refresh = () => call("templates", { type: "overview" }).then((doc) => {
        if (live) setShelf((prev) => !prev || doc.revision >= prev.revision ? doc : prev);
      }, () => {
        if (live) setShelf(null);
      });
      void refresh();
      window.addEventListener("focus", refresh);
      return () => {
        live = false;
        window.removeEventListener("focus", refresh);
      };
    }, [activePane, ctx?.token, !messages.length]);
    useEffect(() => {
      let live = true, token2;
      api.chat(null, "attach", pane.sessionId).then((value) => {
        if (!live) {
          void api.chat(value.token, "detach");
          return;
        }
        token2 = value.token;
        setCtx(value);
      }, issue);
      return () => {
        live = false;
        if (token2) void api.chat(token2, "detach").catch(() => {
        });
      };
    }, [pane.sessionId]);
    useEffect(() => {
      const pending = pendingImport;
      if (!ctx || !pane.isVisible || !pane.isFocusedGroup || !pending || pending.id !== ctx.id || pending.profile !== ctx.profileKey) return;
      let live = true;
      const timer = setTimeout(async () => {
        if (!live || pendingImport !== pending || getStore().activeView === "settings") return;
        pendingImport = null;
        try {
          const rows = await call("preview", pending.meta);
          if (live && latest.current.visible && latest.current.ctx?.token === ctx.token)
            draft(importBody(rows));
        } catch (err) {
          if (live) issue(err);
        }
      }, 250);
      return () => {
        live = false;
        clearTimeout(timer);
      };
    }, [ctx?.token, pane.isVisible, pane.isFocusedGroup]);
    function position() {
      const panel = pop.current, el = anchor.current?.isConnected && anchor.current.offsetWidth ? anchor.current : bar.current;
      if (!panel || !el) return;
      const box = el.getBoundingClientRect();
      const rail = (bar.current.closest(".native-chat-composer-card") || bar.current).getBoundingClientRect();
      const edge = rail.width >= panel.offsetWidth ? rail.right : innerWidth - 10;
      const x = Math.max(8, Math.min(box.left, edge - panel.offsetWidth, innerWidth - panel.offsetWidth - 10));
      const above = box.top - 10, below = innerHeight - box.bottom - 10;
      const crew = panel.classList.contains("sd-crew-editor");
      const center = crew || Math.max(above, below) < 465;
      panel.toggleAttribute("data-center", center);
      if (center) {
        panel.style.left = Math.max(10, Math.min(rail.left + (rail.width - panel.offsetWidth) / 2, innerWidth - panel.offsetWidth - 10)) + "px";
        panel.style.top = "calc(50% + 12px)";
        panel.style.bottom = "auto";
        panel.style.maxHeight = Math.max(80, Math.min(crew ? 696 : 684, innerHeight - 48)) + "px";
        return;
      }
      panel.style.left = x + "px";
      panel.style.maxHeight = Math.max(130, Math.min(684, Math.max(above, below) - 10)) + "px";
      panel.style.top = above >= below ? "auto" : box.bottom + 6 + "px";
      panel.style.bottom = above >= below ? innerHeight - box.top + 6 + "px" : "auto";
    }
    function close() {
      pop.current?.hidePopover();
      setPage("");
      setError("");
      setTrail([]);
      setQuery("");
    }
    function launch(entry) {
      if (!activePane || getStore().activeView !== "terminal") {
        setNotice("请等当前聊天连接后再试。");
        return;
      }
      close();
      setNotice("");
      setDesk(entry);
    }
    useEffect(() => {
      if (!activePane || desk || preferences || bot) return;
      const request2 = (e) => {
        const { sessionId, profileKey, page: target } = e.detail || {};
        if (e.defaultPrevented || getStore().activeView !== "terminal" || sessionId !== ctx.id || profileKey && profileKey !== ctx.profileKey || !bar.current || document.querySelector("dialog[open]")) return;
        if (!["tasks", "drafts", "notes", "guide", "gallery", "tools"].includes(target)) return;
        e.preventDefault();
        if (["notes", "guide", "gallery"].includes(target)) launch(target);
        else if (page !== target || !pop.current?.matches(":popover-open")) {
          const titleButton = e.target?.closest?.(".folio-title-actions button[data-page]");
          open(target, titleButton || bar.current.querySelector(target === "tasks" ? "[data-entry=tasks]" : "[data-entry=tools]"));
        }
      };
      window.addEventListener("studio-open-desk", request2);
      return () => window.removeEventListener("studio-open-desk", request2);
    }, [activePane, ctx?.token, page, desk, preferences, bot]);
    useEffect(() => {
      if (!activePane || desk || preferences || bot) return;
      const root = bar.current?.closest("[data-native-chat-root]");
      if (!root) return;
      function inThisChat(event) {
        return !event.defaultPrevented && event.target?.closest("[data-native-chat-root]") === root && latest.current.visible && latest.current.ctx?.token === ctx.token && getStore().activeView === "terminal" && !document.querySelector("dialog[open]");
      }
      function review(event) {
        if (!inThisChat(event)) return;
        const seed = reviewPair(latest.current.messages, event.detail || {});
        if (!seed) return;
        event.preventDefault();
        launch({ type: "proof", seed });
      }
      function follow(event) {
        if (!inThisChat(event) || !event.target.matches(".sr-follow button[data-kind]") || event.detail?.kind !== event.target.dataset.kind || pop.current?.matches(":popover-open")) return;
        if (event.target.hasAttribute("data-edit-selection") !== (event.detail.editSelection === true)) return;
        const section2 = event.target.dataset.section;
        if (section2 === void 0 ? event.detail.section !== void 0 : Number(section2) !== event.detail.section) return;
        const seed = answerSeed(latest.current.messages, event.detail);
        if (!seed) return;
        if ((seed.section || seed.fragment) && seed.request && factReview(latest.current.messages, seed)?.id === event.detail.id) seed.compareRequest = true;
        event.preventDefault();
        launch({ type: event.detail.kind, seed });
      }
      function guide(event) {
        const id = event.detail?.id;
        if (!inThisChat(event) || !event.target.matches(".sr-guide button[data-guide-action]") || event.target.dataset.guideAction !== id || !["plan", "crew", "review", "weekly"].includes(id) || pop.current?.matches(":popover-open")) return;
        event.preventDefault();
        followGuide(id);
      }
      const stopWatching = watchDraftCaret(root, () => composerRef.current?.isComposing?.());
      root.addEventListener("studio-review-output", review);
      root.addEventListener("studio-follow-answer", follow);
      root.addEventListener("studio-guide-action", guide);
      return () => {
        stopWatching();
        root.removeEventListener("studio-review-output", review);
        root.removeEventListener("studio-follow-answer", follow);
        root.removeEventListener("studio-guide-action", guide);
      };
    }, [activePane, ctx?.token, desk, preferences, bot, page, composerRef]);
    function systemSettings() {
      close();
      setPreferences(true);
    }
    const preferenceLink = useRef(null);
    function openPreferenceTool(key3) {
      if (!activePane || !["teams", "routing", "behavior", "memory"].includes(key3)) return;
      preferenceLink.current = { key: key3, token: ctx.token };
      setPreferences(false);
    }
    useLayoutEffect(() => {
      if (preferences || !preferenceLink.current) return;
      const { key: key3, token: token2 } = preferenceLink.current;
      preferenceLink.current = null;
      if (!bar.current || !activePane || ctx?.token !== token2 || getStore().activeView !== "terminal") return;
      const target = bar.current.querySelector('[data-entry="' + key3 + '"]');
      if (key3 === "routing" && (!target || target.disabled)) return;
      open(key3, target || bar.current.querySelector("[data-entry=tools]") || bar.current);
    }, [preferences, activePane, ctx?.token]);
    function advancedSettings(pane2 = "chat") {
      if (!["chat", "appearance", "shortcuts", "notifications", "privacy", "developer-permissions"].includes(pane2)) return;
      setPreferences(false);
      close();
      if (!ctx || ctx.token !== latest.current?.ctx?.token) return;
      settingsOrigin = { id: ctx.id, profile: ctx.profileKey, back: () => getStore().closeSettingsPage() };
      const store = getStore();
      store.setSettingsSearchQuery("");
      store.openSettingsTarget({ pane: pane2, repoId: null, hostScope: { kind: "local" }, ...pane2 === "chat" ? { sectionId: "studio-maintenance" } : {} });
      store.openSettingsPage();
    }
    useEffect(() => {
      if (!pane.isVisible || !pane.isFocusedGroup || !ctx) {
        setPreferences(false);
        return;
      }
      const request2 = (e) => {
        if (e.defaultPrevented || getStore().activeView !== "terminal") return;
        e.preventDefault();
        systemSettings();
      };
      const onCreateBot = (e) => {
        if (e.defaultPrevented || getStore().activeView !== "terminal" || document.querySelector("dialog[open]")) return;
        e.preventDefault();
        void createBot(e.detail?.name || "", e.detail?.role || "");
      };
      const onOpenCrew = (e) => {
        if (e.defaultPrevented || getStore().activeView !== "terminal" || document.querySelector("dialog[open]")) return;
        e.preventDefault();
        open("crew", bar.current?.querySelector(".local-strip [data-entry=teams]") || bar.current);
      };
      window.addEventListener("studio-open-preferences", request2);
      window.addEventListener("studio-create-bot", onCreateBot);
      window.addEventListener("studio-open-crew", onOpenCrew);
      return () => {
        window.removeEventListener("studio-open-preferences", request2);
        window.removeEventListener("studio-create-bot", onCreateBot);
        window.removeEventListener("studio-open-crew", onOpenCrew);
      };
    }, [pane.isVisible, pane.isFocusedGroup, ctx?.token]);
    function moreProviders() {
      const button = bar.current.closest(".studio-composer-scope")?.querySelector("[data-studio-picker] button");
      if (!button || button.disabled || button.getAttribute("aria-disabled") === "true") {
        issue("模型服务暂不可切换，请稍后再试。");
        return;
      }
      close();
      button.click();
    }
    function back() {
      setError("");
      setPage(trail[trail.length - 1]);
      setTrail((t) => t.slice(0, -1));
    }
    function open(kind, target) {
      if (target) {
        anchor.current = target;
        setTrail([]);
        setQuery("");
      } else if (page) setTrail((t) => [...t, page]);
      if (page === kind && pop.current?.matches(":popover-open")) {
        close();
        return;
      }
      setPage(kind);
      setError("");
      setNotice("");
      if (ctx) void call("get").then((fresh) => setCtx((old) => old && old.settings.revision <= fresh.settings.revision ? fresh : old), issue);
      if (!pop.current?.matches(":popover-open")) pop.current?.showPopover();
      position();
    }
    useLayoutEffect(() => {
      if (!page || !pop.current) return;
      pop.current.scrollTop = 0;
      position();
      if (pop.current && !pop.current.contains(document.activeElement))
        (pop.current.querySelector("input[type=search]") || pop.current.querySelector(".local-title strong"))?.focus({ preventScroll: true });
      const observer = new ResizeObserver(position);
      observer.observe(bar.current);
      window.addEventListener("resize", position);
      return () => {
        observer.disconnect();
        window.removeEventListener("resize", position);
      };
    }, [page, !!edit]);
    useEffect(() => {
      if (!pane.isVisible || !pane.isFocusedGroup) {
        close();
        return;
      }
      const keys = (e) => {
        if (getStore().activeView !== "settings" && e.altKey && e.metaKey && e.code === "KeyL" && !e.repeat && !e.isComposing && !document.querySelector("[role=dialog][data-state=open],dialog[open]")) {
          e.preventDefault();
          e.stopPropagation();
          open("tools", bar.current.querySelector("[data-entry=tools]"));
        }
      };
      window.addEventListener("keydown", keys, true);
      return () => window.removeEventListener("keydown", keys, true);
    }, [page, pane.isVisible, pane.isFocusedGroup]);
    useEffect(() => {
      if (!ctx || !pane.isVisible || !pane.isFocusedGroup) return;
      let live = true;
      const refresh = () => call("get").then((fresh) => {
        if (live) setCtx((old) => old && old.settings.revision <= fresh.settings.revision ? fresh : old);
      }, (err) => {
        if (live) issue(err);
      });
      if (!busy) void refresh();
      const timer = busy && page === "tasks" ? setInterval(refresh, 1800) : null;
      return () => {
        live = false;
        clearInterval(timer);
      };
    }, [busy, ctx?.token, page === "tasks", pane.isFocusedGroup, pane.isVisible]);
    async function scan2() {
      if (scanning || !ctx) return;
      setScanning(true);
      setError("");
      try {
        const result = await call("quick", "window");
        if (latest.current?.visible && latest.current.ctx?.token === ctx.token) await draft(result.text);
      } catch (err) {
        if (latest.current?.visible && latest.current.ctx?.token === ctx.token) issue(err);
      } finally {
        setScanning(false);
      }
    }
    const deviceCall = (action5, value) => call("device", { action: action5, value });
    const relay = useDeviceRelay({ ctx, latest, sharing, deviceCall, issue, pairs, busy, pane, messages, working: !!controls?.isWorking });
    const quickAction = (action5) => call("quick", action5).then(setQuick, issue);
    useEffect(() => {
      if (ctx && page === "quick") void quickAction("status");
    }, [ctx?.token, page]);
    useEffect(() => {
      if (ctx && quick.on && (!pane.isVisible || !pane.isFocusedGroup)) void quickAction("off");
    }, [ctx?.token, quick.on, pane.isVisible, pane.isFocusedGroup]);
    useEffect(() => {
      if (!ctx) return;
      return api.subscribe(async (token2, event) => {
        if (ctx.token !== token2) return;
        const current2 = latest.current;
        if (event.kind === "quick") {
          if (!current2.visible || ctx.token !== current2.ctx?.token) return;
          if (event.error) {
            setError(event.error);
            return;
          }
          if (event.text) draft(event.text);
          else composerRef.current?.focus({ caretAtEnd: true });
          return;
        }
        if (event.kind === "state") {
          setDevice(event.state);
          return;
        }
        await relay(event);
      });
    }, [ctx?.token]);
    useEffect(() => {
      if (page === "devices" && ctx) void deviceCall("status").then(setDevice, issue);
    }, [page, ctx?.token]);
    const { draft, draftPanel, draftCount, asideBusy, plainInput, prepareInput, changeCommand, referenceFile } = useDraftTools({ ctx, pane, composerRef, page, open, close, call, issue, setNotice, bar });
    const flow = useProposal({
      bar,
      ctx,
      active: activePane,
      transport,
      composerRef,
      model,
      working: busy,
      busy: busy || waiting,
      automatic: availability ? availability.catalog?.automatic : models[0]?.value,
      refreshModel: checkConnection,
      messages,
      notice: setNotice,
      verifyChat,
      call,
      connect: () => open("teams", bar.current?.querySelector(".local-strip [data-entry=tools]"))
    });
    const presenting = !!flow.view && flow.view.phase !== "armed";
    const workspaceKind = useStore((s) => flow.simple || busy || messages.length || presenting ? null : projectStartKind(s, transport.worktreeId));
    useLayoutEffect(() => {
      if (!activePane || desk || preferences || bot || page || busy || waiting || messages.length || flow.view || isTeam) return;
      const receive = (e) => {
        const { tree, tabId, sessionId, fileTabId, path, lookup } = e.detail || {};
        const live = latest.current;
        if (e.defaultPrevented || !sessionId || sessionId !== ctx.id || live.ctx?.token !== ctx.token || !live.visible || live.busy || live.messages.length || document.querySelector("dialog[open]")) return;
        const state2 = getStore();
        const tab = tree && tree === state2.activeWorktreeId && state2.getActiveTab(tree);
        if (!tab || tab.id !== tabId || tab.entityId !== ctx.id || tab.agentSessionAgent !== "studio-local" || tab.executionHostId !== "local" || !path || path !== projectReference(state2, tree, fileTabId)) return;
        try {
          if (referenceFile(path, tree, lookup === true)) e.preventDefault();
        } catch {
        }
      };
      window.addEventListener("studio-project-reference", receive);
      return () => window.removeEventListener("studio-project-reference", receive);
    }, [activePane, ctx?.token, page, desk, preferences, bot, busy, waiting, messages.length, flow.view, isTeam]);
    const previewHome = activePane && flow.canPlan && !flow.view && !busy && !waiting && !messages.length;
    const showLength = activePane && flow.allowManual && !flow.view && !busy && !waiting && !desk && !page && !preferences && !bot;
    const over = React.useMemo(() => showLength ? replyLength(messages) : null, [showLength, messages]);
    const checkFact = activePane && (flow.canPlan || isTeam) && !flow.view && !busy && !waiting && !preferences && !bot && !page;
    const reminder = React.useMemo(() => checkFact ? factReview(messages) : null, [checkFact, messages]);
    function openFact() {
      if (!reminder || latest.current?.ctx?.token !== ctx?.token || latest.current.busy || !latest.current.visible || latest.current.messages.at(-1)?.id !== reminder.id || document.querySelector("dialog[open]")) return;
      const now = factReview(latest.current.messages);
      if (now?.seed.draft === reminder.seed.draft && now.seed.request === reminder.seed.request)
        launch({ type: "proof", seed: now.seed });
    }
    function shorten() {
      if (!over || latest.current?.ctx?.token !== ctx?.token || latest.current?.busy || !latest.current.visible || latest.current.messages.at(-1)?.id !== over.id || document.querySelector("dialog[open]")) return;
      void draft(shorteningRequest(over, latestQuestion(latest.current.messages)));
    }
    const memory = useChatMemory({
      id: ctx?.token,
      visible: activePane,
      open: page === "teams",
      call,
      issue,
      close: () => {
        close();
        committed();
      },
      working: busy || flow.view?.phase === "planning" || asideBusy,
      candidate: (!isTeam && (!model || model === "auto") || isTeam && automaticDiscussion(current, models)) && (availability ? availability.catalog?.automatic : models[0]?.value) || null,
      blocked: busy || waiting || checking || presenting || asideBusy || sharing
    });
    useEffect(() => {
      if (!activePane || desk || preferences || bot || busy || waiting || presenting || asideBusy) return;
      const root = bar.current?.closest("[data-native-chat-root]");
      if (!root) return;
      async function recover(e) {
        const button = e.target;
        if (e.defaultPrevented || !button.matches?.(".folio-interrupt button[data-recover]") || button.closest("[data-native-chat-root]") !== root || latest.current.ctx?.token !== ctx.token || !latest.current.visible || latest.current.busy || getStore().activeView !== "terminal" || document.querySelector("dialog[open]") || pop.current?.matches(":popover-open")) return;
        const tool = button.dataset.recover === "tool";
        if (isTeam && !tool) return;
        e.preventDefault();
        if (button.dataset.recover === "model") {
          open("teams", button);
          return;
        }
        const text = tool ? missingToolDraft(latest.current.messages, e.detail) : recoveryQuestion(latest.current.messages, e.detail);
        if (!text) {
          setNotice(tool ? "未找到对应的原指令。请从「工具」重新选择。" : "请手动复制原问题，并检查原来的附件或引用。");
          return;
        }
        try {
          const input = prepareInput(text);
          if (input.occupied) {
            setNotice(tool ? "已保留你的输入。按 ⌘S 暂存后再补充。" : "当前输入已保留。先暂存草稿，再放回问题。");
            return;
          }
          await input.apply();
          if (latest.current.ctx?.token !== ctx.token || !latest.current.visible) return;
          composerRef.current?.focus({ caretAtEnd: true });
          setNotice(tool ? "" : "已放回问题。检查后再发送。");
        } catch {
          if (latest.current.ctx?.token === ctx.token) setNotice("输入已变化，请检查后再试。");
        }
      }
      root.addEventListener("studio-unanswered", recover);
      return () => root.removeEventListener("studio-unanswered", recover);
    }, [activePane, ctx?.token, desk, preferences, bot, busy, waiting, presenting, asideBusy, isTeam, page]);
    async function tryExample(text) {
      const start = latest.current;
      try {
        if (!activePane || !flow.canPlan || flow.view || busy || waiting) return;
        const input = prepareInput(text);
        if (input.occupied) {
          setNotice("已保留你的输入。先暂存草稿，或直接点「帮我分工」预览自己的需求。");
          return;
        }
        await input.apply();
        if (!latest.current.visible || latest.current.ctx?.token !== start.ctx?.token || latest.current.busy || latest.current.model !== start.model || latest.current.transport !== start.transport || plainInput() !== text) return;
        flow.manual();
      } catch (err) {
        if (latest.current.ctx?.token === start.ctx?.token) issue(err);
      }
    }
    function followGuide(id) {
      if (id === "excerpt") {
        setDesk({ type: "proof", seed: excerptExample });
        return;
      }
      if (!["plan", "library", "drafts", "crew", "review", "teams", "weekly"].includes(id)) {
        setDesk(id);
        return;
      }
      setDesk(null);
      requestAnimationFrame(() => {
        if (!bar.current || !latest.current?.visible || latest.current?.ctx?.token !== ctx.token || getStore().activeView !== "terminal" || document.querySelector("dialog[open]")) return;
        if (id === "plan" || id === "library") {
          if (flow.allowManual) {
            if (id === "plan") flow.manual();
            else flow.openLibrary();
          } else if (isTeam) setNotice("当前正在使用固定团队。先点「切回单聊」再试智能分工。");
          else setNotice("请在普通本机单聊里使用分工。");
        } else if (id === "review") void draft(reviewExample, { review: true });
        else open(id, bar.current.querySelector(".local-strip [data-entry=teams]") || bar.current.querySelector(".local-strip [data-entry=tools]"));
      });
    }
    async function checkConnection() {
      if (checking || !ctx) return;
      setChecking(true);
      try {
        const status = await api.chat(null, "maintenance", { action: "status" });
        if (ctx.token === latest.current?.ctx?.token) {
          setAvailability({ catalog: status.catalog });
          return status.catalog?.automatic;
        }
      } catch (e) {
        if (ctx.token === latest.current?.ctx?.token) issue(e);
      } finally {
        if (ctx.token === latest.current?.ctx?.token) setChecking(false);
      }
    }
    function verifyChat() {
      const view2 = latest.current;
      if (view2?.ctx?.token !== ctx.token || !view2.visible || !sameLocalChat(transport, view2.transport, ctx.id) || getStore().activeView !== "terminal")
        throw Error("请回到原对话再试。");
      if (view2.busy) throw Error("请等本轮结束后再切换。");
    }
    async function applyChoice(team, choice) {
      verifyChat();
      const id = choice ?? (team?.id ? "team-" + team.id : team ? "studio-team" : "auto");
      const surface = transport.optionsSurface;
      const desc = surface.getSnapshot().find((o) => o.category === "model" || o.id === "model");
      if (!desc || !desc.settable) throw Error("模型正在连接，请稍后再切换。");
      await surface.setOption(desc.id, id);
      verifyChat();
      setActivated(team ? id : "");
      if (team) setNotice("");
      else if (isTeam) setNotice("已切回单聊");
    }
    async function saveTeam(data) {
      const team = await call("saveTeam", data);
      const fresh = await call("get");
      if (latest.current?.ctx?.token !== ctx.token) throw Error("团队已保存，请在原聊天里选择。");
      setCtx(fresh);
      return team;
    }
    function sameTeam(before, after) {
      return !!after && before.title === after.title && before.mode === after.mode && JSON.stringify(before.members) === JSON.stringify(after.members);
    }
    async function verifyDivision(team) {
      verifyChat();
      if (!team && !isTeam) return;
      const fresh = await call("get");
      verifyChat();
      const found = model === "studio-team" ? fresh.starter : fresh.teams.find((t) => model === "team-" + t.id);
      if (latest.current.model !== model || !team || !sameTeam(team, found)) {
        setCtx(fresh);
        throw Error("团队分工已变化。请核对当前分工，再决定是否填入。");
      }
    }
    async function activate(team) {
      if (waiting) throw Error("正在切换，请稍后再试。");
      verifyChat();
      setWaiting(true);
      try {
        const fresh = await call("get");
        verifyChat();
        const selected = team.id ? fresh.teams.find((t) => t.id === team.id) : weeklySetup(fresh.teams);
        if (!sameTeam(team, selected) || latest.current.model !== model) {
          setCtx(fresh);
          throw Error("团队分工已变化。请核对当前分工，再决定是否启用。");
        }
        const saved = selected.id ? selected : await saveTeam(selected);
        if (selected.id) setCtx(fresh);
        await applyChoice(saved);
        return saved;
      } finally {
        setWaiting(false);
      }
    }
    function committed() {
      setDesk(null);
      requestAnimationFrame(() => {
        if (latest.current?.ctx?.token === ctx.token && latest.current.visible) composerRef.current?.focus({ caretAtEnd: true });
      });
    }
    async function choose(team, choice) {
      if (busy || waiting) return;
      setWaiting(true);
      setError("");
      try {
        await applyChoice(team, choice);
        close();
        composerRef.current?.focus();
      } catch (e) {
        issue(e);
      } finally {
        setWaiting(false);
      }
    }
    async function createBot(member = {}) {
      try {
        const Dialog = await loadBotDialog();
        close();
        setBot({ Dialog, name: "", role: "", model: "auto", ...member });
      } catch (e) {
        issue(e);
      }
    }
    async function change(data) {
      const settings = await call("change", { revision: ctx.settings.revision, ...data });
      if (latest.current?.ctx?.token !== ctx.token) return;
      setCtx((x) => x?.token === ctx.token && x.settings.revision <= settings.revision ? { ...x, settings } : x);
      setUndo(null);
      if (!["task", "remove", "toggle", "undoBatch"].includes(data.type)) {
        close();
        setNotice(labels[data.type] + "已保存");
      }
    }
    async function importTasks(titles3) {
      if (!activePane || latest.current.ctx?.token !== ctx.token) throw Error("请回到原对话再试。");
      const settings = await call("change", { type: "taskBatch", titles: titles3, revision: ctx.settings.revision });
      if (latest.current?.ctx?.token !== ctx.token) return;
      setCtx((x) => x?.token === ctx.token && x.settings.revision <= settings.revision ? { ...x, settings } : x);
      setUndo({ count: settings.tasks.length - ctx.settings.tasks.length, revision: settings.revision });
      setDesk(null);
      requestAnimationFrame(() => {
        if (latest.current?.ctx?.token === ctx.token && latest.current.visible && bar.current)
          open("tasks", bar.current.querySelector("[data-entry=tasks]"));
      });
    }
    const work = ctx?.continuity?.workflow;
    useEffect(() => {
      if (activePane) window.dispatchEvent(new Event("studio-activity-changed"));
    }, [activePane, ctx?.id, ctx?.settings.revision, draftCount, work?.status, work?.updatedAt]);
    const state = workflowState(work, busy);
    const taskCount = (ctx?.settings.tasks.filter((t) => !t.done).length || 0) + (state && !state.finished && !state.running ? 1 : 0);
    const action4 = (kind, label2 = labels[kind], detail = actionById[kind]?.[2] || menuById[kind]?.note) => /* @__PURE__ */ React.createElement(
      "button",
      {
        key: kind,
        type: "button",
        "data-entry": kind,
        title: detail,
        "aria-label": kind === "teams" ? "模型与权限 · " + label2 : label2,
        "aria-haspopup": "dialog",
        "aria-controls": oid,
        "aria-expanded": page === kind || trail.includes(kind),
        onClick: (e) => open(kind, e.currentTarget)
      },
      /* @__PURE__ */ React.createElement(Icon, { name: kind }),
      /* @__PURE__ */ React.createElement("span", null, label2),
      kind === "tasks" && taskCount > 0 && /* @__PURE__ */ React.createElement("small", { "aria-hidden": "true" }, taskCount)
    );
    const choiceName = current?.title || activeChoice?.label?.replace(/^团队 · /, "") || (isTeam ? "原团队" : "自动选模型");
    const modelLabel = isTeam ? "团队 · " + choiceName : missingModel ? "检查模型" : model?.startsWith("read-") ? "本机只读" : model && model !== "auto" ? choiceName : "自动选模型";
    const routingLabel = flow.mode === "direct" ? "直接回答" : "自动判断";
    const toolbar = /* @__PURE__ */ React.createElement("div", { className: "orca-local-actions" + (ctx && personal.length ? " studio-model-ready" : ""), ref: bar }, /* @__PURE__ */ React.createElement("div", { className: "local-strip" + (flow.simple ? " sp-strip" : ""), "data-can-preserve-plan": flow.canPreserve ? "" : void 0 }, flow.simple ? /* @__PURE__ */ React.createElement(React.Fragment, null, flow.canPlan ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        "data-entry": "routing",
        "aria-controls": oid,
        "aria-haspopup": "dialog",
        "aria-expanded": page === "routing",
        title: "切换回答方式，或选择已保存的分工",
        onClick: (e) => open("routing", e.currentTarget),
        disabled: presenting
      },
      /* @__PURE__ */ React.createElement(Icon, { name: "routing" }),
      /* @__PURE__ */ React.createElement("span", null, flow.view?.phase === "armed" ? "本次分工" : routingLabel),
      /* @__PURE__ */ React.createElement("svg", { width: "11", height: "11", viewBox: "0 0 12 12", "aria-hidden": "true" }, /* @__PURE__ */ React.createElement("path", { d: "M2 4l4 4 4-4", fill: "none", stroke: "currentColor", strokeWidth: "1.6" }))
    ), flow.view?.phase !== "armed" && /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        "data-entry": "together",
        title: "根据这次需求建议分工，确认后才开始",
        disabled: !activePane || busy || waiting || presenting,
        onClick: () => {
          close();
          flow.manual();
        }
      },
      /* @__PURE__ */ React.createElement(Icon, { name: "together" }),
      /* @__PURE__ */ React.createElement("span", null, "帮我分工")
    )) : action4("teams", modelLabel, "模型与权限 · 当前使用" + choiceName), action4("tools", "更多", "模型、待办、草稿和全部工具（⌥⌘L）")) : /* @__PURE__ */ React.createElement(React.Fragment, null, action4("tools", "工具", "查找工具、临时提问、草稿箱（⌥⌘L）"), /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        "data-entry": "together",
        "aria-haspopup": "dialog",
        title: "按需求安排分工、套用分工或管理团队",
        "aria-label": "分工协作",
        onClick: () => launch("together")
      },
      /* @__PURE__ */ React.createElement(Icon, { name: "together" }),
      /* @__PURE__ */ React.createElement("span", null, "分工协作")
    ), action4("teams", modelLabel, "模型与权限 · 当前使用" + choiceName), action4("tasks", taskCount ? "待办 " + taskCount : "待办"), action4("settings", "对话设置", "对话设置、记忆与设备共享"))), /* @__PURE__ */ React.createElement(
      "div",
      {
        ref: pop,
        popover: "auto",
        "data-page": page,
        id: oid,
        role: "dialog",
        "aria-labelledby": oid + "-title",
        className: page === "crew" && edit ? "local-pop sd-crew-editor" : "local-pop",
        onToggle: (e) => {
          if (e.newState === "closed" && !pop.current?.matches(":popover-open")) {
            setPage("");
            setTrail([]);
            setQuery("");
          }
        },
        onKeyDown: (e) => {
          e.stopPropagation();
          if (e.key === "Escape" && !e.nativeEvent.isComposing && !e.defaultPrevented) {
            e.preventDefault();
            if (trail.length) back();
            else {
              close();
              anchor.current?.focus();
            }
          }
        }
      },
      /* @__PURE__ */ React.createElement("div", { className: "local-title" }, !!trail.length && !(page === "crew" && edit) && /* @__PURE__ */ React.createElement("button", { onClick: back, "aria-label": "返回" + labels[trail.at(-1)] }, /* @__PURE__ */ React.createElement(Icon, { name: "back" })), /* @__PURE__ */ React.createElement("strong", { id: oid + "-title", tabIndex: -1 }, page === "crew" && edit ? edit.id ? "编辑团队" : "新建团队" : labels[page]), /* @__PURE__ */ React.createElement("span", { className: "studio-grow" }), /* @__PURE__ */ React.createElement("button", { onClick: () => {
        close();
        anchor.current?.focus();
      }, "aria-label": "关闭面板" }, /* @__PURE__ */ React.createElement(Icon, { name: "close" }))),
      error && /* @__PURE__ */ React.createElement("p", { role: "alert" }, error),
      !ctx && !error && /* @__PURE__ */ React.createElement("p", null, "正在连接当前聊天…"),
      page === "routing" && /* @__PURE__ */ React.createElement("div", { className: "sp-routing" }, [["auto", "自动判断", "简单问题直接答，复杂任务先让你确认分工。"], ["direct", "直接回答", "这段对话不自动建议。仍可点「帮我分工」。"]].map(([id, name, caption]) => /* @__PURE__ */ React.createElement("button", { key: id, type: "button", "aria-pressed": flow.mode === id, "data-route": id, onClick: () => {
        close();
        flow.selectMode(id);
      } }, /* @__PURE__ */ React.createElement("span", null, /* @__PURE__ */ React.createElement("strong", null, name), /* @__PURE__ */ React.createElement("small", null, caption)), flow.mode === id && /* @__PURE__ */ React.createElement("span", { "aria-hidden": "true" }, "✓"))), /* @__PURE__ */ React.createElement("button", { type: "button", "data-entry": "saved", onClick: () => {
        close();
        flow.openLibrary();
      } }, /* @__PURE__ */ React.createElement(Icon, { name: "gallery" }), /* @__PURE__ */ React.createElement("span", null, "已保存的分工"), /* @__PURE__ */ React.createElement("small", null, flow.library.length || ""), /* @__PURE__ */ React.createElement(Icon, { name: "next" }))),
      draftPanel,
      page === "settings" && ctx && /* @__PURE__ */ React.createElement(Display, null),
      page === "changes" && ctx && /* @__PURE__ */ React.createElement(Changes, { items: ctx.continuity?.checkpoints, draft }),
      page === "tasks" && ctx && /* @__PURE__ */ React.createElement(Progress, { work, busy, open, draft }),
      menuById[page] && ctx && !(page === "changes" && ctx.continuity?.checkpoints?.length) && /* @__PURE__ */ React.createElement(ToolList, { simple: flow.simple, taskCount, launch, createBot, draftCount, asideBusy, page, draft, open, query, setQuery, systemSettings }),
      ctx && page === "snapshot" && /* @__PURE__ */ React.createElement("div", { className: "studio-log" }, /* @__PURE__ */ React.createElement("p", null, "点选要分析的 Mac 窗口。识别出的文字会放入聊天草稿，检查后再发送。"), /* @__PURE__ */ React.createElement("p", { className: "studio-note" }, "按 Esc 取消。只在本机识别文字，用完即删除临时截图。macOS 可能会请求录屏权限。"), /* @__PURE__ */ React.createElement("button", { type: "button", className: "studio-solid", disabled: scanning, onClick: scan2 }, scanning ? "等待选择或识别…" : "选择窗口…")),
      ctx && page === "quick" && /* @__PURE__ */ React.createElement("div", { className: "studio-log" }, /* @__PURE__ */ React.createElement("button", { className: "studio-outline", onClick: () => quickAction("pin") }, quick.pinned ? "取消窗口置顶" : "将当前窗口置顶"), /* @__PURE__ */ React.createElement("p", null, "全局快捷键只关联当前聊天。切换聊天后自动停用。"), /* @__PURE__ */ React.createElement("div", { className: "local-commands" }, /* @__PURE__ */ React.createElement("span", null, "⌃⌥⌘ J　唤起聊天"), /* @__PURE__ */ React.createElement("span", null, "⌃⌥⌘ S　选中文字"), /* @__PURE__ */ React.createElement("span", null, "⌃⌥⌘ O　截图取字"), /* @__PURE__ */ React.createElement("span", null, "⌃⌥⌘ P　Safari 正文")), /* @__PURE__ */ React.createElement("p", { className: "studio-note" }, "取字仅填入草稿，已有草稿会保留。系统可能要求辅助功能、录屏或自动化权限。"), /* @__PURE__ */ React.createElement("button", { className: "studio-solid", onClick: () => quickAction(quick.on ? "off" : "on") }, quick.on ? "停用全局快捷键" : "本聊天启用全局快捷键")),
      ctx && page === "arena" && /* @__PURE__ */ React.createElement("div", { className: "studio-log" }, /* @__PURE__ */ React.createElement("p", null, "各成员从同一次 Git 提交出发，分别在独立工作树中实现方案。单聊时默认生成两份。"), /* @__PURE__ */ React.createElement("p", { className: "studio-note" }, "只在项目根目录使用。创建候选和合入分开确认。保留全部分支，不自动测试或推送。"), /* @__PURE__ */ React.createElement("button", { className: "studio-solid", onClick: () => draft("/竞技场 ") }, "创建候选方案"), /* @__PURE__ */ React.createElement("button", { onClick: () => draft("/方案") }, "列出本聊天方案"), /* @__PURE__ */ React.createElement("div", { className: "studio-inline" }, /* @__PURE__ */ React.createElement("button", { onClick: () => draft("/方案 ") }, "按编号查看差异"), /* @__PURE__ */ React.createElement("button", { onClick: () => draft("/采纳 ") }, "采纳已查看的方案"))),
      ctx && page === "teams" && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "studio-log studio-model" }, isTeam && /* @__PURE__ */ React.createElement("div", { className: "sd-active-crew" }, /* @__PURE__ */ React.createElement("h3", null, choiceName), /* @__PURE__ */ React.createElement("p", null, model === "studio-team" ? "这段旧对话沿用规划员和评审员，按需发言，可能使用同一模型。" : current ? teamSummary(current) : "这段聊天正在沿用已移除的团队。"), /* @__PURE__ */ React.createElement("button", { type: "button", className: "studio-solid", onClick: () => choose(null, "auto"), disabled: busy || waiting }, "切回单聊")), /* @__PURE__ */ React.createElement("label", null, "本机模型", /* @__PURE__ */ React.createElement(
        "select",
        {
          "aria-label": "单人助手的本机模型",
          value: isTeam ? "" : model || "auto",
          disabled: !personal.length || busy || waiting,
          onChange: (e) => choose(null, e.target.value)
        },
        isTeam && /* @__PURE__ */ React.createElement("option", { value: "", disabled: true }, "正在用", choiceName, "，选择模型切回单聊"),
        !personal.length && !isTeam && /* @__PURE__ */ React.createElement("option", { value: "auto" }, "正在连接模型…"),
        personal.map((o) => /* @__PURE__ */ React.createElement("option", { key: o.value, value: o.value }, o.label || o.value))
      )), /* @__PURE__ */ React.createElement("div", { className: "studio-inline" }, /* @__PURE__ */ React.createElement("small", null, busy ? "本轮结束后可以切换。" : isTeam ? "选择模型即切回单聊。" : model?.startsWith("read-") ? "允许只读当前项目。" : "默认仅对话，可用 @ 引用文件。"), /* @__PURE__ */ React.createElement("span", { className: "studio-grow" }), /* @__PURE__ */ React.createElement("button", { disabled: !personal.length || busy || waiting, onClick: moreProviders }, "其他模型服务…"))), memory.panel, /* @__PURE__ */ React.createElement("div", { className: "sd-connection" }, /* @__PURE__ */ React.createElement("div", { role: "status" }, checking ? /* @__PURE__ */ React.createElement("p", null, "正在读取本机模型列表…") : availability?.catalog ? /* @__PURE__ */ React.createElement("p", null, "已找到 ", availability.catalog.service, " 的 ", availability.catalog.count, " 个模型。自动选择可用 ", /* @__PURE__ */ React.createElement("bdi", null, availability.catalog.automatic), "。发送一句话测试回答。") : availability || missingModel ? /* @__PURE__ */ React.createElement("p", null, "暂未读到可选模型。请在这台 Mac 上打开 Sushi、Ollama 或 LM Studio，启动本机服务并加载模型，再点「重新检查」。随手整理和发前核对仍可用。") : /* @__PURE__ */ React.createElement("p", { className: "studio-note" }, "检查服务仅获取模型列表，不发送聊天内容。")), /* @__PURE__ */ React.createElement("button", { type: "button", disabled: checking, onClick: checkConnection }, checking ? "检查中…" : availability || missingModel ? "重新检查" : "检查连接")), /* @__PURE__ */ React.createElement("div", { className: "sd-advanced-link" }, /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => open("crew") }, /* @__PURE__ */ React.createElement(Icon, { name: "together" }), isTeam ? "管理当前团队" : "自定义团队", /* @__PURE__ */ React.createElement("span", { className: "studio-grow" }), /* @__PURE__ */ React.createElement(Icon, { name: "next" })))),
      ctx && (page === "crew" || page === "weekly") && /* @__PURE__ */ React.createElement(React.Fragment, null, page === "crew" && isTeam && !edit && /* @__PURE__ */ React.createElement("div", { className: "studio-inline sd-active-crew" }, /* @__PURE__ */ React.createElement("strong", null, "使用中 · ", choiceName), /* @__PURE__ */ React.createElement("span", { className: "studio-grow" }), /* @__PURE__ */ React.createElement("button", { type: "button", className: "studio-outline", disabled: busy || waiting, onClick: () => choose(null, "auto") }, "切回单聊")), /* @__PURE__ */ React.createElement(
        Teams,
        {
          blocked: waiting || busy,
          context: ctx,
          current,
          edit,
          setEdit,
          choose,
          createBot,
          models,
          draft,
          plans: flow.library,
          suggest: flow.allowManual && !presenting && !isTeam ? () => {
            close();
            followGuide("plan");
          } : null,
          preview: page === "weekly",
          close: () => {
            close();
            anchor.current?.focus();
          },
          save: saveTeam,
          remove: async (id) => setCtx({ ...ctx, teams: await call("removeTeam", id) })
        }
      )),
      ctx && page === "steps" && /* @__PURE__ */ React.createElement("div", { className: "studio-inline" }, /* @__PURE__ */ React.createElement("button", { onClick: () => draft("/工作流 ") }, "使用已保存的流程"), work && /* @__PURE__ */ React.createElement("button", { onClick: () => open("tasks") }, "查看最近进度")),
      ctx && ["steps", "memory", "tasks", "behavior"].includes(page) && /* @__PURE__ */ React.createElement(
        Editor,
        {
          key: page,
          kind: page,
          change,
          settings: ctx.settings,
          draft,
          launch,
          undo: undo?.revision === ctx.settings.revision ? undo : null,
          workflows: ctx.workflows,
          updateTemplates: async (data) => setCtx(await call("workflow", data))
        }
      ),
      ctx && page === "devices" && /* @__PURE__ */ React.createElement(
        Devices,
        {
          status: device,
          chatTitle: pairs[0]?.q.slice(0, 50),
          canShare: !busy && !!pairs.length,
          command: (action5, value) => deviceCall(action5, action5 === "start" ? { rows: pairs, busy } : value).then(setDevice, issue),
          onChat: close
        }
      )
    ));
    return /* @__PURE__ */ React.createElement(slot.Provider, { value: toolbar }, desk && activePane && (desk === "guide" ? /* @__PURE__ */ React.createElement(Guide, { close: () => setDesk(null), start: followGuide }) : inCollaboration ? /* @__PURE__ */ React.createElement(
      Collaboration,
      {
        initial: desk?.scene || desk,
        personalize: desk?.origin,
        teams: ctx.teams,
        current,
        blocked: waiting || busy || presenting,
        offline: missingModel,
        canArrange: flow.allowManual,
        savedPlans: flow.library.length,
        key: ctx.token,
        token: ctx.token,
        resume: materials,
        verify: verifyDivision,
        detached: isTeam && !current ? choiceName : "",
        single: () => applyChoice(null, "auto"),
        start: followGuide,
        close: () => setDesk(null),
        prepareInput,
        plainInput,
        committed,
        activate
      }
    ) : desk === "notes" || desk?.type === "notes" ? /* @__PURE__ */ React.createElement(
      Actions,
      {
        seed: desk?.seed,
        close: () => setDesk(null),
        plainInput,
        latest: busy ? "" : latestReply(messages),
        settings: ctx.settings,
        importTasks
      }
    ) : desk === "demo" || desk === "proof" || desk?.type === "proof" ? /* @__PURE__ */ React.createElement(
      Proof,
      {
        trial: desk === "demo",
        seed: desk?.seed,
        close: () => setDesk(null),
        plainInput,
        latest: busy ? "" : latestReply(messages),
        question: busy ? "" : latestQuestion(messages)
      }
    ) : /* @__PURE__ */ React.createElement(
      Recipes,
      {
        entry: desk?.type === "recipe" ? desk.id : desk,
        close: () => setDesk(null),
        call,
        onShelf: setShelf,
        plainInput,
        prepareInput,
        committed
      }
    )), preferences && ctx && /* @__PURE__ */ React.createElement(
      Preferences,
      {
        close: () => setPreferences(false),
        advanced: advancedSettings,
        openLocal: openPreferenceTool,
        model: memory.label && !isTeam && !missingModel ? modelLabel + " · " + memory.label : modelLabel,
        mode: flow.mode,
        canRoute: flow.canPlan && !presenting,
        locked: presenting,
        loadDraft: async (meta) => {
          const rows = await call("preview", meta);
          if (latest.current?.visible && latest.current.ctx?.token === ctx.token) {
            setPreferences(false);
            await draft(importBody(rows));
          }
        }
      }
    ), !busy && !messages.length && !presenting && /* @__PURE__ */ React.createElement("div", { className: "studio-intro" }, flow.simple && /* @__PURE__ */ React.createElement("div", { className: "studio-hero-halo", role: "group", "aria-label": "多 Bot 协作席位环" }, /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "studio-ring-pill",
        "data-ring": "host",
        onClick: (e) => open("teams", e.currentTarget),
        title: "切换本机主模型与运行权限"
      },
      /* @__PURE__ */ React.createElement("i", { className: "studio-ring-avatar", "data-tone": "host", "aria-hidden": "true" }, "主"),
      /* @__PURE__ */ React.createElement("span", null, !personal.length ? "连接本机模型…" : modelLabel),
      /* @__PURE__ */ React.createElement("em", { className: "studio-ring-pulse", "aria-hidden": "true" })
    ), /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "studio-ring-pill",
        "data-ring": "crew",
        "aria-pressed": !!isTeam || void 0,
        onClick: (e) => open("crew", e.currentTarget),
        title: "编排主笔、复核与多角色协作团队"
      },
      /* @__PURE__ */ React.createElement("i", { className: "studio-ring-avatar", "data-tone": "crew", "aria-hidden": "true" }, "协"),
      /* @__PURE__ */ React.createElement("span", null, isTeam ? choiceName : ctx?.teams?.length ? ctx.teams.length + " 组协作团队" : "主笔 ⇄ 复核分工")
    ), localBots.slice(0, 3).map((b, idx) => /* @__PURE__ */ React.createElement(
      "button",
      {
        key: b.id || idx,
        type: "button",
        className: "studio-ring-pill",
        "data-ring": "bot",
        onClick: (e) => open("crew", e.currentTarget),
        title: "与「" + (b.name || "本地助手") + "」组队协作"
      },
      /* @__PURE__ */ React.createElement("i", { className: "studio-ring-avatar", "data-tone": String(idx % 3 + 1), "aria-hidden": "true" }, (b.name || "B").trim().slice(0, 1)),
      /* @__PURE__ */ React.createElement("span", null, b.name || "本地助手")
    )), /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "studio-ring-pill studio-ring-add",
        onClick: () => void createBot("", ""),
        title: "新建专属本机机器人助手（Bot）"
      },
      /* @__PURE__ */ React.createElement(Icon, { name: "newbot" }),
      /* @__PURE__ */ React.createElement("span", null, "新建 Bot")
    )), /* @__PURE__ */ React.createElement("div", { className: "studio-intro-main" }, /* @__PURE__ */ React.createElement("div", null, !flow.simple && /* @__PURE__ */ React.createElement(ProjectPosition, { tree: transport.worktreeId, sessionId: pane.sessionId }), /* @__PURE__ */ React.createElement("h2", null, isTeam ? "交给团队做什么？" : flow.simple ? "你想完成什么？" : workspaceKind === "home" ? "今天想完成什么？" : workspaceKind === "folder" ? "想用这些文件做什么？" : "这个项目需要做什么？"), !flow.simple && flow.allowManual && !flow.view && /* @__PURE__ */ React.createElement("p", null, workspaceKind === "home" ? "可以直接提问，也可以输入 @ 选文件。要添加文件夹，点「切换项目」。" : workspaceKind === "folder" ? "输入 @ 选择文件，或从「项目文件」打开。需要协作时，点「按我的需求分工」。" : "说说你要的结果，用 @ 选择相关文件。需要协作时，点「按我的需求分工」。"), flow.canPlan && !flow.view && /* @__PURE__ */ React.createElement("p", null, flow.mode === "direct" ? "直接回答。有需要时，点「帮我分工」。" : "简单问题直接答。需要几步完成的事，先看分工再决定。")), flow.simple && !missingModel && /* @__PURE__ */ React.createElement(
      "button",
      {
        className: "folio-local",
        type: "button",
        "aria-haspopup": "dialog",
        onClick: (e) => open(isTeam ? "crew" : "teams", e.currentTarget),
        title: isTeam ? "自定义团队" : "模型与权限"
      },
      /* @__PURE__ */ React.createElement(Icon, { name: isTeam ? "together" : "project" }),
      /* @__PURE__ */ React.createElement("span", null, isTeam ? "管理团队" : !personal.length ? "检查本机模型…" : memory.label ? "本机 · " + memory.label : modelLabel),
      /* @__PURE__ */ React.createElement(Icon, { name: "next" })
    ))), (quick.on || sharing || asideBusy || notice || error || missingModel || memory.active || busy && memory.label) && !page && /* @__PURE__ */ React.createElement("div", { className: "studio-notices orca-local-actions" }, (memory.active || busy && memory.label) && /* @__PURE__ */ React.createElement("button", { type: "button", className: "sd-memory-on", onClick: (e) => open("teams", e.currentTarget) }, memory.label === "按需加载" ? "内存已自动调节" : memory.label, busy && memory.budget ? " · 缓存上限 " + memory.budget + " GB" : "", /* @__PURE__ */ React.createElement(Icon, { name: "next" })), missingModel && !error && !busy && /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => open("teams", bar.current.querySelector(".local-strip [data-entry=teams]") || bar.current.querySelector(".local-strip [data-entry=tools]")) }, "暂未找到本机模型 · 查看连接步骤", /* @__PURE__ */ React.createElement(Icon, { name: "next" })), quick.on && /* @__PURE__ */ React.createElement("button", { onClick: () => open("quick", bar.current) }, "快捷键已开"), sharing && /* @__PURE__ */ React.createElement("button", { onClick: () => open("devices", bar.current) }, "正在共享 · 管理"), asideBusy && /* @__PURE__ */ React.createElement("button", { onClick: () => open("aside", bar.current) }, "临时提问进行中"), notice && !error && /* @__PURE__ */ React.createElement("span", { role: "status" }, notice), error && /* @__PURE__ */ React.createElement("button", { role: "alert", onClick: () => setError("") }, error, "　关闭")), reminder && hiddenFact !== reminder.id && /* @__PURE__ */ React.createElement("div", { className: "folio-length folio-fee", role: "group", "aria-label": reminder.time ? "上条答复的时间安排" : "上条答复的收费说明" }, /* @__PURE__ */ React.createElement("span", { role: "status" }, reminder.time ? "「" + reminder.time + "」在原定时段之外。" : reminder.free ? "答复里的免费条件需要确认。" : "答复里的收费标准需要确认。"), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: openFact, "aria-haspopup": "dialog" }, "核对并修改"), /* @__PURE__ */ React.createElement("button", { type: "button", "aria-label": reminder.time ? "关闭时间提醒" : "关闭收费提醒", onClick: () => hideFact(reminder.id) }, /* @__PURE__ */ React.createElement(Icon, { name: "close" }))), over && hiddenLength !== over.id && /* @__PURE__ */ React.createElement("div", { className: "folio-length", role: "group", "aria-label": over.wanted ? "上条答复格式" : "上条答复字数" }, /* @__PURE__ */ React.createElement("span", { role: "status", title: "按原文的非空行计算，窗口折行不计。字数含标点和格式符，不计空白。" }, over.wanted && over.lines !== over.wanted ? /* @__PURE__ */ React.createElement(React.Fragment, null, "上条答复有 ", over.lines, " 行，要求 ", over.wanted, " 行", over.limit && over.count > over.limit ? "，也超过 " + over.limit + " 字" : "") : /* @__PURE__ */ React.createElement(React.Fragment, null, "上条答复 ", over.count, " 字，超过 ", over.limit, " 字上限")), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: shorten, title: "只填入要求，核对后再发送。原答复会保留。" }, over.wanted && over.lines !== over.wanted ? "填入调整要求" : "填入精简要求"), /* @__PURE__ */ React.createElement("button", { type: "button", "aria-label": over.wanted ? "关闭格式提醒" : "关闭字数提醒", onClick: () => hideLength(over.id) }, /* @__PURE__ */ React.createElement(Icon, { name: "close" }))), /* @__PURE__ */ React.createElement(
      PromptHint,
      {
        direction: previewHome ? setDirection : null,
        mode: flow.mode,
        active: activePane && !busy && !presenting,
        team: !!isTeam,
        offline: missingModel && !error,
        sessionId: pane.sessionId,
        composerRef,
        bar,
        crew: isTeam ? {
          title: choiceName,
          rolesAsTitle: rolesAsTitle(current),
          summary: current ? teamSummary(current) : "列表中已移除，本聊天仍保留原分工。",
          example: weeklyExample(current),
          compact: !!current && !!messages.length && activated !== model,
          fill: draft
        } : null,
        blocked: waiting,
        choose,
        sample: changeCommand,
        clearMode: changeCommand,
        personalize: (scene, origin) => launch({ type: "personalize", scene, origin })
      }
    ), /* @__PURE__ */ React.createElement(Proposal, { flow, memoryActive: memory.active, openTeams: () => followGuide("crew") }), children, !busy && !messages.length && !presenting && /* @__PURE__ */ React.createElement(
      Shortcuts,
      {
        simple: flow.simple,
        shelf,
        launch,
        fill: draft,
        preview: previewHome ? tryExample : null,
        direction: direction?.sessionId === pane.sessionId && direction?.mode === flow.mode ? direction : null,
        inspect: () => flow.manual(),
        resume: flow.focus,
        offline: missingModel && !error,
        workspaceKind,
        workspacePlan: !flow.simple && flow.allowManual && !flow.view && !waiting && activePane ? () => flow.manual() : null,
        library: flow.allowManual && !flow.view && activePane ? flow.openLibrary : null,
        saved: flow.library.length
      }
    ), flow.simple && !busy && !messages.length && !presenting && /* @__PURE__ */ React.createElement("section", { className: "studio-bento-grid", "aria-label": "快捷工作舱" }, /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "studio-bento-card",
        "data-bento": "collab",
        onClick: (e) => open("crew", e.currentTarget)
      },
      /* @__PURE__ */ React.createElement("div", { className: "studio-bento-top" }, /* @__PURE__ */ React.createElement("span", { className: "studio-bento-icon", "data-tone": "violet" }, /* @__PURE__ */ React.createElement(Icon, { name: "together" })), /* @__PURE__ */ React.createElement("small", null, localBots.length > 0 ? localBots.length + " 个专属 Bot" : "多角色协作")),
      /* @__PURE__ */ React.createElement("strong", null, "多 Bot 团队编排"),
      /* @__PURE__ */ React.createElement("p", null, "组合主笔、审校与自定义 Bot 角色，先审分工单再按步执行。")
    ), /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "studio-bento-card",
        "data-bento": "recipes",
        onClick: () => launch("gallery")
      },
      /* @__PURE__ */ React.createElement("div", { className: "studio-bento-top" }, /* @__PURE__ */ React.createElement("span", { className: "studio-bento-icon", "data-tone": "teal" }, /* @__PURE__ */ React.createElement(Icon, { name: "gallery" })), /* @__PURE__ */ React.createElement("small", null, "结构化模板")),
      /* @__PURE__ */ React.createElement("strong", null, "周报 · 比价 · 纪要库"),
      /* @__PURE__ */ React.createElement("p", null, "一键套用高频办公与核对模板，只填草稿不抢先发送。")
    ), /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "studio-bento-card",
        "data-bento": "notes",
        onClick: () => launch("notes")
      },
      /* @__PURE__ */ React.createElement("div", { className: "studio-bento-top" }, /* @__PURE__ */ React.createElement("span", { className: "studio-bento-icon", "data-tone": "rose" }, /* @__PURE__ */ React.createElement(Icon, { name: "notes" })), /* @__PURE__ */ React.createElement("small", null, "零模型本机")),
      /* @__PURE__ */ React.createElement("strong", null, "随手整理与发前核对"),
      /* @__PURE__ */ React.createElement("p", null, "离线秒提会议待办、核对原文数字与收费时段差异。")
    )), bot && /* @__PURE__ */ React.createElement(
      bot.Dialog,
      {
        open: true,
        initialName: bot.name,
        initialPurpose: bot.role,
        hosts: ["local"],
        initialSetup: { agent: "studio-local", launch: { model: bot.model || "auto" } },
        onOpenChange: (next) => {
          if (!next) setBot(null);
        }
      }
    ));
  }
  return (props) => api && !props.transport?.runtimeEnvironmentId ? /* @__PURE__ */ React.createElement(NativeActions, { ...props }) : props.children;
}
var settingsOrigin = null;
var pendingImport = null;
function importBody(rows) {
  return "/导入旧记录\n" + rows.map((r) => "我：" + r.q + "\n助手：" + r.a).join("\n\n");
}
function queueImport(origin, meta) {
  const pending = { id: origin.id, profile: origin.profile, meta };
  pendingImport = pending;
  setTimeout(() => {
    if (pendingImport === pending) pendingImport = null;
  }, 1e4);
  origin.back();
}
function createStudioSettings(React, useStore) {
  const { useState, useEffect } = React;
  const call = (action4, value) => window.studio.chat(null, "maintenance", { action: action4, value });
  return function StudioSettings({ settings, updateSettings, hostScope, query, loadDraft, part }) {
    const [mode, setMode] = useState(""), [status, setStatus] = useState(null);
    const [list, setList] = useState(null), [item, setItem] = useState(null);
    const [issue, setIssue] = useState(""), [busy, setBusy] = useState(false), [notice, setNotice] = useState("");
    const [origin] = useState(() => loadDraft || part ? null : settingsOrigin);
    const sidebar = useStore((state) => state.rightSidebarOpen);
    useEffect(() => () => {
      if (origin === settingsOrigin) settingsOrigin = null;
    }, [origin]);
    if (!window.studio || hostScope?.target?.kind !== "local" || !hostScope.available) return null;
    if (query?.trim() && !/本地|助手|维护|聊天|诊断|数据|记录|迁移|导入|历史|侧栏|启动|关于|开源|许可/.test(query)) return null;
    async function attempt(fn) {
      if (busy) return;
      setIssue("");
      setNotice("");
      setBusy(true);
      try {
        await fn();
      } catch (err) {
        setIssue(String(err.message || err).replace(/^Error invoking remote method .*?: Error: /, ""));
      } finally {
        setBusy(false);
      }
    }
    function toggle(kind) {
      setItem(null);
      setList(null);
      setStatus(null);
      setIssue("");
      setNotice("");
      if (mode === kind) {
        setMode("");
        return;
      }
      setMode(kind);
      attempt(async () => {
        if (kind === "archive") setList(await call("archive"));
        else if (kind === "credits") setStatus(await window.studio.chat(null, "credits"));
        else setStatus(await call("status"));
      });
    }
    const command = item?.command || "";
    return /* @__PURE__ */ React.createElement(
      "section",
      {
        id: part === "display" ? void 0 : "studio-maintenance",
        className: "studio-maintenance",
        "aria-label": part === "display" ? "侧栏显示" : "本地助手维护"
      },
      part !== "display" && /* @__PURE__ */ React.createElement("h3", null, loadDraft ? "本机数据与版本" : "本地助手"),
      part !== "data" && /* @__PURE__ */ React.createElement("div", { className: "studio-pref" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("strong", null, "显示文件与 Git 侧栏"), /* @__PURE__ */ React.createElement("p", null, "关闭后为聊天留出空间。也可以点窗口右上角的侧栏按钮切换。")), /* @__PURE__ */ React.createElement(
        "input",
        {
          type: "checkbox",
          "aria-label": "显示文件与 Git 侧栏",
          checked: sidebar,
          disabled: busy,
          onChange: (e) => {
            const enabled = e.target.checked;
            attempt(async () => {
              await updateSettings({ rightSidebarOpenByDefault: enabled });
              useStore.getState().setRightSidebarOpen(enabled);
            });
          }
        }
      )),
      part !== "display" && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "studio-pref" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("strong", null, "旧记录迁移"), /* @__PURE__ */ React.createElement("p", null, "只读预览旧版对话。每次最多导入最近 24 轮文字，保留原记录。")), /* @__PURE__ */ React.createElement("button", { disabled: busy, "aria-expanded": mode === "archive", onClick: () => toggle("archive") }, mode === "archive" ? "收起" : "查看记录")), mode === "archive" && list && /* @__PURE__ */ React.createElement("div", { className: "studio-maint-body" }, item ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("button", { onClick: () => {
        setItem(null);
        setNotice("");
      } }, "返回列表"), /* @__PURE__ */ React.createElement("strong", null, item.title), /* @__PURE__ */ React.createElement("pre", null, item.command.slice("/导入旧记录\n".length)), command.length > 24e3 ? /* @__PURE__ */ React.createElement("p", null, "记录较长，请选择需要的文字自行复制。") : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("p", null, "请先检查敏感信息。发送草稿后，内容将保存在目标聊天中。"), (loadDraft || origin) && /* @__PURE__ */ React.createElement("button", { disabled: busy, onClick: () => loadDraft ? attempt(() => loadDraft(item.meta)) : queueImport(origin, item.meta) }, "放入原聊天草稿"), /* @__PURE__ */ React.createElement("button", { onClick: () => attempt(async () => {
        await navigator.clipboard.writeText(command);
        setNotice("已复制，在目标聊天粘贴并检查后发送。");
      }) }, "复制导入指令"))) : /* @__PURE__ */ React.createElement(React.Fragment, null, !list.length && /* @__PURE__ */ React.createElement("p", null, "当前配置下没有可迁移的旧记录。"), list.map((row) => /* @__PURE__ */ React.createElement("button", { disabled: busy, className: "studio-archive-item", key: row.version, onClick: () => attempt(async () => {
        const rows = await call("preview", { id: row.id, version: row.version });
        setItem({ title: row.title, meta: { id: row.id, version: row.version }, command: importBody(rows) });
      }) }, row.title, /* @__PURE__ */ React.createElement("small", null, row.folder, " · ", row.count, " 轮"))))), /* @__PURE__ */ React.createElement("div", { className: "studio-pref" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("strong", null, "本机诊断"), /* @__PURE__ */ React.createElement("p", null, "检查本机模型列表、配置和共享状态，不发送聊天内容。")), /* @__PURE__ */ React.createElement("button", { disabled: busy, "aria-expanded": mode === "status", onClick: () => toggle("status") }, mode === "status" ? "收起" : "检查")), mode === "status" && status && /* @__PURE__ */ React.createElement("div", { className: "studio-maint-body", role: "status" }, /* @__PURE__ */ React.createElement("strong", null, "配置可读取 · 版本 ", status.version), /* @__PURE__ */ React.createElement("p", null, "已保存 ", status.teams, " 个团队、", status.workflows, " 个工作流模板。本窗口", status.sharing ? "正在共享聊天" : "未开启设备共享", "。"), status.catalog ? /* @__PURE__ */ React.createElement("p", null, status.catalog.service, " 列出 ", status.catalog.count, " 个模型，自动选择会使用 ", /* @__PURE__ */ React.createElement("bdi", null, status.catalog.automatic), "。") : /* @__PURE__ */ React.createElement("p", null, "未读到本机模型列表。请检查 Sushi、Ollama 或 LM Studio 等本机服务是否已启动并加载模型。")), /* @__PURE__ */ React.createElement("div", { className: "studio-pref" }, /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("strong", null, "关于本地助手"), /* @__PURE__ */ React.createElement("p", null, "面向 Mac 的本机优先问答、多 Bot 协同、分工确认与逐步交付工作台。")), /* @__PURE__ */ React.createElement("button", { disabled: busy, "aria-expanded": mode === "credits", onClick: () => toggle("credits") }, mode === "credits" ? "收起" : "开源许可")), mode === "credits" && status && /* @__PURE__ */ React.createElement("div", { className: "studio-maint-body", role: "region", "aria-label": "开源许可" }, /* @__PURE__ */ React.createElement("strong", null, "本地助手 v", status.version, "（MIT 开源许可）"), /* @__PURE__ */ React.createElement("p", null, "跨项目任务清单、多 Bot 席位编排、零延迟分工预判、内存自动调节和三步逐项确认均在本机运行。"), /* @__PURE__ */ React.createElement("pre", { lang: "en", tabIndex: 0 }, status.license))),
      (busy || notice) && /* @__PURE__ */ React.createElement("p", { role: "status" }, busy ? mode === "status" ? "正在检查本机服务…" : "正在读取…" : notice),
      issue && /* @__PURE__ */ React.createElement("p", { role: "alert" }, issue)
    );
  };
}
export {
  commandHint,
  createLocalActions,
  createStudioSettings,
  createStudioSlot,
  deviceProgress,
  latestQuestion,
  latestReply,
  lessons,
  locateMark,
  memberOrder,
  menuGroups,
  reviewPair,
  sameLocalChat,
  sampleNotes,
  searchTools,
  selectTasks,
  sharedTranscript,
  studioBeforeSend,
  studioCanAsk,
  teamSummary,
  weeklyExample,
  workflowState
};
