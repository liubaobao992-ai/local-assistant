import {instantPlan} from './InstantPlan.js'
import {classifyTask,dedicatedRequest} from './TaskIntent.js'

// Match the exact structured transport handed to this local composer. A
// split pane for the same session must never receive its neighbour's draft.
const handlers=new WeakMap()
export function bindStudioSend(transport,handler){
  handlers.set(transport,handler)
  return ()=>{if(handlers.get(transport)===handler)handlers.delete(transport)}
}
export function studioBeforeSend(transport,draft){
  return handlers.get(transport)?.(draft)??null
}
export function studioCanAsk(transport){
  return handlers.has(transport)
}
const describe=e=>String(e?.message||e).replace(/^Error invoking remote method .*?: Error: /,'')
const directId=()=>Date.now()+'-57ad10d1ec70'+crypto.randomUUID().replaceAll('-','').slice(-20)
function sameAssistant({harnessSwitch:sw}){
  // The default native target is {agent:'studio-local'} even on a new chat.
  return !sw||(!sw.pendingSwitch&&!sw.queuedSwitch&&!sw.switching&&
    [sw.activeAgent,sw.selectedAgent,sw.targetSelection?.agent].every(a=>a==null||a==='studio-local'))
}
// Project view leaves normal sends alone. Only its explicit single-turn
// preview or an open proposal may use the gate in that view.
const canSuggest=(info,opted=false)=>info.active&&(info.simple||opted&&info.workspaceManual)&&!info.busy&&sameAssistant(info.transport)&&!info.model?.startsWith('team-')&&
  info.model!=='studio-team'&&!info.model?.startsWith('read-')&&!!info.ctx?.token
const canceled=()=>Promise.resolve(null)
function snapshot(info){
  const editor=info.composerRef.current
  const value=editor?.studioDraft?.()
  if(!value?.input||!value.record||value.sessionId!==info.ctx?.id||value.workspace!==info.transport.worktreeId||
     value.goal||value.pending||value.record.targetSelection||value.input.value!==value.record.text)return null
  return {text:value.record.text,record:value.record,images:!!(value.images||value.record.images?.length),
    staged:value.staged,reply:value.reply,
    key:JSON.stringify([value.workspace,value.record.text,value.record.document,value.record.pastedTextFiles,
      value.record.images,value.record.owner,value.reply,value.replyId,value.staged,value.images])}
}
// Ask about the user's words only. Pasted blocks, quotes and file paths stay
// owned by Orca. A file token is not consent to read its contents.
function intentFor(record){
  // Match nativeChatTextAttachmentParts and formatNativeChatFileReference.
  // Only the submit path receives the filenames, never the model proposing roles.
  const paths=new Set()
  const intent=record.text.replace(/\[[^\]\n]*\]\(orca-(?:paste|image):[^)]*\)/gu,' ')
    .replace(/@"(?:\\"|[^"])*"|@'[^']*'|@[^\s]+/gu,(token,offset,source)=>{
      if(offset>0&&/[\w.+-]/u.test(source[offset-1])&&/^@[\w.-]+\.\w+/u.test(token))return token
      const name=token[1]==='"'?token.slice(2,-1).replace(/\\"/gu,'"'):
        token[1]==="'"?token.slice(2,-1):token.slice(1)
      paths.add(name)
      return ' '
    }).trim()
  for(const [id,file] of Object.entries(record.pastedTextFiles||{})){
    if(record.text.includes('(orca-paste:'+id+')'))paths.add(file)
  }
  return {intent,references:[...paths]}
}
// Explain the next click when typing pauses. Keep only the route and role
// labels. This never schedules a send, a file read or an IPC.
const other=Object.freeze({kind:'other'}),empty=Object.freeze({kind:'empty'})
export function nextSend(state,sessionId,mode){
  const value=state?.input?.value,record=state?.record
  if(typeof value!=='string'||value.length>4096||value!==record?.text||state.sessionId!==sessionId||
     state.goal||state.pending||state.images||state.reply||state.staged||record.targetSelection||
     record.images?.length||Object.keys(record.pastedTextFiles||{}).length)return other
  const text=value.trim()
  if(!text)return empty
  if(dedicatedRequest(text)||/\]\((?:orca-paste|orca-image|bot|bot-chat):/iu.test(text))return other
  const {intent,references}=intentFor(record)
  if(references.length)return other
  const route=classifyTask(intent,{mode})
  if(route.kind==='clarify')return {kind:route.kind,detail:route.question}
  if(route.kind!=='suggest')return route
  const {steps}=instantPlan(intent)
  return {kind:'suggest',count:steps.length,detail:steps.map(step=>step.name).join(' → ')}
}

