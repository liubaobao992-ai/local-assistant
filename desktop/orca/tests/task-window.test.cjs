'use strict'
const {test}=require('node:test')
const {JSDOM}=require('jsdom')
const {join}=require('node:path')
const assert=require('node:assert/strict')
const {window}=new JSDOM('<main></main>',{url:'https://test.invalid/',pretendToBeVisual:true})
Object.assign(global,{window,document:window.document,IS_REACT_ACT_ENVIRONMENT:true,Event:window.Event,
  CustomEvent:window.CustomEvent,MutationObserver:window.MutationObserver,
  requestAnimationFrame:cb=>setTimeout(cb,0),cancelAnimationFrame:clearTimeout})
window.HTMLElement.prototype.scrollIntoView=()=>{}
window.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}})
window.HTMLDialogElement.prototype.showModal=function(){this.open=true}
window.HTMLDialogElement.prototype.close=function(){this.open=false}
const React=require('react')
const {createRoot}=require('react-dom/client')
const {act,createElement:h}=React
const {buildSync}=require('esbuild')
const mod={exports:{}}
new Function('module',buildSync({entryPoints:[join(__dirname,'../src/TaskWindow.jsx')],bundle:true,
  format:'cjs',write:false}).outputFiles[0].text)(mod)
const {createTaskBoard}=mod.exports
const q=s=>document.querySelector(s)
const qa=s=>[...document.querySelectorAll(s)]
const click=async s=>act(async()=>{const node=q(s);assert.ok(node,s);assert.ok(!node.disabled,s);node.click()})
const key=async (name,other={})=>act(async()=>document.activeElement.dispatchEvent(
  new window.KeyboardEvent('keydown',{key:name,bubbles:true,cancelable:true,...other})))
const flush=()=>act(()=>new Promise(resolve=>setTimeout(resolve,16)))
async function setup(t,{empty=false,bad=false,starting=false,question=false,requestTitle,omitRevision=false}={}){
  const state={folderWorkspaces:[{id:'x',name:'活动',folderPath:'/X'},{id:'y',name:'周报',folderPath:'/Y'}],
    unifiedTabsByWorktree:{},agentStatusByPaneKey:new Map(),activeView:'terminal',settings:{},activeWorktreeId:'folder:x',
    activeWorkspaceExecutionHostId:'local',setSidebarBody(){},setSidebarOpen(){},getActiveTab(){}}
  const store=fn=>fn(state)
  store.getState=()=>state
  const decisions=[],reveals=[],now=Date.now()
  const data=(id,title,delta)=>({sessionId:id,title,updatedAt:now+delta,todos:[],jobs:[{
    id:'t'+id,userItemId:'u'+id,kind:'read',status:'pending',request:'approval',updatedAt:now+delta}]})
  const table={'folder:x':[data('a','核对会场容量',-10),{sessionId:'chat',title:'问候',updatedAt:now,jobs:[]}],
    'folder:y':[data('b','核对周报',-20)]}
  let initialErrors=typeof starting==='number'?starting:starting?2:0
  window.studio={chat:async(_,method,{workspaceId,sessionId})=>{
    if(initialErrors>0){initialErrors--;throw Error('index opening')}
    assert.equal(method,'taskPage')
    if(bad&&workspaceId==='folder:y')throw Error('fail')
    const sessions=empty?[]:table[workspaceId].filter(s=>!sessionId||s.sessionId===sessionId)
    return {sessions:structuredClone(sessions),profileKey:'test'}
  }}
  const rpc=async(_,method,data)=>{
    if(method==='automation.list')return {automations:[]}
    const id=data.sessionId||data.envelope?.sessionId
    if(method==='agentSession.item')return {item:{itemId:data.itemId,body:{kind:'message',role:'user',
      blocks:[{type:'text',text:'请核对'+id}]}}}
    if(method==='agentSession.history')return {ok:true,page:{sessionId:id,epoch:'live',fence:1,working:true,
      actionablePromptIds:['ask'+id],latestTurn:{itemId:'t'+id,turn:{turnId:id}},items:[
        {itemId:'ask'+id,observedAt:now,revision:1,turnScope:{turnItemId:'t'+id},body:question&&id==='a'?{
          kind:'question',freeTextQuestionId:'day',question:'哪天举办活动？',options:[],
          freeTextInput:{initialValue:'周五',placeholder:'补充日期'},resolution:{state:'pending'}
        }:{
          kind:'approval',resolution:{state:'pending'},title:requestTitle||'本轮只读以下项目附件？\n资料/'+id+'.md',options:[
            {id:'once',intent:'allow_once'},{id:'deny',intent:'reject_once'}]}}]}}
    assert.equal(method,question&&id==='a'?'agentSession.respondToQuestion':'agentSession.respondToApproval')
    decisions.push([id,data.optionId||data.answers])
    const job=Object.values(table).flat().find(s=>s.sessionId===id).jobs[0]
    job.status='completed'
    return {ok:true,value:{itemId:data.itemId,revision:omitRevision?undefined:2,
      resolution:{state:'resolved',selectedOptionId:data.optionId,answers:data.answers}}}
  }
  const Board=createTaskBoard(React,store,{setMode(){},timeLabel:()=> '14:32',reveal:async r=>{
    reveals.push(r.structuredSession);return true
  }},{rpc,open(){},leave:fn=>fn(),restore(){}})
  const root=createRoot(q('main'))
  await act(async()=>root.render(h('div',null,h(Board),h('button',{id:'behind'},'旧界面'))))
  t.after(async()=>act(async()=>root.unmount()))
  await flush()
  return {state,decisions,reveals}
}

