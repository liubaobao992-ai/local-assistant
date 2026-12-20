'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const {readFileSync} = require('node:fs')
const {join} = require('node:path')

// Source is an ES module even in an unbundled checkout without package.json.
const source = readFileSync(join(__dirname,'../src/Notes.js'))
const moduleReady = import('data:text/javascript;base64,' + source.toString('base64'))
const date = new Date(2026,11,18,11)
let parse
test.before(async () => {
  const {extractNotes} = await moduleReady
  parse = text => extractNotes(text,date)
})
const titles = text => parse(text).items.map(row=>row.title)

test('Group chat keeps the named assignee, distinguishes a personal commitment and filters completion', () => {
  const lines = [
    '[10:08] 小林：@小周 明天下午三点前核对报价',
    '小林：我来订会议室',
    '- [ ] 整理会议纪要',
    '- [x] 打印上周周报',
    '如果预算通过，下周一联系供应商'
  ]
  const result = parse(lines.join('\r\n'))
  assert.deepEqual(result,{
    items:[
      {title:'@小周 明天下午三点前核对报价',owner:'小周',when:'明天下午三点前',line:1,source:lines[0],kind:'task'},
      {title:lines[1],owner:'小林',when:'',line:2,source:lines[1],kind:'task'},
      {title:'整理会议纪要',owner:'',when:'',line:3,source:lines[2],kind:'task'},
      {title:lines[4],owner:'',when:'下周一',line:5,source:lines[4],kind:'review'}
    ],skipped:1,duplicates:0,truncated:false
  })
})

test('Meeting notes preserve numbering provenance and spoken names without assigning a request to the speaker', () => {
  const text = [
    '## 会议纪要', '参会人：张三、李四、王五', '结论：沿用 A 方案。',
    '### 行动项', '1. 张三周五前发报价单', '（二）李四负责核对合同，明天 17:00 前给反馈',
    '  3）负责人：小王，截止：2027-01-02，提交版本一  ',
    '王伟（09:32）：请小李周四中午前提交材料', '赵姐：麻烦确认场地', '10:30 体检'
  ].join('\n')
  const {items} = parse(text)
  assert.deepEqual(items.map(item=>[item.line,item.owner,item.when]),[
    [5,'张三','周五前'],[6,'李四','明天 17:00 前'],[7,'小王','2027-01-02'],
    [8,'小李','周四中午前'],[9,'',''],[10,'','10:30']
  ])
  assert.equal(items[2].source,'  3）负责人：小王，截止：2027-01-02，提交版本一  ')
  assert.equal(items[2].title,'负责人：小王，截止：2027-01-02，提交版本一')
})

test('English labels, checked markers and local clock time remain unambiguous', () => {
  const text = 'TODO: Alex to send the deck by Friday\n- [ ] Review the deck tomorrow at 5pm\n* [X] Call Alice\nTODO: Draft project plan by Monday\nDone: Call Bob'
  assert.deepEqual(parse(text).items.map(row=>[row.title,row.owner,row.when]),[
    ['Alex to send the deck by Friday','Alex','Friday'],
    ['Review the deck tomorrow at 5pm','','tomorrow at 5pm'],
    ['Draft project plan by Monday','','Monday']
  ])
})

test('Shopping lists supply only their explicit buying intent. Bare nouns are kept for review', () => {
  assert.deepEqual(titles('买菜清单：鸡蛋、牛奶、苹果 2 斤\n买鸡蛋、牛奶\n顺路取快递'),['买鸡蛋','买牛奶','买苹果 2 斤','顺路取快递'])
  assert.deepEqual(titles('购物清单\n鸡蛋\n牛奶\n面包'),['买鸡蛋','买牛奶','买面包'])
  assert.deepEqual(parse('牛奶\n鸡蛋\n面包').items.map(row=>[row.title,row.kind]),[
    ['牛奶','review'],['鸡蛋','review'],['面包','review']
  ])
  assert.deepEqual(titles('给妈妈打电话\n买菜\n取快递\n周五上午 9:00 见医生'),['给妈妈打电话','买菜','取快递','周五上午 9:00 见医生'])
})

test('Multiple tasks share provenance but a shared owner, condition or date is never split away', () => {
  const text = '待办：预约复诊；联系物业。打印回执。\n周五前小周负责确认预算、合同\n买牛奶、鸡蛋'
  const {items} = parse(text)
  assert.deepEqual(items.map(row=>[row.title,row.line]),[
    ['预约复诊',1],['联系物业',1],['打印回执',1],['周五前小周负责确认预算、合同',2],['买牛奶',3],['买鸡蛋',3]
  ])
  assert.equal(items[0].source,items[2].source)
})

test('Exclude greetings, narration, status reports and contexts without actionable intent', () => {
  const text = '大家好\n项目进展顺利\n这是今天的会议记录\n我们昨天已经确认过计划\n开会时间是周五\n客户很满意。\n导出功能正常\n发票已收到\n测试通过\n谢谢大家\n收到\n明天见'
  assert.deepEqual(titles(text),[])
  assert.deepEqual(titles('会议纪要\n小陈负责周五前交预算表\n明天开会'),['小陈负责周五前交预算表','明天开会'])
  assert.deepEqual(titles('已完成：\n- 买药\n- 取快递\n待办：\n- 今天整理账单'),['今天整理账单'])
})

