'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {join}=require('node:path')
const {tmpdir}=require('node:os')
const {createHash,randomUUID}=require('node:crypto')
const {DatabaseSync}=require('node:sqlite')
const {history,activity}=require('../src/history.cjs')
const {context,request}=require('../src/session.cjs')

function project(t) {
  const home=fs.realpathSync(fs.mkdtempSync(join(tmpdir(),'studio-history-')))
  const cwd=join(home,'目录 3::甲\n乙')
  fs.mkdirSync(cwd)
  const workspaceId='repo::'+cwd,folderId='folder:base'
  const {dev,ino}=fs.statSync(cwd)
  const profile='local-default'
  const profileKey=createHash('sha256').update(profile).digest('hex')
  const adapters=join(home,'LocalAssistant',profileKey,'adapters')
  const index=join(home,'orca-profile-index.json')
  const select=id=>fs.writeFileSync(index,JSON.stringify({activeProfileId:id,profiles:[{id:profile},{id:'second'}]}))
  select(profile)
  fs.mkdirSync(adapters,{recursive:true})
  fs.mkdirSync(join(home,'profiles',profile),{recursive:true})
  const registry=new DatabaseSync(join(home,'profiles',profile,'profile-state.db'))
  registry.exec(`
    CREATE TABLE profile_state_meta(key TEXT PRIMARY KEY,value TEXT);
    CREATE TABLE profile_state_documents(domain TEXT PRIMARY KEY,payload TEXT);
  `)
  registry.prepare("INSERT INTO profile_state_meta VALUES('profile_id',?)").run(profile)
  const register=(domain,value)=>registry.prepare("INSERT OR REPLACE INTO profile_state_documents VALUES(?,?)").run(domain,JSON.stringify(value))
  register('repos',[{id:'repo',path:cwd}])
  register('folderWorkspaces',[{id:'base',folderPath:cwd}])
  const database=join(home,'agent-session-domain.db')
  const db=new DatabaseSync(database)
  db.exec(`
    PRAGMA journal_mode=WAL;
    CREATE TABLE agent_session_records(session_id TEXT PRIMARY KEY,adopted_native_id TEXT,record_json TEXT);
    CREATE TABLE agent_session_store_meta(key TEXT PRIMARY KEY);
    CREATE TABLE journal_chat_state(session_id TEXT PRIMARY KEY,workspace_id TEXT,epoch TEXT,last_sequence INTEGER,last_activity_at INTEGER);
    CREATE TABLE journal_items(session_id TEXT,epoch TEXT,sequence INTEGER,root INTEGER,hidden INTEGER,subagent_row INTEGER,
         kind TEXT,message_role TEXT,turn_id TEXT,context_clear INTEGER);
    CREATE TABLE journal_removed_turns(session_id TEXT,epoch TEXT,turn_id TEXT);
  `)
  t.after(()=>{if(db.isOpen)db.close();registry.close();fs.rmSync(home,{recursive:true,force:true})})

  function add({time=100,owner,record={},location={},adapter={},item={},workspace=workspaceId}={}) {
    const sessionId=randomUUID(),nativeId=randomUUID()
    const doc={provider:'studio-local',sessionId,conversationName:'项目',
      location:{executionHostId:'local',workspaceId:workspace,workspaceKind:workspace===folderId?'folder':'git-worktree',...location},
      lastTurn:{prompt:'内容不应返回'},...record}
    db.prepare('INSERT INTO agent_session_records VALUES(?,?,?)').run(sessionId,nativeId,JSON.stringify(doc))
    db.prepare("INSERT INTO journal_chat_state(session_id,workspace_id,epoch,last_sequence,last_activity_at) VALUES(?,?,'current',2,?)").run(sessionId,workspace,time)
    const msg={epoch:'current',sequence:1,root:1,hidden:0,subagent:0,kind:'message',role:'user',turn:'turn',clear:0,...item}
    db.prepare('INSERT INTO journal_items VALUES(?,?,?,?,?,?,?,?,?,?)').run(sessionId,...Object.values(msg))
    const file=join(adapters,nativeId+'.json')
    fs.writeFileSync(file,JSON.stringify({owner:owner??sessionId,cwd,workspace:[dev,ino],...adapter}))
    return {sessionId,nativeId,file}
  }
  const list=(data={})=>history(home,{workspaceId,...data})
  const resume=(data={})=>activity(home,{workspaceId,...data})
  const check=sessionId=>list({sessionId,profileKey}).sessions
  const base=join(home,'LocalAssistant',profileKey)
  const sidecar=(folder,chat)=>join(base,folder,chat.sessionId+'.json')
  function write(folder,chat,value){
    fs.mkdirSync(join(base,folder),{recursive:true})
    fs.writeFileSync(sidecar(folder,chat),JSON.stringify(value))
  }
  function workflow(chat,job={},scope={}){
    write('continuity',chat,{version:1,owner:chat.sessionId,cwd,workspace:[dev,ino],
      checkpoints:[{id:randomUUID(),number:1,createdAt:100,files:[{path:'机密.xlsx',action:'created',bytes:10}]}],
      workflow:{id:randomUUID(),task:'机密工作流主题',steps:[{title:'机密步骤',output:'机密成果'},{title:'继续'}],
        status:'interrupted',updatedAt:170,attachments:[{path:'机密.csv'}],...job},...scope})
  }
  function pristine(options={}){
    const chat=add({...options,record:{lastTurn:undefined,...options.record}})
    db.prepare('DELETE FROM journal_items WHERE session_id=?').run(chat.sessionId)
    db.prepare('UPDATE journal_chat_state SET last_sequence=0 WHERE session_id=?').run(chat.sessionId)
    return chat
  }
  return {home,db,database,cwd,profile,profileKey,add,list,check,register,select,index,workspaceId,folderId,
    base,sidecar,write,workflow,pristine,resume}
}

