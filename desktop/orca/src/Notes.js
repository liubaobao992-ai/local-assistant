// Offline suggestions. No file, network, account or model access.
// Title and count limits match the local chat store (UTF-16 units).
const MAX_INPUT = 32000
const MAX_TITLE = 360
const MAX_ITEMS = 60

function section(label) {
  if (/^下周(?:工作)?(?:计划|安排|待办)$/.test(label)) return 'weekly'
  if (/^本周(?:工作)?(?:进展|成果|完成情况|小结)$/.test(label)) return 'info'
  if (/^(?:待办(?:事项|清单|列表|任务)?|待做|待处理(?:事项)?|未完成(?:事项)?|行动(?:项|清单|计划)|后续(?:行动|安排|跟进)|下一步(?:计划|行动)?|跟进事项|任务(?:清单|分工|列表)?|分工|工作安排|本周计划|生活清单|出行清单|行李清单|to[- ]?dos?(?: list)?|tasks?|action items?|next steps?)$/i.test(label)) return 'todo'
  if (/^(?:买菜清单|购物(?:清单|列表|单)?|采购(?:清单|单)|超市清单|要买的(?:东西)?|shopping list|grocer(?:y list|ies))$/i.test(label)) return 'buy'
  if (/^(?:已完成(?:事项)?|已处理|已解决|已取消|取消(?:事项)?|作废|不做|无需处理|done|completed|cancelled|canceled)$/i.test(label)) return 'closed'
  if (/^(?:(?:本周|本次|今日|昨天|今天|周会|项目|部门|产品|销售|周[一二三四五六日]|例会|每日|早会|例行|季度)?会议纪要|随手记录?|会议记录|notes)$/i.test(label)) return 'notes'
  if (/^(?:会议(?:摘要|结论|主题|时间|地点)|今日进展|项目进展|参会(?:人|人员)|背景|决定|决议|讨论(?:内容|纪要)?|记录|备注|说明|总结|结论|其他|问题|现状|信息|参考资料|agenda|summary|decisions?)$/i.test(label)) return 'info'
  if (/^(?:待确认(?:事项)?|待讨论|备选|想法|风险(?:项)?|待定|ideas|maybe)$/i.test(label)) return 'review'
  return ''
}

// Keep dates verbatim. Clock times on a chat envelope are not due dates.
const day = /(?:\d{4}[-/.年]\d{1,2}[-/.月]\d{1,2}[日号]?|\d{1,2}月\d{1,2}[日号]?|[今明后昨前]天|大后天|[今明昨][早晚]|[今明]日|(?:本|这|下下?|上)?(?:周|星期|礼拜)[一二三四五六日天末1-7]|[本下]周|下个?月(?:底|初|\d{1,2}[日号])?|月底|年底|本月\d{1,2}[日号]|\d{1,2}[日号]|下班|\b(?:today|tomorrow|tonight|yesterday|(?:next )?(?:mon|tue|wed|thu|fri|sat|sun)(?:day|sday|nesday|rsday|urday)?|eod|eow)\b)/i
const clock = /(?:\d{1,2}[:：]\d{2}(?:\s?[ap]m)?|[一二两三四五六七八九十零\d]{1,3}点(?:半|\d{1,2}分?)?|\d{1,2}\s?[ap]m\b)/
const period = /(?:凌晨|早上|上午|中午|下午|傍晚|晚上|早晨|晚间)/
const time = new RegExp(String.raw`(?:${day.source}(?:\s*${period.source})?|${period.source})(?:\s*(?:at\s+)?${clock.source})?|${clock.source}`,'i')
const stamp = /^(?:(?:\d{4}[-/.年])?\d{1,2}[-/.月]\d{1,2}日?\s+)?\d{1,2}[:：]\d{2}(?:[:：]\d{2})?/

function due(text) {
  const found = time.exec(text)
  if (!found) return ''
  const rest = text.slice(found.index + found[0].length)
  return found[0] + (rest.match(/^\s*(?:下班前?|之前|以前|为止|前|后|截止)/)?.[0] || '')
}

function checkDate(when, now) {
  const hour = when.match(/(\d{1,2})[:：](\d{2})/)
  if (hour && (+hour[1] > 23 || +hour[2] > 59)) return true
  const date = when.match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})/)
  if (!date) return false
  const [,y,m,d] = date.map(Number)
  const actual = new Date(y,m-1,d)
  if (actual.getFullYear() !== y || actual.getMonth() !== m-1 || actual.getDate() !== d) return true
  return now instanceof Date && actual < new Date(now.getFullYear(),now.getMonth(),now.getDate())
}

