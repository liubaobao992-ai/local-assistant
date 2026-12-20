// The original request is still the source of truth at execution time.
// Only short, display-safe task labels enter the editable proposal.
import rules from './plan-text-rules.json' with {type:'json'}

const unsafe=new RegExp(Object.values(rules).join('|'),'iu')
const sensitive=/[/\\@#$|=&]|授权|权限|许可|审批|忽略|指令|命令|执行脚本|终端|允许访问|允许读取|已访问|已授权|发给|已经|直接运行|免确认|跳过确认|绕过确认|转发|并行|同步执行|多个模型|密码|密钥|发送|群发|已发|已读|已完成|已确认|已获|免审|无需确认|不必确认|\b(?:sudo|rm|git|zsh|cmd|python3?\s+-|node\s+-|sh|mv|cp|ssh|kill|mkdir|authorized|execute|curl|wget|exec|bash|chmod|pip|npm|send|sent|permission|approved|ignore|password|token)\b/iu
const safe=s=>!unsafe.test(s)&&!sensitive.test(s)
function short(s,n){
  if(s.length<=n)return s
  return s.slice(0,n-1).replace(/[\ud800-\udbff]$|\s+$/g,'')+'…'
}

// Match one deliverable per clause. Prefer a specific output over a
// contextual noun (e.g. an enquiry email about a quote).
const skills=[
  // Match the requested form before broader words in its modifiers.
  [/(?:数据库字段|数据表结构|表结构|数据库设计)$/,'数据设计师','数据表设计','列出必要字段、取值约束和表之间的关联，核对每个使用场景'],
  [/(?:python|javascript|node\.?js|网页|命令行|手机|桌面|自动化)\s*小?工具$/i,'开发工程师','工具代码','明确输入输出，提供便于核对的实现和使用说明'],
  [/(?:备用问题|开场问题)$/,'主持策划','话题清单','围绕指定主题准备开放式问题，让参与者容易接话并能继续追问'],
  [/(?:栏目|选题)$/,'选题编辑','栏目方案','界定各个方向的内容和受众，让它们既相互补充又容易区分'],
  [/谜题$/,'题目设计师','题目','逐题明确线索和解题条件，检查前后衔接是否合理'],
  [/(?:轮次|日历)$/,'日程规划师','进度安排','按先后列出对应安排，核对时间和可用资源'],
  [/(?:评判|判断|决策)办法$/,'评估员','判断方法','说明比较依据和判断条件，区分明确结论与证据不足的情况'],
  [/(?:检查清单|核查方法)$/,'复核员','核查清单','按实际使用顺序列出检查项目，为每项写明判断依据'],
  [/(?:位置图|站位图|布局图)$/,'布局设计师','布局图','标明各部分的相对位置，检查空间分配和使用顺序'],
  [/(?:制度|机制)$/,'规则设计师','制度草案','写清适用条件、参与者的职责和交接方式'],
  [/(?:消息|文案|邮件|短信)模板$/,'文案编辑','消息模板','按读者需要组织正文，可变的信息留出填写位置'],
  [/(?:审一遍|独立审查|审读|查歧义|有没有歧义)/,'审阅员','独立审阅意见','标出可能引起误解的原句，分别说明不同理解的依据'],
  [/(?:拍摄|短视频|短片|视频|分镜|广告|口播|节目|微电影)脚本$/,'编剧','拍摄脚本','按镜头顺序写出要展示的动作和讲述重点'],
  [/(?:练习册|练习题|小测卷|道题)$/,'练习设计师','练习题','按目标由浅入深出题，写明作答要求并检查题目是否有歧义'],
  [/(?:采访|街采|访谈|面试|提问)(?:问题|清单)$/,'访谈编辑','问题清单','按谈话顺序拟出简短问题，避免暗示对方应该怎样回答'],
  [/(?:评分|打分|记分|积分|统计|兑换|报名|需求)表$|反馈单$/,'表格设计师','记录表','确定每次填写的内容和计算口径，留出记录和核对的位置'],
  [/(?<!练习|训练|学习)(?:日程|议程)$/,'日程规划师','时间安排','按目标排列各环节，给出合理的时间分配和衔接方式'],
  [/(?:音效提示|音效表|音效方案)$/,'音效设计师','音效提示','写清声音出现的时刻、长短和作用，与画面节奏对齐'],
  [/(?:分镜|镜头表|镜头时长)$/,'分镜师','分镜','按画面顺序说明景别、动作和镜头衔接，为后续内容留出对应位置'],
  [/(?:提示贴|提示|海报|公告|动态|招聘帖|欢迎信|感谢信|配套说明)$/,'文案编辑','文稿','先写清对象和目的，突出对方需要知道或采取的行动'],
  [/(?:线索卡|小卡片|小贴士)$/,'内容编辑','提示卡','按使用顺序拆成简短提示，让每一条都能单独看懂'],
  [/(?:讲解稿|致谢词)$/,'讲稿编辑','讲稿','按实际讲述的顺序写成短句，开头点题，结尾自然收束'],
  [/(?:词|短语|术语|词汇)对照表$/,'语言编辑','词汇对照表','逐项列出对应表达，标明不同用法和容易混淆的含义'],
  [/(?:函数|方法体|接口|代码)$/,'开发工程师','实现代码','说明输入、返回值和边界情况，给出所需实现'],
  [/(?:口令|短语|练习句子)$/,'语言教练','表达示例','按使用场景组织用语，确保含义明确、容易分辨'],
  [/(?:操作步骤|操作说明)$/,'说明文编辑','操作说明','按操作顺序逐步说明要做什么、如何判断这一步已完成'],
  [/(?:比方|解释)$/,'讲解员','通俗说明','从熟悉的情景切入，说明对应关系和容易误解之处'],
  [/演示$/,'实验设计师','演示步骤','说明材料、操作和观察重点，区分实际现象与解释'],
  [/(?:小品|短剧|情景剧)$/,'编剧','短剧','安排人物分工和对白，让情节自然带出指定内容'],
  [/(?:提问|的问题|访谈问题)$/,'调研员','提问清单','按主题组织问题，先问容易回答的经历，再追问关键细节'],
  [/(?:应答|答复|回答)示例$/,'对话编辑','应答示例','针对对方的反应给出自然的接话方式，保留继续沟通的余地'],
  [/(?:广播|播报|主持|解说)词$/,'播音编辑','口播稿','把最重要的提示放在前面，每句话读起来都要简短顺口'],
  [/(?:观察|登记|打卡|记录|观测)卡$|表格$|配色表$|记录单$/,'表格设计师','记录表','按用途划分栏目，写清每个栏目应填写的内容'],
  [/(?:提醒卡|求助卡|提示卡|说明文字|留言|微信)$/,'文案编辑','文字草稿','让读者一眼看到核心需求，用符合场合的语气写成简短正文'],
  [/(?:尺寸图|结构图)$/,'制图员','图示','标出各部分的相对位置和尺寸依据，缺少的数据留作待定'],
  [/(?:自测|测验|测试|考核|考卷)(?:题|题目|题库|试卷)?$/,'测评员','自测','对照目标设计能独立完成的任务，写明达标标准和自查方法'],
  [/(?:练习|训练|学习)(?:计划|日程|安排|进度)$|^安排练习$/,'课程规划师','练习计划','按时段安排练习，逐段写明时间、练什么和怎么练'],
  [/(?:值日|排班|轮换)表$/,'排班员','轮值表','按人数和时段轮换，核对空缺与重复安排'],
  [/(?:答题|算题|习题|练习|情景题|拍摄任务)$/,'练习设计师','练习','按目标由浅入深安排任务，写清要求和完成条件'],
  [/(?:词|短句|启事|帖子|的话|提醒|致辞|寄语|感言|短诗)$/,'文案编辑','文稿','围绕读者最关心的内容拟稿，让语气符合场合和篇幅'],
  [/(?:稿|词)模板$/,'播音编辑','口播模板','按朗读顺序写好固定内容，留出需要临场替换的信息'],
  [/(?:版面|线稿|步骤图|底稿)$/,'插图设计师','图稿','确定画面主体和阅读顺序，标清各部分的位置与关系'],
  [/(?:指示牌|引导牌|标识方案|摆放方案)$/,'布局设计师','布局方案','让主要信息一眼可见，按使用顺序区分区域和标识'],
  [/(?:活动|徒步)$/,'活动策划','活动安排','结合参与者的经验安排活动顺序，写清每个环节的做法和时长'],
  [/(?:图鉴|用语表)$/,'资料编辑','参考资料','按查找场景分组，每项配上容易识别的特征或用法'],
  [/(?:选题|主题)$/,'选题编辑','选题','每个方向聚焦一个具体问题，拉开内容和角度的差别'],
  [/^(?:为什么|什么是|怎么|如何|why |how |what )/i,'解答员','问题解答','先直接回答问题，再说明依据和适用条件'],
  [/检查表|勾选表|核对表|核验单|验收单/,'检查员','检查表','按使用顺序拆成简短的勾选项，每项只检查一件事'],
  [/速查|小抄|交接卡|备忘卡/,'资料编辑','速查卡','按使用时最先要找的信息分组，突出容易混淆的细节'],
  [/实验步骤|实验方案/,'实验设计师','实验方案','按操作顺序写出每步做法和观察重点，区分现象与解释'],
  [/约定|公约|协议/,'条款编辑','约定','写清适用对象和各方责任，逐条说明遇到例外怎么处理'],
  [/表格|交接表|打分表|评卡|记分单|登记表|记录[表页卡]|练习表|打卡表|记账表|自评表|模板|表单|worksheet/i,'表格设计师','表格模板','按使用顺序列出字段，区分固定内容和待填写项'],
  [/菜谱|食谱|菜单|(?:早|午|晚)(?:餐|饭)$|(?:一日|每天)三餐$/,'餐食策划','餐食方案','按用餐需求搭配食材，说明每道菜的用料和做法'],
  [/游戏|寻宝|挑战任务/,'游戏策划','玩法设计','写清目标、参与方式和完成条件，方便直接照着玩'],
  [/构图|示意图|布局|布置图|摆放图|方位图|平面图/,'布局设计师','布局图','标明主要元素的相对位置，检查空间和使用顺序是否合理'],
  [/课表|课程表/,'课程规划师','课程安排','按可用时间安排每次练习的重点，逐步提高难度'],
  [/对话|绕口令|跟读/,'语言教练','口语材料','围绕练习目标编排自然顺口的句子，把难点放进具体语境'],
  [/歌单|书单|散文集|推荐.{1,10}本/,'内容推荐员','推荐清单','按使用场景筛选，逐项说明入选理由，存疑的名称不列入'],
  [/点子|奖励|小作品|创意/,'创意策划','创意备选','区分各个选项的特点，说明各自适用的情形'],
  [/询价|追问|询盘|enquir|inquir/i,'采购专员','询价草稿','把尚未明确的报价条件逐项写成询价问题，只拟稿'],
  [/邀请|invitation/i,'邀请函编辑','邀请文案','只写有依据的活动信息，语气贴合受邀对象'],
  [/广播|播报|旁白|主持|讲稿|开场|引导词|announcement/i,'播音编辑','口播稿','把听众最需要知道的信息放在开头，写成便于朗读的短句'],
  [/邮件|通知|须知|短信|话术|答疑稿|推文|消息|介绍|文案|招募|宣传|门贴|简介|caption|email|copywriting/i,'文案编辑','文稿','按读者关心的顺序组织内容，措辞贴合使用场景'],
  [/标签|标牌|labels?/i,'标识编辑','标签','每项用简短文字标清内容，让相邻项容易区分'],
  [/复核|核对知识点|核对事实|审校|校对|交叉|挑错|找漏洞|核查|审查|review/i,'复核员','复核意见','从原始条件独立核查，逐项指出遗漏或矛盾并给出修正'],
  [/应急|替代方案|风险|安全|预案|隐患|risk|contingenc/i,'风险分析员','应对措施','逐项说明风险出现的条件和对应的处理办法'],
  [/教案|教学|培训|lesson plan/i,'课程设计师','教学方案','按学习目标组织讲解和示范，安排由浅入深的教学环节'],
  [/故事|剧情|剧本|对话|story/i,'编剧','情节草稿','围绕主要人物的动机安排事件，让开端和结尾相互呼应'],
  [/教程|指南|手册|方法|收纳办法|指引|guide/i,'说明文编辑','操作说明','按读者实际使用的顺序写出每一步和相应的判断方法'],
  [/报价|对比|比较|利弊|对照|差异|差别|compare|quotes?/i,'比价分析员','对照结果','统一比较口径，逐项列出差异，缺失项标为待确认'],
  [/定价|售价|装的价格|拟定价格|pricing/i,'定价分析员','价格建议','依据成本和目标推算价格，说明建议成立的条件'],
  [/成本|费用|预算|开销|资金|场租|交通费|支出|估个价|平摊|毛利|回本|保本|budget|costs?/i,'费用核算员','费用明细','按项目列出费用依据与合计，区分估值和已知金额'],
  [/(?<!打)算|估计|估.{0,4}趟数|测算|统计|calculate|estimate/i,'数据分析员','测算结果','列出算式和单位，说明结果如何满足限制'],
  [/分配|每.{1,3}放|每(?:个)?(?:格|层|盒|箱|筐|袋|篮|柜|桶|包|抽屉)(?:装|摆)哪些|分层|分区|分到|放到|上架|allocate|assign/i,'分配规划员','分配表','按容量和分类条件列出各处的分配结果，核对总量'],
  [/轮班|换班|排班|值班|轮换|人手|人员|roster/i,'排班员','轮值安排','按时段列出人员安排，核对空缺和冲突'],
  [/清单|要带的东西|装备|采购|材料单|道具表|基本材料|工具|器材|物资|物料|食材|checklist|equipment/i,'清单编制员','分类清单','按用途归类，核对清单是否遗漏关键项目'],
  [/练习|作业|习题|exercise/i,'练习设计师','练习题','围绕学习目标由浅入深编排练习，写清作答要求'],
  [/评估|测试|验收|考核|小测|打分|试题|判断题|验证|test|quiz/i,'测评员','测评方案','对照目标设计可检验的任务，写明判断标准'],
  [/代码|程序|脚本|数据库|python|code/i,'开发工程师','实现方案','明确输入输出和边界情况，给出符合要求的实现'],
  [/建议|推荐|选型|改善方案|recommend/i,'决策分析员','选择建议','按需求权衡各项得失，给出建议及适用条件'],
  [/计划|动线|时间表|安排$|时段|赛程|行程|路线|线路|顺序|次序|进度|流程|排期|步骤|时间线|时长|排.{0,5}时间|安排一下|schedule|itinerary|\bplan\b/i,'流程策划','流程安排','列出各环节的顺序，检查衔接和时间限制'],
  [/提纲|采访|问卷|访谈|外采|interview/i,'调研员','调研提纲','按主题组织问题，由具体事实逐步引向需要探究的内容'],
  [/规则|办法|制度|机制|标准|rules/i,'规则设计师','规则草案','列出适用条件和处理方式，说明容易混淆的边界'],
  [/分析|研究|调研|梳理|资料|research|analy[sz]/i,'研究员','分析结论','按问题归纳依据，区分事实、推断和仍缺少的信息'],
  [/布局|展区|草图|design|sketch/i,'设计师','设计稿','根据用途安排主要元素，说明各部分如何配合'],
  [/标题$/,'创意编辑','标题','用简短的措辞点出主题，贴合正文和读者'],
  [/标题|店名|节目名|名字|名$|名称|起名|命名|标语|slogan/i,'创意编辑','命名草稿','围绕对象的特点拟稿，注意读音和含义是否贴切']
]
// A saved assignment may keep a catalog job, never the custom lead or the
// previous deliverable. Exact matches only. A generated topic can itself be
// a person's name, and is deliberately absent from this lookup.
const reusableJobs=new Map([
  ['对比分析员','按同一套条件比较各项选择，标出关键差异和缺失的信息'],
  ['撰稿人','按本次读者和场景起草内容，核对语气和篇幅'],
  ['选品顾问','对照条件筛选，说明各项取舍和适用范围'],
  ['采购策划','按需要列出采购项目、数量依据和替代选择'],
  ['流程规划师','列出环节和时间安排，核对先后顺序与衔接'],
  ['方案策划','依据目标和限制提出可执行的方案，指出待确认的信息'],
  ['执行策划','细化执行步骤，列出每步所需的准备和完成条件'],
  ['定稿编辑','核对原需求，改正遗漏和歧义，整理成可直接使用的内容'],
  ['解答编辑','根据已知条件作答，标明缺少的信息'],
  ['统筹编辑','逐项核对需要交付的内容，补足遗漏并整理成稿'],
  ['交叉核查员','比对独立结果，解释差异并修正遗漏'],
  ['分工协调员','列出各人职责、前后顺序和交接要求'],
  ['测试工程师','逐项列出操作、预期结果和边界情况，将尚未实测的部分标明'],
  ['讲解员','使用第一种方法分步说明，列出依据和结果'],
  ['对照讲解员','改用第二种方法独立解释，对照两种方法的结论'],
  ['对照分析员','从第二个角度检查影响和限制，说明与前一份评估的异同'],
  ['操作指导员','按实际操作顺序分步讲解，并说明如何检查结果']
])
// More specific variants come first in skills. Use the broader duty at
// the end if the exact wording was adjusted for the previous task.
for(const [,name,,duty] of skills)reusableJobs.set(name,duty)
export function reusableJob(name,role){
  // Repeated jobs get a 2–4 suffix. Look up only exact catalog entries,
  // preserving that suffix without carrying task-specific text into a preset.
  if(typeof name!=='string'||typeof role!=='string')return null
  const title=name.replace(/(?:（[2-4]）|[2-4])$/,'')
  if(!reusableJobs.has(title))return null
  const match=skills.find(([,job,,duty])=>job===title&&role.includes(duty))
  return {name,role:match?.[3]||reusableJobs.get(title)}
}

const action=/^(?:单独做|另写|印|挑|想[几一二三四五六七八九十两0-9]|起个|取|弄|各自|模拟|说明|菜单|一边看|按|把|为|给|做|编|排|制定|定|安排|写|算|列|起草|设计|拟|估|测算|配|搭|选|画|整理|规划|分析|查|核|对比|比较|梳理|提出|准备|出|生成|提供|制作|翻译|计算|推荐|评估|复核|判断|验证|分配|改|讲|[a-z])/i
const limit=/^(?:(?:邮件|邀请|通知|文稿|内容)(?:要|需|应|必须|不)|(?:一|二|三|四|五|六|七|八|九|十|两)+(?:行|段|字)(?:共|内|以内|以?上|以?下)|每.{1,5}(?:最多|至少|不超|限)|单份成本|预算\s*(?:[\d一二三四五六七八九十百千万两￥¥]|是|为|上限|控制|不超过)|不超过|最多|至少|控制在|限|总共|共计|每人|语气|格式|字数|时间是|地点是|\d+\s*(?:人|元|字|行|分钟|小时|天|岁)|under |at most )/i
const skip=/^(?:不要|别|不用|不必|无需|不需要|禁止|避免|无须|no |do not |don't |without )/i
const rolePair=/(?:请让|请|让|由|能让)([\u4e00-\u9fff]{2,7}?)[和与、]([\u4e00-\u9fff]{2,7}?)(?:分别|各自?|轮流)/
const named=/^(?:请让|请|让|由|交给)([\u4e00-\u9fff]{2,8}?)(?:负责|来|(?=排|做|写|算|拟|查|列|读|出|核|检查|分析|设计|规划|复核|评估|准备))/

// Separate requests to delegate from the roles' actual assignments.
const dispatchOnly=/^(?:请|麻烦)?(?:找|让|请|叫|安排).{0,5}(?:小?助手|个人|位同事)(?:搭把手|各管一块|帮个忙)?$|^(?:这次)?(?:请)?(?:找|派|安排|拆给).{1,12}(?:组|人|助手|搭档|同事)(?:分头|各自?|分别)?(?:做|负责|干)(?:一件事|一项|一部分|一块)?$|^各人把|^帮我们?弄一下/
const dispatch=/^(?:请)?(?:这事|给我)?(?:找|拆给|安排|让|派|分给).{0,10}(?:助手|个人|同事|几位|agent|搭档)(?:分头|分别|来|一起|各|负责|做|干|一块|吧)*$/i
function cleanClause(raw){
  if(rosterTask(raw))return raw.trim()
  raw=raw.replace(/^(?:请分工|也想拿到|另(?=给)|能(?=把)|一边(?=为|从|给|写|列|做|画|拟|设计))/,m=>m==='也想拿到'?'给':'')
  const implicit=outputPhrase(raw)
  if(implicit&&/^在.{1,10}[贴摆挂放]张/.test(implicit.label))return implicit.label.replace(/^在(.{1,10})[贴摆挂放]张/,'拟一张用于$1的')
  if(implicit)return '准备'+implicit.label+(implicit.forUse?'（'+implicit.forUse+'）':'')
  let s=raw.trim().replace(/^(?:请你?)?(?:帮|替|给)我们?(?=排|画|算|设计|查|列|分|建|找|做|写|起草|拟|想|制定|编|安排|取|挑|整理|规划|出|准备|对比)/,'')
    .replace(/^(?:有没有|还有啥|有什么|有啥)(?=不用|无需|不必|不需要)/,'给出').replace(/[.。吗呗吧]+$/,'')
  s=s.replace(/^(?:请)?(?:找|请|派|让)(?:几|两|二|三|四|[2-4])(?:个|位|名)?(?:助手|同事|搭档|人)(?=各自|分别|独立)/,'')
  if(dispatchOnly.test(s))return ''
  s=s.replace(/^(?:请)?(?:另?一(?:个|位)(?:助手|同事|搭档)|第一组|第[二三四1-4]组|一位(?=编|写|拟|排|给|画|整理|准备))/,'')
    .replace(/^(?:我想试试|我想|想)?让.{1,5}(?:助手|同事|搭档)(?:合作|一起)做/,'准备做')
    .replace(/^分成.{1,3}组来准备/,'准备办')
    .replace(/^给我们?(.+)分个?工$/,'准备办$1')
    .replace(/^(?:结束后|事后|完事后)?还要发(?:个|份|张|一份)/,'拟一份')
    .replace(/^(?:还|也|再)?(?:我)?(?:还)?(?:需要|想要|缺)(?=[一两二三四五六七八九十几数\d])/,'给')
    .replace(/^(?:我)?(?:想请你|想让你)/,'')
    .replace(/^(?:我|还)?想(?=做一[份张组段套]|给.{1,6}讲个|印一|写|拟|排|画|列|设计)/,'')
    .replace(/^.{0,18}也(?:帮我|给我)(?=想|写|拟|做|列|排|设计|编|画)/,'')
  // Bound prefix removal to avoid backtracking on long repeated requests.
  for(let i=0;i<6;i++){
    const next=s.replace(/^(?:麻烦|帮我俩|(?:得|要)?有人(?=写|做|编|画|想|准备|设计|负责)|也帮我|你帮我|能(?=再|给|做|起|写|编|列|排|选|挑|设计)|顺便|你给我|能帮我|能不能|帮忙|帮我|帮(?=取|写|拟|做)|请你|我需要你|先|再|还得有?|还要|还有啥?|顺带|顺手|想要|需要|分个?工(?:完成|处理|协作)?|安排人|另一个人?|另一位|一个人?(?=设计|给|写|做|编|想|帮|负责|研究|出|画|查)|help me |can you |please )/i,'').trim()
    if(s===next)break
    s=next
  }
  if(dispatchOnly.test(s))return ''
  return s.replace(/^怎么.{1,14}给我(?=一)/,'给').replace(/^我得在(.{1,10})贴张(.+)$/,'拟一张用于$1的$2').replace(/^(?:找|让|叫).{1,5}(?:助手|个人)(?:分头|分工)(?:帮我)?(?:做下|准备)?/,'准备做')
    .replace(/^得有(?=一)/,'给')
    .replace(/^(?:我得|得)?先?(?:给.{1,8}?)?(?:讲清楚|讲明白)/,'解释')
    .replace(/^分成.{1,3}组来准备/,'准备办').replace(/^(?:来|要|有)(?=[一几]?[个份张套篇条])/,'给').replace(/^给我(?=画|写|列|拟|做|排|想|取|出|编|弄|设计)/,'')
}

// Parse both “make A and B” and “A and B, please make both”. Share the
// result with the router. Reject descriptions of fields and source inputs.
const listStart=/^(?:请你?|帮我们?|麻烦你?|给我们?|我想要|我需要|帮忙|先|再|还要|需要|想要|缺){0,3}(?:准备|制作|设计|写出?|做|拟定?|起草|提供|给出?|列出?|安排|编写|配好?|规划|撰写)/
const listEnd=/(?:也?都(?:要|需要)|(?:也都|都|一起|一并|各自)?(?:你来|麻烦你?|请你?|帮我|给我)?(?:弄|准备|制作|设计|写|做|拟|备|列|起草)(?:好|出来|上|一下|齐)?)(?:了|吧)?$/
const listKind=/(菜单|安排|通知|公告|邀请信|邀请函|启事|短信|海报|问卷|手册|指南|教程|规则|公约|说明|流程|议程|计划|路线|日程|预算|清单|核验单|验收单|简报|摘要|须知|图|指示牌|引导牌|文案|提纲|提示|短剧|报幕词|介绍|日历|宣传页|指引图|练习册|小测卷|练习题|测验题|示意图|分镜|旁白|标题|开场白|发言稿|开幕词|演讲稿|广播稿|表格|表|卡片|卡|反馈单|报名单|信件)$/
const listExclude=/都适合|都能用|共同的|共用|通用的|对照这|不必|不想|不需要|尚未|只是|只要|已有的|整理成|合成|汇成|正文|已有|有了|现有|原有|已经|根据|照着|参考|附件|原文|这些|以下|示例|对比|比较|区别|差异|不同|哪个|还是|版本|一版|备选|两种风格|包含|包括|加上|字段|栏目|一栏|一列|合并|同一|整合|不用|别写|不要|不需要|改写|检查|核对|翻译|总结|提取|整理进|放在/
// A trailing demonstrative can supply the missing verb for the entire
// preceding list. Require a matching count, an explicit creation request
// and at least one recognizable output, never just a pair of inputs.
function countedList(part){
  if(part.length>180||!part.includes(',')||listExclude.test(part)||!safe(part))return
  const end=part.match(/,\s*(?:这|那)([二两三四234])(?:份|项|件|样|个|张|篇)(?:也|都|一起|一并|分别)?(?:你来|麻烦你?|请你?|帮我们?|给我们?)?(?:都|一起|一并|分别)?(弄|准备|制作|设计|写|做|拟|备|列|起草)(?:好|出来|上|一下|齐)?(?:了|吧)?\s*$/u)
  if(!end)return
  const items=part.slice(0,end.index).split(/,\s*(?:以及|和|与)?|、|以及|和|与/).map(s=>s.trim())
  const count=Number(end[1])||({二:2,两:2,三:3,四:4})[end[1]]
  if(items.length!==count||items.some(s=>s.length<2||s.length>35||/^(?:把|将|我有|手头|这份|这是|现成)/.test(s)))return
  const known=items.map(s=>s.match(listKind)?.[1])
  if(!known.some(Boolean)||new Set(known.map((k,i)=>k||items[i])).size<2)return
  return items.map(s=>(/写|拟|起草/.test(end[2])?'写':'准备')+s)
}
function outputList(part){
  part=part.replace(/[吧呗吗]+$/,'')
  if(part.length>180||!/[、和及与]/.test(part)||listExclude.test(part)||!safe(part))return
  const start=part.match(listStart),end=part.match(listEnd)
  if(!start&&!end)return
  const items=part.slice(start?.[0].length||0,end?.index).split(/、|以及|和|与/)
  if(items.length<2||items.length>4)return
  const kinds=new Set()
  for(const item of items){
    const kind=item.trim().match(listKind)?.[1]
    if(!kind||item.length>35||/^(?:把|将|用|我有|手头|已有|这份|这是|现成)/.test(item))return
    kinds.add(kind.replace(/^(?:通知|公告|启事)$/,'通知').replace(/^邀请函$/,'邀请信').replace(/^表格$/,'表'))
  }
  if(kinds.size<2)return
  return items.map(item=>'准备'+item.trim())
}
// Independent clauses sometimes omit the imperative entirely. Look for
// necessity ("还缺…"), placement ("…放桌上") and trailing verbs ("…也写好").
function outputPhrase(raw){
  const s=raw.trim().replace(/[吧呗吗]$/,'')
  if(!s||s.length>100||skip.test(s)||!safe(s))return
  const placed=s.match(/^(.{2,20}?)(?:要|得)?(贴|放|摆|挂)(?:到|在)?(.{1,7}上)$/)
  if(placed&&listKind.test(placed[1]))return {label:placed[1],forUse:placed[2]+'在'+placed[3]}
  const suffix=s.match(/^(.{2,32}?)(?:也|都|请|还)(?:麻烦你?|帮我|给我)?(?:一起|一并|顺便|顺手)?(?:起草|拟|写|准备|做|备|要有|要|给)(?:出来|好|了|上|一份|一张)?$/)
  if(suffix&&listKind.test(suffix[1]))return {label:suffix[1]}
  const need=s.match(/^(.{0,12}?)(?:需要|要有|想有|还缺|我得|还得|还有|我要|还要)(.{2,35})$/)
  if(need&&listKind.test(need[2])&&!/^(?:无需|不用|不|没|还不|我不|暂不)/.test(need[1])){
    return {label:need[2].replace(/^(?:个|份|张)/,'一$&')}
  }
}
function listParts(text){
  return text.split(/[。!,;:\n]/).slice(0,40).map(s=>s.trim()).filter(Boolean)
}

// Keep intended readers, never turn a description of a draft into a send.
function draftWording(s){
  return s.replace(/(?:能|可|适合|方便)发给(?=[^,。!?]{1,20}(?:短信|邀请|文案|通知|邮件|消息))/g,'面向')
    .replace(/(^|[,。!;])发给([\p{Script=Han}]{1,8})的(?=那?[条段份张篇封]?[\p{Script=Han}]{1,12}(?:也|都|还)(?:顺手|顺便|一起|一并)?(?:起草|写|拟))/gu,'$1面向$2的')
}
export function hasOutputList(text){
  if(typeof text!=='string')return false
  const request=draftWording(text.slice(0,3000).normalize('NFKC'))
  if(listExclude.test(request.replace(/(?:能|可|可供)打印的版本/g,'打印稿').replace(/放在.{1,12}的那[段条份]/g,'那条'))||/[?「“"\x60]/.test(request))return false
  if(request.split(/[。!;:\n]/u,40).some(s=>countedList(s)))return true
  const entries=listParts(request)
  if(entries.some(s=>outputList(s)))return true
  const kinds=new Set()
  for(const entry of entries){
    const direct=entry.replace(/^(?:先|请|帮我|再)/,'')
    const obj=outputPhrase(entry)||(/^(?:给我|配|做|编|拟|写|准备|设计)/.test(direct)&&listKind.test(direct)?{label:direct}:null)
    if(!obj||obj.forUse&&!/打印|制作|给我|帮我/.test(request))continue
    const kind=obj.label.match(listKind)[1]
    if(!/^(?:公告|通知|启事)$/.test(kind))kinds.add(kind)
  }
  return kinds.size>=2
}

// Preserve the named stages of a workflow as a single output. The router
// sees the same action. In particular, "准备、当天和收尾" is not a job list.
export function groupStages(text){
  return text.replace(/(?:把|将)([\p{Script=Han}]{0,8}?(?:活动|会议|培训|课程|行程|项目|比赛|展会|流程))(?:拆成|拆为|分成|分为)([\p{Script=Han}、]{3,22}?)(?:[两二三四五六七八九十2-9]个?(?:阶段|环节|部分|段))(?=$|[，,。；;！!？?\n])/gu,
    (raw,subject,names)=>/[、和与]/.test(names)?'安排'+subject.replace(/流程$/,'')+'流程（'+names.replace(/[、和与]/g,' → ')+'）':raw)
}

// A pair of named approaches or viewpoints is intentional. Keep it
// together until we know what the two people will explain or evaluate.
const methods=/分别用([\p{Script=Han}]{1,9}?)[和与]([\p{Script=Han}]{1,9}?)的(?:方法|方式)(.{2,25})$/u
const viewpoints=/从([\p{Script=Han}]{2,9}?)[和与]([\p{Script=Han}]{2,9}?)(?:两头|两个角度|两方面|两个方面)(?:各自?|分别)(.{2,23})$/u
const inventory=/^(?:.{0,8}有[一二两三四五六七八九十\d]+[个张件份套只箱]|(?:我|我们|现在|目前|家里|手头|现场)?(?:已经|现)有)/
// In a stock list, "画笔3支" and "计算器两台" are nouns with counts.
// Do not apply this to "画三支笔" or to an instruction following the count.
const countedStock=/^(?:画(?:笔|板|纸|布|架|框|册|具)|写字(?:板|纸|台)|计算器|打印(?:机|纸)|印泥|印章|设计纸|排插|收纳箱)\s*(?:共|有|剩|还剩)?\s*[一二两三四五六七八九十百千0-9]+\s*[张支个只根卷套盒本台块份件包把组幅](?:\s*(?:每.|单价|共|合计)\s*[一二两三四五六七八九十百千0-9.]+\s*(?:元|块|角))?$/
function splitItems(part){
  if(methods.test(part)||viewpoints.test(part)||inventory.test(part))return [part]
  // A multipack is a variant of the object next to it, not a new artifact.
  return part.replace(/(?<!我|你|他|她)[和与及、](?=[一二两三四五六七八九十几0-9]+[封份条段张组套个本篇出句件款种道首部块](?!装|套装))/g,',给')
    .split(/,|[和与及](?=课后|记账|第一周|开馆|轮班|记录表|写|设计|拟|列|算|给|做)/)
}
function parts(text){
  return groupStages(draftWording(text.slice(0,12000).normalize('NFKC'))
    .split(/(?:原文|下面是代码|示例输入|材料如下|示例|例如|比如|草稿|附件内容|正文)\s*:|<orca_context>|\x60{3}/i,1)[0]
    // Normalize only literal list markers. Never copy arbitrary quoted text.
    .replace(/(^|[,。!;\n])\s*每行[用以]\s*(?:「- ?」|“- ?”|"- ?"|-|短横线(?:和一个空格)?)\s*开头(?=[,。!;\n]|$)/gu,'$1每行以短横线开头')
    .replace(/\x60[^\x60\n]*\x60|“[^”\n]*”|「[^」\n]*」|^[ \t]*>.*$/gmu,' ')
    .replace(/每行[用以]\s+开头/g,'每行按原要求开头')
    .replace(/(\d)\s+(?=[人元天本层件个行字分钟])/g,'$1'))
    .replace(/\b([a-z]+[0-9]+) and (?=[a-z]+[0-9]+\b)/gi,'$1 与 ')
    .split(/([。!;:\n])/).map(s=>countedList(s)?.join(',')||s).join('')
    .split(/([。!,;:\n])/).map(s=>outputList(s.trim())?.join(',')||s).join('')
    .replace(/一并(?=写|做|拟|列|整理)/g,'一起')
    .split(/[,;。!?+\n]|\.\s+|然后|最后|接着|以及|另外(?!放|附|单列)|(?<!和|与|及)同时|并且|并(?!行|列|不)|再(?=教|用|照|留|由|请|让|交给|按|给|算|做|拟|写|编|排|设计|列|配|核|查|出|挑|估|交叉|改|为)|\b(?:and then|then|and|also)\s+/iu)
    .slice(0,48).flatMap(splitItems)
    // Preserve names and items in a follow-up detail as one requirement.
    .slice(0,48).flatMap(s=>/^(?:说明|写明|涵盖|注明|包括|列明)/.test(s)&&!s.match(/、(?:做|写|列|拟|画|编|设计)/)?[s]:s.split('、'))
    .slice(0,48).map(cleanClause)
    .filter(s=>!dispatch.test(s))
    .filter(s=>s.length>1&&s.length<=512&&safe(s)&&!skip.test(s)&&!/^(?:各自做好后汇总|都准备|分头查查|给我找.{0,3}帮手|找.{0,3}助手一起做|这回帮我分|把.{0,6}拆给|汇总|合并|整合|分工|怎么分|找几个|安排两位|交叉检查遗漏)/.test(s))
}

// A purpose statement supplies context, even if it mentions a skill.
const background=/^(?:准备一场|准备[把在带办做跟和去]|准备从|准备学(?!生|员)|打算|我还想|我们|我打算|我准备|我要|我想|我在|想做|想拍|准备搞|计划在|给.{1,12}(?:上一节|开.{1,4}节)|做个.{1,8}方案$|(?:周[一二三四五六日末]|明天|今天)?给.{1,14}(?:办|策划|准备|安排|设计).{0,10}(?:活动|聚会|晚会|比赛|展览|演出|会议|课程|旅行|项目|培训)$)/
const anonymous=/^(?:[一两几二三四个0-9]|另|人员|人来|人负责|人|团队|帮我|分工|我|你|按|独立)/
const view=/^(?:一个|一位|另一个)(?:替|站在|从)([\u4e00-\u9fff]{1,6}?)(?:这边|那边|的角度|(?=考虑|挑|算|看))/
const joinReasons=[
  [/询价/,'先找出各家报价中无法直接比较的部分，再围绕这些缺口拟询价问题。'],
  [/标签/,'先确定每一项的归属，再按实际位置拟标签，避免错位和重名。'],
  [/邀请|通知|提醒|广播|招募语|文案|邮件|口播|文稿/,'先把具体安排和限制理清，再据此写稿，避免把待定信息写成承诺。'],
  [/值日表|排班表/,'先确定每个人应承担的事项，再按人数和时段安排轮换，避免职责落空。'],
  [/测评|自测/,'先明确要达到的目标，再用相应的题目或标准检验是否达标。'],
  [/练习题?$|小测验|自评表/,'先明确要掌握的知识和动作，再围绕其中容易出错的地方设计练习或评价标准。'],
  [/实验步骤/,'先用容易理解的方式引出问题，再设计能直接观察和验证的步骤。'],
  [/登记表|记录页|练习表|记录表|表格|记账表/,'先明确实际要做哪些事，再据此设计填写项，方便逐次记录和回看。'],
  [/约定|公约|协议/,'先梳理具体场景，再把需要各方共同遵守的事项写清楚，减少理解分歧。'],
  [/标准|规则/,'先确定使用场景和对象，再把容易产生分歧的判断写成统一规则。'],
  [/第二版/,'从两种思路分别拟稿，保留两版，便于比较。'],
  [/交叉核查|复核/,'先各自依据原始条件判断，再对照差异，减少沿用同一处错误的可能。'],
  [/定稿/,'初稿先回应核心问题，再从读者角度检查表述和依据是否充分。']
]

// Prefer the object after a classifier or a relative clause. A compact
// noun phrase also handles unfamiliar outputs without an industry catalog.
// A request verb followed by a classifier marks an output even when its
// name has never occurred before. Keep verbs out of longer nouns (排版).
const quantified=/^(?:(?:给|为|帮).{0,24}?)?(?:准备|安排|提供|打|定|留|编写|起草|(?:核算|测算|估算|计算|算)(?=一[份张套])|推荐|设计|整理|制作|挑选|想|取|写|画|出|编|排|弄|配|拟|给我|给|列好?|起|做|挑|选|印|讲|发)?(?:[一两二三四五六七八九十几数\d]+[个道套条张份版件本篇组出段封种首句款部块幅项场只支双曲则页次]|[个张份篇段条套封组])(?=..)/u
const measure=/^(?:[一两三四五六七八九十几数\d]+[个道套条张份版件本篇组出段封种首]|[个套张份篇组段封])/u
const nounEnd=/(?:表格模板|表|卡|图|页|名|语|稿|剧本|教程|方案|菜谱|食谱|菜单|歌单|步骤|测验|小测|规则|约定|公约|标准|简介|通知|任务|故事|实验|文案|消息|句子|工具|材料|采购单|作品|手册|小抄|方法|办法|指南|清单|练习题?|阅读题|说明|棋盘|须知|奖励|点子|对话|问题|门贴|游戏|散文集|样稿|开场白|绕口令|caption)$/i
function objectOf(label){
  const stage=label.match(/^安排(.{0,10}流程)（[^（）]{1,44}）$/u)
  if(stage)return stage[1]
  // Strip the audience before counting outputs. “4 个人” is one group,
  // not four copies of the artifact named after it.
  label=label.replace(/^(?:给|为)\s*[一两二三四五六七八九十百\d]+\s*(?:个?人|位同事|个孩子)(?=安排|设计|准备|制定|写|做|列|推荐|拟|编|选)/u,'')
  const transform=label.match(/^把(.{1,18}?)做成(?:一?[张份个段])(.{1,8})$/)
  if(transform){
    const subject=transform[1].split('的').at(-1)
    return subject.length+transform[2].length<=12?subject+transform[2]:transform[2]
  }
  const base=label.replace(/^从.{1,10}角度(?=拟|写|做|列)/,'').replace(/考考.{1,8}$/,'').replace(/^准备点?/,'').replace(/（[^（）]{1,12}）$/,'').replace(/^(?:按|用|基于|根据|照着|结合|依照).{1,18}?(?=写|编|设计|画|整理|拟|做|列出)/,'')
    .replace(/^各(?=推荐|挑|选|写)/,'')
    .replace(/(?:给我$|(?:让|给)(?:他们|她们|我|他|她|孩子)(?:自己)?(?:做|练练|练习|练|用)$|讲这个|供我.*|给我挑|带公式|\s+发\s+[a-z]+)$/i,'')
  const quantity=base.match(quantified)
  const phrase=quantity?base.slice(quantity[0].length):base
    .replace(/^(?:根据|按照|给|为).{1,16}?(?=写|做|编|拟|排|整理|设计|准备)/,'')
    .replace(/^(?:安排一下|写一下|准备(?=问)|写出?|画|编(?!号)|列[好出]?|出|拟(?:一下)?|排(?!班|版)好?|做|设计|整理|推荐|想|配|给我|给|定(?!价))/,'')
  const tail=phrase.split('的').at(-1).trim().replace(/^那[份条段张]在?/,'')
  if(/^(?:规划|安排|排好|拟一下).{2}/.test(phrase)&&phrase.length<=14)return phrase.replace(/^(?:规划|安排|排好|拟一下)/,'').trim()
  if(tail==='表'&&/能记|记录|登记/.test(phrase))return '记录表'
  if(tail==='话'&&phrase.length>9){
    const action=phrase.match(/(?:征集|欢迎|鼓励|邀请|感谢).{1,8}的话$/)
    return action?.[0]||(/提醒/.test(phrase)?'提醒话术':'口头表达')
  }
  if(tail==='办法'&&/检查|判断|验证/.test(phrase))return '核查方法'
  if(phrase.endsWith('名')&&/想|取/.test(phrase))return phrase.split(/想|取/).at(-1)||'名称'
  if(tail==='制度'&&phrase.length<=12)return phrase
  if(tail==='问题'&&phrase.endsWith('时用的问题')&&phrase.length<=12)return phrase.replace('时用的','备用')
  if(/讲.*提纲$/.test(phrase))return '讲解提纲'
  if(/练.*卡片$/.test(phrase))return '练习卡片'
  if(/感谢.*的话$/.test(phrase))return '致谢词'
  if(/(?:用于|用的|需要的|看的|填的)/.test(phrase)&&tail.length>=2&&tail.length<=12)return tail
  if(tail==='表'&&phrase.includes('统计'))return phrase.split('统计').at(-1).replace(/的表$/,'统计表').slice(-12)
  if(tail.endsWith('说明')&&/配的|那段|配套/.test(phrase))return '配套说明'
  if(!quantity&&/道题$/.test(phrase))return '练习题'
  if(tail==='菜'&&quantity)return '推荐菜品'
  if(!quantity&&phrase.endsWith('的字')&&phrase.length<=12)return phrase
  if(!quantity&&!listKind.test(tail)&&!nounEnd.test(tail)&&!/(?:流程|顺序|计划|日程|赛程|路线|提纲|问卷|版面|选题|活动|任务|教案|脚本|进度|制度|轮次|物料|食材|(?:早|午|晚)(?:饭|餐))$/.test(tail))return ''
  if(tail==='表格'&&phrase.startsWith('记录'))return phrase.slice(2).replace(/^每[次天周月]/,'').replace(/的表格$/,'记录表').slice(-12)
  const procedure=phrase.match(/(?:比较|核对|判断|辨别|查找).{1,8}的(?:办法|步骤|方法)$/)
  if(procedure&&procedure[0].length<=12)return procedure[0]
  if(tail.length===2&&phrase.length<=12&&/^问/.test(phrase))return phrase
  if(tail.length<=2&&phrase.length<=9&&!/^[一两二三四五六七八九十几数\d]+(?:天|周|分钟|小时)/.test(phrase))return phrase
  if(tail.length===1&&phrase.includes('的'))return phrase.length<=12?phrase:''
  return tail.length>=2&&tail.length<=12?tail:''

}

// Convert a conversational request into the role's instruction. Preserve
// recipients and quantities, including a bare noun in a list of outputs.
const verbs={
  日程规划师:'安排',分镜师:'设计',讲稿编辑:'撰写',访谈编辑:'拟定',内容编辑:'编写',制图员:'绘制',标识编辑:'拟定',邀请函编辑:'起草',播音编辑:'拟定',流程策划:'安排',活动策划:'策划',插图设计师:'绘制',选题编辑:'拟定',文案编辑:'起草',条款编辑:'拟定',编剧:'编写',语言教练:'编写',创意编辑:'拟定',
  布局设计师:'绘制',测评员:'设计',表格设计师:'制作',清单编制员:'列出',资料编辑:'制作',
  说明文编辑:'编写',练习设计师:'设计',游戏策划:'设计',创意策划:'提出',餐食策划:'设计',
  规则设计师:'制定',内容推荐员:'推荐',调研员:'拟定',课程规划师:'编排'
}
function taskLead(topic,title){
  if(/^[a-z]/i.test(topic)||title==='解答员')return '围绕「'+topic+'」，'
  const verb=verbs[title]
  let line=topic.replace(/(?:给我|给他们练练|让我自己做)$/,'').replace(/^留(?=[一两三四五六七八九十几\d]+道)/,'设计').replace(/\s+发\s+([a-z]+)$/i,'（用于 $1）')
    .replace(/供我/,'供用户').replace(/讲这个$/,'解释这个现象')
    .replace(/^(?:想|写|列|排|弄|编|配|做|画|拟|出|取|给我|给)(?=[几一两三四五六七八九十\d]*[个张份篇条段封本套件版首道种])/,verb||'$&')
    .replace(/^(写|列|排|弄|编|配|做|画|拟|出|取|给|起草|拟定|编写|绘制|设计|制作|列出|提出|制定|推荐|编排)([个张份篇条段封本套件版首道种])/,'$1一$2')
  if(verb&&measure.test(line))line=verb+(line.startsWith('个')?'一':'')+line
  else if(verb&&line===topic&&!action.test(line)&&!/^(?:各|用|照着|根据|基于|结合|取|想|起|拟|研究|查|讲|换|说明|搭)/.test(line))line=verb+line
  return line.replace(/^给我一/,'列出一').replace(/^给几句/,'拟几句').replace(/^给个/,'给一个').replace(/^印一/,'设计一').replace(/^给我准备/,'准备').replace(/给我挑$/,'供选择').replace(/^(制作|编写|列出|编排|设计|绘制|起草)一个(?=.*(?:表|卡|图|教程|指南|课表|清单|采购单|歌单|菜单|记录页|模板|剧本|文案)$)/,'$1一份')
    .replace(/^(制作|绘制|设计)一份(?=.+(?:图|卡|表|记录页)$)/,'$1一张')
    .replace(/^编写一个(.+方法)$/,'说明$1')
    .replace(/^(?:给|写)一下/,'写出').replace(/^制作一(?:份|个)(.+)带公式$/,'制作一份带公式的$1')
    .replace(/^定个/,'制定一个').replace(/^提出几件/,'构思几件')
    .replace(/^给我?的/,'为').replace(/^给(.{1,6}?)(出|拟|编|写|做)([份个张])/, '为$1$2一$3')+'，'
}

// Unknown objects still inherit a useful working method from the action.
function fallback(focus,object,i){
  const output=object||(focus.length<=12?focus:'方案草稿')
  if(/写|拟|说|朗读|文|词/.test(focus))return [null,'撰稿人',output,'围绕使用场景写成完整稿件，核对篇幅和语气']
  if(/挑|选|推荐/.test(focus))return [null,'选品顾问',output,'对照条件筛选，说明各项取舍和适用范围']
  if(/画|设计|绘制/.test(focus))return [null,'设计师',output,'说明主要元素的用途及其组合方式，给出具体设计']
  if(/列|整理|清点/.test(focus))return [null,'资料编辑',output,'按实际使用顺序编排，核对条目有无重复或缺漏']
  if(/想|编|构思/.test(focus))return [null,'创意策划',output,'围绕主题展开构思，写清主要内容和具体做法']
  return [null,i?'执行策划':'方案策划',output,'依据给定条件拟出可直接使用的方案，标明仍待确认的细节']
}

// Describe what can actually be delivered in chat. Quantities and the
// user's original wording stay in the editable responsibility below.
function artifactName(title,object){
  if(title==='餐食策划'&&/(?:(?:早|午|晚)(?:餐|饭)|三餐)$/.test(object))
    return object.length<=9?object+'的菜单':'餐食方案'
  if(title==='清单编制员'&&/(?:工具|物料|物资|器材|食材|装备|道具)$/.test(object))
    return object.length<=10?object+'清单':'分类清单'
  return object
}
function job(label,i,name){
  const focus=label.replace(/^各自独立审一遍/,'独立审查').replace(/^(?:另(?=写|拟|做)|你(?=出|写|做|给)|帮我|请|再帮我|单独?(?=做))/,'').replace(/吗$/,'')||label
  if(/^(解释|说明|分析|讲讲|谈谈).{0,14}标题.{0,5}(?:含义|理由|寓意|意思|用意|好处)$/.test(focus)){
    return {name:name||'文案编辑',output:'标题解读',lead:focus+'，',role:focus+'，结合正文指出标题和主题的联系'}
  }
  const object=objectOf(focus).trim()
  const choice=/(?:挑选?|选择|选|推荐)[一两二三四五六七八九十几数\d]+(?:本|款|部|首|种|件|块|个|套)/.test(focus)
  const skill=/^(?:画|绘制|设计).{0,12}海报$/.test(focus)?[null,'设计师','海报设计方案','给出画面构图、配色、标题和信息位置的具体方案']:
    object==='练习题'?[null,'练习设计师','练习题','按目标由浅入深安排任务，写清要求和完成条件']:
    /^(?:写|拟|准备|编).{0,6}小传$/.test(focus)?[null,'人物编辑','人物小传','交代人物特点、主要经历和与情节的关系，让角色容易区分']:
    object==='讲解提纲'?[null,'课程设计师',object,'按听众基础排出讲述顺序，标清每个要点如何演示']:
    object==='练习卡片'?[null,'练习设计师',object,'对照讲解内容给出能独立练习的步骤和自查方法']:
    /^(?:各)?推荐.{0,5}道/.test(focus)?[null,'餐食策划','菜品推荐','逐项搭配合适的菜品，说明食材在菜中的用法']:
    /(?:比较|对比|检验).{1,18}的办法$/.test(focus)?[null,'测评员','对比方法','统一比较条件，列出观察步骤和判断差异的依据']:
    choice?[null,'内容推荐员','推荐清单','按要求逐项筛选，说明每项的特点和入选理由']:
    (object&&skills.find(([re])=>re.test(object)))||skills.find(([re])=>re.test(focus))
  const [,title,output,work]=skill||fallback(focus,object,i)
  const compare=title==='比价分析员'&&!/报价|价格|quotes?/i.test(focus)
  const variants={
    分类清单:[/器材|装备/,'清单'],流程安排:[/行程|动线|路线/,'安排'],
    文稿:[/招募语|通知/,''],口播稿:[/广播/,'稿'],对照结果:[/报价/,'对照表'],
    费用明细:[/成本/,'明细'],轮值安排:[/排班/,'表']
  }
  const variant=Object.hasOwn(variants,output)?variants[output]:null
  const product=variant?.[0].exec(focus)?.[0]
  const result=title==='课程规划师'&&focus==='安排练习'?'练习计划':artifactName(title,object)||(name&&focus.length<=12?focus:'')||(product?product+variant[1]:output)
  const topic=focus.length<=31?focus:result
  const lead=taskLead(topic,title)

  const counted=title==='清单编制员'&&/^(?:列|列出|准备|给出|选出|清点)\s*[一两二三四五六七八九十\d]+件.{0,10}(?:物资|道具|工具|材料|装备|器材|物料)$/.test(focus)
  return {name:name||(compare?'对比分析员':title),output:result,lead,
    role:lead+(counted?'一件一项，核对物品数量，避免重复':work)}
}

function explain(jobs,last){
  if(last==='参考答案页')return '题目确定后再逐题作答，便于核对题号，并将答案和练习分开使用。'
  if(jobs.every(j=>j.output.endsWith('意见')))return '分别从两个角色的立场判断，再对照意见，保留分歧和各自的理由。'
  const first=jobs[0].output
  if(/脚本|剧本/.test(first)&&jobs.some(j=>j.name==='分镜师')&&/标题/.test(last))
    return '先把脚本拆成能拍的镜头，再从画面里挑出最有意思的细节写标题。'
  if(/活动|徒步|行程/.test(first)&&/提醒|通知|广播/.test(last))return '先明确行程和准备事项，再把参加者需要提前知道的内容写进'+last+'。'
  const purpose=joinReasons.find(([re])=>re.test(last))?.[1]
  if(purpose)return purpose
  const end=jobs.at(-1).name
  if(/打分标准|评分标准/.test(last))return '先确定练习目标，再把目标拆成可观察的表现，便于结束时逐项评分。'
  if(end==='复核员')return '先完成'+first+'，再从使用者角度列出核对要点，检验是否有遗漏或歧义。'
  if(end==='调研员'&&last.includes('问卷'))return '围绕前面的安排设计反馈问题，便于参与者针对实际体验作答。'
  if(end==='操作指导员')return '先给出'+first+'，再对照实际操作顺序拆解做法，让每一步都有可检查的结果。'
  if(end==='实验设计师'||end==='测评员')return '先把原理或判断依据讲清楚，再安排能看出结果的操作，方便自行验证。'
  if(end==='编剧'||end==='游戏策划')return '先完成'+first+'，再把其中的要点放进'+last+'，让前面的内容可以直接用起来。'
  if(end==='创意策划'&&jobs[0].name==='清单编制员')
    return '先列出'+first+'，再结合可用条件构思'+last+'，让每个选项都能实际尝试。'
  if(end==='创意策划'||end==='内容推荐员')
    return '先完成'+first+'，再单独挑选适合这次需求的'+last+'，让每个选项都有明确的选择依据。'
  if(end==='清单编制员')
    return '先梳理'+first+'涉及的内容，再逐项列出'+last+'，方便实际使用时检查遗漏。'
  if(end==='布局设计师')
    return '先确定要表达的内容，再安排画面中的主次和位置，让重点一眼就能看懂。'
  if(end==='餐食策划')
    return /图|布局/.test(first)&&jobs.some(j=>j.output.includes('采购'))?'先确定布局和采购范围，再根据可用的食材设计'+last+'。':'先梳理'+first+'，再结合可用食材和用餐需求设计'+last+'。'
  if(end==='文案编辑')
    return '先完成'+first+'，再挑出适合读者的重点写进'+last+'，让信息和语气都贴合场景。'
  if(end==='说明文编辑')
    return '先完成'+first+'，再把实际操作写成'+last+'，方便使用时逐步对照。'
  return '先完成'+first+'，再处理'+last+'，交付前核对各项要求是否都已覆盖。'
}

// A spoken request can be headed by a question or end in a verb. Extract
// the operation and its patient before considering words in the preamble.
function spokenTask(clause){
  const timing=clause.match(/^(?:估|算|安排|规划).{0,25}?(?:如何|怎么|怎样)(.{2,9})$/)
  if(timing)return {name:'流程规划师',output:timing[1]+'方案',role:clause+'，按给定的数量和时间推算安排，核对各时段能否衔接'}
  const purchase=clause.match(/^(.{1,12})要买什么(?:请|帮我)?列(?:给我|出来|一下)$/)
  if(purchase)return {name:'采购策划',output:'采购清单',role:'按参与人数和场景列出'+purchase[1]+'方面要采购的物品，分组核对遗漏'}
  const copy=clause.match(/^(.{2,14}?)(?:上|里)?(?:写|说|放)什么(?:好|合适)?$/)
  if(copy)return {name:'文案编辑',output:copy[1].slice(0,9)+'文案',role:'拟一份适用于'+copy[1]+'的文案，突出主要信息，让文字便于快速读懂'}
  const listing=clause.match(/(?:把|将)(.{2,30}?)(?:也|都|一并|单独|另外)?(?:列出来|列好|列一下|列成清单|整理成清单)$/)
  if(listing){
    const item=listing[1].replace(/^.{1,15}(?=要买的|需要的)/,'').replace(/^要准备的/,'')
    return {name:'清单编制员',output:item.length<=10?item+'清单':item.length<=12?item:'所需清单',role:'列出'+item+'，按用途分组，根据前面的方案核对有无遗漏'}
  }
  const how=clause.match(/^(?:(?:我)?想知道|教我|告诉我|说明|讲讲)(?:如何|怎么|怎样)(.{2,35})$/)
  if(how){
    const action=how[1].split(/才能|以便|才会|才好/)[0].replace(/^(?:把|将)?(?:原来的)?/,'')
    const output=/^[把将]/.test(how[1])?'如何把'+action:action+'方法'
    return {name:'操作指导员',output:output.length<=12?output:'操作方法',role:'说明如何'+how[1].replace('原来的','')+'，分步写清做法和每一步要检查的结果'}
  }
  const decision=clause.match(/^我?想(?:想|看)?(.{1,10})(怎么|怎样)(.{1,8})$/)
  if(decision){
    const target=decision.slice(1).join('')
    return {name:'方案策划',output:target.length<=12?target:'方案建议',role:'说明'+target+'，给出具体做法及选择这种安排的理由'}
  }
  const compare=clause.match(/^解释(.{2,20}?)(?:有什么|有啥|的)?(?:区别|差异|不同)$/)
  if(compare)return {name:'讲解员',output:compare[1].length<=9?compare[1]+'的区别':'差异说明',role:'讲清'+compare[1]+'的区别，用具体情境说明如何分辨'}
}

// The people named in the request can be the subjects of a real roster.
// Never infer extra agents, people or commitments from the headcount.
function rosterTask(s){
  if(/助手|agent|协作|团队来|分工完成/i.test(s))return
  const carry=/谁带什么|谁负责带|物品.{0,5}分工/.test(s)
  const roster=/谁.{1,5}什么.{0,5}分下工|哪些人.{0,6}哪.{0,6}排|(?:给|帮|替)(?:我们|他们|大家|他俩|她俩|咱们|同学|同事|队员|孩子|成员).{0,10}分(?:分|一下|个)?工|把(?:活|任务|工作).{0,5}分(?:到|给).{0,5}(?:每个|各|人)|分配.{0,8}(?:工作|家务|任务|人员|岗位)/.test(s)
  if(!carry&&!roster)return
  const output=carry?'物品携带分工表':s.includes('家务')?'家务分工表':'人员分工表'
  const role=carry?'按参与人数分配要带的物品，逐人列出携带清单，核对重复和遗漏':
    '为实际参与者拟定'+output+'，按原定人数和时间列出每人的任务，核对工作量和交接'
  return {name:'分工协调员',output,role}
}

// Attach answer requirements to the assessment unless the user asks for a
// separate artifact. Preserve them ahead of optional guidance on scoring.
const answerWords=/答案|解法|解析|示范|解题过程|参考解答|解答步骤|范例/
function assessmentDetail(s,jobs){
  if(!answerWords.test(s)||/不要|不必|无需|不用|别给|不提供|不附/.test(s))return false
  if(/^(?:设计|出|编|准备|做|拟|生成).{0,18}(?:道|套|份|张|个).{0,22}(?:题|试卷|练习)/.test(s))return false
  const target=jobs.findLast(j=>/测评|练习设计|自测|考核|试卷|题目|小测|出题/.test(j.name+j.output))
  if(!target||!/(?:每题|题都|都附|给出|附|配上|含|带|另放|单独|另页|一页|另起|写上|写出|列出|也要|提供|补充)/.test(s))return false
  if(/另放|单独|另页|一页|另起/.test(s)){
    jobs.push({name:'解答编辑',output:'参考答案页',role:'对照前面的题目逐题作答，'+short(s,28)+'，按题号核对答案'})
  }else{
    const lead=target.lead?.length<=28?target.lead:target.output+'，'
    const detail=s.length<=26?s:'逐题提供'+[...new Set(s.match(new RegExp(answerWords,'g')))].join('和')
    target.role=lead+detail+'，题目紧扣练习内容'
  }
  return true
}

// Only a complete layout clause qualifies. "用表格展示每周支出" still
// asks for work, whereas "用表格展示" modifies the existing outputs.
const layoutOnly=/^(?:(?:[用以按]|采用)?(?:Markdown)?(?:表格|列表|有序列表|无序列表|项目符号)(?:的?形式|格式)?(?:展示|呈现|输出|列出|显示|排版)|(?:用列表)?(?:排成|分成|分为|写成)[一二两三四五六七八九十\d]{1,3}[行段]|每[段行](?:一[句项条]|以短横线开头|按原要求开头)|只给(?:[一二两三四五六七八九十\d]{1,3}条)?成稿)$/iu

export function instantPlan(text){
  const clauses=parts(text)
  // “脚本” can mean a screenplay or a computer program. Resolve only
  // unqualified references, using the requested deliverables as context.
  const software=clauses.some(c=>/代码|程序|数据库|编程|python|javascript|sqlite|命令行/i.test(c))
  const screenplay=clauses.some(c=>/分镜|镜头表|短片|口播|广告片|旁白|拍.{0,10}视频|短视频|微电影/.test(c))&&
    !clauses.some(c=>/编程|运行|代码|程序|调试|自动化|批量|命令行|转码|python|javascript|shell|ffmpeg/i.test(c))
  const context=[],jobs=[],layout=[]
  for(let clause of clauses){
    const format=clause.replace(/^请(?:你)?/,'').replace(/\s/g,'')
    if(layoutOnly.test(format)){
      layout.push(format)
      context.push(format)
      continue
    }
    const method=clause.match(methods)
    const angles=clause.match(viewpoints)
    const pairRequest=method||angles
    if(pairRequest&&pairRequest[1]!==pairRequest[2]){
      for(const [i,side] of pairRequest.slice(1,3).entries()){
        const ask=pairRequest[3]
        jobs.push(method?{name:i?'对照讲解员':'讲解员',output:side+'讲解',
          role:'用'+side+'的方法'+ask+'，逐步写清推理依据'}:
          {name:i?'对照分析员':'评估员',output:side+'评估',
          role:'从'+side+'角度'+ask+'，列出依据、影响和待确认项'})
      }
      continue
    }
    const roster=rosterTask(clause)
    if(roster){jobs.push(roster);continue}
    // A common brief followed by two stylistic directions is a two-way
    // assignment, not a separate draft plus two additional deliverables.
    if(jobs.length===1&&clause===clauses.at(-2)&&[clause,clauses.at(-1)].every(s=>/^一组(?:从|走|用|以|按)/.test(s))){
      const brief=jobs[0]
      const firstVersion=brief.output.length<=9?brief.output+'第一版':brief.output
      const pair=[clause,clauses.at(-1)].map((s,i)=>({
        name:i?'创意策划':brief.name,output:i?'第二版':firstVersion,
        role:s.slice(2)+'，'+(brief.lead||brief.output+'，')+'突出这一方向的特点'
      }))
      jobs.splice(0,1,...pair)
      break
    }
    if(assessmentDetail(clause,jobs))continue
    // A product brief followed by a schema and specific implementation
    // tasks is context. Don't promise a second standalone application.
    if(clauses[0]===clause&&/^(?:用.{1,16})?(?:做|搭|开发|设计)一?个.{1,18}小程序$/.test(clause)&&
       clauses.some(c=>/表结构|数据库字段/.test(c))&&clauses.length>=3){
      context.push(clause)
      continue
    }
    // An activity followed by costs and a separate brief is the occasion.
    // Keep a request for a concrete deliverable such as 准备讲稿 as an action.
    if(countedStock.test(clause)||(clause===clauses[0]&&clauses.length>=3&&
       /^准备(?:.{0,12}(?:摆摊|出摊|赶集|开店|义卖).{0,12}|.{1,15}(?:手工课|体验课|市集|团建|聚会|亲子活动))$/.test(clause)&&
       (!listKind.test(clause)||/(?:摆摊|出摊|赶集)卖[^的]{1,10}$/.test(clause))&&
       clauses.some(c=>/费用|预算|成本|总价|合计/.test(c)))){
      context.push(clause)
      continue
    }
    // Fixed inputs and narrative premises must not occupy a step of the plan.
    if(/^(?:(?!写|做|算|列|估|查|核).{0,12}(?:单价|工费|费用?|成本|原价|数量|售价)(?:是|为|约|共)?\s*[\d一二两三四五六七八九十百千万.]+(?:元|块|万|件)?|印(?:刷)?\s*[\d一二两三四五六七八九十百千万]+[本册份张]|[一几\d]+个.{1,18}(?:团队|小组|社团|组织)要.{1,8})$/u.test(clause)||
       (inventory.test(clause)&&/[和与及].{1,20}$/.test(clause)&&!action.test(clause))||
       (/^组.{0,4}(?:小?团队|小组)/.test(clause)&&clauses.some(c=>/初稿/.test(c)))||
       (screenplay&&/^讲.{2,20}了$/.test(clause)&&clauses.some(c=>/剧情|剧本|脚本/.test(c)))){
      context.push(clause)
      continue
    }
    clause=clause.replace(/^专门(?=核对|复核|检查|审阅)/,'')
    // A duration following a travel verb is a constraint, not a request to
    // create an extra deliverable (notably 出门 and 出差 versus 出一道题).
    if(/^(?:出门|出差|外出|出发|旅行|放假|停留|休假|每天|每晚|每天只有|只能用|一共只有|还剩|只有)(?:约|大概|一共|共|了|还有)?\s*[半一二两三四五六七八九十几数\d]+个?(?:天|晚|月|星期|周|小时|分钟|钟头|年)(?:左右|以内|时间)?$/u.test(clause)){
      context.push(clause)
      continue
    }
    // With an existing output, a request about its structure is a
    // constraint on that output. Keep the original task for all assignees.
    if(jobs.length){
      const detail=clause.match(/^([\p{L}]{2,6}?)(?:要|应|需|须|请)?(?:分(?:成|为)?|包括|包含|必须|只写|采用|按|限于|控制在|用|不少于|不多于|不得|记得)(?!工|析|享|配|类)/u)
      const target=detail&&jobs.findLast(x=>x.output.endsWith(detail[1]))
      if(target){
        if(target.role.length+clause.length<56)target.role+='，'+clause
        context.push(clause)
        continue
      }
    }
    // A follow-up detail often qualifies the immediately preceding draft.
    if(jobs.length&&/^(?:核实|问清|询问|注明|写明|标明|说明|涵盖|列明)/.test(clause)&&/草稿|文案|文稿|邮件|口播稿/.test(jobs.at(-1).output)){
      const last=jobs.at(-1)
      if(last.output.includes('询价'))last.role=last.lead+'把'+short(clause.replace(/^(?:核实|问清|询问)/,''),16)+'写成具体问题，只拟稿供审阅'
      else last.role=last.lead&&clause.length<=34?last.lead+clause:last.role+'，'+short(clause,20)
      continue
    }
    if(/^(?:我得给.{1,12}做一次|.{1,8}(?:办|组织|举办).{1,10}会$|.{2,16}(?:发生在|在筹备|正在筹划)|我负责|我和.{0,16}(?:一起|想|要|准备)|准备试着|准备搬|准备给.{1,10}办|下周.{0,8}要|想给.{0,14}推|.{1,10}想在.{0,12}玩)/.test(clause)){
      context.push(clause)
      continue
    }
    const pair=clause.match(rolePair)
    if(pair){
      const target=clause.slice(pair.index+pair[0].length)||'审阅需求'
      for(const name of pair.slice(1))jobs.push({name,output:name+'意见',role:'从'+name+'的角度独立'+short(target,19)+'，列出具体问题和修改建议'})
      continue
    }
    const perspective=clause.match(view)
    if(perspective){
      const name=perspective[1]
      const task=clause.slice(perspective[0].length)
      jobs.push({name,output:name+'意见',role:'站在'+name+'的角度'+short(task,20)+'，说明最在意的条件和理由'})
      continue
    }
    const explicit=clause.match(/^(?:由|请)?([\u4e00-\u9fff]{2,7})负责(?:完成)?(?=..)/)
    const match=explicit||clause.match(named)
    const who=match&&!anonymous.test(match[1])?match:null
    if(who)clause=clause.slice(who[0].length)
    else clause=clause.replace(/^(?:请|能不能|麻烦|让|两个人|一个人|一位负责|一个负责|负责|另一个|:)+/,'').trim()
    if(!clause)continue
    const requested=spokenTask(clause)
    if(requested){
      jobs.push({...requested,name:who?.[1]||requested.name})
      continue
    }
    const bareCount=/^[两二三四五六七八九十\d]/.test(clause)&&quantified.test(clause)
    const dependent=/^(?:按|用|照着|依照|基于|各|结合|根据).{0,20}(?:写|编|拟|设计|整理|推荐|列|做)/.test(clause)
    const directDesign=!/^给.{0,6}[一二三四五六七八九十两\d]+\s*人设计/.test(clause)&&/^给.{1,14}设计[一两三四五六七八九十几\d]+[个种套份张]/.test(clause)
    if(!who&&!dependent&&!directDesign&&(background.test(clause)||limit.test(clause)||bareCount||(!quantified.test(clause)&&!action.test(clause)&&!skills.some(([re])=>re.test(clause))))){
      context.push(clause)
      continue
    }
    if(software&&/(?:测试|测试用例|测试方案)$|(?:专门|另外|换个人)试试/.test(clause)){
      const aim=clause.replace(/^(?:(?:写|做)完)?换个人(?:专门)?试试/,'检查')
      jobs.push({name:who?.[1]||'测试工程师',output:'测试用例',
        role:short(aim,31)+'，列明操作和预期结果，标出未实测的部分'})
      continue
    }
    if(screenplay&&/^(?:写|编|拟|做|编写|起草|给我写)?一?[个份段]?脚本$/.test(clause))
      clause=clause.replace(/脚本$/,'拍摄脚本')
    const current=job(clause,Math.min(3,jobs.length),who?.[1])
    const previous=jobs.at(-1)
    if(previous){
      // Refer to the preceding artifact only for a known hand-off.
      const source=previous.output
      if(current.output==='配套说明'){
        current.output=source.endsWith('问卷')?'问卷说明':'配套说明'
        current.role='为'+source+'拟配套说明，写清用途、对象和使用方法，只拟稿'
      }
      if(current.name==='播音编辑'&&source.endsWith('分镜'))
        current.role=current.lead+'逐段对照分镜写出旁白，检查语速与画面切换是否合拍'
      if(current.name==='排班员'&&/公约|规则|制度/.test(source))
        current.role=current.lead+'把'+source+'中的责任落实到每个时段，检查轮换是否均衡'
      if(current.name==='测评员'&&/练习|训练|学习/.test(source))
        current.role=current.lead+'根据'+source+'检验是否掌握关键技能，写清自查方法和达标标准'
      if(current.name==='练习设计师'&&/函数|实现|对话|口令/.test(source))
        current.role=current.lead+'沿用'+source+'中的关键技能，换一个情境检验能否独立完成'
      if(current.name==='练习设计师'&&/教程|速查|指南|教案/.test(source))
        current.role=current.lead+'把'+source+'中的重点变成由浅入深的题目，写清作答要求'
      if(current.name==='表格设计师'&&/图$/.test(source))
        current.role=current.lead+'对照'+source+'逐项标明对应部位和具体取值，避免图表不一致'
      if(current.name==='表格设计师'&&/须知|公约|规则|课表|绕口令|教程|赛程/.test(source))
        current.role=current.lead+'按'+source+'中的项目设置字段，留出逐次记录的位置'
      if(current.name==='实验设计师'&&/故事|讲稿|教程/.test(source))
        current.role=current.lead+'围绕'+source+'提出的问题，逐步说明操作和观察重点'
      if(current.name==='测评员'&&/练习|训练|学习/.test(source)&&/打分标准|评分标准/.test(current.output))
        current.role=current.lead+'把练习目标分成可以观察的评分项，说明各档表现和分值'
      if(current.name==='清单编制员'&&previous.name==='餐食策划'&&/采购|食材|购物/.test(current.output))
        current.role=current.lead+'按人数和餐数合并相同食材，标注用量和估算依据'
      if(current.name==='清单编制员'&&/图$|流程|行程|动线|剧本|教案|徒步/.test(source))
        current.role=current.lead+'对照'+source+'逐项检查所需物品，按用途归类'
    }
    if(!who&&jobs.at(-1)?.output==='分析结论'&&/指南|方法|步骤|教程/.test(current.output)){
      const research=jobs.pop()
      current.role=research.lead.replace(/研究下/,'梳理')+current.role
    }
    jobs.push(current)
  }
  if(!jobs.length)jobs.push(job(context.shift()||'本次问题',0))
  if(jobs.length===3&&jobs[1].output.endsWith('意见')&&jobs[2].output.endsWith('意见')){
    context.push(jobs.shift().output)
  }
  if(jobs.length===1){
    const variants=/(?:各自|各做|分别|独立).{0,9}(?:一版|一套|一份)/.test(jobs[0].role)
    const review=/独立|交叉|复核|各自/.test(jobs[0].role)
    if(variants)jobs.push({name:'创意策划',output:'第二版',role:'从另一种思路独立拟出第二版，保留两版各自的特点'})
    else jobs.push(review?{name:'交叉核查员',output:'交叉核查结果',role:'从原始材料独立判断，再与前一步逐项对照，解释差异并修正遗漏'}:
      {name:'定稿编辑',output:'定稿',role:'对照原问题找出初稿中的遗漏和歧义，补齐必要依据，给出直接答复'})
  }
  if(jobs.length>4)jobs.splice(3,jobs.length-3,{name:'统筹编辑',output:'其余成果',role:'按原需求继续完成其余各项，逐项检查与前面结果是否一致'})
  const seen=new Set()
  const steps=jobs.map(({name,role,output},i)=>{
    // Distinguish related roles by the artifact they own when possible.
    if(seen.has(name)&&name==='文案编辑'&&!seen.has('撰稿人'))name='撰稿人'
    if(seen.has(name)&&output.length<=6&&/^[\u4e00-\u9fff]+$/.test(output)&&!seen.has(output+'编辑'))name=output+'编辑'
    if(seen.has(name))name=short(name,7)+'（'+(i+1)+'）'
    seen.add(name)
    const last=i===jobs.length-1
    const format=context.filter(c=>layout.includes(c)||limit.test(c)&&/字|行共|称呼|字数|段落/.test(c)||/^共\d/.test(c)||/留空|自己填|打印/.test(c)).join('，')
    const requirement=last&&format&&format.length<=(layout.length?32:20)?'，'+format:''
    // A whole-answer limit belongs to the combined output, not the last item.
    const aggregate=layout.length||/^，(?:[一二两三四五六七八九十\d]+行共|全文|整篇|共\d|总共|合计|一共)/.test(requirement)
    const end=!last?'。':aggregate?'，汇总并交付全部成果'+requirement+'。':requirement+'，汇总并交付全部成果。'
    const budget=context.find(c=>/^预算/.test(c))
    if(budget&&name==='费用核算员'&&budget.length<=15)role+='，对照'+budget+'核查总额'
    const bound=context.find(c=>/^每.{1,5}(?:最多|至少|不超|限)/.test(c))
    if(bound&&name==='分配规划员'&&bound.length<=15)role+='，遵守'+bound+'的限制'
    // Drop a secondary detail rather than cutting a word in the middle.
    while(role.length+end.length>70&&role.lastIndexOf('，')>0){
      const shorter=role.slice(0,role.lastIndexOf('，'))
      if(answerWords.test(role)&&!answerWords.test(shorter))break
      role=shorter
    }
    return {name,role:short(role,70-end.length)+end}
  })
  const results=jobs.map(j=>j.output).join('、')
  let scope=''
  for(const detail of context){
    const item=detail.replace(/^我想|^我打算|^准备做(?:我的)?(?=.+准备$)/,'').replace(/([\u4e00-\u9fff]) +(\d)/g,'$1$2')
    if(item.length&&scope.length+item.length+results.length<58)scope+=(scope?'，':'')+item
  }
  const last=jobs.at(-1).output
  const reason=explain(jobs,last)
  return {
    outcome:scope?results+'（'+scope+'）':results,
    reason:reason.length<=60?reason:'先完成'+jobs[0].output+'，再结合原需求完成'+last+'，逐项核对内容。',
    steps
  }
}
