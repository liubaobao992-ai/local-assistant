'use strict'
const fs=require('node:fs')
const {join}=require('node:path')
const {createHash,randomUUID}=require('node:crypto')
const {uuid,read,save,teams,saveTeam,removeTeam,nativeRoster,nativeChats,modes,starter}=require('./library.cjs')
const {drafts}=require('./drafts.cjs')
const {templates}=require('./template-shelf.cjs')
const {bindPending}=require('./history.cjs')
const hash=id=>createHash('sha256').update(id).digest('hex')

// Orca owns the transcript. Tool settings and explicitly stashed drafts stay separate.
function profileAt(home) {
  return read(join(home,'orca-profile-index.json'),{}).activeProfileId||'default'
}
function profileScope(home,legacy){
  const profile=profileAt(home),data=join(home,'LocalAssistant'),base=join(data,hash(profile))
  const previous=join(base,'Workbench')
  return {home,profile,base,teamRevision:join(data,'teams-revision'),
    legacy:fs.existsSync(previous)?previous:['local-default','default'].includes(profile)&&legacy?legacy:previous}
}
function context(home,id,legacy) {
  if(typeof id!=='string'||!uuid.test(id))throw Error('请等待聊天就绪。')
  const scope=profileScope(home,legacy)
  const folder=join(scope.base,'sessions')
  fs.mkdirSync(folder,{recursive:true,mode:0o700})
  return {...scope,id,token:randomUUID(),file:join(folder,id+'.json')}
}
// Native settings can inspect the active profile, never create a chat or issue a command.
async function maintenance(home,legacy,action,data){
  const ctx=profileScope(home,legacy)
  if(action==='status'){
    const workflows=read(join(ctx.base,'workflows.json'),[])
    if(!Array.isArray(workflows))throw Error('工作流记录无法读取。')
    return {teams:teams(ctx).length,workflows:workflows.length}
  }
  if(!['archive','preview'].includes(action))throw Error('不支持的维护操作。')
  const result=await request(ctx,action,data)
  if(profileAt(home)!==ctx.profile)throw Error('配置已切换，请重新打开设置。')
  return result
}
function config(ctx) {
  const current=read(ctx.file,{})
  return {revision:current.revision||0,notes:current.notes||'',tasks:current.tasks||[],
    steps:current.steps||[],instruction:current.instruction||'',quality:current.quality||'',limit:current.limit||4096}
}
// ACP owns these records and revalidates them when the user runs a command.
// Never send workspace paths, attachment metadata or tool inputs to the panel.
function continuity(ctx) {
  const dir=join(ctx.base,'continuity'),file=join(dir,ctx.id+'.json')
  try {
    if(!fs.lstatSync(dir).isDirectory())return null
    const info=fs.lstatSync(file)
    if(!info.isFile()||info.size>8*1024*1024)return null
    const doc=read(file,null)
    if(doc?.version!==1||doc.owner!==ctx.id||!Array.isArray(doc.workspace)||
       typeof doc.cwd!=='string'||!doc.cwd.startsWith('/')||doc.cwd==='/')return null
    const folder=fs.lstatSync(doc.cwd)
    if(!folder.isDirectory()||folder.dev!==doc.workspace[0]||folder.ino!==doc.workspace[1])return null
    const checkpoints=doc.checkpoints.map(row=>{
      const {id,number,createdAt,restoredAt,restoredPaths}=row
      const files=row.files.map(({path,action,bytes})=>{
        if(typeof path!=='string'||!['created','modified'].includes(action)||!Number.isSafeInteger(bytes))throw Error()
        return {path,action,bytes}
      })
      if(typeof id!=='string'||!Number.isSafeInteger(number)||!Number.isFinite(createdAt))throw Error()
      return {id,number,createdAt,files,...(Number.isFinite(restoredAt)?{restoredAt}:{}),
        ...(Array.isArray(restoredPaths)?{restoredPaths:restoredPaths.filter(path=>typeof path==='string')}:{})}
    })
    let workflow=null
    if(doc.workflow) {
      const {id,task,status,updatedAt,steps}=doc.workflow
      if(typeof id!=='string'||typeof task!=='string'||!Number.isFinite(updatedAt)||
         !['running','paused','failed','completed','interrupted'].includes(status))return null
      workflow={id,task,status,updatedAt,published:doc.workflow.published===true,steps:steps.map(({title,output,speaker})=>{
        if(typeof title!=='string')throw Error()
        return {title,...(typeof output==='string'?{output}:{}),...(typeof speaker==='string'?{speaker}:{})}
      })}
    }
    return {workflow,checkpoints}
  } catch { return null }
}
function describe(ctx){
  let draftCount=0
  // A damaged shelf must not disable chat or prevent the user opening other tools.
  try { draftCount=drafts(ctx,{type:'count'}) } catch {}
  return {token:ctx.token,id:ctx.id,profileKey:hash(ctx.profile),settings:config(ctx),teams:teams(ctx),starter,modes,
    draftCount,continuity:continuity(ctx),workflows:read(join(ctx.base,'workflows.json'),[])}
}
function string(value,size=4000) {
  if(typeof value!=='string'||value.length>size)throw Error('内容过长或格式不正确。')
  return value.trim()
}
function change(ctx,data) {
  const current=config(ctx)
  if(data?.revision!==current.revision)throw Error('此聊天已在其他位置更新，请重新打开。')
  const next={...current,revision:current.revision+1}
  switch(data.type){
    case 'memory':next.notes=string(data.notes,5000);break
    case 'behavior':
      next.instruction=string(data.instruction)
      if(![1024,2048,4096,8192,16384].includes(data.limit))throw Error('请核对输出长度。')
      next.limit=data.limit
      next.quality=string(data.quality,320)
      break
    case 'steps':
      if(!Array.isArray(data.steps)||data.steps.length>8)throw Error('工作流最多 8 步。')
      next.steps=data.steps.map(s=>string(s,1200)).filter(Boolean)
      break
    case 'task':{
      const title=string(data.title,360)
      if(!title||current.tasks.length>=60)throw Error('请输入任务，每个聊天最多 60 项。')
      next.tasks=[...current.tasks,{id:randomUUID(),title,done:false}]
      break
    }
    case 'taskBatch':{
      if(!Array.isArray(data.titles)||!data.titles.length||data.titles.length>60)
        throw Error('请勾选 1 至 60 项待办。')
      const key=s=>s.normalize('NFKC').replace(/\s+/gu,' ').trim().toLocaleLowerCase('zh-CN')
      const used=new Set(current.tasks.filter(t=>!t.done).map(t=>key(t.title)))
      const added=[]
      for(const text of data.titles){
        const title=string(text,360)
        if(!title||/[\p{Cc}\p{Bidi_Control}]/u.test(title))throw Error('每条待办需为 1 到 360 个字符的单行文字。')
        if(used.has(key(title)))continue
        used.add(key(title))
        added.push({id:randomUUID(),title,done:false})
      }
      if(!added.length)throw Error('选中的内容都在未完成待办中。')
      if(current.tasks.length+added.length>60)
        throw Error('此聊天还可添加 '+(60-current.tasks.length)+' 项。请减少勾选或先移除旧待办。')
      next.tasks=[...current.tasks,...added]
      break
    }
    case 'undoBatch':{
      // A renderer can only undo its most recent complete import. Intervening
      // changes, including a checkmark from another window, invalidate undo.
      const batch=ctx.lastTaskBatch
      if(!batch||batch.revision!==current.revision||
          !batch.ids.every(id=>current.tasks.some(t=>t.id===id&&!t.done)))
        throw Error('待办已有变化，无法整批撤销。请逐项核对。')
      next.tasks=current.tasks.filter(t=>!batch.ids.includes(t.id))
      break
    }
    case 'toggle':case 'remove':
      if(!current.tasks.some(t=>t.id===data.id))throw Error('没有找到这项任务。')
      next.tasks=data.type==='remove'?current.tasks.filter(t=>t.id!==data.id):
        current.tasks.map(t=>t.id===data.id?{...t,done:!t.done}:t)
      break
    default:throw Error('无法识别的设置。')
  }
  save(ctx.file,next)
  if(data.type==='taskBatch'||data.type==='task')bindPending(ctx)
  ctx.lastTaskBatch=data.type==='taskBatch'?{
    revision:next.revision,ids:next.tasks.slice(current.tasks.length).map(t=>t.id)
  }:null
  return next
}
async function previous(ctx) {
  const list=await nativeChats(ctx.legacy)
  // Old side-panel chats are a read-only migration source. Nothing is written to them.
  const folder=join(ctx.base,'chats')
  if(fs.existsSync(folder))for(const name of fs.readdirSync(folder)){
    if(!/^[a-f0-9]{64}$/.test(name))continue
    const file=join(folder,name,'turns.json')
    if(!fs.existsSync(file)||!fs.lstatSync(file).isFile()||fs.statSync(file).size>64*1024*1024)continue
    const rows=read(file,[])
    if(!Array.isArray(rows))continue
    const groups=new Map()
    for(const r of rows){
      if(!uuid.test(r?.thread)||typeof r.q!=='string'||typeof r.a!=='string'||!r.a)continue
      if(!groups.has(r.thread))groups.set(r.thread,[])
      groups.get(r.thread).push({q:r.q,a:r.a,time:r.time})
    }
    for(const [id,rows] of groups){
      list.push({id,title:rows[0].q.slice(0,64),time:rows.at(-1).time,folder:'旧面板',
        count:rows.length,version:hash(id+JSON.stringify(rows)),rows})
    }
  }
  return list.sort((a,b)=>b.time-a.time)
}
async function request(ctx,action,data){
  if(profileAt(ctx.home)!==ctx.profile)throw Error('用户配置已切换，请重新打开聊天。')
  if(action==='get')return describe(ctx)
  if(action==='drafts'){
    const items=drafts(ctx,data)
    if(data?.type==='save')bindPending(ctx)
    return items
  }
  if(action==='templates')return templates(ctx,data)
  if(action==='verify')return ctx.id
  if(action==='change')return change(ctx,data)
  if(action==='workflow'){
    const file=join(ctx.base,'workflows.json'),all=read(file,[])
    if(data.remove){
      if(!uuid.test(data.remove)||!all.some(w=>w.id===data.remove))throw Error('模板已更新，请重新选择。')
      save(file,all.filter(w=>w.id!==data.remove))
    }else{
      const name=string(data.name,40)
      if(!name||all.some(w=>w.name===name))throw Error('请填写未使用的模板名称。')
      if(!Array.isArray(data.steps)||data.steps.length>8||!data.steps.length)throw Error('模板需要 1 至 8 个步骤。')
      const steps=data.steps.map(s=>string(s,1200))
      if(!steps.every(Boolean)||steps.join('\n').length>4000)throw Error('请检查步骤内容和长度。')
      save(file,[{id:randomUUID(),name,steps},...all])
    }
    return describe(ctx)
  }
  if(action==='saveTeam')return saveTeam(ctx,data)
  if(action==='removeTeam')return removeTeam(ctx,data)
  if(action==='roster')return nativeRoster(ctx.legacy)
  if(action==='archive')return (await previous(ctx)).map(({id,title,count,folder,version})=>({id,title,count,folder,version}))
  if(action==='preview'){
    const item=(await previous(ctx)).find(x=>x.id===data.id&&x.version===data.version)
    if(!item)throw Error('原会话已变更，请重新选择。')
    return item.rows.slice(-24).map(({q,a})=>({q,a}))
  }
  throw Error('未知聊天操作。')
}
module.exports={context,describe,request,config,profileAt,maintenance}