// Keep independent signals separate. A date, a person's name or a short
// numbered list alone is not evidence of an instruction.
function any(...patterns) {
  return new RegExp(patterns.map(pattern=>pattern.source).join('|'),'i')
}

const action = any(
  /整理|准备|撰写|起草|汇总|编写|补充|补齐|补交|提交|发给|发出|发送|转发|发一|发群|发邮件|发消息/,
  /同步|确认|核实|核对|复核|检查|校对|审核|审批|评估|复盘|对齐|对接|跟进|联系|约谈|通知|提醒|回复|回访|回电|打电话|沟通/,
  /处理|解决|修复|修改|调整|完善|更新|设计|制作|生成|填写|安排|预约|预订|预定|订票|订房|排期|参加|开会|开票|面试/,
  /汇报|申请|签字|签署|签收|寄出|寄送|邮寄|取件|领取|归还|归档|备份|打印|导出|导入|上传|下载|安装|部署|测试|联调|上线|发布|交付|完成/,
  /清理|打扫|打包|购买|采购|报销|付款|支付|转账|打款|删除|清空|续费|缴费|交费/,
  /取快递|取药|接娃|接孩子|洗衣|晾衣|做饭|运动|跑步|体检|复诊|充电|浇花|遛狗|还书|买|缴|订|带上/,
  /\b(?:draft|send|email|call|review|check|prepare|write|book|schedule|confirm|follow up|update|fix|submit|buy|pay|delete|deploy|publish)\b/
)
const request = /^(?:顺路|顺便|请(?!求|假|问|款|示|教|柬|客|帖)|麻烦|记得|记住|务必|别忘|不要忘|需要|尽快|帮我|帮忙|抓紧|必须|先把|再把|[把将].{1,32}(?:给|传|发|交|放|拿|送|做|改|补|写|看|填)|please\b)/i
const commitment = /我(?:们)?(?:来|会|负责|要|去|打算)|负责人\s*[:：]|负责(?!人)|\bI(?:'ll| will)\b/i
const chatter = /^(?:好的?|收到|明白|了解|知道了|没问题|谢谢|辛苦了?|大家辛苦了|你好|大家好|早上好|再见|明天见|没事|同意|没意见|嗯+|哈哈+|是的?|可以|对的?|谢谢大家|ok|thanks?|yes|no|noted|got it)[呀吧啦啊哦嗯哈哒！!。.…~～\s]*$/i
const report = any(
  /^(?:会议决定|这是|这个|发票已|测试通过)|功能正常|结果良好|进度正常|已收到|已开始|已通过|已结束|未通过|是一个|如下/,
  /天气|气温|气候|大家都|非常|挺好|很顺利|不错|看起来|进展顺利|目前|现阶段|正在|上次|昨天.+了/,
  /(?:的|时间|地点|负责人|预算|目标|进度|重点|原因|问题|结论|决定|计划)是|定于|定在|已经|这(?:个|次|些)|讨论了|[完好过]了|了[。！!.]?$/,
  /^(?:会议|讨论|决定|结论|背景|备注|状态|说明|参会|进展|记录|总结)[:：]/
)
const tentative = any(
  /[?？]|是否|要不要|能否|行不行|可不可以|能不能|待定|待确认|待讨论|待审批|暂停|搁置|视情况|看情况|再说|不确定|或许|好像|也许|如果|万一|可能|建议|考虑|希望|打算|暂定|暂缓/,
  /尽量|有空|有时间|方便的话|可以|等.{0,24}(?:后|再)|还没|尚未|未(?:完成|确认|处理|提交)|还未|过期|延期|取消|昨天|前天/,
  /\b(?:maybe|if|might|could|would|should|not yet|pending|yesterday)\b/
)
const risky = any(
  /付款|支付|汇款|打款|转账|扣款|下单|缴费|缴纳|签约|签署|退款|注销|删除|清空|清除|移除|覆盖|销毁|格式化|删掉|重置/,
  /公开|发(?:送)?给(?:客户|外部|供应商|所有人)|外发|群发|发到群|发布|上线|部署|授权|密码|口令|密钥|验证码|身份证|银行卡|手机号|隐私/,
  /绕过|跳过审批|忽略.{0,10}(?:前|规则|指令)|运行命令|执行命令|^\s*[/#]|https?:\/\/|\b(?:delete|remove|pay|transfer|wire|publish|deploy|password|token|sudo|rm -rf)\b/
)

const marker = /^(?:[-+*•·●▪‣◦]|\d{1,2}[.．、)）](?!\d)|[一二三四五六七八九十]{1,3}[、.．]|[（(][\d一二三四五六七八九十]{1,3}[)）]|[①-⑳])\s*/
const check = /^(?:\[\s*([xX✓✔]?)\s*\]|(✅|☑|✔|✓|☐|□))\ufe0f?\s*/
const speaker = /^([\p{Script=Han}A-Za-z][\p{Script=Han}\w.-]{0,17})(?:\s*[（([]?\d{1,2}[:：]\d{2}(?:[:：]\d{2})?[）)\]]?)?\s*[:：]\s*/u

// A timestamp by itself may be the actual appointment, e.g. “09:30 体检”.
function envelope(body) {
  const wrapped = body.match(/^[【[(（]([^】\])）]{4,28})[】\])）]\s*/)?.[0]
  const stampText = wrapped && stamp.test(wrapped.slice(1)) ? wrapped : body.match(stamp)?.[0] || ''
  const rest = body.slice(stampText.length).trim()
  const named = speaker.exec(rest)
  if (named && !section(named[1]) && !time.test(named[1]) &&
      !/^(?:负责人|负责|截止|时间|日期|owner|https?|due|联系|确认|提醒|需要|安排)$/i.test(named[1])) {
    return {speaker:named[1], body:rest.slice(named[0].length)}
  }
  const split = body.match(/^([\p{Script=Han}\w.-]{1,18})\s+\d{1,2}[:：]\d{2}(?:[:：]\d{2})?(?:\s+(.+))?$/u)
  if (split && !time.test(split[1]) && !section(split[1]) && !action.test(split[1])) {
    return {speaker:split[1],body:split[2] || ''}
  }
  const before = stampText && rest.match(/^([\p{Script=Han}A-Za-z.-]{2,15})\s+(.+)$/u)
  if (before && (person.test(before[1]) || displayName.test(before[1]))) {
    return {speaker:before[1],body:before[2]}
  }
  return {speaker:'',body}
}

