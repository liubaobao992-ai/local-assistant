'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const {createQuick}=require('../src/quick.cjs')

function harness(capture,failAt=0){
  const registered=new Map(),events=[]
  const keys={
    register(key,fn){
      if(registered.size+1===failAt)return false
      registered.set(key,fn)
      return true
    },
    unregister(key){registered.delete(key)}
  }
  let pinned=false
  const win={isDestroyed:()=>false,isMinimized:()=>false,show(){},focus(){},
    setAlwaysOnTop:v=>{pinned=v},isAlwaysOnTop:()=>pinned,webContents:{send(...args){events.push(args)}}}
  const hook=createQuick(keys,'fixture',capture)
  const ctx={token:'fixture'}
  return {registered,events,hook,ctx,run:(action,allowed=()=>true,scope=ctx)=>hook.change(scope,win,action,allowed)}
}

test('Hotkeys are off by default and send a draft only to the opted-in chat',async()=>{
  let count=0
  const {run,events,registered}=harness(async()=>{count++;return 'draft'})
  assert.equal(run('status').on,false)
  assert.equal(registered.size,0)
  assert.equal(run('pin').pinned,true)
  assert.equal(run('pin').pinned,false)
  assert.equal(run('on').on,true)
  assert.equal(registered.size,4)
  assert.throws(()=>run('on',()=>true,{token:'second'}),/原聊天/)
  await registered.get('Control+Alt+Command+S')()
  assert.equal(count,1)
  assert.deepEqual(events,[['studio:event','fixture',{kind:'quick',text:'draft'}]])
  assert.equal(run('off').on,false)
  assert.equal(registered.size,0)
})

test('Detached panes, profile changes and registration conflicts cannot leak quick text',async()=>{
  const failed=harness(async()=>'',3)
  assert.throws(()=>failed.run('on'),/占用/)
  assert.equal(failed.registered.size,0)
  const {run,registered,events}=harness(async()=>'must be discarded')
  run('on')
  const pending=registered.get('Control+Alt+Command+O')()
  run('off')
  await pending
  assert.equal(events.length,0)
  run('on',()=>false)
  await registered.get('Control+Alt+Command+P')()
  assert.equal(events.length,0)
})

test('Selected-window OCR gives the requesting pane a draft, never a send or persistent shortcut',async()=>{
  let resolve,alive=true
  const capture=async(engine,kind)=>{
    assert.equal(engine,'fixture')
    assert.equal(kind,'window')
    return new Promise(r=>{resolve=r})
  }
  const {hook,ctx,events,registered}=harness(capture)
  const win={isDestroyed:()=>false,isFocused:()=>true}
  const pick=()=>hook.change(ctx,win,'window',()=>alive)
  const pending=pick()
  await assert.rejects(pick(),/当前窗口选择/)
  resolve('本机识别')
  assert.deepEqual(await pending,{text:'本机识别'})
  assert.equal(events.length+registered.size,0)
  const changed=pick()
  alive=false
  resolve('discarded')
  await assert.rejects(changed,/未保留/)
  await assert.rejects(pick(),/回到当前窗口/)
  alive=true
  win.isFocused=()=>false
  await assert.rejects(pick(),/回到当前窗口/)
  assert.equal(events.length+registered.size,0)
})

test('A canceled window picker releases its lock and cannot forward text to a closed window',async()=>{
  let closed=false,count=0
  const {hook,ctx,events}=harness(async()=>{
    if(++count===1)throw Object.assign(new Error(),{code:'ENOENT'})
    closed=true
    return 'discarded'
  })
  const win={isDestroyed:()=>closed,isFocused:()=>true}
  const pick=()=>hook.change(ctx,win,'window',()=>true)
  await assert.rejects(pick(),/已取消选择窗口/)
  await assert.rejects(pick(),/未保留/)
  assert.equal(events.length,0)
})
