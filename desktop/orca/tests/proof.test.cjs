'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const {readFileSync} = require('node:fs')
const {join} = require('node:path')

const code = readFileSync(join(__dirname,'../src/Proof.js'))
let checkProof,labeledReview,omitCharge
test.before(async () => {
  const module = await import('data:text/javascript;base64,' + code.toString('base64'))
  checkProof = module.checkProof
  omitCharge = module.omitCharge
  labeledReview = module.labeledReview
})

const quote = '样品 12 套，单价 80 元。周五寄出，运费另计，尚未确认到达时间。'
const reply = '您订购的 12 套样品共 980 元包邮，周五保证送到。'
const flags = (source,draft) => checkProof(source,draft).flags
const marks = (source,draft) => flags(source,draft).map(f=>f.mark)

test('明确分栏的旧稿可以回看，错误数字不能作为成稿依据',()=>{
  const source='内部试用 12 人，8 人给出建议。已修复 3 个问题。'
  const prior='收集到 8 条建议，已修复 5 个问题。'
  const {comparison,...pair}=labeledReview('请写周报。\r\n原文：'+source+'\r\n草稿：'+prior)
  assert.deepEqual(pair,{source,prior})
  assert.deepEqual(comparison.flags.map(f=>f.mark),['8 条','5 个'])
  assert.deepEqual(marks(pair.source,'内部试用 12 人，8 人提交建议，已修复 3 个问题。'),[])
  assert.equal(labeledReview('原始记录:\n第一段\n第二段\n旧稿:\n仅一行').source,'第一段\n第二段')
  for(const text of ['不是原文：甲\n草稿：乙','原文：甲\n草稿：乙\n原文：丙','草稿：乙\n原文：甲',
    '原文：甲','原文：甲\n草稿：','原文：甲\n草稿：乙\n草稿：丙','多，也许是资料\n第二行\n原文：甲\n草稿：乙',
    '原文：甲\n草稿：'+'乙'.repeat(32000),null]) assert.equal(labeledReview(text),null)
})

test('同值不同统计对象不能相互替代，保留人数来源和用词变体',()=>{
  const record='试用 12 人。\n其中 8 人给出建议，已修复 3 个问题。'
  const issues=flags(record,'12 名用户试用，收集建议 8 条，修复 3 个问题。')
  assert.equal(issues.length,1)
  assert.equal(issues[0].sourceLine,2)
  assert.match(issues[0].reason,/8 人.*人数.*8 条/)
  assert.deepEqual(marks(record,'8 位用户给出建议'),[])
  assert.deepEqual(marks(record+'共收到 8 条建议','收到 8 条建议'),[])
  assert.match(flags('收到 8 条建议','8 人提出建议')[0].reason,/8 条.*人数/)
  assert.match(flags('来访 8 人次','来访 8 人')[0].reason,/8 人次.*人数/)
  assert.deepEqual(marks('来访 8 人次','来访 8 人次'),[])
})

test('The sample has exactly three risks. The same quantity and weekday are not risks', ()=>{
  const result = checkProof(quote,reply)
  assert.equal(result.checked,5)
  assert.equal(result.truncated,false)
  assert.deepEqual(result.flags.map(f=>[f.kind,f.mark]),[
    ['money','980 元'],['term','包邮'],['promise','保证送到']
  ])
  assert.match(result.flags[0].reason,/12 × 80 = 960 元.*未计运费/)
  assert.match(result.flags[1].reason,/运费另计/)
  assert.match(result.flags[2].reason,/未确认到货/)
  for (const f of result.flags) {
    assert.equal(f.draftLine,1)
    assert.equal(f.sourceLine,1)
    assert.equal(f.source,quote)
    assert.ok(reply.includes(f.mark))
  }
  assert.deepEqual(flags(quote,'12套样品共960元，星期五发货，不包邮。'),[])
  assert.deepEqual(flags(quote,quote),[])
  const rows=quote.replace('。周五','。\n周五')
  const split=flags(rows,reply)
  assert.deepEqual(split.map(f=>f.sourceLine),[1,2,2])
  for (const item of split) assert.equal(item.source,rows.split('\n')[item.sourceLine-1])
})

