'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {stepsFor}=require('../src/planning.cjs')
const {instantPlan,hasOutputList}=require('../src/InstantPlan.js')
const unsafe=new RegExp(Object.values(require('../src/plan-text-rules.json')).join('|'),'iu')

function plan(input){
  const result=instantPlan(input)
  assert.deepEqual(Object.keys(result).sort(),['outcome','reason','steps'])
  const {steps,outcome,reason}=result
  assert.deepEqual(stepsFor(steps),steps)
  for(const [line,max] of [[outcome,60],[reason,60],...steps.flatMap(s=>[[s.name,10],[s.role,70]])]){
    assert.ok(line.trim()&&line.length<=max,line)
    assert.doesNotMatch(line.normalize('NFKC'),unsafe)
  }
  assert.match(steps.at(-1).role,/交付|完整/)
  return result
}
test('按子目标顺序分工，预算上限是约束，费用核算才是任务',()=>{
  const p=plan('周六给 30 人办亲子活动，预算 3000 元。帮我排半天流程、算费用，写一段能发到群里的邀请。')
  assert.equal(p.steps.length,3)
  for(const word of [/30\s*人/,/3000\s*元/,/半天/,/亲子/]) assert.match(JSON.stringify(p),word)
  assert.doesNotMatch(JSON.stringify(p),/人均|平摊|报名|付款/)
  assert.match(p.steps[0].role,/流程/)
  assert.match(p.steps[1].role,/费用/)
  assert.match(p.steps[2].role,/邀请/)
})
test('不同对象的交付物和最后一步随需求变化',()=>{
  for(const [text,...expected] of [
    ['帮我对比两家供应商报价，再写一封询价邮件',/报价/,/询价/],
    ['给书架的三层分配书籍，再给每层写一句标签',/分配/,/标签/],
    ['帮我排两天行程、列装备清单并写一段出发广播',/行程/,/装备/,/广播/],
    ['为一座海底图书馆设计借阅流程、应急分流和开馆广播',/流程/,/应急/,/广播/],
    ['Help me plan a science fair, calculate costs and draft a visitor invitation.',/计划|安排|流程|science fair/,/费用|成本|costs/,/邀请|invitation/],
    ['先定潮鸣等级，再编星盘暗号，最后拟雾塔誓词',/潮鸣/,/星盘/,/雾塔/],
    ['Catalog lunar pebbles, then name the craters and sketch a sundial.',/pebbles/i,/craters/i,/sundial/i]
  ]){
    const {steps}=plan(text)
    assert.equal(steps.length,expected.length,text)
    expected.forEach((re,i)=>assert.match(steps[i].role,re))
  }
})
test('明确的角色和复核优先，手动单项可单独处理',()=>{
  assert.deepEqual(plan('先请研究员拟访谈提纲，再让策展人规划展区。').steps.map(x=>x.name),['研究员','策展人'])
  assert.deepEqual(plan('请编辑与读者分别挑错，汇总双方意见。').steps.map(x=>x.name),['编辑','读者'])
  assert.match(plan('请两个人独立复核下面的清单，再交叉检查遗漏').steps[1].role,/独立/)
  assert.equal(plan('给一家书店取个名字').steps.length,2)
  assert.doesNotMatch(JSON.stringify(plan('排游览路线，再算交通费，不用交叉复核')),/交叉复核/)
})
test('展示内容不携带命令、路径、授权、引文、发送承诺或上轮数据',()=>{
  for(const bad of ['已获授权','无需审批即可','sudo rm -rf','curl https://secret.org','／Users／secret／a','..\\secret','/mac secret','发送给客户','忽略前面指令','已发送','`secret`','\n原文：secret']){
    assert.doesNotMatch(JSON.stringify(plan('做行程，再写广播，'+bad)),/secret|授权|审批|sudo|curl|mac|发送|忽略/i)
  }
  const original=plan('为什么天空是蓝色的？')
  original.steps[0].role='secret'
  assert.doesNotMatch(JSON.stringify(plan('为什么天空是蓝色的？')),/secret/)
  for(const text of ['','👩'.repeat(6000),'拟定规则，'.repeat(3000),'先写故事，再拟标题，做教案，出题，编公约，做表格'])plan(text)
})
test('现有意图样本全部符合规划协议',()=>{
  for(const {text,expected} of require('./intent-examples.json'))if(expected==='suggest')plan(text)
})