test('Before the first message, a verified project has no history and no adapter directory to create',t=>{
  const {base,db,pristine,list,profileKey,folderId}=project(t)
  const untouched=pristine()
  db.prepare('UPDATE agent_session_records SET adopted_native_id=NULL WHERE session_id=?').run(untouched.sessionId)
  fs.rmSync(join(base,'adapters'),{recursive:true})
  for(const data of [{},{workspaceId:folderId}]){
    assert.deepEqual(list(data),{sessions:[],profileKey})
  }
  assert.deepEqual(fs.readdirSync(base),[])
  for(const data of [{workspaceId:'folder:unknown'},{profileKey:'wrong'},{profileKey,sessionId:untouched.sessionId}]){
    assert.deepEqual(list(data),{sessions:[],profileKey:''})
  }
})

test('A missing adapter store for saved chats or a linked directory still fails closed',t=>{
  const {base,add,list,profileKey,folderId}=project(t)
  const {sessionId}=add()
  const adapters=join(base,'adapters'),other=join(base,'saved')
  fs.renameSync(adapters,other)
  assert.deepEqual(list(),{sessions:[],profileKey:''})
  assert.deepEqual(list({sessionId,profileKey}),{sessions:[],profileKey:''})
  fs.symlinkSync(other,adapters,'dir')
  assert.deepEqual(list({workspaceId:folderId}),{sessions:[],profileKey:''})
  assert.deepEqual(list(),{sessions:[],profileKey:''})
})

test('A live WAL snapshot exposes only titles and IDs in recent order and never writes the journal',t=>{
  const {list,add,database,profileKey,check}=project(t)
  const old=add({record:{conversationName:null}})
  const newer=add({record:{conversationName:'  周报\n\u202e核对  ',updatedAt:200}})
  const bytes=()=>[database,database+'-wal',old.file,newer.file].map(file=>fs.readFileSync(file))
  const before=bytes()
  const sessions=[{sessionId:newer.sessionId,title:'周报 核对',updatedAt:200},
                  {sessionId:old.sessionId,title:'未命名聊天',updatedAt:100}]
  assert.deepEqual(list(),{sessions,profileKey})
  assert.deepEqual(check(old.sessionId),[sessions[1]])
  assert.deepEqual(bytes(),before)
})

test('Exclude emptied, forgotten, superseded, removed, subagent and non-message rows',t=>{
  const {db,add,list,check}=project(t)
  const keep=add({item:{role:'assistant',turn:null}})
  const gone=add(),removed=add(),cleared=add(),empty=add()
  assert.equal(check(gone.sessionId).length,1)
  db.prepare('INSERT INTO agent_session_store_meta VALUES(?)').run('journal.forgotten-chat:'+gone.sessionId)
  db.prepare("INSERT INTO journal_removed_turns VALUES(?,'current','turn')").run(removed.sessionId)
  db.prepare("INSERT INTO journal_items VALUES(?,'current',2,1,0,0,'turn',NULL,'x',1)").run(cleared.sessionId)
  db.prepare('UPDATE journal_chat_state SET last_sequence=0 WHERE session_id=?').run(empty.sessionId)
  add({record:{conversationCommand:{command:'clear',phase:'committed',replacementSessionId:randomUUID()}}})
  for(const item of [{epoch:'prior'},{hidden:1},{root:0},{subagent:1},{kind:'tool'},{role:'system'},{sequence:3}])add({item})
  assert.deepEqual(list().sessions.map(row=>row.sessionId),[keep.sessionId])
  for(const row of [gone,removed,cleared,empty])assert.deepEqual(check(row.sessionId),[])
})

test('Workspace keys remain distinct on one path. Reject inconsistent locations, providers and remote hosts',t=>{
  const {cwd,add,list,register,workspaceId,folderId}=project(t)
  const first=add(),second=add({workspace:folderId})
  const instance=workspaceId+'::workspace:'+randomUUID()
  const third=add({workspace:instance})
  add({record:{sessionId:randomUUID()}})
  add({record:{provider:'other'}})
  add({record:{launchDirectory:cwd+'/other'}})
  for(const location of [{executionHostId:null},{executionHostId:'ssh:host'},{wslDistro:'x'},
                         {workspaceId:folderId},{workspaceKind:'folder'}])add({location})
  assert.deepEqual(list().sessions.map(row=>row.sessionId),[first.sessionId])
  assert.deepEqual(list({workspaceId:folderId}).sessions.map(row=>row.sessionId),[second.sessionId])
  assert.deepEqual(list({workspaceId:instance}).sessions,[])
  register('worktreeMeta',{[instance]:{}})
  assert.deepEqual(list({workspaceId:instance}).sessions.map(row=>row.sessionId),[third.sessionId])
  register('repos',[{id:'repo',path:cwd,connectionId:'ssh'}])
  register('folderWorkspaces',[{id:'base',folderPath:cwd,executionHostId:'runtime:remote'}])
  assert.deepEqual(list().sessions,[])
  assert.deepEqual(list({workspaceId:folderId}).sessions,[])
})

