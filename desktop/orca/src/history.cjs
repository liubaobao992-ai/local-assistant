'use strict'
const fs = require('node:fs')
const {join, isAbsolute, basename} = require('node:path')
const {pathToFileURL} = require('node:url')
const {createHash} = require('node:crypto')
const {uuid} = require('./library.cjs')
const MiB=1024*1024
const validId=value=>typeof value==='string'&&uuid.test(value)
const validTime=value=>Number.isSafeInteger(value)&&value>0&&value<8640000000000000
const sameWorkspace=(doc,scope)=>doc.cwd===scope.cwd&&Array.isArray(doc.workspace)&&
  doc.workspace.length===2&&doc.workspace[0]===scope.stat.dev&&doc.workspace[1]===scope.stat.ino

// Read only Orca's live stores. Never create, migrate, cache or fall back to a
// backup of a profile, transcript or adapter. Missing evidence means no match.
function readJson(file,limit=MiB,budget) {
  const {O_RDONLY,O_NOFOLLOW,O_NONBLOCK}=fs.constants
  const fd=fs.openSync(file,O_RDONLY|O_NOFOLLOW|O_NONBLOCK)
  try {
    const info=fs.fstatSync(fd)
    if(!info.isFile()||info.nlink!==1||info.size>limit||info.size===0)throw Error()
    if(budget){
      if(info.size>budget.remaining)throw Error()
      budget.remaining-=info.size
    }
    // A growing file cannot turn a bounded read into an unbounded one. The
    // writers replace files atomically. Discard a snapshot replaced mid-read.
    const bytes=Buffer.allocUnsafe(info.size)
    if(fs.readSync(fd,bytes,0,info.size,0)!==info.size)throw Error()
    const current=fs.lstatSync(file)
    if(current.dev!==info.dev||current.ino!==info.ino||current.size!==info.size||
       current.ctimeMs!==info.ctimeMs||current.nlink!==1)throw Error()
    return JSON.parse(bytes.toString('utf8'))
  } finally { fs.closeSync(fd) }
}

function activeProfile(home) {
  const {activeProfileId:id,profiles}=readJson(join(home,'orca-profile-index.json'))
  if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,128}$/.test(id)||
     !Array.isArray(profiles)||profiles.filter(p=>p?.id===id).length!==1)throw Error()
  return id
}

function directory(home,...parts) {
  let path=home
  for(const name of parts){
    path=join(path,name)
    if(!fs.lstatSync(path).isDirectory())throw Error()
  }
  return path
}

function query(file,sql,...args) {
  const info=fs.lstatSync(file)
  if(!info.isFile()||info.nlink!==1)throw Error()
  // Even a read-only SQLite handle can create -wal/-shm files when opening a
  // dormant WAL database. Only consult a WAL store already opened by Orca.
  const sidecar=suffix=>fs.lstatSync(file+suffix,{throwIfNoEntry:false})
  const wal=sidecar('-wal'),shm=sidecar('-shm')
  let checkpoint=false
  if(sidecar('-journal'))throw Error()
  if(wal||shm){
    if(!wal?.isFile()||!shm?.isFile()||wal.nlink!==1||shm.nlink!==1)throw Error()
  } else {
    const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW)
    try {
      const version=Buffer.alloc(2)
      // SQLite file header bytes 18 and 19 are the write and read versions.
      if(fs.readSync(fd,version,0,2,18)!==2)throw Error()
      // The host checkpoints and closes its project catalog while idle.
      // A read of that stable main file must never revive -wal or -shm.
      // The shared chat journal still requires its live WAL owner.
      checkpoint=basename(file)==='profile-state.db'&&version[0]===2&&version[1]===2
      if(!checkpoint&&(version[0]!==1||version[1]!==1))throw Error()
    } finally { fs.closeSync(fd) }
  }
  const {DatabaseSync}=require('node:sqlite')
  const source=checkpoint?pathToFileURL(file).href+'?mode=ro&immutable=1':file
  const db=new DatabaseSync(source,{readOnly:true,timeout:40})
  try {
    db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF')
    const result=db.prepare(typeof sql==='function'?sql(db):sql).all(...args)
    if(checkpoint){
      const current=fs.lstatSync(file)
      if(current.dev!==info.dev||current.ino!==info.ino||current.nlink!==1||current.size!==info.size||
        current.ctimeMs!==info.ctimeMs||
        sidecar('-wal')||sidecar('-shm')||sidecar('-journal'))throw Error()
    }
    return result
  } finally { db.close() }
}

