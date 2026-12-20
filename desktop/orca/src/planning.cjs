'use strict'
const {execFile}=require('node:child_process')
const {join,isAbsolute,resolve,relative,sep}=require('node:path')
const {createHash,randomBytes}=require('node:crypto')
const fs=require('node:fs')
const {uuid,read,save}=require('./library.cjs')

const invalid='分工格式不正确，请重试或直接回答。'
function keysAre(value,keys){
  return !!value&&typeof value==='object'&&!Array.isArray(value)&&
    Object.keys(value).length===keys.length&&keys.every(k=>Object.hasOwn(value,k))
}
// Apply the same display rules as the isolated suggestion worker. Text
// validation is independent of the actual file/command consent checks.
const unsafe=new RegExp(Object.values(require('./plan-text-rules.json')).join('|'),'iu')
function line(value,limit){
  if(typeof value!=='string'||!value.trim()||value.length>limit||unsafe.test(value.normalize('NFKC')))
    throw Error('请用单行文字说明分工，去掉链接、路径、命令和授权声明。')
  return value.trim()
}
function modelFor(value){
  if(typeof value!=='string'||!value||value.length>252||/[\s()\p{Cc}]|^(?:team-|read-|studio-team)|cloud|remote/iu.test(value))
    throw Error('请先选择当前聊天可用的本机模型。')
  return value
}
function stepsFor(rows){
  if(!Array.isArray(rows)||rows.length<2||rows.length>4)throw Error('请安排 2 到 4 个步骤。')
  const seen=new Set()
  return rows.map(row=>{
    if(!keysAre(row,['name','role']))throw Error(invalid)
    const name=line(row.name,24),key=name.normalize('NFKC').toLowerCase()
    if(!/^[\p{L}\p{N}_·（）() -]+$/u.test(name)||seen.has(key))throw Error('请为每步填写不同的角色名。')
    seen.add(key)
    return {name,role:line(row.role,240)}
  })
}
function checked(value){
  for(const key of ['question','single'])if(keysAre(value,[key]))return {[key]:line(value[key],180)}
  if(!keysAre(value,['outcome','reason','steps']))throw Error(invalid)
  return {outcome:line(value.outcome,180),reason:line(value.reason,200),steps:stepsFor(value.steps)}
}
function stopPlan(ctx,id){
  const task=ctx.planning
  if(!task||id!==undefined&&id!==task.id)return
  ctx.planning=null
  task.child.kill()
}
function modelEnv(ctx){
  const env={PATH:'/usr/bin:/bin',LANG:'en_US.UTF-8'}
  if(process.env.STUDIO_SUSHI_PORT!==undefined)env.STUDIO_SUSHI_PORT=process.env.STUDIO_SUSHI_PORT
  else if(ctx?.memory)Object.assign(env,ctx.memory.transport(ctx))
  return env
}
async function propose(ctx,engine,data,valid,launch=execFile){
  if(ctx.planning)throw Error('正在准备分工，请稍候。')
  const {text,model,requestId}=data||{}
  if(typeof text!=='string'||!text.trim()||text.length>12000||!uuid.test(requestId))
    throw Error('请先写下需求，最多 12000 字。长材料可以另加附件。')
  modelFor(model)
  return new Promise((resolve,reject)=>{
    const child=launch('/usr/bin/python3',['-I','-B',join(engine,'studio_planning.py')],{
      cwd:engine,timeout:180000,maxBuffer:128*1024,encoding:'utf8',
      env:modelEnv(ctx)
    },(error,out)=>{
      if(ctx.planning?.child!==child)return reject(Error('已取消本次建议。'))
      ctx.planning=null
      try{
        if(!valid())throw Error('聊天已切换，请回到原对话重新准备分工。')
        if(error?.killed)throw Error('准备分工超时，尚未开始协作。可以重试或直接回答。')
        let reply
        try{reply=JSON.parse(out)}catch{}
        if(reply?.error==='memory')throw Error('本机模型加载时内存不足。可以用原分工，或等其他任务结束后再试。')
        if(reply?.error==='format')throw Error(invalid)
        if(error||!reply?.proposal)throw Error('暂时无法连接本机模型，尚未开始协作。')
        const resolved=modelFor(reply.resolved)
        if(model!=='auto'&&resolved!==model)throw Error('本机模型已变化，请重新准备分工。')
        resolve({...checked(reply.proposal),resolved})
      }catch(problem){reject(problem)}
    })
    ctx.planning={id:requestId,child}
    child.stdin.on('error',()=>{})
    child.stdin.end(JSON.stringify({text,model}))
  })
}
// The user message remains verbatim. A reserved, valid native operation ID
// links this one send to its approval, without a command in the transcript.
// A restart, a different process, or a missing receipt must fail closed.
const turnId=/^\d{13}-57ad10c0ffee[0-9a-f]{20}$/
const lifetime=60000
// Locks are per conversation, not per renderer. A pending native delivery
// survives a pane switch, but never an explicit cancellation or app exit.
const activeTurns=new Map()
function admitPlan(ctx,id){
  if(ctx.confirmation?.id===id)ctx.confirmation.admitted=true
}
function detachPlan(ctx){
  if(!ctx.confirmation?.admitted)revokePlan(ctx)
}
function clearPlans(){
  for(const {owner,id} of activeTurns.values())revokePlan(owner,id)
}
function revokePlan(ctx,id){
  const turn=ctx.confirmation
  if(!turn||id!==undefined&&turn.id!==id)return
  if(activeTurns.get(turn.scope)?.id===turn.id)activeTurns.delete(turn.scope)
  ctx.confirmation=null
  clearTimeout(turn.timer)
  try{fs.unlinkSync(turn.file)}catch{/* Either claimed by ACP or already expired. */}
}
// Large pastes are managed by NativeChat outside the project. Bind only
// the metadata here. The provider checks the chat's claim and asks to read.
function pasteMetadata(store,target){
  const [upload,name,...extra]=relative(store,target).split(sep)
  const match=/^orca-paste-\d{13}-(.+)\.txt$/u.exec(name||'')
  if(extra.length||!uuid.test(upload)||!match||!uuid.test(match[1]))throw Error()
  for(const folder of [store,join(store,upload)]){
    if(!fs.lstatSync(folder).isDirectory())throw Error()
  }
  const stat=fs.lstatSync(target,{bigint:true})
  if(!stat.isFile()||stat.nlink!==1n||stat.uid!==BigInt(process.getuid())||stat.size<=0n)throw Error()
  return stat
}
function referenceIdentities(root,references=[],home){
  if(!Array.isArray(references)||references.length>20)throw Error('一次最多选择 20 个附件。')
  if(!references.length)return []
  const base=fs.realpathSync.native(root),files=new Set()
  const store=home&&join(home,'agent-session-attachments')
  let pasteBytes=0n
  function inside(path){
    const rel=relative(base,path)
    return !!rel&&!isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+sep)
  }
  for(const token of references){
    let matched=false
    if(typeof token==='string'&&token.length<=8192){
      const trimmed=token.replace(/[.,;:!?)\]}\x60"'*]+$/u,'')
      for(const path of new Set([token,trimmed])){
        const target=resolve(base,path)
        const paste=store&&target.startsWith(store+sep)
        if(!paste&&!inside(target))continue
        try{
          const real=fs.realpathSync.native(target)
          if(paste?(target!==path||real!==target):(!inside(real)||store&&real.startsWith(store+sep)))continue
          const stat=paste?pasteMetadata(store,target):fs.statSync(real,{bigint:true})
          if(paste)pasteBytes+=stat.size
          if(!stat.isFile()||stat.size>20n*1024n*1024n)continue
          // Only metadata, without opening the file. The provider separately
          // requests read access to exactly these links.
          files.add(createHash('sha256').update([real.normalize('NFC'),stat.dev,stat.ino,stat.size,stat.mtimeNs].join('\0')).digest('hex'))
          matched=true
          break
        }catch{/* Native file mentions may be followed by sentence punctuation. */}
      }
    }
    if(pasteBytes>256000n)throw Error('粘贴的文本合计超过 256 KB，请分开发送。')
    if(!matched&&store&&typeof token==='string'&&token.startsWith(store+sep))
      throw Error('粘贴的文本已变化，请重新粘贴后再发送。')
    if(!matched)throw Error('有附件无法关联。请用 @ 重新选择项目内不超过 20 MB 的文件，文件名后留空格。')
  }
  return [...files].sort()
}
function confirmPlan(ctx,data){
  const {text,workspace,steps,requirement=''}=data||{}
  const model=modelFor(data?.model),resolved=modelFor(data?.resolved)
  if(model!=='auto'&&model!==resolved)throw Error('模型已切换，请重新准备分工。')
  if(typeof text!=='string'||!text.trim()||text.length>256000||/^\s*[\/／]/u.test(text)||
    typeof workspace!=='string'||!uuid.test(ctx.id))throw Error('需求已变化，请重新准备分工。')
  const sep=workspace.indexOf('::'),root=workspace.slice(sep+2)
  if(sep<1||!isAbsolute(root)||root==='/')throw Error('项目已变化，请回到原聊天。')
  const folder=fs.statSync(root)
  if(!folder.isDirectory())throw Error('请先打开当前项目目录。')
  const scope=join(ctx.base,ctx.id),prior=activeTurns.get(scope)
  const draftAt=Number.isSafeInteger(data.draftAt)&&data.draftAt>0?data.draftAt:null
  const digest=createHash('sha256').update(text.trim()).digest('hex')
  if(prior){
    if(fs.existsSync(prior.file)||(prior.digest===digest&&draftAt!==null&&draftAt===prior.draftAt))
      throw Error('本次分工已提交，请勿重复确认。')
    revokePlan(prior.owner,prior.id)
  }
  const files=referenceIdentities(root,data.references,ctx.home)
  const at=Date.now(),id=at+'-57ad10c0ffee'+randomBytes(10).toString('hex')
  const receipt={version:1,id,chat:ctx.id,model,resolved,pid:process.pid,at,workspace:[folder.dev,folder.ino],
    digest,files,steps:stepsFor(steps),
    requirement:requirement===''?'':line(requirement,500)}
  const dir=join(ctx.base,'one-turn'),file=join(dir,id+'.json')
  fs.mkdirSync(dir,{recursive:true,mode:0o700})
  if(!fs.lstatSync(dir).isDirectory())throw Error('无法核对分工，请重新打开本机聊天。')
  for(const name of fs.readdirSync(dir)){
    if(name.endsWith('.json')&&turnId.test(name.slice(0,-5))&&Number(name.slice(0,13))<at-lifetime){
      try{fs.unlinkSync(join(dir,name))}catch{}
    }
  }
  fs.writeFileSync(file,JSON.stringify(receipt),{flag:'wx',mode:0o600})
  const timer=setTimeout(()=>revokePlan(ctx,id),lifetime)
  timer.unref?.()
  ctx.confirmation={id,file,timer,scope,admitted:false}
  activeTurns.set(scope,{id,file,owner:ctx,draftAt,digest})
  return id
}
function planLibrary(ctx,data){
  const file=join(ctx.base,'saved-roles.json')
  const raw=read(file,[])
  if(!Array.isArray(raw)||raw.length>60)throw Error('暂时无法读取已保存的分工。')
  let rows=raw.map(row=>{
    if(!keysAre(row,['id','title','steps'])||!uuid.test(row.id))throw Error('请核对已保存的分工。')
    return {id:row.id,title:line(row.title,48),steps:stepsFor(row.steps)}
  })
  if(data?.type==='list')return rows
  if(data?.type==='save'&&keysAre(data,['type','title','steps'])){
    const title=line(data.title,48),steps=stepsFor(data.steps)
    if(rows.some(row=>row.title===title))throw Error('已有同名分工，请换个名字。')
    if(rows.length>=60)throw Error('最多保存 60 份分工，先移除不再用的分工。')
    rows.unshift({id:require('node:crypto').randomUUID(),title,steps})
  }else if(data?.type==='delete'&&uuid.test(data.id)&&rows.some(r=>r.id===data.id)){
    rows=rows.filter(row=>row.id!==data.id)
  }else throw Error('只可保存分工名称、角色和职责。')
  save(file,rows)
  return rows
}
module.exports={modelEnv,propose,stopPlan,stepsFor,confirmPlan,admitPlan,detachPlan,clearPlans,revokePlan,planLibrary}