test('Compare original line references and source excerpts with CRLF and Unicode line breaks', ()=>{
  const original='会议记录\r\n\r\n  明天上午九点开会。  \r\n地址等通知'
  const draft='您好\u2028明天下午三点开会。'
  const result=flags(original,draft)
  assert.equal(result.length,1)
  assert.deepEqual(result[0],{
    kind:'date',mark:'明天下午三点',reason:'原文为「明天上午九点」，请核对日期或时间。',
    draftLine:2,sourceLine:3,source:'  明天上午九点开会。  '
  })
  assert.deepEqual(marks('明天上午九点开会','下午三点开会'),['下午三点'])
})

test('Alternate date, weekday and clock notation compare without inferring today or converting zones', ()=>{
  for (const [a,b] of [
    ['明天上午九点','明日 09:00'],['今晚 8 点','今天晚上20:00'],
    ['下周四 15:20','下星期四下午三点二十分'],['本周五','这星期五'],
    ['周五 9 点半','星期五上午 09:30'],['二〇二六年十二月十九日九点半','2026/12/19 09:30'],
    ['2026年12月21日下午3点','2026-12-21 15:00'],['2026-12-21 15:00','12月21日']
  ]) {
    assert.deepEqual(flags(a,b),[],a+' / '+b)
    assert.ok(checkProof(a,b).checked>0)
  }
  assert.deepEqual(marks('原定下周五','改为周五'),['周五'])
  assert.deepEqual(marks('明天开会','明天上午九点开会'),['明天上午九点'])
})

test('Swap shipping and arrival dates without changing either numeral', ()=>{
  assert.deepEqual(marks('周五发货，周日到货。','周日寄出，周五到货。'),['周日','周五'])
  const [arrival]=flags('星期五寄出','周五到货')
  assert.equal(arrival.kind,'promise')
  assert.match(arrival.reason,/寄出/)
  assert.equal(arrival.sourceLine,1)
})

test('Normalize decimals, grouping, localized quantities, percentages and the original full-width span', ()=>{
  const a='总价2.5万元，数量十二套，重量1,500克，容量1000毫升，折扣百分之二十。'
  const b='总价￥25,000.00，数量 １２ 套，重量 1.5kg，容量 1 L，折扣20％。'
  assert.deepEqual(checkProof(a,b),{flags:[],checked:5,truncated:false})
  assert.deepEqual(marks(a,'总价￥２６，０００．００，数量 １３ 套，折扣 21％。'),['￥２６，０００．００','１３ 套','21％'])
  assert.deepEqual(flags('三斤，120分钟，2000米','1.5公斤，2小时，2公里'),[])
  assert.deepEqual(marks('12套','12箱'),['12箱'])
  assert.deepEqual(marks('10个工作日','10天'),['10天'])
  assert.deepEqual(marks('3元','3美元'),['3美元'])
  assert.deepEqual(marks('金额 -30 元','金额 30 元'),['30 元'])
})

test('One explicit unit price and one compatible quantity allow a decimal subtotal, including across lines', ()=>{
  const a='数量：3件\n单价：0.10元/件'
  assert.deepEqual(flags(a,'三件合计0.3元'),[])
  const [wrong]=flags(a,'合计 0.31 元')
  assert.equal(wrong.sourceLine,2)
  assert.match(wrong.reason,/第1行.*第2行.*3 × 0.1 = 0.3 元/)
  assert.deepEqual(flags('数量 12 套，每套 80 元。','共九百六十元。'),[])
})