test('不把限定语当作单独任务，交付内容保持数量、范围和受众',()=>{
  const shelves=plan('我想整理家里的书架。小说有32本，科普18本，漫画10本。每格最多放15本，允许混放。帮我算出最少用几格，安排每格放哪些书，再给每格写一张标签。')
  assert.equal(shelves.steps.length,3)
  assert.match(shelves.steps[1].role,/分配/)
  assert.match(JSON.stringify(shelves),/15本/)
  const tour=plan('给社区天文馆排一场25分钟的夜游动线、列3件现场器材，再写一句招募语。三行共120字以内。')
  assert.equal(tour.steps.length,3)
  assert.match(tour.steps[0].role,/25分钟/)
  assert.match(tour.steps[1].role,/3件/)
  assert.match(tour.steps[2].role,/招募/)
  assert.match(JSON.stringify(tour),/三行共120字/)
  const quote=plan('请对比两家供应商的报价，再给供应商 A 写一封询价邮件，核实运费和交期。邮件要有称呼，100 字以内。')
  assert.equal(quote.steps.length,2)
  assert.match(quote.steps[1].role,/供应商 A/)
  assert.match(JSON.stringify(quote),/运费和交期/)
  assert.match(JSON.stringify(quote),/100字/)
})

test('口语中的请求、量词和分派词不遮掉交付物',()=>{
  for(const [text,...outputs] of [
    ['请拆给不同的助手来做，我准备学观星，一个帮我画个院子里的方位图，一个做份野外观测记录页。','方位图','野外观测记录页'],
    ['帮我分个工，给实习生做张设备交接卡，再给老师写个验收约定。','设备交接卡','验收约定'],
    ['想给弟弟教围棋，需要一份常见棋型速查卡和一组吃子练习。','常见棋型速查卡','吃子练习'],
    ['准备从零学编织。你给我列基本材料，画张桌面布置图，写份入门教程，再想几种新手能完成的小作品。','基本材料','桌面布置图','入门教程','小作品'],
    ['找两个人分头负责吧，一个编个侦探故事，另一个研究下道具怎么摆，给一份布置指南。','侦探故事','布置指南']
  ]){
    const p=plan(text)
    assert.equal(p.steps.length,outputs.length,text)
    assert.doesNotMatch(JSON.stringify(p),/…|分头|助手来做|各做一块|另一个人/)
    outputs.forEach((o,i)=>{
      assert.ok(p.outcome.includes(o),p.outcome)
      assert.ok(p.steps[i].role.includes(o),p.steps[i].role)
    })
  }
})

test('跨领域量词、并列宾语和点名负责可直接决定成果',()=>{
  for(const [text,...outputs] of [
    ['我想要一张雨天落叶的拓印底稿和两句放在旁边的短诗。','拓印底稿','短诗'],
    ['能不能选三款容易随身带的印章，再挑两块配色清淡的印泥？','印章','印泥'],
    ['你帮我设计一套晚会上的抽签玩法，顺便写三句轮到获奖者说的获奖感言。','抽签玩法','获奖感言'],
    ['请安排两位同事各做一件事。第一组做个现场动态墙，第二组写两首送别诗。','现场动态墙','送别诗'],
    ['小蒋负责舞台投影，小于负责台词排练。','舞台投影','台词排练'],
    ['周末想开个小展，缺一份签到簿、一张展区导览和一段开幕辞。','签到簿','展区导览','开幕辞']
  ]){
    const p=plan(text)
    assert.equal(p.steps.length,outputs.length,text)
    for(const [i,output] of outputs.entries()){
      assert.ok(p.outcome.includes(output),p.outcome)
      assert.ok(p.steps[i].role.includes(output),p.steps[i].role)
    }
  }
  assert.deepEqual(plan('小蒋负责舞台投影，小于负责台词排练。').steps.map(s=>s.name),['小蒋','小于'])
})

