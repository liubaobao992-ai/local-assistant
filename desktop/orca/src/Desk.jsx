import { extractNotes } from './Notes.js'
import { createRecipes } from './Recipes.jsx'
import { createProof,draftSections } from './ProofPanel.jsx'
import { createGuidance,commandHint } from './Guidance.jsx'
import { createCollaboration,scenes } from './Collaboration.jsx'
import { checkProof,labeledReview } from './Proof.js'
import { interruptionKind,isStatusReply,parseResult,toolPrompt } from './Results.jsx'
import { homeRecipes } from './RecipeData.js'
import { teamAnswer,revisionAnswer } from './TeamAnswer.js'

export const sampleNotes=[
  '[10:08] 小林：@小周 明天下午三点前核对报价',
  '小林：我来订会议室',
  '- [ ] 整理会议纪要',
  '- [x] 打印上周周报',
  '如果预算通过，下周一联系供应商'
].join('\n')

export function latestReply(messages){
  for(let i=messages.length-1;i>=0;i--){
    const m=messages[i]
    if(m.role==='user')break
    if(m.role!=='assistant'||m.id?.startsWith('orca:stop%3A'))continue
    const answer=(m.blocks||[]).filter(b=>b.type==='text'&&!b.presentation&&!b.failure&&!b.tone)
      .map(b=>b.text).join('\n').trim()
    if(answer){
      if(interruptionKind(answer))return ''
      const parsed=teamAnswer(answer)||revisionAnswer(answer)
      return parsed&&parsed.type!=='opinion'?parsed.body:answer
    }
  }
  return ''
}
export function latestQuestion(messages){
  const message=messages.findLast(m=>m.role==='user')
  if(!message?.blocks?.length||message.blocks.some(b=>b.type!=='text'||b.presentation))return ''
  const text=message.blocks.map(b=>b.text).join('\n').trim()
  return !text||text.startsWith('Orca:')||text.includes('<orca_context>')||text.includes('](orca-')?'':text
}

// Keep these aggregate constraints in sync with studio_delivery. A correction
// gets only numbers and structural instructions. It never echoes the input.
// Treat only a standalone Markdown bullet request as formatting. Quoted
// material, per-item limits and user-supplied prefixes stay out of the check.
const dashList=/(?:^|(?<=[。！!？?，,；;\n]))[ \t]*每行[用以][ \t]*(?:「- ?」|“- ?”|"- ?"|-|短横线(?:和一个空格)?)[ \t]*开头(?=[ \t]*(?:[。！!？?，,；;\n]|$))/gu
const exactLines=/(?:^|[。！!？?，,；;：:\n])\s*(?:(?:(?:成品)?全文|整篇|整体|全部内容|总共|一共|共)\s*(?:恰好|正好|只用|严格|分成|写成)?|(?:请你?)?用列表(?:排成|分成|分为|写成)|恰好|正好|只用|(?=[1-9一二两三四五六七八九十]0?\s*行\s*(?:共|合计)))\s*(10|[1-9一二两三四五六七八九十])\s*行(?=\s*(?:共|合计|[,，。;；！!]|$))/gu
const simpleDigit={一:1,二:2,两:2,三:3,四:4,五:5,六:6,七:7,八:8,九:9,十:10}
function filmTiming(task){
  if(!task||task.length>4096||skipLimit.test(task)||!/(短片|短视频|视频|拍摄|拍一)/u.test(task)||!/(分镜|镜头表)/u.test(task)||
    /每(?:个|段|条|一)?(?:镜|段)|(?:不|别|无需|去掉|省略|免|禁止).{0,8}(?:标|写|列|秒|时间|时长|分镜|镜头表)|只(?:写|给|标|列).{0,6}(?:时长|画面)/u.test(task)||
    /秒(?:钟)?\s*(?:内|以内|左右|上下|以上|以下|起|到|至|[~～–—-])|(?:最多|至多|至少|超过|不到|约|大概|上限|下限|[到至~～–—-]|[0-9]\s*(?:或|分钟?))\s*(?:为|是)?\s*[0-9]+\s*秒/u.test(task))return ''
  const times=[...task.matchAll(/(?<![0-9.到至~～–—-])([1-9][0-9]{0,2})\s*秒/gu)]
  if(times.length!==1)return ''
  const script=/脚本/u.test(task)&&!/时间码|起止|逐秒|标时|时间轴|时间戳|旁白|台词|对白|口播|不要脚本|不写脚本/u.test(task)
  return (script?'脚本用短句串起画面动作，除非另有要求，时间只标在镜头表。':'')+
    '镜头表按起止秒数、景别和动作写，从0秒连续排至'+times[0][1]+'秒。'
}
export function shorteningRequest({limit,count,wanted},task){
  const title=/标题/.test(task)&&!/解释|解读|理由|说明|含义|意思|原因|依据|分析|点评|评价|为什么|思路|寓意|用意|好处|(?:不|别|省略|去掉|无需).{0,6}标题/.test(task)?'标题只给标题本身。':''
  const list=task&&task.replace(dashList,'')!==task?'每行以短横线和一个空格开头。':''
  const format=filmTiming(task)+title+list+'省去未要求的角色名、交付说明和自评。'
  if(wanted){
    const cap=limit?'，共'+limit+'字以内':''
    const trim=limit&&count>limit?'原稿有'+count+'字，目标约'+Math.max(1,Math.floor(limit*2/3))+'字。':''
    return '请重写上一条答复。成品全文恰好'+wanted+'行'+cap+'。'+trim+'保留全部成果和指定顺序，不留空行。'+format+'只给成品。'
  }
  const target=Math.max(1,Math.floor(limit*0.55))
  const times=/(?:日程|行程|时段|时间表|时间安排|时长|[一二两三四五六七八九十半\d][天日周]).{0,12}(?:安排|计划|练习|行程|流程|活动|培训)|(?:排|定|安排|规划|列).{0,8}(?:日程|行程|时段|时间表|时间安排|时长)/u.test(task)
  const extras=times?'保留时段和每段要点，可概括未指定的钟点。':''
  return '请重写上一条答复。全文最多'+limit+'字，原稿有'+count+'字，目标约'+target+'字。保留用户要求的每一项，只用短语列重点。'+
    '合并相近内容，省略未要求的细节和示例。'+extras+format+'只给精简稿。'
}