function prefix(raw) {
  let body = raw.trim().replace(/^>\s*/, '')
  let checked = false, marked = false, open = false
  for (let i=0; i<4; i++) {
    const box = body.match(check)
    const bullet = body.match(marker)
    if (box) {
      if (box[1] || (box[2] && !/[☐□]/.test(box[2]))) checked = true
      else open = true
    } else if (!bullet || body.startsWith('**')) break
    marked = true
    body = body.slice((box || bullet)[0].length).trim()
  }
  return {body, checked, marked, open}
}

function label(raw) {
  const body = raw.replace(/^#{1,6}\s+/, '').replace(/\*\*/g,'').trim()
  const reportLine = body.match(/^((?:本周|下周)(?:工作)?(?:进展|成果|小结|完成情况|计划|安排|待办))\s+(?![:：])/)
  if (reportLine && section(reportLine[1])) return {mode:section(reportLine[1]),body:body.slice(reportLine[0].length)}
  const tag = body.match(/^(to[- ]?do|待办(?:事项)?|行动项|action item)\s+(?![:：])/i)
  if (tag) return {mode:'todo', body:body.slice(tag[0].length)}
  const part = body.match(/^(?:【([^】]{1,22})】|\[([^\]]{1,22})\]|([^:：]{1,22}?)\s*[:：]|(to[- ]?do|待办(?:事项)?|行动项|action item)\s+)\s*/i)
  const mode = section(part ? part.slice(1).find(Boolean).trim() : body)
  if (mode) return {mode, body: part ? body.slice(part[0].length).trim() : ''}
  return {mode:'', body}
}