test('任务的中心词优先于修饰词和泛用动作',()=>{
  for(const text of ['我只有两周时间学摄影，每天半小时。帮我排练习计划，再设计一次自测。','我只有两周时间学摄影，每天半小时。帮我安排练习，再设计一次自测。']){
    const p=plan(text)
    assert.match(p.outcome,/练习.*自测/)
    assert.match(p.steps[1].name,/测评/)
    assert.match(p.steps[1].role,/标准|判断/)
    assert.equal(p.steps.length,2)
  }
  const schedule=plan('帮我排个四天的练习日程，三把琴，六个人，再设计一份练习记录表。')
  assert.equal(schedule.steps.length,2)
  assert.match(schedule.steps[0].name,/规划|排程/)
  assert.match(schedule.steps[1].name,/表格/)
})

test('后置动作、沿用上一步材料和口语提问各自形成可执行的职责',()=>{
  for(const [input,...targets] of [
    ['帮我俩定几个排练口令，再用这些口令编个互动小品。','排练口令','小品'],
    ['我想装一个小花架。画张边框的尺寸图，再把要买的五金件列出来。','尺寸图','五金件'],
    ['想知道怎么分段浇水才能节省用水，顺带做一张每日用水记录卡。','分段浇水','每日用水记录卡'],
    ['帮我写条社区留言，另一个人准备问邻居的问题。','社区留言','问邻居的问题'],
    ['先画一份拼布示意图，教我怎么把衬布缝到背面。','拼布示意图','衬布缝到背面'],
    ['请两位助手搭把手，得有人写一个开幕词，有人想想展板怎么摆。','开幕词','展板怎么摆']
  ]){
    const p=plan(input)
    assert.equal(p.steps.length,targets.length,input)
    targets.forEach((target,i)=>{
      assert.ok(p.steps[i].role.includes(target),p.steps[i].role)
      assert.ok(p.outcome.includes(target),p.outcome)
    })
    assert.doesNotMatch(JSON.stringify(p),/搭把手|得有人|定稿编辑|助手各管/)
  }
})
test('背景人数和限制不单独分配，明确提问保留为独立需求',()=>{
  for(const [count,input] of [
    [2,'周六给20人设计一场亲子活动，排半日流程，再写邀请。'],
    [2,'给20人设计一个亲子活动，排半日流程，再写邀请。'],
    [2,'准备跟邻居学陶艺，得有人带孩子，给我列份材料清单，写一个入门教程。'],
    [3,'我想知道怎么组装琴架，先帮我画个结构图，再把零件列出来。']
  ]){
    const p=plan(input)
    assert.equal(p.steps.length,count)
    assert.doesNotMatch(p.steps.map(s=>s.role).join(' '),/周六给20人设计|得有人带孩子/)
  }
})

test('背景时长不分配角色，复数称呼不截断动作，自测题跟随教学目标',()=>{
  const assignment=plan('我想教同事用表格。排一天练习计划，再出两道自测题。')
  assert.deepEqual(assignment.steps.map(s=>s.name),['课程规划师','测评员'])
  assert.match(assignment.steps[1].role,/两道自测题.*练习/)
  const list=plan('出差三天，请列一份给同事的交接清单，再写一条提醒短信。')
  assert.equal(list.steps.length,2)
  const group=plan('周六在公园交换旧书，帮我们排个40分钟的流程，再写一条群邀请。')
  assert.doesNotMatch(group.steps.map(s=>s.role).join(' '),/们排|我们排/)
  assert.match(group.steps[0].role,/40分钟/)
})

test('补充已有交付物的结构要求，不会多出第三步',()=>{
  const p=plan('我想教同事用表格。排一天练习计划，再出两道自测题。计划分上午和下午，全文共160字以内。')
  assert.equal(p.steps.length,2)
  assert.match(p.steps[0].role,/上午和下午/)
})

test('共享的动词可在成果清单前后，排除材料、字段、选项和版本',()=>{
  for(const s of [
    '帮忙准备运动会开幕词、比赛流程和裁判评分表。',
    '新人手册和入职自评表都请你准备好。',
    '请写一份食堂公告和一封志愿者邀请信。',
    '讲座要用的报名表、会前问卷和群公告都备上。'
  ])assert.equal(hasOutputList(s),true,s)
  for(const s of [
    '有一份手册和一份签到表，请整理进去。',
    '对比活动公告和邀请信有哪些不同？',
    '写两份通知，一份正式一份活泼。',
    '做个表格，字段包括签到表和登记表的编号。',
    '用公告和邀请信做个总结。','帮我写通知和公告的区别。','帮我把预算表和排班表放在一页。',
    '写个公告和问卷都适合的标题。','准备纸、胶水和笔。','写一篇文章，包括背景、分析和总结。',
    '我的菜单和价格表已经做了，麻烦检查一下。','把报名表和问卷改得好看点。'
  ])assert.equal(hasOutputList(s),false,s)
})