// Match a registered local folder or checkout before inspecting its filesystem.
// An exact worktree ID includes the instance suffix even if two share a path.
function workspace(home,profile,workspaceId) {
  if(typeof workspaceId!=='string'||workspaceId.length>4096||workspaceId.includes('\0'))throw Error()
  const folder=workspaceId.startsWith('folder:')
  const separator=workspaceId.indexOf('::')
  const id=folder?workspaceId.slice(7):workspaceId.slice(0,separator)
  if(!id||(!folder&&(separator<1||/[:|]/.test(id))))throw Error()
  const file=join(directory(home,'profiles',profile),'profile-state.db')
  const rows=query(file,`
    SELECT json_extract(w.value,'$.folderPath') AS folderPath,
           json_extract(w.value,'$.path') AS repoPath,
           EXISTS (SELECT 1 FROM profile_state_documents t,json_each(t.payload) m
                   WHERE t.domain='worktreeMeta' AND m.key=?) AS known
    FROM profile_state_documents d,json_each(d.payload) w
    WHERE d.domain=? AND json_extract(w.value,'$.id')=?
      AND json_extract(w.value,'$.connectionId') IS NULL
      AND coalesce(json_extract(w.value,'$.executionHostId'),'local')='local'
      AND json_extract(w.value,'$.orcadRetained') IS NULL
      AND coalesce(json_extract(w.value,'$.memoryOnly'),0)=0
      AND coalesce(json_extract(w.value,'$.privateSession'),0)=0
      AND coalesce(json_extract(w.value,'$.isArchived'),0)=0
      AND coalesce(json_extract(w.value,'$.archived'),0)=0
      AND json_extract(w.value,'$.archivedAt') IS NULL
      AND json_extract(w.value,'$.botOwner') IS NULL
      AND EXISTS (SELECT 1 FROM profile_state_meta WHERE key='profile_id' AND value=?)
    LIMIT 2`,workspaceId,folder?'folderWorkspaces':'repos',id,profile)
  if(rows.length!==1)throw Error()
  const path=folder?rows[0].folderPath:workspaceId.slice(separator+2).replace(/::workspace:[0-9a-f-]{36}$/,'')
  if(!isAbsolute(path)||(!folder&&!rows[0].known&&workspaceId!==id+'::'+rows[0].repoPath))throw Error()
  const cwd=fs.realpathSync(path)
  const stat=fs.statSync(cwd)
  if(cwd==='/'||!stat.isDirectory())throw Error()
  return {kind:folder?'folder':'git-worktree',cwd,stat}
}

