'use strict'
const {test,before}=require('node:test')
const assert=require('node:assert/strict')
let catalog,projectRows,groupRows,nextPending,liveTargets
before(async()=>{
  ({catalog,projectRows,groupRows,nextPending,liveTargets}=await import('../src/TaskBoard.js'))
})
const a={id:'folder:x',name:'办公',path:'/A'},b={id:'folder:y',name:'设计',path:'/B'}
const profileKey='account'
const session=(project,id,add={})=>({project,workspaceId:project.id,sessionId:id,title:'同名任务',updatedAt:50,profileKey,todos:[],jobs:[],...add})
const chat=session(a,'chat')
const waiting=session(b,'busy',{jobs:[{id:'t1',kind:'read',status:'pending',updatedAt:50,request:'approval'}]})
function work(id='t1',type='approval',now=1000){
  return {working:true,turnItemId:id,turnId:'tx',prompts:[{itemId:'q1',observedAt:now,turnScope:{turnItemId:id},
    body:{kind:type,title:'本轮只读以下项目附件？\n路径/文件.md'}}]}
}
function rows(sessions,live={},extras={}){
  return projectRows({projects:[a,b],sessions,live:new Map(Object.entries(live)),runs:[],now:10000,...extras})
}

test('Identically named projects remain separate, including the personal folder, excluding remote or archived scopes',()=>{
  const state={repos:[{id:'repo',displayName:'本机',path:'/path'}],folderWorkspaces:[
    {id:'a',folderPath:'/a',displayName:'~'},{id:'b',folderPath:'/b',displayName:'同名'},
    {id:'c',folderPath:'/c',displayName:'同名'},{id:'bad',executionHostId:'ssh:1'},
    {id:'gone',isArchived:true},{id:'p',privateSession:true}],
    worktreesByRepo:{repo:[{id:'repo::/path',path:'/path',isMainWorktree:true},
      {id:'repo::/old',path:'/old',isArchived:true}]},getKnownWorktreeById:()=>null}
  const data=catalog(state)
  assert.deepEqual(data.map(x=>x.id).sort(),['folder:a','folder:b','folder:c','repo::/path'])
  assert.equal(data.find(x=>x.id==='folder:a').name,'个人目录')
})

test('Ordinary chat stays in history. A live file request with no tasks, drafts, or workflow becomes visible',()=>{
  const list=rows([chat])
  assert.equal(list.tasks.length,0)
  assert.equal(list.history.length,1)
  assert.equal(rows([chat],{chat:{working:true,prompts:[]}}).tasks.length,0)
  const [ask]=rows([chat],{chat:work()}).tasks
  assert.equal(ask.group,'pending')
  assert.equal(ask.progress,'读取 1 项资料')
  assert.equal(ask.project.id,a.id)
  assert.equal(rows([chat],{chat:work('t1','question')}).tasks[0].group,'attention')
  assert.equal(rows([waiting],{busy:work()},{now:302000}).tasks[0].progress,'请求已过期')
})

test('A paused, published or completed workflow cannot be replaced by a newer turn in the same chat',()=>{
  for(const [status,published,progress] of [['paused',false,'已暂停'],['failed',true,'核对导出'],['completed',false,'已完成']]){
    const run={id:'flow',total:2,done:1,status,published,updatedAt:70}
    const data=rows([{...waiting,run}],{busy:work()})
    assert.equal(data.tasks.length,2)
    assert.equal(data.tasks.find(x=>x.run).progress,progress)
    assert.equal(data.tasks.find(x=>!x.run).group,'pending')
  }
  const run={id:'old',status:'running',done:0,total:2,updatedAt:1}
  assert.equal(rows([{...chat,run}]).tasks[0].progress,'进度待核实')
})