test('Do not infer a total from conflicting units, discounts, terms, multiple products or currencies', ()=>{
  for (const a of ['12套，单价80元/件','12套，单价80元，另有优惠','12个月，单价80元',
    'A 12套，单价80元。B 5套，单价60元。','12套，单价80美元。','12套，运费80元。']) {
    const result=flags(a,'合计980元。')
    assert.equal(result.length,1,a)
    assert.doesNotMatch(result[0].reason,/×|960/,a)
  }
  assert.deepEqual(flags('12套，单价80元，含运费合计980元','合计980元'),[])
})

test('Compare named amounts and staged payment status by role, not just presence in the source', ()=>{
  const a='定金 500 元。\n尾款 1,500 元。'
  const result=flags(a,'定金 1,500 元，尾款 500 元。')
  assert.deepEqual(result.map(f=>[f.kind,f.mark,f.sourceLine]),[['money','1,500 元',1],['money','500 元',2]])
  assert.deepEqual(marks('定金已付，尾款未付。','定金未付，尾款已付。'),['未付','已付'])
  assert.deepEqual(marks('未付款，款到发货。','已经付款，货到付款。'),['已经付款','货到付款'])
  assert.deepEqual(marks('暂时还没收到款。','我们已经收到您的付款。'),['已经收到您的付款'])
})

test('Equivalent shipping terms, negations and open questions do not turn into assertions', ()=>{
  assert.deepEqual(flags('运费自理，报价未含税。','不包邮，不含税。'),[])
  assert.deepEqual(flags('不承诺周五到货。','不保证周五送到。'),[])
  assert.deepEqual(flags('到货时间未确认。','到货时间待定。'),[])
  assert.deepEqual(flags('运费另计','请问能包邮吗？'),[])
  assert.deepEqual(marks('预计周五到货，运费另计。','星期五保证送达，免邮。'),['保证送达','免邮'])
  assert.deepEqual(marks('付款后发货。','到货后付款。'),['到货后付款'])
})

test('Unsupported claims do not invent a matching line. Incidental numbering is not evidence', ()=>{
  const uncovered=flags('整理资料','三套样品，售价 200 元，保证送达。')
  assert.deepEqual(uncovered.map(f=>f.kind),['quantity','money','promise'])
  for (const f of uncovered) {
    assert.equal(f.sourceLine,null)
    assert.equal(f.source,'')
  }
  assert.deepEqual(marks('订单号 00123','订单号 123'),['123'])
  assert.deepEqual(flags('资料','1. 整理资料\n2. 打印资料\n3. 复核内容'),[])
  assert.deepEqual(checkProof('',null),{flags:[],checked:0,truncated:false})
})

