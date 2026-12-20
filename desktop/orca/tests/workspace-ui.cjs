// Interaction guards in the workbench projection. Geometry, keyboard traversal
// in the host toolbar and editor transactions are verified in the Mac app.
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {join}=require('node:path')
const {JSDOM}=require('jsdom')
const {window}=new JSDOM('<!doctype html><main data-project-desk></main>',{url:'https://test.invalid/'})
Object.assign(global,{window,document:window.document,IS_REACT_ACT_ENVIRONMENT:true,Event:window.Event,CustomEvent:window.CustomEvent,
  MutationObserver:window.MutationObserver,requestAnimationFrame:callback=>setTimeout(callback,0)})
window.HTMLElement.prototype.scrollIntoView=()=>{}
window.HTMLDialogElement.prototype.showModal=function(){this.open=true}
window.HTMLDialogElement.prototype.close=function(){this.open=false}
window.matchMedia=()=>({matches:false})
const React=require('react')
const {createElement:h,act}=React
const {createRoot}=require('react-dom/client')
const {buildSync}=require('esbuild')
const bundle=buildSync({entryPoints:[join(__dirname,'..','src','ProjectDesk.jsx')],bundle:true,write:false,
  format:'cjs',define:{'import.meta.url':'"https://test.invalid/studio.js"'}})
const mod={exports:{}}
new Function('module',bundle.outputFiles[0].text)(mod)
const {createProjectDesk}=mod.exports
const q=sel=>document.querySelector(sel)
const click=sel=>act(async()=>{
  const b=q(sel);assert.ok(b,sel);assert.ok(!b.disabled,sel);b.click()
})
const key=(name,isComposing=false)=>act(async()=>{
  document.activeElement.dispatchEvent(new window.KeyboardEvent('keydown',{key:name,bubbles:true,cancelable:true,isComposing}))
})
const type=text=>act(async()=>{
  const field=document.activeElement
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(field,text)
  field.dispatchEvent(new window.Event('input',{bubbles:true}))
})
const id='r::/tmp/果园'
const current={id:'opened',worktreeId:id,entityId:'live',contentType:'agent-session',
  executionHostId:'local',agentSessionAgent:'studio-local',label:'灌溉'}