export function createGate(current,render){
  let pending=null,next=null,view=null
  function show(value){view=value;render(value)}
  function focus(){requestAnimationFrame(()=>{if(current()?.active)current().composerRef.current?.focus({caretAtEnd:true})})}
  function matches(item){
    if(!item||item!==pending)return false
    try{
      const now=current()
      now.verifyChat()
      return canSuggest(now,item.manual)&&now.simple===item.simple&&now.ctx.token===item.token&&now.model===item.model&&
        now.transport.sessionId===item.session&&now.transport.worktreeId===item.workspace&&
        !now.composerRef.current?.isComposing?.()&&snapshot(now)?.key===item.key
    }catch{return false}
  }
  function quiet(item,action,data){
    try{Promise.resolve(item.call(action,data)).catch(()=>{})}catch{}
  }
  function stopGeneration(item){
    if(!item?.request)return
    quiet(item,'cancelPlan',{requestId:item.request})
    item.request=null
  }
  function cancel(restore=true,unmount=false){
    const item=pending
    next=null
    pending=null
    if(item){
      stopGeneration(item)
      if(item.receipt&&!item.handed)quiet(item,'revokePlan',{id:item.receipt})
      clearTimeout(item.timer)
      item.resolve(null)
    }
    if(!unmount)show(null)
    if(restore)focus()
  }
  function check(){
    if(pending&&!pending.handed&&!matches(pending)){
      const now=current()
      cancel(false)
      if(now.active&&now.simple&&!now.busy)now.notice('需求、材料或模型已变更。请重新发送以核对分工。')
    }
    if(next&&(!canSuggest(current(),true)||current().ctx?.token!==next.token||current().simple!==next.simple))cancel(false)
  }
  function patch(change){
    if(!view)return
    const adjusted=view.adjusted||view.phase==='ready'&&('steps' in change||'requirement' in change)
    show({...view,...change,adjusted})
  }
  async function useSaved(item,retry=false){
    if(!matches(item))return check()
    let resolved=item.model&&item.model!=='auto'?item.model:current().automatic
    if(!resolved&&retry){
      show({phase:'planning',checking:true})
      try{resolved=await current().refreshModel?.()}catch{}
      if(!matches(item))return check()
    }
    if(!resolved)return show({phase:'error',error:'请先连接本机模型，再使用已保存的分工。'})
    show({phase:'ready',outcome:item.preset.title,reason:'沿用保存的职责，按本次需求重新完成。',resolved,
      preset:true,steps:item.preset.steps,requirement:'',editing:false,files:item.files})
  }
  // A visible preview never waits on the model. Only an explicit refinement
  // may replace it. Keep the original until a new plan is actually accepted.
  function preview(item){
    const resolved=item.model&&item.model!=='auto'?item.model:current().automatic
    item.initial={phase:'ready',...instantPlan(item.intent),resolved,instant:true,
      editing:false,files:item.files,requirement:'',canRefine:item.intent.length<=12000}
    show(item.initial)
  }
  function restore(){
    const item=pending
    if(!item?.initial||item.locked||item.handed||!matches(item))return
    stopGeneration(item)
    show(item.initial)
  }
  async function reconnect(){
    const item=pending
    if(!matches(item)||item.locked||view?.phase!=='ready'||view.resolved)return
    item.locked=true
    patch({checking:true,error:''})
    let resolved
    try{resolved=await current().refreshModel?.()}catch{}
    if(item!==pending)return
    item.locked=false
    if(!matches(item))return check()
    if(resolved)item.initial={...item.initial,resolved}
    patch({checking:false,resolved,error:resolved?'':'尚未连接本机模型。可以继续调整分工，稍后再执行。'})
  }
  async function generate(item){
    if(!matches(item))return check()
    if(item.locked||item.handed||item.request||view?.editing||view?.adjusted||!item.initial?.canRefine)return
    stopGeneration(item)
    const requestId=crypto.randomUUID()
    item.request=requestId
    show({phase:'planning',refining:true,started:Date.now()})
    try{
      const result=await item.call('plan',{text:item.intent,model:item.model||'auto',requestId})
      if(item!==pending||item.request!==requestId)return
      if(!matches(item))return check()
      if(item.initial.resolved&&item.initial.resolved!==result.resolved)
        throw Error('本机模型已变化。取消后重新提交需求即可查看新分工。')
      if(result.question)show({phase:'clarify',refined:true,question:result.question})
      else if(result.single)show({phase:'single',refined:true,question:result.single})
      else show({phase:'ready',...result,refined:true,requirement:'',editing:false,files:item.files})
    }catch(error){
      if(item===pending&&item.request===requestId)show({phase:'error',refined:true,error:describe(error)})
    }finally{
      if(item.request===requestId)item.request=null
    }
  }
  function handoff(item,id){
    clearTimeout(item.timer)
    item.handed=true
    show({phase:'sending'})
    let finished=false
    item.resolve({
      id,
      valid:()=>{
        if(finished||!matches(item))return false
        if(item.receipt)quiet(item,'admitPlan',{id})
        return true
      },
      settled(accepted){
        if(finished)return
        finished=true
        if(!accepted&&item.receipt)quiet(item,'revokePlan',{id})
        if(item!==pending)return
        pending=null
        show(null)
        if(!accepted&&current().active)current().notice('没有发出本次请求，原需求仍在输入框里。')
      }
    })
  }
  async function submit(direct=false){
    const item=pending
    if(!item||item.handed||item.locked)return
    if(!matches(item))return check()
    if(!direct&&(view.phase!=='ready'||!view.resolved))return
    item.locked=true
    stopGeneration(item)
    if(direct||view.steps.length===1)return handoff(item,directId())
    patch({submitting:true,error:''})
    try{
      const id=await item.call('confirmPlan',{text:item.text,model:item.model||'auto',resolved:view.resolved,
        workspace:item.workspace,steps:view.steps,requirement:view.requirement.trim(),
        references:item.references,draftAt:item.draftAt})
      if(!matches(item)){
        quiet(item,'revokePlan',{id})
        return check()
      }
      if(!/^\d{13}-57ad10c0ffee[0-9a-f]{20}$/.test(id))throw Error('未能核对分工，请重试。')
      item.receipt=id
      handoff(item,id)
    }catch(error){
      item.locked=false
      if(item===pending){
        const message=describe(error)
        const sourceError=/附件|文件|项目已变化|模型已切换/.test(message)
        patch({submitting:false,editing:!sourceError,sourceError,error:message})
      }
    }
  }
  function before({text,raw,images,reply}){
    if(pending)return canceled()
    const info=current()
    if(!canSuggest(info,!!next))return next?canceled():null
    const active=next
    if(active&&(active.token!==info.ctx.token||active.simple!==info.simple)){
      cancel(false)
      return canceled()
    }
    if(active){next=null;show(null)}
    if(info.composerRef.current?.isComposing?.())return canceled()
    const snap=snapshot(info)
    if(!snap||snap.text!==raw){
      if(!active)return null
      info.notice('请等输入和材料就绪，再点「帮我分工」。')
      return canceled()
    }
    if(!raw.trim()||dedicatedRequest(raw.trim())||snap.images||images||snap.staged||
        /\]\((?:bot|bot-chat):/iu.test(text)){
      if(!active)return null
      info.notice('请在普通文字对话中分工。命令、切换助手和图片仍可按原方式发送。')
      return canceled()
    }
    const {intent,references}=intentFor(snap.record)
    const files=references.length>0
    const item={text,intent,manual:!!active,simple:info.simple,key:snap.key,model:info.model,workspace:info.transport.worktreeId,files,
      references,draftAt:snap.record.savedAt,call:info.call,session:info.ctx.id,token:info.ctx.token}
    const route=classifyTask(intent,{manual:!!active,mode:info.mode,hasFiles:files,
      hasContext:!!reply||snap.reply||info.messages.some(m=>m.role==='assistant')})
    if(route.kind==='direct'&&!active&&info.mode!=='direct')return null
    const answer=new Promise(resolve=>{item.resolve=resolve})
    pending=item
    item.timer=setTimeout(()=>{
      if(item===pending&&!item.handed){
        cancel(false)
        current().notice('分工等待时间已到，原需求仍在输入框里。')
      }
    },15*60*1000)
    if(!active&&info.mode==='direct')handoff(item,directId())
    else if(!intent||route.kind==='clarify')show({phase:'clarify',question:route.question||'希望怎样处理这些材料？'})
    else if(active?.preset){
      item.preset=active.preset
      void useSaved(item)
    }else if(route.kind==='direct'){
      show({phase:'single',question:'这项操作有专用入口。可以返回编辑，或直接发送原文。'})
    }else preview(item)
    return answer
  }
  function manual(preset){
    if(pending)return
    const info=current(),editor=info.composerRef.current
    if(!canSuggest(info,true))return info.notice('请在空闲的本机单聊里使用分工。')
    if(editor?.isComposing?.())return info.notice('请先完成输入法选字。')
    const snap=snapshot(info)
    if(!snap)return info.notice('请先等输入框就绪。')
    if(dedicatedRequest(snap.text.trim()))return info.notice('当前是专用命令。用普通文字写下需求，就可以帮你分工。')
    next={token:info.ctx.token,preset,simple:info.simple}
    if(!snap.text.trim()){
      show({phase:'armed',preset:preset?.title})
      return focus()
    }
    if(!editor.studioSubmit?.()||next){
      next=null
      show(null)
      info.notice('请等当前输入和材料就绪，再点「帮我分工」。')
    }
  }
  // Read only the active, gate-validated task description. File tokens and
  // pasted blocks remain in the originating editor.
  const previewIntent=()=>pending&&!pending.handed&&matches(pending)?pending.intent:''
  return {before,manual,cancel,submit,check,patch,restore,reconnect,previewIntent,refine:()=>generate(pending),retry:()=>pending?.preset?useSaved(pending,true):generate(pending),
    show:value=>{if(!pending){next=null;show(value)}},focus}
}