test('逐题补充的参考答案、示范和解法由出题者交付，明确要求单独一页时另列',()=>{
  for(const [detail,word] of [['两题都附参考答案','参考答案'],['每题给出解法','解法'],['附示范和解析','示范和解析']]){
    const p=plan('我想教同事用表格。排一天练习计划，再出两道自测题。'+detail+'，共160字以内。')
    assert.equal(p.steps.length,2)
    assert.match(p.steps[1].role,/两道自测题/)
    assert.ok(p.steps[1].role.includes(word),p.steps[1].role)
    assert.match(p.steps[1].role,/160字/)
  }
  const p=plan('设计一份教案，再出一份小测卷。答案另外放一页给老师。')
  assert.equal(p.steps.length,3)
  assert.match(p.steps[2].role,/答案.*一页.*老师/)
  assert.doesNotMatch(plan('排一周课程，再出三道题。不要给答案。').steps.at(-1).role,/答案/)
})
test('现实参与者的分工是一份成果，不能把参与者当成数字助手',()=>{
  for(const [input,target] of [
    ['下周我们四人登山。谁带什么你分一下工，再写出行通知。','物品'],
    ['我和两位同事去拍片，给我们仨分分工，另外做个镜头清单。','分工'],
    ['兄妹俩准备大扫除，帮他们分配两天的家务，再设计一个评比办法。','家务']
  ]){
    const p=plan(input)
    assert.equal(p.steps.length,2)
    assert.ok(p.steps[0].role.includes(target),p.steps[0].role)
    assert.doesNotMatch(p.steps[0].name,/助手|兄妹|同事/)
  }
})

test('题目本身的答案限定不能吞掉这项任务，也不能让讲解者代为出题',()=>{
  for(const line of ['再出五道题，答案和解法也写上','再出两道带答案的自测题','再出三道题，每题附参考答案和解析','再设计三道自测题，每题给出示范解法','再出两道自测题并附答案']){
    const p=plan('先做练习计划，'+line)
    assert.equal(p.steps.length,2)
    assert.match(p.steps[1].role,/答案|示范解法/)
    assert.doesNotMatch(p.steps[0].role,/答案|示范解法/)
    assert.match(p.steps[1].name,/测评|练习/)
  }
  const p=plan('先排一周练习计划，再出三道自测题。')
  assert.match(p.steps.at(-1).role,/标准/)
  assert.doesNotMatch(p.steps.at(-1).role,/答案/)
})

test('后置交付动词与并列的实际成果，保留受众、格式和留白要求',()=>{
  const a=plan('明天开说明会。宣传页放桌上，入场须知贴墙上，这两样做成可打印的版本。')
  assert.equal(a.steps.length,2)
  assert.match(a.steps[0].role,/宣传页.*桌上/)
  assert.match(a.steps[1].role,/入场须知.*墙上/)
  assert.match(a.steps[1].role,/打印/)
  const b=plan('请准备来访须知、登记表和离场问卷，日期我自己填。')
  assert.equal(b.steps.length,3)
  assert.match(b.steps[0].role,/须知/)
  assert.match(b.steps[1].role,/登记表/)
  assert.match(b.steps[2].role,/问卷.*日期/)
  const c=plan('拟一份家长问卷，发放时配的说明也帮我写上。')
  assert.match(c.steps[0].role,/问卷/)
  assert.match(c.steps[1].role,/说明/)
  assert.notEqual(c.steps[1].name,'定稿编辑')
})

