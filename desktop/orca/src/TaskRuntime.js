// The board owns no agent, permission or queue. It reads the active profile
// through the same trusted bridge as History, then uses Orca's local host.
const local={kind:'local'}
const call=(env,name,params,timeoutMs=5500)=>env.rpc(local,name,params,{timeoutMs})
const stale=()=>Error('请求已变化或已过期，请回到原对话核对。')
const uncertain=()=>Error('暂时没有收到明确回执，请回到原对话核对结果。')
const scopeOf=({workspaceId,sessionId,profileKey})=>({workspaceId,sessionId,profileKey})
const scopeKey=scope=>JSON.stringify(scopeOf(scope))
const changed=(a,b)=>JSON.stringify(a)!==JSON.stringify(b)

export async function recheck(env,scope){
  const data=scopeOf(scope)
  if(!data.profileKey||!data.workspaceId||!data.sessionId)throw stale()
  const result=await env.chat(null,'taskPage',data)
  if(result?.profileKey!==data.profileKey||result.sessions?.length!==1||
    result.sessions[0]?.sessionId!==data.sessionId)throw stale()
  return result.sessions[0]
}

// Concurrency stays bounded even with hundreds of worktrees. Never combine
// pages from different accounts or treat a partial page as success.
async function pool(items,run,size=3){
  let n=0
  async function next(){
    while(n<items.length)await run(items[n++])
  }
  await Promise.all(Array.from({length:Math.min(items.length,size)},next))
}
export async function readProjects(env,projects,signal){
  const sessions=[],errors=[],healthy=[]
  let profileKey
  async function load(project){
    const workspaceId=project.id
    const seen=new Set(),pages=new Set()
    let cursor,partial=false
    try{
      do {
        if(signal?.aborted)return
        const page=await env.chat(null,'taskPage',{workspaceId,profileKey,cursor})
        if(!page?.profileKey||profileKey&&page.profileKey!==profileKey)throw stale()
        profileKey=page.profileKey
        partial=partial||!!page.partial
        for(const item of page.sessions){
          if(seen.has(item.sessionId))continue
          seen.add(item.sessionId)
          sessions.push({...item,workspaceId,profileKey,project})
        }
        cursor=page.cursor
        if(cursor){
          const mark=JSON.stringify(cursor)
          if(pages.has(mark))throw stale()
          pages.add(mark)
          await new Promise(resolve=>setTimeout(resolve,0))
        }
      }while(cursor)
      if(partial)errors.push(project)
      else healthy.push(project.id)
    }catch{errors.push(project)}
  }
  let first=0
  while(!profileKey&&first<projects.length&&!signal?.aborted)await load(projects[first++])
  if(!signal?.aborted)await pool(projects.slice(first),load)
  return {sessions,errors,healthy,profileKey}
}
const visible=row=>row&&!row.archived&&!row.archivedAt&&!row.privateSession&&!row.memoryOnly&&
  !row.connectionId&&(!row.executionHostId||row.executionHostId==='local')&&
  (!row.runContext?.hostId||row.runContext.hostId==='local')
export async function readAutomations(env,signal){
  let error=false
  const runs=[]
  try{
    const {automations}=await call(env,'automation.list',undefined)
    await pool(automations.filter(visible),async plan=>{
      if(signal?.aborted)return
      try{
        let cursor
        const visited=new Set()
        do {
          if(signal?.aborted)return
          const batch=await call(env,'automation.runs',{automationId:plan.id,preview:true,limit:25,...(cursor?{cursor}:{})})
          for(const run of batch.runs){
            if(!visible(run)||run.automationId!==plan.id||!run.id)continue
            const {id,automationId,title,workspaceId,status,chatSessionId,sessionKind,trigger,occurrenceCount}=run
            runs.push({id,automationId,title:title||plan.name,workspaceId,status,chatSessionId,sessionKind,trigger,
              occurrenceCount,waiting:run.waiting?.on,startedAt:run.startedAt||run.createdAt,
              updatedAt:run.lastOccurrenceAt||run.completedAt||run.waiting?.since||run.dispatchedAt||
                run.startedAt||run.createdAt||run.scheduledFor})
          }
          cursor=batch.nextCursor
          if(cursor&&(typeof cursor!=='string'||visited.has(cursor)))throw stale()
          if(cursor)visited.add(cursor)
        }while(cursor)
      }catch{error=true}
    })
  }catch{error=true}
  return {runs,error}
}