test('The window starts with requests first. A rapid double click processes one request and only reads the next',async t=>{
  const {decisions}=await setup(t)
  assert.equal(qa('.tb-row').length,2)
  assert.match(q('.tb-review').textContent,/资料\/a.md/)
  assert.match(q('.tb-review').textContent,/请核对a/)
  assert.equal(q('#behind').hasAttribute('inert'),true)
  await act(async()=>{const once=q('[data-choice=once]');once.click();once.click()})
  await flush()
  assert.deepEqual(decisions,[['a','once']])
  assert.match(q('.tb-review').textContent,/资料\/b.md/)
  assert.equal(document.activeElement,q('.tb-review h2'))
  await key('Enter',{repeat:true})
  await click('[data-choice=once]')
  assert.equal(decisions.length,1)
})

test('Arrow and Escape only select. IME never triggers the next action. Going to a chat preserves the selected item',async t=>{
  const {decisions,reveals}=await setup(t)
  q('.tb-row').focus()
  await key('ArrowDown',{isComposing:true})
  assert.match(q('.tb-review').textContent,/a.md/)
  await key('ArrowDown')
  assert.match(q('.tb-review').textContent,/b.md/)
  await key('Escape')
  assert.equal(decisions.length,0)
  await click('[data-open-original]')
  assert.deepEqual(reveals,[{workspaceId:'folder:y',sessionId:'b'}])
  assert.equal(q('#behind').hasAttribute('inert'),false)
  await act(async()=>window.dispatchEvent(new Event('studio-open-board')))
  await flush()
  assert.match(q('.tb-review').textContent,/b.md/)
  await click('[data-tab=history]')
  assert.equal(qa('.tb-row').length,3)
  assert.match(q('.tb-list').textContent,/问候/)
})

test('Deferring never sends a reply and the filter can recover from an empty search',async t=>{
  const {decisions}=await setup(t)
  await click('[data-choice=later]')
  assert.match(q('.tb-review').textContent,/b.md/)
  await key('k',{metaKey:true})
  assert.equal(document.activeElement,q('.tb-search input'))
  await act(async()=>{
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(document.activeElement,'不存在')
    document.activeElement.dispatchEvent(new Event('input',{bubbles:true}))
  })
  assert.equal(qa('.tb-row').length,0)
  await click('[data-clear-filter]')
  assert.equal(qa('.tb-row').length,2)
  assert.deepEqual(decisions,[])
})