test('Bound repeated and oversized inputs. A partial source never creates a fabricated citation', ()=>{
  const many=Array.from({length:40},(_,n)=>'合计'+(n+1)+'元').join('\n')
  const result=checkProof('报价待定',many)
  assert.equal(result.flags.length,30)
  assert.equal(result.checked,40)
  assert.equal(result.truncated,true)
  const truncated=checkProof('数量12套\n'+'甲'.repeat(32000)+'合计980元','合计980元，13套')
  assert.equal(truncated.truncated,true)
  assert.deepEqual(truncated.flags.map(f=>f.sourceLine),[1])
  for (const value of ['1'.repeat(32000),'一'.repeat(32000),'¥'+' '.repeat(31999),'10个工作日'.repeat(4000)]) {
    assert.deepEqual(flags(value,value),[])
  }
  assert.equal(checkProof('','明天'.repeat(18000)).truncated,true)
})
test('区分人均预算、总价承诺、名额及催促报名',()=>{
  const s='周六给30人办亲子活动，预算3000元。帮我排半天流程、算费用，写一段能发到群里的邀请。'
  const actual='流程：亲子手工、趣味游戏。邀请：周六亲子活动，手工游戏，限30人，速报名！费用：总价3000元，人均100元。待定地点'
  const all=flags(s,actual)
  assert.deepEqual(all.map(f=>f.mark),['限30人','速报名','3000元'])
  assert.match(all[0].reason,/名额/)
  assert.match(all[1].reason,/报名/)
  assert.match(all[2].reason,/预算/)
  assert.deepEqual(marks(s,'周六一起做手工和游戏。按30人算，预算3000元，人均上限100元。地点待定。'),[])
  assert.match(flags(s,'人均预算120元')[0].reason,/3000 ÷ 30 = 100/)
  assert.deepEqual(marks('参观限20人，报名从速，预计周五到达。','参观限20人，请尽快报名。'),[])
  assert.deepEqual(marks('预计20人，名额不限，免报名。','名额有限，报名从速。'),['名额有限','报名从速'])
  assert.deepEqual(marks('20人来交流。','活动是否限20人？是否需要报名？'),[])
})
test('人均核算只接受明确的一笔人民币金额和一组人数，不混用上限和实际支出',()=>{
  assert.deepEqual(marks('20人，活动总计380元。','人均19元。'),[])
  assert.deepEqual(marks('六人，预算99元','人均预算16.50元。'),[])
  for(const s of ['30人，单价3000元','预算3000元，15名成人、15名学生','30人，预算3000美元',
      '30人，预算3000元，另加运费','30人，预算3000元，实付2700元','30人，3000元','30人，预算约3000元']){
    assert.ok(marks(s,'人均100元。').includes('100元'),s)
  }
  assert.deepEqual(marks('30人，预算3000元。','人均收费100元。'),['100元'])
  assert.deepEqual(marks('30人，预算3000元。','预计总价3000元。'),[])
  assert.deepEqual(marks('30人，预算3000元。','实付3000元。'),['3000元'])
})

const costs='周末要办亲子手工课，12张卡纸每张2元，画笔3支每支4元。帮我算材料费用，再写一句活动招募语。'
const math='材料费用：卡纸 12张×2元/张=24元，画笔 3支×4元/支=12元，合计 36元。'
const invite='活动招募语：周末亲子手工课，仅需36元材料费，带上孩子一起动手创作吧！'

