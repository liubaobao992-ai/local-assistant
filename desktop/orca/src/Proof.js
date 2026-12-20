// Compare a draft with supplied text only. The UI always gets original spans,
// never a guessed correction. No date inference, I/O, or currency conversion.
const INPUT_LIMIT = 32000
const FLAG_LIMIT = 30

// Only split explicit, unambiguous labels on their own lines. A previous
// draft may contain exactly the numbers we're trying to catch, so never
// fold it into the source when checking the returned revision.
export function labeledReview(text){
  if(typeof text!=='string'||text.length>INPUT_LIMIT)return null
  const body=text.replace(/\r\n?|[\u2028\u2029]/g,'\n')
  const markers=[...body.matchAll(/^[ \t]*(原文|原始记录|旧稿|草稿)[ \t]*[:：][ \t]*/gm)]
  if(markers.length!==2)return null
  const [a,b]=markers
  if(!['原文','原始记录'].includes(a[1])||!['旧稿','草稿'].includes(b[1]))return null
  const instruction=body.slice(0,a.index).trim()
  if(instruction.length>240||instruction.includes('\n'))return null
  const source=body.slice(a.index+a[0].length,b.index).trim()
  const prior=body.slice(b.index+b[0].length).trim()
  if(!source||!prior||/(?:旧稿|草稿|待发稿)[ \t]*[一二三四五六七八九十\d]*[ \t]*[:：]/u.test(source))return null
  const comparison=checkProof(source,prior)
  return {source,prior,comparison}
}

// Only fold characters that preserve UTF-16 offsets in the original line.
function fold(line) {
  return line.replace(/[！-～]/g,c=>String.fromCharCode(c.charCodeAt(0)-0xfee0))
    .replace(/￥/g,'¥').replace(/−/g,'-').replace(/\u3000/g,' ')
}

const digits = '零一二三四五六七八九'
function cardinal(raw) {
  const text = raw.replace(/〇/g,'零').replace(/两/g,'二')
  if (/^\d+$/.test(text)) return Number(text)
  if (!/[十百千万亿]/.test(text)) return Number([...text].map(ch=>digits.indexOf(ch)).join(''))
  const units = {十:10,百:100,千:1000,万:10000,亿:100000000}
  let result=0, group=0, n=0
  for (const char of text) {
    const multiple = units[char]
    if (!multiple) n=digits.indexOf(char)
    else {
      if (multiple<10000) group+=(n||1)*multiple
      else {result+=(group+n)*multiple;group=0}
      n=0
    }
  }
  return result+group+n
}

// Integer scaling avoids floating-point mismatches such as 3 × 0.1.
const SCALE = 100000000n
function decimal(raw) {
  const [whole,fraction=''] = raw.replace(/,/g,'').split(/[.点]/)
  const main = /^\d+$/.test(whole) ? whole : cardinal(whole)
  const tail = fraction.replace(/[零〇一二三四五六七八九]/g,ch=>String(cardinal(ch)))
  return BigInt(main)*SCALE + BigInt(tail.padEnd(8,'0'))
}
function format(value) {
  const cents = (value%SCALE).toString().padStart(8,'0').replace(/0+$/,'')
  return String(value/SCALE)+(cents ? '.'+cents : '')
}

const cnDigits = '[零〇一二两三四五六七八九十百千万亿]'
const small = `(?:\\d{1,2}|${cnDigits}{1,3})`
const calendar = String.raw`(?:(?:\d{4}|[零〇一二三四五六七八九]{4})年)?${small}月${small}[日号]?|\d{4}[-/.]\d{1,2}[-/.]\d{1,2}`
const weekday = /(?:下下|上|下|本|这)?(?:周|星期|礼拜)[一二三四五六日天1-7]/
const day = `(?:${calendar}|${weekday.source}|[今明昨][天日]|后天|[今明][早晚]|${small}[日号])`
const period = '(?:上午|早上|凌晨|中午|下午|午后|傍晚|晚上)'
const clock = String.raw`(?:\d{1,2}:\d{2}|${small}\s*[点时](?:半|一刻|三刻|${small}分?)?(?!元|块|%))`
const datePattern = String.raw`(?:${day}(?:\s*${period})?(?:\s*${clock})?|${period}(?:\s*${clock})?|${clock})`
const datePieces = new RegExp(String.raw`^(${day})?\s*(${period})?\s*(${clock})?$`)

function dateValue(mark) {
  const [,raw='',part='',at=''] = datePieces.exec(mark.replace(/\s+(?=[点时])/g,'')) || []
  let dayKey = raw.replace(/明日|明早|明晚/,'明天').replace(/今日|今晚|今早/,'今天')
  const week = weekday.exec(raw)
  if (week) dayKey=raw.replace(/星期|礼拜/,'周').replace(/日|天/,'七')
    .replace(/^这/,'本').replace(/[一二三四五六七]/,ch=>String(cardinal(ch)))
  else if (/[月/.号-]/.test(raw) || /[\d一二三四五六七八九十]日/.test(raw)) {
    dayKey=raw.split(/[-年/月.日号]/).filter(Boolean).map(cardinal).join('-')
  }
  const ampm = part || (raw.endsWith('晚')?'晚上':raw.endsWith('早')?'早上':'')
  let value = ampm.replace('早上','上午')
  if (at) {
    const [hh,mm] = at.replace(/分$/,'').split(/[:时点]/)
    let hour=cardinal(hh)
    if (/下午|午后|晚上|傍晚/.test(ampm) && hour<12) hour+=12
    if (ampm==='中午' && hour>=1 && hour<4) hour+=12
    if (ampm==='凌晨' && hour===12) hour=0
    const minute = ({半:30,一刻:15,三刻:45})[mm] ?? cardinal(mm||'0')
    value=hour+':'+minute
  }
  return {key:dayKey+'|'+value,day:dayKey,at:value}
}

