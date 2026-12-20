'use strict'
const { randomUUID, createHash } = require('node:crypto')
const { join, basename } = require('node:path')
const fs = require('node:fs')

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i
const modes = {smart:'自动分工',roundtable:'自由圆桌',discussion:'全员讨论',mention:'仅点名',
  independent:'独立作答',debate:'辩论共识',team:'团队自治'}
const members = [
  {id:'lead',name:'规划员',role:'解释需求，提出可执行步骤，指出待确认的条件。'},
  {id:'review',name:'评审员',role:'独立核对依据，找出遗漏和风险，提出验证方式。'}
]
const starter = {title:'本机小组',mode:'smart',members}
const string = value => typeof value === 'string' ? value.trim() : ''

function identity(m) {
  const name=string(m?.name), role=string(m?.role)
  if (!/^[\p{L}\p{N}_-]{1,12}$/u.test(name))
    throw Error('成员名称限 1 至 12 个字，可用文字、数字、下划线或短横线。')
  if (!role || [...role].length > 200) throw Error('请给每位成员填写 1 至 200 字的职责。')
  return {name,role}
}

function cleanTeam(value) {
  const title = string(value?.title), mode = value?.mode
  if (!title || [...title].length > 40) throw Error('团队名称需要 1 至 40 个字符。')
  if (typeof mode !== 'string' || !Object.hasOwn(modes,mode)) throw Error('请选择协作方式。')
  if (!Array.isArray(value.members) || value.members.length < 2 || value.members.length > 6)
    throw Error('团队需要 2 至 6 位成员。')
  const used = new Set(['全体','全体成员','everyone'])
  const roster = value.members.map((m,index) => {
    const {name,role}=identity(m)
    if (used.has(name.toLowerCase())) throw Error('成员不能重名，也不能使用全体称呼。')
    used.add(name.toLowerCase())
    // External providers, endpoints, tools and approval settings never cross this boundary.
    const id = index < 2 && name===members[index].name ? members[index].id : 'member-'+index
    const value={id,name,role}
    if(typeof m.model==='string'&&m.model.length<=252&&!/[\s()]/.test(m.model)&&m.model)value.model=m.model
    if(typeof m.botId==='string'&&uuid.test(m.botId)&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(m.folder)) {
      value.botId=m.botId
      value.folder=m.folder
    }
    return value
  })
  return {title,mode,members:roster}
}

function read(file, otherwise) {
  try { return JSON.parse(fs.readFileSync(file,'utf8')) }
  catch (e) { if (e.code==='ENOENT') return otherwise; throw Error('记录无法读取，原文件已保留。') }
}
function save(file,value) {
  const tmp = file+'.'+randomUUID()+'.tmp'
  try {
    fs.writeFileSync(tmp, JSON.stringify(value), {mode:0o600,flag:'wx'})
    fs.renameSync(tmp,file)
  } catch {
    try { fs.unlinkSync(tmp) } catch {}
    throw Error('未能保存，请检查磁盘空间与目录权限。')
  }
}
function teams(scope) {
  const data = read(join(scope.base,'teams.json'),[])
  if (!Array.isArray(data)) throw Error('团队记录无法读取。')
  return data.map(t => ({...cleanTeam(t),id:t.id}))
}
function saveTeam(scope,value) {
  const next = cleanTeam(value), all = teams(scope)
  const id = value.id ?? randomUUID()
  if (value.id!==undefined && !all.some(t=>t.id===id)) throw Error('团队已变更，请重新打开项目。')
  if (all.some(t=>t.title===next.title && t.id!==id)) throw Error('已有同名团队，请换一个名称。')
  const saved = {...next,id}
  save(join(scope.base,'teams.json'),[saved,...all.filter(t=>t.id!==id)])
  if(scope.teamRevision) save(scope.teamRevision,randomUUID())
  return saved
}
function removeTeam(scope,id) {
  const all=teams(scope)
  if(!uuid.test(id) || !all.some(t=>t.id===id)) throw Error('没有找到这个团队。')
  const next=all.filter(t=>t.id!==id)
  save(join(scope.base,'teams.json'),next)
  if(scope.teamRevision) save(scope.teamRevision,randomUUID())
  return next
}
function dateOf(t) {
  const n = t.finishedAt ?? t.startedAt ?? t.createdAt
  return Number.isFinite(n) && n> -978307200 && n<8.64e12 ? Math.round((n+978307200)*1000) : 0
}
function plainReplies(turn) {
  if (!Array.isArray(turn.replies)) return []
  return turn.replies.filter(r=>string(r?.text)).map(r=>({
    name:string(r.member?.name)||'成员',text:r.text,summary:r.summary===true
  }))
}
function asRow(t) {
  if (!t || t.state!=='complete') return null
  const replies=plainReplies(t)
  const q = t.isMemberPost ? '' : string(t.question)
  const a = replies.length ? replies.map(r=>r.name+'\n'+r.text).join('\n\n') : string(t.answer)
  return a ? {q,a,time:dateOf(t),...(replies.length?{replies}:{})} : null
}