export function approvalInfo(body){
  const raw=[body.title,body.detail].filter(Boolean).join('\n')
  const [head,...files]=String(body.title||'').split('\n')
  if((head==='本轮只读以下项目附件？'||head==='允许本轮在本机读取以下资料？')&&
    files.length&&files.every(Boolean)&&!body.detail)
    return {kind:'read',files,raw,head}
  const creation=head.match(/^将以上结果新建为 (Word|Excel) 文件？$/u)
  if(creation&&!body.detail&&files.length===2&&files[1]==='仅创建这一个文件，不覆盖已有文件。'&&
     files[0].startsWith('/')&&!/[\p{Cc}\p{Bidi_Control}]/u.test(files[0])&&
     files[0].slice(1).split('/').every(p=>p&&p!=='.'&&p!=='..')&&
     files[0].endsWith(creation[1]==='Word'?'.docx':'.xlsx'))
    return {kind:'write',files:[],raw,head,format:creation[1],destination:files[0]}
  const write=/^(允许本轮直接修改项目文件|确认恢复|确认写入|允许写入|确认导出|在当前项目新建|新建以下|确认新建|将以上结果新建为|允许本次新建)/.test(head)
  return {kind:write?'write':'command',files:[],head,raw}
}

async function wholeItem(env,sessionId,itemId){
  const {item}=await call(env,'agentSession.item',{sessionId,itemId})
  if(!item||item.itemId!==itemId||item.truncated||item.headOnly||item.shortened)throw stale()
  return item
}
export async function readOrigin(env,scope,itemId){
  if(!itemId)return ''
  await recheck(env,scope)
  const {body}=await wholeItem(env,scope.sessionId,itemId)
  if(body?.kind!=='message'||body.role!=='user')throw stale()
  const lines=body.blocks.filter(b=>b.type==='text'&&typeof b.text==='string')
  return lines.map(b=>b.text).join('\n').trim()
}
export async function readResult(env,scope){
  const id=scope.job?.resultItemId
  const status=scope.job?.status
  if(!id||(scope.group==='done'?status!=='completed':scope.group!=='attention'||!['failed','denied','expired'].includes(status)))return ''
  const match=await recheck(env,scope)
  if(!match.jobs?.some(j=>j.id===scope.job.id&&j.resultItemId===id&&j.status===status))throw stale()
  const {body,turnScope}=await wholeItem(env,scope.sessionId,id)
  if(turnScope?.turnItemId!==scope.job.id)throw stale()
  if(status==='failed'){
    if(body?.kind!=='status'||body.tone!=='error'||typeof body.text!=='string')throw stale()
    return body.text.trim().slice(0,500)
  }
  if(body?.kind!=='message'||body.role!=='assistant')throw stale()
  const content=body.blocks?.filter(b=>b.type==='text'&&typeof b.text==='string').map(b=>b.text).join('\n')
    .replace(/^\s*#{1,6}\s+/gm,'').replaceAll('**','')
    .replace(/\[([^\]\n]+)\]\((?:file:|orca-|\.?\/)[^)\n]*\)/gu,'$1')
    .replace(/`(\/检查点)`/gu,'$1').trim()||''
  return content.length<=210?content:content.slice(0,210)+'…'
}
export function expiresAt(prompt){
  return prompt?.body.kind==='approval'&&Number.isSafeInteger(prompt.observedAt)?prompt.observedAt+300000:0
}
export function editable(prompt){
  const b=prompt?.body
  if(b?.resolution?.state!=='pending'||prompt.truncated||prompt.shortened||prompt.headOnly)return false
  if(b.kind==='question')return !!b.freeTextQuestionId&&!b.questions?.length&&!b.freeTextInput?.sensitive
  const options=b.options||[]
  return b.kind==='approval'&&!!b.title&&!!expiresAt(prompt)&&options.length===2&&
    options.some(o=>o.id==='once'&&o.intent==='allow_once')&&
    options.some(o=>o.id==='deny'&&o.intent==='reject_once')
}
export async function readWork(env,scope){
  await recheck(env,scope)
  const {sessionId}=scope
  const result=await call(env,'agentSession.history',{sessionId,direction:'tail',limit:16})
  const page=result?.page
  if(!result?.ok||page?.sessionId!==sessionId||!page.epoch||!Number.isSafeInteger(page.fence))throw stale()
  const prompts=[],latest=page.latestTurn
  const ended=latest?.turn?.state&&latest.turn.state!=='running'
  for(const id of new Set(ended?[]:page.actionablePromptIds||[])){
    const cached=page.items.find(item=>item.itemId===id)
    const item=cached||await wholeItem(env,sessionId,id)
    if(item.turnScope?.turnItemId&&latest?.itemId&&item.turnScope.turnItemId!==latest.itemId)continue
    if(['approval','question'].includes(item.body?.kind)&&item.body.resolution?.state==='pending'&&
      Number.isSafeInteger(item.revision))prompts.push(item)
  }
  const plan=latest?.itemId&&page.items.findLast(item=>item.body?.kind==='status'&&
    item.body.presentation==='plan-document'&&item.turnScope?.turnItemId===latest.itemId)
  const steps=String(plan?.body?.text||'').split('\n').slice(0,32).flatMap(line=>{
    const match=line.match(/^- \[([x~ ])\] (.+)$/)
    if(!match)return []
    const content=match[2].replace(/^第 \d+ 步，共 \d+ 步(?:（本步已写 \d+ 字）)? · /u,'')
    return [{content,status:({'x':'completed','~':'in_progress',' ':'pending'})[match[1]]}]
  })
  return {scope:scopeKey(scope),epoch:page.epoch,fence:page.fence,working:!ended&&page.working===true,
    turnId:latest?.turn?.turnId,turnItemId:latest?.itemId,userItemId:latest?.turn?.userItemId,
    steps,prompts}
}