test('Done, negated and canceled items cannot become confirmed actions', () => {
  const text = [
    '- 不要删除文件','先别给客户打电话','暂时不做采购','已给对方发了邮件','不要忘记回复 Joe',
    '- [ ] 不用再核对账户','TODO: 不转账','TODO: 不开会','付款已取消','取消：提交附件',
    '无需跟进','明天不提交报告','明天不发报价','~~购买笔记本~~','✅ 整理预算','☑ 已经订票'
  ].join('\n')
  assert.deepEqual(titles(text),['不要忘记回复 Joe'])
})

test('Dedupe exact equivalent suggestions and honor later explicit completion without merging dates or people', () => {
  const text = 'TODO: 联系李雷\n- [ ] 联系李雷。\n- [ ] 买鸡蛋\n已买鸡蛋\n- [ ] 买牛奶\n- [X] 买牛奶\n明天联系李雷\n明天联系韩梅梅\n周五联系李雷'
  const result = parse(text)
  assert.equal(result.duplicates,1)
  assert.equal(result.skipped,4)
  assert.deepEqual(result.items.map(row=>[row.title,row.line]),[
    ['联系李雷',1],['明天联系李雷',7],['明天联系韩梅梅',8],['周五联系李雷',9]
  ])
  assert.equal(parse('完成了提交日报\nTODO: 提交日报').items[0].kind,'review')
})

test('Conditional, high-impact, ambiguous and stale actions all require review', () => {
  const lines = [
    '今天要不要联系小明？','请给供应商转账 2000 元','如果客户回复，再准备合同','删除旧文件',
    '明天发给客户','TODO: 授权管理员账号','- [ ] 还没完成检查','TODO: /允许','请取消酒店预订',
    '2026-12-17 交文稿','2027-02-29 交文稿','明天 26:71 交文稿'
  ]
  for (const line of lines) {
    assert.deepEqual(parse(line).items.map(row=>row.kind),['review'],line)
  }
  assert.equal(parse('2026-12-18 交文稿').items[0].kind,'task')
  assert.equal(parse('2027-02-28 交文稿').items[0].kind,'task')
})

test('No silent clipping, no broken surrogate pairs, no partial row at the input boundary', () => {
  const title = '整理' + '文'.repeat(356) + '🌱'
  assert.equal(title.length,360)
  assert.deepEqual(titles(title),[title])
  const long = parse('TODO: '+title+'了')
  assert.equal(long.truncated,true)
  assert.equal(long.items.length,0)
  const many = parse(Array.from({length:65},(_,i)=>'TODO: 整理编号 '+i).join('\n'))
  assert.equal(many.items.length,60)
  assert.equal(many.truncated,true)
  const huge = parse('买菜\nTODO: '+'长'.repeat(32000)+'，不用提交')
  assert.deepEqual(huge.items.map(row=>row.title),['买菜'])
  assert.equal(huge.truncated,true)
  for (const raw of ['',null,42,{text:'买菜'},'\r\n \n']) {
    assert.deepEqual(parse(raw),{items:[],skipped:0,duplicates:0,truncated:false})
  }
})

test('Separate chat sender lines apply to one message only, not later lines or explicitly assigned work', () => {
  const input = '张三 09:31\n我来整理会议纪要\n我来订会议室\n[09:37] 小林 @小周明天核对报价\n王丽：请@张三整理报告'
  const {items} = parse(input)
  assert.deepEqual(items.map(row=>[row.line,row.owner,row.when]),[
    [2,'张三',''],[3,'',''],[4,'小周','明天'],[5,'张三','']
  ])
  assert.equal(items[0].source,'我来整理会议纪要')
  assert.equal(items[0].title,'张三：我来整理会议纪要')
})

test('Mixed completion flags and Unicode direction controls never bypass selection', () => {
  const raw = 'TODO: 发送\u202e合同'
  const result = parse('- [x] 买牛奶；[ ] 预约体检\u2028'+raw+'\u2029- [ ] 联系\u0000财务')
  assert.deepEqual(result.items.map(row=>[row.line,row.title,row.kind]),[
    [1,'预约体检','task'],[2,'发送 合同','review'],[3,'联系 财务','review']
  ])
  assert.equal(result.items[1].source,raw)
  assert.equal(result.skipped,1)
})

test('Repeated, date-bound and near-limit inputs are deterministic and do not leak prior suggestions', () => {
  const feed = Array.from({length:1700},(_,i)=>i%2?'待办：整理合同':'待办：明天整理合同').join('\n')
  const first = parse(feed)
  assert.equal(first.duplicates,1698)
  assert.equal(first.items.length,2)
  assert.equal(first.truncated,false)
  assert.deepEqual(titles('待办：明天整理合同'),['明天整理合同'])
  assert.deepEqual(parse(feed),first)
  assert.equal(parse('TODO: '+'内'.repeat(60000)).truncated,true)
})

test('A weekly follow-up is sourced from the plan and excludes already completed progress',()=>{
  for(const layout of ['下周计划：回访尚未提交建议的试用者。','下周计划　回访尚未提交建议的试用者。','### 下周计划\n\n- 回访尚未提交建议的试用者。']){
    const text='本周进展：12 人参与试用，8 人给出建议，已修复 3 个问题。\n'+layout
    const result=parse(text)
    assert.equal(result.items.length,1)
    assert.match(result.items[0].title,/回访尚未提交建议的试用者/)
    assert.equal(result.items[0].when,'下周')
    assert.equal(result.items[0].kind,'review')
    assert.ok(text.includes(result.items[0].source))
  }
  const [task]=parse('下周计划：整理测试结果').items
  assert.equal(task.when,'下周')
  assert.equal(parse('下周计划：如果时间允许，删除草稿。').items[0].kind,'review')
  assert.equal(parse('下周计划：已完成录入。').items.length,0)
})