test('A missing project leaves the other task visible, with an explicit partial coverage message',async t=>{
  await setup(t,{bad:true})
  assert.equal(qa('.tb-row').length,1)
  assert.match(q('.tb-warning').textContent,/周报/)
  assert.match(q('.tb-warning').textContent,/重试/)
})

test('A new profile has a real empty state and can start a task',async t=>{
  await setup(t,{empty:true})
  assert.equal(qa('.tb-row').length,0)
  assert.match(q('.tb-empty').textContent,/新建任务/)
  assert.ok(q('[data-create]'))
})

test('A verified first-turn proposal restores the selected row and never becomes a file approval',async t=>{
  const {state,decisions}=await setup(t)
  const active={id:'tab',entityId:'new',agentSessionAgent:'studio-local',executionHostId:'local'}
  state.unifiedTabsByWorktree={'folder:x':[active]}
  state.getActiveTab=()=>active
  state.activateTab=()=>{}
  const read=window.studio.chat
  window.studio.chat=async(a,b,c)=>c.preview?{preview:true,profileKey:'test'}:read(a,b,c)
  const detail={id:'new',profileKey:'test',workspaceId:'folder:x',title:'活动准备',label:'等你确认',
    steps:[{name:'校对',role:'复核数字'}],intent:'周末在几号会议室举办？'}
  const send=()=>window.dispatchEvent(new CustomEvent('studio-plan-state',{detail}))
  window.addEventListener('studio-check-plan',send)
  t.after(()=>window.removeEventListener('studio-check-plan',send))
  await act(async()=>{send()})
  await flush()
  await act(async()=>qa('.tb-row').find(b=>b.textContent.includes('活动准备')).click())
  assert.match(q('.tb-review').textContent,/周末在几号会议室/)
  assert.equal(q('[data-choice=once]'),null)
  await click('[data-open-original]')
  assert.equal(q('.tb-root'),null)
  await act(async()=>window.dispatchEvent(new Event('studio-open-board')))
  await flush()
  assert.match(q('.tb-review').textContent,/周末在几号会议室/)
  assert.deepEqual(decisions,[])
})

test('Initial indexing retries without flashing a false unavailable state',async t=>{
  await setup(t,{starting:true,empty:true})
  assert.equal(qa('.tb-warning').length,0)
  assert.match(q('.tb-empty').textContent,/正在同步/)
  await act(()=>new Promise(resolve=>setTimeout(resolve,800)))
  assert.equal(qa('.tb-warning').length,0)
  assert.match(q('.tb-empty').textContent,/还没有任务/)
})

test('A second physical mouse-down over the new decision cannot move focus off the heading or arm Enter',async t=>{
  const {decisions}=await setup(t)
  await click('[data-choice=once]')
  await flush()
  const second=q('[data-choice=once]')
  await act(async()=>{
    const allowed=second.dispatchEvent(new window.MouseEvent('mousedown',{detail:2,bubbles:true,cancelable:true}))
    if(allowed)second.focus()
    second.dispatchEvent(new window.MouseEvent('click',{detail:2,bubbles:true,cancelable:true}))
  })
  assert.equal(document.activeElement.tagName,'H2')
  assert.equal(document.activeElement,q('.tb-review h2'))
  assert.deepEqual(decisions,[['a','once']])
})