const wholeReply=/(?:合计|总共|总计|一共|共|全文|整篇|整体|总字数|全部内容)\s*(?:(不超过|不能超过|最多|限于|至多|上限为?)|控制在)?\s*([1-9][0-9]{0,3})\s*字(以内|内)?(?=[\s,，、。;；!！]|$)/gu
const skipLimit=/(?:[每各](?:题|段|篇|条|份|句|项|个|封|步)|原文|粘贴|例句|示例|例如|举例|草稿|附件|材料如下|翻译|忽略|不限|[「」“”"\x60]|<\/?orca_|\]\(orca-)/u
export function replyLength(messages){
  const answer=messages?.at(-1)
  if(answer?.role!=='assistant'||answer.streaming||!answer.id||!answer.blocks?.length||
     answer.blocks.some(b=>b.failure||b.tone))return null
  const demand=latestQuestion(messages)
  if(!demand||demand.length>4096||/^[／/!]/u.test(demand)||skipLimit.test(demand.replace(dashList,'')))return null
  const caps=[...demand.matchAll(wholeReply)]
  const limit=caps.length===1&&(caps[0][1]||caps[0][3])?Number(caps[0][2]):null
  const requests=[...demand.matchAll(exactLines)]
  const numeral=requests.length===1?requests[0][1]:null
  const wanted=numeral?(simpleDigit[numeral]||Number(numeral)):null
  if(!limit&&!wanted)return null
  const reply=latestReply([answer])
  if(!reply||(!wanted&&reply.length<=limit)||reply.length>32000||isStatusReply(reply))return null
  const count=Array.from(reply.replace(/\s/gu,'')).length
  if(wanted){
    // Count explicit, non-empty lines. Visual wrapping varies with the window.
    const lines=reply.split(/\r\n?|\n/u).filter(line=>line.trim()).length
    return lines!==wanted||(limit&&count>limit)?{id:answer.id,count,limit,lines,wanted}:null
  }
  return count>limit?{id:answer.id,count,limit}:null
}

// Only restore a known prefix if the adjacent user turn was that exact
// command with no arguments. Neither attachments nor model text can supply it.
export function missingToolDraft(messages,{id,content}={}){
  const tool=toolPrompt(content)
  if(!tool||!Array.isArray(messages)||typeof id!=='string'||!id||/^orca:(?:stop|system|command|error)%3A/i.test(id))return ''
  const pos=messages.findIndex(m=>m.id===id)
  if(pos<1||messages.findLastIndex(m=>m.id===id)!==pos)return ''
  const question=messages[pos-1], reply=messages[pos]
  if(question.role!=='user'||question.blocks?.length!==1||latestQuestion([question])!==tool.command||
     reply.role!=='assistant'||reply.streaming||reply.blocks?.length!==1)return ''
  const block=reply.blocks[0]
  return block.type==='text'&&!block.presentation&&!block.tone&&!block.failure&&block.text===content?tool.command+' ':''
}

// Bind a recovery request to the clicked failure and its adjacent user turn.
// Skip commands, attachments and references that a plain draft cannot restore.
export function recoveryQuestion(messages,{id,content}={}){
  if(!interruptionKind(content)||!Array.isArray(messages)||typeof id!=='string'||!id)return ''
  const at=messages.findIndex(m=>m.id===id)
  if(at<=0||messages.findLastIndex(m=>m.id===id)!==at)return ''
  const answer=messages[at],previous=messages[at-1]
  if(answer.role!=='assistant'||answer.streaming||!answer.blocks?.some(b=>b.type==='text'&&b.text===content)||
     previous.role!=='user'||previous.blocks?.length!==1)return ''
  const text=latestQuestion([previous])
  return text.length<=24000&&!/^[／/]|^!|[@＠]|file:\/\/|<\/?orca_|\]\(orca-/iu.test(text)?text:''
}

// A review always belongs to the clicked reply, including old replies in a
// restored conversation. Never borrow a more recent question or an attachment.
export function reviewPair(messages,{id,body}={}){
  if(!Array.isArray(messages)||typeof body!=='string'||!body.trim()||body.length>65536)return null
  const candidates=[]
  let preceding=null
  for(const m of messages){
    if(m.role==='user'){preceding=m;continue}
    if(m.role!=='assistant'||!Array.isArray(m.blocks))continue
    if(!m.blocks.some(b=>{
      if(b.type!=='text'||b.presentation||b.tone||b.failure)return false
      const parsed=teamAnswer(b.text)||revisionAnswer(b.text)
      return parsed&&parsed.type!=='opinion'&&parsed.body===body
    }))continue
    candidates.push({id:m.id,question:preceding})
  }
  if(!candidates.length)return null
  const match=id&&candidates.find(c=>c.id===id)||candidates.length===1&&candidates[0]
  const source=match?.question?latestQuestion([match.question]):''
  return {source:source.length<=32000?source:'',draft:body.length<=32000?body:'',
    large:source.length>32000||body.length>32000}
}

// Resolve against the actual local transcript. A duplicate, a stale ID, or
// a selection outside this reply must never redirect the action to a new turn.
export function answerSeed(messages,{id,content,kind,selection,section,editSelection}={}){
  if(!Array.isArray(messages)||!['notes','proof'].includes(kind)||typeof id!=='string'||!id||
    /^orca:(?:stop|system|command|error)%3A/i.test(id)||typeof content!=='string'||
    content.length>65536||/<\/?orca_context>|\]\(orca-/iu.test(content))return null
  const found=messages.findIndex(m=>m.id===id)
  const reply=messages[found]
  if(found<0||messages.findLastIndex(m=>m.id===id)!==found)return null
  if(reply?.role!=='assistant'||reply.streaming||!reply.blocks?.some(b=>b.type==='text'&&
    !b.presentation&&!b.failure&&!b.tone&&b.text===content))return null
  const parsed=teamAnswer(content)||revisionAnswer(content)||parseResult(content)
  if(parsed&&(!parsed.body||parsed.type==='opinion'))return null
  const body=(parsed?.body||content).trim()
  if(!body||body.length>32000||isStatusReply(body))return null
  if(selection!==undefined&&(typeof selection!=='string'||!selection.trim()||!body.includes(selection)))return null
  if(editSelection!==undefined&&(editSelection!==true||kind!=='proof'||selection===undefined))return null
  if(section!==undefined&&(kind!=='proof'||selection!==undefined||!Number.isInteger(section)||
     section<1||!draftSections(body)[section]))return null
  const draft=selection?.trim()||body
  if(kind==='notes')return draft
  const question=latestQuestion(messages.slice(0,found))
  let source=''
  // Preserve the original split for the evidence panel, so a prior draft
  // can be compared but can never validate the same error in a new answer.
  if(labeledReview(question))source=question
  else if(question.length<=32000&&!/(?:旧稿|草稿|待发稿)\s*[:：]/u.test(question)){
    const lines=question.replace(/\r\n?|[\u2028\u2029]/gu,'\n')
    const labels=[...lines.matchAll(/^[ \t]*(?:原文|原始记录)[ \t]*[:：][ \t]*/gm)]
    if(labels.length===1)source=lines.slice(labels[0].index+labels[0][0].length).trim()
  }
  // A plain request is an optional comparison, never authoritative evidence.
  // Bind the action to the clicked reply, not to the latest chat prompt.
  const request=!source&&question&&question.length<=32000&&
    !/^[\/／]|[@＠]|file:\/\/|(?:原文|原始记录|旧稿|草稿|待发稿)[ \t]*[一二三四五六七八九十\d]*[ \t]*[:：]|假设|举(?:一?个)?例|示例|虚构|例如|比如说/u.test(question)&&
    /[\d零一二三四五六七八九十]|预算|费用|价格|人数|时间|星期|报名|名额|交期|截止|承诺|运费|付款|招募|邀请|活动|讲座|课程|入场|收费|免费/u.test(question)
  const seed=request?{source,draft,request:question}:{source,draft}
  if(section!==undefined)seed.section=section
  if(editSelection)seed.fragment=true
  return seed
}
// Only the last complete answer in the visible chat may put a reminder near
// the composer. Use the same evidence boundaries as the explicit proof action.
export function factReview(messages,excerpt=null){
  const reply=messages?.at(-1)
  if(reply?.role!=='assistant'||reply.streaming||!reply.id||!reply.blocks?.length||
     reply.blocks.some(b=>b.failure||b.tone))return null
  const content=reply.blocks.filter(b=>b.type==='text'&&!b.presentation)
  if(content.length!==1||typeof content[0].text!=='string'||content[0].text.length>32000)return null
  const text=content[0].text
  const question=latestQuestion(messages)
  if(!question||question.length>4096)return null
  const timing=/流程|日程|排程|时间表|安排.{0,6}(?:活动|时间|环节)|活动安排/u.test(question)&&
    /(?:[点时]|[:：]\d\d)/u.test(text)&&!/(?:提前|之后|结束后|活动前|开始前|预备|另外安排|延时|延长)/u.test(question)
  const fees=/元|[￥¥]|美元|收费|免费|免收|免报名|免入场|免材料|不收|无需缴费/u.test(text)&&
    /招募|邀请|通知|活动|宣传|开班|课程|报名|票价|入场|参加|收费|聚会|讲座|家长|海报|学费/u.test(question)&&
    !/(?:拟|制|设|建|给|帮|定|推荐|合适|怎么|如何|多少).{0,7}(?:定价|票价|报名费|收费标准|收多少)|(?:定价|收费|票价|报名费).{0,6}(?:多少|方案|建议|策略|合适|怎么|如何)/u.test(question)
  if(!fees&&!timing)return null
  const seed=answerSeed(messages,{kind:'proof',id:reply.id,content:content[0].text})
  if(!seed?.request||seed.draft.length>12000)return null
  // A time conflict in the schedule should not force the invitation into
  // comparison mode. Recheck only the requested fragment for its own risks.
  const selected=excerpt?.section?draftSections(seed.draft)[excerpt.section]?.body:
    excerpt?.fragment?excerpt.draft:seed.draft
  if(!selected||!seed.draft.includes(selected)&&!excerpt?.section)return null
  const flags=checkProof(seed.request,selected).flags
  const choice=(fees&&flags.find(f=>f.charge))||(timing&&flags.find(f=>f.window))
  if(!choice)return null
  return {id:reply.id,seed:{...seed,compareRequest:true},free:choice.kind==='offer',
    ...(choice.window?{time:choice.mark}:{})}
}

function key(text){return text.normalize('NFKC').replace(/\s+/gu,' ').trim().toLocaleLowerCase('zh-CN')}
export function selectTasks(rows,current) {
  const known=new Set(current.filter(t=>!t.done).map(t=>key(t.title)))
  const titles=[],invalid=[],duplicates=[]
  for(let i=0;i<rows.length;i++){
    const row=rows[i]
    if(!row.checked)continue
    const title=row.title.trim()
    if(!title || title.length>360 || /[\p{Cc}\p{Bidi_Control}]/u.test(title)){invalid.push(i);continue}
    const id=key(title)
    if(known.has(id)){duplicates.push(i);continue}
    known.add(id)
    titles.push(title)
  }
  return {titles,invalid,duplicates,available:Math.max(0,60-current.length)}
}

export const studioError=e=>String(e?.message||e).replace(/^Error invoking remote method .*?: Error: /,'')
export const examples=[
  {icon:'book',label:'学新东西',text:'我只有两周时间学摄影，每天半小时。帮我安排练习，再设计一次自测。'},
  {icon:'list',label:'办一场活动',text:'周六给 30 人办亲子活动，预算 3000 元。帮我排流程、算费用，再写一段群邀请。'},
  {icon:'paper',label:'做个决定',text:'通勤单程 6 公里，骑车和坐地铁各有什么利弊？请用三句话说清楚。'}
]
const quickStarts=[
  {text:'我只有两周时间学摄影，每天半小时。帮我排练习计划，再设计一次自测。'},
  {text:'给露营新手安排一次半日徒步，列出装备清单，再写一句集合提醒。'},
  {text:'准备一场旧物交换会，帮我定交换规则，做一张物品登记表，再写一段招募文案。'},
  {text:'我想学做面包。请列一份基础工具清单，再做一张记录每次烘焙效果的表格。'},
  {text:'给合租伙伴写一份厨房公约，再排一份三个人轮流打扫的值日表。'}
]
const marks={
  rotate:'M4 6v5h5M20 18v-5h-5M20 9A8 8 0 0 0 5 8l-1 3M4 15a8 8 0 0 0 15 1l1-3',
  idea:'M9 18h6m-5 3h4M8 15C7 12 5 12 5 9a7 7 0 0 1 14 0c0 3-2 3-3 6',
  peek:'m7 10 5 5 5-5',
  use:'M4 10V5a1 1 0 0 1 1-1h14v13H7m4-4-4 4 4 4',
  play:'M9 7.5 16 12l-7 4.5zM22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0',
  settings:'M3 7h5m4 0h9M3 17h10m4 0h4M8 4h4v6H8zM13 14h4v6h-4z',
  proof:'M5 4h11l3 3v13H5zM14 4v5h5M8 14l3 3 5-6',
  close:'m6 6 12 12M6 18 18 6',left:'m15 5-7 7 7 7',next:'m9 5 7 7-7 7',add:'M4 12h16M12 4v16',
  check:'m4 12 5 5L20 6',copy:'M9 9h11v12H9zM15 6V3H4v12h2',
  edit:'m5 15 11-11a2 2 0 0 1 3 0l1 1a2 2 0 0 1 0 3L9 19l-5 1 1-5Zm9-9 4 4',
  pin:'m15 3 6 6-3.5 1-4 4v4l-1.5 1.5-7.5-7.5L6 10.5h4l4-4L15 3ZM9 16l-6 5',
  bin:'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  search:'M18 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5',
  list:'M10 6h11M10 12h11M10 18h11M2 6l1.8 1.8L7 4m-5 8 1.8 1.8L7 10M3 18h2',
  grid:'M3 4h18v16H3zM3 9h18M3 14h18M10 9v11',
  paper:'M5 3h10l4 4v14H5zM14 3v6h5M9 13h6M9 17h5',
  mail:'M3 5h18v14H3zM3 6l9 7 9-7',
  pen:'M4 20l4-1L20 7l-4-4L4 15l-1 5h1ZM13 6l4 4M11 20h9',
  map:'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2zM9 3v16M15 5v16',
  book:'M12 6Q7 3 3 5v14q4-2 9 1 5-3 9-1V5q-4-2-9 1v14',
  bars:'M4 4v16h17M9 16v-5m5 5V5m5 11V9',
  folder:'M3 5h7l2.3 2.5H21V20H3zM3 10h18',
  arrow:'M4 12h15M13 6l6 6-6 6',
  run:'M5 8h14M5 15h8M16 12l5 4-5 4z',
  lock:'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5zM12 15v2'
}

const fileList=['清单','list']
const starterActions={
  home:[['文稿','paper'],['表格','grid'],fileList],
  folder:[fileList,['复核','proof'],['出处','search']],
  git:[fileList,['审阅','proof'],['对照','copy']]
}

export function createDesk(React) {
  const {useState,useEffect,useLayoutEffect,useRef,useId}=React
  function Glyph({name,size=16}){
    return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={marks[name]||marks.paper}/></svg>
  }

  // A little stationery illustration is the action's target, not decoration
  // layered over the text. All marks still have a corresponding visible label.
  function Art({name}) {
    if(name==='weekly')return <svg className="sd-art" data-tone="sky" viewBox="0 0 56 52" fill="none"
      stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <g className="sd-leaf" transform="rotate(-11 26 23)">
        <rect x="5" y="7" width="33" height="35" rx="5" fill="currentColor" fillOpacity=".18" strokeOpacity=".65"/>
      </g>
      <g transform="rotate(5 31 26)">
        <rect x="11" y="8" width="36" height="36" rx="5" fill="var(--sd-paper)"/>
        <path d="M11 18h36M20 5v7M37 5v7" strokeWidth="2.5"/>
        <path d="M18 25h14M18 31h10M18 37h8"/>
      </g>
      <g className="sd-pen">
        <circle cx="43" cy="36" r="10" fill="var(--sd-paper)"/>
        <path d="m38 36 3 3 6-7" strokeWidth="2.3"/>
      </g>
    </svg>
    const grid=name==='grid'||name==='bars'
    const list=name==='list'
    const proof=name==='proof'
    const tone=list?'honey':grid||proof?'jade':name==='map'||name==='book'?'iris':'sky'
    return <svg className="sd-art" data-tone={tone} aria-hidden="true" viewBox="0 0 52 52" width="52" height="52">
      <g className="sd-leaf" transform="rotate(-11 24 26)">
        <rect x="7" y="8" width="31" height="36" rx="5" fill="currentColor" fillOpacity=".23" stroke="currentColor" strokeOpacity=".52"/>
      </g>
      <g transform="rotate(6 27 25)" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round">
        <rect x="12" y="6" width="32" height="38" rx="5" fill="var(--sd-paper)" stroke="currentColor"/>
        {list?<g stroke="currentColor" fill="none">
          <path d="M20 14h16" strokeWidth="2.8"/>
          <path d="M28 23h9M28 30h7M28 37h5"/>
          <path d="m17 22.5 2.3 2.3 4-5M17 30l2.3 2.3 4-5" strokeWidth="2"/>
          <rect x="18" y="35" width="4" height="4" rx="1"/>
        </g>:grid?<g stroke="currentColor" fill="none">
          <path d="M12 16h32M12 25h32M12 34h32M24 16v28M34 16v28" strokeOpacity=".66"/>
          <rect x="12" y="6" width="32" height="10" rx="4" fill="currentColor" fillOpacity=".7"/>
          <path d="M25 26H33V33H25z" fill="currentColor" fillOpacity=".26"/>
          <path d="M18 11h8" stroke="var(--sd-paper)" strokeWidth="2"/>
        </g>:<g stroke="currentColor">
          <path d="M18 15h17" strokeWidth="2.5"/>
          <path d="M18 22h20M18 28h12M18 34h7" strokeOpacity=".75"/>
        </g>}
      </g>
      {proof&&<g className="sd-pen" stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none">
        <path d="m41 36 8 9" strokeWidth="4"/>
        <circle cx="35" cy="30" r="10" fill="var(--sd-paper)"/>
        <path d="m30 30 3 3 6-6"/>
      </g>}
      {!proof&&!list&&!grid&&<g className="sd-pen" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round">
        <path d="m26 35 2-7L43 13q3-3 6 1 2 2 0 4L34 34Z" fill="var(--sd-paper)"/>
        <path d="m29 28 12-12 5 5-12 12z" fill="currentColor"/>
      </g>}
    </svg>
  }
  // Recipes and collaboration previews can share an id (工作周报 / 一起写周报).
  // Keep the stored template id intact and disambiguate only the navigation.
  function shortcut(item,launch){
    const conflict=item.format&&scenes.some(scene=>scene.id===item.id)
    return {'data-open-desk':conflict?'recipe:'+item.id:item.id,
      onClick:()=>launch(conflict?{type:'recipe',id:item.id}:item.id)}
  }
  function NextAction({direction:{kind,detail,count},inspect,resume,offline}){
    if(kind==='other')return null
    const clarify=kind==='clarify',suggest=kind==='suggest'
    const label=clarify?'还差一点信息':suggest?'建议分 '+count+' 步':'直接回答'
    const help=clarify?detail:suggest?detail+'。确认后才开始。':
      offline?'请先连接本机模型。仍可在这里预览分工。':'点发送就能提问。想换几个角度来做，也可以先看分工。'
    return <div className="folio-try folio-direction" data-next={kind} role="status" aria-atomic="true">
      <div className="folio-try-label"><strong>{label}</strong></div>
      <div className="folio-try-body">
        <p><strong>{label}　</strong>{help}</p>
        <button type="button" className="folio-preview" onClick={clarify?resume:inspect}
          title={clarify?'回到输入框补充需求':'查看当前需求的分工建议，确认前不会调用模型。'}>
          {clarify?'继续填写':'预览分工'}<Glyph name="next" size={15}/>
        </button>
      </div>
    </div>
  }
  function Examples({actions,pins,launch,fill,preview,library,saved,workspacePlan,workspaceKind,direction,inspect,resume,offline}){
    const [index,setIndex]=useState(0)
    const example=quickStarts[index%quickStarts.length]
    const [open,setOpen]=useState(false)
    const toggle=useRef(null),panel=useRef(null)
    const id=useId()
    useLayoutEffect(()=>{
      if(open)panel.current?.scrollIntoView({block:'nearest'})
    },[open])
    function close(){
      setOpen(false)
      toggle.current?.focus({preventScroll:true})
    }
    return <section className="studio-start sp-home" aria-label="输入示例和模板" onKeyDown={e=>{
      if(e.key==='Escape'&&open&&!e.isComposing){e.preventDefault();e.stopPropagation();close()}
    }}>
      {workspacePlan&&!open&&<div className="folio-project-actions" aria-label="项目快捷操作" role="group">
        <button type="button" className="folio-project-plan" onClick={workspacePlan}
          title="预览当前需求的分工，确认后开始"><Glyph name="idea" size={16}/>按我的需求分工</button>
        {(starterActions[workspaceKind]||starterActions.folder).map(([cmd,icon])=>
          <button type="button" key={cmd} onClick={()=>fill('/'+cmd+' ')}
            title={'把 /'+cmd+' 填入输入框，检查后再发送'}><Glyph name={icon} size={16}/>{commandHint('/'+cmd).title}</button>)}
      </div>}
      {preview&&!open&&(direction&&direction.kind!=='empty'?
        <NextAction direction={direction} inspect={inspect} resume={resume} offline={offline}/>:<div className="folio-try">
        <div className="folio-try-label"><strong>试一试分工</strong>
          <button type="button" onClick={()=>setIndex(i=>i+1)}><Glyph name="rotate" size={14}/>换一句</button>
        </div>
        <div className="folio-try-body">
          <p aria-live="polite">{example.text}</p>
          <button type="button" className="folio-preview" onClick={()=>preview(example.text)}
            title="把这句放入空白输入框并查看建议。确认前不会调用模型。">预览分工<Glyph name="next" size={15}/></button>
        </div>
      </div>)}
      <div className="sp-links">
        <button type="button" ref={toggle} aria-expanded={open} aria-controls={id} onClick={()=>setOpen(!open)}>
          <Glyph name="idea"/>看看例子<Glyph name="peek" size={14}/></button>
        <button type="button" data-open-desk="gallery" onClick={()=>launch('gallery')}><Glyph name="book"/>全部模板</button>
        {library&&<button className="folio-saved" type="button" onClick={library}><Glyph name="list"/>已保存的分工{saved>0?' · '+saved:''}</button>}
      </div>
      {pins.length>0&&<div className="sp-pins" role="group" aria-label="置顶模板">
        {pins.map(item=><button key={item.id} type="button" {...shortcut(item,launch)} title={item.title} aria-haspopup="dialog">
          <Glyph name="pin" size={14}/><span>{item.title}</span>
        </button>)}
      </div>}
      <div className="sp-examples scrollbar-sleek" ref={panel} hidden={!open} id={id}>
        {open&&<>
          <p>点选一句，只填入输入框。改好再发送。</p>
          {examples.map(({label,icon,text})=><button key={label} type="button" data-example={label}
            onClick={()=>{close();void fill(text)}}>
            <Glyph name={icon}/><span><strong>{label}</strong>{text}</span><Glyph name="use"/>
          </button>)}
          <div className="sp-old-tools">
            {[...scenes,{id:'demo',title:'试用报价示例'},...actions].map(item=>
              <button type="button" key={item.id} data-open-desk={item.id} title={item.caption}
                onClick={()=>launch(item.id)}>{item.title}</button>)}
          </div>
        </>}
      </div>
    </section>
  }
  function Shortcuts({shelf,launch,fill,simple=false,preview,library,saved=0,workspacePlan,workspaceKind,direction,inspect,resume,offline}){
    const notes={id:'notes',title:'随手整理',caption:'从文字提取待办',icon:'list'}
    const recipes=homeRecipes(shelf)
    if(simple||workspacePlan){
      const pins=recipes.filter(item=>shelf?.pinned?.includes(item.id))
      const actions=[notes,...homeRecipes().filter(item=>!pins.some(pin=>pin.id===item.id))]
      return <Examples actions={actions} pins={pins} direction={direction} inspect={inspect} resume={resume} offline={offline}
        workspacePlan={workspacePlan} workspaceKind={workspaceKind} launch={launch} fill={fill} preview={preview} library={library} saved={saved}/>
    }
    const actions=[notes,...recipes]
    return <div className="studio-start sd-launch">
      <div className="sd-home-head"><span>常用场景</span>
        <span className="sd-gap"/>
        <button type="button" onClick={()=>launch('demo')} data-open-desk="demo" title="试着找出一条消息里的三处出入，不用连接模型">
          <Glyph name="play" size={15}/>试用报价示例</button>
      </div>
      <div className="sd-scenarios">
        {scenes.map(t=><button key={t.id} type="button" data-open-desk={t.id} onClick={()=>launch(t.id)}
          aria-haspopup="dialog" title={t.id==='weekly'?'先看周报示例，再决定是否保存分工':'先看核对示例，只处理这一次'}>
          <Art name={t.icon}/><span><strong>{t.title}</strong><small>{t.caption}</small></span>
          <Glyph name="next" size={16}/>
        </button>)}
      </div>
      <div className="sd-home-items">
        {actions.map(t=><button key={t.id} type="button" {...shortcut(t,launch)} title={t.title+' · '+t.caption}>
          <Glyph name={t.icon}/><span>{t.title}</span>
        </button>)}
        <button type="button" onClick={()=>launch('gallery')} data-open-desk="gallery"><span>全部模板</span><Glyph name="next" size={14}/></button>
      </div>
    </div>
  }
  function taskReview(value){
    const data=extractNotes(value)
    return {...data,items:data.items.map(row=>({...row,checked:row.kind==='task'}))}
  }
  function Actions({close,latest,plainInput,settings,importTasks,seed=''}){
    const [input,setInput]=useState(seed)
    const [exam,setExam]=useState(()=>seed?taskReview(seed):null)
    const seeded=useRef(exam)
    const [busy,setBusy]=useState(false)
    const [problem,setProblem]=useState('')
    const [discard,setDiscard]=useState(false)
    const [copied,setCopied]=useState(false)
    const source=useRef(null),result=useRef(null),copyFallback=useRef(null)
    const [manual,setManual]=useState('')
    const [expanded,setExpanded]=useState(null)
    const previous=useRef(null)
    function requestClose(){
      if(busy||discard)return
      if(seed&&input===seed&&(!exam||exam===seeded.current))return close()
      if(exam||input.trim()&&input!==sampleNotes)setDiscard(true)
      else close()
    }
    function parse(value){
      if(!value.trim())return
      if(previous.current?.input===value){
        setExam(previous.current.exam);setExpanded(null);setProblem('');setCopied(false);return
      }
      setProblem('');setExpanded(null);setManual('');setCopied(false);setDiscard(false)
      setExam(taskReview(value))
    }
    function useText(read){
      try{
        const value=read()
        if(value.length>32000)throw Error('文字超过 32,000 个字符，请粘贴需要整理的片段。')
        setInput(value);parse(value)
      }catch(e){setProblem(studioError(e))}
    }
    function edit(){
      previous.current={exam,input}
      setExam(null);setProblem('');setDiscard(false);setManual('')
    }
    useLayoutEffect(()=>{(exam?result:source).current?.focus({preventScroll:true})},[!!exam])
    useLayoutEffect(()=>{if(manual)copyFallback.current?.select()},[manual])
    const rows=exam?.items||[]
    const {titles,invalid,duplicates,available}=selectTasks(rows,settings.tasks)
    const pending=rows.filter(t=>t.kind==='review').length
    const marked=rows.filter(t=>t.checked)
    const valid=marked.length>0&&!invalid.length
    function update(transform){
      setExam({...exam,items:rows.map(transform)})
      setProblem('');setCopied(false);setManual('')
    }
    function change(i,patch){
      update((t,n)=>n===i?{...t,...patch}:t)
    }
    async function submit(){
      if(busy||!valid||!titles.length||titles.length>available)return
      setBusy(true);setProblem('')
      try {await importTasks(titles)}
      catch(e){setProblem(studioError(e));setBusy(false)}
    }
    async function copy(){
      const text=marked.map(t=>'- [ ] '+t.title.trim()).join('\n')
      setBusy(true);setProblem('')
      try{await navigator.clipboard.writeText(text);setCopied(true);setManual('')}
      catch{setManual(text)}
      finally{setBusy(false)}
    }
    return <Window title="随手整理" close={requestClose} escape={()=>{if(discard)setDiscard(false);else if(exam&&!busy)edit();else requestClose()}}
        type="notes" busy={busy}>
      <div className="sd-heading" inert={discard?true:undefined}>
        {exam&&<button type="button" className="sd-icon" aria-label="返回修改原文" title="返回修改原文" onClick={edit} disabled={busy}><Glyph name="left" size={20}/></button>}
        <Glyph name="list" size={19}/><h2>随手整理</h2>
        <span className="sd-gap"/><small><Glyph name="lock" size={14}/>本机识别</small>
        <button type="button" className="sd-icon" aria-label="关闭随手整理" onClick={requestClose} disabled={busy}><Glyph name="close" size={18}/></button>
      </div>
      <div className="sd-flow scrollbar-sleek" inert={discard?true:undefined}>
        {!exam?<div className="sd-source">
          <h3>把零散的记录变成待办</h3>
          <p>粘贴聊天、会议记录或购物清单，点「提取待办」，再勾选要留下的事项。</p>
          <label><span className="sd-caption">原始记录</span>
            <textarea autoFocus ref={source} value={input} rows={8} placeholder={'例如：\n小何周五前确认场地\n- [ ] 给设计师发新版图片\n- [x] 已预订会议室'}
              onChange={e=>{setInput(e.target.value);setProblem('')}}
              onKeyDown={e=>{if(e.metaKey&&e.key==='Enter'&&!e.nativeEvent.isComposing&&!e.repeat&&input.length<=32000){
                e.preventDefault();parse(input)
              }}}/>
          </label>
          <div className="sd-line">
            {!input.trim()?<>
              <button type="button" className="sd-link" onClick={()=>useText(()=>sampleNotes)}>试用示例</button>
              <button type="button" className="sd-link" onClick={()=>useText(plainInput)}>使用输入框文字</button>
              {latest&&<button type="button" className="sd-link" onClick={()=>useText(()=>latest)}>使用上条回复</button>}
            </>:<button type="button" onClick={()=>{setInput('');setProblem('');source.current.focus()}}>清空原文</button>}
            <span className="sd-gap"/><small>{input.length.toLocaleString('zh-CN')} / 32,000</small>
          </div>
          {input.length>32000&&<p role="alert">请分段整理，单次不超过 32,000 个字符。原文已保留。</p>}
        </div>:<div className="sd-extracted">
          <h3 ref={result} tabIndex={-1}>{rows.length?'选出要做的事':'没有找到明确的待办'}</h3>
          <p>{rows.length?(input===sampleNotes?'正在试用示例。可以改写条目，点行号查看原文。点「添加」会将所选内容放进本聊天的待办。':
            '可以直接改写每条待办，点行号查看原文。勾选后添加到本聊天，或复制清单。'):'请试试每行写一件事，或在行动前加上「待办」。'}</p>
          {!!rows.length&&<div className="sd-line sd-selection">
            <label><input type="checkbox" checked={marked.length===rows.length} disabled={busy}
              ref={el=>{if(el)el.indeterminate=marked.length>0&&marked.length<rows.length}}
              onChange={e=>update(t=>({...t,checked:e.target.checked}))}/>全选</label>
            <small aria-live="polite">已选 {marked.length} / {rows.length}</small>
            <span className="sd-gap"/>
            {pending>0&&<small>{pending} 项待核对</small>}
            {exam.duplicates>0&&<small>已合并 {exam.duplicates} 项重复</small>}
          </div>}
          <ol aria-label="识别的待办">{rows.map((row,i)=><li key={i} data-checked={row.checked?'yes':'no'}>
            <div className="sd-line">
              <input type="checkbox" checked={row.checked} aria-label={'选择第 '+(i+1)+' 项'} disabled={busy}
                onChange={e=>change(i,{checked:e.target.checked})}/>
              <input value={row.title} aria-label={'第 '+(i+1)+' 项待办内容'} aria-invalid={invalid.includes(i)}
                disabled={busy} onChange={e=>change(i,{title:e.target.value})}/>
              <button type="button" className="sd-source-line" title="查看对应的原文" aria-expanded={expanded===i} onClick={()=>setExpanded(expanded===i?null:i)}>第 {row.line} 行</button>
            </div>
            <div className="sd-meta">
              {row.kind==='review'&&<small>待核对</small>}
              {row.owner&&row.title.includes(row.owner)&&<small>{row.owner}</small>}
              {row.when&&row.title.includes(row.when)&&<small>{row.when}</small>}
              {duplicates.includes(i)&&<small>重复项，不再添加</small>}
              {invalid.includes(i)&&<small role="alert">需要 1 至 360 个字符的单行文字</small>}
            </div>
            {expanded===i&&<blockquote>{row.source}</blockquote>}
          </li>)}</ol>
          {exam.truncated&&<p role="alert">部分内容过长或超过了 60 项，请分段整理并核对原文。</p>}
          {exam.skipped>0&&<p className="sd-skipped">有 {exam.skipped} 段未列入，可能已完成或与行动无关。<button className="sd-link" onClick={edit}>核对原文</button></p>}
          {manual&&<label>无法自动复制，请按 ⌘C 复制下方清单<textarea ref={copyFallback} readOnly rows={3} value={manual}/></label>}
        </div>}
      </div>
      {problem&&<p className="sd-issue" role="alert">{problem}</p>}
      {discard?<Confirm cancel={()=>setDiscard(false)} confirm={close} text="关闭后会清除本次整理的临时内容。" label="放弃并关闭"/>:
        <footer className="sd-footer">
          {!exam?<><small>不调用模型，不保存原文。</small><span className="sd-gap"/>
            <button className="sd-primary" disabled={!input.trim()||input.length>32000} onClick={()=>parse(input)}>提取待办 <kbd>⌘↵</kbd></button></>:rows.length?<>
            <small>{titles.length>available?'当前聊天还可以添加 '+available+' 项，请减少勾选。':'加入后，未完成项会随本聊天发送给本机模型。'}</small>
            <span className="sd-gap"/>
            <button disabled={busy||!valid} className="sd-secondary" onClick={copy}>{copied?'已复制':'复制清单'}</button>
            <button className="sd-primary" disabled={busy||!valid||!titles.length||titles.length>available} onClick={submit}>添加 {titles.length} 项待办</button>
          </>:<button className="sd-primary" onClick={edit}>修改原文</button>}
        </footer>}
    </Window>
  }

  function Window({type,title,children,close,escape,busy}){
    const el=useRef(null)
    useLayoutEffect(()=>{
      const node=el.current
      const anchor=document.activeElement
      node.showModal()
      const initial=node.querySelector('[data-autofocus="true"],.sd-source textarea')
      initial?.focus({preventScroll:true})
      return ()=>{
        node.close()
        if(anchor?.isConnected&&anchor?.tagName==='BUTTON')anchor.focus({preventScroll:true})
      }
    },[])
    return <dialog aria-label={title} aria-busy={busy} ref={el} className={'sd-window sd-'+type}
      onKeyDown={e=>{
        e.stopPropagation()
        if(e.key!=='Escape'||e.defaultPrevented)return
        // A second native cancel can be non-cancelable in Chromium. Resolve
        // nested confirmations here, before the browser closes the dialog.
        e.preventDefault()
        if(!busy&&!e.repeat&&!e.nativeEvent.isComposing&&e.keyCode!==229)(escape||close)()
      }}
      onCancel={e=>{e.preventDefault();if(!busy)(escape||close)()}}
      onPointerDown={e=>{
        if(busy||e.target!==el.current||e.button!==0)return
        const r=el.current.getBoundingClientRect()
        if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close()
      }}>
      {children}
    </dialog>
  }
  function Confirm({cancel,confirm,label,text,destructive=true}){
    const id=useId(),fallback=useRef(null)
    useLayoutEffect(()=>{
      const last=document.activeElement
      fallback.current?.focus()
      return ()=>last?.isConnected&&last.focus({preventScroll:true})
    },[])
    return <div className="sd-footer sd-confirm" role="alertdialog" aria-labelledby={id}>
      <p id={id}>{text}</p><span className="sd-gap"/>
      <button className="sd-secondary" ref={fallback} onClick={cancel}>取消</button>
      <button className={destructive?'sd-destructive':'sd-primary'} onClick={confirm}>{label}</button>
    </div>
  }
  const Recipes=createRecipes(React,{Window,Confirm,Glyph,Art})
  const Proof=createProof(React,{Window,Confirm,Glyph})
  const Collaboration=createCollaboration(React,{Window,Confirm,Glyph})
  return {Shortcuts,Actions,Recipes,Proof,Glyph,Collaboration,...createGuidance(React,{Window,Glyph})}
}