// Native archives are atomically replaced by the Swift app. Open only known files,
// and return an allowlisted projection, never the archive, drafts, attachments or tool results.
async function nativeArchive(folder) {
  const file = join(folder,'conversations.json')
  let doc
  try {
    const source=await fs.promises.open(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW)
    try {
      const info=await source.stat()
      if (!info.isFile() || info.size>128*1024*1024) throw Error()
      doc=JSON.parse(await source.readFile('utf8'))
    } finally {await source.close()}
    if (!Array.isArray(doc.chats) || doc.version!==1) throw Error()
  } catch(e) {
    if (e.code==='ENOENT') return {chats:[]}
    throw Error('无法读取旧会话，请检查旧版会话文件。')
  }
  const privatePaths = Object.keys(read(join(folder,'memory-only-workspaces.json'),{}))
  function canonical(p) { try { return fs.realpathSync(p) } catch { return p } }
  const hidden = new Set(privatePaths.flatMap(p=>[p,canonical(p)]))
  doc.chats=doc.chats.filter(chat=>chat && uuid.test(chat.id) && !chat.privateSession &&
    Array.isArray(chat.turns) && !hidden.has(chat.workspace) && (!hidden.size || !hidden.has(canonical(chat.workspace))))
  return doc
}
async function nativeRoster(folder) {
  const doc=await nativeArchive(folder)
  const choices=new Map(), agents=[]
  function add(group) {
    try {
      const value=cleanTeam({...group,members:group.members.map(identity)})
      choices.set(JSON.stringify(value),value)
    } catch { /* Incomplete groups remain available as conversations. */ }
  }
  if(Array.isArray(doc.templates)) {
    for(const t of doc.templates) if(t?.group) add({...t.group,title:t.name||t.group.title})
  }
  for(const c of doc.chats) if(c.group) add(c.group)
  if(Array.isArray(doc.personalAgents)) {
    for(const member of doc.personalAgents) {
      try {agents.push(identity(member))} catch { /* Legacy profile without a usable identity. */ }
    }
  }
  return {teams:[...choices.values()],agents}
}
async function nativeChats(folder) {
  const {chats}=await nativeArchive(folder)
  const list=[]
  for (const chat of chats) {
    const rows = chat.turns.map(asRow).filter(Boolean)
    if (!rows.length) continue
    let team
    if (chat.group) {
      try { team=cleanTeam({...chat.group,members:chat.group.members.map(identity)}) } catch {}
    }
    const title = (string(chat.customTitle)||string(chat.group?.title)||string(chat.contact?.member?.name)||
      rows[0].q||'已存对话').replace(/\s+/g,' ').slice(0,80)
    const item = {id:chat.id,title,folder:basename(string(chat.workspace)),count:rows.length,
      time:rows.at(-1).time || dateOf(chat),group:!!chat.group,team,rows}
    item.version=createHash('sha256').update(JSON.stringify(item)).digest('hex')
    list.push(item)
  }
  return list.sort((a,b)=>b.time-a.time)
}

module.exports={read,save,uuid,modes,starter,cleanTeam,teams,saveTeam,removeTeam,nativeRoster,nativeChats}