test('Free-text replies keep drafts across rows and IME composition; only the chosen request receives the final text',async t=>{
  const {decisions}=await setup(t,{question:true})
  const openQuestion=async()=>act(async()=>qa('.tb-row').find(b=>b.textContent.includes('等你回复')).click())
  await openQuestion()
  assert.equal(q('.tb-answer').value,'周五')
  assert.equal(q('.tb-answer').placeholder,'补充日期')
  const input=async value=>act(async()=>{
    const target=q('.tb-answer')
    target.focus()
    Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,'value').set.call(target,value)
    target.dispatchEvent(new Event('input',{bubbles:true}))
  })
  await input('')
  assert.equal(q('.tb-answer').value,'')
  assert.ok(q('[data-choice=reply]').disabled)
  await input('周六下午两点')
  await key('Enter',{isComposing:true})
  await click('[data-choice=later]')
  assert.match(q('.tb-review').textContent,/b.md/)
  await openQuestion()
  assert.deepEqual(decisions,[])
  assert.equal(q('.tb-answer').value,'周六下午两点')
  await click('[data-choice=reply]')
  await flush()
  assert.deepEqual(decisions,[['a',[{questionId:'day',optionIds:[],other:'周六下午两点'}]]])
  assert.equal(document.activeElement.tagName,'H2')
})

test('The project picker keeps the full selected path inspectable, separate from the project name',async t=>{
  const {state}=await setup(t)
  await click('.tb-create')
  const picker=q('.tb-picker-dialog select')
  assert.equal(picker.selectedOptions[0].textContent,'活动')
  assert.equal(q('.tb-picker-location')?.textContent,'/X')
  await act(async()=>{
    picker.value='folder:y'
    picker.dispatchEvent(new Event('change',{bubbles:true}))
  })
  assert.equal(q('.tb-picker-location')?.textContent,'/Y')
  assert.equal(state.activeWorktreeId,'folder:x')
})

for(const [scenario,requestTitle,match] of [
  ['one file',undefined,/读取.*资料\/a\.md/],
  ['many files','本轮只读以下项目附件？\n会场/说明.md\n图标/说明.md',/读取 2 项/],
  ['one export','将以上结果新建为 Word 文件？\n/X/周报.docx\n仅创建这一个文件，不覆盖已有文件。',/新建.*周报.docx/],
  ['other operation','运行本机命令？\nls',/运行本机命令/]
])test('The compact footer names the current scope and navigates to it without deciding: '+scenario,async t=>{
  const {decisions}=await setup(t,{requestTitle})
  const button=q('.tb-scope-jump')
  assert.ok(button)
  assert.match(button.innerText||button.textContent,match)
  const target=document.getElementById(button.getAttribute('aria-controls'))
  assert.ok(target?.classList.contains('tb-focus'))
  await click('.tb-scope-jump')
  assert.ok(document.activeElement===target)
  assert.equal(qa('.tb-path').length,scenario==='many files'?2:scenario==='other operation'?0:1)
  assert.deepEqual(decisions,[])
})

async function panelSize(t){
  const {decisions}=await setup(t)
  const frame=q('.tb-main'),inspector=q('.tb-inspector'),divider=q('.tb-divider')
  let space=0,rendered=0
  frame.getBoundingClientRect=()=>({width:space})
  inspector.getBoundingClientRect=()=>({width:rendered})
  const resize=async (width,panel)=>{
    space=width;rendered=panel
    await act(async()=>window.dispatchEvent(new Event('resize')))
  }
  const values=()=>['min','now','max'].map(s=>Number(divider.getAttribute('aria-value'+s)))
  const preferred=()=>q('.tb-root').style.getPropertyValue('--tb-width')
  divider.focus()
  return {decisions,resize,values,preferred}
}

test('A compact window uses the visible pane for its first keyboard step and reports the actual range',async t=>{
  const {decisions,resize,values,preferred}=await panelSize(t)
  await resize(920,368)
  assert.deepEqual(values(),[336,368,497])
  await key('ArrowLeft')
  assert.equal(preferred(),'392px')
  await resize(920,392)
  assert.deepEqual(values(),[336,392,497])
  await key('Home')
  assert.equal(preferred(),'')
  assert.deepEqual(decisions,[])
})

test('Resize and fractional webFrame zoom keep the accessible separator within the measured range',async t=>{
  const {resize,values,preferred}=await panelSize(t)
  await resize(1440,522)
  assert.deepEqual(values(),[336,522,850])
  await resize(819.444,335.997)
  assert.deepEqual(values(),[336,336,396])
  await key('ArrowRight')
  assert.equal(preferred(),'336px')
  await resize(760,336)
  assert.deepEqual(values(),[336,336,337])
  await key('ArrowLeft')
  assert.equal(preferred(),'337px')
})