// The domain is shared by profiles. The native ID is only an adapter lookup
// key and must never reach the renderer. Only select metadata, never prompts.
const pageSize=120
function candidates(home,workspaceId,kind,sessionId,withActivity,board=false,cursor=null) {
  return query(join(home,'agent-session-domain.db'),db=>{
    const has=(table,column)=>db.prepare('SELECT 1 FROM pragma_table_info(?) WHERE name=?').get(table,column)
    // Current Orca stores a permanent deletion marker for the whole /clear
    // lineage. Key-only stores can still reject the per-session tombstone.
    const deleted=has('agent_session_store_meta','value')?`
      AND r.session_id NOT IN (
        SELECT d.value FROM agent_session_store_meta m, json_each(
          CASE WHEN json_valid(m.value) THEN m.value END,'$.sessionIds') d
        WHERE m.key GLOB 'chat.deleted:*' AND d.type='text')`:''
    // A ready journal that has never held even one item can own a stash.
    // A reset sequence alone is not evidence of an unused conversation.
    const pristine=withActivity?` OR (c.last_sequence=0
      ${has('journal_chat_state','context_boundary')?'AND c.context_boundary=0':''}
      AND json_extract(r.record_json,'$.lastTurn') IS NULL
      AND json_extract(r.record_json,'$.rewind') IS NULL
      AND json_extract(r.record_json,'$.conversationCommand') IS NULL
      AND NOT EXISTS (SELECT 1 FROM journal_items i WHERE i.session_id=c.session_id)
      AND NOT EXISTS (SELECT 1 FROM journal_removed_turns t WHERE t.session_id=c.session_id))`:''
    return `
    SELECT r.session_id AS sessionId,r.adopted_native_id AS nativeId,c.epoch AS epoch,
           c.last_sequence=0 AS pristine,
           json_extract(r.record_json,'$.createdAt') AS createdAt,
           json_extract(r.record_json,'$.launchDirectory') AS launchDirectory,
           CASE WHEN json_type(r.record_json,'$.conversationName')='text'
                THEN substr(json_extract(r.record_json,'$.conversationName'),1,120) END AS title,
           max(c.last_activity_at,coalesce(json_extract(r.record_json,'$.updatedAt'),0),
               coalesce(json_extract(r.record_json,'$.createdAt'),0)) AS updatedAt
      FROM agent_session_records r JOIN journal_chat_state c ON c.session_id=r.session_id
     WHERE c.workspace_id=? AND c.epoch IS NOT NULL AND c.epoch<>''
       ${sessionId?'AND c.session_id=?':''}
       AND json_valid(r.record_json)
       AND length(r.session_id)=36 AND (length(r.adopted_native_id)=36
         ${withActivity?`OR (r.adopted_native_id IS NULL AND c.last_sequence=0
           AND json_extract(r.record_json,'$.accountHome.variable')='STUDIO_ACCOUNT_HOME'
           AND json_extract(r.record_json,'$.accountHome.path')=?
           AND json_type(r.record_json,'$.providerHandleChain')='array'
           AND json_array_length(r.record_json,'$.providerHandleChain')=0)`:''})
       AND json_extract(r.record_json,'$.sessionId')=r.session_id
       AND json_extract(r.record_json,'$.provider')='studio-local'
       AND (launchDirectory IS NULL OR (typeof(launchDirectory)='text' AND length(launchDirectory)<=4096))
       AND updatedAt BETWEEN 1 AND 8639999999999999
       AND json_extract(r.record_json,'$.location.executionHostId')='local'
       AND json_extract(r.record_json,'$.location.wslDistro') IS NULL
       AND json_extract(r.record_json,'$.location.connectionId') IS NULL
       AND json_extract(r.record_json,'$.location.workspaceId')=c.workspace_id
       AND json_extract(r.record_json,'$.location.workspaceKind')=?
       AND coalesce(json_extract(r.record_json,'$.privateSession'),0)=0
       AND coalesce(json_extract(r.record_json,'$.memoryOnly'),0)=0
       AND coalesce(json_extract(r.record_json,'$.archived'),0)=0
       AND json_extract(r.record_json,'$.archivedAt') IS NULL
       AND json_extract(r.record_json,'$.subagentId') IS NULL
       AND json_extract(r.record_json,'$.parentSessionId') IS NULL
       AND json_extract(r.record_json,'$.forkedFrom') IS NULL
       AND coalesce(json_extract(r.record_json,'$.conversationCommand.command'),'')<>'clear'
       AND NOT EXISTS (SELECT 1 FROM agent_session_store_meta m
                       WHERE m.key IN ('journal.forgotten-chat:'||r.session_id,'chat.deleted:'||r.session_id))
       ${deleted}
       AND NOT EXISTS (SELECT 1 FROM journal_items x
                       WHERE x.session_id=r.session_id AND x.epoch=c.epoch AND x.context_clear=1)
       AND ((c.last_sequence>0 AND EXISTS (SELECT 1 FROM journal_items i
                    WHERE i.session_id=r.session_id AND i.epoch=c.epoch
                      AND i.root=1 AND i.hidden=0 AND i.subagent_row=0
                      AND i.kind='message' AND i.message_role IN ('user','assistant')
                      AND i.sequence>0 AND i.sequence<=c.last_sequence
                      AND NOT EXISTS (SELECT 1 FROM journal_removed_turns t
                                       WHERE t.session_id=i.session_id AND t.epoch=i.epoch
                                         AND t.turn_id=i.turn_id)))${pristine})
       ${cursor?'AND (updatedAt<? OR (updatedAt=? AND r.session_id>?))':''}
     ORDER BY updatedAt DESC,sessionId LIMIT ${board?pageSize+1:240}`
  },workspaceId,...(sessionId?[sessionId]:[]),...(withActivity?[join(home,'LocalAssistant','Native')]:[]),kind,...(cursor?[cursor[0],cursor[0],cursor[1]]:[]))
}

