const test = require('node:test')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { join } = require('node:path')
const fs = require('node:fs')
const { tmpdir } = require('node:os')
const { saveTeam,teams,removeTeam,nativeChats,nativeRoster,
        modes,starter,cleanTeam } = require('../src/library.cjs')
const { context,request,config } = require('../src/session.cjs')
const { serveShared } = require('../src/remote.cjs')

function project(t) {
  const base=fs.mkdtempSync(join(tmpdir(),'studio-lib-'))
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}))
  return {base,dir:base}
}
const sourceMember={name:'主编',role:'核对标题',settings:{tools:'inherit',provider:'codex',account:'secret'}}
const team={mode:'mention',title:'项目组',members:[sourceMember,{name:'校对',role:'检查错字'}]}
const question={state:'complete',question:'时间？',answer:'下午三点',finishedAt:800000000,steps:[{command:'secret'}]}
function entry(overrides={}) {
  return {id:randomUUID(),turns:[question],workspace:'/normal',...overrides}
}

test('Native preview excludes private workspaces and never copies drafts or execution authority',async t=>{
  const ctx=project(t)
  const file=join(ctx.base,'conversations.json')
  const doc={version:1,chats:[
    entry({privateSession:true}),entry({workspace:'/private-example'}),
    entry({draft:'secret',group:team,turns:[question,{...question,state:'working'},{...question,state:'stopped'}]})
  ],personalAgents:[sourceMember],templates:[{name:'编辑小组',group:team}]}
  const original=JSON.stringify(doc)
  fs.writeFileSync(file,original)
  fs.writeFileSync(join(ctx.base,'memory-only-workspaces.json'),JSON.stringify({'/private-example':[]}))
  const items=await nativeChats(ctx.base)
  const host=context(ctx.base,randomUUID(),ctx.base)
  const list=await request(host,'archive')
  assert.equal(list.length,1)
  assert.equal(list[0].count,1)
  assert.equal(items[0].time,1778307200000)
  assert.ok(!('rows' in list[0]))
  const preview={rows:await request(host,'preview',list[0])}
  assert.equal(preview.rows[0].a,'下午三点')
  const catalog=await nativeRoster(ctx.base)
  assert.equal(catalog.teams.length,2)
  assert.equal(catalog.teams[0].title,'编辑小组')
  assert.deepEqual(catalog.agents,[{name:'主编',role:'核对标题'}])
  assert.doesNotMatch(JSON.stringify([catalog,preview]),/secret|provider|inherit|command/)
  assert.equal(fs.existsSync(join(ctx.dir,'turns.json')),false)
  assert.equal(fs.readFileSync(file,'utf8'),original)
  doc.chats[2].turns[0]={...question,answer:'已更新'}
  fs.writeFileSync(file,JSON.stringify(doc))
  await assert.rejects(request(host,'preview',list[0]),/已变更/)
  assert.equal(fs.existsSync(join(ctx.dir,'turns.json')),false)
})

test('Team editor snapshots do not mutate old conversations or grant imported permissions', t=>{
  const ctx=project(t), captured=saveTeam(ctx,team)
  assert.equal(teams(ctx).length,1)
  assert.throws(()=>saveTeam(ctx,{...team,members:[sourceMember,sourceMember]}))
  assert.throws(()=>cleanTeam({...team,mode:'toString'}))
  assert.throws(()=>cleanTeam({...team,members:[sourceMember]}))
  assert.throws(()=>cleanTeam({...team,members:[sourceMember,{name:'全体',role:'x'}]}))
  saveTeam(ctx,{...captured,title:'新版'})
  assert.equal(teams(ctx)[0].title,'新版')
  removeTeam(ctx,captured.id)
  assert.equal(teams(ctx).length,0)
  assert.equal(captured.title,team.title)
  assert.equal(fs.statSync(join(ctx.base,'teams.json')).mode & 0o777,0o600)
  assert.ok(!JSON.stringify(captured).includes('secret'))
  for (const mode of Object.keys(modes)) assert.equal(cleanTeam({...team,mode}).mode,mode)
  assert.deepEqual(cleanTeam(starter),starter)
})