// Compare a timetable against one unambiguous, same-day interval. An ordinary
// appointment, two distinct dates or an overnight range retain strict matching.
function minutes(fact){
  const [hour,minute]=fact.at.split(':').map(Number)
  return hour>=0&&hour<24&&minute>=0&&minute<60?hour*60+minute:null
}
function interval(first,last,rows){
  if(!first||first.line!==last.line||first.role||last.role||
     (last.day&&last.day!==first.day))return null
  const between=rows[first.line-1].slice(first.start+first.mark.length,last.start)
  if(!/^\s*(?:至|到|[-~—–～－])\s*$/u.test(between))return null
  const from=minutes(first)
  let until=minutes(last)
  if(from===null||until===null)return null
  // “下午三点到四点” inherits the first meridiem. Never turn an
  // explicit 04:00 into 16:00, or silently roll over to the next day.
  if(until<from&&until<12*60&&/下午|午后|傍晚|晚上|[今明]晚/u.test(first.mark)&&
     !last.day&&/^[\d一二两三四五六七八九十]{1,3}\s*[点时]/u.test(fold(last.mark)))until+=12*60
  if(from>=until)return null
  return {from,until,first,last}
}
function schedule(facts,rows,full){
  if(!/流程|日程|排程|时间表|安排.{0,6}(?:活动|时间|环节)|活动安排/u.test(full))return null
  const dates=facts.filter(f=>f.kind==='date')
  if(dates.length!==2)return null
  return interval(dates[0],dates[1],rows)
}
function scheduleCheck(fact,range){
  if(!range||fact.kind!=='date'||fact.role||
     (fact.day&&range.first.day!==fact.day))return null
  const at=minutes(fact)
  if(at===null)return null
  const {first,last,from,until}=range
  if(at>=from&&at<=until)return {ok:true}
  const label=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')
  return {issue:{ref:at<from?first:last,window:true,
    reason:(at<from?'早于':'晚于')+'原定时段 '+label(from)+'–'+label(until)+'，请确认是否'+(at<from?'需要提前到场。':'允许延后结束。')}}
}

const measures = {
  g:['重量',1],克:['重量',1],kg:['重量',1000],公斤:['重量',1000],千克:['重量',1000],斤:['重量',500],
  ml:['容量',1],毫升:['容量',1],l:['容量',1000],升:['容量',1000],
  米:['长度',1000],m:['长度',1000],毫米:['长度',1],mm:['长度',1],cm:['长度',10],厘米:['长度',10],
  公里:['长度',1000000],千米:['长度',1000000],km:['长度',1000000],
  分钟:['时长',60],小时:['时长',3600],秒:['时长',1]
}
const count = /套|件|箱|盒|个|份|台|张|包|支|瓶|本|批|袋|只|组|条|双|把|卷|块|辆|桶|盘|单/
const countUnit = new RegExp('^(?:'+count.source+')$')
const units = `(?:${Object.keys(measures).sort((a,b)=>b.length-a.length).join('|')}|(?:个\\s*)?工作日|个月|天|周|年|人次|人|名|位(?!数)|次|项|折|%|平方米|㎡|${count.source})`
const arabic = /(?:\d{1,3}(?:,\d{3}){1,5}|\d{1,20})(?:\.\d{1,8})?/
const amount = String.raw`(?:${arabic.source}|${cnDigits}{1,14}(?:点[零〇一二三四五六七八九]{1,8})?)`
const currency = '(?:人民币|CNY|RMB|USD|EUR|美元|欧元|港币|港元|日元|美金|¥|\\$|€)'
const money = String.raw`(?:${currency}\s*(?:[-+]\s*)?${amount}(?:\s*(?:[万亿]元?|元|块钱))?|${amount}\s*(?:万|亿)?(?:美元|欧元|港元|日元|美金|元|块钱|CNY|USD|EUR|RMB))`
const quantity = String.raw`(?:百分之\s*${amount}|${amount}\s*${units})`
const token = new RegExp(String.raw`(?<![\da-z_.])(?:(?<money>[-+]?${money})|(?<date>${datePattern})|(?<quantity>[-+]?${quantity})|(?<number>[-+]?${arabic.source}))(?![\da-z_])`,'gi')
const findAmount = new RegExp(amount)