async function setup(t){
  const calls=[]
  const tree={displayName:'果园',repoId:'r',path:'/tmp/果园'}
  const s={
    activeWorktreeId:id,activeWorkspaceExecutionHostId:'local',activeView:'terminal',activeWorkspaceKey:'scope',
    sidebarBody:'workspaces',openFiles:[],agentStatusByPaneKey:new Map(),settings:{},rightSidebarOpen:false,
    unifiedTabsByWorktree:{[id]:[current]},repos:[{id:'r',kind:'folder'}],
    getKnownWorktreeById:i=>i===id?tree:null,getActiveTab:()=>current,
    setSidebarOpen:(v)=>{s.sidebarOpen=v},setSidebarBody:(v)=>{s.sidebarBody=v},
    setRightSidebarOpen:(v)=>{s.rightSidebarOpen=v},
    showRightSidebarFiles:()=>calls.push('files'),showRightSidebarSearch:()=>calls.push('search'),
    openSettingsTarget:({pane})=>calls.push('settings-'+pane),openSettingsPage:()=>calls.push('settings'),
    activateTab:(tab)=>calls.push('tab-'+tab),updateSettings:v=>{s.settings={...s.settings,...v}}
  }
  window.studio={chat:async(a,k,p)=>{assert.equal(k,'history');return {profileKey:'self',sessions:[
    {sessionId:'live',title:'灌溉'},{sessionId:'older',title:'施肥'}].filter(r=>!p.sessionId||p.sessionId===r.sessionId)}}}
  const store=fn=>fn(s)
  store.getState=()=>s
  const shell=await import('../src/shell.js')
  const {Band,Index,showProject}=createProjectDesk(React,store,{
    Glyph:({name})=>h('i',{'data-icon':name}),useShellState:()=>({allowed:s.activeWorktreeId===id}),
    startChat:()=>calls.push('chat'),setMode:v=>calls.push('mode-'+v),canFocus:()=>true,localProject:shell.localProject,
    chatRows:shell.chatRows,recentRows:shell.recentRows,timeLabel:()=>'',workspaceOf:()=>id,
    reveal:async row=>{calls.push('reveal-'+row.structuredSession.sessionId);return true}
  },{open:key=>calls.push('page-'+key),restore:()=>{},leave:cb=>cb()})
  const root=createRoot(q('main'))
  t.after(async()=>act(async()=>root.unmount()))
  const render=()=>act(async()=>root.render(h(React.Fragment,null,h(Band,null,h('nav')),
    h(Index,null,h(React.Fragment,null,h('input',{id:'preserve'}),h('aside',{id:'footer'}))))))
  await render()
  return {calls,s,showProject,render}
}
test('Selecting the last open item never scrolls away the project or steals focus from the filter',async t=>{
  const {s,render}=await setup(t)
  const list=q('.pw-open-list'),events=[]
  const other={...current,id:'last',entityId:'second',label:'育苗'}
  s.unifiedTabsByWorktree[id]=[current,other]
  s.getActiveTab=()=>other
  const original=window.HTMLElement.prototype.scrollIntoView
  t.after(()=>{window.HTMLElement.prototype.scrollIntoView=original})
  window.HTMLElement.prototype.scrollIntoView=function(options){events.push([this.dataset.pwPage,options])}
  Object.defineProperties(list,{
    clientHeight:{value:100,configurable:true},scrollHeight:{value:100,configurable:true}
  })
  await render()
  assert.deepEqual(events,[])
  Object.defineProperty(list,'scrollHeight',{value:340})
  s.getActiveTab=()=>current
  await render()
  assert.deepEqual(events,[['opened',{block:'nearest',container:'nearest'}]])
  await click('.pw-open-title button')
  await type('育苗')
  s.getActiveTab=()=>other
  await render()
  assert.equal(events.length,1)
  assert.equal(document.activeElement,q('.pw-open input'))
  await key('Escape')
  assert.deepEqual(events.at(-1),['last',{block:'nearest',container:'nearest'}])
  assert.equal(document.activeElement,q('.pw-open-title button'))
})
test('A keyboard user can select a complete project path even when two projects have the same name',async t=>{
  const {s,render,calls}=await setup(t)
  const check=path=>{
    const location=q('.pw-location')
    assert.equal(location.getAttribute('aria-label'),'项目完整路径')
    assert.equal(location.readOnly,true)
    assert.equal(location.value,path)
    location.focus()
    assert.equal(document.activeElement,location)
    location.select()
    assert.equal(location.value.slice(location.selectionStart,location.selectionEnd),path)
  }
  check('/tmp/果园')
  const tree=s.getKnownWorktreeById(id)
  tree.path='/tmp/另一个位置/长文件夹 '+('青梅与橙子'.repeat(24))+'/果园'
  await render()
  check(tree.path)
  assert.deepEqual(calls,[])
})
test('The host tree stays mounted, its footer stays accessible, and a directory event requires the correct chat',async t=>{
  const {calls,s,showProject,render}=await setup(t)
  const input=q('#preserve')
  input.value='原项目树内的状态'
  assert.ok(input.closest('[inert]'))
  assert.equal(q('#footer').closest('[inert]'),null)
  assert.equal(q('[data-command=changes]'),null)
  for(const sessionId of ['wrong','live']){
    await act(async()=>{window.dispatchEvent(new CustomEvent('studio-open-directory',{detail:{sessionId},cancelable:true}))})
    assert.equal(!!input.closest('[inert]'),sessionId!=='live')
  }
  await click('[data-area=current]')
  assert.equal(input,q('#preserve'))
  assert.equal(input.value,'原项目树内的状态')
  s.sidebarBody='agents';s.repos[0].kind='git'
  await act(async()=>showProject())
  await render()
  assert.ok(q('[data-command=changes]'))
  assert.equal(s.sidebarBody,'workspaces')
  assert.deepEqual(calls,['mode-false'])
})
test('Composition events cannot run a command. An explicit Enter closes search and restores its trigger',async t=>{
  const {calls}=await setup(t)
  const trigger=q('.pw-find-button')
  trigger.focus()
  await click('.pw-find-button')
  await type('找文件')
  await key('Enter',true)
  assert.deepEqual(calls,[])
  assert.ok(q('.pw-find[open]'))
  await key('Enter')
  assert.deepEqual(calls,['files'])
  assert.equal(document.activeElement,trigger)
  assert.equal(q('dialog'),null)
})
test('Widening a scoped search keeps the typed phrase and never runs the matching action',async t=>{
  const {calls}=await setup(t)
  await click('.pw-find-button')
  await click('.pw-filters button:last-child')
  await type('找资料')
  assert.match(q('.pw-no-match button').textContent,/在全部中查找/)
  await click('.pw-no-match button')
  assert.equal(document.activeElement,q('.pw-find input'))
  assert.equal(document.activeElement.value,'找资料')
  assert.ok(q('[data-pick=files]'))
  assert.deepEqual(calls,[])
  await type('没有这项动作')
  assert.equal(q('.pw-no-match button').textContent,'查看全部')
  await click('.pw-no-match button')
  assert.equal(document.activeElement.value,'')
  assert.deepEqual(calls,[])
})
test('The first empty history explains how to start, while a failed lookup still offers refresh',async t=>{
  const {calls}=await setup(t)
  const answers=[{profileKey:'self',sessions:[]},{profileKey:'',sessions:[]},
    {profileKey:'self',sessions:[{sessionId:'earlier',title:'移栽'}]}]
  window.studio.chat=async()=>answers.shift()
  await click('[data-command=history]')
  assert.ok(q('[data-pick=page]'))
  assert.match(q('.pw-results').textContent,/发出第一条消息/)
  assert.doesNotMatch(q('.pw-results').textContent,/无法读取/)
  await type('不存在的题目')
  assert.match(q('.pw-results').textContent,/没找到匹配项/)
  assert.doesNotMatch(q('.pw-results').textContent,/发出第一条消息/)
  await key('Escape')
  await click('[aria-label=刷新对话记录]')
  assert.match(q('.pw-results').textContent,/无法读取/)
  assert.doesNotMatch(q('.pw-results').textContent,/发出第一条消息/)
  await click('[aria-label=刷新对话记录]')
  assert.match(q('[data-pick=recent]').textContent,/移栽/)
  assert.doesNotMatch(q('.pw-results').textContent,/无法读取|发出第一条消息/)
  assert.deepEqual(calls,[])
})
test('History is project-specific, deduplicates live chats and reopens by session identity',async t=>{
  const {calls}=await setup(t)
  await click('[data-command=history]')
  assert.equal(q('.pw-record-heading span').textContent,'果园')
  assert.equal(document.querySelectorAll('[data-pick=page]').length,1)
  assert.equal(document.querySelectorAll('[data-pick=recent]').length,1)
  await click('[data-pick=recent]')
  assert.deepEqual(calls,['reveal-older'])
  assert.equal(q('dialog'),null)
})
test('A delayed history lookup must not open the old conversation after switching projects or profiles',async t=>{
  const {calls,s,render}=await setup(t)
  for(const cross of ['project','profile','dismiss']){
    s.activeWorktreeId=id
    await render()
    const previous=window.studio.chat
    await click('.pw-find-button')
    await click('[data-pick=history]')
    let resolve
    window.studio.chat=()=>new Promise(r=>{resolve=r})
    await click('[data-pick=recent]')
    if(cross==='project')s.activeWorktreeId='other'
    if(cross==='dismiss')await click('.pw-find-title button')
    await act(async()=>resolve({profileKey:cross==='profile'?'other':'self',sessions:[{sessionId:'older'}]}))
    if(q('dialog'))await click('.pw-find-title button')
    window.studio.chat=previous
  }
  assert.deepEqual(calls,[])
})
test('Retain the settings route for hidden assistants without enabling them automatically',async t=>{
  const {calls,s}=await setup(t)
  await click('.pw-find-button')
  await type('显示助手')
  await click('[data-pick=bots]')
  assert.deepEqual(calls,['settings','settings-bots'])
  assert.deepEqual(s.settings,{})
})