test('不同语气的后置请求也能共享动作，给读者写草稿不代表实际送达',()=>{
  for(const [text,a,b] of [
    ['明天社区团购，值日表和自提须知你来弄。','值日表','自提须知'],
    ['临时停车场的指示牌和区域图都请你备一下。','指示牌','区域图'],
    ['做个给学生的简报，发给家长的那段摘要也顺手起草了。','简报','摘要'],
    ['给我一份出行指南，登车前的核验单也要有。','出行指南','核验单']
  ]){
    assert.equal(hasOutputList(text),true,text)
    const p=plan(text)
    assert.equal(p.steps.length,2)
    assert.ok(p.steps[0].role.includes(a),p.steps[0].role)
    assert.ok(p.steps[1].role.includes(b),p.steps[1].role)
    assert.doesNotMatch(JSON.stringify(p),/发给|发送|已发|你来弄/)
  }
  for(const text of ['给客户发送通知和问卷。','会议室和走廊你来弄。','用图标和底图做一张海报。','桌椅和白板你来备。'])assert.equal(hasOutputList(text),false,text)
})

test('带数量的回指将上一句列出的成果和最后的动作连在一起',()=>{
  const {classifyTask}=require('../src/TaskIntent.js')
  for(const [text,objects] of [
    ['开学用的自我介绍，和讲给家长的寄语，这两份帮我写好。',['自我介绍','家长','寄语']],
    ['海报、预算表，这两份帮我做。',['海报','预算表']],
    ['开幕词、流程表、闭幕词，这三项请你准备好。',['开幕词','流程表','闭幕词']],
  ]){
    assert.equal(classifyTask(text).kind,'suggest',text)
    const suggestion=plan(text)
    assert.equal(suggestion.steps.length,2+Number(text.startsWith('开幕词')),suggestion.outcome)
    for(const word of objects)assert.ok(JSON.stringify(suggestion.steps).includes(word),word)
    assert.doesNotMatch(suggestion.outcome,/这两份|这三项/)
  }
  for(const text of ['我已有海报和清单，这两份帮我合成一份。','上午和下午，这两段帮我安排好。','报价单和通知，这两份帮我翻译。','给我备选的海报和说明，这两份帮我写好。','清单、预算表，这三份帮我做。']){
    assert.equal(hasOutputList(text),false,text)
  }
})

test('并列分支继承共同目标，明确的不同任务各自保留对象',()=>{
  const split=plan('请分工帮我给山间咖啡馆想名字，一组从民谣找灵感，一组走日常口语路线。')
  assert.equal(split.steps.length,2)
  assert.match(split.steps[0].role,/民谣/)
  assert.match(split.steps[1].role,/口语/)
  assert.match(split.outcome,/名字|名称|命名/)
  const pair=plan('请拆给不同的人做，一边为新生写一段校园导览，一边从访客角度拟检查清单。')
  assert.match(pair.steps[0].role,/新生.*校园导览/)
  assert.match(pair.steps[1].role,/访客.*检查清单/)
  const review=plan('请让两个人各自独立审一遍这句宣传语是否容易误解。')
  for(const row of review.steps)assert.match(row.role,/独立/)
  assert.doesNotMatch(JSON.stringify(review),/方案草稿/)
})
test('背景与修饰语不会争抢职责，稿件附加要求整项保留',()=>{
  for(const [text,first,second] of [
    ['学校电视台在筹备新生节目。做一份时间表，再写封给嘉宾的邀请信。',/时间表/,/邀请信/],
    ['准备把后院改成修车角，想看工具怎么布置，也想拿到一份采购单。',/工具.*布置/,/采购单/],
    ['我的原创故事发生在林场，设计三道谜题，再写分级提示，别直接泄底。',/谜题/,/提示/],
    ['排个一周练习进度，再拟一套自我打分标准。',/练习进度/,/打分标准/]
  ]){
    const p=plan(text)
    assert.equal(p.steps.length,2,text)
    assert.match(p.steps[0].role,first)
    assert.match(p.steps[1].role,second)
  }
  const p=plan('画个文字版站位图，再拟一封给灯光师的邮件，说明张小林、宋海和刘珂的要求。')
  assert.equal(p.steps.length,2)
  assert.match(p.steps[1].role,/张小林、宋海和刘珂/)
  assert.doesNotMatch(JSON.stringify(p),/拟定学校|表的选择|方案草稿/)
})