function priceRole(before,after) {
  before=before.replace(/[*_]/g,'')
  after=after.replace(/[*_]/g,'')
  if(/(?:人均|每人平摊|每人预算)(?:预算|费用|成本|开支|金额)?(?:上限|最多|不超过)?\s*(?:是|为|约|[:=])?\s*$/u.test(before))return '人均'
  if(/(?:人均收费|每人收取|每人应付)\s*(?:是|为|[:=])?\s*$/u.test(before))return '收费'
  if(/(?:预算(?:上限|总计|总额|最多|不超过)?|预计总价|预计合计)\s*(?:是|为|[:=])?\s*$/u.test(before))return '预算'
  if (/(?:单价|每[\u4e00-\u9fff]{1,2}|每件价|每套价|一套|一件|每个|每公斤)\s*(?:是|为|约|[:=])?\s*$/.test(before) ||
      /^\s*(?:[/每])\s*[\u4e00-\u9fff]/.test(after)) return '单价'
  const label = before.match(/(订金|定金|押金|尾款|首付|运费|邮费|总计|合计|一共|共计|小计|总价|总金额|共|总额|应付|实付|优惠|折扣)\s*(?:是|为|约|[:=])?\s*$/)?.[1]
  if (/^(?:总计|合计|一共|共计|总额|总价|总金额|小计|共)$/.test(label)) return '合计'
  return label==='邮费' ? '运费' : label || ''
}

// A cost or a budget does not set an admission price. Track a payment
// condition separately, even if the amount already appeared verbatim.
const undecided=/是否|可否|能否|[?]|[吗呢]|待定|另议|未定|待确认|未确认|未确定|还没(?:有)?决定|尚未|不确定|暂定|可能|预计|如果|假如|假设|建议|例如|比如|拟定|可考虑|(?:不应|不要|不得|不承诺|不能|不收|别写|勿写|未提|不含|免收|免除|并非|无需再|不代表|不等于|不能据此)/
// A price applies only to the quoted audience and terms, even when the
// same numeric value appears elsewhere in the conversation.
function audience(left){
  const named=/(?:非会员|会员|儿童|学生|成人|老人|小孩|大人|新用户|老用户|新客|老客|新生|家长|志愿者|教师|早鸟|团购)/u.exec(left)
  if(named)return named[0]
  const restricted=/(?:仅限|限于|只限|仅向|仅对)(.{1,12}?)(?=报名|入场|收费|每[人位组]|参加|体验|活动|票价|门票|$)/u.exec(left)
  return restricted?'限'+restricted[1]:''
}
function offered(line,start,end){
  const left=line.slice(Math.max(0,start-44),start).split(/[,。;?!]/).pop().replace(/[\s*_]/g,'')
  const right=line.slice(end,end+28).split(/[,。;!]/)[0].replace(/[\s*_]/g,'')
  if(undecided.test(left+right)||/^(?:为例|起算|预算|成本|以内|左右|上下|以上|以下)|^(\?|能否)/u.test(right))return ''
  if(/(?:报名费(?:用)?|入场费|入场券|票价|门票|参加费(?:用)?|参与费|活动收费|收取|收费|缴纳|需缴|需付|应缴|仅收|只收|仅需|只需|支付|实收|交纳|需交|每(?:人|位|组|家|户))(?:(?:为|是|:|=)|(?:材料费|费用|报名费|门票|标准|价格|单价|各|共)){0,3}$/u.test(left)||
     /^(?:即可|就能|即可来|就可以)(?:参加|参与|报名|体验|入场)|^(?:入场费|报名费|门票)/u.test(right)||
     (/(?:活动费用|费用|材料费|学费|课费|体验价|活动价|售价)[:=为是]?$/u.test(left)&&
       (/^[/每](?:人|位|组|家|户)/.test(right)||/邀请|招募|报名|入场|欢迎参加/.test(line.slice(Math.max(0,start-65),start))))){
    if(/(?:预算|总成本|成本|总计|合计|开支|支出|采购|购买(?:材料|用品)|人均费用|人均分摊)/u.test(left)||
       /(?:已|未|待)(?:支付|付款)|实付|(?:无需|不用|不必)(?:缴纳|支付)|付给|已收取/.test(left)||
       /^(?:[/每](?:张|件|个|支|箱|份|瓶|套)|采购|成本|运费|货款)/.test(right))return ''
    // Bare “只需” may just describe the cost of an object.
    if(/(?:仅需|只需|每人|每位|每家|每组|每户|支付)$/.test(left)&&
       !/报名|票价|入场|招募|邀请|参加|参与|活动|课程|材料费|门票|家庭|收费|缴费|每[人组位](?:仅需|只需)/.test(line.slice(Math.max(0,start-80),end+32)))return ''
    const unit=/每(?:组|个家庭)|按组/.test(left)||/^[/每]组/.test(right)?'组':
       /每[家户]|按家庭/.test(left)||/^[/每][家户]/.test(right)?'家庭':'人'
    return [unit,audience(left),/^(?:起|以上)|^[/每][人位组家户]起/.test(right)?'起':''].join('/')
  }
  return ''
}
const freeOffer=/(?:全程免费|免费(?:参加|参与|体验|入场|报名|开放)|(?:活动|课程|参加|报名|入场)(?:完全|全程)?免费(?!报名|入场)|(?:免(?:收)?|不收(?:取)?)(?:报名费|入场费|材料费)|无需缴费|不收(?:取)?(?:任何)?费用)/g
function freeScope(phrase,before,after){
  const left=before.replace(/[\s*_]/g,'')
  if(undecided.test(left+after)||/(?:不|不是|并非|不会|非|不再|无法|未|没有|不允许|不支持|取消)$/.test(left))return ''
  const scope=/报名/.test(phrase)?'报名费':/入场/.test(phrase)?'入场费':/材料费/.test(phrase)?'材料费':
    /体验/.test(phrase)?'体验':'参加'
  return ['免费',scope,audience(left)].join('/')
}
function chargeIssue(fact,charges,ref){
  if(!fact.charge)return
  const fee=charges.get(fact.charge)
  if(fee?.size===1&&fee.has(fact.key))return
  const other=fee?.size===1?fee.values().next().value:undefined
  const reason=fact.kind==='offer'
    ?charges.size?'请核对免费项目和适用对象。免报名费不一定能免费参加。':'原文没有确认这项免费条件。请核实后再写进通知。'
    :other?'原文的收费金额是「'+other.mark+'」。请核对收费对象和金额。'
    :charges.size?'请核对适用对象、计价单位和金额，留意是否为起价。'
    :'采购成本或预算不能直接当作收费标准。请确认是否收费，或删去这处说法。'
  return {charge:true,reason,ref:other||ref}
}