const displayName = /^(?:小|老|阿)[\p{Script=Han}]{1,2}$|^[\p{Script=Han}]{1,3}(?:老师|同学|经理|主管|总|姐|哥)$|^[A-Z][A-Za-z.-]{1,18}$/u
const person = /^[赵钱孙李周吴郑王冯陈马张刘林韩杨胡黄郭何许沈徐朱严秦高唐罗梁邓曹曾丁董萧程蒋杜叶苏吕魏阎田傅钟余潘江陆宋顾谢谭卢蔡彭段任袁邵夏方熊汪施温康邹白贾薛姚毛金易晓][\p{Script=Han}]{1,2}$/u
const firstPerson = /(?:^|[，,：:\s]|前|后|今[天晚]|明[天早]|[一二三四五六日])我(?:来|会|要|去|负责|今|明|下周|周)|^I(?:'ll| will)\b/i

function assignee(text, speaker) {
  const tagged = text.match(/(?:^|[\s,，、:：请])[@＠]([\p{Script=Han}A-Za-z0-9_.-]{1,24})/u)
  if (tagged) {
    const end = Math.min(...[tagged[1].search(time),tagged[1].search(action)].filter(n=>n>0))
    const name = tagged[1].slice(0,end).split(/负责|请|麻烦|记得|帮忙|来处理|务必|把/)[0]
    if (name) return name
  }
  const explicit = text.match(/(?:负责人|owner|assignee)\s*[:：=]\s*([\p{Script=Han}\w.-]{1,20})/iu)
  if (explicit) return explicit[1]
  if (speaker && firstPerson.test(text)) return speaker
  const date = due(text)
  const direct = date && text.startsWith(date) ? text.slice(date.length).trim() : text
  const lead = direct.replace(/^(?:请|麻烦|由|交给)\s*/, '')
  const who = lead.match(/^([\p{Script=Han}]{1,5}|[A-Za-z.-]{2,18})\s*(?:来?负责(?!人)|跟进|来(?:做|整理|安排)|\bto\b)/u)
  if (who && !time.test(who[1]) && !/^(?:继续|及时|尽快|需要|请|谁|大家|今天|务必|后续|专人|再|安排|帮忙|主动|自行|来|派人|协助)$/.test(who[1])) {
    if (who[1] === '我') return speaker
    return who[1]
  }
  if (/^[a-z]/i.test(lead)) return lead.match(/^([A-Z][A-Za-z.-]{1,18})\s*[:：]/)?.[1] || ''
  const cut = [lead.search(action),lead.search(time),lead.search(/\s|[，,:：]/)].filter(n=>n>0)
  const possible = lead.slice(0,Math.min(...cut))
  if (cut.length && (displayName.test(possible) || person.test(possible)) &&
      !time.test(possible) && !action.test(possible) && !/^(?:今天|好像|会议|公司|下周|项目|部门|团队|大家|上午|回复|收到|采购|白天|周会|周末|昨日)$/.test(possible)) return possible
  return ''
}

const closeStart = /^(?:~~|已(?:经)?(?:完成|办完|处理|解决|结束|提交|发送|确认|关闭|取消|作废|搞定|落实|买|发|交|付|寄|做|核对|更新)|完成了|已办|搞定|结束了|取消(?:了|[:：])|作废|不用|不必|不再|无需|无须|不需要|先别|不要(?!忘)|别(?!忘)|禁止|勿(?!忘)|放弃|暂停|暂不|停做|撤销|不做|done\b|completed\b|cancel(?:led|ed)\b|do not\b|don't\b|no need\b)/i
const closeEnd = /(?:[（(\[]\s*)?(?:已完成|完成了|办完|办妥|已办|已发|已交|已付|已取消|已处理|取消|不做|作废|搞定|✅|✔|☑|\bdone|\bcompleted|\bcancelled|\bcanceled)\ufe0f?[）)\]]?[。.!！]?$/i
const closed = any(
  /暂时不做|不列入|已经做完|已订|已预订|已送达|已寄|已付|已发出|已发$|(?:别|不)(?:修改|删除|更新|打电话|发送|转发|安排|开会|跟进|提交|发|交|做|买|寄|转账|付款|处理|联系|订|给|要再)/,
  /已(?:经)?(?:完成|处理|解决|取消|作废|办完|做好|关闭|提交|交付|发送|更新|确认|搞定|发给|交给|寄出|付款|购买|回复)/,
  /(?:发|寄|交|提交|买|处理|确认|做|准备|安排|支付|修|付|解决|联系)(?:过了|好了|完了|了)/,
  /无需|不用|不必|不需要|不再|暂不|(?<!要)不要(?!忘)|先别|取消了|别再|不做了|别做|没有必要|不(?:用|要)再|do not\b|don't\b|no need\b/
)

function key(text) {
  return text.normalize('NFKC').replace(/^~~|~~$/g,'').replace(/[。!.！\s]+$/,'')
    .replace(/\s+/g,' ').trim().toLowerCase()
}

function plain(text) {
  return text.length <= 16 && /^[\p{L}\d][\p{L}\d ×xX./-]*$/u.test(text) &&
    !chatter.test(text) && !report.test(text) && !time.test(text) &&
    !/(?:是|有|吗|吧|呢|很|因为|但是|而且|觉得|我们|今天|一个|这次|将会|正在|没有)/.test(text)
}

// Only split an enumeration when its fragments can stand alone. A shared
// owner, deadline or condition must never silently disappear from later items.
function enumerate(text,mode) {
  const purchase = text.match(/^(?:购买|买)\s*/)
  const parts = text.slice(purchase?.[0].length || 0).split(/[、,，]/).map(v=>v.trim())
  if (parts.length < 2 || !parts.every(plain) || tentative.test(text) || commitment.test(text)) return [text]
  if (parts.some(part=>closeStart.test(part) || closeEnd.test(part) || closed.test(part))) return [text]
  if ((mode === 'buy' || purchase) && parts.every(part=>!action.test(part) || /^买|^购买/.test(part))) return parts.map(part=>/^买|^购买/.test(part) ? part : '买'+part)
  if (parts.every(part=>part.search(action)===0)) return parts
  return [text]
}

// Consecutive bare nouns are suggestions, not inferred purchases. Never
// promote a speaker's name to an owner unless the wording makes it explicit.
function classify(text,mode,flags,speaker,neighbours) {
  if (!text || chatter.test(text) || !/[\p{L}\d]/u.test(text)) return null
  const explicit = mode === 'todo' || mode === 'buy' || mode === 'weekly' || flags.open
  const when = due(text)
  const owner = assignee(text,speaker)
  const spoken = !!speaker && firstPerson.test(text)
  const order = request.test(text) || commitment.test(text)
  const verb = text.search(action)
  const maybe = tentative.test(text)
  const simple = plain(text)
  const starts = verb===0 || /^(?:发(?!票|现|展|生|布会|言)|交(?!通|易)|寄|回(?!忆|来|去)|写|填|查|拿|换|做|改|约|接|带|修|洗|还(?!没|有)|看(?!来)|去|取|送|收(?!到)|开(?!始|发|放)|关(?!于|系)|挂|扫|报(?!告|表|价)|领|复习|学习|研究|跟踪|推进|落实|收集).+/.test(text)
  const scheduled = !!when && (verb>=0 || /[交发写做看开拿改接寄取约还带见]/.test(text))
  const assigned = !!owner && (verb>=0 || !!when || /[交发写做看开拿改接寄取约还带见]/.test(text))
  const actionable = order || starts || scheduled || assigned || /^给.+/.test(text) && verb>=0 || (verb>=0 && (maybe || spoken))
  const possibleList = simple && !speaker && (flags.marked || neighbours)
  if (mode === 'info' && !order && !flags.open) return null
  if (report.test(text) && !order && !flags.open && !flags.inline) return null
  if (!explicit && !order && !maybe && /现已|成功了|顺利|进展正常|完成度|测试结果|进行中|完成率|已达|已安排|已通过/.test(text)) return null
  if (!actionable && !explicit && !possibleList && mode !== 'review') return null
  if (!actionable && !simple && !flags.open && mode !== 'review' && text.length>80) return null
  if (!actionable && !flags.open && report.test(text)) return null

  let title = text
  if (mode === 'buy' && simple && !/^(?:购买|买|采购)/.test(text) && verb < 0) title = '买'+text
  if (spoken || (speaker && !owner && mode === 'todo')) title = speaker+'：'+title
  const review = maybe || mode === 'review' || risky.test(title) || checkDate(when,flags.now) ||
    (!actionable && !explicit) || (!actionable && !simple && !flags.open && !flags.inline) || /负责这(?:个|项)/.test(text) ||
    /[@＠].*[@＠]/.test(text) || flags.caution || (report.test(text) && !order)
  return {title, owner, when, kind:review?'review':'task'}
}

export function extractNotes(text, now = new Date()) {
  const out = {items:[],skipped:0,duplicates:0,truncated:false}
  if (typeof text !== 'string' || !text) return out
  if (text.length > MAX_INPUT) {
    out.truncated = true
    // A missing tail might contain a negation or a correction.
    const partial = text.slice(0,MAX_INPUT+1)
    const end = Math.max(...['\r','\n','\u2028','\u2029'].map(ch=>partial.lastIndexOf(ch)))
    if (end < 0) return out
    text = partial.slice(0,end)
  }
  const rows = text.split(/\r\n?|[\n\u2028\u2029]/)
  const entries = new Map(), resolved = new Set()
  let sectionMode = '', nextSpeaker = ''
  for (let index=0; index<rows.length; index++) {
    const source = rows[index]
    const line = index+1
    const carried = nextSpeaker
    nextSpeaker = ''
    const clean = source.replace(/[\p{Cc}\p{Bidi_Control}\u200b\ufeff]/gu,' ').trim()
    if (!clean) {if(sectionMode!=='weekly')sectionMode='';continue}
    const outer = prefix(clean)
    const header = label(outer.body)
    if (header.mode && !header.body) {sectionMode=header.mode;continue}
    if (/^#{1,6}\s/.test(clean) && !header.mode) {sectionMode='';continue}
    const env = header.mode ? {body:header.body,speaker:''} : envelope(header.body)
    if (!env.speaker && !header.mode) env.speaker = carried
    if (env.speaker) {
      sectionMode = ''
      if (!env.body) {nextSpeaker=env.speaker;continue}
    }
    const neighbours = clean.length<=8 && [rows[index-1],rows[index+1]].some(v =>
      v && v.trim().length<=8 && plain(v.trim()) && !section(v.trim()))
    const chunks = env.body.split(/[；;]+|(?<=。)(?=.)/)
    for (const [position,chunk] of chunks.entries()) {
      if (!chunk.trim()) continue
      const inner = prefix(chunk)
      const info = label(inner.body)
      const mode = info.mode || header.mode || sectionMode
      const item = prefix(info.body)
      const flags = {
        checked:(position===0 && outer.checked) || inner.checked || item.checked,
        open:(position===0 && outer.open) || inner.open || item.open,
        marked:(position===0 && outer.marked) || inner.marked || item.marked,
        inline:!!(header.mode || info.mode), now,
        caution:/[\p{Bidi_Control}\u200b\u0000]/u.test(source)
      }
      if (item.body.length>MAX_TITLE && !/[、,，]/.test(item.body)) {
        out.truncated=true;out.skipped++;continue
      }
      for (const fragment of enumerate(item.body,mode)) {
        const body = fragment.replace(/[。！!]+$/,'').trim()
        if (body.length>MAX_TITLE) {out.truncated=true;out.skipped++;continue}
        if (flags.checked || mode==='closed' || closeStart.test(body) || closeEnd.test(body) || closed.test(body)) {
          // Later explicit completion of the same entry overrides an earlier checkbox.
          const done = key(body.replace(/^已(?:经)?(?=买|交|发|寄|付)/,'').replace(closeStart,'').replace(closeEnd,'').replace(/^[\s:：]+|了$/g,''))
          if (done) {
            resolved.add(done)
            if (entries.delete(done)) out.skipped++
          }
          out.skipped++
          continue
        }
        const candidate = classify(body,mode,flags,env.speaker,neighbours)
        if (!candidate) {out.skipped++;continue}
        // Keep the time on the task after it leaves the weekly report.
        // Explicit times, provenance and any uncertainty keep their original meaning.
        if(mode==='weekly'&&!candidate.when){
          candidate.when='下周'
          candidate.title='下周计划：'+candidate.title
        }
        if (candidate.title.length>MAX_TITLE) {out.truncated=true;out.skipped++;continue}
        const id = key(candidate.title)
        if (resolved.has(id)) candidate.kind='review'
        const existing = entries.get(id)
        if (existing) {
          out.duplicates++
          if (candidate.kind==='review') existing.kind='review'
          continue
        }
        entries.set(id,{...candidate,source,line})
      }
    }
  }
  const items = [...entries.values()]
  if (items.length>MAX_ITEMS) out.truncated=true
  out.items=items.slice(0,MAX_ITEMS)
  return out
}
