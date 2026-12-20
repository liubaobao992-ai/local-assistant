'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {randomUUID}=require('node:crypto')
const {serveShared}=require('../src/remote.cjs')
const sample=(id,role,text)=>({id,role,blocks:[{type:'text',text}]})
const prior=[sample('orca:first','user','/chat 相同问题'),sample('answer-1','assistant','旧答复')]

test('A free send slot before model startup is not an answer, even on identical repeat questions',async()=>{
  const {sharedTranscript,deviceProgress}=await import('../src/assistant.js')
  const request={key:'orca:second'}
  const track=(m,busy)=>deviceProgress(request,m,sharedTranscript(m),busy)
  assert.equal(track(prior,false).done,false)
  const waiting=[...prior,sample('orca:second','user','/chat 相同问题')]
  assert.equal(track(waiting,false).active,true)
  assert.equal(track(waiting,false).done,false)
  const streaming=[...waiting,sample('answer-2','assistant','新答复')]
  assert.equal(track(streaming,true).done,false)
  assert.equal(track(streaming,false).done,true)
  assert.equal(sharedTranscript(streaming).at(-1).a,'新答复')
  const other=[...streaming,sample('orca:third','user','下一问')]
  assert.deepEqual(track(other,true),{active:false,answered:true,done:true})
})
test('Sharing excludes onboarding, plan-only events and turns outside the window',async()=>{
  const {sharedTranscript}=await import('../src/assistant.js')
  const setup=[sample('boot','user','Orca: you were just created.'),sample('hi','assistant','你好')]
  const plan={role:'assistant',blocks:[{type:'text',text:'计划',presentation:'plan-document'}]}
  assert.deepEqual(sharedTranscript([...setup,prior[0],plan]),[])
  const turns=Array.from({length:26},(_,i)=>[sample(String(i),'user','问题'+i),plan,sample('a'+i,'assistant','答复'+i)]).flat()
  const rows=sharedTranscript(turns)
  assert.equal(rows.length,24)
  assert.equal(rows[0].q,'问题2')
  assert.equal(rows[23].a,'答复25')
})
test('A late response cannot finish another device turn, failure and stop states are explicit',()=>{
  const thread=randomUUID(),current=randomUUID()
  const rows=[{thread,q:'A',a:'B'}]
  const server=serveShared({thread,root:__dirname,model:'local',read:()=>rows,busy:()=>false})
  const state=()=>server.reply('GET','/v1/state')[1].chats[0]
  server.begin(current,'请求',true)
  server.finish(randomUUID())
  assert.equal(state().state,'working')
  assert.equal(state().canSend,false)
  server.finish(current,'failed')
  assert.equal(state().state,'failed')
  assert.ok(state().activity.includes('未确认'))
  assert.equal(server.reply('GET','/v1/chats/'+thread)[1].messages.length,2)
  server.begin(current,'请求',true)
  server.finish(current,'stopped')
  assert.equal(state().state,'stopped')
  rows.push({thread,q:'新问题',a:'新答复'})
  assert.equal(state().state,'complete')
})
