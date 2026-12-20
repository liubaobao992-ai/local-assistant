'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const net=require('node:net')
const {randomUUID}=require('node:crypto')
const {createChatMemory}=require('../src/chat-memory.cjs')
const {modelEnv}=require('../src/planning.cjs')

function fixture(overrides={}){
  let started=0,stopped=0,fail
  const key='a'.repeat(64),model='local/Test'
  const memory=createChatMemory('/unused',{
    check:async()=>model,
    launch:async()=>({model,port:24500,key,stop(){stopped++},onExit(cb){fail=cb;started++}}),
    ...overrides})
  const a={id:randomUUID(),base:'/tmp/聊天',memory}
  const b={...a,id:randomUUID()}
  return {a,b,key,model,memory,counts:()=>[started,stopped],fail:()=>fail()}
}
const live=()=>true
test('explicit opt-in, no chat data or secret passed to UI, no activation in other sessions',async t=>{
  const f=fixture()
  t.after(()=>f.memory.dispose())
  const {memory,a,b,key,model}=f
  assert.equal((await memory.action(a,{type:'check'},live)).model,model)
  assert.deepEqual(f.counts(),[0,0])
  assert.equal(Object.hasOwn(modelEnv(a),'STUDIO_SUSHI_PORT'),false)
  const value=await memory.action(a,{type:'start'},live)
  assert.deepEqual(value,{active:true,model,failed:false})
  assert.equal(JSON.stringify(value).includes(key),false)
  assert.equal(modelEnv(a).STUDIO_SUSHI_SESSION,key)
  assert.equal(modelEnv(b).STUDIO_SUSHI_SESSION,undefined)
  assert.equal(modelEnv({...a,base:'/tmp/其他'}).STUDIO_SUSHI_SESSION,undefined)
  const files=fs.readdirSync(process.env.STUDIO_MEMORY_DIR)
  assert.equal(files.length,1)
  const channel=process.env.STUDIO_MEMORY_DIR+'/'+files[0]
  assert.ok(fs.statSync(channel).isSocket())
  const viaSocket=await new Promise((resolve,reject)=>{
    const c=net.createConnection(channel)
    let v=''
    c.on('data',b=>v+=b).on('error',reject).on('end',()=>resolve(JSON.parse(v)))
  })
  assert.deepEqual(viaSocket,{key,port:24500})
  await memory.action(b,{type:'start'},live)
  assert.deepEqual(f.counts(),[1,0])
  await memory.action(a,{type:'stop'},live)
  assert.equal(modelEnv(a).STUDIO_SUSHI_SESSION,undefined)
  assert.equal(modelEnv(b).STUDIO_SUSHI_SESSION,key)
  assert.deepEqual(f.counts(),[1,0])
  await memory.action(b,{type:'stop'},live)
  assert.deepEqual(f.counts(),[1,1])
  assert.deepEqual(fs.readdirSync(process.env.STUDIO_MEMORY_DIR),[])
})
test('no silent fallback after helper failure, an explicit stop returns to the default',async t=>{
  const {memory,a,fail}=fixture()
  t.after(()=>memory.dispose())
  await memory.action(a,{type:'start'},live)
  fail()
  assert.throws(()=>modelEnv(a),/断开/)
  assert.equal(memory.status(a).failed,true)
  await memory.action(a,{type:'stop'},live)
  assert.equal(modelEnv(a).STUDIO_SUSHI_PORT,undefined)
})
test('no renderer-supplied paths, no late activation or changes while planning',async t=>{
  const f=fixture()
  t.after(()=>f.memory.dispose())
  const {memory,a}=f
  await assert.rejects(memory.action(a,{type:'start',url:'other'},live))
  await assert.rejects(memory.action({...a,planning:{}},{type:'start'},live))
  await assert.rejects(memory.action(a,{type:'start'},()=>false))
  assert.equal(memory.status(a).active,false)
  assert.deepEqual(f.counts(),[0,0])
})
test('a pinned service remains pinned',async t=>{
  const old=process.env.STUDIO_SUSHI_PORT
  process.env.STUDIO_SUSHI_PORT='18001'
  const {memory,a}=fixture()
  t.after(()=>{memory.dispose();if(old===undefined)delete process.env.STUDIO_SUSHI_PORT;else process.env.STUDIO_SUSHI_PORT=old})
  assert.equal((await memory.action(a,{type:'check'},live)).model,null)
  await assert.rejects(memory.action(a,{type:'start'},live))
  assert.equal(modelEnv(a).STUDIO_SUSHI_PORT,'18001')
})
