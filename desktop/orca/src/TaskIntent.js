import {groupStages,hasOutputList} from './InstantPlan.js'

// Draft hints and submit share this local check. It never opens a file, reads a previous
// message or calls a provider. Low-confidence single tasks stay in chat.
const direct=Object.freeze({kind:'direct'})
const suggest=Object.freeze({kind:'suggest'})
const clarify=question=>({kind:'clarify',question})

const dedicated=/^(?:(?:请你?|帮我|替我|给我)\s*){0,3}(?:(?:按照?|用|使用|走|运行|执行|启动|继续)(?:当前|这个|上次的?|已有|我的|保存的|本次|本聊天的)?工作流|(?:重跑|重做|重新执行)第?\s*[1-8一二三四五六七八]\s*步|(?:修改|编辑)(?:这个|当前)项目[：:\s]|(?:检索资料|搜索资料库|在资料库[中里]?[搜检]索)[：:\s]|(?:只读(?:分析|检查|查看)|修改并(?:验收|测试))(?:这个|当前)?项目|(?:审阅|审查|评审)(?:当前|本次|这个|一下)?(?:分支|代码|改动)|(?:请教|问问|咨询)\s*[@＠]|(?:操作|控制)\s*mac\b)/iu
export function dedicatedRequest(text){
  return /^[／/]/u.test(text)||dedicated.test(text)
}
const skip=/(?:不要|别|不用|不必|不需要|无需)(?:再)?(?:分头|分开|拆开|分给|叫人|叫其他人|找帮手)|(?:不用|不要|不必|无需|别)(?:再|去)?(?:找|安排)(?:人|别人|其他人|帮手|助手)|(?:你自己|你一个人|^一个人)(?:直接|来|做|写|答|回答)|(?:不要|不用|不需要|不必|无需|禁止|别|暂不|不想|不想要|不进行|取消|不)(?:再|你|帮我|给我|做|让|用|开启|安排|推荐|建议|启用|召集|多人|团队|进行|任何|自动|去|搞|拆开|分步){0,4}(?:分工|分组|拆分|协作|安排团队|分步骤|拆解|多个人|多人|团队)|(?:直接|只想|只需|只要|只用|只让你|仅)(?:给我|听你|给出|说|用一句话|简单|你|的|口头|看){0,3}(?:回答|答复|结果|建议|意见|答案|结论|说说)|\b(?:no (?:team|collaboration)|just (?:answer|reply))\b/iu
const delegation=[
  /(?:帮我|请|麻烦|找|叫|让|派|分|拆给|安排|换)(?:人|不同.{1,10}|[一几多另二两三四五六\d]+[人名位个组队]|\s*个)(?:.{0,36})(?:各自?|另一|再由|轮流|分别|一起|分头|负责|带队|独立|从|站在|专门|一个|分工|搭档|助手|帮手|角色|几个人做)/u,
  /(?:让|交给|请|由|帮我|麻烦|找人|分配).{1,50}(?:交给|换(?:个人|一位|人)|另一[个位组]|各自|分别|两头各|各[写看说做想提过算出]|分头|一个(?:人|助手|成员|同事|负责|站在|替|专门|扮演|当|从|来|先).{0,28}一个)/u,
  /(?:分头|分组|分成.{1,5}组|分两路|拆给几个人|分开让|一[方边组人队位].{2,35}[，, ](?:另)?一[方边组人队位]).{1,55}/u,
  /(?:再由|然后让|再请|再让).{1,22}(?:最后|换[个人]|再让|再交给).{1,28}/u,
  /(?:先让|先由|请|安排).{1,30}(?:再让|再由|再交给|再请|另一位|一个人|另一个)/u
]
const explicit=[
  /(?:分|派|交|拆|交由|分配|委托)(?:给|由)?(?:几|多|另|[两二三四五六2-6])(?:名|位|个)?(?:助手|团队|帮手|角色|小组|专家)(?:做|来|分|轮|执行|一起|完成|处理|负责)/u,
  /(?:帮我|给我|一起|请|团队|具体|多人|安排|自动|让你|按需|合理|进行|先|需要|推荐|想要|你)(?:来|做个?|做一下|一次|一下)?分(?:个|一下)?工/u,
  /^(?:请团队|让团队|团队协作|分工协作|分工处理|分工完成|多人协作|组织团队|协作完成|一起分工|分工[，,:：])/u,
  /(?:交叉|独立|互相|相互|双重|多方|多人|分别|协同|从不同角度)(?:互相|进行|再|来)?(?:复核|核查|审校|校对|审阅|复查|检查|审核|验证|评估|把关|核对|挑错)/u,
  /(?:多人|多个角色|多位专家|[二两三四几]个(?:人|角色|助手)|分角色|分头).{0,14}(?:协作|分头|分工|独立|合作|一起|检查|完成|讨论|复核)/u,
  /(?:请|让|安排|找|由).{1,14}(?:和|与|、).{1,10}(?:各自?|分别|轮流|一人).{1,14}(?:再|最后|汇总|整合|互相|合并)/u,
  /\b(?:work as a team|split (?:it|this|the task) (?:up|into))\b/iu
]
const material=/(?:邮件|封信|附件|文件|文章|合同|图片|文档|材料|名单|表格|截图|照片|图里|资料|录音|原文|视频|表单|账单|图片|代码|数据|报告|表里|论文|菜单|简历|试卷|卷子|稿件|脚本|程序|代码片段|报价单)/u
const pointing=/[这那](?:一|两|几)?[封份段张篇条家组个对套本句页版项行幅种款]/u
const reference=/(?:它|[上下][面文边]|上述|所选|发[来给过的]|[我他她]给的|提供的|上传|传的|附上|根据|参照|参考|依据|(?:照着|按照)(?=录音|附件|文档|照片|这|表格|图)|提取|读取|附件|从[图表里])/u
const past=/(?:上次|上回|上一轮|刚才|前几天|之前|先前|当时|昨天|昨晚|以前|前面)/u
const decision=/(?:商量|讨论|谈过|聊|定|约|确认|选|挑|说好|说到|提到|推荐|答应|提过|给我|发我)/u
const methodQuestion=/(?:怎么|如何|怎样|一般|通常|举例|示例|教程|假设|假如|哪种方法|有什么办法|点哪|选哪儿|在哪儿?设置)/u
// Inspect the unstripped line here. A quotation or a second line can be
// the text to translate, even when the normalized instruction is identical.
function needsTranslationSource(text){
  return text.length<=100&&/^(?:(?:能不能|可以|麻烦你?|帮我|替我|给我|请你?|把|将)\s*){0,5}(?:(?:上面|下面|上边|下边)的?)?[这那](?:段|句)(?:话|文字|句子|内容|文本|原文)?\s*(?:翻译|翻|译)(?:成|为)(?:\p{Script=Han}{1,8}(?:文|语)|[a-z]{2,18})[。.!！?？\s]*$/iu.test(text)
}
// Some source text is deliberately removed by instruction(). Don't ask the
// user for it again or interpret a request inside that text as delegation.
const embeddedSource=/(?:^|[：:，,。？?！!]|邮件|原文|原话是?|封信|回信|说|写道|文字|段落|这段话|这句话|句子|把|将|翻译|回复|总结|改写|润色|一下)[ \t]*[“「『‘"'\x60][ \t]*[^”」』’"'\x60\s]|^ *[>＞] *\S|\x60{3}\s*\S|^ *(?:原文|原始记录|材料|原始材料|引用|附件内容|来信|待改内容|内容如下|原始数据|草稿|原稿|正文|待处理文本|文本|对话记录)\s*[:：]\s*\S/mu
// Consecutive key-value pairs supply inline data. A lone comparison
// can just be a filter on a still-missing table.
const inlineFields=/(?:^|[，,。；; ])(?:[\p{L}\p{N}_]{1,14} *[=＝] *[^=＝，,。；; ]{1,48}(?:[，,。；; ] *|$)){2}/u
// A reference to the past isn't sufficient on its own. Look for a request
// to recover a particular fact or interpret a communication not included here.
function missingBackground(task){
  if(task.length>240||/[\n:：]|(?:一般|通常|举例|假设|假如|哪种方法|有什么办法)/u.test(task))return
  const clauses=task.split(/[，,。；;！？!?]/u,20)
  // Reusing or reproducing an earlier choice requires the actual choice.
  // The same time expression can just be background for a new assignment.
  const reuse=/(?:沿用|照用|依照|根据|按(?!键|钮)|照着|接着|继续|基于|原样|原封|逐字|一字不|抄|复述|重发|再(?:发|说|念))/u
  // "上回选定的…" also points to a particular choice without "那".
  // "上回选定的是…" supplies the choice instead.
  const chosen=/(?:选[中好定]?|挑[好中]?|定(?:好|下来?)?|确认|约好|说过|谈过|提到|商量好|讨论过)的/u
  if(!methodQuestion.test(task)&&clauses.some((part,i)=>{
    const when=past.exec(part)
    if(!when)return false
    const prior=part.slice(when.index+when[0].length)
    if(/的.{0,10}(?:是|为|叫)(?!什么|啥|谁|哪|几|多少)./u.test(prior))return false
    return (chosen.test(prior)||decision.test(prior)&&pointing.test(prior))&&
      (reuse.test(part)||reuse.test(clauses[i+1]||''))
  }))
    return '可以贴出上次定下的内容吗？我需要先确认要沿用的那一版。'
  const unknown=/(?:叫|选的?|说好|定在|约在|是|一共|总计)(?:什么|啥|几|多少|哪|谁)|还(?:在|有)吗|再发一遍/u
  if(!/(?:是什么意思|是啥意思|是什么(?:东西|概念)|叫什么好|下次|这次|建议|合适|比较好)/u.test(task)&&
      clauses.some(part=>past.test(part)&&
        (/(?:还记得|忘了|记不清|来着)/u.test(part)||decision.test(part)&&unknown.test(part))))
    return '可以贴一下之前的对话或记录吗？我需要用它确认当时的决定。'

  const received=/(?:收到|接到|回了|发来|寄来|发了|回给|发给|发过来|给我留).{0,10}(?:信|邮件|消息|留言|通知|回复|反馈|意见)/u
  const reported=/(?:[，,。；;]|消息|邮件|回信)(?:他|她|对方)?(?:说|写着|内容是|大意是)(?!什么|啥|不|的|没)[^，,。；;]{2,}/u
  if(received.test(task)&&!reported.test(task)&&/(?:没|不).{0,3}(?:懂|看明白|弄明白|理解)|(?:他|她|对方).{0,6}(?:想让|意思|想表达|到底|具体要)|帮我解读|有没有(?:说|提到|写)/u.test(task))
    return '方便贴一下对方的原话吗？可以隐去姓名和联系方式。'

  const versions=/(?:[这那]|新旧|前后|把|将|从)[两二三几\d](?:版|份[改原草]?稿|稿|个版本)/u
  if(versions.test(task)&&/(?:对一?下|核对|对比|比对|比较|增删|变化|改动|变了|找出|差异|不一致|不同之处)/u.test(task)&&
      !/(?:如何|怎么|怎样|分别是|点哪|有必要|方法|还是|、)/u.test(task))
    return '能把要核对的几个版本贴上来吗？也可以添加对应的文件。'
}
// A source can be named by its owner, origin or position instead of by
// its file type. Talking about making something is not a request to edit it.
function actsOnSource(task){
  if(methodQuestion.test(task)||/模板/u.test(task))return false
  // Bind source and action locally. A noun can be unfamiliar: possession,
  // selection or an explicit location within a source marks it as an input.
  const origin=/(?:我们?|你|他|她|刚才|之前).{0,10}?(?:发|传|交|给|提供|标|圈|画|选|勾|留|写).{0,4}?的/u
  const inside=/(?:按照?|照着?|根据|依据|从|依照|(?:^|把|将|看|查)我的?|你给的).{1,16}?(?:里|中|内|上)(?:面|头)?/u
  const read=/(?:找出|挑出|筛出|选出|列出|抄|识别|解释|提取|核对|检查|删|替换|换成|改为|倒推|[测计估]算|算(?:出|算|一?下)|有没有|是否有|是不是有|第几|最[高低多少早晚远近]|哪[一位个项行天])/u
  const clauses=task.split(/[，,。；;！？!?]/u,20)
  for(const [i,part] of clauses.entries()){
    const located=inside.test(part)&&(material.test(part)||/(?:[里中内]|上面)(?:显示|提到|所列|写|标|的)/u.test(part))
    const identified=origin.test(part)&&(pointing.test(part)||/(?:用|照|按|根据|参考)/u.test(part))
    if((located||identified)&&(read.test(part)||read.test(clauses[i+1]||'')))return true
  }
  const extract=/(?:从|在)(?:[这那上]|我们?|咱们?|他|她)[^，,。；;]{1,26}?(?:里|中|上)(?:面|头)?(?:把[^，,。；;]{1,18})?(?:[数看查]一?[下数看查]|统计|找出|筛出|查出|提取|抄出|识别|挑出|去除|替换|[删去擦抹修移拿剪Pp][掉去除走成])/u
  if(extract.test(task))return true
  const existing=/(?:我们?|咱们?|他|她|昨天|今天|昨晚|刚才)[^，,。；;]{0,10}?(?:写|记|录|拍|画|抄|收|保存|下载|收集|整理)(?:好|下|过|到|完|来)?[了的]/u
  const pointsTo=/(?:照着|对着|根据|按着?|照|拿)(?:我的?|我们|这|那)|(?:我有|我手里有).{1,16}在上面/u
  const transfer=/逐[字句行页条]|(?:转|改|译|翻|录|打|抄|扫|剪|做|整理|转换|翻译|制作)(?:成|为)|转写|誊写|提取|识别|改一改|标出/u
  return (existing.test(task)||pointsTo.test(task))&&transfer.test(task)
}
// A specific judgement needs evidence. A request for general methods, or
// a comparison with named alternatives already in the text, usually doesn't.
function missingEvidence(task){
  if(!/[这那](?!时|样|么|次|里|边|就)/u.test(task))return
  if(/(?:怎么|如何|怎样)(?:才能|能|去|辨|看出|知道|判断|找到|排查|避免)|一般|通常|举例|假如|假设/u.test(task))return
  if(/(?:代码|程序|脚本)/u.test(task)&&/(?:哪一?行|出错位置|定位.{0,6}错)/u.test(task))
    return '能贴上需要检查的代码吗？也可以添加源文件。'
  if(/(?:听听|听一?下|听辨|听不清).{0,18}[这那]|[这那].{1,12}(?:听听|听一?下|听辨)/u.test(task)&&
      !/(?:想法|看法|意见|建议|主意|观点|感受|说法)/u.test(task))
    return '能发来要听的那段录音吗？'
  if(/[这那](?:两|几|[二三四五六七八九十\d]+)(?![天日周年月次小时分钟]).{1,30}哪(?:一|个|种|款|件|.{1,10}[更最])/u.test(task)&&
      !/(?:和|跟|还是|、|以及|与|或|(?<!对)比(?!较)|分别是|一个.{1,12}另一)/u.test(task.split('哪',1)[0]))
    return '想比较的是哪些选项？可以贴出它们的名称、参数或照片。'
  if(/(?:认一?[认下]|辨认|识别|鉴别|帮我认出).{0,24}[这那](?!句话|个词)|(?:看出|看看).{0,12}[这那].{0,12}(?:是(?:什么|啥)|像不像)|[这那].{0,20}(?:上面?|里面?)(?:写|刻|印|画|标).{0,6}(?:什么|啥|哪|几)|哪.{1,6}[^不没][错反倒]了/u.test(task))
    return '可以发一张能看清细节的照片吗？'
}
function missingInput(task){
  if(task.length>240||/[\n:：]|https?:|file:|@/u.test(task))return
  if(/^(?:(?:请问|你好|你|能否|能不能|可不可以|可以|能|麻烦你?|请你?)\s*){0,4}(?:帮我|替我|帮忙)(?:弄弄|做做|弄|处理|做)(?:一下|下)?[吗呢吧呀啊。！!？?\s]*$/u.test(task))
    return '你想完成什么？可以直接说目标，或者把要处理的材料放进来。'
  const evidence=missingEvidence(task)
  if(evidence)return evidence
  if(actsOnSource(task))return '能添加要处理的原件吗？也可以把相关内容贴在这里。'
  if(task.length>100||/[\dA-Za-z].{1,25}[与和、]/u.test(task))return
  // A reference to something in the user's possession needn't name a
  // familiar document type. Asking how to do it is still a regular question.
  if(!/(?:怎么|如何|怎样|一般|示例|教程|模板)/u.test(task)){
    if(/(?:照着?|按照?|参照|根据|对着|用)(?:我|我们|你)(?:手[里头上]|(?:刚刚?|之前|已经)?(?:拍|录|写|收到|拿到|发|传|存)(?:下|到|来|过|好)?)(?:的)?[这那]?[一两几]?[张份篇段页本套条封幅]|[这那][一两几]?张图(?!表)|(?:照着?|按照?|参考|根据)[这那]一?[张份篇页幅]/u.test(task))
      return '能把要参考的材料发来吗？可以添加照片，或贴上相关内容。'
    if(/(?:把|将|帮我|给我|看下|看一下)(?:我|我们|他|她)?(?:之前|刚才|上次)?[这那]一?[段篇条封份页个](?!话|文字|内容|句子).{1,18}(?:压缩|精简|压[到成]|缩[到短]|改[写成得为到]|翻[译成]|润色|删减|校对)/u.test(task))
      return '想修改哪段原文？可以直接贴在这里。'
  }
  if(/(?:[这那一][趟笔顿次]|昨天|上次|刚才)/u.test(task)&&
      /(?:每个?人|各自|大家|分[摊账]|平摊|AA)/iu.test(task)&&/(?:转|付|给|出|摊|补|还).{0,6}(?:多少|几块)|算.{0,12}(?:分摊|平摊)/u.test(task)&&
      !/(?:[￥¥$]\s*\d|(?:付了|合计|一共|总共|花了|总额)\s*\d|[\d零一二两三四五六七八九十百千万]\s*[块元角分]|怎么算|怎么分|如何|公式)/u.test(task))
    return '这笔费用的金额和分摊依据是什么？可以贴上明细或添加账单。'
  if(/^(?:(?:请|帮我|把|麻烦|给我|我想|能否|能不能|可不可以|就|选|选用|换成|改成|来|用|再|还是|要|看|那就|决定用)\s*){0,4}(?:第[一二三四五六七八九十\d]+(?:[个种份款张家台条项组版]|套方案)|[这那]俩|[这那]两[个种份款张家台条项组版]).{0,14}$/u.test(task))
    return '要从哪些选项里挑？把它们贴在这里就可以。'
  if(/^(?:帮我|你看|你觉得)?[这那](?:个|样|条|份|种|篇|段)?(?:咋样|怎么样|合不合适|可以吗|好不好|行不行|如何)[呢啊呀嘛吗。.！!？?\s]*$/u.test(task))
    return '想让我看什么？可以贴上内容，或添加一份材料。'
  if(/^(?:请|帮我|能不能|把|再){0,3}(?:从)?(?:接着|继续)(?:上次|之前|上面|刚才|往下|往后|下面)?(?:的)?(?:写|编|说|聊|讲|做|改)(?:下去|完|吧|啊|一下|呢|[。！!?？\s])*$/u.test(task)||
    /^(?:帮我|请|能不能|把|再){0,4}(?:你|我)?(?:上面|前面|刚才|之前|上一[版条段])(?:的|那一?[个份篇段条版]).{0,12}(?:改|换|写|缩|润色|扩写)/u.test(task))
    return '要接着哪段内容做？请把原文贴进来。'
  if(/(?:把|帮|处理|安排|办|解决|做)(?:好)?[这那]件事/u.test(task)&&!/[，,；;：:]/u.test(task))return '要办的是哪件事？写下具体目标就可以。'
  if(/(?:接着|继续)(?:刚才|之前|上次)(?:的|那)(?:事|任务|工作)|(?:按|接着|根据|结合)(?:照)?(?:上面|前面|刚才|之前|上一[段条轮])的?(?:内容|信息|材料|话|说明|对话|要求)/u.test(task))
    return '要接着什么内容做？把之前的内容贴在这里就可以。'
  if(/^(?:(?:麻烦|请你?|帮我|把|再|能不能|可以)\s*){0,4}(?:它|这[个篇段句条]|那[个篇段句条])(?:改|润色|整理|优化|翻译).{0,9}$/u.test(task))
    return '想改哪段内容？可以直接贴上原文。'
  if(/[这那](?:些|几个|组|几组|几笔)(?:数字|金额|数据|费用|开销).{0,8}(?:[算核]对|[对准]吗|有误|有问题|[算核]错)/u.test(task))
    return '要核对哪些数字？可以直接贴在这里，或添加一份表格。'
  const rest=task.replace(/能不能|劳烦|麻烦|可以|帮我|替我|给我|请你?|我想|一下|一下子|一个|帮忙|来个|进行|安排|推荐|[我你把先想要来做个为只下吧好吗呢啊，,。？！!?：:\s]/gu,'')
  if(/翻译(?:一下)?(?:上面|前面|下面|以下)?[这那]?[段句](?:话|文字|句子|内容|文本|原文)?[。！!？?\s]*$/u.test(task))
    return '想翻译哪段内容？请贴上原文，或添加一份材料。'
  if(/^(?:分工|分个工|协作|一起分工|团队协作|分工协作|团队分工|分工处理)$/u.test(rest))return '想一起完成什么？'
  if(/(?:比较|对比|分析|挑选|选择|买|选|推荐)[^，,。；;]{0,18}(?:两|这|那|哪)(?:台|款|个|组|家|份|种|部).{0,25}(?:差别|差异|参数|优缺点|选型|推荐|选择|哪|比较|对比|划算|$)/u.test(task)&&
      !/[\dA-Za-z]|和|与|、|还(?:得|要).{2,22}先(?:买|选)/u.test(task))return '想比较的具体是哪几个？可以写下名字，或添加材料。'
  if(/^(?:接着上面|把?上面那段|继续上文|接着上文|接着刚才|接着写|继续写|继续改)/u.test(rest))return '想接着哪一段写？请把前面的内容贴进来。'
  // Keep a pointer and its source in the same clause. "用表格" at the
  // start of a lesson and "附参考答案" later do not name a missing file.
  const source=task.split(/[，,。！？!?；;]/u,40).some(part=>{
    const clean=part.replace(/(?:附上?|给出|提供|列出|带上)?参考(?:答案|价格?|范例|解法|步骤|数值|样式|链接)|供.{0,6}参考/gu,'')
    // The pointer must refer forward to its source. "视频会议…这个窗口"
    // does not ask for an operation on an unprovided video.
    return [pointing,reference].some(pattern=>{
      const marker=pattern.exec(clean)
      return marker&&material.test(clean.slice(marker.index))
    })
  })
  if((source&&!methodQuestion.test(task)&&!/(?:写一份合同|创建文件|做一份表格|空白|模板)/u.test(task))||
      /^(?:总结|翻译|润色|分析|核对|检查|修改|整理|处理|对比|比较|看看?)(?:[这那]些?[份套篇张段个]?|以下|如下)?(?:附件|档案|文件|文字|资料|内容|数据|上文|原文|表格|照片|图片)(?:内容)?$/u.test(rest))
    return '可以把要用的材料放进来吗？也可以直接贴上相关内容。'
  if(/^(?:看看?|瞧瞧|改改|检查|解决|分析|处理|修改|润色|整理|解读|总结|翻译|优化)(?:这[个件条些张段份]?|那[个篇段些]?|它|这里|下面|上面|以下|这个东西)?(?:内容|问题|文字|东西)?$/u.test(rest))
    return '想让我看什么？可以贴上内容，或添加一份材料。'
}

// Collapse repeated outputs. A title plus five more titles is still one job.
// Open-ended verb and object lists below also cover unfamiliar subject areas.
const outcomes=[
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
]
const action=/^(?:需要|附(?:加|带|上|送|标准)|另写|出一|写|列|起草|设计|产出|生成|准备|编(?!号)|模拟|推演|定一|制定|修订|拟|算|核算|估算|计算|安排|制定|排|做|给|比较|对比|汇总|调研|输出|规划|整理|核对|审查|复核|评估|分析|检查|推荐|标出|提炼|制作|找出|提出|提供|选择|决定|验证|判断|修复|画|策划|推导|搭建|撰写|翻译|构思|考虑|开出|落成|分配|标注|测算|修改|确定|挑选|build |write |research |estimate |calculate |draft |compare |plan |analy[sz]e |create )/iu
const connector=/^(?:帮我|请|给我|先|能否|能不能|需要|想要|再|还要|顺便|另外|最后|也要|还得|还需|同时|按|然后|来|还想|还得有|我要|希望)/u
const hasObject=/(?:规划|做|写|算|列|排|规划|设计|[提给]出|安排|策划|拟|评估|打分|编(?!号)|给|准备|估|推算|汇总|核对|比较|整理|翻译|想个|拟定|制定|制作)/u
const constraint=/^(?:时间(?:是|为|在|定)?|预算(?:上限|为|是|不超过|控制|在|只有|[约共]?\s*[¥￥$\d一二三四五六七八九十百千万两])|不[多限用要超得必加写含能]|最多|至少|限制|别|禁止|避免|无需|保持|少[用于]|长度|语[气言]|格式|文风|风格|控制|要求|面向|对象|简洁|自然|[用以按]?[中英日法韩德]文|越.{1,4}越|不要|地点|地[点址]是|字数|[约共]?\s*\d+\s*(?:字|行|人|天|元|分钟|个字|小时|岁|段|周|以内)|适[合用]|要有|突出|重点|只[要需]|最好|尽量|分[为成]|写得|保留|口语|[换改]成|再来|像|[再更]?[简短小清活温自好精]一点|每[天周月人]|可[以用]|内容(?:包括|包含)|加[上入]?[一两点些个]*表情)/u
function instruction(text){
  return text.slice(0,12000)
    .replace(/<orca_context>[\s\S]*?(?:<\/orca_context>|$)|\x60{3}[\s\S]*?(?:\x60{3}|$)|^ *[>＞].*$/gimu,' ')
    .replace(/「[^「」\n]*」|“[^“”\n]*”|『[^『』\n]*』|‘[^‘’\n]*’|"[^"\n]*"|(?<!\w)'[^'\n]*'(?!\w)|\x60[^\x60\n]*\x60|\[(?:File|Image|Bot):[^\]\n]*\]/gu,' ')
    .split(/(?:^|\n)[ \t]*(?:原文|原始记录|材料|原始材料|引用|附件内容|来信|待改内容|内容如下|原始数据|草稿|原稿|正文|待处理文本|文本|对话记录|示例|例如|举例|示例输入)\s*[:：]/iu)[0]
    .split(/(?:比如说?|例如|举例|示例(?:输入)?)\s*[:：]/u,1)[0]
    // Negating a review does not cancel other requested deliverables.
    .replace(/(?:不必|不用|无需|不要|别|不需要|不想)(?:再|给我|安排|进行|做){0,3}(?:交叉|独立|互相|相互|双重|多方|多人|分别|协同|从不同角度)(?:互相|进行|再|来)?(?:复核|核查|审校|校对|审阅|复查|检查|审核|验证|评估|把关|核对|挑错)/gu,' ')
    .replace(/[\t ]+/g,' ').trim().slice(0,3000)
}
// An adjective in place of a new object usually describes an alternative
// version. Only skip the variant itself, never a later, independent request.
const variant=/^(?:再|另|也|还|另外)?(?:来|写|做|给我?|换|出|拟|编|生成)(?:个|一[个版条段种份首篇封组张])?(?:更|再|比较|稍微?|相对|偏)?(?:短|长|精简|简短|正式|简洁|幽默|活泼|口语化?|自然|生动|轻松|礼貌|商务|专业|温和|温柔|有趣|直接|委婉|详细|押韵)(?:一些?|一点儿?|点儿?)?的?(?:版本|备选|选项)?[呀吧呢嘛吗？?]*$/u
// Compare the requested objects, not every topic mentioned in the prompt.
// A verb + classifier ("编个…", "给我几条…") also works for novel nouns.
const quantity=/[几一二两三四五六七八九十百\d]{1,4}\s*/u
const unit=/[个条段份张道本篇封组套首种页则款场件幅支门句部副些招版]/u
const counted=new RegExp('^(?:'+quantity.source+'出|(?:'+quantity.source+')?(?:'+unit.source+'|点儿?))(.{1,72})$','u')
const shortAction=new RegExp('^(?!把|将|用|有|不|只|别|让|换|改|加|带|少|多|缩|写得|保留)\\p{Script=Han}{1,2}?(?=(?:'+quantity.source+')?'+unit.source+')','u')
const sharedVerb=new RegExp('(?:和|与|以?及|还有|外加|、|加上)(?='+quantity.source+unit.source+')','u')
const requestVerb=/^(?:给(?:我们?|他|她|你|小朋友|孩子|大家|自己)?|想(?:要|有|拿到|得到|看到)|急?需要?|得有|希望有|求|来|要|缺|想|挑选?|选出?|找|讲|印|写|拟|列|编|出|画|排|做|弄|配|取|起草?|附|规划|推荐|设计|制作|准备|生成|整理|提供|安排)(?:的是)?\s*/u
// "得给…一份…" and "需要在…贴张…" express a need through the
// recipient or destination. A statement of intent still needs a second
// coordinated request to count as multiple deliverables.
const destination=new RegExp('^(?:得|必须|需要|要)(?:(?:给|为|交给|发给).{1,18}?(?='+quantity.source+unit.source+')|(?:在|往|到).{2,18}?(?=[份张封段幅篇条组套]))','u')
function assignsWork(part){
  // Assigning work to people is itself one proposed output. It does not
  // imply a request to dispatch the assistant's own team.
  if(!/(?:^给|你给|帮|请|替|麻烦|劳烦|你来|你分|安排|分到)/u.test(part)||
      /(?:怎么|怎样|如何|为什么|为啥|已经|分好|不用|别|不必)/u.test(part))return false
  if(/分(?:分|个|一?下)?工(?!资|具|厂|作)|(?:分到|分给)(?:每个?人|每一?位|各位|大家)/u.test(part))return true
  const people=/(?:[我你他她咱]们?[俩仨]|[我他她咱]们|大家|每个?人|[一二两三四五六七八九十\d]个?人)/u
  const duties=/(?:活儿?(?!动)|职责|岗位|角色|任务|工作|谁.{1,10}谁)/u
  if(people.test(part)&&/(?:分配|分派|排班|派活)/u.test(part))return true
  return duties.test(part)&&/(?:分配|分派|分一?下|排一?下|排排|安排|你来定|拿个主意)/u.test(part)
}
function requestedObject(part){
  if(assignsWork(part))return '人员分工'
  // A second imperative can follow its object. Keep the named object if
  // only a quantity is repeated, as in “面谈时用的问题也准备一份”.
  const trailing=part.match(/^([^不别]{2,30}?)(?:也|还)(?:顺手|顺便|一起|单独|帮我|给我)?(列|出|准备|拟|画|做|起草|写)(.{1,36})$/u)
  if(trailing&&/^一[份张套篇封幅组][吧呗]?$/u.test(trailing[3]))return trailing[1].slice(-2)
  const raw=trailing&&counted.test(trailing[3])?trailing[2]+trailing[3]:part
  const clause=raw.replace(/^另外/u,'').replace(/^[^不别]{1,24}?(?=(?:也|还)(?:帮|给|替)我)/u,'')
    .replace(/^(?:(?:我们?|咱们?|你|现在|目前|这次|眼下|能不能|能否|能|可以|请你?|帮忙|帮(?:我们?)?|麻烦你?|劳烦你?|先|顺手|顺带|再|另|也|还|想让|(?:想|需要)(?=给|写|做|印|画|编|讲|准备|设计|想|选|挑))\s*){0,6}/u,'')
    .replace(/^(?:俩|仨|各自?|分别|每人|顺带|顺便|单独|单(?=做|写|列|画|出|给))/u,'')
    .replace(/^(?:把|将).{1,30}?(?:做|制|写|画|编|设计|整理)(?:成|为)/u,'制作')
    .replace(destination,'需要')
    .replace(/^给[^\d几一两三四五六七八九十个张份条]{1,12}?(?=写|拟|编|讲|印|出|画|做|弄|配|来|想|取|起|列|推荐|设计|准备|选|挑)/u,'')
  // For a marked imperative, a short unfamiliar verb right before a
  // quantity can also introduce a new output. Never infer it in plain prose.
  const verb=requestVerb.test(clause)?requestVerb:
    /^(?:你?帮(?:我|忙)|请|麻烦|劳烦|再(?=.{1,2}[几两二三四五六七八九十2-9])|顺带|另)/u.test(part)&&shortAction.test(clause)?shortAction:null
  const body=verb?clause.replace(verb,''):''
  const phrase=verb?counted.exec(body)?.[1]||(/^给我们?/u.test(clause)&&counted.exec(body.replace(shortAction,''))?.[1]):
    /^还有(?:啥|什么|哪些)(.{1,50}(?:办法|方法|方案|点子|建议|推荐))$/u.exec(part)?.[1]
  if(!phrase||variant.test(clause))return
  const object=phrase.replace(/[吧呢啊呀嘛吗呗啦哈\s]{1,5}$/u,'').replace(/(?:供|给|让)我们?(?:挑选?|选|参考|看看?)$/u,'')
  if(!object||/(?:的|一点|版本|备选|选项|同款|其他|别的|以内|以上|左右|就能[^的]{1,8}|就够了?)$|^[字行句]$|^(?:(?:标准)?答案|表情|标点)$/u.test(object))return
  if(/(?:标题|名字|名称|取名|题目|名)$/u.test(object))return '名称'
  return object.replace(/^.*的(?=.$)/u,'').slice(-2)
}
// A question can precede a separate request, or come after an artifact.
// Require an additive cue so an explanation with an example, a style
// constraint or a hypothetical series of actions is still a normal answer.
function linkedRequests(task){
  if(!/(?:顺便|顺带|顺手|另外|再|还|也|然后|同时|完事|之后)/u.test(task))return false
  let method=false,production=false,item
  for(const raw of task.split(/[，,。；;！!？?\n]/u,40)){
    const part=raw.trim()
    if(!part||constraint.test(part)||variant.test(part))continue
    const adds=/^(?:顺便|顺带|顺手|另外|再|还|也|然后|同时|完事|之后)/u.test(part)
    if(production){
      if(/(?:也|还|再)(?:单独|另行)(?:做|写|列|绘|拟|画|编|制作|设计)/u.test(part))return true
      if(adds&&/(?:教我|教教|指导|演示|说说|告诉我).{0,10}(?:怎么|如何|怎样)(?!用|使用|调用|运行|打开)/u.test(part))return true
      if(/^(?:照着|按|根据|依照|基于|用).{1,40}(?:也|还|再|另外)(?:帮我|给我)?(?:算|列|找|挑|排|写|做|画|编|推荐)/u.test(part))return true
    }
    const next=requestedObject(part)
    if(adds&&next&&!/(?:例子|示例|例句|说法|比喻|比方|备选|补充|版本?|段落|开头|结尾)|吗$/u.test(part)){
      if(method&&item!==next&&!/^再(?!(?:请|帮|给|替|另外|顺便))/u.test(part))return true
      if(production&&!item&&/(?:挑|选|推荐|设计|规划|画|算|排|起草)/u.test(part))return true
    }
    if(next&&!/^(?:我们?)?(?:想[给写做画印]|打算|准备去)/u.test(part))item=next
    if(item||/^(?:请你?|帮忙|帮我们?|给我们?|麻烦你?)?(?:排|写|拟|列|编|画|做|安排|规划|设计).{2,48}$/u.test(part))production=true
    if(/(?:写|讲|印|画|说|用|起|取)(?:点|些)?(?:什么|啥)(?:名字|标题|字|话)?(?:好|合适|比较好|比较合适)[呢呀啊]?$/.test(part))method=true
    if(/^(?:我该|要|我们该|请问)?(?:怎么|怎样|如何|为什么)|^(?:请)?介绍一下|(?:想知道|想了解|想看|想问|讲清楚|说清楚|说明白|讲明白|讲一下|请教|教我|解释|告诉我).{0,36}(?:怎么|怎样|如何|为什么|为啥|区别|不同)/u.test(part))method=true
  }
  return false
}
function composite(task){
  // Treat a polite English request like its imperative form.
  const request=groupStages(task).replace(/^(?:(?:can|could|would|will) you\s+|please\s+)+/iu,'')
    // Lists of fields in a single document don't introduce more work.
    .replace(/(邮件|信|通知|公告|文案|短信|消息|表格?|海报|简介|文章)[，,。]\s*(?:里面|其中|内容|表中|表里|文中|需要|要|请){0,2}(?:列[出明清]|写[上明清]|注明|提[及到]|包含|包括|涵盖|字段[为有是])[^再，,。；;!！?？\n]{1,120}/gu,'$1')
    // Carry the imperative over a coordinated count ("一张…和一份…").
    .replace(/(?:需要|给我|我想?要|准备)[两二三四五六2-6](?:样|项|份)(?:东西|成果|材料|交付物)?[：:，,]([^。；;？?！!\n]{1,160})/gu,
      (_,items)=>'要'+items.replace(/[，,]\s*(?=[几一二三四五六两\d])/gu,'、'))
    .replace(/[，,](?:以及|还有|外加)(?=[一二三四五六两几\d])/gu,'和')
    // A bare specification after an already requested work usually describes
    // that work. Keep explicit additions ("还要", "另请", "再…") separate.
    .replace(/(^|[，,。；;？?！!\n])([^，,。；;？?！!\n]{1,75})[，,](?:想要|需要)([^，,。；;？?！!\n]{1,75})/gu,
      (all,sep,head,rest)=>requestedObject(head)&&sharedVerb.test(rest)?sep+head:all)
    .replace(/[^，,。；;？?！!\n]+/gu,clause=>{
      // "我有一张…和一本…" lists inputs. Only copy a request verb when
      // the first item actually has one and the list isn't embedded prose.
      const [head,...tail]=clause.split(sharedVerb,10)
      if(!tail.length||!requestedObject(head)||constraint.test(head)||/出现|里面|包含|开头|主角|围绕|关于|用到|[有带][几一两三四五六七八九十\d]/u.test(head))return clause
      if(/(?:写|讲|编|画).{0,4}个/u.test(head)&&/^一个.{1,10}的.{1,4}$/u.test(tail[0]))return clause
      return [head,...tail].join('，要')
    })
  const pieces=request.replace(/\b(?:and then|then|and|also|plus)\s+/giu,'，')
    .split(/[、，,；;。\n！!？?：:+＋]|(?:而后|然后|最后|并且|接着|之后再|同时|以及|顺便|另外|并(?!不|非|列)|再(?=写|给|按|做|准备|帮|设计|算|列|核|拟|用|制定|安排|选|配|弄|来)|和(?=为|另|写|排|起草|设计|做|算|列|给|一份|一[篇封个条张段]))/u)
    .map(p=>p.trim()).filter(Boolean).slice(0,40)
  const subjects=new Set()
  const singleDocument=/(?:写|给我|起草|拟|编|做).{0,16}(?:简介|发言稿|邮件|报告|通知|文案|文章|信|稿件)[，,。]/u.test(request)
  let firstObject,contextObject
  let verbs=/^i (?:need|want)\b/iu.test(task)?1:0, nouns=0
  const listed=new Set()
  for(const part of pieces){
    if(part.length<2||constraint.test(part)||variant.test(part))continue
    if(firstObject==='人员分工'&&/^.{2,30}(?:也|还)(?:顺手|顺便|单独|一起|另外)(?:拟|写|做|起草|准备|编写|设计)/u.test(part))return true
    if(firstObject&&/^(?:(?:还|也)?(?:需要|想要|要|写)一[句段行])?(?:开头|开篇|正文|主体|结尾|第[一二三四五六七八九十\d]+[段列句行])|(?:版本?|备选|点的|些的|就好|就行|即可|就够了?)[吧嘛呀]?$/u.test(part))continue
    if(singleDocument&&/^(?:列出?|写|给出?|说)[一两几三四五六七八九十\d]?[个条句段点]?(?:亮点|优点|缺点|要点|特点|细节|例子|问候|祝福|致谢|感谢|道歉)/u.test(part))continue
    const object=requestedObject(part)
    if(object){
      // "想做..." may describe the user's own project. It only becomes
      // the first output when the next request explicitly continues it.
      if(!firstObject&&/^(?:这次|现在|目前)?(?:我们?)?(?:想(?=给|写|做|印|画|编|讲|准备|设计)|得(?=在|往|到|给|为))/u.test(part)){
        contextObject=object
        continue
      }
      if(!firstObject&&contextObject&&(/^(?:我们?)?(?:还|也|另)/u.test(part)||/(?:顺便|另外|再来|并且)/u.test(task)))firstObject=contextObject
      if(firstObject===object)continue
      if(firstObject)return true
      firstObject=object
    }
    // A courtesy prefix should not turn an imperative into plain context.
    const imperative=part.replace(/^(?:(?:麻烦你?|请你?|帮我|帮忙|替我|先|再|另(?!外)|顺带|顺手)\s*){1,3}/u,'')
    const hasVerb=action.test(part)||action.test(imperative)||
      /^(?:把|将).{1,24}(?:设计|排|做|列|拟|整理|规划|安排|制定|起草|写|编)(?:一下|出来|好|起来|下)?$/u.test(imperative)||/^估(?:一?下|一?估|个|计|测)/u.test(imperative)||
      (!!object&&/^(?:再|又|还|也|另外|接着|同时)?(?:出|留|印|取|挑|选|配|拟|画|找|推荐)/u.test(part))||
      ((connector.test(part)||/^(?:为|想|给|我们|我想|替|用|请|帮|来|可不可以|针对)/u.test(part))&&hasObject.test(part))||
      /(?:帮我|给我|请你|希望你|还得有|也要有|我需要|想要|我要|给出|说说|写一)/u.test(part)
    if(hasVerb)verbs++
    if(!verbs)continue
    for(const noun of part.split(/[和及与]/u)){
      // Prefer an explicit result at the end over the audience or topic in
      // front of it. Two jobs for the same audience can have different forms.
      const suffix=noun.slice(-2)
      const result=hasVerb?outcomes.findIndex(re=>re.test(suffix)):-1
      const group=result===-1?outcomes.findIndex(re=>re.test(noun)):result
      if(group!==-1){
        subjects.add(group)
        if(hasVerb||task.includes('、'+part)||part!==noun)listed.add(group)
        nouns++
      }
    }
  }
  const list=/\band\b/iu.test(task)&&verbs>0||/(?:[、]|(?:和|以及|与)(?:一[份张则个篇]|给|[^\s]{1,10}(?:表|单|稿|图|案|信|册|书|书面|建议|清单|预算|流程|邀请|方案|计划|通知|公告|指引|说明)))/u.test(task)
  if(subjects.size>=2&&(verbs>=2||list&&(listed.size>=2||/^i (?:need|want)\b/iu.test(task))))return true
  if(verbs>=2&&/(?:再|另外|还得|还要|另|然后|并|顺便|最后)[^，,。；;\n]{0,10}(?:出|写|做|编|起草|制定|拟|规划|排|准备|设计|画|列|生成|给出)(?:[个份张段套本篇条首组封场]|一[个份张段套本篇条首组封场])/u.test(task)&&
     !/(?:再来|备选|再写.{0,8}(?:标题|名字|版本|选项)|再给.{0,6}备选)/u.test(task))return true
  if(verbs<2||/做成.{0,6}表.{0,16}(?:列|写清|标出|填上|字段)/u.test(task))return false
  // Multiple independent actions can be meaningful without an occupation-
  // specific dictionary. Do not promote several variants of the same output.
  const sequence=/(?:再按|按[照此这].{0,10}(?:写|做|给|拟|生成|算|排)|据此|基于.{0,10}(?:给|算|排|拟|生成)|最后.{0,10}(?:给|写|算|拟|汇总|整合|验证|打分)|(?:先|分别).{1,80}再(?:为|设计|制作|起草|制定|核对|计算|给出))/u.test(task)
  return sequence&&subjects.size<2||verbs>=3&&nouns<=1
}
const toolRequest=/(?:给我|求|要|写|做|来|提供).{0,10}(?:一[条个行段份]|个|条).{0,20}(?:命令|函数|公式|正则|表达式|SQL|查询语句)(?:[吧呗]|$)/iu
function singleForm(task){
  // A list of columns or components can look like a list of deliverables.
  // Preserve an explicit request for additional, independent work.
  if(/(?:另外|还要|单独|同时|并且|顺便|再)(?:给我|帮我)?(?:写|做|排|拟|准备|算|设计|列|画|编|估|出)/u.test(task))return false
  // The behavior of a requested function, command or formula is part
  // of its specification, even if it contains multiple imperative verbs.
  const parts=task.split(/[，,。；;！？!?\n]/u,40)
  if(parts.some(part=>toolRequest.test(part))&&!parts.some(part=>!toolRequest.test(part)&&requestedObject(part)))return true
  return /(?:整理|放|合并|排|写|汇总|归纳|列)(?:在|到|成|进)同?一[张份页个].{0,8}(?:表|文档|图|页面|幻灯片|PPT)|(?:做|给我|画|准备|设计)一(?:张(?:总|汇总)?表格?|页\s*(?:PPT|幻灯片))[，,。].{0,16}(?:放|列|写|栏|标题|字段|包括|内容|填)/iu.test(task)
}
export function classifyTask(value,{manual=false,mode='auto',hasFiles=false,hasContext=false}={}){
  const text=typeof value==='string'?value.trim():''
  if(!text||dedicatedRequest(text)||(!manual&&mode==='direct'))return direct
  const task=instruction(text).replace(/[:：]$/u,'').trimEnd()
  if(!task)return manual?clarify('想请我完成什么？'):direct
  const supplied=hasFiles||hasContext||embeddedSource.test(text.slice(0,12000))||inlineFields.test(task)
  if(!supplied&&needsTranslationSource(text))return clarify('想翻译哪段内容？请贴上原文，或添加一份材料。')
  const background=!supplied&&missingBackground(task)
  const first=task.split(/\n/u,1)[0]
  let delegated=false
  if(!manual){
    if(skip.test(task)||/(?:不用|不要|无需|不必|不需要|别)(?:再|去)?(?:拆(?=[，,。！!]|$)|(?:叫|开|找|用|让|请|派|启用|调用)?(?:别的|其他|多个|多位|多名|多)?\s*(?:助手|帮手|其他人|别人|agents?))|(?:只要|仅需|只写|只用写|只需要|只给我)一[篇封条份段](?:文案|文章|信|邮件|通知|介绍|话术|文字|说明)/iu.test(task))return direct
    // A transformation can quote a whole assignment, including invitations
    // to delegate. Only interpret the instruction outside the source text.
    const lead=first.split(/[：:]/u,1)[0]
    if(lead.length<65&&lead.length<task.length&&(
      /(?:翻译|润色|改写|总结|校对|缩短|提炼)(?:下面|以下|下文|这段|这句).{0,8}$/u.test(lead)||
      /(?:这|下|以[下后]|原)[一句段条些面边]{0,3}(?:的)?(?:话|句子|内容|文字|原文|段落)?.{0,6}(?:改好|改写|润色|翻译|翻成|译成|改成|改得|优化|缩短|总结)/u.test(lead)||
      /^(?:please\s+)?(?:translate|rewrite|summari[sz]e|paraphrase|quote)\b/iu.test(lead)))return direct
    const linked=linkedRequests(task)
    if(!linked&&!background){
      if(/(?:怎么|怎样|如何)(?:给.{1,6})?(?:安排|做|进行|协调)?分工/u.test(first))return direct
      if(/^(?:(?:请问|想知道|我想问|请教一下|想了解)[，, ]*)?(?:我|我们|自己|大家)(?:该|应该|要|能)?(?:怎么|如何|怎样)|^(?:please\s+)?(?:explain|how (?:can|do|should|would) (?:i|we|one|people))\b/iu.test(first))return direct
      if(/^(?:(?:请你?|帮我|麻烦你?|给我)\s*){0,3}(?:翻译[：:]|解释|什么是|为什么|如何|怎么|怎样|请问什么|我想知道|举例|示例|假如|如果是|这句话|说说什么|定义|聊聊|请教一下|(?:修改|改写|润色|总结|缩短|扩写|校对|提炼)(?:下面|以下|这段话|这句话|这段文字|这段内容|这封信|下文|如下).{0,10}[：:])/u.test(first))return direct
      if(/(?:这样|这么).{0,5}(?:合理|正常|可行|合适|对[吗不]|靠谱吗)|是(?:什么|啥)意思|有(?:什么|啥|哪些)(?:区别|不同|联系)|怎么理解|(?:讲讲|说说|解释).{0,12}(?:为什么|为啥|怎么|如何)/u.test(first))return direct
    }
    delegated=linked||delegation.some(re=>re.test(task))&&!/(?:不用|不要|不必|无需|别).{0,10}(?:人|团队|同事|小组|助手)/u.test(task)
  }
  // A later assignee may be working from what the first one will produce.
  const handoff=delegated&&/(?:查|收集|准备|整理|找|写).{0,10}(?:资料|材料|数据|研究|初稿).{0,25}(?:再|另一|然后)/u.test(task)||
    /(?:再|然后|之后)(?:根据|按|用|照着)(?:这些|刚才的|前面的|上一步)/u.test(task)&&requestedObject(first.split(/[，,。；;]/u,1)[0])
  if(!supplied&&!handoff){
    if(delegated&&/(?:这件事|那件事)/u.test(task)&&!/[，,；;：:]/u.test(task))return clarify('要办的是哪件事？写下具体目标就可以。')
    // Files the requested command will process later aren't necessary
    // inputs for writing the command itself.
    const describesTool=toolRequest.test(first.split(/[，,。；;！？!?]/u,1)[0])
    const question=background||(!describesTool&&missingInput(task))
    if(question)return clarify(question)
  }
  if(delegated)return suggest
  const politeRequest=/[？?]/u.test(first)&&first.split(/[，,。！!？?；;]/u,40)
    .some(part=>/^(?:你|请)?(?:能|可以)/u.test(part)&&requestedObject(part))
  if(!manual&&!politeRequest&&/(?:分工|协作|小组|团队|功能)(?:这个功能)?(?:怎么用|如何用|在哪|是干嘛|是什么|什么意思|有什么用|是怎么|要收费)|会不会|[吗么][？?]/u.test(first)&&!/(?:能不能|可以|能否|能).{0,10}(?:帮|给|为)|(?:帮我|给我|请).{1,80}(?:可以|好|行)吗[？?]/u.test(first))return direct
  if(manual||explicit.some(re=>re.test(task)))return suggest
  if(singleForm(task))return direct
  if(!politeRequest&&/[？?]/u.test(first)&&!/(?:帮我|给我|能否|可不可以|可以帮|能不能|再|并|最后|然后|请|顺便|[。！!，,]还有(?:啥|哪些|什么)|^(?:can|could|would|will) you\b)/iu.test(first))return direct
  return composite(task)||hasOutputList(task)?suggest:direct
}