test('A paired client sees at most 24 completed rounds from the selected thread and cannot approve or stop a Mac job',()=>{
  const thread=randomUUID(), other=randomUUID(), job=randomUUID()
  const rows=[{thread:other,q:'secret',a:'secret'},...Array.from({length:30},(_,i)=>({thread,q:'q'+i,a:'a'+i,mode:'direct'}))]
  const stopped=[]
  const hub=serveShared({thread,root:__dirname,model:'local',read:()=>rows,busy:()=>false,stop:id=>stopped.push(id)})
  const [status,data]=hub.reply('GET','/v1/state')
  assert.equal(status,200)
  assert.equal(data.chats.length,1)
  assert.equal(hub.reply('GET','/v1/chats/'+other)[0],404)
  assert.equal(hub.reply('GET','/v1/chats/'+thread)[1].messages.length,48)
  hub.begin(job,'本机任务',false)
  assert.equal(hub.reply('POST','/v1/decision',{chat:thread,id:job,allow:true})[0],403)
  assert.equal(hub.reply('POST','/v1/stop',{chat:thread,turn:job})[0],409)
  hub.cancelRemote()
  assert.deepEqual(stopped,[])
  hub.begin(job,'设备任务',true)
  assert.equal(hub.reply('POST','/v1/stop',{chat:thread,turn:other})[0],409)
  assert.equal(hub.reply('POST','/v1/stop',{chat:thread,turn:job})[0],200)
  assert.deepEqual(stopped,[job])
})

test('Repeated mobile messages cannot re-execute even after reopening a shared thread',t=>{
  const thread=randomUUID(), requestID=randomUUID(), sent=[]
  const receipts=join(project(t).base,'accepted.json')
  const config={receipts,thread,root:__dirname,model:'local',read:()=>[],busy:()=>false,start:(...args)=>sent.push(args)}
  const msg={chat:thread,text:'你好',requestID,tools:'inherit',workspace:'/',provider:'openai'}
  const hub=serveShared(config)
  for(const payload of [msg,{...msg,requestID:requestID.toUpperCase()}]) {
    assert.equal(hub.reply('POST','/v1/message',payload)[0],200)
  }
  assert.doesNotMatch(fs.readFileSync(receipts,'utf8'),/你好/)
  const restarted=serveShared(config)
  restarted.reply('POST','/v1/message',msg)
  assert.deepEqual(sent,[['你好',requestID]])
})

test('Orca owns all message storage, session preferences are scoped and stale edits fail',async t=>{
  const {base}=project(t),id=randomUUID()
  assert.throws(()=>context(base,'../escape'))
  const a=context(base,id),same=context(base,id),b=context(base,randomUUID())
  const change=(ctx,revision,data)=>request(ctx,'change',{revision,...data})
  await change(a,0,{type:'memory',notes:'甲',history:['private']})
  assert.equal(config(same).notes,'甲')
  assert.equal(config(b).notes,'')
  await assert.rejects(change(same,0,{type:'memory',notes:''}),/更新/)
  const task=await change(a,1,{type:'task',title:'检查'})
  await change(same,2,{type:'toggle',id:task.tasks[0].id})
  assert.equal(config(a).tasks[0].done,true)
  await change(a,3,{type:'steps',steps:['资料','摘要']})
  await change(a,4,{type:'behavior',instruction:'简短',limit:2048,quality:'echo ok'})
  await assert.rejects(change(a,5,{type:'steps',steps:Array(9).fill('repeat')}))
  assert.deepEqual(config(same).steps,['资料','摘要'])
  assert.doesNotMatch(fs.readFileSync(a.file,'utf8'),/private|history/)
  assert.equal(fs.existsSync(join(a.base,'chats')),false)
  fs.writeFileSync(join(base,'orca-profile-index.json'),JSON.stringify({activeProfileId:'other'}))
  assert.equal(config(context(base,id)).notes,'')
  await assert.rejects(request(a,'get'),/配置已切换/)
})
test('Bot membership can store a local model but no credentials or provider',()=>{
  const m={...sourceMember,botId:randomUUID(),folder:'bot-1',model:'local/selected'}
  const saved=cleanTeam({...team,members:[m,team.members[1]]}).members[0]
  assert.equal(saved.botId,m.botId)
  assert.equal(saved.model,m.model)
  assert.equal(saved.settings,undefined)
  assert.equal(cleanTeam({...team,members:[{...m,folder:'../escape'},team.members[1]]}).members[0].botId,undefined)
})
test('A workflow template shares only its title and steps, never chat data', async t=>{
  const {base}=project(t), source=context(base,randomUUID()), target=context(base,randomUUID())
  const body={name:'资料复核',steps:['读取','复核'],notes:'private',chatID:source.id}
  await request(source,'workflow',body)
  const [item]=(await request(target,'get')).workflows
  assert.deepEqual(item.steps,body.steps)
  assert.equal(item.notes,undefined)
  assert.equal(item.chatID,undefined)
  assert.deepEqual(config(target).steps,[])
  await assert.rejects(request(target,'workflow',body),/已使用|未使用/)
  await request(target,'workflow',{remove:item.id})
  assert.equal((await request(source,'get')).workflows.length,0)
})