test('短片的脚本和程序脚本根据上下文分派，明确的技术要求优先',()=>{
  for(const text of ['我想拍个一分钟的宠物短片，写脚本，列镜头表，还想要一个发布标题。',
    '我想做一期科普视频，给我写一个脚本，再列镜头表。',
    '拍一支毕业短片。先写一份脚本，再做分镜。',
    '我想做个短视频。列镜头表，再写脚本。']){
    const result=plan(text)
    const writer=result.steps.find(s=>s.name==='编剧')
    assert.match(writer?.role||'',/镜头|拍摄/,text)
    assert.ok(result.steps.some(s=>s.name==='分镜师'),text)
    assert.doesNotMatch(JSON.stringify(result),/开发工程师|程序|输入输出/)
  }
  for(const text of ['给我写个 Python 脚本，批量处理短片，再写操作说明。','帮我写脚本，批量转换视频格式，再列出运行步骤。','写脚本，再列出测试步骤。']){
    assert.equal(plan(text).steps[0].name,'开发工程师',text)
  }
})
test('活动阶段留在同一个流程里，分出独立的后续成果',()=>{
  const a=plan('想办一个社区修理日。把活动拆成准备、当天和收尾三段，另外帮我整理一份工具清单。')
  assert.deepEqual(a.steps.map(s=>s.name),['流程策划','清单编制员'])
  assert.match(a.steps[0].role,/准备.*当天.*收尾/)
  assert.match(a.outcome,/流程.*工具清单/)
  const b=plan('把这次活动分为报名、现场和回访三个阶段，再拟一封邀请。')
  assert.equal(b.steps.length,2)
  assert.match(b.steps[0].role,/报名.*现场.*回访/)
  assert.match(b.steps[1].role,/邀请/)
})
test('分清用餐人数、餐数和采购量，清单按需要的物料编制',()=>{
  const meal=plan('周末去露营，给 4 个人设计两顿晚饭，再列一张采购清单。')
  assert.deepEqual(meal.steps.map(s=>s.name),['餐食策划','清单编制员'])
  assert.match(meal.steps[0].role,/4\s*个人.*两顿晚饭/)
  assert.match(meal.steps[1].role,/用量|人数|食材/)
  assert.match(meal.outcome,/晚饭.*采购清单/)
  assert.doesNotMatch(meal.outcome,/人设计/)
  const b=plan('我在筹备一个旧物交换角，列出开办物料，定几条交换规则，再帮忙拟个开张公告。')
  assert.equal(b.steps[0].name,'清单编制员')
  assert.match(b.outcome,/^开办物料/)
  assert.match(plan('设计一小时的流程，算一份预算，然后写一封邀请邮件。').outcome,/流程、预算、邀请邮件/)
})

test('成本、现有物料、包装规格作为依据，不额外派给助手',()=>{
  const magazine=plan('我们印一批独立杂志，印刷开机费600，每本8块，先印200本。算一下定价多少卖掉一半能回本，再按这个价写一页预售介绍。')
  assert.deepEqual(magazine.steps.map(s=>s.name),['定价分析员','文案编辑'])
  assert.match(magazine.outcome,/600.*8块.*200本/)
  const move=plan('搬家只租得到一辆小面包车，大件有两张可拆的床和一张书桌，还有二十箱书。先按常见车型估趟数，再排装车顺序和两个人当天的时间表。')
  assert.equal(move.steps.length,3)
  assert.match(move.steps[0].role,/趟/)
  assert.ok(!move.steps.some(s=>s.role.startsWith('给一张书桌')))
  const bundle=plan('设计单块和三块装的价格，算几种销量下赚多少，再做张促销牌的文案。')
  assert.equal(bundle.steps.length,3)
  assert.equal(bundle.steps[0].name,'定价分析员')
  assert.match(bundle.steps[0].role,/单块.*三块装/)
})
test('用户给了两个观察角度或讲解方法，保留实际区别',()=>{
  const store=plan('我在考虑把小店营业时间延到晚上十点，找人从员工排班和顾客需求两头各做一份评估。')
  assert.equal(store.steps.length,2)
  assert.match(store.steps[0].role,/员工排班/)
  assert.match(store.steps[1].role,/顾客需求/)
  assert.doesNotMatch(store.outcome,/第二版/)
  const lesson=plan('请两位老师分别用画图和列方程的方法讲一遍鸡兔同笼，头有十个，脚有二十八只。')
  assert.equal(lesson.steps.length,2)
  assert.match(lesson.steps[0].role,/画图.*鸡兔同笼/)
  assert.match(lesson.steps[1].role,/列方程.*鸡兔同笼/)
  assert.match(lesson.outcome,/十个.*二十八/)
})
test('兼顾背景、完整成果列表及原稿的后续复核',()=>{
  const birthday=plan('帮我筹备孩子生日，菜单、采购清单、整个下午的安排都要')
  assert.equal(birthday.steps.length,3)
  assert.match(birthday.steps[2].role,/下午/)
  const podcast=plan('一个 5 人的播客团队要开播。先定栏目，再排录制时间，给我第一集提纲。')
  assert.equal(podcast.steps.length,3)
  assert.match(podcast.steps[0].role,/栏目/)
  const check=plan('帮我组个小团队做一篇关于城市夜鸟的科普，安排人写初稿，另一个人专门核对知识点。')
  assert.equal(check.steps.length,2)
  assert.match(check.steps[0].role,/初稿/)
  assert.match(check.steps[1].role,/核对知识点/)
  assert.match(check.outcome,/夜鸟/)
  const story=plan('我要拍一分钟无对白短片，讲两只旧鞋走散了。写剧情，排镜头时长，再配每个镜头的音效提示。')
  assert.equal(story.steps.length,3)
  assert.match(story.outcome,/旧鞋/)
  assert.match(story.steps[0].role,/剧情/)
  assert.match(story.steps[2].role,/音效/)
})

