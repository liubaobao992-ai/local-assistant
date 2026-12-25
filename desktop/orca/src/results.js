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
var stamp = /^(?:(?:\d{4}[-/.年])?\d{1,2}[-/.月]\d{1,2}日?\s+)?\d{1,2}[:：]\d{2}(?:[:：]\d{2})?/;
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
var action = any(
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
  const stampText = wrapped && stamp.test(wrapped.slice(1)) ? wrapped : body.match(stamp)?.[0] || "";
  const rest = body.slice(stampText.length).trim();
  const named = speaker.exec(rest);
  if (named && !section(named[1]) && !time.test(named[1]) && !/^(?:负责人|负责|截止|时间|日期|owner|https?|due|联系|确认|提醒|需要|安排)$/i.test(named[1])) {
    return { speaker: named[1], body: rest.slice(named[0].length) };
  }
  const split = body.match(/^([\p{Script=Han}\w.-]{1,18})\s+\d{1,2}[:：]\d{2}(?:[:：]\d{2})?(?:\s+(.+))?$/u);
  if (split && !time.test(split[1]) && !section(split[1]) && !action.test(split[1])) {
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
    const end = Math.min(...[tagged[1].search(time), tagged[1].search(action)].filter((n) => n > 0));
    const name = tagged[1].slice(0, end).split(/负责|请|麻烦|记得|帮忙|来处理|务必|把/)[0];
    if (name) return name;
  }
  const explicit = text.match(/(?:负责人|owner|assignee)\s*[:：=]\s*([\p{Script=Han}\w.-]{1,20})/iu);
  if (explicit) return explicit[1];
  if (speaker2 && firstPerson.test(text)) return speaker2;
  const date = due(text);
  const direct = date && text.startsWith(date) ? text.slice(date.length).trim() : text;
  const lead = direct.replace(/^(?:请|麻烦|由|交给)\s*/, "");
  const who = lead.match(/^([\p{Script=Han}]{1,5}|[A-Za-z.-]{2,18})\s*(?:来?负责(?!人)|跟进|来(?:做|整理|安排)|\bto\b)/u);
  if (who && !time.test(who[1]) && !/^(?:继续|及时|尽快|需要|请|谁|大家|今天|务必|后续|专人|再|安排|帮忙|主动|自行|来|派人|协助)$/.test(who[1])) {
    if (who[1] === "我") return speaker2;
    return who[1];
  }
  if (/^[a-z]/i.test(lead)) return lead.match(/^([A-Z][A-Za-z.-]{1,18})\s*[:：]/)?.[1] || "";
  const cut = [lead.search(action), lead.search(time), lead.search(/\s|[，,:：]/)].filter((n) => n > 0);
  const possible = lead.slice(0, Math.min(...cut));
  if (cut.length && (displayName.test(possible) || person.test(possible)) && !time.test(possible) && !action.test(possible) && !/^(?:今天|好像|会议|公司|下周|项目|部门|团队|大家|上午|回复|收到|采购|白天|周会|周末|昨日)$/.test(possible)) return possible;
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
  const parts = text.slice(purchase?.[0].length || 0).split(/[、,，]/).map((v) => v.trim());
  if (parts.length < 2 || !parts.every(plain) || tentative.test(text) || commitment.test(text)) return [text];
  if (parts.some((part) => closeStart.test(part) || closeEnd.test(part) || closed.test(part))) return [text];
  if ((mode === "buy" || purchase) && parts.every((part) => !action.test(part) || /^买|^购买/.test(part))) return parts.map((part) => /^买|^购买/.test(part) ? part : "买" + part);
  if (parts.every((part) => part.search(action) === 0)) return parts;
  return [text];
}
function classify(text, mode, flags, speaker2, neighbours) {
  if (!text || chatter.test(text) || !/[\p{L}\d]/u.test(text)) return null;
  const explicit = mode === "todo" || mode === "buy" || mode === "weekly" || flags.open;
  const when = due(text);
  const owner = assignee(text, speaker2);
  const spoken = !!speaker2 && firstPerson.test(text);
  const order = request.test(text) || commitment.test(text);
  const verb = text.search(action);
  const maybe = tentative.test(text);
  const simple = plain(text);
  const starts = verb === 0 || /^(?:发(?!票|现|展|生|布会|言)|交(?!通|易)|寄|回(?!忆|来|去)|写|填|查|拿|换|做|改|约|接|带|修|洗|还(?!没|有)|看(?!来)|去|取|送|收(?!到)|开(?!始|发|放)|关(?!于|系)|挂|扫|报(?!告|表|价)|领|复习|学习|研究|跟踪|推进|落实|收集).+/.test(text);
  const scheduled = !!when && (verb >= 0 || /[交发写做看开拿改接寄取约还带见]/.test(text));
  const assigned = !!owner && (verb >= 0 || !!when || /[交发写做看开拿改接寄取约还带见]/.test(text));
  const actionable = order || starts || scheduled || assigned || /^给.+/.test(text) && verb >= 0 || verb >= 0 && (maybe || spoken);
  const possibleList = simple && !speaker2 && (flags.marked || neighbours);
  if (mode === "info" && !order && !flags.open) return null;
  if (report.test(text) && !order && !flags.open && !flags.inline) return null;
  if (!explicit && !order && !maybe && /现已|成功了|顺利|进展正常|完成度|测试结果|进行中|完成率|已达|已安排|已通过/.test(text)) return null;
  if (!actionable && !explicit && !possibleList && mode !== "review") return null;
  if (!actionable && !simple && !flags.open && mode !== "review" && text.length > 80) return null;
  if (!actionable && !flags.open && report.test(text)) return null;
  let title = text;
  if (mode === "buy" && simple && !/^(?:购买|买|采购)/.test(text) && verb < 0) title = "买" + text;
  if (spoken || speaker2 && !owner && mode === "todo") title = speaker2 + "：" + title;
  const review = maybe || mode === "review" || risky.test(title) || checkDate(when, flags.now) || !actionable && !explicit || !actionable && !simple && !flags.open && !flags.inline || /负责这(?:个|项)/.test(text) || /[@＠].*[@＠]/.test(text) || flags.caution || report.test(text) && !order;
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
      const info = label(inner.body);
      const mode = info.mode || header.mode || sectionMode;
      const item = prefix(info.body);
      const flags = {
        checked: position === 0 && outer.checked || inner.checked || item.checked,
        open: position === 0 && outer.open || inner.open || item.open,
        marked: position === 0 && outer.marked || inner.marked || item.marked,
        inline: !!(header.mode || info.mode),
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

// Proof.js
var cnDigits = "[零〇一二两三四五六七八九十百千万亿]";
var small = `(?:\\d{1,2}|${cnDigits}{1,3})`;
var calendar = String.raw`(?:(?:\d{4}|[零〇一二三四五六七八九]{4})年)?${small}月${small}[日号]?|\d{4}[-/.]\d{1,2}[-/.]\d{1,2}`;
var weekday = /(?:下下|上|下|本|这)?(?:周|星期|礼拜)[一二三四五六日天1-7]/;
var day2 = `(?:${calendar}|${weekday.source}|[今明昨][天日]|后天|[今明][早晚]|${small}[日号])`;
var period2 = "(?:上午|早上|凌晨|中午|下午|午后|傍晚|晚上)";
var clock2 = String.raw`(?:\d{1,2}:\d{2}|${small}\s*[点时](?:半|一刻|三刻|${small}分?)?(?!元|块|%))`;
var datePattern = String.raw`(?:${day2}(?:\s*${period2})?(?:\s*${clock2})?|${period2}(?:\s*${clock2})?|${clock2})`;
var datePieces = new RegExp(String.raw`^(${day2})?\s*(${period2})?\s*(${clock2})?$`);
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
var quantity = String.raw`(?:百分之\s*${amount}|${amount}\s*${units})`;
var token = new RegExp(String.raw`(?<![\da-z_.])(?:(?<money>[-+]?${money})|(?<date>${datePattern})|(?<quantity>[-+]?${quantity})|(?<number>[-+]?${arabic.source}))(?![\da-z_])`, "gi");
var findAmount = new RegExp(amount);

// ProofPanel.jsx
var limit = 32e3;
var lines = (value) => value.replace(/\r\n?|[\u2028\u2029]/g, "\n");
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
  const parts = starts.map((i, n) => row.slice(i, starts[n + 1]).trim());
  for (const part of parts) {
    const body = outputLine.exec(part)?.[2];
    if (!body || !/[\p{L}\p{N}]/u.test(body) || /：|(?<!\d):|:(?!\d)/u.test(body)) return null;
  }
  return parts;
}
function draftSections(text) {
  if (typeof text !== "string" || !text.trim() || text.length > limit || /^(?:[ \t]*(?:~~~|\x60{3}|[|>]|-{3,}|<!--))|[\u202a-\u202e\u2066-\u2069]/mu.test(text)) return [];
  const original = lines(text).trim().split("\n");
  const rows = original.length === 1 ? paragraphOutputs(original[0]) || original : original;
  const sections = [], names = /* @__PURE__ */ new Set();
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
    const format = markdown?.[1] || (bold ? "bold" : bracket ? "bracket" : plain2 ? "plain" : "");
    if (format) {
      if (style && style !== format || sections.length >= 8) return [];
      const name = (markdown?.[2] || bold?.[1] || bracket?.[1] || plain2?.[1]).trim().replace(/^\*\*([^*]+)\*\*$/u, "$1").trim();
      if (!name || name.length > 36 || /[*#\x60<>{}\[\]。！？?!]/u.test(name) || names.has(name) || name === "完整答复") return [];
      names.add(name);
      style = format;
      current = { name, body: [bold?.[2] || bracket?.[2] || plain2?.[2] || ""] };
      sections.push(current);
    } else {
      if (!current || style === "plain" || /^(?:#{1,6}\s|\*\*[^*]+\*\*$|【[^】]+】|(?:注|备注|附注|声明|免责声明|注意|提示|补充说明|内部说明)[:：])/.test(value)) return [];
      current.body.push(row);
    }
  }
  if (sections.length < 2) return [];
  const parts = sections.map((s) => ({ name: s.name, body: s.body.join("\n").trim() }));
  return parts.every((s) => s.body) ? [{ name: "完整答复", body: text }, ...parts] : [];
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
var inputPrompts = new Map(Object.entries(input_prompts_default).map(([key2, value]) => [
  "**补充内容 · " + value.title + "**\n\n" + value.hint,
  { ...value, command: "/" + key2 }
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
var titles = /^### (报价对比|资料清单|表格预览|文稿预览|会议纪要)\n\n/;
var declined = "没有创建文件。以下是本轮结果。\n\n";
var created = /\n\n已创建并回读校验 \[((?:报价对比|资料清单|协作成果|表格|文稿|会议纪要)-\d{8}-\d{6}-\d{6}\.(?:xlsx|docx))\]\(\.\/\1\)。可用 \x60\/检查点\x60 查看本次改动。$/;
var quoteHeader = ["供应商", "报价总价（元）", "明确另收（元）", "已知合计（元）", "核对结果"];
var numeric = /^-?(?:0|[1-9]\d{0,22})(?:\.\d{1,10})?$/;
function cells(line) {
  if (!line || !line.startsWith("|") || !line.endsWith("|")) return null;
  const parts = [];
  let cell = "";
  for (let i = 1; i < line.length; i++) {
    const ch = line[i];
    if (ch === "|") {
      parts.push(cell.trim());
      if (parts.length > 24) return null;
      cell = "";
    } else if (ch === "\\" && /[\\|<>*_~\x60[\]]/.test(line[i + 1])) {
      cell += line[++i];
      if (i === line.length - 1) return null;
    } else if (/[\x60<>[\]]/.test(ch)) {
      return null;
    } else cell += ch;
  }
  return parts;
}
function parseResult(text) {
  if (typeof text !== "string" || !text || text.length > 65536) return null;
  let source = text.trim().replace(/\r\n?/g, "\n");
  const notice = source.startsWith(declined) ? declined.trim() : "";
  if (notice) source = source.slice(declined.length);
  const match = titles.exec(source);
  const title = match?.[1];
  if (match) source = source.slice(match[0].length);
  const receipt = created.exec(source)?.[0] || "";
  if (receipt) source = source.slice(0, -receipt.length);
  const common = { title, notice, receipt: receipt.trim() };
  if (!source.trim()) return null;
  if (title === "会议纪要" || title === "文稿预览") return { ...common, type: "document", body: source };
  if (!title && !source.startsWith("|") && !source.includes("| 供应商 | 报价总价（元） |")) return null;
  const lines2 = source.split("\n");
  const start = lines2.findIndex((line) => line.startsWith("|"));
  if (start < 0 || start > 4 || start > 0 && lines2[start - 1] !== "") return null;
  const before = lines2.slice(0, start).join("\n").trim();
  if (/^(?:\s{4}|\s*(?:\x60{3}|~~~))/m.test(before)) return null;
  const header = cells(lines2[start]);
  const separators = cells(lines2[start + 1]);
  if (!header?.length || header.some((c) => !c) || header.length !== separators?.length || !separators.every((c) => /^:?-{3,}:?$/.test(c))) return null;
  const rows = [];
  let end = start + 2;
  while (end < lines2.length && lines2[end].trim()) {
    const values = cells(lines2[end++]);
    if (!values || values.length !== header.length || rows.length >= 100) return null;
    rows.push({ values, index: rows.length });
  }
  if (!rows.length) return null;
  const after = lines2.slice(end).join("\n").trim();
  const quote = quoteHeader.every((h, i) => header[i] === h);
  const inventory = header[0] === "文件" && header[1] === "读取状态";
  if (title === "报价对比" && !quote || title === "资料清单" && !inventory) return null;
  if (!title && !quote && !inventory && (before || after || header.length < 2)) return null;
  const type = quote ? "quotes" : inventory ? "inventory" : "table";
  return {
    ...common,
    type,
    header,
    rows,
    before,
    after,
    title: title || (quote ? "报价对比" : inventory ? "资料清单" : "表格")
  };
}
var collator = new Intl.Collator("zh-CN", { numeric: true });
function compare(a, b) {
  if (!numeric.test(a) || !numeric.test(b)) return collator.compare(a, b);
  const fixed = (value) => {
    const [whole, decimal = ""] = value.split(".");
    return BigInt(whole + decimal.padEnd(10, "0"));
  };
  const diff = fixed(a) - fixed(b);
  return diff > 0n ? 1 : diff < 0n ? -1 : 0;
}
function matchesCell(value, needle, amount2) {
  return value.toLowerCase().includes(needle) || amount2 && grouped(value).includes(needle);
}
function visibleRows(rows, search, sort, type) {
  const needle = search.trim().toLowerCase();
  const matched = rows.filter(({ values }) => !needle || values.some((v, i) => matchesCell(v, needle, type === "quotes" && i >= 1 && i <= 3)));
  if (!sort) return matched;
  const { column, direction } = sort;
  return matched.sort((left, right) => {
    const a = left.values[column], b = right.values[column];
    const blankA = !a || a === "—", blankB = !b || b === "—";
    if (blankA || blankB) return Number(blankA) - Number(blankB);
    return direction * compare(a, b);
  });
}
function tsvCell(value) {
  const text = value.replace(/\r\n|[\p{Cc}\p{Zl}\p{Zp}]/gu, " ");
  if (/^-(?:\d+(?:\.\d+)?|\.\d+)$/.test(text)) return text;
  const start = text.normalize("NFKC").replace(/^[\s\p{Cf}\p{Default_Ignorable_Code_Point}]+/u, "");
  return /^[=+@\u2212"-]/.test(start) ? "'" + text : text;
}
function tableText(header, rows) {
  if (!rows.length) return "";
  const line = (values) => values.map(tsvCell).join("	");
  return [line(header), ...rows.map((row) => line(row.values))].join("\r\n");
}
function amountScale(result) {
  if (result.type !== "quotes" || result.rows.length < 2 || !result.rows.some(({ values: v }) => v[4] === "并列最低" || v[4] === "已知合计最低") || !result.rows.every(({ values: v }) => numeric.test(v[3]) && Number(v[3]) >= 0 && ["已核对", "已知合计最低", "并列最低"].includes(v[4]))) return 0;
  return Math.max(...result.rows.map((row) => Number(row.values[3])));
}
function grouped(value) {
  if (!numeric.test(value)) return value;
  const [whole, fraction] = value.split(".");
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + (fraction ? "." + fraction : "");
}
function revealOffset(rowTop, detailBottom, viewportTop, viewportBottom) {
  return Math.max(0, Math.min(detailBottom - viewportBottom, rowTop - viewportTop));
}
function revealDetails(button) {
  if (!button.isConnected || button.getAttribute("aria-expanded") !== "true") return;
  const row = button.closest("tr");
  const details = row?.nextElementSibling;
  const pane = button.closest(".sr-viewport");
  const chat = pane?.closest("[data-native-chat-scroll]");
  if (!details || !pane || !chat || details.id !== button.getAttribute("aria-controls")) return;
  for (const parent of [pane, chat]) {
    if (parent.scrollHeight <= parent.clientHeight + 1) continue;
    const bounds = parent.getBoundingClientRect();
    const start = row.getBoundingClientRect().top;
    const end = Math.min(details.getBoundingClientRect().bottom, parent === chat ? pane.getBoundingClientRect().bottom : Infinity);
    const top = bounds.top + (parent === chat ? 8 : pane.querySelector("thead")?.offsetHeight || 0);
    const offset = revealOffset(start, end, top, bounds.bottom - (parent === chat ? 54 : 0));
    if (offset > 0) parent.scrollBy({ top: offset, behavior: "instant" });
  }
}
function isLocalTranscript({ session, runtimeContext: runtime, subagentView }) {
  return session?.agent === "studio-local" && !subagentView?.agentId && (!runtime?.target || runtime.target.kind === "local") && !runtime?.connectionId && !runtime?.expectedSshTargetId && !runtime?.expectedExternalSshTargetId && (!runtime?.expectedExecutionHostId || runtime.expectedExecutionHostId === "local");
}
function localStopNotice(messageId, content) {
  return typeof messageId === "string" && messageId.startsWith("orca:stop%3A") && content === "Cancellation requested.";
}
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
function parsePlan(block, working) {
  if (block?.type !== "text" || block.presentation !== "plan-document" || typeof block.text !== "string" || block.text.length > 32e3 || Object.keys(block).some((key2) => !["type", "presentation", "text"].includes(key2))) return null;
  const lines2 = block.text.trimEnd().split(/\r?\n/);
  if (lines2.length > 100) return null;
  const steps = [];
  for (const line of lines2) {
    const entry = /^- \[([x~ ])\] (.+)$/.exec(line);
    if (!entry || !entry[2].trim()) return null;
    const state = entry[1] === "x" ? "done" : entry[1] === "~" && working === true ? "current" : working === true ? "pending" : "incomplete";
    const title = entry[2].trim();
    const progress = state === "current" && /^第 [1-4] 步，共 [2-4] 步（本步已写 ([1-9]\d{0,6}) 字） · /u.exec(title);
    steps.push(progress ? { title: title.replace(/（本步已写 \d+ 字）/u, ""), state, written: Number(progress[1]) } : { title, state });
  }
  return { steps, complete: steps.every((step) => step.state === "done") };
}
function confirmedSteps(plan) {
  return plan?.complete ? assignmentRows(plan) : null;
}
function assignmentRows(plan) {
  if (!plan?.steps?.length) return null;
  const rows = [];
  let count2;
  for (const { title } of plan.steps) {
    const match = /^第 ([1-4]) 步，共 ([2-4]) 步 · (.{1,24}?) · (.{1,240})$/u.exec(title);
    if (!match) {
      if (rows.length === count2 && /^确认并校验 (Excel|Word)$/u.test(title)) continue;
      return null;
    }
    count2 ??= Number(match[2]);
    if (Number(match[1]) !== rows.length + 1 || Number(match[2]) !== count2) return null;
    rows.push({ name: match[3], role: match[4] });
  }
  return rows.length === count2 ? rows : null;
}
var StudioTurns = class extends Set {
  constructor(turns, mode) {
    super(turns);
    this.mode = mode;
  }
};
function stepRecordLabel(blocks) {
  let count2 = 0, failed = null;
  for (const block of blocks) {
    if (block?.type === "tool-result") {
      if (block.isError && !failed) return null;
      continue;
    }
    if (block?.type !== "tool-call" || block.endedAs || block.exitCode) return null;
    const step = /^第 ([1-8]) 步记录 · [^\r\n]{1,42}$/u.exec(block.name || "");
    if (!step) return null;
    if (block.state === "failed") failed = step[1];
    else if (block.state !== "completed") return null;
    count2++;
  }
  if (failed) return "第 " + failed + " 步未完成 · 查看记录";
  return count2 > 1 ? "查看 " + count2 + " 步记录" : count2 ? "查看步骤记录" : null;
}
function needsAttention(block) {
  return block?.type === "tool-call" ? block.state !== "completed" || !!block.endedAs || !!block.exitCode : block?.type === "tool-result" && !!block.isError;
}
function completedWork(message, row) {
  if (!row.draws || row.asks || row.outlivesTurn || row.explainsTurn || row.reportsFailure || message.role !== "assistant" || message.unpairedToolResults || !message.blocks.some((block) => block.type === "tool-call")) return false;
  return message.blocks.every((block) => (block.type === "tool-call" || block.type === "tool-result") && !needsAttention(block) && !block.editPatch && !block.outputImagePaths?.length && !block.mcpApp);
}
function studioFold(nativeFold, config, messages, receipts) {
  const { rows, settledTurnKeys, expandedTurnKeys } = config;
  if (!(expandedTurnKeys instanceof StudioTurns)) return nativeFold(config);
  const foldedRows = /* @__PURE__ */ new Set(), foldableTurnKeys = /* @__PURE__ */ new Set();
  const turns = /* @__PURE__ */ new Map();
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i], message = messages[i], key2 = row.turnKey;
    if (!settledTurnKeys.has(key2) || receipts.has(message.id)) continue;
    let group = turns.get(key2);
    if (!group) {
      group = { work: [], calls: 0, length: 0, previews: /* @__PURE__ */ new Map() };
      turns.set(key2, group);
    }
    if (completedWork(message, row)) {
      if (stepRecordLabel(message.blocks)) continue;
      group.work.push(i);
      for (const block of message.blocks) {
        if (block.type === "tool-call") group.calls++;
        else group.length += block.output?.length || 0;
      }
    } else if (message.role === "assistant" && row.draws && !row.asks && !row.reportsFailure && message.blocks.every((b) => b.type === "text" && !b.failure && b.tone !== "error")) {
      const text = message.blocks.map((b) => b.text).join("").trim();
      const original = text.startsWith(declined) ? text.slice(declined.length) : text.replace(created, "");
      if (titles.test(original)) {
        if (text !== original && group.previews.has(original)) foldedRows.add(group.previews.get(original));
        else group.previews.set(text, i);
      }
    }
  }
  if (expandedTurnKeys.mode === "minimal") {
    for (const [key2, group] of turns) {
      if (!group.calls || group.calls === 1 && group.length < 160) continue;
      foldableTurnKeys.add(key2);
      if (!expandedTurnKeys.has(key2)) for (const index of group.work) foldedRows.add(index);
    }
  }
  return { foldedRows, foldableTurnKeys };
}
function detailSetting() {
  try {
    const value = window.localStorage.getItem("studio.chat.detail");
    if (value === "standard" || value === "detailed") return value;
  } catch {
  }
  return "minimal";
}
function subscribe(notify) {
  window.addEventListener("studio-chat-detail", notify);
  window.addEventListener("storage", notify);
  return () => {
    window.removeEventListener("studio-chat-detail", notify);
    window.removeEventListener("storage", notify);
  };
}
function selectionSubscription(notify) {
  document.addEventListener("selectionchange", notify);
  return () => document.removeEventListener("selectionchange", notify);
}
function replySource(bar, result) {
  return result?.type === "document" ? bar?.parentElement?.querySelector(":scope > .sr-document") : bar?.previousElementSibling;
}
var shared;
function createStudioResults(React) {
  if (shared) return shared;
  const Mode = React.createContext(null);
  const Panel = React.createContext(null);
  const { useState, useMemo, useContext, useId } = React;
  function LocalScope({ children }) {
    const mode = React.useSyncExternalStore(subscribe, detailSetting, () => "minimal");
    return /* @__PURE__ */ React.createElement(Mode.Provider, { value: mode }, children);
  }
  function Scope({ view, children }) {
    return isLocalTranscript(view) ? /* @__PURE__ */ React.createElement(LocalScope, null, children) : children;
  }
  function useTurns([turns, toggle]) {
    const mode = useContext(Mode);
    return useMemo(() => [mode ? new StudioTurns(turns, mode) : turns, toggle], [mode, turns, toggle]);
  }
  function useStepRecords(blocks) {
    return useContext(Mode) ? stepRecordLabel(blocks) : null;
  }
  function useDisclosure(key2, initial, blocks, line = false) {
    const mode = useContext(Mode);
    if (!mode) return [key2, initial];
    const state = blocks.some((b) => b?.state === "failed" || b?.isError) ? "failed" : blocks.some(needsAttention) ? "pending" : "done";
    const open = initial || state !== "done" || mode === "detailed" || !line && mode === "standard";
    return [key2 === void 0 ? key2 : key2 + ":" + mode + ":" + state, open];
  }
  function useOpen(part) {
    const { id, store, scroll } = useContext(Panel);
    const [local, setLocal] = useState(false);
    const key2 = "studio-result:" + id + ":" + part;
    return [store?.read(key2) ?? local, (next) => {
      if (next) scroll?.readerLeavesEnd();
      setLocal(next);
      store?.write(key2, next);
    }];
  }
  function WaitingHint({ hasText }) {
    const [visible, setVisible] = useState(false);
    React.useEffect(() => {
      const timer = setTimeout(() => setVisible(true), hasText ? 9e4 : 2e4);
      return () => clearTimeout(timer);
    }, [hasText]);
    return visible ? /* @__PURE__ */ React.createElement("p", { role: "status", className: "folio-run-wait" }, hasText ? "还在等待下一次进度更新。" : "还在等这一步的正文。", "可以先切换对话，稍后回来查看。要中断任务，请点输入框右下角的停止按钮。") : null;
  }
  function ActiveAssignment({ plan, roles, active }) {
    const [more, toggle] = useOpen("assignments");
    const detailId = useId();
    const count2 = plan.steps.length;
    const written = plan.steps[active].written;
    return /* @__PURE__ */ React.createElement("div", { className: "studio-plan folio-run" }, /* @__PURE__ */ React.createElement("div", { className: "folio-run-title" }, /* @__PURE__ */ React.createElement("span", { role: "status" }, "第 ", active + 1, " 步，共 ", count2, " 步 · ", written ? /* @__PURE__ */ React.createElement("span", { "aria-live": "off" }, "本步已写 ", written, " 字") : "正在准备"), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => toggle(!more), "aria-expanded": more, "aria-controls": detailId }, more ? "收起职责" : "全部职责", /* @__PURE__ */ React.createElement(
      "svg",
      {
        width: "14",
        height: "14",
        viewBox: "0 0 16 16",
        stroke: "currentColor",
        fill: "none",
        strokeWidth: "1.5",
        "aria-hidden": "true"
      },
      /* @__PURE__ */ React.createElement("path", { d: "m3 6 5 5 5-5" })
    ))), /* @__PURE__ */ React.createElement("ol", { role: "list", "aria-label": "执行计划", className: "folio-run-track" }, plan.steps.map(({ state }, i) => /* @__PURE__ */ React.createElement("li", { key: i, "data-state": state, "aria-current": active === i ? "step" : void 0 }, /* @__PURE__ */ React.createElement("span", { className: "folio-run-mark", "aria-hidden": "true" }, state === "done" ? /* @__PURE__ */ React.createElement(
      "svg",
      {
        width: "14",
        height: "14",
        viewBox: "0 0 14 14",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: "1.7",
        strokeLinecap: "round",
        strokeLinejoin: "round"
      },
      /* @__PURE__ */ React.createElement("path", { d: "m2.5 7 3 3 6-6" })
    ) : i + 1), /* @__PURE__ */ React.createElement("span", null, roles[i].name, /* @__PURE__ */ React.createElement("span", { className: "sr-only" }, "，", state === "done" ? "已完成" : active === i ? "进行中" : "未开始"))))), /* @__PURE__ */ React.createElement("div", { id: detailId, className: "folio-run-duty" }, roles.map((role, i) => (more || i === active) && /* @__PURE__ */ React.createElement("p", { key: i, "data-active": i === active }, more && /* @__PURE__ */ React.createElement("strong", null, role.name, "　"), role.role))), /* @__PURE__ */ React.createElement(WaitingHint, { key: active + ":" + (written || 0), hasText: !!written }));
  }
  function Steps({ plan, compact, showAll }) {
    const [open, setOpen] = useOpen("plan");
    const listId = useId();
    const roles = assignmentRows(plan);
    const active = plan.steps.findIndex((step) => step.state === "current");
    if (!showAll && roles && active >= 0 && roles.length === plan.steps.length && plan.steps.every(({ state }, i) => state === (i < active ? "done" : i === active ? "current" : "pending")))
      return /* @__PURE__ */ React.createElement(ActiveAssignment, { plan, roles, active });
    const reusable = plan.complete && roles;
    const collapsible = !showAll && (compact || !!reusable) && plan.complete;
    return /* @__PURE__ */ React.createElement("div", { className: "studio-plan text-sm text-chat-foreground-faint" }, collapsible && /* @__PURE__ */ React.createElement(
      "button",
      {
        className: "sr-plan-toggle",
        type: "button",
        "aria-expanded": open,
        "aria-controls": open ? listId : void 0,
        onClick: () => setOpen(!open)
      },
      /* @__PURE__ */ React.createElement("svg", { width: "14", height: "14", viewBox: "0 0 14 14", fill: "none", stroke: "currentColor", strokeWidth: "1.5", "aria-hidden": "true" }, /* @__PURE__ */ React.createElement("path", { d: "m5.25 3.5 3.5 3.5-3.5 3.5" })),
      "已完成 ",
      plan.steps.length,
      " 步"
    ), reusable && /* @__PURE__ */ React.createElement("button", { type: "button", className: "sr-action sp-preserve text-xs", onClick: (event) => {
      event.currentTarget.dispatchEvent(new CustomEvent("studio-preserve-plan", { bubbles: true, cancelable: true, detail: { steps: reusable } }));
    } }, /* @__PURE__ */ React.createElement("svg", { width: "14", height: "14", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.35", strokeLinejoin: "round", "aria-hidden": "true" }, /* @__PURE__ */ React.createElement("path", { d: "M3 3a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v11l-5-3-5 3Z" })), "保存分工"), (!collapsible || open) && /* @__PURE__ */ React.createElement("ol", { id: listId, role: "list", "aria-label": "执行计划" }, plan.steps.map(({ state, title }, index) => /* @__PURE__ */ React.createElement(
      "li",
      {
        key: index,
        "data-state": state,
        "aria-current": state === "current" ? "step" : void 0
      },
      /* @__PURE__ */ React.createElement("span", { className: "sr-step-mark text-xs", "aria-hidden": "true" }, state === "done" ? /* @__PURE__ */ React.createElement("svg", { width: "14", height: "14", viewBox: "0 0 14 14", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", strokeLinejoin: "round" }, /* @__PURE__ */ React.createElement("path", { d: "m2.5 7 3 3 6-6" })) : index + 1),
      /* @__PURE__ */ React.createElement("span", null, state === "done" && /* @__PURE__ */ React.createElement("span", { className: "sr-only" }, "已完成 "), roles?.[index] && !plan.complete ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("strong", null, roles[index].name), "　", roles[index].role) : title),
      state === "current" && /* @__PURE__ */ React.createElement("span", { className: "text-xs", role: "status" }, roles ? "第 " + (index + 1) + " 步，共 " + plan.steps.length + " 步 · " : "", "进行中"),
      state === "incomplete" && /* @__PURE__ */ React.createElement("span", { className: "text-xs" }, "未完成")
    ))));
  }
  function Plan({ children, working, findContext, scrollContext, disclosureContext }) {
    const mode = useContext(Mode);
    const { findActive } = useContext(findContext);
    const scroll = useContext(scrollContext);
    const store = useContext(disclosureContext);
    const { block, messageId } = children.props;
    const plan = useMemo(() => mode && parsePlan(block, working), [mode, block, working]);
    if (!plan) return children;
    return /* @__PURE__ */ React.createElement(Panel.Provider, { value: { id: messageId, scroll, store } }, /* @__PURE__ */ React.createElement(Steps, { key: messageId, plan, showAll: findActive, compact: mode === "minimal" && !findActive }));
  }
  function SortIcon({ direction }) {
    return /* @__PURE__ */ React.createElement("svg", { width: "12", height: "12", viewBox: "0 0 12 12", "aria-hidden": "true", fill: "none", stroke: "currentColor", strokeWidth: "1.3", strokeLinecap: "round", strokeLinejoin: "round" }, direction !== -1 && /* @__PURE__ */ React.createElement("path", { d: "M3 4.5 6 1.5 9 4.5" }), direction !== 1 && /* @__PURE__ */ React.createElement("path", { d: "M3 7.5 6 10.5 9 7.5" }));
  }
  function DataRow({ row, columns, extras, result, scale, search }) {
    const [open, setOpen] = useOpen(row.index);
    const detailId = useId();
    const quote = result.type === "quotes";
    const v = row.values;
    const needle = search.trim().toLowerCase();
    const inDetails = needle && extras.length > 0 && !columns.some((i) => matchesCell(v[i], needle, quote && i === 3));
    const winner = quote && scale && ["已知合计最低", "并列最低"].includes(v[4]);
    return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("tr", { className: winner ? "sr-best" : void 0 }, columns.map((i) => /* @__PURE__ */ React.createElement("td", { key: i, className: quote && i === 3 ? "sr-amount" : void 0 }, i === 0 && extras.length ? /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "sr-expand",
        "aria-expanded": open,
        "aria-controls": open ? detailId : void 0,
        onClick: (event) => {
          const button = event.currentTarget;
          setOpen(!open);
          if (!open) requestAnimationFrame(() => revealDetails(button));
        }
      },
      /* @__PURE__ */ React.createElement("svg", { width: "14", height: "14", viewBox: "0 0 14 14", fill: "none", stroke: "currentColor", strokeWidth: "1.5", "aria-hidden": "true" }, /* @__PURE__ */ React.createElement("path", { d: "m5.25 3.5 3.5 3.5-3.5 3.5" })),
      /* @__PURE__ */ React.createElement("span", null, v[i] || "—", inDetails && !open && /* @__PURE__ */ React.createElement("small", { className: "sr-match" }, "明细匹配"))
    ) : quote && i === 3 ? /* @__PURE__ */ React.createElement(React.Fragment, null, grouped(v[i]), scale > 0 && /* @__PURE__ */ React.createElement("span", { className: "sr-bar", "aria-hidden": "true" }, /* @__PURE__ */ React.createElement("span", { style: { width: Number(v[i]) / scale * 100 + "%" } }))) : v[i] || "—"))), open && /* @__PURE__ */ React.createElement("tr", { id: detailId }, /* @__PURE__ */ React.createElement("td", { className: "sr-extra", colSpan: columns.length }, /* @__PURE__ */ React.createElement("dl", null, extras.map((i) => /* @__PURE__ */ React.createElement(React.Fragment, { key: i }, /* @__PURE__ */ React.createElement("dt", null, result.header[i]), /* @__PURE__ */ React.createElement("dd", null, (quote && (i === 1 || i === 2) ? grouped(v[i]) : v[i]) || "—")))))));
  }
  function ResultTable({ result, rows, sort, setSort, search, setSearch }) {
    const all = result.header.map((_, i) => i);
    const columns = result.type === "quotes" ? [0, 3, 4] : result.type === "inventory" ? [0, 1] : all;
    const extras = all.filter((i) => !columns.includes(i));
    const scale = amountScale(result);
    function toggle(column) {
      setSort(sort?.column !== column ? { column, direction: 1 } : sort.direction === 1 ? { column, direction: -1 } : null);
    }
    return /* @__PURE__ */ React.createElement(React.Fragment, null, result.rows.length > 6 && /* @__PURE__ */ React.createElement("div", { className: "sr-filter" }, /* @__PURE__ */ React.createElement("input", { type: "search", placeholder: "筛选预览内容", "aria-label": "筛选预览内容", value: search, onChange: (e) => setSearch(e.target.value) })), /* @__PURE__ */ React.createElement("div", { className: "sr-viewport scrollbar-sleek" + (extras.length && result.rows.length <= 6 ? " sr-short" : ""), role: "region", "aria-label": result.title, tabIndex: 0 }, /* @__PURE__ */ React.createElement("table", { className: result.type === "table" ? "sr-grid" : "sr-summary", "aria-label": result.title }, /* @__PURE__ */ React.createElement("thead", null, /* @__PURE__ */ React.createElement("tr", null, columns.map((i) => {
      const direction = sort?.column === i ? sort.direction : null;
      return /* @__PURE__ */ React.createElement("th", { scope: "col", key: i, "aria-sort": direction === 1 ? "ascending" : direction === -1 ? "descending" : void 0 }, /* @__PURE__ */ React.createElement("button", { type: "button", className: "sr-sort text-xs", title: "按" + result.header[i] + "排序", onClick: () => toggle(i) }, result.header[i], /* @__PURE__ */ React.createElement(SortIcon, { direction })));
    }))), /* @__PURE__ */ React.createElement("tbody", null, rows.map((row) => /* @__PURE__ */ React.createElement(DataRow, { key: row.index, row, columns, extras, result, scale, search })), !rows.length && /* @__PURE__ */ React.createElement("tr", null, /* @__PURE__ */ React.createElement("td", { colSpan: columns.length }, "没有匹配的行。", /* @__PURE__ */ React.createElement("button", { type: "button", className: "sr-action", onClick: () => setSearch("") }, "清除筛选")))))));
  }
  function Document({ title, children }) {
    const ref = React.useRef(null);
    const [long, setLong] = useState(null);
    const [expanded, setExpanded] = useOpen("body");
    React.useLayoutEffect(() => {
      const el = ref.current;
      if (!el || typeof ResizeObserver === "undefined") {
        setLong(false);
        return;
      }
      const observer = new ResizeObserver(() => {
        const height = parseFloat(getComputedStyle(el).fontSize);
        setLong(el.scrollHeight > height * 22 + 1);
      });
      observer.observe(el);
      return () => observer.disconnect();
    }, []);
    return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement(
      "div",
      {
        className: "sr-document scrollbar-sleek" + (expanded || long === false ? " sr-full" : ""),
        role: "region",
        "aria-label": title,
        tabIndex: long && !expanded ? 0 : void 0
      },
      /* @__PURE__ */ React.createElement("div", { ref }, children)
    ), long && /* @__PURE__ */ React.createElement(
      "button",
      {
        className: "sr-action text-xs",
        type: "button",
        "aria-expanded": expanded,
        onClick: () => setExpanded(!expanded)
      },
      expanded ? "收起正文" : "展开全文"
    ));
  }
  function ResultHeading({ result, rows, filtered, streaming, source, setSource, messageId }) {
    const { scroll } = useContext(Panel);
    const button = React.useRef(null);
    const manual = React.useRef(null);
    const scopeId = useId();
    const writing = React.useRef(false);
    const [feedback, setFeedback] = useState(null);
    const [reviewError, setReviewError] = useState(false);
    function review(e) {
      const unhandled = e.currentTarget.dispatchEvent(new CustomEvent("studio-review-output", {
        bubbles: true,
        cancelable: true,
        detail: { id: messageId, body: result.body }
      }));
      setReviewError(unhandled);
    }
    const target = source || streaming ? null : rows || result;
    const busy = feedback?.state === "pending";
    const copied = feedback?.state === "copied";
    const team = result.type === "summary";
    const revision = result.type === "revision";
    const noun = revision ? "修订稿" : team ? "答复" : "正文";
    const label2 = rows ? "复制到表格" : "复制" + noun;
    const scope = rows ? (filtered ? "筛选后 " + rows.length + "/" + result.rows.length : "预览 " + rows.length) + " 行 × " + result.header.length + " 列" : Array.from(result.body).length + " 字符";
    const hint = rows ? rows.length ? "按当前顺序复制" + scope + "，含表头和全部预览列" : "没有匹配的行" : revision ? "只复制下方的修订稿，不含核对说明" : team ? "只复制主持人的答复，不含成员意见和姓名" : "复制预览正文，保留 Markdown 格式";
    React.useLayoutEffect(() => {
      setFeedback((old) => old?.state === "pending" ? { state: "pending" } : null);
    }, [target]);
    React.useEffect(() => {
      if (!copied) return;
      const timer = setTimeout(() => setFeedback((old) => old === feedback ? null : old), 2e3);
      return () => clearTimeout(timer);
    }, [copied, feedback]);
    React.useLayoutEffect(() => {
      if (!feedback?.fallback || !manual.current) return;
      const doc = manual.current.ownerDocument;
      if (doc.activeElement === button.current || doc.activeElement === doc.body) {
        scroll?.readerLeavesEnd();
        manual.current.focus();
      }
    }, [feedback, scroll]);
    async function copy() {
      if (!target || writing.current || rows?.length === 0) return;
      const text = rows ? tableText(result.header, rows) : result.body;
      const request2 = { state: "pending" };
      writing.current = true;
      setFeedback(request2);
      let outcome;
      try {
        await navigator.clipboard.writeText(text);
        outcome = { state: "copied" };
      } catch {
        outcome = { state: "failed", fallback: text };
      }
      writing.current = false;
      setFeedback((old) => old === request2 ? outcome : null);
    }
    function dismiss() {
      setFeedback(null);
      button.current?.focus();
    }
    return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "sr-heading" }, !source && /* @__PURE__ */ React.createElement("strong", null, result.title), !source && /* @__PURE__ */ React.createElement("span", { id: scopeId, className: "text-xs text-chat-foreground-faint", role: "status" }, scope), /* @__PURE__ */ React.createElement("div", { className: "sr-actions" }, (team || revision) && target && /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "sr-review sr-action text-xs",
        onClick: review,
        title: "在本机比对这一轮的输入和答复，不会发送"
      },
      "对照原记录"
    ), target && /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "sr-copy text-xs",
        ref: button,
        title: hint,
        disabled: rows?.length === 0,
        "aria-disabled": busy || void 0,
        "aria-describedby": scopeId,
        onClick: copy
      },
      /* @__PURE__ */ React.createElement("svg", { width: "14", height: "14", viewBox: "0 0 16 16", fill: "none", stroke: "currentColor", strokeWidth: "1.4", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true" }, copied ? /* @__PURE__ */ React.createElement("path", { d: "m2.5 8 3.7 3.7 7.3-7.3" }) : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("rect", { x: "5.5", y: "5.5", width: "8.5", height: "9", rx: "1.5" }), /* @__PURE__ */ React.createElement("path", { d: "M10.5 3.5V3A1.5 1.5 0 0 0 9 1.5H3.5A1.5 1.5 0 0 0 2 3v6A1.5 1.5 0 0 0 3.5 10.5H4" }))),
      busy ? "复制中…" : copied ? rows ? "已复制 " + rows.length + " 行" : "已复制" + noun : label2
    ), /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "sr-action text-xs",
        "aria-pressed": source,
        onClick: () => setSource(!source)
      },
      source ? "返回预览" : team || revision ? "原始格式" : "查看原文"
    )), reviewError && /* @__PURE__ */ React.createElement("small", { role: "alert" }, "请选中这段聊天再试，或把内容复制到「发前核对」。"), /* @__PURE__ */ React.createElement("span", { className: "sr-only", role: "status" }, copied ? "已复制" + (rows ? scope + "，含表头" : noun) : "")), feedback?.fallback && /* @__PURE__ */ React.createElement("div", { className: "sr-manual text-xs", onKeyDown: (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        dismiss();
      }
    } }, /* @__PURE__ */ React.createElement("span", { role: "alert" }, "复制失败。选中下方内容后按 ⌘C 复制。"), /* @__PURE__ */ React.createElement("button", { type: "button", className: "sr-action", onClick: dismiss }, "关闭"), /* @__PURE__ */ React.createElement(
      "textarea",
      {
        readOnly: true,
        ref: manual,
        "aria-label": label2 + "，" + scope,
        value: feedback.fallback,
        rows: 4,
        wrap: rows ? "off" : "soft",
        spellCheck: false,
        onFocus: (e) => e.currentTarget.select(),
        onCopy: (e) => e.stopPropagation()
      }
    )));
  }
  function Opinion({ result, original }) {
    const [expanded, setExpanded] = useOpen("opinion");
    const id = useId();
    return /* @__PURE__ */ React.createElement("div", { className: "studio-result sr-opinion" }, /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "sr-action",
        "aria-expanded": expanded,
        "aria-controls": expanded ? id : void 0,
        onClick: () => setExpanded(!expanded)
      },
      /* @__PURE__ */ React.createElement("svg", { width: "14", height: "14", viewBox: "0 0 14 14", fill: "none", stroke: "currentColor", strokeWidth: "1.5", strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": "true" }, /* @__PURE__ */ React.createElement("path", { d: "m5.25 3.5 3.5 3.5-3.5 3.5" })),
      expanded ? "收起" : "查看",
      result.title
    ), expanded && /* @__PURE__ */ React.createElement("div", { id }, original));
  }
  function RetryDraft({ original, kind, tool }) {
    const { content, visualMessageId: id } = original.props;
    const [notice, setNotice] = useState("");
    function recover(event) {
      const target = event.currentTarget;
      const missed = target.dispatchEvent(new CustomEvent("studio-unanswered", {
        bubbles: true,
        cancelable: true,
        detail: { id, content }
      }));
      setNotice(missed ? "请回到原对话，等本轮结束后再试。" : "");
    }
    if (tool) return /* @__PURE__ */ React.createElement("div", { className: "folio-interrupt folio-fill" }, /* @__PURE__ */ React.createElement("strong", null, tool.title), /* @__PURE__ */ React.createElement("p", null, tool.hint), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("button", { type: "button", "data-recover": "tool", onClick: recover }, tool.action)), notice && /* @__PURE__ */ React.createElement("p", { role: "status" }, notice));
    return /* @__PURE__ */ React.createElement("div", { className: "folio-interrupt" }, /* @__PURE__ */ React.createElement("strong", null, kind === "memory" ? "内存紧张，这次请求没有开始" : kind === "interrupted" ? "这次没有生成完整答复" : "没有收到本机模型的答复"), /* @__PURE__ */ React.createElement("p", null, kind === "memory" ? "本轮没有调用模型。等其他任务结束，把问题放回输入框再发送。" : "可以先检查模型连接，再把问题放回输入框。不会自动重发。"), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("button", { type: "button", "data-recover": "draft", onClick: recover }, "放回问题"), /* @__PURE__ */ React.createElement("button", { type: "button", "data-recover": "model", onClick: recover, "aria-haspopup": "dialog" }, "检查模型"), /* @__PURE__ */ React.createElement("details", null, /* @__PURE__ */ React.createElement("summary", null, "查看详情"), original)), notice && /* @__PURE__ */ React.createElement("p", { role: "status" }, notice));
  }
  function FollowAnswer({ original, result }) {
    const { content, visualMessageId: id, rowKey, streaming } = original.props;
    const [error, setError] = useState("");
    const text = result?.body ?? content;
    const mode = useContext(Mode);
    const actions = useMemo(() => {
      if (mode !== "minimal" || streaming || typeof id !== "string" || !id || [rowKey, id].some((key2) => /^orca:(?:stop|system|command|error)%3A/i.test(key2)) || typeof text !== "string" || text.length > 32e3) return null;
      const body = text.trim();
      if (isStatusReply(body)) return null;
      const proof = (!result || result.type === "document" || result.type === "summary") && /(?:[\p{L}\p{N}][^\p{L}\p{N}]*){12}/u.test(body);
      const notes = extractNotes(body).items.some((item) => {
        const explicit = /\[ \]|待办|行动项|负责|截止|请|之前|\S前提交/.test(item.source) || /^下周计划[：:]/.test(item.title);
        if (!explicit && (result?.type === "revision" || /您订购|运费另计|到达时间|包邮/.test(item.source))) return false;
        return !/(?:共有|合计|共计|总计|累计)/.test(item.title) && (item.kind === "task" || item.owner || explicit);
      });
      const parts = proof ? draftSections(body).slice(1).map((p) => p.name) : [];
      return proof || notes ? { proof, notes, parts } : null;
    }, [mode, streaming, id, rowKey, text, result]);
    return actions && /* @__PURE__ */ React.createElement(FollowControls, { ...{ content, id, text, result, actions, error, setError } });
  }
  function FollowControls({ content, id, text, result, actions, error, setError }) {
    const ref = React.useRef(null);
    const toggle = React.useRef(null);
    const [shown, show] = useState(null);
    const expanded = shown?.id === id && shown?.content === content;
    const partId = useId();
    const selected = React.useSyncExternalStore(selectionSubscription, () => {
      const selection = window.getSelection();
      if (!selection || selection.isCollapsed || selection.rangeCount !== 1) return false;
      const source = replySource(ref.current, result);
      return !!source?.contains(selection.anchorNode) && source.contains(selection.focusNode);
    }, () => false);
    function follow(event) {
      const button = event.currentTarget;
      const detail = { kind: button.dataset.kind, id, content };
      const selection = window.getSelection();
      if (button.dataset.editSelection) {
        if (!selection || selection.isCollapsed) {
          setError("选区已取消，请在这条答复里重新选择文字。");
          return;
        }
        detail.editSelection = true;
      }
      if (button.dataset.section !== void 0) {
        if (selection && !selection.isCollapsed) {
          setError("请先取消文字选区，再选择段落。");
          return;
        }
        detail.section = Number(button.dataset.section);
      }
      if (selection && !selection.isCollapsed) {
        const source = replySource(ref.current, result);
        const fragment = selection.toString().trim();
        const excluded = "button,pre,code,input,textarea,[contenteditable=true]";
        const outside = (node) => !source?.contains(node) || (node.nodeType === 1 ? node : node.parentElement)?.closest(excluded);
        if (selection.rangeCount !== 1 || outside(selection.anchorNode) || outside(selection.focusNode) || !fragment || !text.includes(fragment) || !content.includes(fragment) || selection.getRangeAt(0).cloneContents().querySelector(excluded)) {
          setError("请在这条答复内重新选择一段连续正文，或取消选区后再试。");
          return;
        }
        detail.selection = fragment;
      }
      const missed = button.dispatchEvent(new CustomEvent("studio-follow-answer", {
        bubbles: true,
        cancelable: true,
        detail
      }));
      setError(missed ? "未能打开，请选中这段聊天后重试。" : "");
    }
    function action2(kind, label2, editSelection = false) {
      return /* @__PURE__ */ React.createElement(
        "button",
        {
          type: "button",
          "data-kind": kind,
          className: "sr-action",
          "data-edit-selection": editSelection || void 0,
          title: "选中正文时只使用选中的片段",
          onClick: follow,
          onMouseDown: (e) => {
            if (e.button === 0 && window.getSelection()?.isCollapsed === false) e.preventDefault();
          }
        },
        label2
      );
    }
    return /* @__PURE__ */ React.createElement("div", { ref, className: "sr-follow", role: "group", "aria-label": "答复操作" }, actions.proof && (selected || result?.type !== "summary") && action2("proof", selected ? "复核选中内容" : "复核这条答复"), actions.notes && action2("notes", selected ? "从选中内容提取待办" : "提取待办"), selected && actions.proof && action2("proof", "编辑选中内容", true), !selected && actions.parts.length > 0 && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "sr-action sr-parts-toggle",
        ref: toggle,
        "aria-expanded": expanded,
        "aria-controls": partId,
        title: "选一段编辑，预览后再复制",
        onClick: () => {
          show(expanded ? null : { id, content });
          setError("");
        },
        onKeyDown: (e) => {
          if (expanded && e.key === "Escape") {
            e.stopPropagation();
            show(null);
          }
        }
      },
      "选段编辑",
      /* @__PURE__ */ React.createElement(
        "svg",
        {
          width: "14",
          height: "14",
          viewBox: "0 0 16 16",
          stroke: "currentColor",
          fill: "none",
          strokeWidth: "1.5",
          "aria-hidden": "true"
        },
        /* @__PURE__ */ React.createElement("path", { d: "m3 6 5 5 5-5" })
      )
    ), /* @__PURE__ */ React.createElement(
      "div",
      {
        id: partId,
        className: "sr-parts",
        hidden: !expanded,
        role: "group",
        "aria-label": "选择要编辑或复制的段落",
        onKeyDown: (e) => {
          if (e.key === "Escape") {
            e.stopPropagation();
            show(null);
            toggle.current?.focus();
          }
        }
      },
      expanded && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("span", null, "选一段，编辑后可单独复制"), actions.parts.map((name, i) => /* @__PURE__ */ React.createElement(
        "button",
        {
          key: name,
          type: "button",
          className: "sr-action",
          "data-kind": "proof",
          "data-section": i + 1,
          "aria-haspopup": "dialog",
          onClick: follow
        },
        name
      )))
    )), error && /* @__PURE__ */ React.createElement("small", { role: "alert" }, error));
  }
  function Preview({ result, original, Markdown }) {
    const [source, setSource] = useOpen("source");
    const [sort, setSort] = useState(null);
    const [search, setSearch] = useState("");
    const rows = useMemo(() => result.rows && visibleRows(result.rows, search, sort, result.type), [result, search, sort]);
    const { title, notice, before, after, body, receipt } = result;
    const revision = result.type === "revision";
    const prose = (content, part) => content && /* @__PURE__ */ React.createElement(
      Markdown,
      {
        content,
        rowKey: original.props.rowKey + ":" + part,
        variant: "document",
        className: "text-sm",
        linkifyFilePaths: true,
        renderImages: false,
        renderCodeBlock: original.props.renderCodeBlock
      }
    );
    return /* @__PURE__ */ React.createElement(
      "section",
      {
        className: "studio-result sr-" + result.type,
        "aria-label": title,
        "data-native-chat-quote-source": source ? void 0 : original.props["data-native-chat-quote-source"]
      },
      !source && revision && prose(before, "findings"),
      /* @__PURE__ */ React.createElement(
        ResultHeading,
        {
          result,
          rows,
          filtered: !!search.trim(),
          streaming: original.props.streaming,
          source,
          setSource,
          messageId: original.props.visualMessageId
        }
      ),
      source ? original : /* @__PURE__ */ React.createElement(React.Fragment, null, notice && /* @__PURE__ */ React.createElement("p", null, notice), !revision && prose(before, "summary"), revision || result.type === "summary" ? prose(body, "summary") : body ? /* @__PURE__ */ React.createElement(Document, { title }, prose(body, "body")) : /* @__PURE__ */ React.createElement(ResultTable, { result, rows, sort, setSort, search, setSearch }), body && /* @__PURE__ */ React.createElement(FollowAnswer, { original, result }), prose(after, "notes"), prose(receipt, "receipt"))
    );
  }
  function TeamGuide({ original }) {
    const [open, setOpen] = useOpen("team-guide");
    const [missed, setMissed] = useState(false);
    const steps = useId();
    function follow(event, id) {
      const unhandled = event.currentTarget.dispatchEvent(new CustomEvent("studio-guide-action", {
        bubbles: true,
        cancelable: true,
        detail: { id }
      }));
      setMissed(unhandled);
    }
    return /* @__PURE__ */ React.createElement("section", { className: "studio-result sr-guide", "aria-label": "选择分工方式" }, /* @__PURE__ */ React.createElement("p", null, "直接说你要做什么。只做一次，先看分工再确认。经常这样做，可以固定成员和职责。"), /* @__PURE__ */ React.createElement("div", { className: "sr-guide-start" }, /* @__PURE__ */ React.createElement("button", { type: "button", "data-guide-action": "plan", onClick: (event) => follow(event, "plan") }, /* @__PURE__ */ React.createElement("strong", null, "帮我分工"), /* @__PURE__ */ React.createElement("span", null, "用自己的需求预览，确认后开始")), /* @__PURE__ */ React.createElement("button", { type: "button", "data-guide-action": "crew", onClick: (event) => follow(event, "crew") }, /* @__PURE__ */ React.createElement("strong", null, "自定义团队"), /* @__PURE__ */ React.createElement("span", null, "新建或沿用已保存的分工"))), /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "sr-action text-xs",
        "aria-expanded": open,
        "aria-controls": open ? steps : void 0,
        onClick: () => setOpen(!open)
      },
      /* @__PURE__ */ React.createElement("svg", { viewBox: "0 0 16 16", width: "14", height: "14", fill: "none", stroke: "currentColor", strokeWidth: "1.5", "aria-hidden": "true" }, /* @__PURE__ */ React.createElement("path", { d: open ? "M3 6l5 5 5-5" : "M6 3l5 5-5 5" })),
      open ? "收起操作步骤" : "查看操作步骤和退出方法"
    ), open && /* @__PURE__ */ React.createElement("div", { id: steps }, original), missed && /* @__PURE__ */ React.createElement("small", { role: "alert" }, "请先选中这段聊天，或展开上方步骤手动操作。"), /* @__PURE__ */ React.createElement("details", { className: "sr-guide-examples" }, /* @__PURE__ */ React.createElement("summary", { className: "sr-action text-xs" }, /* @__PURE__ */ React.createElement("svg", { viewBox: "0 0 16 16", width: "14", height: "14", fill: "none", stroke: "currentColor", strokeWidth: "1.5", "aria-hidden": "true" }, /* @__PURE__ */ React.createElement("path", { d: "M6 3l5 5-5 5" })), "试试草稿和周报示例"), /* @__PURE__ */ React.createElement("div", { className: "sr-guide-choices" }, /* @__PURE__ */ React.createElement("button", { type: "button", "data-guide-action": "review", onClick: (event) => follow(event, "review") }, /* @__PURE__ */ React.createElement("strong", null, "只复核这一次"), /* @__PURE__ */ React.createElement("span", null, "先填示例，修改后发送")), /* @__PURE__ */ React.createElement("button", { type: "button", "data-guide-action": "weekly", "aria-haspopup": "dialog", onClick: (event) => follow(event, "weekly") }, /* @__PURE__ */ React.createElement("strong", null, "每周按这个分工做"), /* @__PURE__ */ React.createElement("span", null, "预览分工，手动发起")))));
  }
  function ResultPanel({ children, result, Markdown, scrollContext, disclosureContext }) {
    const scroll = useContext(scrollContext);
    const store = useContext(disclosureContext);
    return /* @__PURE__ */ React.createElement(Panel.Provider, { value: { id: children.props.rowKey, scroll, store } }, result.type === "guide" ? /* @__PURE__ */ React.createElement(TeamGuide, { original: children }) : result.type === "opinion" ? /* @__PURE__ */ React.createElement(Opinion, { result, original: children }) : /* @__PURE__ */ React.createElement(Preview, { result, original: children, Markdown }));
  }
  function Reply({ children, findContext, ...props }) {
    const local = useContext(Mode);
    const { findActive } = useContext(findContext);
    const { content, visualMessageId, streaming, rowKey } = children.props;
    const eligible = !!local && !!visualMessageId && !findActive && (!streaming || titles.test(content));
    const result = useMemo(() => {
      if (!eligible) return null;
      if (!streaming && typeof content === "string" && content.length < 1500 && teamGuides.has(content.trim())) return { type: "guide" };
      const answer = !streaming && (teamAnswer(content) || revisionAnswer(content));
      if (answer) return answer.type === "opinion" && local !== "minimal" ? null : answer;
      return parseResult(content);
    }, [content, eligible, streaming, local]);
    if (local && !findActive && !streaming && localStopNotice(rowKey, content)) {
      return React.cloneElement(children, { content: "已请求停止。" });
    }
    const tool = eligible && local === "minimal" && !streaming && toolPrompt(content);
    if (tool) return /* @__PURE__ */ React.createElement(RetryDraft, { key: visualMessageId, original: children, tool });
    const interruption = eligible && !streaming && interruptionKind(content);
    if (interruption) return /* @__PURE__ */ React.createElement(RetryDraft, { key: visualMessageId, original: children, kind: interruption });
    if (!result && eligible && local === "minimal" && !streaming)
      return /* @__PURE__ */ React.createElement(React.Fragment, null, children, /* @__PURE__ */ React.createElement(FollowAnswer, { key: visualMessageId, original: children }));
    return result ? /* @__PURE__ */ React.createElement(ResultPanel, { ...props, result, key: visualMessageId }, children) : children;
  }
  shared = { Scope, useTurns, useDisclosure, useStepRecords, Reply, Plan };
  return shared;
}
export {
  StudioTurns,
  amountScale,
  confirmedSteps,
  createStudioResults,
  interruptionKind,
  isLocalTranscript,
  isStatusReply,
  localStopNotice,
  parsePlan,
  parseResult,
  revealOffset,
  stepRecordLabel,
  studioFold,
  tableText,
  toolPrompt,
  visibleRows
};