test('Revalidation requires the active profile and adapter owner with matching directory identity',t=>{
  const {home,add,cwd,check,list,select,profile,profileKey,index}=project(t)
  const {sessionId}=add()
  add({owner:randomUUID()})
  add({adapter:{cwd:home}})
  add({adapter:{workspace:[0,0]}})
  add({adapter:{workspace:undefined}})
  const symlink=add().file
  fs.renameSync(symlink,symlink+'.bak')
  fs.symlinkSync(symlink+'.bak',symlink)
  fs.rmSync(add().file)
  assert.deepEqual(list().sessions.map(row=>row.sessionId),[sessionId])
  assert.deepEqual(list({sessionId}).sessions,[])
  assert.deepEqual(list({sessionId,profileKey:'wrong'}).sessions,[])
  assert.deepEqual(list({sessionId:'invalid',profileKey}).sessions,[])
  select('second')
  assert.deepEqual(check(sessionId),[])
  select(profile)
  assert.equal(check(sessionId).length,1)
  fs.renameSync(cwd,cwd+'-old')
  fs.mkdirSync(cwd)
  assert.deepEqual(check(sessionId),[])
  fs.writeFileSync(index,'{}')
  assert.deepEqual(list(),{sessions:[],profileKey:''})
})

test('Listing is bounded, older IDs are rechecked and invalid input fails closed',t=>{
  const {list,add,check,db}=project(t)
  const oldest=add()
  for(let time=101;time<=162;time++)add({time})
  assert.deepEqual(list().sessions.map(row=>row.updatedAt),Array.from({length:60},(_,i)=>162-i))
  assert.equal(check(oldest.sessionId).length,1)
  for(const workspaceId of [undefined,null,'','../other','x\0x',{},'folder:',"' OR 1=1 --"])
    assert.deepEqual(list({workspaceId}).sessions,[])
  db.exec('DROP TABLE journal_removed_turns')
  assert.deepEqual(list().sessions,[])
})

test('A closed WAL database gains no sidecars and a missing journal is never created',t=>{
  const {home,list,add,db,database}=project(t)
  add()
  assert.equal(list().sessions.length,1)
  db.close()
  const files=fs.readdirSync(home)
  assert.equal(fs.existsSync(database+'-wal'),false)
  assert.deepEqual(list().sessions,[])
  assert.deepEqual(fs.readdirSync(home),files)
  fs.renameSync(database,database+'.bak')
  assert.deepEqual(list().sessions,[])
  assert.equal(fs.existsSync(database),false)
})

test('Activity projects only aggregate counts from real local settings and shelf formats',async t=>{
  const {home,profileKey,base,add,list,resume,workspaceId,workflow,database}=project(t)
  const a=add({time:90}), b=add({time:140,record:{conversationName:'周\n报'}})
  const ctx=context(home,b.sessionId)
  const change=data=>request(ctx,'change',data)
  const {tasks}=await change({revision:0,type:'task',title:'机密待办'})
  await change({revision:1,type:'task',title:'机密待办二'})
  await change({revision:2,type:'toggle',id:tasks[0].id})
  await request(ctx,'drafts',{type:'save',text:'机密草稿'})
  const path='机密.csv',text='@'+path
  await request(ctx,'drafts',{type:'save',text,workspace:workspaceId,refs:[{from:0,to:text.length,path}]})
  workflow(b,{published:true})
  const snapshot=()=>[database,database+'-wal',...fs.readdirSync(base).flatMap(dir=>
    fs.readdirSync(join(base,dir)).map(name=>join(base,dir,name)))].map(file=>[file,fs.readFileSync(file)])
  const before=snapshot()
  const row={sessionId:b.sessionId,title:'周 报',updatedAt:140,tasks:1,drafts:2,
    run:{done:1,total:2,status:'interrupted',published:true,updatedAt:170}}
  assert.deepEqual(resume(),{profileKey,sessions:[row,
    {sessionId:a.sessionId,title:'项目',updatedAt:90,tasks:0,drafts:0,run:null}]})
  assert.deepEqual(resume({sessionId:b.sessionId,profileKey}).sessions,[row])
  assert.doesNotMatch(JSON.stringify(resume()),/机密|内容不应返回|workspace|\.json|nativeId|attachments/)
  assert.deepEqual(Object.keys(list().sessions[0]),['sessionId','title','updatedAt'])
  assert.deepEqual(snapshot(),before)
})

test('Only a ready, genuinely unused session with pending work can return through activity',async t=>{
  const {home,db,pristine,write,add,resume,list,profileKey,workflow}=project(t)
  db.exec('ALTER TABLE journal_chat_state ADD COLUMN context_boundary INTEGER NOT NULL DEFAULT 0')
  function pending(chat) {
    write('sessions',chat,{tasks:[{id:randomUUID(),title:'不显示',done:false}]})
    return chat
  }
  const a=pending(pristine({time:102}))
  const b=pristine({time:101})
  await request(context(home,b.sessionId),'drafts',{type:'save',text:'未发送的草稿'})
  workflow(a) // A work result without any journal entry is not evidence of a run.
  pristine()
  const done=pristine()
  write('sessions',done,{tasks:[{id:randomUUID(),title:'已完成',done:true}]})
  const reset=pending(add({record:{lastTurn:undefined}}))
  db.prepare('UPDATE journal_chat_state SET last_sequence=0 WHERE session_id=?').run(reset.sessionId)
  db.prepare('UPDATE journal_chat_state SET epoch=NULL WHERE session_id=?').run(pending(pristine()).sessionId)
  db.prepare('UPDATE journal_chat_state SET context_boundary=1 WHERE session_id=?').run(pending(pristine()).sessionId)
  db.prepare("INSERT INTO journal_removed_turns VALUES(?,'prior','t')").run(pending(pristine()).sessionId)
  for(const record of [{lastTurn:{}},{rewind:{}},{conversationCommand:{command:'clear'}},{archived:true}])
    pending(pristine({record}))
  pending(pristine({owner:randomUUID()}))
  assert.deepEqual(list().sessions,[])
  assert.deepEqual(resume().sessions,[
    {sessionId:a.sessionId,title:'项目',updatedAt:102,tasks:1,drafts:0,run:null},
    {sessionId:b.sessionId,title:'项目',updatedAt:101,tasks:0,drafts:1,run:null}])
  assert.equal(resume({sessionId:b.sessionId,profileKey}).sessions.length,1)
  db.prepare('INSERT INTO agent_session_store_meta VALUES(?)').run('journal.forgotten-chat:'+b.sessionId)
  assert.deepEqual(resume({sessionId:b.sessionId,profileKey}).sessions,[])
})