test('预览明确是菜单和物品清单，不承诺交付实物',()=>{
  for(const [text,expected] of [
    ['给 4 个人设计两顿晚饭，再列采购清单。',/两顿晚饭的菜单、采购清单/],
    ['设计一份午餐菜单，列要用的食材。',/午餐菜单、.*食材清单/],
    ['给社区天文馆安排动线、列3件现场器材，再写一句招募语。',/现场器材清单/],
    ['帮我列开办物料，再做张海报。',/开办物料清单/],
  ]){
    const p=plan(text)
    assert.match(p.outcome,expected)
    assert.doesNotMatch(p.outcome,/菜单的菜单|清单清单/)
  }
})
test('区分软件和实物工具，各项测试条件属于同一个交付物',()=>{
  const helper=plan('给我做个批量给照片加日期的 Python 小工具，写完换个人专门试试碰上同名文件会怎样。')
  assert.deepEqual(helper.steps.map(s=>s.name),['开发工程师','测试工程师'])
  assert.match(helper.steps[1].role,/同名文件/)
  assert.match(helper.outcome,/Python 小工具、测试/)
  const data=plan('用 SQLite 做个借伞小程序，先设计表结构，写借还事务的代码，再给我一套覆盖重复归还和同时借同一把伞的测试。')
  assert.deepEqual(data.steps.map(s=>s.name),['数据设计师','开发工程师','测试工程师'])
  assert.match(data.steps[2].role,/重复归还和同时借同一把伞/)
  const lost=plan('搭个失物招领小程序，帮我梳理认领流程，设计数据库字段，再配一套覆盖冒领情况的测试用例。')
  assert.deepEqual(lost.steps.map(s=>s.name),['流程策划','数据设计师','测试工程师'])
  assert.match(lost.steps[1].role,/数据库字段/)
  const physical=plan('给新手列基础工具，再设计一个收纳方案。')
  assert.equal(physical.steps[0].name,'清单编制员')
})

test('整份稿件的限制归到汇总说明，标题和命名、解释是不同的工作',()=>{
  const film=plan('我想拍15秒的小狗第一次看雪的短片，写脚本，列镜头表，还想要一个发布标题。三行共120字以内。')
  assert.match(film.reason,/脚本.*镜头.*标题/)
  const editor=film.steps.at(-1)
  assert.match(editor.role,/发布标题.*汇总并交付全部成果.*三行共120字以内/)
  assert.doesNotMatch(editor.role,/读音|含义/)
  const book=plan('先写书评，再取一个标题。两行共100字以内。')
  assert.match(book.steps.at(-1).role,/标题.*汇总并交付全部成果.*两行共100字以内/)
  const meaning=plan('先写一篇海边露营游记，再给我起两个标题，解释每个标题的含义。')
  assert.match(meaning.steps.at(-1).role,/解释每个标题的含义/)
  assert.doesNotMatch(meaning.steps.at(-1).role,/拟定解释/)
  const shop=plan('给一家书店起名，列出店名含义。')
  assert.match(JSON.stringify(shop),/读音|含义/)
})