test('Resume and workflow describe the same execution. An unrelated turn and a checklist item keep their identities',()=>{
  const data=rows([{...chat,run:{id:'flow',total:3,done:1,status:'running',updatedAt:50},
    jobs:[{id:'t1',kind:'resume',status:'unverified'},{id:'t2',kind:'flow',status:'completed'},{id:'t3',kind:'team',status:'completed'}],
    todos:[{title:'待办',id:'one',done:false}]}],{chat:{working:true,turnItemId:'t1',prompts:[]}})
  assert.equal(data.tasks.length,3)
  assert.equal(data.tasks.find(x=>x.run).progress,'第 2 步，共 3 步')
  assert.equal(data.tasks.filter(x=>x.group==='done').length,1)
  assert.equal(new Set(data.tasks.map(x=>x.key)).size,3)
})

test('Multiple live requests in one turn count once. Two different turns and automation runs do not collapse',()=>{
  const active=work()
  active.prompts.push({...active.prompts[0],itemId:'q2'})
  const runs=[{id:'r',workspaceId:a.id,status:'completed',title:'日报',updatedAt:100},
    {id:'r',workspaceId:a.id,status:'completed',title:'日报',updatedAt:100},
    {id:'s',workspaceId:b.id,status:'dispatch_failed',title:'日报',updatedAt:105},
    {id:'t',workspaceId:'folder:removed',status:'completed'}]
  const data=rows([{...waiting,jobs:[...waiting.jobs,{id:'t2',kind:'read',status:'denied'}]}],{busy:active},{runs})
  assert.equal(data.tasks.length,4)
  assert.equal(data.tasks.find(x=>x.group==='pending').live.prompts.length,2)
  assert.deepEqual(groupRows(data.tasks).map(x=>x.key),['pending','attention','done'])
  assert.deepEqual(groupRows(data.tasks,{query:'日 报',workspace:a.id}).map(x=>x.key),['done'])
  assert.equal(groupRows(data.tasks,{type:'automation'})[0].rows[0].title,'日报')
})

test('A later request does not reorder a confirmation sequence. Handling or deferring never approves the next row',()=>{
  const queue=['a','b','c'],changed=['new','c','b']
  assert.equal(nextPending('a',queue,changed),'b')
  assert.equal(nextPending('b',queue,['a','b']),'a')
  assert.equal(nextPending('c',queue,['new']),'new')
  assert.equal(nextPending('a',['a'],['a']),null)
  const data=rows([chat,waiting],{chat:work('t2'),busy:work()})
  assert.equal(groupRows(data.tasks,{workspace:b.id})[0].rows.length,1)
  assert.equal(groupRows(data.tasks,{query:'无匹配'}).length,0)
})

test('Only admitted session and project pairs are looked up, including a background live request without a tab',()=>{
  const tab={id:'one',worktreeId:a.id,contentType:'agent-session',agentSessionAgent:'studio-local',executionHostId:'local',entityId:'chat'}
  const state={unifiedTabsByWorktree:{[a.id]:[tab]},agentStatusByPaneKey:new Map([['a',{worktreeId:a.id,tabId:'one',state:'blocked'}]])}
  assert.deepEqual(liveTargets([chat,waiting],state).map(s=>s.sessionId),['chat','busy'])
  assert.equal(liveTargets([session(b,'chat')],state).length,0)
  assert.equal(liveTargets([chat],{...state,agentStatusByPaneKey:new Map()}).length,0)
})

test('A verified pending plan is one task even before a chat has history. It never creates a fake history row',()=>{
  const plan={label:'等你确认',id:'new',workspaceId:a.id,profileKey,unsent:true,verified:true,
    steps:[{name:'核对',role:'核对资料'}],title:'文件复核'}
  const data=rows([],{},{plan,profileKey})
  assert.equal(data.history.length,0)
  assert.equal(data.tasks.length,1)
  assert.equal(data.tasks[0].type,'team')
  assert.equal(data.tasks[0].group,'pending')
  assert.equal(rows([],{},{plan:{...plan,verified:false},profileKey}).tasks.length,0)
  assert.equal(rows([],{},{plan,profileKey:'different'}).tasks.length,0)
})

test('An explicit lookup has a short title. It preserves the original chat label and supports lookup by path',()=>{
  const result=rows([{...chat,title:'/出处 @筹备资料/场地回函.md 二楼',jobs:[{id:'t1',kind:'source',status:'completed'}]}])
  assert.equal(result.tasks[0].title,'核对场地回函 · 二楼')
  assert.equal(result.history[0].title,'/出处 @筹备资料/场地回函.md 二楼')
  assert.equal(groupRows(result.tasks,{query:'筹备资料'}).length,1)
})