// A new panel has an Orca journal before it has a provider adapter. A saved
// task or stash can bind that pristine journal to this account and directory.
// Never create a binding on a read or reconstruct one from message content.
function bindPending(ctx) {
  if(!validId(ctx.id)||!ctx.home)return
  try {
    const {home,id,profile}=ctx
    if(activeProfile(home)!==profile)return
    const key=createHash('sha256').update(profile).digest('hex')
    const base=directory(home,'LocalAssistant',key)
    if(base!==ctx.base||fs.lstatSync(join(base,'bindings',id+'.json'),{throwIfNoEntry:false}))return
    const waiting=query(join(home,'agent-session-domain.db'),`
      SELECT c.workspace_id AS workspaceId FROM journal_chat_state c JOIN agent_session_records r
      ON r.session_id=c.session_id WHERE c.session_id=? AND c.last_sequence=0 AND r.adopted_native_id IS NULL`,id)
    if(waiting.length!==1)return
    const {workspaceId}=waiting[0],scope=workspace(home,profile,workspaceId)
    const [row]=candidates(home,workspaceId,scope.kind,id,true)
    if(!row?.pristine||row.nativeId!==null||!validTime(row.createdAt)||!validId(row.epoch)||
       (row.launchDirectory!=null&&row.launchDirectory!==scope.cwd)||activeProfile(home)!==profile)return
    const dir=join(base,'bindings')
    fs.mkdirSync(dir,{recursive:true,mode:0o700})
    directory(base,'bindings')
    fs.writeFileSync(join(dir,id+'.json'),JSON.stringify({version:1,owner:id,profile:key,workspaceId,
      epoch:row.epoch,createdAt:row.createdAt,cwd:scope.cwd,workspace:[scope.stat.dev,scope.stat.ino]}),
      {mode:0o600,flag:'wx'})
  }catch{} // Saving one's own task must not depend on the optional recent list.
}

// Never call context(), describe() or ACP here: they can create directories,
// load unrelated content, or acquire a workflow lease. Only project metadata
// for one already validated owner. No text, file names or native IDs escape.
function taskCount(doc,todos) {
  if(!Array.isArray(doc?.tasks)||doc.tasks.length>60)return 0
  const ids=new Set()
  let count=0
  for(const task of doc.tasks){
    if(!validId(task?.id)||ids.has(task.id)||typeof task.done!=='boolean'||
       typeof task.title!=='string'||!task.title.trim()||task.title.length>360)return 0
    ids.add(task.id)
    if(!task.done)count++
  }
  if(todos)for(const {id,title,done} of doc.tasks)todos.push({id,title,done})
  return count
}

