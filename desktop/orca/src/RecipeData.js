// Only these explicit operations can prefix a draft. Text and field values are
// never executed, evaluated, looked up on disk, or interpolated recursively.
export const formats={
  chat:['仅对话','/仅对话 '],sheet:['Excel 表格','/表格 '],document:['Word 文稿','/文稿 '],
  minutes:['会议纪要','/纪要 '],compare:['报价对比','/比价 ']
}

export const catalogue=[
  {id:'polish',title:'润色消息',category:'沟通',caption:'把话说得更得体',icon:'pen',format:'chat',
    body:'请把下面的消息改成可以直接发送的版本。语气{{语气}}，保留原意、数字和时间，不增加承诺。先给出一句简短版，再给出自然的完整版。\n\n{{原文}}',
    defaults:{语气:'自然、礼貌，避免客套'},sample:{原文:'图我看到了，第二张好像还是上一版。明天上午十点开会，能不能九点前发我新图？'}},
  {id:'sheet',title:'整理成表格',category:'办公',caption:'从零散文字提取数据',icon:'grid',format:'sheet',
    body:'按原始记录生成 Excel 表格。列名依次为{{列名}}，一条记录一行，保留原始数字和单位。未提及的信息留空，不要补造。\n\n{{原始记录}}',
    sample:{列名:'物品、数量、单价',原始记录:'签字笔 12 支，每支 3.5 元\n记录本 8 本，每本 9 元\n文件夹 20 个，每个 2 元'}},
  {id:'minutes',title:'会议纪要',category:'办公',caption:'理清决定、分工和期限',icon:'list',format:'minutes',
    body:'把以下记录整理成一份会议纪要。依次列出已确认的决定、待办、负责人和截止日期，再列出仍有分歧的问题。未写明的信息标记为待确认。\n\n{{会议记录}}',
    sample:{会议记录:'新品试用会定在下周三下午。小周本周五前交邀请名单，小何周一确认场地。预算还没定。'}},
  {id:'weekly',title:'工作周报',category:'办公',caption:'汇总进展，列出下周重点',icon:'paper',format:'document',
    body:'为{{读者}}写一份简明周报。开头用一句话概括推进情况，按成果、风险、下周计划分段。保留可核验的数字，避免没有依据的结论。\n本周记录\n{{本周进展}}\n\n下周安排\n{{下周重点}}',
    defaults:{读者:'项目团队'},sample:{本周进展:'完成三轮试用，收集 18 条反馈，修复 6 个问题。还在等印刷报价。',下周重点:'完成包装校对，确认印刷时间。'}},
  {id:'explain',title:'读懂长文',category:'学习',caption:'先看结论，再查依据',icon:'book',format:'chat',
    body:'用日常语言解释下面的内容。先用一句话讲清结论，再提炼 3 个关键点，每点标注原文中的依据，最后列出还无法从原文判断的事。\n\n{{文章}}',
    sample:{文章:'试运行期间，社区图书馆的晚间到访量比上月多 15%。观察仅覆盖工作日，同期新增的自习区也吸引了学生。是否延长周末开放时间仍需评估。'}},
  {id:'message',title:'回复客户',category:'沟通',caption:'明确边界和下一步',icon:'mail',format:'chat',
    body:'拟一条礼貌而具体的中文回复。先回应对方的核心问题，再说清可以确认的事实和下一步。请只使用我给出的信息，不代为承诺或发送。\n对方的消息\n{{对方原话}}\n\n可确认的信息\n{{可回复的内容}}',
    sample:{对方原话:'这批样品周五能收到吗？',可回复的内容:'今天已打包，快递取件后提供单号，具体到货时间还需要确认。'}},
  {id:'compare',title:'报价对比',category:'办公',caption:'对照附件，找出额外费用',icon:'bars',format:'compare',
    body:'对比所选供应商报价，重点核对{{核对重点}}。列明每项费用和原文出处，不确定的项目单独标记。',
    defaults:{核对重点:'税费、运费、安装费和交货时间'},sample:{核对重点:'到货总价、是否包含安装与培训，以及未写明的费用'}},
  {id:'travel',title:'周末出行',category:'生活',caption:'安排路线，也留出休息时间',icon:'map',format:'chat',
    body:'为{{目的地}}设计一份轻松的行程。按半天分组，减少绕路，给出一个下雨时的备选方案。门票、营业时间和交通如没有可靠信息，请标出出发前需要确认的事项。\n\n{{偏好与限制}}',
    sample:{目的地:'杭州',偏好与限制:'两天，和家人一起，想看西湖、喝茶，尽量少爬坡。'}},
  {id:'study',title:'做一轮自测',category:'学习',caption:'答完一题再看讲解',icon:'book',format:'chat',
    body:'请根据下面的笔记依次向我提问。每次只出一道题，等我回答后再指出遗漏、解释答案，最后复盘我最容易出错的地方。\n\n{{学习笔记}}',
    sample:{学习笔记:'蒸发是液体表面的汽化现象。温度越高、表面积越大、空气流动越快，蒸发通常越快。'}},
  {id:'brief',title:'写份说明',category:'办公',caption:'把要点整理成一页文稿',icon:'paper',format:'document',
    body:'为{{读者}}写一份题为《{{标题}}》的说明。先讲目的，再写具体安排，标清时间、地点和需要读者完成的动作。仅使用下面的事实。\n\n{{要点}}',
    sample:{读者:'读书会成员',标题:'本周换书活动',要点:'周六下午两点，社区活动室。每人带一本想交换的书，在扉页夹一张推荐卡。'}}
]
export const categories=['全部','我的','办公','沟通','生活','学习']
export function recipeFields(body) {
  const fields=[]
  const rest=body.replace(/\{\{([^{}\r\n]{1,40})\}\}/gu,(_,raw)=>{
    const name=raw.trim()
    if(!name || /[\p{Cc}\p{Bidi_Control}]/u.test(name))throw Error('请在双花括号之间填写字段名。')
    if(!fields.includes(name))fields.push(name)
    return ''
  })
  if(rest.includes('{{')||rest.includes('}}'))throw Error('请用 {{字段名}} 标记可替换的内容，名称最多 40 个字符。')
  if(fields.length>8)throw Error('每个模板最多可以有 8 个填空。')
  return fields
}