// Only an isolated, optional phrase with intact neighbours can be omitted.
// Keep this a reversible, user-triggered edit to the local copy.
export function omitCharge(draft,flag){
  if(!flag?.charge||!Number.isInteger(flag.draftOffset)||typeof draft!=='string')return null
  const lines=draft.split('\n'), index=flag.draftLine-1
  const line=lines[index], pos=flag.draftOffset
  if(!line||pos<0||!line.startsWith(flag.mark,pos)||!/(?:招募|邀请|欢迎|邀你|一起来|一起来做|亲子|来参加|报名)/.test(line))return null
  const left=line.slice(0,pos), right=line.slice(pos+flag.mark.length)
  const head=/[,，]([ \t]*(?:仅需|只需|仅收|只收)[ \t]*)$/.exec(left)
  const tail=/^([ \t]*(?:材料费|报名费|入场费)?[ \t]*)[,，][ \t]*(?=\S)/.exec(right)
  if(!head||!tail||!left.slice(0,head.index).trim()||/押金|另收|费用|另付|付款|缴费|抵扣|包含|含餐|优惠|免费|仍需|另有|不含|退费/.test(right.slice(tail[0].length)))return null
  const phrase=(head[1]+flag.mark+tail[1]).trim()
  lines[index]=left.slice(0,head.index+1)+right.slice(tail[0].length)
  return {phrase,text:lines.join('\n')}
}