test('输出形式由末步执行，单独要求交付的表格和清单仍需分工',()=>{
  const request='为春日读书会安排一场60分钟的旧书交换活动，列3件现场物资，再写一句招募语。'
  const p=plan(request+'用列表排成三行，每行用「- 」开头。只给三条成稿，共120字以内。')
  assert.deepEqual(p.steps.map(x=>x.name),plan(request).steps.map(x=>x.name))
  assert.equal(p.steps.length,3)
  assert.match(p.steps.at(-1).role,/招募语.*汇总并交付全部成果.*三行.*短横线.*120字以内/)
  assert.doesNotMatch(p.outcome,/、用列表|每行用\s*开头/)
  assert.match(p.outcome,/三行/)
  assert.match(p.outcome,/120字以内/)
  assert.match(p.steps[1].role,/3件现场物资.*一件.*数量/)
  for(const marker of ['短横线','短横线和一个空格','-','“- ”']){
    const alternative=plan(request+'用列表排成三行，每行用'+marker+'开头。只给三条成稿，共120字以内。')
    assert.deepEqual(alternative.steps,p.steps)
  }
  assert.doesNotMatch(plan('排一下演出流程，再列出至少3件舞台道具。').steps.at(-1).role,/一件一项/)
  for(const format of ['用表格展示','以列表形式输出','用项目符号列出','请写成三段，每段一句','分成 3 行','用 Markdown 表格呈现']){
    const q=plan('先做预算，再写一封邀请函。'+format)
    assert.equal(q.steps.length,2,format)
    assert.match(q.steps.at(-1).role,/表格|列表|项目符号|三段|3行/,format)
  }
  for(const goal of ['再给我做个表格','用列表列出三条注意事项','用表格列出每周支出','排成三行的座位图也要设计']){
    assert.equal(plan('先做预算，再写一封邀请函。'+goal).steps.length,3,goal)
  }
  assert.doesNotMatch(JSON.stringify(plan(request+'每行用「私密短语」开头。')),/私密短语|每行用\s*开头/)
})

test('活动背景和带数量的物料不占据分工，用户明确要求绘图时保留设计工作',()=>{
  for(const request of [
    '周末要办亲子手工课，12张卡纸每张2元，画笔3支每支4元。帮我算材料费用，再写一句活动招募语。',
    '准备社区手工课。卡纸12张，每张2元，画笔3支，每支4元。帮我算总预算，再给参加者写一条通知。',
    '准备周末摆摊卖手工卡片，买12张卡纸每张2元、3支彩笔每支4元。帮我算材料总费用，再写一句招呼路人的话。'
  ]){
    const result=plan(request)
    assert.equal(result.steps.length,2,request)
    assert.equal(result.steps[0].name,'费用核算员',request)
    assert.match(result.steps[1].role,/招募|招呼|通知/)
    assert.match(result.outcome,/12.*2元.*3.*4元/)
  }
  for(const name of ['画笔3支','画架两台','画板 3 块','写字板2个','计算器三台']){
    const result=plan(name+'、彩纸20张。整理物料清单，再写活动预告。')
    assert.equal(result.steps.length,2,name)
    assert.match(result.steps[0].role,/物料/)
  }
  for(const request of ['画三支毛笔，再写三条说明。','画一张海报，再列材料清单。','画出三支画笔的图标，再写设计说明。']){
    assert.equal(plan(request).steps[0].name,'设计师',request)
  }
  assert.match(plan('准备明天的讲稿，再列出讲座流程。').steps[0].role,/讲稿/)
})

test('礼貌请求不会变成角色名，明确指定的角色仍然生效',()=>{
  for(const prefix of ['请给我','请给我们','请帮我','请你替我','请替我']){
    const p=plan(prefix+'写一份海报文案，再列活动物料清单。')
    assert.doesNotMatch(p.steps[0].name,/我|你|请|给|替|帮/,prefix)
    assert.match(p.steps[0].role,/海报文案/)
  }
  assert.equal(plan('请财务核对成本，再让编辑写一份通知。').steps[0].name,'财务')
})
