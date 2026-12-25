import {projectLabel,folderLabel,matchesQuery} from './Workspace.js'
import {sceneTitle} from './SceneText.js'
import {approvalInfo,expiresAt} from './TaskRuntime.js'

export const groups={
  pending:['等我确认','clock'],running:['进行中','loader'],attention:['需处理','alert'],
  done:['已完成','checkCircle'],history:['对话记录','message']
}
export const typeNames={team:'分工',automation:'自动化',todo:'待办',task:'执行任务',history:'对话'}
const kinds={read:'读取项目',source:'核对原文',write:'修改文件',export:'生成文稿',team:'分工协作',
  flow:'工作流',resume:'继续工作流',repeat:'重跑步骤',command:'运行命令',permission:'操作确认'}
const local=row=>row&&!row.archived&&!row.isArchived&&!row.archivedAt&&!row.archivedCheckout&&
  !row.memoryOnly&&!row.privateSession&&!row.connectionId&&!row.orcadRetained&&!row.botOwner&&
  (!row.hostId||row.hostId==='local')&&
  (!row.executionHostId||row.executionHostId==='local')
export function catalog(state){
  const seen=new Map()
  function add(id,path,name){
    if(id&&path&&!seen.has(id))seen.set(id,{id,name,path})
  }
  for(const folder of state.folderWorkspaces||[]){
    if(!local(folder))continue
    const id='folder:'+folder.id
    add(id,folder.folderPath,folderLabel(folder.displayName||folder.name||folder.label,folder.folderPath))
  }
  for(const repo of state.repos||[]){
    if(!local(repo))continue
    const discovered=state.worktreesByRepo?.[repo.id]
    if(!discovered?.length&&repo.kind!=='folder'&&repo.path)
      add(repo.id+'::'+repo.path,repo.path,folderLabel(repo.displayName,repo.path))
    for(const tree of discovered||[]){
      if(!local(tree)||!tree.id?.startsWith(repo.id+'::'))continue
      add(tree.id,tree.path,projectLabel(state,tree.id)||
        folderLabel(tree.displayName||repo.displayName,tree.path))
    }
  }
  for(const id of Object.keys(state.unifiedTabsByWorktree||{})){
    if(seen.has(id)||!id.includes('::')||id.startsWith('person:'))continue
    const tree=state.getKnownWorktreeById?.(id)
    if(local(tree)&&state.repos?.some(r=>r.id===tree.repoId&&local(r)))add(id,tree.path,projectLabel(state,id))
  }
  return [...seen.values()]
}
export function admittedTabs(sessions,state){
  const tabs=new Map()
  for(const s of sessions){
    const tab=state.unifiedTabsByWorktree?.[s.workspaceId]?.find(t=>t.worktreeId===s.workspaceId&&
      t.entityId===s.sessionId&&t.contentType==='agent-session'&&t.agentSessionAgent==='studio-local'&&
      t.executionHostId==='local'&&local(t))
    if(tab)tabs.set(s.sessionId,tab)
  }
  return tabs
}
export function liveTargets(sessions,state){
  const tabs=admittedTabs(sessions,state),status=new Set()
  for(const row of state.agentStatusByPaneKey?.values?.()||[]){
    if(['blocked','waiting','working'].includes(row.state))status.add(JSON.stringify([row.worktreeId,row.tabId]))
  }
  return sessions.filter(s=>status.has(JSON.stringify([s.workspaceId,tabs.get(s.sessionId)?.id]))||
    s.jobs?.some(x=>['unverified','pending'].includes(x.status))||s.run?.status==='running')
}

function showPrompt(prompt,now,count){
  const {body}=prompt
  if(body.kind==='question')return ['attention','等你回复','message']
  if(expiresAt(prompt)&&expiresAt(prompt)<=now)return ['attention','请求已过期','clock']
  const info=approvalInfo(body)
  return ['pending',count>1?count+' 项待确认':
    info.kind==='read'?'读取 '+info.files.length+' 项资料':
    info.kind==='write'?'确认写入':'确认操作',
    {read:'fileSearch',write:'fileUp',command:'terminal'}[info.kind]]
}
const stopped={expired:'请求已过期',failed:'未完成',interrupted:'已中断',paused:'已暂停',denied:'已拒绝',stopped:'已停止'}
function stateOf(job,run,live,now){
  const current=live?.prompts[0]
  if(current)return showPrompt(current,now,live.prompts.length)
  const state=run?.status||job.status
  if(state==='completed')return ['done','已完成']
  if(run?.published&&state!=='running')return ['attention','核对导出']
  if(stopped[state])return ['attention',stopped[state]]
  if(job.status==='pending'){
    return ['attention',job.request==='approval'&&now-job.updatedAt>=300000?'请求已过期':'请求待核实']
  }
  if(!live?.working)return ['attention','进度待核实']
  const count=run?.total||live.steps?.length
  const done=run?.done??live.steps?.filter(s=>s.status==='completed').length
  return ['running',count&&done<count?'第 '+(done+1)+' 步，共 '+count+' 步':
    ({source:'正在核对原文',read:'正在读取',write:'正在处理文件',team:'正在协作',export:'正在生成文稿'})[job.kind]||'正在执行']
}
const jobIcons={read:'fileSearch',write:'fileUp',team:'workflow',source:'fileSearch',
  command:'terminal',export:'fileUp',flow:'workflow',resume:'workflow',repeat:'workflow'}