function scalar(match,line) {
  const [mark] = match
  const before = line.slice(Math.max(0,match.index-15),match.index)
  const after = line.slice(match.index+mark.length,match.index+mark.length+12)
  if (match.groups.date) return {kind:'date',...dateValue(mark)}
  if (match.groups.number) {
    if (/^\s*$/.test(before) && /^[.、)]/.test(after)) return null
    const role = before.match(/(订单号|单号|编号|邮编|电话|合同号|数量|型号)\s*[:#]?\s*$/)?.[1] || ''
    return {kind:'number',role,key:role && role!=='数量' ? mark : String(decimal(mark.replace(/^[+-]/,''))*(mark.startsWith('-')?-1n:1n))}
  }
  const raw = findAmount.exec(mark.replace(/^百分之/,''))[0]
  const value = decimal(raw)*(mark.includes("-")?-1n:1n)
  const suffix = mark.split(raw).pop().trim()
  if (match.groups.money) {
    const currency = /美元|美金|USD|\$/i.test(mark) ? 'USD' : /欧元|EUR|€/i.test(mark) ? 'EUR' :
      /港币|港元/.test(mark) ? 'HKD' : /日元/.test(mark) ? 'JPY' : 'CNY'
    const scaled = value * (suffix.startsWith('万')?10000n:suffix.startsWith('亿')?100000000n:1n)
    return {kind:'money',role:priceRole(before,after),key:currency+scaled,currency,value:scaled,
      per:after.match(/^\s*\/\s*(.)/)?.[1] || before.match(/每(.)\s*[:=]?\s*$/)?.[1] || ''}
  }
  const unit = mark.startsWith('百分之')?'%':suffix.toLowerCase().replace(/^个\s*工作日$/,'工作日')
  const [dimension,multiple] = measures[unit] || [/^(人|名|位)$/.test(unit)?'人数':unit,1]
  return {kind:'quantity',role:dimension,key:dimension+value*BigInt(multiple),unit,value}
}

// Negative forms must win over their positive substrings (e.g. “不包邮”).
const terms = [
  ['名额限制', /(?:名额|人数)不限|不限(?:名额|人数)|不设(?:名额|人数)(?:上限|限制)?/g,
    /名额有限|仅?限(?:额|招)?\s*[一二三四五六七八九十百千两\d]+\s*(?:人|名|位)|限量名额/g],
  ['报名要求', /(?:不需要|不必|不用|无需|免|不接受)(?:提前|预先)?报名/g,
    /报名从速|(?:请)?(?:尽快|立即|马上|抓紧|从速|速|提前|需要|必须|务必|需)报名|报名截止|先到先得/g],
  ['运费', /(?:运费|邮费)(?:需)?(?:另计|另算|到付|自付|自理|另付|另收|由买家承担|由买方承担)|不(?:包邮|含运费|含邮费|包运费|免运费|免邮)|(?:需)?另付运费|邮费到付|买家承担运费/g,
    /包邮|免运费|免邮费?|含运费|含邮费|包运费|运费(?:全免|已含|由卖家承担|由卖方承担)|免费配送/g],
  ['税费', /未含税|不含税|税费另计|税前价/g, /含税|税后价|税费已含/g],
  ['安装', /不含安装(?:费)?|安装费(?:另计|另收)|另收安装费/g, /免费安装|含安装费|免安装费/g],
  ['付款顺序', /先款后货|款到发货|先付款后发货|付款后(?:再)?(?:发货|寄出|发出)|收款后发货/g,
    /货到付款|先货后款|先发货后付款|到货后付款/g],
  ['付款状态', /(?:尚未|还未|未|待|没有|还没|没)(?:付款|支付|付清|结清|到账|收到(?:您的)?(?:货款|款项|付款|款)|收款|付)/g,
    /(?:已经|已)(?:全额)?(?:付款|支付|付清|结清|到账|收到(?:您的)?(?:货款|款项|付款|款)|收款|付)|款已到|付款成功|付款完成|货款结清/g],
  ['退款', /不可退(?:款)?|不支持退款|不予退款|概不退款/g, /可退款|可以退款|支持退款|无条件退款/g]
]
const arrive = /(?:送到|送达|到货|到达|抵达|收到货(?!款)|签收|交货)/
const ship = /(?:寄出|发货|发出|发运|寄送)/
const certainty = /(?:保证|承诺|确保|务必|一定|肯定|准时|最迟|必定|必须|必能)$/
const hedged = /预计|预估|大概|大约|可能|争取|尽量|通常|一般|有望|希望|大致|左右/
const unknown = /未(?:能)?确认|没(?:有)?确认|不确定|待(?:定|确认|核实)|未定|未确定|另行通知|尚不明确|不(?:能|可)?(?:保证|承诺|确保)|无法(?:确认|保证|承诺)|不一定|是否|能否|可以吗|待商议|\?/

// Keep context local to each clause. A tentative delivery is not a promise.
function semanticFacts(line,emit) {
  for (const [topic,no,yes] of terms) {
    let end=-1
    const matches = []
    for (const [pattern,state] of [[no,'no'],[yes,'yes']]) {
      for (const m of line.matchAll(pattern)) matches.push({index:m.index,mark:m[0],state})
    }
    matches.sort((a,b)=>a.index-b.index)
    for (const {index,mark,state} of matches) {
      if (index<end) continue
      end=index+mark.length
      const [left,right] = context(line,index,end)
      const uncertain = unknown.test(left+right) || hedged.test(left)
      const role = topic==='付款状态' ? left.match(/定金|订金|尾款|全款|首款/)?.[0] || '' : ''
      emit({kind:'term',topic,role,key:uncertain?'uncertain':state},index,end)
    }
  }
  for (const [topic,word] of [['到货',arrive],['寄出',ship]]) {
    for (const match of line.matchAll(new RegExp(word,'g'))) {
      const end = match.index+match[0].length
      const [left,right] = context(line,match.index,end)
      if (/^后(?:付|再付|给付|结算)/.test(right) || /^邮件|^通知|^邀请/.test(right)) continue
      const phrase = left.match(certainty)?.[0] || ''
      const state = unknown.test(left+right) || /不再|暂不|不要|先别|未能|取消|未$|无法$|不能$/.test(left) ? 'uncertain'
        : /已(?:经)?$/.test(left) || /^(?:了|成功)/.test(right) ? 'done'
        : hedged.test(left+right) ? 'estimate'
        : phrase ? 'guarantee' : 'normal'
      emit({kind:'promise',topic,key:state},match.index-phrase.length,end)
    }
  }
}

function context(line,start,end) {
  return [
    line.slice(Math.max(0,start-18),start).split(/[,。;?!]/).pop(),
    line.slice(end,end+14).split(/[,。;!]/)[0]
  ]
}

function scan(rows) {
  const facts = []
  rows.forEach((raw,row)=>{
    const line=fold(raw)
    function emit(data,start,end) {
      facts.push({...data,line:row+1,start,mark:raw.slice(start,end)})
    }
    for (const match of line.matchAll(token)) {
      const fact = scalar(match,line)
      if (!fact) continue
      const end=match.index+match[0].length
      if(fact.kind==='money')fact.charge=offered(line,match.index,end)
      if (fact.kind==='date') {
        const local = context(line,match.index,end).join('')
        if (arrive.test(local)) fact.role='到货'
        else if (ship.test(local)) fact.role='寄出'
      }
      emit(fact,match.index,end)
    }
    for(const match of line.matchAll(freeOffer)){
      const end=match.index+match[0].length
      const [a,b]=context(line,match.index,end)
      const charge=freeScope(match[0],a,b)
      if(charge)emit({kind:'offer',charge,key:'免费'},match.index,end)
    }
    semanticFacts(line,emit)
  })
  facts.sort((a,b)=>a.line-b.line || a.start-b.start)
  let previous
  for(const f of facts)if(f.kind==='date'){
    const range=interval(previous,f,rows)
    if(range&&range.until!==minutes(f)){
      f.at=Math.floor(range.until/60)+':'+range.until%60
      f.key=f.day+'|'+f.at
    }
    previous=f
  }
  return facts
}

// Source lookups stay bounded even for long repeated lists. Keep a specific
// reference only when the compared field has a single distinct value.
function field(fact,role='') {
  return [fact.kind,fact.topic||'',role].join('/')
}

function indexFacts(facts) {
  const groups=new Map()
  for (const fact of facts) {
    if(fact.kind==='quantity'&&/^(人次|次|项|条|件|份|个)$/.test(fact.unit)){
      const id='objects/'+fact.value
      if(!groups.has(id))groups.set(id,{values:new Map()})
      const {values}=groups.get(id)
      if(!values.has(fact.key))values.set(fact.key,fact)
    }
    for (const role of fact.role ? ['',fact.role] : ['']) {
      const id=field(fact,role)
      if (!groups.has(id)) groups.set(id,{values:new Map(),aliases:new Set()})
      const {values,aliases}=groups.get(id)
      if (!values.has(fact.key)) values.set(fact.key,fact)
      if (fact.kind==='date') {
        // A less precise restatement may omit a year or time, but may not
        // silently supply a time that was absent from the source.
        if (fact.day) aliases.add(fact.day+'|')
        if (fact.at) aliases.add('|'+fact.at)
        if (/^\d{4}-/.test(fact.day)) {
          const short=fact.day.slice(5)
          aliases.add(short+'|'+fact.at)
          aliases.add(short+'|')
        }
      }
    }
  }
  return groups
}
function only(group) {
  return group?.values.size===1 ? group.values.values().next().value : null
}

function subtotal(facts,source) {
  const prices=facts.filter(f=>f.kind==='money')
  const quantities=facts.filter(f=>f.kind==='quantity')
  if (prices.length!==1 || quantities.length!==1) return null
  const [price]=prices, [qty]=quantities
  if (price.value<=0n || price.role!=='单价' || price.currency!=='CNY' || !countUnit.test(qty.unit) ||
      qty.value<=0n || qty.value%SCALE!==0n || (price.per && price.per!==qty.unit)) return null
  if (/折扣|优惠|促销|减免|赠品|约为|区间|起价|起订|最低|起售|以上|以下|另加|税费另计|估算|大约|预估|暂定|待定|待确认/.test(source)) return null
  const total=qty.value/SCALE*price.value
  const shipping=/运费另[计算付收]|邮费另计|不含运费|不包邮|运费自理|运费到付/.test(source)
  const detail=qty.line===price.line ? '' : '第'+qty.line+'行数量与第'+price.line+'行单价，'
  const reason=detail+'按原文计算，'+format(qty.value)+' × '+format(price.value)+' = '+format(total)+' 元'+
    (shipping?'，未计运费':'')+'。请核对合计。'
  return {total,price,reason}
}

// Recognise an exact average only when one explicit CNY budget or total
// corresponds to one unambiguous headcount. Do not infer an admission price.
function perPerson(facts,source){
  const money=facts.filter(f=>f.kind==='money')
  const people=facts.filter(f=>f.kind==='quantity'&&f.role==='人数')
  if(money.length!==1||people.length!==1)return null
  const [total]=money, [count]=people
  if(total.currency!=='CNY'||!['预算','合计'].includes(total.role)||total.value<=0n||
    count.value<=0n||count.value%SCALE!==0n||total.per||
    /折扣|优惠|减免|约为|区间|至少|以上|以下|另[付加计收算]|估算|大约|预估|暂定|预算约|待确认|免费|免票|分组|不同价|自费|自理|另行|上浮|不含|未含|不包括|不计入|人数不定|人左右/.test(source))return null
  const n=count.value/SCALE
  if(total.value%n!==0n)return null
  const value=total.value/n
  return {total,value,reason:'按原文计算，'+format(total.value)+' ÷ '+format(count.value)+' = '+format(value)+' 元。请核对人均金额。'}
}

// Pair only named, adjacent, unqualified count × CNY prices. A list of
// alternatives, duplicate names or any additional monetary term is not a sum.
function itemized(facts,rows,source){
  if(!/材料|采购|成本|算(?:一算|一下)?(?:总计|合计|费用|总价)|一共多少|总共多少|购物清单/.test(source)||
     /[或约折赠选免估折~～至]|不含|另[付加算计收外]|运费|邮费|包装费|优惠|返现|减价|起订|至少|起售|至多|以上|以下|含税|税费|暂[定按]|待[定确]|价格区间|一共.{0,4}种方案|[?？].+还是/.test(source))return null
  const values=facts.filter(f=>f.kind==='money'||f.kind==='quantity'||f.kind==='number')
  if(values.length<4||values.length>24||values.length%2)return null
  let total=0n
  const items=[]
  for(let i=0;i<values.length;i+=2){
    const qty=values[i],price=values[i+1]
    if(qty.kind!=='quantity'||price.kind!=='money'||qty.line!==price.line||
       price.currency!=='CNY'||price.role!=='单价'||!countUnit.test(qty.unit)||
       qty.value<=0n||qty.value%SCALE!==0n||price.value<=0n||price.per&&price.per!==qty.unit)return null
    const line=fold(rows[qty.line-1])
    const between=line.slice(qty.start+qty.mark.length,price.start).replace(/\s/g,'')
    const after=line.slice(price.start+price.mark.length).trim()
    const unit=between.match(/^([\p{Script=Han}a-zA-Z]{0,12}?)[,、:]?(?:每(.)|单价|单价为|单价是|[×x*])?[:=]?$/u)
    if(!unit||unit[2]&&unit[2]!==qty.unit||
       !unit[2]&&!/单价|每.|[×x*]/.test(between)&&!after.startsWith('/'+qty.unit))return null
    const before=line.slice(Math.max(0,qty.start-36),qty.start).split(/[,。;?!、:]/).pop().trim()
    const label=(unit[1].replace(/(?:单价[为是]?|每.)$/,'')||before).replace(/^(?:需要|买了|准备|购买|其中|还要|采购|再买|买|和|加上)/,'')
    if(!/^[\p{Script=Han}a-zA-Z]{1,10}$/u.test(label)||/单价|共计|合计|按|满|可能|至少|最多|每[张支件瓶]/.test(label)||
       items.some(v=>v.label===label||v.label.includes(label)||label.includes(v.label)))return null
    const value=qty.value/SCALE*price.value
    items.push({qty,price,label,value,text:format(qty.value)+' × '+format(price.value)+' = '+format(value)+' 元'})
    total+=value
  }
  return {items,total,math:{total:format(total),rows:items.map(({label,text,price})=>({label,text,line:price.line}))}}
}

function checkItem(fact,line,ledger){
  if(!ledger||fact.kind!=='money'||fact.currency!=='CNY'||fact.charge)return null
  const before=fold(line.slice(Math.max(0,fact.start-90),fact.start))
  const local=before.split(/[,。;?!、]/).pop().replace(/[\s*_]/g,'')
  const matches=ledger.items.filter(item=>local.includes(item.label))
  const item=matches.length===1?matches[0]:null
  const expression=item?local.split(item.label).pop():''
  const namedSubtotal=item&&/^(?:费用|成本|材料费)?(?:小计|合计|总计|共计|一共|共)(?:是|为|约|[:=])?$/.test(expression)
  if(fact.role==='合计'&&!namedSubtotal&&!/小计(?:是|为|约|[:=])?$/.test(local)){
    return {issue:fact.value===ledger.total?null:{reason:'按列出的数量和单价，合计 '+format(ledger.total)+' 元。请核对总额。'}}
  }
  if(fact.role&&fact.role!=='合计'&&fact.role!=='单价')return null
  if(!item)return null
  if(!namedSubtotal&&!/^(?:(?:花费|费用|小计|成本|计|共|为|是|价格|单价)|[\d.,元¥:×xX每支张个件套瓶盒包本袋箱只份块桶批台双组把卷批条盘辆/=+])*$/.test(expression))return null
  if(fact.role==='单价'||/[×xX]$/.test(expression)){
    return {issue:fact.value===item.price.value?null:{ref:item.price,reason:item.label+'的单价是 '+format(item.price.value)+' 元。请核对单价。'}}
  }
  if(expression.includes('×')&&!expression.endsWith('='))return null
  return {issue:fact.value===item.value?null:{ref:item.price,reason:item.label+'按原文计算为 '+item.text+'。请核对小计。'}}
}

function promiseIssue(fact,group,groups) {
  const ref=only(group)
  if (fact.key==='uncertain' || fact.key==='estimate' || group?.values.has(fact.key)) return
  if (group && !ref) return {reason:'原文有多种'+fact.topic+'表述，请核对这项承诺。'}
  if (!ref) {
    if (fact.topic==='到货') {
      const sent=only(groups.get('promise/寄出/'))
      if (sent) return {ref:sent,reason:'原文写的是寄出，不能据此确认到货时间。'}
    }
    if (fact.key!=='normal' || fact.topic==='到货') return {reason:'原文未明确说明'+fact.topic+'，请核实。'}
    return
  }
  if (ref.key==='uncertain') return {ref,reason:'原文未确认'+fact.topic+'时间，请核对这项承诺。'}
  if (ref.key==='estimate') return {ref,reason:'原文只是预计'+fact.topic+'，请核实能否确定。'}
  if (fact.key==='done') return {ref,reason:'原文未写明已经'+fact.topic+'，请核实进度。'}
  if (fact.key==='guarantee' && ref.key!=='done') return {ref,reason:'原文未作明确保证，请核实'+fact.topic+'承诺。'}
}

const names={money:'金额',quantity:'数量或单位',number:'数字',date:'日期或时间'}
function compare(fact,groups,calculation,average) {
  const specific=fact.role && groups.get(field(fact,fact.role))
  const group=specific || groups.get(field(fact))
  if (fact.kind==='promise') return promiseIssue(fact,group,groups)
  if (fact.kind==='term' && fact.key==='uncertain') return
  if(fact.kind==='money'&&fact.role==='人均'&&fact.currency==='CNY'&&average){
    if(fact.value===average.value)return
    return {ref:average.total,reason:average.reason}
  }
  if (fact.kind==='money' && calculation && fact.currency==='CNY' &&
      (fact.role==='合计' || (!fact.role && fact.value!==calculation.price.value))) {
    if (fact.value!==calculation.total) return {ref:calculation.price,reason:calculation.reason}
    return
  }
  if (group?.values.has(fact.key) || group?.aliases.has(fact.key)) {
    if (fact.kind!=='money' || specific || !fact.role || !group.values.get(fact.key)?.role) return
    const ref=group.values.get(fact.key)
    if(ref.role==='预算'&&['合计','实付','收费','应付'].includes(fact.role))
      return {ref,reason:'原文写的是预算，不能据此确认实际费用或收费。'}
    return {ref,reason:'原文将这笔金额列为'+ref.role+'，请核对'+fact.role+'。'}
  }
  if(fact.kind==='quantity'){
    const people=fact.role==='人数'
    const other=people?only(groups.get('objects/'+fact.value)):
      /^(人次|次|项|条|件|份|个)$/.test(fact.unit)&&groups.get(field(fact,'人数'))?.values.get('人数'+fact.value)
    if(other)return {ref:other,reason:'原文的「'+other.mark+'」'+(people?'没有说明人数':'是人数')+'，不能据此得出「'+fact.mark+'」。请核对单位。'}
  }
  const ref=only(group)
  if (fact.kind==='term') {
    if (!ref) return {reason:'原文未明确支持这一'+fact.topic+'表述，请核实。'}
    if (ref.key==='uncertain') return {ref,reason:'原文未确认'+fact.topic+'，请核实。'}
    return {ref,reason:'原文写的是「'+ref.mark+'」，请核对'+fact.topic+'。'}
  }
  const label=names[fact.kind]
  if (ref) {
    if (fact.kind==='money' && fact.role && ref.role && ref.role!==fact.role) {
      return {ref,reason:'原文列出的是'+ref.role+'「'+ref.mark+'」，请另行核对'+fact.role+'。'}
    }
    const role = specific && fact.kind==='money' ? fact.role : ''
    return {ref,reason:'原文'+role+'为「'+ref.mark+'」，请核对'+label+'。'}
  }
  return {reason:'原文中未匹配到这一'+label+'，请核实。'}
}

function lines(text) {
  if (typeof text!=='string') return []
  const rows=text.slice(0,INPUT_LIMIT).split(/\r\n?|[\n\u2028\u2029]/)
  if (text.length>INPUT_LIMIT && !/[\r\n\u2028\u2029]/.test(text[INPUT_LIMIT])) rows.pop()
  return rows
}

export function checkProof(source,draft) {
  const original=lines(source), text=lines(draft), reply=scan(text)
  const cutSource=typeof source==='string' && source.length>INPUT_LIMIT
  let truncated=cutSource || (typeof draft==='string' && draft.length>INPUT_LIMIT)
  const facts=scan(original), groups=indexFacts(facts)
  const full=original.join('\n')
  const calculation=cutSource ? null : subtotal(facts,full)
  const range=cutSource?null:schedule(facts,original,full)
  const average=cutSource ? null : perPerson(facts,full)
  const ledger=cutSource||!reply.some(f=>f.kind==='money')?null:itemized(facts,original,full)
  const charges=new Map()
  for(const f of facts)if(f.charge){
    if(!charges.has(f.charge))charges.set(f.charge,new Map())
    charges.get(f.charge).set(f.key,f)
  }
  const flags=[], seen=new Set()
  for (const fact of reply) {
    const checked=scheduleCheck(fact,range)||checkItem(fact,text[fact.line-1],ledger)
    const issue=fact.charge?chargeIssue(fact,charges):checked?checked.issue:compare(fact,groups,calculation,average)
    if (!issue || (cutSource && !issue.ref)) continue
    const id=[fact.line,fact.kind,fact.mark,issue.reason,issue.charge?fact.start:''].join('\0')
    if (seen.has(id)) continue
    if (flags.length===FLAG_LIMIT) {truncated=true;break}
    seen.add(id)
    const {ref,reason}=issue
    flags.push({kind:fact.kind,mark:fact.mark,reason,draftLine:fact.line,
      ...(issue.charge?{charge:true}:{}),
      ...(issue.window?{window:true}:{}),
      ...(issue.charge||text[fact.line-1].indexOf(fact.mark)!==fact.start?{draftOffset:fact.start}:{}),
      sourceLine:ref?.line ?? null,source:ref ? original[ref.line-1] : ''})
  }
  return {flags,checked:reply.length,truncated,...(ledger?{math:ledger.math}:{})}
}