test('A previously expanded pane that is clamped after resize shrinks from its rendered width',async t=>{
  const {resize,values,preferred}=await panelSize(t)
  await resize(1440,522)
  await key('ArrowLeft')
  assert.equal(preferred(),'546px')
  await resize(920,497)
  assert.deepEqual(values(),[336,497,497])
  await key('ArrowRight')
  assert.equal(preferred(),'473px')
})

test('A malformed export receipt stays on this task, says to verify and cannot resend',async t=>{
  const {decisions}=await setup(t,{omitRevision:true,requestTitle:'将以上结果新建为 Word 文件？\n/X/周报.docx\n仅创建这一个文件，不覆盖已有文件。'})
  await click('[data-choice=once]')
  await flush()
  assert.match(q('.tb-row[aria-pressed=true]').textContent,/核对会场容量/)
  assert.match(q('.tb-fault')?.textContent||'',/保存结果待核对/)
  assert.equal(qa('[data-choice=once]').length,0)
  assert.equal(qa('[data-choice=deny]').length,0)
  await key('Enter')
  assert.deepEqual(decisions,[['a','once']])
})

test('Focus and tab updates during the first project commit do not consume a single retry and flash an outage',async t=>{
  await setup(t,{starting:6,empty:true})
  for(let i=0;i<2;i++){
    await act(async()=>window.dispatchEvent(new Event('focus')))
    assert.match(q('.tb-empty').textContent,/正在同步/)
    assert.equal(qa('.tb-warning').length,0)
    assert.equal(qa('[data-choice=once]').length,0)
  }
  await act(async()=>window.dispatchEvent(new Event('focus')))
  assert.match(q('.tb-empty').textContent,/还没有任务/)
  assert.equal(qa('.tb-warning').length,0)
})

test('A continuing outage leads to an explicit retry, which rechecks the recovered host',async t=>{
  const original=Date.now()
  let elapsed=0
  t.mock.method(Date,'now',()=>original+elapsed)
  await setup(t,{starting:4,empty:true})
  assert.equal(qa('.tb-warning').length,0)
  elapsed=8000
  await act(async()=>window.dispatchEvent(new Event('focus')))
  assert.match(q('.tb-warning')?.textContent||'',/重试/)
  assert.equal(qa('[data-choice=once]').length,0)
  await click('.tb-warning button')
  assert.equal(qa('.tb-warning').length,0)
  assert.match(q('.tb-empty').textContent,/还没有任务/)
})

test('Returning to an entered conversation works via header button and symmetric ⇧⌘0 shortcut',async t=>{
  const {state,decisions}=await setup(t)
  assert.equal(q('[data-return-chat]'),null)
  const active={id:'tab1',entityId:'a',agentSessionAgent:'studio-local',executionHostId:'local'}
  state.unifiedTabsByWorktree={'folder:x':[active]}
  state.getActiveTab=()=>active
  state.activateTab=()=>{}
  await click('[data-open-original]')
  assert.equal(q('.tb-root'),null)
  await act(async()=>window.dispatchEvent(new window.KeyboardEvent('keydown',
    {key:'0',code:'Digit0',metaKey:true,shiftKey:true,bubbles:true,cancelable:true})))
  await flush()
  assert.ok(q('.tb-root'))
  assert.ok(q('[data-return-chat]'))
  await act(async()=>window.dispatchEvent(new window.KeyboardEvent('keydown',
    {key:'0',code:'Digit0',metaKey:true,shiftKey:true,bubbles:true,cancelable:true})))
  assert.equal(q('.tb-root'),null)
  await act(async()=>window.dispatchEvent(new Event('studio-open-board')))
  await flush()
  await click('[data-return-chat]')
  assert.equal(q('.tb-root'),null)
  assert.deepEqual(decisions,[])
})