test('A file name already containing the action stays readable',()=>{
  const data=rows([{...chat,title:'/出处 @周报核对.md 回复',jobs:[{id:'t1',kind:'source',status:'completed'}]}])
  assert.equal(data.tasks[0].title,'周报核对 · 回复')
})

test('A long team request uses its first meaningful clause for the list, while the full original remains searchable',()=>{
  const title='给周六的读书会准备一页通知，先安排主持人和时间表，再列物资清单，最后写一段通知。'
  const data=rows([{...chat,title,jobs:[{id:'t1',kind:'team',status:'completed'}]}])
  assert.equal(data.tasks[0].title,'给周六的读书会准备一页通知')
  assert.equal(data.tasks[0].icon,'workflow')
  assert.equal(data.history[0].title,title)
  assert.equal(groupRows(data.tasks,{query:'物资清单'}).length,1)
})

test('Export requests have compact search-friendly names and full context in history',()=>{
  const title='/文稿 项目周报。按以下记录写一份简报，周三完成定稿。'
  const data=rows([{...chat,title,jobs:[{id:'t1',kind:'export',status:'completed'}]}])
  assert.equal(data.tasks[0].title,'生成文稿 · 项目周报')
  assert.equal(data.history[0].title,title)
  assert.equal(groupRows(data.tasks,{query:'完成定稿'}).length,1)
})

test('Recovery from a known local project tab cannot restore remote or archived worktrees',()=>{
  const trees={
    'repo::/work':{repoId:'repo',path:'/work',displayName:'会务'},
    'repo::/old':{repoId:'repo',path:'/old',isArchived:true},
    'remote::/server':{repoId:'remote',path:'/server'},
    'no-owner::/missing':{repoId:'no-owner',path:'/missing'}
  }
  const data=catalog({
    repos:[{id:'repo',kind:'git',path:'/home',displayName:'主项目'},
      {id:'remote',path:'/server',executionHostId:'ssh:a'}],
    unifiedTabsByWorktree:Object.fromEntries([...Object.keys(trees),'repo::/home','person:1::/agent','unknown'].map(key=>[key,[]])),
    getKnownWorktreeById:key=>trees[key]
  })
  assert.deepEqual(data.map(x=>x.id),['repo::/home','repo::/work'])
  assert.equal(data[1].name,'主项目 · 会务')
})

test('A saved request without its live owner cannot enter the actionable queue, including at the time limit',()=>{
  const task=now=>rows([waiting],{},{now}).tasks[0]
  assert.equal(task(300049).progress,'请求待核实')
  assert.equal(task(300050).progress,'请求已过期')
  assert.equal(task(300050).group,'attention')
  assert.equal(task(300050).live,null)
  const question={...waiting,jobs:[{...waiting.jobs[0],request:'question'}]}
  assert.equal(rows([question],{},{now:720000}).tasks[0].progress,'请求待核实')
})

test('An automation may share its own chat execution, never one from another project or an unadmitted chat',()=>{
  const task={...chat,jobs:[{id:'t1',status:'completed',kind:'source',startedAt:100,updatedAt:140}]}
  const actual={id:'ok',title:'每周核对',workspaceId:a.id,chatSessionId:chat.sessionId,
    startedAt:99,updatedAt:150,status:'completed'}
  const {tasks}=rows([task],{},{runs:[actual,{...actual,id:'wrong',workspaceId:b.id},
    {...actual,id:'gone',chatSessionId:'deleted'},{...actual,id:'empty',chatSessionId:null,status:'dispatched',waiting:'permission'}]})
  assert.equal(tasks.length,2)
  assert.equal(tasks.find(t=>t.job).automation.id,'ok')
  assert.equal(tasks.find(t=>t.job).job.id,'t1')
  const advisory=tasks.find(t=>!t.job)
  assert.equal(advisory.progress,'等待授权')
  assert.equal(advisory.group,'pending')
  assert.ok(!advisory.live)
})