test('查原文 follows the saved file, works from the sidebar or finder, and never appears for a dirty or remote pane',async t=>{
  const {s,render,calls}=await setup(t)
  const editor={id:'note',entityId:'note-file',worktreeId:id,contentType:'editor',executionHostId:'local'}
  const source={id:'note-file',mode:'edit',worktreeId:id,relativePath:'花期/一号 地.md',filePath:'/tmp/果园/花期/一号 地.md',
    operationProvenance:{generation:{route:{executionHostId:'local'}}},lastKnownDiskSignature:{}}
  s.openFiles=[source]
  s.unifiedTabsByWorktree[id]=[current,editor]
  s.getActiveTab=()=>editor
  await render()
  assert.equal(q('.pw-content .pw-lookup').textContent,'查原文')
  assert.match(q('.pw-content .pw-lookup').title,/一号 地\.md/)
  assert.equal(q('.pw-content button.pw-reference').textContent,'用这份文件提问')
  assert(q('.pw-band .pw-lookup'))
  await click('.pw-find-button')
  await type('查原文')
  assert.match(q('[data-pick=lookup]').textContent,/关键词/)
  await key('Escape');await key('Escape')
  s.openFiles=[{...source,isDirty:true}]
  await render()
  assert(q('.pw-unsaved'))
  assert(!q('button.pw-reference,.pw-lookup'))
  s.openFiles=[{...source,externalSshTargetId:'remote'}]
  await render()
  assert(!q('.pw-reference,.pw-lookup'))
  assert.deepEqual(calls,[])
})