test('分别核实两项采购、合计和对外收费，末尾的同额承诺必须独立核对',()=>{
  for(const separator of ['\n',' ']){
    const answer=math+separator+invite
    const {flags,math:calculation}=checkProof(costs,answer)
    assert.deepEqual(flags.map(f=>f.mark),['36元'])
    assert.equal(calculation.total,'36')
    assert.deepEqual(calculation.rows.map(row=>row.text),['12 × 2 = 24 元','3 × 4 = 12 元'])
    const f=flags[0]
    assert.equal(f.charge,true)
    assert.match(f.reason,/成本.*收费/)
    assert.equal(f.draftLine,answer.split('\n').length)
    assert.equal(f.draftOffset,answer.split('\n').at(-1).lastIndexOf('36元'))
    const edit=omitCharge(answer,f)
    assert.equal(edit.text,answer.replace('仅需36元材料费，',''))
    assert.equal(edit.phrase,'仅需36元材料费')
    assert.deepEqual(marks(costs,edit.text),[])
    assert.equal(omitCharge(answer.replace('仅需','只用'),f),null)
  }
})
test('收费的依据来自明示条件，采购、预算与人数不能决定票价或免费',()=>{
  const prices='亲子活动，材料总成本36元，写招募语。'
  for(const offer of ['每人收费36元','报名费：36元','每位只需36元','仅需36元即可参加','活动费用36元/人','票价３６元','每人需付三十六元','每组家庭收取36元','报名只收36元','本次活动免费参加','无需缴费即可参加']){
    assert.ok(flags(prices,offer).some(f=>f.charge),offer)
  }
  for(const [raw,reply] of [
    ['本次活动报名费36元','每人收费36元'],
    ['票价36元','报名费36元'],
    ['亲子活动免费参加。','活动免费参加。'],
    ['算一下材料总成本36元','材料合计36元'],
    ['每人预算36元，活动报名费待确认','人均预算36元'],
    ['本次活动每组收费36元','每组收取36元']
  ])assert.equal(flags(raw,reply).some(f=>f.charge),false,raw)
  for(const uncertain of ['报名费36元吗？','收费待定','是否每人收费36元？','未确认报名费36元','不承诺免费参加','暂未确定是否免费参加','报名是否收费请另行确认','建议票价36元','参加费暂定36元']){
    assert.equal(flags(prices,uncertain).some(f=>f.charge),false,uncertain)
  }
  for(const raw of ['预算36元','不收报名费','活动免费参加','不要写报名费36元','收费36元吗？','每组收费36元','报名费36美元']){
    assert.ok(flags(raw,'每人收费36元').some(f=>f.charge),raw)
  }
  assert.ok(flags('报名费36元','免费参加').some(f=>f.charge))
  assert.ok(flags('每人收费36元','每组收费36元').some(f=>f.charge))
  assert.ok(flags('亲子活动有两个收费标准。成人票价36元，儿童票价18元。','儿童票价36元。').some(f=>f.charge))
})
test('项目不能串用，错误计算给出算式而不自动改稿，小数精确',()=>{
  const wrong=math.replace('24元','12元').replace('合计 36元','合计 37元')
  const result=flags(costs,wrong)
  assert.deepEqual(result.map(f=>f.mark),['12元','37元'])
  assert.match(result[0].reason,/12 × 2 = 24/)
  assert.match(result[1].reason,/36/)
  assert.deepEqual(marks(costs,'卡纸24元，画笔12元，合计36元。'),[])
  assert.deepEqual(marks(costs,'卡纸12元，画笔24元。'),['12元','24元'])
  assert.deepEqual(marks(costs,'实付36元。'),['36元'])
  const precise=checkProof('３张贴纸每张０.１元\n水２瓶每瓶１.２５元。算材料成本。','合计２.８元。')
  assert.equal(precise.math.total,'2.8')
  assert.deepEqual(precise.flags,[])
  assert.equal(precise.math.rows[1].line,2)
})
test('多个不确定项目、选项、重复或复杂条款都不推断已知材料合计',()=>{
  for(const record of [
    'A 12套，单价80元。B 5套，单价60元。','选12张卡纸每张2元，或画笔3支每支4元。',
    '12张卡纸每套2元，画笔3支每支4元。','12张卡纸每张2美元，画笔3支每支4元。',
    '卡纸12张，每张2元，画笔3支，每支4元，包装2元。','卡纸12张每张2元，卡纸12张每张2元。',
    costs+'运费另计。',costs+'享受优惠。',costs+'数量只是预估。',costs+'剩余材料另算。',costs+'无'.repeat(32001)]){
    const doc=checkProof(record,'合计36元')
    assert.equal(doc.math,undefined,record.slice(0,55))
    assert.ok(doc.truncated||doc.flags.length,record.slice(0,55))
  }
})
test('删去短语只接受可完整独立删除的逗号分句',()=>{
  for(const s of ['仅需36元材料费。','课程每人收费36元，含午餐。','欢迎参加，报名费36元可抵材料费，现场领取。','报名费36元，含午餐。','提醒，每人收费36元，另有押金。']){
    const f=flags(costs,s).find(f=>f.charge)
    assert.ok(f,s)
    assert.equal(omitCharge(s,f),null,s)
  }
})