test('A batch imported before the first send is recoverable until the user undoes it',async t=>{
  const {home,pristine,profileKey,resume,list}=project(t)
  const {sessionId}=pristine({record:{createdAt:123,conversationName:null},time:0})
  const ctx=context(home,sessionId)
  const result=await request(ctx,'change',{revision:0,type:'taskBatch',titles:['项目预算','项目预算','整理纪要']})
  const check=()=>resume({profileKey,sessionId}).sessions
  assert.deepEqual(check(),[{sessionId,title:'未命名聊天',updatedAt:123,tasks:2,drafts:0,run:null}])
  assert.deepEqual(list({profileKey,sessionId}).sessions,[])
  await request(ctx,'change',{type:'undoBatch',revision:result.revision})
  assert.deepEqual(check(),[])
})

test('Activity never opens sidecars for remote, private, child, deleted or unrelated sessions',t=>{
  const {home,db,add,resume,list,profileKey,folderId,select,write,base,register,cwd}=project(t)
  const own=add()
  const other=add({workspace:folderId})
  for(const record of [{privateSession:true},{memoryOnly:true},{archivedAt:42},{parentSessionId:randomUUID()},
      {subagentId:'child'},{forkedFrom:{}},{conversationCommand:{command:'clear'}}])add({record})
  for(const location of [{connectionId:'remote'},{executionHostId:'ssh:host'},{wslDistro:'ubuntu'}])add({location})
  for(const item of [{clear:1},{subagent:1},{hidden:1},{root:0},{epoch:'other'}])add({item})
  for(const adapter of [{workspace:[0,0]},{cwd:home},{privateSession:true},{owner:randomUUID()}])add({adapter})
  const deleted=add()
  db.exec('ALTER TABLE agent_session_store_meta ADD COLUMN value TEXT')
  db.prepare('INSERT INTO agent_session_store_meta VALUES(?,?)').run('chat.deleted:'+randomUUID(),
    JSON.stringify({sessionIds:[deleted.sessionId]}))
  write('sessions',own,{tasks:[]})
  for(const dir of ['drafts','continuity'])fs.mkdirSync(join(base,dir))
  const opened=[]
  const open=fs.openSync
  t.mock.method(fs,'openSync',function(file,...args){
    if(typeof file==='string'&&/\/(sessions|drafts|continuity)\//.test(file))opened.push(file)
    return open.call(fs,file,...args)
  })
  assert.deepEqual(list().sessions.map(r=>r.sessionId),[own.sessionId])
  assert.deepEqual(opened,[])
  assert.deepEqual(resume().sessions.map(r=>r.sessionId),[own.sessionId])
  assert.equal(opened.length,3)
  assert.ok(opened.every(path=>path.endsWith(own.sessionId+'.json')))
  for(const query of [{sessionId:own.sessionId},{sessionId:own.sessionId,profileKey:'other'},
      {sessionId:'../other',profileKey},{sessionId:other.sessionId,profileKey}])
    assert.deepEqual(resume(query).sessions,[])
  register('repos',[{id:'repo',path:cwd,memoryOnly:true}])
  assert.deepEqual(resume().sessions,[])
  select('second')
  assert.deepEqual(resume({profileKey}),{sessions:[],profileKey:''})
  assert.equal(opened.length,3)
})

test('Workflow counts preserve the persisted state and include a possible ninth export step',t=>{
  const {add,workflow,resume,cwd,home}=project(t)
  const chat=add(),run=()=>resume().sessions[0].run
  for(const status of ['running','paused','failed','interrupted']){
    workflow(chat,{status})
    assert.deepEqual(run(),{done:1,total:2,status,updatedAt:170,published:false})
  }
  const steps=Array.from({length:8},()=>({title:'处理',output:'完成'}))
  workflow(chat,{status:'completed',published:true,steps:[...steps,{title:'导出',export:true,output:'成功'}]})
  assert.deepEqual(run(),{done:9,total:9,status:'completed',published:true,updatedAt:170})
  for(const patch of [{published:'yes'},{status:'completed'},{status:'unknown'},{updatedAt:-1},
     {steps:[]},{steps:[{title:'一步'},{title:'二步',output:'跳步'}]},{steps:[...steps,...steps]}]){
    workflow(chat,patch)
    assert.equal(run(),null)
  }
  for(const scope of [{version:2},{workspace:[0,0]},{owner:randomUUID()},{cwd:home}]){
    workflow(chat,{},scope)
    assert.equal(run(),null)
  }
  workflow(chat)
  fs.renameSync(cwd,cwd+'-old')
  fs.mkdirSync(cwd)
  assert.deepEqual(resume().sessions,[])
})

test('Bad, stale, cross-profile, oversized and linked sidecars fail independently',t=>{
  const {profileKey,base,add,resume,write,sidecar,workflow,folderId}=project(t)
  const chat=add(),b=add({time:90})
  workflow(chat)
  const task={id:randomUUID(),title:'安全',done:false}
  const item={id:randomUUID(),time:1,text:'@草稿'}
  const stash={profile:profileKey,version:1,owner:chat.sessionId,items:[item]}
  write('sessions',chat,{tasks:[task]})
  write('sessions',b,{tasks:[task]})
  const current=()=>resume().sessions[0]
  for(const patch of [{profile:'other'},{owner:b.sessionId},{items:[item,item]},
    {items:[{...item,workspace:folderId,refs:[{from:0,to:3,path:'草稿'}]}]}]){
    write('drafts',chat,{...stash,...patch})
    assert.equal(current().drafts,0)
  }
  write('drafts',chat,stash)
  for(const tasks of [[task,task],[null],[{...task,done:1}]]){
    write('sessions',chat,{tasks})
    assert.equal(current().tasks,0)
    assert.equal(current().drafts,1)
  }
  const prefs=sidecar('sessions',chat),draft=sidecar('drafts',chat)
  fs.writeFileSync(prefs,'{')
  assert.equal(current().tasks,0)
  fs.truncateSync(prefs,1024*1024)
  assert.equal(current().tasks,0)
  fs.unlinkSync(prefs)
  fs.linkSync(sidecar('sessions',b),prefs)
  assert.equal(current().tasks,0)
  fs.unlinkSync(prefs)
  fs.symlinkSync(sidecar('sessions',b),prefs)
  fs.renameSync(draft,draft+'.bak')
  fs.symlinkSync(draft+'.bak',draft)
  assert.equal(current().drafts,0)
  assert.equal(current().tasks,0)
  assert.equal(current().run.done,1)
  const dir=join(base,'continuity')
  fs.renameSync(dir,dir+'-old')
  fs.symlinkSync(dir+'-old',dir)
  assert.equal(current().run,null)
  assert.equal(resume().sessions[1].tasks,1)
})

test('The activity list is bounded and an exact recheck opens only the requested session',t=>{
  const {add,profileKey,workflow,write,resume}=project(t)
  const make=time=>{
    const chat=add({time})
    const tasks=Array.from({length:8},()=>({id:randomUUID(),title:'中文待办',done:false}))
    write('sessions',chat,{tasks})
    write('drafts',chat,{version:1,profile:profileKey,owner:chat.sessionId,
      items:[{id:randomUUID(),text:'中文草稿'.repeat(100),time}]})
    workflow(chat)
    return chat
  }
  const oldest=make(10)
  for(let i=101;i<=162;i++)make(i)
  const start=performance.now()
  const {sessions}=resume()
  t.diagnostic('60 local chats, 180 sidecars, one snapshot: '+(performance.now()-start).toFixed(1)+' ms')
  assert.equal(sessions.length,60)
  assert.ok(sessions.every(s=>s.tasks===8&&s.drafts===1&&s.run?.done===1))
  assert.equal(sessions.at(-1).updatedAt,103)
  assert.deepEqual(resume({sessionId:oldest.sessionId,profileKey}).sessions.map(r=>r.sessionId),[oldest.sessionId])
})

test('Unusable database rows and interrupted replacements never surface stale metadata',t=>{
  const {db,add,write,sidecar,select,resume}=project(t)
  const a=add()
  add({record:{updatedAt:2**60}})
  db.prepare('UPDATE agent_session_records SET record_json=? WHERE session_id=?').run('{',add().sessionId)
  assert.deepEqual(resume().sessions.map(row=>row.sessionId),[a.sessionId])
  write('sessions',a,{tasks:[{id:randomUUID(),title:'已替换',done:false}]})
  const prefs=sidecar('sessions',a)
  const open=fs.openSync
  let change=()=>{fs.renameSync(prefs,prefs+'.old');write('sessions',a,{tasks:[]})}
  t.mock.method(fs,'openSync',function(file,...args){
    const fd=open.call(fs,file,...args)
    if(file===prefs&&change){
      const replace=change
      change=null
      replace()
    }
    return fd
  })
  assert.equal(resume().sessions[0].tasks,0)
  change=()=>select('second')
  assert.deepEqual(resume(),{sessions:[],profileKey:''})
})

test('A damaged shelf cannot spend another category’s read budget or poison a fresh lookup',t=>{
  const {add,write,workflow,profileKey,sidecar,resume}=project(t)
  const first=add({time:102}),second=add({time:101})
  write('drafts',first,{})
  fs.truncateSync(sidecar('drafts',first),16*1024*1024)
  write('drafts',second,{version:1,owner:second.sessionId,profile:profileKey,
    items:[{id:randomUUID(),time:100,text:'本机草稿'}]})
  write('sessions',second,{tasks:[{id:randomUUID(),title:'待办',done:false}]})
  workflow(second)
  const rows=resume().sessions
  assert.equal(rows[0].drafts,0)
  assert.equal(rows[1].drafts,0)
  assert.equal(rows[1].tasks,1)
  assert.equal(rows[1].run.done,1)
  assert.equal(resume({profileKey,sessionId:second.sessionId}).sessions[0].drafts,1)
})

test('No folder is created for missing settings, and linked profile roots are rejected',t=>{
  const {home,base,add,resume,profileKey,workspaceId}=project(t)
  add()
  assert.equal(resume().sessions.length,1)
  assert.deepEqual(fs.readdirSync(base),['adapters'])
  fs.renameSync(base,base+'-copy')
  fs.symlinkSync(base+'-copy',base)
  assert.deepEqual(activity(home,{workspaceId,profileKey}),{sessions:[],profileKey:''})
})

test('History and activity IPC accept the packaged top frame only and need no open session token',async t=>{
  const {home,workspaceId,list,add,resume}=project(t)
  add()
  const file=require.resolve('../src/bridge.cjs')
  const localRequire=require('node:module').createRequire(file)
  const {EventEmitter}=require('node:events')
  const sender=Object.assign(new EventEmitter(),{
    getURL:()=>require('node:url').pathToFileURL(join(home,'out/renderer/index.html')).href,
    getType:()=>'window',isDestroyed:()=>false,mainFrame:{}
  })
  let handle
  const electron={
    app:{getPath:()=>home,getAppPath:()=>home,on:()=>{}},
    ipcMain:{handle:(name,fn)=>{if(name==='studio:chat')handle=fn}},
    BrowserWindow:{fromWebContents:wc=>wc===sender?{}:null}
  }
  require('node:vm').runInNewContext(fs.readFileSync(file,'utf8'),{
    process:{env:{}},require:name=>name==='electron'?electron:localRequire(name)
  })
  const call=(senderFrame,action)=>handle({sender,senderFrame},null,action,{workspaceId})
  for(const [action,expected] of [['history',list()],['activity',resume()],['taskPage',taskPage(home,{workspaceId})]]){
    await assert.rejects(call({},action),/仅限本地助手主窗口/)
    assert.deepEqual(await call(sender.mainFrame,action),expected)
  }
  sender.getURL=()=>require('node:url').pathToFileURL(join(home,'other.html')).href
  for(const action of ['history','activity','taskPage'])
    await assert.rejects(call(sender.mainFrame,action),/仅限本地助手主窗口/)
  sender.emit('destroyed')
})

test('New unsent local tabs bind only on explicit save, before the first ACP handle is allocated',async t=>{
  const {home,base,db,pristine,profileKey,cwd,resume,list,sidecar}=project(t)
  fs.rmSync(join(base,'adapters'),{recursive:true})
  fs.mkdirSync(join(base,'adapters'))
  const make=(record={})=>{
    const row=pristine({record:{providerHandleChain:[],createdAt:203,accountHome:{variable:'STUDIO_ACCOUNT_HOME',path:join(home,'LocalAssistant','Native')},...record}})
    const epoch=randomUUID()
    db.prepare('UPDATE agent_session_records SET adopted_native_id=NULL WHERE session_id=?').run(row.sessionId)
    db.prepare('UPDATE journal_chat_state SET epoch=? WHERE session_id=?').run(epoch,row.sessionId)
    return {...row,epoch,ctx:context(home,row.sessionId)}
  }
  const a=make(),b=make(),other=make({accountHome:{variable:'BAD',path:'different'}})
  const cleared=make({providerHandleChain:[{session:'old'}]})
  fs.rmSync(join(base,'adapters'),{recursive:true})
  assert.deepEqual(resume(),{sessions:[],profileKey})
  assert.equal(fs.existsSync(join(base,'bindings')),false)
  await request(a.ctx,'change',{type:'task',title:'检查发前核对',revision:0})
  await request(b.ctx,'drafts',{type:'save',text:'本周要交付的报告'})
  for(const chat of [other,cleared])await request(chat.ctx,'drafts',{type:'save',text:'非空草稿'})
  assert.equal(resume().sessions.length,2)
  assert.equal(list().sessions.length,0)
  const current=chat=>resume({profileKey,sessionId:chat.sessionId}).sessions
  assert.equal(current(a)[0].tasks,1)
  assert.equal(current(b)[0].drafts,1)
  assert.equal(current(other).length,0)
  assert.equal(current(cleared).length,0)
  const stamp=sidecar('bindings',b)
  assert.equal(fs.statSync(stamp).mode&0o777,0o600)
  assert.doesNotMatch(fs.readFileSync(stamp,'utf8'),/本周|报告/)
  db.prepare('UPDATE journal_chat_state SET epoch=? WHERE session_id=?').run(randomUUID(),b.sessionId)
  assert.deepEqual(current(b),[])
  db.prepare('UPDATE journal_chat_state SET epoch=? WHERE session_id=?').run(b.epoch,b.sessionId)
  db.prepare("INSERT INTO agent_session_store_meta VALUES(?)").run('chat.deleted:'+a.sessionId)
  assert.equal(resume().sessions.length,1)
  fs.renameSync(cwd,cwd+'-archive');fs.mkdirSync(cwd)
  assert.deepEqual(current(b),[])
  fs.rmdirSync(cwd);fs.renameSync(cwd+'-archive',cwd)
  fs.renameSync(stamp,stamp+'.original')
  fs.symlinkSync(stamp+'.original',stamp)
  assert.deepEqual(current(b),[])
})

const {taskPage}=require('../src/history.cjs')

test('Task pages reach older work across busy chats, without copying drafts or unverified owners',t=>{
  const {home,workspaceId,folderId,add,workflow,write,profileKey,cwd,select}=project(t)
  const task=add({time:1}),runId=randomUUID(),todo={id:randomUUID(),title:'核对清单',done:true}
  workflow(task,{id:runId,status:'paused'})
  write('sessions',task,{tasks:[{...todo,extra:'机密附件'}]})
  write('drafts',task,{version:1,owner:task.sessionId,profile:profileKey,items:[{id:randomUUID(),text:'机密草稿',time:9}]})
  for(let i=0;i<261;i++)add({time:300-Math.floor(i/3)})
  for(const record of [{privateSession:true},{memoryOnly:true},{archived:true},{subagentId:'x'}])
    workflow(add({time:500,record}))
  workflow(add({owner:randomUUID()}))
  workflow(add({workspace:folderId}))
  const data={workspaceId,profileKey},all=[]
  let page=taskPage(home,data)
  for(let i=0;i<5;i++){
    assert.equal(page.profileKey,profileKey)
    assert.ok(page.sessions.length<=120)
    all.push(...page.sessions)
    if(!page.cursor)break
    page=taskPage(home,{...data,cursor:page.cursor})
  }
  assert.equal(page.cursor,null)
  assert.equal(all.length,262)
  assert.equal(new Set(all.map(x=>x.sessionId)).size,262)
  const last=all.at(-1)
  assert.equal(last.sessionId,task.sessionId)
  assert.equal(last.run.id,runId)
  assert.equal(last.run.done,1)
  assert.equal(last.run.status,'paused')
  assert.deepEqual(last.todos,[todo])
  assert.ok(!JSON.stringify(all).includes(cwd))
  assert.doesNotMatch(JSON.stringify(all),/机密|drafts|内容不应返回/)
  const check=()=>taskPage(home,{...data,sessionId:task.sessionId})
  assert.deepEqual(check().sessions,[last])
  assert.equal(taskPage(home,{workspaceId,sessionId:task.sessionId}).profileKey,'')
  assert.equal(taskPage(home,{...data,cursor:['?']}).profileKey,'')
  select('second')
  assert.equal(check().profileKey,'')
})

function journal(db,chat){
  db.exec('ALTER TABLE journal_items ADD COLUMN item_id TEXT;ALTER TABLE journal_items ADD COLUMN payload_json TEXT;ALTER TABLE journal_items ADD COLUMN turn_item_id TEXT;ALTER TABLE journal_items ADD COLUMN lifecycle_state TEXT;ALTER TABLE journal_items ADD COLUMN ordinal INTEGER')
  db.prepare('UPDATE journal_chat_state SET last_sequence=40 WHERE session_id=?').run(chat.sessionId)
  let n=1
  const insert=(key,parent,body,state=null,hidden=0)=>{
    n++
    db.prepare("INSERT INTO journal_items VALUES(?,'current',?,1,?,0,?,?,?,0,?,?,?,?,?)").run(
      chat.sessionId,n,hidden,body.kind,body.role||null,body.turnId||null,key,JSON.stringify({observedAt:500+n,body}),parent,state,n)
  }
  return (name,content,state,approval,hidden=0)=>{
    const u='orca:'+name,turn='turn-'+name
    insert(u,null,{kind:'message',role:'user',blocks:[{type:'text',text:content}]},null,hidden)
    insert(turn,null,{kind:'turn',turnId:name,state,outcome:state==='completed'?'success':undefined,userItemId:u,startedAt:500+n},state,hidden)
    if(approval)insert('ask-'+name,turn,{kind:'approval',title:'机密命令',resolution:approval},approval.state)
  }
}

test('The board tracks separate turns, plain conversation permission requests and confirmed assignments',t=>{
  const {home,db,add,profileKey,workspaceId}=project(t)
  const chat=add(),turn=journal(db,chat)
  turn('a','普通闲聊','completed')
  turn('b','/出处 机密文件','completed',{state:'resolved',selectedOptionId:'once'})
  turn('c','/write 机密目录','completed',{state:'resolved',selectedOptionId:'deny'})
  turn('1797699151191-57ad10c0ffee01234567890123456789','机密分工','completed')
  turn('e','/write 已移除','completed')
  turn('f','/write 已隐藏','completed',null,1)
  turn('g','一条普通对话','running',{state:'pending'})
  db.prepare("INSERT INTO journal_removed_turns VALUES(?,'current','e')").run(chat.sessionId)
  const page=taskPage(home,{workspaceId,profileKey})
  const jobs=page.sessions[0].jobs
  assert.deepEqual(jobs.map(x=>[x.kind,x.status]),[['permission','pending'],['team','completed'],['write','denied'],['source','completed']])
  assert.equal(jobs[0].id,'turn-g')
  assert.equal(jobs[0].userItemId,'orca:g')
  assert.doesNotMatch(JSON.stringify(page),/机密|对话|已隐藏|闲聊/)
})

test('The board keeps completed workflows, and a bad project or changed owner fails closed',t=>{
  const {home,workspaceId,add,workflow,write,profileKey}=project(t)
  const chat=add(),data={workspaceId,profileKey}
  workflow(chat,{status:'completed',steps:[{title:'步骤',output:'完成'}]})
  write('sessions',chat,{privateSession:true,tasks:[{id:randomUUID(),title:'私人待办',done:false}]})
  const result=taskPage(home,data)
  assert.equal(result.sessions[0].run.status,'completed')
  assert.deepEqual(result.sessions[0].todos,[])
  assert.equal(taskPage(home,{...data,workspaceId:'folder:missing'}).profileKey,'')
  fs.writeFileSync(chat.file,'{}')
  assert.deepEqual(taskPage(home,{...data,sessionId:chat.sessionId}).sessions,[])
})

test('A newly registered empty local project is healthy before account folders exist, and never creates them',t=>{
  const {home,workspaceId,base,profileKey,register,cwd}=project(t)
  fs.renameSync(base,base+'.bak')
  const view=taskPage(home,{workspaceId})
  assert.deepEqual(view,{sessions:[],profileKey,partial:false,cursor:null})
  assert.equal(fs.existsSync(base),false)
  for(const field of [{isArchived:true},{botOwner:{botId:'x'}},{archivedAt:100}]){
    register('repos',[{id:'repo',path:cwd,...field}])
    assert.equal(taskPage(home,{workspaceId}).profileKey,'')
  }
})

test('A first unsent proposal can check its exact project and profile without listing a draft or creating a binding',t=>{
  const {home,workspaceId,base,profileKey,pristine,db}=project(t)
  function make(changes){
    const chat=pristine({record:{createdAt:200,accountHome:{variable:'STUDIO_ACCOUNT_HOME',path:join(home,'LocalAssistant','Native')},
      providerHandleChain:[],...changes}})
    db.prepare('UPDATE agent_session_records SET adopted_native_id=NULL WHERE session_id=?').run(chat.sessionId)
    db.prepare('UPDATE journal_chat_state SET epoch=? WHERE session_id=?').run(randomUUID(),chat.sessionId)
    return chat.sessionId
  }
  const id=make({}),other=make({memoryOnly:true})
  const valid=sessionId=>taskPage(home,{workspaceId,sessionId,profileKey,preview:true})
  assert.equal(valid(id).preview,true)
  assert.deepEqual(valid(id).sessions,[])
  assert.ok(!valid(other).preview)
  assert.equal(fs.existsSync(join(base,'bindings')),false)
})

test('A completed casual prompt falls back out of the task list. Result IDs are tied to the exact execution',t=>{
  const {home,workspaceId,profileKey,add,db}=project(t)
  const chat=add(),turn=journal(db,chat)
  turn('casual','闲聊','completed',{state:'resolved',selectedOptionId:'once'})
  turn('task','/出处 关键词','completed',{state:'resolved',selectedOptionId:'once'})
  const insert=(id,hidden,turn)=>db.prepare("INSERT INTO journal_items VALUES(?,'current',23,1,?,0,'message','assistant',NULL,0,?,?,?,NULL,23)").run(
    chat.sessionId,hidden,id,JSON.stringify({body:{kind:'message',role:'assistant',blocks:[{type:'text',text:'机密结果'}]}}),turn)
  insert('own',0,'turn-task')
  insert('other',0,'turn-casual')
  insert('hidden',1,'turn-task')
  const page=taskPage(home,{workspaceId,profileKey})
  assert.equal(page.sessions[0].jobs.length,1)
  assert.equal(page.sessions[0].jobs[0].resultItemId,'own')
  assert.doesNotMatch(JSON.stringify(page),/机密结果/)
})


test('A turn ending is not itself evidence of a successful execution',t=>{
  const {home,workspaceId,add,db}=project(t)
  const chat=add(),turn=journal(db,chat)
  for(const [key,outcome] of [['a','failure'],['b','cancellation'],['c',null],['d','success']]){
    turn(key,'/出处 测试','completed')
    db.prepare("UPDATE journal_items SET payload_json=json_set(payload_json,'$.body.outcome',?) WHERE item_id=?").run(outcome,'turn-'+key)
  }
  const page=taskPage(home,{workspaceId})
  assert.deepEqual(page.sessions[0].jobs.map(j=>j.status),['completed','unverified','stopped','failed'])
})


test('The idle project registry is readable after SQLite checkpoints and closes its WAL, without creating files',t=>{
  const {home,profile,add,workspaceId,profileKey}=project(t)
  const {sessionId}=add()
  const path=join(home,'profiles',profile,'profile-state.db')
  const folder=join(home,'profiles',profile)
  const temp=join(folder,'checkpoint.db')
  fs.copyFileSync(path,temp)
  const db=new DatabaseSync(temp)
  db.exec('PRAGMA journal_mode=WAL;PRAGMA wal_checkpoint(TRUNCATE)')
  db.close()
  fs.renameSync(temp,path)
  const files=fs.readdirSync(folder)
  assert.equal(fs.existsSync(path+'-wal'),false)
  const page=taskPage(home,{workspaceId,profileKey})
  assert.equal(page.sessions[0]?.sessionId,sessionId)
  assert.equal(fs.existsSync(path+'-wal'),false)
  assert.deepEqual(fs.readdirSync(folder),files)
})


test('A host-withdrawn request retains its own deadline instead of inheriting completion time',t=>{
  const {home,workspaceId,add,db}=project(t)
  const chat=add(),turn=journal(db,chat)
  turn('timed','/出处 主题','completed',{state:'withdrawn'})
  db.prepare("UPDATE journal_items SET payload_json=json_set(payload_json,'$.body.completedAt',300505) WHERE item_id='turn-timed'").run()
  assert.equal(taskPage(home,{workspaceId}).sessions[0].jobs[0].status,'expired')
})


test('An actual multi-step plan inside a normal team prompt is an execution, hidden plans and casual messages are not',t=>{
  const {home,db,add,profileKey,workspaceId}=project(t)
  const chat=add(),turn=journal(db,chat)
  turn('team','小组请核实反馈','running')
  turn('chat','普通问答','completed')
  turn('hidden','旧消息','completed')
  const plan=(name,hidden=0)=>db.prepare("INSERT INTO journal_items VALUES(?,'current',23,1,?,0,'status',NULL,NULL,0,?,?,?,NULL,23)").run(
    chat.sessionId,hidden,'plan-'+name,JSON.stringify({body:{kind:'status',presentation:'plan-document',text:'- [x] 机密分工'}}),'turn-'+name)
  plan('team')
  plan('hidden',1)
  const jobs=taskPage(home,{workspaceId,profileKey}).sessions[0].jobs
  assert.deepEqual(jobs.map(j=>[j.kind,j.id,j.status]),[['team','turn-team','unverified']])
  assert.doesNotMatch(JSON.stringify(jobs),/机密分工|小组请核实反馈/)
})

test('A failed task links to the host error without disclosing its content to the task list',t=>{
  const {home,db,add,profileKey,workspaceId}=project(t)
  const chat=add(),turn=journal(db,chat)
  turn('bad','/出处 找数字','completed')
  db.prepare("UPDATE journal_items SET payload_json=json_set(payload_json,'$.body.outcome','failure') WHERE item_id='turn-bad'").run()
  db.prepare("INSERT INTO journal_items VALUES(?,'current',23,1,0,0,'status',NULL,NULL,0,?,?,?,NULL,23)").run(
    chat.sessionId,'reason',JSON.stringify({body:{kind:'status',tone:'error',text:'具体原因'}}),'turn-bad')
  const page=taskPage(home,{workspaceId,profileKey})
  assert.equal(page.sessions[0].jobs[0].resultItemId,'reason')
  assert.doesNotMatch(JSON.stringify(page),/具体原因/)
})