const runStatuses={pending:'等待启动',dispatching:'正在启动',dispatched:'已启动',
  completed:'已完成',skipped_precheck:'检查未通过',skipped_missed:'已错过',skipped_unavailable:'项目不可用',
  skipped_needs_interactive_auth:'需要登录',dispatch_failed:'启动失败'}
function assignmentTitle(text){
  const first=text?.split(/[。，！？；\n]/u,1)[0].trim()
  return first?.length>=5&&first.length<=28?first:text
}
function jobTitle(base,job,count,index){
  const title=base.title
  if(base.renamed)return count>1?title+' · '+(kinds[job.kind]||'任务')+' '+index:title
  if(count>1)return (kinds[job.kind]||'任务')+' · 第 '+index+' 次执行'
  const lookup=title.match(/^\/出处\s+@(?:["“]([^"”]+)["”]|(\S+))\s*(.*)$/)
  if(lookup&&job.kind==='source'){
    const name=(lookup[1]||lookup[2]).split('/').at(-1).replace(/\.[a-z0-9]+$/i,'')
    return (/核对/.test(name)?name:'核对'+name)+(lookup[3]?' · '+lookup[3]:'')
  }
  const command=title.match(/^\/(\S+)\s+(.+)$/)
  if(command&&kinds[job.kind]){
    const short=command[2].split(/[。！？；\n]/u,1)[0].trim()
    return kinds[job.kind]+' · '+(short.length>=3&&short.length<=28?short:command[2])
  }
  return job.kind==='team'?assignmentTitle(title):title
}
function executionRows(s,base,snapshot,now){
  const rows=[],jobs=[...(s.jobs||[])]
  const run=s.run
  // A continuation is part of the same workflow. A later, unrelated chat
  // turn must never be used as proof that an older workflow is still running.
  let lastFlow=jobs.findIndex(job=>job.kind==='flow')
  const owner=run?jobs.findIndex((j,i)=>(j.kind==='resume'&&(lastFlow<0||i<lastFlow))||j.kind==='flow'):-1
  if(run&&owner===-1)jobs.push({id:run.id,kind:'flow',status:run.status,updatedAt:run.updatedAt})
  const liveIds=new Map()
  for(const p of snapshot?.prompts||[]){
    const key=p.turnScope?.turnItemId||snapshot.turnItemId||p.itemId
    if(!liveIds.has(key))liveIds.set(key,[])
    liveIds.get(key).push(p)
    if(!jobs.some(j=>j.id===key))jobs.unshift({id:key,kind:'permission',updatedAt:p.observedAt,
      userItemId:key===snapshot.turnItemId?snapshot.userItemId:null})
  }
  let attached=false
  for(const job of jobs){
    const flow=run&&!attached&&(job===s.jobs?.[owner]||job.id===run.id)?run:null
    if(flow)attached=true
    else if(run&&owner>=0&&lastFlow>=0&&s.jobs.indexOf(job)>owner&&s.jobs.indexOf(job)<=lastFlow&&
      ['flow','resume'].includes(job.kind)&&!liveIds.has(job.id))continue
    const matching=snapshot&&(job.id===snapshot.turnItemId||liveIds.has(job.id))
    const live=matching?{...snapshot,prompts:liveIds.get(job.id)||[],working:!!snapshot.working&&job.id===snapshot.turnItemId}:null
    const [group,progress,icon]=stateOf(job,flow,live,now)
    const type=flow||['team','flow','repeat','resume'].includes(job.kind)?'team':'task'
    rows.push({...base,job,run:flow,group,progress,type,live,
      title:jobTitle(base,job,jobs.length,jobs.length-jobs.indexOf(job)),
      key:base.key+'|'+(flow?'workflow:'+flow.id:'job:'+job.id),
      subject:kinds[job.kind]||'执行任务',icon:icon||jobIcons[job.kind]||'file',
      userItemId:job.userItemId||live?.userItemId,
      updatedAt:Math.max(job.updatedAt||0,flow?.updatedAt||0,live?.prompts[0]?.observedAt||0)||s.updatedAt})
  }
  return rows
}

export function projectRows({projects,sessions,runs,live,tabs=new Map(),plan,profileKey:account,now=Date.now()}){
  const tasks=[],history=[],byChat=new Map(),seen=new Set()
  const byId=new Map(projects.map(p=>[p.id,p]))
  for(const s of sessions){
    const {profileKey,workspaceId,sessionId,updatedAt}=s
    const project=byId.get(workspaceId)
    if(!project)continue
    const tab=tabs.get(sessionId)
    const title=tab?.customLabel?.trim()||sceneTitle(s.title)||'未命名对话'
    const base={profileKey,workspaceId,project,sessionId,updatedAt,title,renamed:!!tab?.customLabel?.trim(),chatTitle:title,key:JSON.stringify([profileKey,workspaceId,sessionId])}
    history.push({...base,group:'history',type:'history',progress:'查看原对话',icon:'message'})
    const items=executionRows(s,base,live.get(sessionId),now)
    byChat.set(sessionId,{base,items})
    tasks.push(...items)
    for(const todo of s.todos||[]){
      tasks.push({...base,key:base.key+'|todo:'+todo.id,title:todo.title,subject:'待办',type:'todo',icon:'list',
        todo,group:todo.done?'done':'attention',progress:todo.done?'已完成':'待办未完成'})
    }
  }
  if(plan?.verified&&plan.profileKey===account&&byId.has(plan.workspaceId)&&
    ['等你确认','待补充','准备分工'].includes(plan.label)){
    const {profileKey,workspaceId,id:sessionId}=plan
    tasks.push({profileKey,workspaceId,project:byId.get(workspaceId),sessionId,
      key:JSON.stringify([profileKey,workspaceId,sessionId,'preview']),plan,type:'team',subject:'任务分工',
      icon:'workflow',updatedAt:plan.updatedAt,title:plan.title&&plan.title.length<=16?plan.title:
        assignmentTitle(plan.intent)||plan.title||'确认分工',chatTitle:plan.intent||plan.title,
      group:({'等你确认':'pending','待补充':'attention','准备分工':'running'})[plan.label],progress:plan.label})
  }
  for(const run of runs){
    const project=byId.get(run.workspaceId)
    if(!project||seen.has(run.id)||!runStatuses[run.status])continue
    seen.add(run.id)
    const chat=byChat.get(run.chatSessionId)
    if(run.chatSessionId&&(!chat||chat.base.workspaceId!==project.id))continue
    const related=chat?.items.find(row=>!row.automation&&run.startedAt&&row.job.startedAt>=run.startedAt&&
      (run.status!=='completed'||row.job.startedAt<=run.updatedAt))
    const done=run.status==='completed',pending=run.waiting==='permission',reply=run.waiting==='question'
    const row=related||{...chat?.base,key:'automation:'+run.id,workspaceId:project.id,project,
      group:done?'done':pending?'pending':reply?'attention':
        ['pending','dispatching','dispatched'].includes(run.status)?'running':'attention',
      progress:pending?'等待授权':reply?'等你回复':runStatuses[run.status],updatedAt:run.updatedAt,icon:'bolt'}
    Object.assign(row,{title:run.title||'自动化运行',type:'automation',subject:'自动化',automation:run})
    if(!related)tasks.push(row)
  }
  return {tasks,history}
}
export function groupRows(rows,{query='',workspace='',type='',ascending=false}={}){
  const picked=rows.filter(row=>(!workspace||row.workspaceId===workspace)&&(!type||row.type===type)&&
    matchesQuery(query,row.title,row.chatTitle,row.project.name,row.progress,row.subject,typeNames[row.type]))
  const order=picked.some(x=>x.group==='pending')?['pending','running','attention','done']:['attention','running','done','history']
  return order.flatMap(key=>{
    const items=picked.filter(r=>r.group===key).sort((a,b)=>(ascending?1:-1)*(a.updatedAt-b.updatedAt)||a.key.localeCompare(b.key))
    return items.length?[{key,rows:items}]:[]
  })
}
export function nextPending(key,queue,available){
  const next=new Set(available)
  const index=queue.indexOf(key)
  return [...queue.slice(index+1),...queue.slice(0,Math.max(0,index)),...available]
    .find(k=>k!==key&&next.has(k))||null
}