// Match the pinned host's structuredAgentSessionPayloadFingerprint format.
function canonical(value){
  if(!value||typeof value!=='object')return JSON.stringify(value??null)
  if(Array.isArray(value))return '['+value.map(canonical).join(',')+']'
  return '{'+Object.keys(value).sort().filter(k=>value[k]!==undefined)
    .map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}'
}
async function envelope(method,sessionId,fields,fence){
  const bytes=new TextEncoder().encode(canonical({method,sessionId,fields}))
  const sum=await crypto.subtle.digest('SHA-256',bytes)
  const payloadFingerprint=Array.from(new Uint8Array(sum),n=>n.toString(16).padStart(2,'0')).join('')
  return {sessionId,clientOperationId:Date.now()+'-'+crypto.randomUUID().replaceAll('-',''),
    expectedRuntimeFence:fence,payloadFingerprint}
}

export function decisionGate(env){
  // A lost receipt must not turn a fresh render into another write.
  const sent=new Set()
  let busy=false
  return async function decide(scope,pressed,action,text='',valid=()=>true){
    if(busy||!pressed||pressed.scope!==scopeKey(scope)||!valid())throw stale()
    const prompt=pressed.prompts[0],stop=action==='stop'
    const token=JSON.stringify([pressed.scope,pressed.epoch,stop?pressed.turnId:prompt?.itemId])
    if(sent.has(token))throw uncertain()
    busy=true
    try{
      const current=await readWork(env,scope)
      if(current.epoch!==pressed.epoch||current.fence!==pressed.fence||!valid())throw stale()
      let method,fingerprint,fields
      if(stop){
        if(!pressed.working||!current.working||!pressed.turnId||pressed.turnId!==current.turnId||
           current.turnItemId!==pressed.turnItemId||pressed.prompts.length||current.prompts.length)throw stale()
        method=fingerprint='agentSession.cancel'
        fields={turnId:pressed.turnId}
      }else{
        const item=current.prompts.find(x=>x.itemId===prompt?.itemId)
        if(!editable(item)||changed(prompt,item))throw stale()
        fields={itemId:prompt.itemId,expectedRevision:prompt.revision}
        fingerprint='agentSession.respondTo:'+item.body.kind
        if(item.body.kind==='approval'){
          if(!['once','deny'].includes(action))throw stale()
          method='agentSession.respondToApproval'
          fields.optionId=action
        }else{
          if(action!=='reply'||!text.trim()||text.length>8000)throw stale()
          method='agentSession.respondToQuestion'
          fields.answers=[{questionId:item.body.freeTextQuestionId,optionIds:[],other:text}]
        }
      }
      const metadata=await envelope(fingerprint,scope.sessionId,fields,pressed.fence)
      await recheck(env,scope)
      if(!valid()||!stop&&expiresAt(prompt)&&Date.now()>=expiresAt(prompt))throw stale()
      sent.add(token)
      let reply
      try{reply=await call(env,method,{envelope:metadata,...fields},15000)}
      catch{throw uncertain()}
      if(reply?.ok===false)throw stale()
      if(reply?.ok!==true)throw uncertain()
      const value=reply.value
      if(stop){
        if(value?.cancelled!==true||value.turnId!==pressed.turnId)throw uncertain()
      }else{
        // Only the matching, newer host receipt may advance the selection.
        // A missing revision would otherwise pass the numeric comparison.
        if(value?.itemId!==prompt.itemId||!Number.isSafeInteger(value.revision)||
          value.revision<=prompt.revision||value.resolution?.state!=='resolved')throw uncertain()
        const matches=fields.answers?
          canonical(value.resolution.answers)===canonical(fields.answers):
          value.resolution.selectedOptionId===fields.optionId
        if(!matches)throw uncertain()
      }
      return value
    }finally{busy=false}
  }
}