export function prepareRecipe(item,values={}) {
  if(!item||!Object.hasOwn(formats,item.format))throw Error('请选择可用的输出方式。')
  const fields=recipeFields(item.body)
  const read=name=>Object.hasOwn(values,name)&&typeof values[name]==='string'?values[name].trim():''
  const missing=fields.filter(name=>!read(name))
  const text=item.body.replace(/\{\{([^{}\r\n]{1,40})\}\}/gu,(token,name)=>read(name.trim())||token).trim()
  if(!text)throw Error('请填写模板内容。')
  const body=text.replace(/(^|\s)@/gu,'$1＠').replace(/\]\(\s*(?=bot(?:-chat)?:|orca-(?:image|paste):)/giu,']（')
    .replace(/^file:\/\//gim,'file：//')
  const draft=formats[item.format][1]+body
  if(draft.length>16000)throw Error('内容超过 16,000 个字符，请缩短资料后重试。')
  return {text:body,fields,missing,draft:missing.length?'':draft,escaped:body!==text}
}

export function collection(shelf){
  const own=(shelf?.items||[]).map(t=>({...t,category:'我的',mine:true,
    icon:({sheet:'grid',document:'paper',minutes:'list',compare:'bars'})[t.format]||'pen',
    caption:formats[t.format]?.[0]||'我的模板'}))
  const pins=shelf?.pinned||[]
  const all=[...own,...catalogue]
  return [...pins.map(id=>all.find(t=>t.id===id)).filter(Boolean),...all.filter(t=>!pins.includes(t.id))]
}
export function searchRecipes(items,tab,query){
  const tokens=query.normalize('NFKC').trim().toLowerCase().split(/\s+/).filter(Boolean)
  return items.filter(t=>(tab==='全部'||t.category===tab)&&tokens.every(k=>
    (t.title+' '+t.caption+' '+t.category+' '+t.body+' '+formats[t.format][0]).normalize('NFKC').toLowerCase().includes(k)))
}
export function homeRecipes(shelf) {
  const items=collection(shelf)
  items.push({id:'proof',title:'发前核对',caption:'对照数字、日期与承诺',icon:'proof'})
  const wanted=new Set([...(shelf?.pinned||[]),'polish','proof'])
  return Array.from(wanted,id=>items.find(t=>t.id===id)).filter(Boolean).slice(0,2)
}
