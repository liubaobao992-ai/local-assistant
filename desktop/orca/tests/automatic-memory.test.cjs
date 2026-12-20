'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const net=require('node:net')
const {join}=require('node:path')
const {randomUUID}=require('node:crypto')
const {createChatMemory}=require('../src/chat-memory.cjs')

const model='local/Pack'
const key='b'.repeat(64)
const live=()=>true
const delay=ms=>new Promise(r=>setTimeout(r,ms))
function host(t,opts={}){
  const data={start:0,stop:0,reads:0,route:'compact',budget:12}
  const engine=createChatMemory('/unused',{
    check:async()=>model,assess:async()=>{data.reads++;return {model,route:data.route,budget:data.budget,ram:64,available:18,pressure:1}},
    warm:async()=>false,
    launch:async(_path,auto)=>{data.start++;await delay(12)
      return {model,key,port:22444,budget:data.budget,stop(){data.stop++},onExit(cb){data.fail=cb}}},...opts
  })
  t.after(()=>engine.dispose())
  const add=async()=>{const ctx={base:'/tmp/App',id:randomUUID()};await engine.watch(ctx);return ctx}
  async function request(ctx,extra={}){
    const env=engine.transport(ctx)
    const socket=net.createConnection(join(process.env.STUDIO_MEMORY_DIR,'automatic'))
    t.after(()=>socket.destroy())
    return new Promise((resolve,reject)=>{
      socket.on('error',reject)
      socket.on('data',packet=>resolve({packet:JSON.parse(packet),close(){socket.destroy()}}))
      socket.write(JSON.stringify({scope:env.STUDIO_MEMORY_SCOPE,model,...extra})+'\n')
    })
  }
  return {engine,data,add,request}
}
test('空白聊天只注册私有通道，首次执行前不触发加载。双会话并用同一模型、不同状态',async t=>{
  const {engine,add,request,data}=host(t)
  const a=await add(), b=await add(),cold=await add()
  assert.equal(data.reads,0);assert.equal(data.start,0)
  assert.equal(engine.status(a).policy,'auto')
  const [one,two]=await Promise.all([request(a),request(b)])
  assert.deepEqual(one.packet,{port:22444,key});assert.deepEqual(two.packet,one.packet)
  assert.equal(data.start,1)
  assert.equal(engine.status(a).route,'compact')
  assert.equal(engine.status(cold).route,undefined)
  assert.ok(!JSON.stringify(engine.status(a)).includes(key))
  assert.equal(engine.transport(a).STUDIO_SUSHI_SESSION,undefined)
  await assert.rejects(engine.action(a,{type:'standard'},live))
  one.close();two.close();await delay(20)
  assert.equal(data.stop,0)
  await engine.action(a,{type:'standard'},live)
  assert.equal(engine.status(a).policy,'standard')
  assert.equal(engine.status(b).policy,'auto')
  assert.equal(engine.transport(a).STUDIO_MEMORY_SCOPE,undefined)
  assert.deepEqual((await request(a,{scope:engine.transport(b).STUDIO_MEMORY_SCOPE,model:'other/Model'})).packet,{})
  await engine.action(a,{type:'auto'},live)
  assert.equal(engine.status(a).policy,'auto')
  engine.dispose()
  assert.equal(data.stop,1)
})
test('已在用的原服务优先，明确选定模式不被覆盖，持续压力下不抢内存',async t=>{
  const {engine,add,request,data}=host(t)
  const a=await add()
  data.route='native'
  assert.deepEqual((await request(a)).packet,{})
  assert.equal(data.start,0)
  data.route='pressure'
  assert.deepEqual((await request(a)).packet,{hold:'pressure'})
  assert.equal(data.start,0)
  data.route='compact'
  let first=await request(a);first.close();await delay(25)
  data.budget=8
  const smaller=await request(a)
  assert.equal(data.start,2)
  assert.equal(data.stop,1)
  assert.equal(engine.status(a).budget,8)
  smaller.close()
})
test('临时通道拒绝外部地址、未知聊天、模型不符与迟到的服务',async t=>{
  const {engine,data,add,request}=host(t)
  const a=await add()
  assert.deepEqual((await request(a,{url:'http://example.invalid/'})).packet,{hold:'unavailable'})
  assert.deepEqual((await request(a,{scope:'0'.repeat(32)})).packet,{hold:'unavailable'})
  assert.deepEqual((await request(a,{model:'local/Other'})).packet,{})
  assert.equal(data.start,0)
  const now=await request(a);now.close();await delay(15)
  data.fail()
  assert.equal(engine.status(a).route,'failed')
  assert.equal(data.start,1)
  assert.equal((await request(a)).packet.port,22444)
  assert.equal(data.start,2)
})
test('服务刚好失效时拒绝自动重发，后续手动提交不被锁死',async t=>{
  let i=0
  const {add,request}=host(t,{launch:async()=>{
    if(!i++)throw Error('no')
    return {model,key,port:20451,budget:12,stop(){},onExit(){}}
  }})
  const ctx=await add()
  assert.deepEqual((await request(ctx)).packet,{hold:'unavailable'})
  assert.equal(i,1)
  assert.equal((await request(ctx)).packet.port,20451)
  assert.equal(i,2)
})
