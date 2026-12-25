'use strict'
const { app, ipcMain, BrowserWindow, globalShortcut } = require('electron')
const { createQuick } = require('./quick.cjs')
const { askAside, stopAside } = require('./drafts.cjs')
const { propose, stopPlan, confirmPlan, admitPlan, detachPlan, clearPlans, revokePlan, planLibrary } = require('./planning.cjs')
const { history, activity, taskPage } = require('./history.cjs')
const { createChatMemory } = require('./chat-memory.cjs')
const { createModelProbe } = require('./model-probe.cjs')
const { fileURLToPath } = require('node:url')
const { join } = require('node:path')
const { mkdirSync, readFileSync } = require('node:fs')
const { createHub, serveShared, deviceCount, revokeOffline } = require('./remote.cjs')
const { context, describe, request, profileAt, maintenance } = require('./session.cjs')
process.env.ORCA_TELEMETRY_DISABLED = '1'
const sessions=new Map()
const renderer=join(app.getAppPath(),'out/renderer/index.html')
if(app.isPackaged&&!app.commandLine.hasSwitch('user-data-dir')&&!process.env.ORCA_E2E_USER_DATA_DIR){
  const previous=join(app.getPath('appData'),'本地助手 Studio')
  mkdirSync(previous,{recursive:true,mode:0o700})
  app.setPath('userData',previous)
  app.setPath('sessionData',previous)
}
const cleanWindowTitle=t=>typeof t==='string'&&t?t.replace(/\bOrca(?:\s+DEV)?\b/gi,'本地助手'):'本地助手'
app.on('browser-window-created',(_event,win)=>{
  const rawSetTitle=win.setTitle.bind(win)
  win.setTitle=title=>rawSetTitle(cleanWindowTitle(title))
  try{
    const cur=win.getTitle?.()
    if(cur&&/\bOrca\b/i.test(cur))rawSetTitle(cleanWindowTitle(cur))
  }catch{}
  win.on('page-title-updated',(ev,title)=>{
    if(title&&/\bOrca\b/i.test(title)){
      ev.preventDefault()
      rawSetTitle(cleanWindowTitle(title))
    }
  })
})
app.on('ready',()=>app.setAboutPanelOptions({
  applicationName:'本地助手',applicationVersion:app.getVersion(),
  copyright:'本地助手 © 2026 Local Assistant (MIT)',
  credits:'本机问答、多 Bot 协同、分工确认、逐步交付与复核。\n开源许可见「设置」中的「关于本地助手」。'
}))
const legacy=join(process.env.HOME||app.getPath('home'),'Library/Application Support/local.mac.LocalAgentDesktop')
const engine=app.isPackaged?join(process.resourcesPath,'engine'):join(app.getAppPath(),'resources/studio-engine')
const quick=createQuick(globalShortcut,engine)
const modelProbe=createModelProbe(engine)
const memory=createChatMemory(engine)
function end(scope) {
  stopAside(scope)
  stopPlan(scope)
  detachPlan(scope)
  quick.stop(scope)
  scope.hub?.stop()
  scope.rows=[]
}
function trusted(event) {
  const wc=event.sender
  if(wc.isDestroyed()||wc.getType()!=='window'||event.senderFrame!==wc.mainFrame||
      !BrowserWindow.fromWebContents(wc)||fileURLToPath(wc.getURL())!==renderer)throw Error('仅限本地助手主窗口。')
  if(!sessions.has(wc)){
    const scopes=new Map()
    sessions.set(wc,scopes)
    function dispose(){
      for(const scope of scopes.values())end(scope)
      scopes.clear()
      sessions.delete(wc)
      wc.removeListener('did-start-navigation',navigate)
      wc.removeListener('destroyed',dispose)
    }
    function navigate(_event,details){
      if(details.isMainFrame&&!details.isSameDocument)dispose()
    }
    wc.on('did-start-navigation',navigate)
    wc.once('destroyed',dispose)
  }
  return sessions.get(wc)
}
function device(wc,ctx,action,value) {
  const dir=join(ctx.base,'devices',ctx.id)
  const push=(kind,data)=>{if(!wc.isDestroyed())wc.send('studio:event',ctx.token,{kind,...data})}
  const off=()=>({phase:'off',count:deviceCount(dir)})
  if(action==='status')return ctx.hub?.status||off()
  if(action==='stop'){ctx.hub?.stop();return ctx.hub?.status||off()}
  if(action==='sync'){
    if(!ctx.hub)return
    // A late idle snapshot or completion from a previous send cannot
    // release the current device turn or replace its pre-send snapshot.
    if(ctx.remote ? !value.done||value.id!==ctx.remote : value.done)return
    ctx.busy=!!value.busy
    ctx.rows=value.rows.slice(-24).map(({q,a})=>({q:String(q).slice(-16000),a:String(a).slice(-32000),thread:ctx.id}))
    if(value.done&&ctx.remote){
      ctx.hub.shared.finish(ctx.remote,value.failure)
      ctx.remote=null
    }
    return
  }
  if(action==='revoke'&&!ctx.hub){
    for(const items of sessions.values())for(const other of items.values()){
      if(other.hub&&other.id===ctx.id)throw Error('请先在另一个窗口关闭共享。')
    }
    revokeOffline(dir)
    return {...off(),notice:'已撤销本会话的全部设备授权。'}
  }
  if(action!=='start'){
    if(!ctx.hub)throw Error('未在共享会话。')
    ctx.hub.command(action,value)
    return ctx.hub.status
  }
  for(const items of sessions.values())for(const other of items.values())if(other.hub)throw Error('请先停止已开启的共享。')
  if(!Array.isArray(value?.rows)||!value.rows.length||value.busy)throw Error('请先完成一轮聊天。')
  const shared=serveShared({thread:ctx.id,model:'本地助手',root:'当前聊天',read:()=>ctx.rows,busy:()=>ctx.busy,
    receipts:join(dir,'accepted.json'),
    start(text,id){
      ctx.remote=id
      shared.begin(id,text,true)
      push('send',{id,text})
    },
    stop(id){if(id===ctx.remote)push('stop',{id})}
  })
  const hub=createHub({engine,dir,shared,loopback:process.env.LOCAL_AGENT_REMOTE_LOOPBACK==='1',
    onClose:()=>{if(ctx.hub===hub){ctx.hub=null;ctx.rows=[];ctx.remote=null}},
    notify:state=>push('state',{state})})
  ctx.hub=Object.assign(hub,{shared})
  device(wc,ctx,'sync',value)
  return hub.status
}
ipcMain.handle('studio:chat',async(event,token,action,data)=>{
  const scopes=trusted(event)
  if(action==='taskPage')return taskPage(app.getPath('userData'),data)
  if(action==='history')return history(app.getPath('userData'),data)
  if(action==='activity')return activity(app.getPath('userData'),data)
  if(action==='credits'){
    const file=app.isPackaged?join(process.resourcesPath,'LICENSE.txt'):join(app.getAppPath(),'LICENSE')
    return {version:app.getVersion(),license:readFileSync(file,'utf8')}
  }
  if(action==='maintenance'){
    const info=await maintenance(app.getPath('userData'),legacy,data?.action,data?.value)
    if(data.action==='status'){
      const profile=profileAt(app.getPath('userData'))
      const catalog=await modelProbe()
      if(profileAt(app.getPath('userData'))!==profile)throw Error('配置已切换，请重新打开设置。')
      return {...info,catalog,version:app.getVersion(),sharing:[...scopes.values()].some(ctx=>!!ctx.hub)}
    }
    return info
  }
  if(action==='attach'){
    const ctx=context(app.getPath('userData'),data,legacy)
    ctx.memory=memory
    await memory.watch(ctx)
    if(!sessions.has(event.sender)||profileAt(ctx.home)!==ctx.profile)throw Error('聊天已关闭。')
    scopes.set(ctx.token,ctx)
    return describe(ctx)
  }
  const ctx=scopes.get(token)
  if(action==='detach'){
    if(ctx)end(ctx)
    scopes.delete(token)
    return
  }
  if(!ctx||profileAt(ctx.home)!==ctx.profile)throw Error('请重新打开本机聊天。')
  if(action==='chatMemory')return memory.action(ctx,data,()=>scopes.get(token)===ctx&&profileAt(ctx.home)===ctx.profile)
  if(action==='planLibrary')return planLibrary(ctx,data)
  if(action==='confirmPlan')return confirmPlan(ctx,data)
  if(action==='admitPlan')return admitPlan(ctx,data?.id)
  if(action==='revokePlan')return revokePlan(ctx,data?.id)
  if(action==='plan')return propose(ctx,engine,data,()=>scopes.get(token)===ctx&&profileAt(ctx.home)===ctx.profile)
  if(action==='cancelPlan')return stopPlan(ctx,data?.requestId)
  if(action==='aside'){
    if(data?.type==='stop')return stopAside(ctx)
    if(data?.type!=='ask')throw Error('未知临时提问操作。')
    return askAside(ctx,engine,data.question,()=>scopes.get(token)===ctx&&profileAt(ctx.home)===ctx.profile)
  }
  if(action==='quick')return quick.change(ctx,BrowserWindow.fromWebContents(event.sender),data,
    ()=>scopes.get(token)===ctx&&profileAt(ctx.home)===ctx.profile)
  if(action==='device')return device(event.sender,ctx,data.action,data.value)
  return request(ctx,action,data)
})
app.on('will-quit',()=>memory.dispose())
app.on('before-quit',()=>{clearPlans();for(const scopes of sessions.values())for(const ctx of scopes.values())end(ctx)})