function draftCount(doc,id,profileKey,workspaceId) {
  if(doc?.version!==1||doc.owner!==id||doc.profile!==profileKey||
     !Array.isArray(doc.items)||doc.items.length>32)return 0
  const ids=new Set()
  for(const item of doc.items){
    if(!validId(item?.id)||ids.has(item.id)||!validTime(item.time)||
       typeof item.text!=='string'||!item.text.trim()||item.text.length>32000||
       /\]\(orca-(?:paste|image):/.test(item.text))return 0
    // Plain text has no file scope. Never resolve the paths in a reference.
    if(item.refs!==undefined&&(!Array.isArray(item.refs)||!item.refs.length||
       item.refs.length>64||item.workspace!==workspaceId))return 0
    if(item.workspace!==undefined&&item.workspace!==workspaceId)return 0
    ids.add(item.id)
  }
  return ids.size
}

function progress(doc,id,scope,board) {
  if(doc?.version!==1||doc.owner!==id||!sameWorkspace(doc,scope)||!doc.workflow)return null
  const {status,updatedAt,steps,published=false}=doc.workflow
  if(!validId(doc.workflow.id)||typeof doc.workflow.task!=='string'||!doc.workflow.task.trim()||
     !validTime(updatedAt)||typeof published!=='boolean'||
     !['running','paused','failed','completed','interrupted'].includes(status)||
     !Array.isArray(steps)||!steps.length||steps.length>9||
     (steps.length===9&&steps[8]?.export!==true))return null
  let done=0
  for(const [n,step] of steps.entries()){
    if(typeof step?.title!=='string'||!step.title.trim())return null
    if(step.output==null||step.output==='')continue
    if(n!==done||typeof step.output!=='string'||!step.output.trim())return null
    done++
  }
  if(status==='completed'&&done!==steps.length)return null
  // "running" is the last recorded state, not proof that a worker is alive.
  return {done,total:steps.length,status,published,updatedAt,...(board?{id:doc.workflow.id}:{})}
}

function readActivity(home,scope,workspaceId,profileKey,row,budgets,board) {
  const id=row.sessionId
  function read(folder,limit){
    try {
      const dir=directory(home,'LocalAssistant',profileKey,folder)
      const doc=readJson(join(dir,id+'.json'),limit,budgets[folder])
      if(doc?.privateSession||doc?.memoryOnly||doc?.archived||
         (doc?.owner!==undefined&&doc.owner!==id)||
         (doc?.profile!==undefined&&doc.profile!==profileKey)||
         (doc?.workspaceId!==undefined&&doc.workspaceId!==workspaceId))return null
      return doc
    } catch (err) {
      if(board&&err?.code!=='ENOENT')budgets.partial=true
      return null
    }
  }
  const todos=board?[]:null
  const tasks=taskCount(read('sessions',256*1024),todos)
  if(board)return {todos,run:row.pristine?null:progress(read('continuity',8*MiB),id,scope,true),jobs:[]}
  const drafts=draftCount(read('drafts',16*MiB),id,profileKey,workspaceId)
  const run=row.pristine?null:progress(read('continuity',8*MiB),id,scope)
  return {tasks,drafts,run}
}