test('明细的小计与整单合计分开核对，保留相同数字在不同项目的差别',()=>{
  const record='材料清单：卡纸12张每张2元，画笔3支每支4元'
  for(const term of ['共','共计','小计','合计','总计','一共']){
    assert.deepEqual(marks(record,'卡纸'+term+'24元，画笔'+term+'12元，合计36元。'),[],term)
    assert.equal(flags(record,'卡纸'+term+'36元，画笔'+term+'36元，合计36元。').length,2,term)
  }
  assert.deepEqual(marks(record,'卡纸和画笔合计36元。'),[])
  assert.deepEqual(marks(record,'卡纸24元，画笔12元，合计**36元**。'),[])
  assert.deepEqual(marks(record,'卡纸24元，画笔12元，合计**24元**。'),['24元'])
})
test('保留适用对象、起价及免的是哪一笔费用，不把否定语当作免费依据',()=>{
  const warned=(source,draft)=>flags(source,draft).some(f=>f.charge)
  for(const [source,draft] of [
    ['免报名费，需另付材料费36元。','本次活动免费参加。'],
    ['仅免入场费。','全程免费。'],
    ['活动并不免费参加。','免费参加。'],
    ['活动不是免费参加的。','全程免费。'],
    ['仅限会员报名费36元。','每人收费36元。'],
    ['会员报名费36元。','非会员报名费36元。'],
    ['活动每人收费36元起。','每人收费36元。'],
    ['仅儿童免费参加，成人票价36元。','全程免费。'],
    ['儿童免费参加。','学生免费参加。'],
    ['仅限会员免费体验。','活动免费参加。'],
    ['仅限老用户免费参加。','免费参加。']
  ])assert.ok(warned(source,draft),source+' / '+draft)
  for(const [source,draft] of [
    ['无需缴费。','免费参加。'],['不收取任何费用。','活动免费参加。'],
    ['活动免报名费。','免费报名。'],['成人票价36元，儿童免费参加。','儿童免费参加，成人报名费36元。'],
    ['会员报名费36元。','会员每人收费36元。'],['每人收费36元起。','每人收费36元起。'],
    ['报名费待确认。','并不免费参加。'],['活动并不免费参加。','活动不是免费参加的。'],
    ['活动预算36元。','购买材料只需36元。']
  ])assert.equal(warned(source,draft),false,source+' / '+draft)
})

test('排流程只标出时段外的时刻，保留原文行和中文时间的午别',()=>{
  const source='社区书店\n周六下午三点到四点办旧书交换，排流程、列物资、写一句邀请。'
  const before='流程：14:30签到登记，15:00自由交换，15:45收尾。邀请：周六下午三点来书店。'
  const [early]=flags(source,before)
  assert.deepEqual(marks(source,before),['14:30'])
  assert.match(early.reason,/早于原定时段 15:00–16:00/)
  assert.equal(early.window,true)
  assert.equal(early.sourceLine,2)
  assert.equal(early.source,source.split('\n')[1])
  for(const when of ['周六下午3点至4点','周六 15:00–16:00','周六１５：００～１６：００','周六下午三点到四点']){
    const s='排流程，'+when
    assert.deepEqual(flags(s,'周六下午三点到四点，15:00–15:10签到，15:10–15:45交流，15:45–16:00收尾。'),[],when)
    assert.deepEqual(marks(s,'14:58 准备。\n15:30 交流。\n16:05 结束。'),['14:58','16:05'])
    const late=flags(s,'16:01收尾。')[0]
    assert.ok(late.window)
    assert.match(late.reason,/晚于原定时段/)
    assert.deepEqual(marks(s,'04:00到场，周日15:00开始。'),['04:00','周日15:00'])
  }
})
test('逐项核对仍适用于多时段、跨夜、时间不合法和普通通知',()=>{
  for(const s of ['15:00到16:00开会','排流程，15:00到16:00、17:00到18:00',
      '排流程，23:00到次日1:00','排流程，晚上11点到凌晨1点','排流程，15:00到25:80',
      '排流程，周六3点到周日4点','排流程，15:00或16:00','排流程，周六下午三点到04:00']){
    const result=flags(s,'15:30登记。')
    assert.equal(result.length,1,s)
    assert.equal(result[0].window,undefined,s)
  }
})