function list(home,data,withActivity,board=false) {
  const empty={sessions:[],profileKey:''}
  try {
    const {workspaceId,sessionId,profileKey:expected}=data
    if(!fs.lstatSync(home).isDirectory())return empty
    const profile=activeProfile(home)
    const profileKey=createHash('sha256').update(profile).digest('hex')
    if(expected!==undefined&&expected!==profileKey)return empty
    if(sessionId!==undefined&&(expected!==profileKey||!validId(sessionId)))return empty
    const cursor=board?data.cursor:null
    if(cursor!=null&&(!Array.isArray(cursor)||cursor.length!==2||!validTime(cursor[0])||
        !validId(cursor[1])||sessionId!==undefined||expected!==profileKey))return empty
    const scope=workspace(home,profile,workspaceId)
    let base
    try{base=directory(home,'LocalAssistant',profileKey)}
    catch(err){
      // During setup the registry can precede the first composer. Verify the
      // empty index without creating a profile store or accepting linked paths.
      if(!board||err?.code!=='ENOENT'||sessionId||cursor||
        candidates(home,workspaceId,scope.kind,undefined,true).length||activeProfile(home)!==profile)return empty
      return {sessions:[],profileKey,partial:false,cursor:null}
    }
    // The adapter directory is created on the first turn. Only an empty,
    // verified index may be read without it. A saved conversation or an
    // explicit reopen still requires the original evidence of ownership.
    const adapters=fs.lstatSync(join(base,'adapters'),{throwIfNoEntry:false})?
      directory(base,'adapters'):null
    const rows=candidates(home,workspaceId,scope.kind,sessionId,withActivity,board,cursor)
    const last=board&&rows.length>pageSize?rows[pageSize-1]:null
    if(last)rows.pop()
    if(!adapters&&!withActivity&&(sessionId!==undefined||rows.length))return empty
    // Independent per-request ceilings. One large (or damaged) shelf must
    // never exhaust the allowance for tasks, workflows or owner checks.
    const budgets={adapters:{remaining:4*MiB},sessions:{remaining:4*MiB},
      drafts:{remaining:16*MiB},continuity:{remaining:8*MiB}}
    const sessions=[]
    const admitted=[]
    let preview=false
    for(const row of rows){
      const {sessionId,nativeId,updatedAt}=row
      if(!validId(sessionId)||!validTime(updatedAt))continue
      try {
        let doc
        if(nativeId===null&&row.pristine&&withActivity){
          if(!validId(row.epoch)||!validTime(row.createdAt))continue
          if(board&&data.preview===true&&data.sessionId===sessionId&&
             (row.launchDirectory==null||row.launchDirectory===scope.cwd)){
            // A preview has a current local composer and a pristine journal,
            // never return any draft, label or other private data for this row.
            preview=true
            continue
          }
          const dir=directory(base,'bindings')
          doc=readJson(join(dir,sessionId+'.json'),32*1024,budgets.adapters)
          if(doc.version!==1||doc.workspaceId!==workspaceId||doc.profile!==profileKey||
             doc.epoch!==row.epoch||doc.createdAt!==row.createdAt)continue
        }else{
          if(!validId(nativeId)||!adapters)continue
          doc=readJson(join(adapters,nativeId+'.json'),MiB,budgets.adapters)
        }
        if(doc.owner!==sessionId||!sameWorkspace(doc,scope)||doc.privateSession||doc.memoryOnly||
           doc.archived||doc.parentSessionId||doc.subagentId||
           (row.launchDirectory!=null&&row.launchDirectory!==scope.cwd))continue
      } catch(err) { if(board&&err?.code!=='ENOENT')budgets.partial=true;continue }
      const title=row.title?.replace(/[\p{Cc}\p{Bidi_Control}\s]+/gu,' ').trim()||'未命名聊天'
      const item={sessionId,title,updatedAt}
      if(withActivity){
        const info=readActivity(home,scope,workspaceId,profileKey,row,budgets,board)
        if(board&&data.preview===true&&data.sessionId===sessionId)preview=true
        if(row.pristine&&(board?!info.todos.length:!info.tasks&&!info.drafts))continue
        Object.assign(item,info)
      }
      sessions.push(item)
      if(board)admitted.push([sessionId,row.epoch])
      else if(sessions.length===60)break
    }
    if(board&&admitted.length){
      const tasks=require('./task-journal.cjs')
      const hits=query(join(home,'agent-session-domain.db'),tasks.statement,JSON.stringify(admitted),workspaceId)
      if(tasks.apply(sessions,hits))budgets.partial=true
    }
    const current=fs.lstatSync(scope.cwd)
    if(!current.isDirectory()||current.dev!==scope.stat.dev||current.ino!==scope.stat.ino)return empty
    if(profile!==activeProfile(home))return empty
    if(board)return {sessions,profileKey,...(preview?{preview}:{}),partial:!!budgets.partial,cursor:last?[last.updatedAt,last.sessionId]:null}
    return {sessions,profileKey}
  } catch { return empty }
}

function history(home,data){return list(home,data,false)}
function activity(home,data){return list(home,data,true)}

function taskPage(home,data){return list(home,data,true,true)}

module.exports={history,activity,taskPage,bindPending}
