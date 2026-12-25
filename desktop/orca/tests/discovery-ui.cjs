// Component-level paths run with local React + jsdom. Actual Electron focus,
// menu geometry, IME and model calls are checked separately in the app.
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {join}=require('node:path')
const {JSDOM}=require('jsdom')
const {buildSync}=require('esbuild')
const {window}=new JSDOM('<!doctype html><main></main>',{url:'https://studio.invalid/'})
global.window=window
global.document=window.document
global.IS_REACT_ACT_ENVIRONMENT=true
window.HTMLElement.prototype.scrollIntoView=()=>{}
window.HTMLDialogElement.prototype.showModal=function(){this.open=true}
window.HTMLDialogElement.prototype.close=function(){this.open=false}
const React=require('react')
const {createElement:h,act}=React
const {createRoot}=require('react-dom/client')
function load(file){
  const {outputFiles}=buildSync({entryPoints:[join(__dirname,'..','src',file)],format:'cjs',bundle:true,write:false})
  const target={exports:{}}
  new Function('module',outputFiles[0].text)(target)
  return target.exports
}
const {createDesk,reviewPair}=load('Desk.jsx')
const {createTeams,weeklyExample}=load('Teams.jsx')
const {Proof,Guide}=createDesk(React)
const main=document.querySelector('main')
const q=selector=>main.querySelector(selector)
const all=selector=>Array.from(main.querySelectorAll(selector))
const click=element=>act(async()=>{
  if(typeof element==='string')element=all('button').find(b=>b.textContent.trim()===element)
  assert.ok(element)
  assert.ok(!element.disabled)
  element.click()
})
async function render(t,child){
  const root=createRoot(main)
  t.after(async()=>act(async()=>root.unmount()))
  await act(async()=>root.render(child))
}
const type=(field,content)=>act(async()=>{
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field),'value').set.call(field,content)
  field.dispatchEvent(new window.Event('input',{bubbles:true}))
})
const {Shortcuts,Collaboration,Actions}=createDesk(React)
const {answerSeed,factReview,recoveryQuestion}=load('Desk.jsx')
const {reviewExample}=load('Guidance.jsx')
const {weeklySetup}=load('Teams.jsx')
for(const [workspaceKind,labels,commands] of [
  ['home',['生成文稿','生成表格','文件清单'],['文稿','表格','清单']],
  ['folder',['文件清单','复核附件','查看出处'],['清单','复核','出处']],
  ['git',['文件清单','审阅代码','对照文件'],['清单','审阅','对照']]
])test('A new '+workspaceKind+' chat offers relevant commands and only fills the composer',async t=>{
  const events=[]
  await render(t,h(Shortcuts,{shelf:{pinned:['proof']},workspaceKind,workspacePlan:()=>events.push('preview'),
    launch:id=>events.push(id),fill:value=>events.push(value)}))
  const buttons=all('.folio-project-actions button')
  assert.deepEqual(buttons.map(b=>b.textContent.trim()),['按我的需求分工',...labels])
  assert.equal(new Set(buttons.map(b=>b.querySelector('path').getAttribute('d'))).size,4)
  for(const button of buttons)await click(button)
  assert.deepEqual(events,['preview',...commands.map(cmd=>'/'+cmd+' ')])
  assert.ok(all('button').some(b=>b.textContent.includes('全部模板')))
})
function scene(options={}){
  const history=[]
  const props={
    initial:'review',teams:[],prepareInput:text=>({occupied:false,apply:async mode=>{history.push(['input',text,mode]);return true}}),
    activate:async template=>history.push(['team',template]),close:()=>history.push('closed'),
    committed:()=>history.push('done'),start:name=>history.push(['go',name]),...options
  }
  return [h(Collaboration,props),history]
}
test('A blank chat explains the work before model or team selection and keeps personal shortcuts',async t=>{
  const opens=[]
  await render(t,h(Shortcuts,{shelf:{pinned:['proof']},launch:id=>opens.push(id)}))
  const actions=all('[data-open-desk]')
  assert.ok(actions.find(b=>b.textContent.includes('检查一份草稿')&&/原文.*差异.*修订稿/.test(b.textContent)))
  assert.ok(actions.find(b=>b.textContent.includes('一起写周报')&&/审校.*数字.*编辑/.test(b.textContent)))
  for(const name of ['review','weekly','gallery','proof','notes','polish','demo'])await click(q('[data-open-desk="'+name+'"]'))
  assert.deepEqual(opens,['review','weekly','gallery','proof','notes','polish','demo'])
})
test('Switching examples is read-only. Quote preview and the editable command use the same material',async t=>{
  const [child,history]=scene()
  await render(t,child)
  assert.match(q('dialog').textContent,/980.*960.*运费另计.*周五/)
  await click('一起写周报')
  assert.match(q('dialog').textContent,/8 条.*5 个.*8 人.*3 个/)
  assert.match(q('dialog').textContent,/每次.*发送/)
  await click('检查一份草稿')
  assert.deepEqual(history,[])
  await click('填入示例')
  assert.deepEqual(history,[['input',reviewExample,'fill'],'done'])
})
test('Own material requires a source and a draft. The conflict dialog never merges or drops typed material',async t=>{
  let pending=[]
  const [child,history]=scene({prepareInput:text=>({occupied:true,canStash:true,apply:async mode=>pending.push({text,mode})})})
  await render(t,child)
  await click('用我的材料')
  const [source,draft]=all('textarea')
  assert.equal(document.activeElement,source)
  await type(source,'实收 3 笔。')
  assert.ok(q('.sd-primary').disabled)
  await type(draft,'收到 5 笔。')
  await click('填入对话')
  assert.deepEqual(pending,[])
  await click('取消')
  assert.equal(draft.value,'收到 5 笔。')
  await click('填入对话')
  await click('暂存原稿后填入')
  assert.equal(pending.length,1)
  assert.equal(pending[0].mode,'save')
  assert.match(pending[0].text,/^\/协作 .*\n原文：实收 3 笔。\n草稿：收到 5 笔。$/)
  assert.deepEqual(history,['done'])
})
test('Weekly preview needs no draft. Activation is deliberate and collision cancel leaves the current team intact',async t=>{
  let applied=0
  const [child,history]=scene({initial:'weekly',prepareInput:()=>({occupied:true,canStash:true,apply:async()=>applied++})})
  await render(t,child)
  await click('启用并填入示例')
  assert.deepEqual(history,[])
  await click('取消')
  await click('用我的材料')
  await type(q('textarea'),'周五交付，下周一跟进。')
  await click('启用并填入')
  await click('暂存原稿后填入')
  assert.equal(history[0][1].title,'周报审校')
  assert.equal(applied,1)
  assert.deepEqual(history.slice(1),['done'])
})
test('A customized team is never silently reused and a saved one is never duplicated',async t=>{
  const existing={...weeklySetup([]),id:'mine'}
  const custom={...existing,members:existing.members.map(m=>({...m,botId:'private'}))}
  assert.equal(weeklySetup([custom]).title,'周报审校 2')
  const [child,history]=scene({initial:'weekly',teams:[existing]})
  await render(t,child)
  await click('启用并填入示例')
  assert.deepEqual(history,[['team',existing],['input',weeklyExample(existing),'fill'],'done'])
})
test('Weekly preview with unusable input refuses to switch and retains unsaved work',async t=>{
  const [child,history]=scene({initial:'weekly',prepareInput:()=>({occupied:true,canStash:false})})
  await render(t,child)
  await click('用我的材料')
  await type(q('textarea'),'请核对 80 份。')
  await click('启用并填入')
  assert.match(q('[role=alert]').textContent,/输入框|草稿/)
  await click(q('[aria-label="关闭分工协作"]'))
  await click('取消')
  assert.equal(q('textarea').value,'请核对 80 份。')
  assert.deepEqual(history,[])
})
test('Offline preview provides usable next steps and never activates a team',async t=>{
  const [child,history]=scene({offline:true})
  await render(t,child)
  assert.match(q('dialog').textContent,/模型/)
  assert.match(q('dialog').textContent,/960/)
  await click('查看连接步骤')
  assert.deepEqual(history,[['go','teams']])
})
const message=(role,text,id)=>({role,id,blocks:[{type:'text',text}]})
test('A local conversation error cannot count as an editable answer or a line-count mismatch',()=>{
  const {isStatusReply}=load('Results.jsx')
  const {replyLength}=load('Desk.jsx')
  for(const content of ['暂时无法读取这段对话。请稍后重试，原记录已保留。','当前对话的所有者已变更，请重新打开。',
      '找不到此项目的会话记录，请新建对话。','项目目录已被替换，请新建聊天。',
      '第 1 步「编辑」未完成。等待本机模型回复超时。没有自动重发。请等模型空闲后，核对需求并重新确认分工。']){
    const data=[message('user','列三个要点。全文恰好3行，共120字以内。','u'),message('assistant',content,'a')]
    assert.equal(isStatusReply(content),true)
    assert.equal(replyLength(data),null)
    assert.equal(answerSeed(data,{kind:'notes',id:'a',content}),null)
    assert.equal(answerSeed(data,{kind:'proof',id:'a',content}),null)
    assert.equal(recoveryQuestion(data,{id:'a',content}),'')
  }
  assert.equal(isStatusReply('如果出现「项目目录已被替换，请新建聊天。」，先检查目录。'),false)
})
test('An interrupted answer is not an output. Only its own plain question can go back into the input.',()=>{
  const {interruptionKind,isStatusReply}=load('Results.jsx')
  const failures=['当前可用内存过低，本轮没有调用模型。请等待。','本机模型准备中断。请检查。','无法从 http://127.0.0.1:12346/v1 取得有效响应。请检查。']
  for(const content of failures){
    const row=message('assistant',content,'reply')
    const data=[message('user','只说一句话。','one'),row,message('user','另一个问题','two')]
    const detail={id:row.id,content}
    assert.equal(isStatusReply(content),true)
    assert.equal(answerSeed(data,{...detail,kind:'proof'}),null)
    assert.equal(recoveryQuestion(data,detail),'只说一句话。')
    assert.equal(recoveryQuestion(data,{...detail,id:'other'}),'')
    assert.equal(recoveryQuestion(data.concat(row),detail),'')
    assert.equal(recoveryQuestion([data[0],{...row,streaming:true}],detail),'')
    for(const bad of ['/工作流 启动','@旧文件','／工具','file:///tmp/file','<orca_context>','[文件](orca-x)'])
      assert.equal(recoveryQuestion([message('user',bad,'input'),row],detail),'')
    assert.equal(recoveryQuestion([{role:'user',blocks:[{type:'file'},{type:'text',text:'看附件'}]},row],detail),'')
  }
  assert.equal(interruptionKind('有人问我为什么本机模型准备中断。'),'')
  assert.equal(interruptionKind('无法从 http://example.com/v1 取得有效响应。'),'')
})
test('Follow-up requires the right reply and isolates labeled evidence even across duplicate replies',()=>{
  const content='共有 12 套，运费另计。@小李 明天核对报价。'
  const messages=[message('user','检查\n原文：先付 100 元。','q1'),message('assistant',content,'first'),
    message('user','编一段假设的计划。','q2'),message('assistant',content,'second')]
  const detail={kind:'proof',id:'first',content}
  assert.deepEqual(answerSeed(messages,detail),{source:'先付 100 元。',draft:content})
  assert.deepEqual(answerSeed(messages,{...detail,id:'second'}),{source:'',draft:content})
  assert.equal(answerSeed(messages,{...detail,id:undefined}),null)
  assert.equal(answerSeed(messages,{...detail,id:'other'}),null)
  assert.equal(answerSeed(messages,{...detail,selection:'不存在'}),null)
  assert.deepEqual(answerSeed(messages,{...detail,selection:'明天核对报价。'}),{source:'先付 100 元。',draft:'明天核对报价。'})
  assert.equal(answerSeed(messages,{...detail,kind:'notes'}),content)
  messages[0].blocks.push({type:'file'})
  assert.equal(answerSeed(messages,detail).source,'')
  for(const unsafe of ['[内容](orca-secret)','<orca_context>任务</orca_context>','/write 请把记录写下']){
    assert.equal(answerSeed([message('assistant',unsafe,'first')],{...detail,content:unsafe}),null)
  }
})
test('Extracted items can be edited before adding. Opening the dialog does not mutate tasks',async t=>{
  const changes=[]
  await render(t,h(Actions,{seed:'@小李 明天核对报价\n- [ ] 核对数据',settings:{tasks:[]},close:()=>changes.push('closed'),importTasks:v=>changes.push(v)}))
  assert.ok(q('input[type="checkbox"]'))
  assert.match(q('footer').textContent,/添加 \d+ 项待办/)
  assert.deepEqual(changes,[])
  await click(q('[aria-label="关闭随手整理"]'))
  assert.deepEqual(changes,['closed'])
})

test('Repeated Escape cancels discard in place and never allows Chromium to close a dirty dialog',async t=>{
  const [child,history]=scene()
  await render(t,child)
  await click('用我的材料')
  await type(q('textarea'),'编辑中的记录')
  async function escape(extra){
    const key=new window.KeyboardEvent('keydown',{key:'Escape',cancelable:true,bubbles:true,...extra})
    await act(async()=>document.activeElement.dispatchEvent(key))
    assert.ok(key.defaultPrevented)
  }
  await escape({isComposing:true})
  assert.equal(q('[role=alertdialog]'),null)
  await escape()
  assert.ok(q('[role=alertdialog]'))
  await escape({repeat:true})
  assert.ok(q('[role=alertdialog]'))
  await escape()
  assert.equal(q('[role=alertdialog]'),null)
  assert.ok(q('dialog').open)
  assert.equal(q('textarea').value,'编辑中的记录')
  assert.deepEqual(history,[])
})

test('Checking example format is reversible and a pane blur cannot discard or share hand-entered work',async t=>{
  const hold={current:null},ctx={resume:hold,token:'original'}
  const [child,events]=scene(ctx)
  const root=createRoot(main)
  t.after(async()=>act(async()=>root.unmount()))
  const put=el=>act(async()=>root.render(el))
  await put(child)
  await click('用我的材料')
  await type(q('textarea'),'原来这份 100 元。')
  await type(all('textarea')[1],'我写到这里。')
  await click('查看示例')
  assert.match(q('.sc-example').textContent,/960/)
  assert.ok(!q('.sc-material'))
  await click('继续编辑材料')
  assert.equal(q('textarea').value,'原来这份 100 元。')
  await put(null)
  await put(child)
  assert.equal(all('textarea')[1].value,'我写到这里。')
  await put(null)
  await put(scene({...ctx,token:'unrelated'})[0])
  assert.equal(q('textarea'),null)
  assert.deepEqual(events,[])
})
test('A detached team is disclosed before use. It never masquerades as a single model',async t=>{
  const [child,events]=scene({detached:'已归档的分工'})
  await render(t,child)
  assert.match(q('dialog').textContent,/已归档的分工.*切回单聊/)
  assert.doesNotMatch(q('dialog').textContent,/同一个本机模型/)
  assert.ok(!all('button').some(el=>/填入示例/.test(el.textContent)&&!el.disabled))
  assert.deepEqual(events,[])
})
test('Recheck even the active preset before applying an input and keep fields on rejection',async t=>{
  const existing={...weeklySetup([]),id:'this'}
  const checked=[]
  const [child,events]=scene({initial:'weekly',current:existing,teams:[existing],
    verify:async team=>{checked.push(team.id);throw Error('分工变更')}})
  await render(t,child)
  await click('用我的材料')
  await type(q('textarea'),'保留的进展')
  await click('填入对话')
  assert.deepEqual(checked,['this'])
  assert.deepEqual(events,[])
  assert.equal(q('textarea').value,'保留的进展')
  assert.match(q('[role=alert]').textContent,/分工变更/)
})
test('Offline intent never suggests enabling an unavailable model or sending its material',async t=>{
  const [child]=scene({initial:'weekly',offline:true})
  await render(t,child)
  assert.match(q('.sc-context').textContent,/连接.*周报/)
  assert.doesNotMatch(q('.sc-context').textContent,/每次.*点发送|启用/)
})
test('Inline prior-draft text is not evidence for the reply (ordinary action and result panel)',async t=>{
  const question='请核对\n原文：实付 100 元。草稿：实付 900 元。\n草稿：实付 900 元。'
  const draft='实付 900 元。'
  assert.equal(answerSeed([message('user',question,'q'),message('assistant',draft,'r')],
    {id:'r',kind:'proof',content:draft}).source,'')
  await render(t,h(Proof,{seed:{source:question,draft}}))
  assert.equal(q('textarea').value,'')
  assert.equal(q('.sp-results'),null)
})

test('The personal-material shortcut starts on empty fields and authorizes replacing only that exact sample',async t=>{
  const replacements=[]
  const [child]=scene({personalize:'sample',prepareInput:(text,options)=>{
    replacements.push([text,options]);return {occupied:false,apply:async()=>{}}
  }})
  await render(t,child)
  const origin=all('textarea')
  assert.deepEqual(origin.map(x=>x.value),['',''])
  await type(origin[0],'新材料 1')
  await type(origin[1],'草稿 2')
  await click('填入对话')
  const [text,options]=replacements[0]
  assert.equal(options.example,reviewExample)
  assert.match(text,/原文：新材料 1\n草稿：草稿 2$/)
  assert.doesNotMatch(text,/980 元|周五寄出/)
})


test('Returning to an active weekly team keeps its identity even if there is a second preset',async t=>{
  const first={...weeklySetup([]),id:'other',title:'另一份周报'}
  const active={...weeklySetup([]),id:'this',title:'本项目周报'}
  const checked=[]
  const [child,events]=scene({initial:'weekly',personalize:'empty',current:active,teams:[first,active],
    verify:async team=>checked.push(team.id)})
  await render(t,child)
  assert.match(q('.sc-context').textContent,/已启用「本项目周报」/)
  await type(q('textarea'),'本周新增 13 项')
  await click('填入对话')
  assert.deepEqual(checked,['this'])
  assert.ok(!events.some(e=>e[0]==='team'))
  assert.match(events[0][1],/本周新增 13 项/)
})
test('Simple home offers whole requests on demand, keeps shortcuts, and fills without sending',async t=>{
  const actions=[],drafts=[]
  await render(t,h(Shortcuts,{shelf:{pinned:['proof']},simple:true,launch:id=>actions.push(id),fill:text=>drafts.push(text)}))
  const toggle=q('[aria-expanded]')
  assert.equal(toggle?.textContent,'看看例子')
  assert.equal(toggle.getAttribute('aria-expanded'),'false')
  assert.ok(!/检查一份草稿|周报|亲子|报价示例/.test(main.textContent))
  await click(toggle)
  assert.equal(toggle.getAttribute('aria-expanded'),'true')
  assert.ok(q('#'+toggle.getAttribute('aria-controls')))
  assert.match(main.textContent,/只填入|不会发送/)
  const examples=all('[data-example]')
  assert.ok(examples.length>=3)
  for(const sample of examples)assert.ok(sample.innerText?.length>=15||sample.textContent.length>=15)
  await click(examples[1])
  assert.deepEqual(actions,[])
  assert.equal(drafts.length,1)
  assert.ok(examples[1].textContent.includes(drafts[0])&&!drafts[0].startsWith('/'))
  assert.equal(toggle.getAttribute('aria-expanded'),'false')
  await click(toggle)
  for(const name of ['review','weekly','gallery','proof','notes','polish','demo'])await click(q('[data-open-desk="'+name+'"]'))
  assert.deepEqual(actions,['review','weekly','gallery','proof','notes','polish','demo'])
  await act(async()=>q('[data-example]').dispatchEvent(new window.KeyboardEvent('keydown',{key:'Escape',bubbles:true})))
  assert.equal(document.activeElement,toggle)
  assert.equal(toggle.getAttribute('aria-expanded'),'false')
})

test('用户明确置顶的两项模板直接出现在新对话，展开例子不复制同一个入口',async t=>{
  const actions=[],shelf={pinned:['custom-1','sheet','polish'],
    items:[{id:'custom-1',title:'家长会时间通知',format:'chat',body:'请写一段简短通知'}]}
  await render(t,h(Shortcuts,{shelf,simple:true,launch:id=>actions.push(id)}))
  assert.deepEqual(all('.sp-pins [data-open-desk]').map(row=>row.dataset.openDesk),['custom-1','sheet'])
  assert.equal(q('.sp-pins button').title,'家长会时间通知')
  await click(q('.sp-pins button'))
  assert.deepEqual(actions,['custom-1'])
  await click(q('.sp-links [aria-expanded]'))
  assert.equal(all('[data-open-desk="custom-1"]').length,1)
  assert.ok(q('[data-open-desk=proof]')&&q('[data-open-desk=notes]'))
})


for(const simple of [false,true])test('周报模板和固定团队入口相互独立 '+simple,async t=>{
  const actions=[]
  await render(t,h(Shortcuts,{shelf:{pinned:['weekly']},simple,launch:id=>actions.push(id)}))
  const shortcut=q('[data-open-desk="recipe:weekly"]')
  assert.ok(shortcut?.textContent.includes('工作周报'))
  await click(shortcut)
  if(simple)await click(q('.sp-links [aria-expanded]'))
  await click(q('[data-open-desk=weekly]'))
  assert.deepEqual(actions,[{type:'recipe',id:'weekly'},'weekly'])
})

test('Low memory is per chat, opt in, busy-safe and never replays a draft',async t=>{
  const {useChatMemory}=load('ChatMemory.jsx').createChatMemoryTools(React)
  const values=[]
  let props={id:'a',visible:true,open:true,blocked:false}
  function Demo(){
    const m=useChatMemory({...props,call:async(action,{type})=>{
      assert.equal(action,'chatMemory')
      values.push(type)
      return {model:'local/Example',active:type==='start',failed:false}
    },close:()=>values.push('close'),issue:err=>assert.fail(err.message)})
    return h('div',{'data-on':m.active},m.panel)
  }
  const root=createRoot(main)
  t.after(async()=>act(async()=>root.unmount()))
  const run=async()=>act(async()=>root.render(h(Demo)))
  await run()
  assert.deepEqual(values,['check'])
  assert.match(main.textContent,/同一.*模型/)
  assert.match(main.textContent,/文字.*慢/)
  assert.match(main.textContent,/退出.*关闭/)
  await click('开启省内存模式')
  assert.equal(q('[data-on]').dataset.on,'true')
  props.blocked=true
  await run()
  assert.equal(q('button').disabled,true)
  props.blocked=false
  await run()
  await click('关闭省内存模式')
  assert.equal(q('[data-on]').dataset.on,'false')
  assert.deepEqual(values,['check','start','close','stop','close'])
  props={...props,id:'b',open:false}
  await run()
  assert.equal(values.at(-1),'status')
  assert.equal(main.textContent,'')
})
test('复核时可选择原来这一轮的需求，不会错用后续追问或把参考附件当成原文',async t=>{
  const question='给30人办讲座，预算3000元，写一段活动邀请。'
  const content='欢迎来参加，限30人，速报名！预算3000元，人均100元。'
  const turns=[message('user',question,'q1'),message('assistant',content,'first'),
    message('user','10 减 8 是多少？','q2'),message('assistant','2','second')]
  const detail={kind:'proof',id:'first',content}
  const seed=answerSeed(turns,detail)
  assert.equal(seed.source,'')
  assert.equal(seed.request,question)
  const history=[]
  await render(t,h(Proof,{seed,latest:'2',question:'10 减 8 是多少？',close:()=>history.push('closed')}))
  assert.equal(q('.sp-fields textarea').value,'')
  await click('用本轮需求核对')
  assert.equal(q('.sp-fields textarea').value,question)
  assert.equal(all('.sp-fields textarea')[1].value,content)
  assert.deepEqual(all('.sp-mark span').map(b=>b.textContent),['限30人','速报名'])
  await click(q('.sp-mark'))
  const draft=all('.sp-fields textarea')[1]
  assert.equal(draft.value.slice(draft.selectionStart,draft.selectionEnd),'限30人')
  await click(q('[aria-label="关闭发前核对"]'))
  assert.deepEqual(history,['closed'])
  for(const q of ['/mac 看看报价3000元','请根据 @A.md 给30人安排活动','假设限30人，给我几个例子',
    '旧稿 1：限30人','原文：30人\n原文：20人','帮我缩短旧稿：限30人','草稿：限30人','给30人举个例子','3000元'.repeat(8700)]){
    const input=[message('user',q,'q'),turns[1]]
    assert.ok(!answerSeed(input,detail)?.request,q.slice(0,30))
  }
  turns[0].blocks.push({type:'file'})
  assert.ok(!answerSeed(turns,detail)?.request)
})

test('自动调节无需设置、不发送草稿。只在展开时显示检测值，保留手动选择',async t=>{
  const {useChatMemory}=load('ChatMemory.jsx').createChatMemoryTools(React)
  let props={id:undefined,candidate:'local/A',open:false,visible:true,blocked:false,working:false}
  let policy='auto',route,plan
  const values=[]
  function Demo(){
    plan=useChatMemory({...props,call:async(action,{type})=>{
      assert.equal(action,'chatMemory')
      values.push(type)
      if(['auto','standard','start'].includes(type))policy=type==='start'?'compact':type
      return {policy,route,model:'local/A',active:policy==='compact',
        sample:type==='check'?{ram:96,available:15,budget:10,pressure:1,route:'compact'}:null}
    },close:()=>{},issue:err=>assert.fail(err.message)})
    return h('div',null,plan.panel)
  }
  const root=createRoot(main)
  t.after(async()=>act(async()=>root.unmount()))
  const run=async()=>act(async()=>root.render(h(Demo)))
  await run()
  assert.equal(plan.label,'')
  assert.deepEqual(values,[])
  props={...props,id:'a',candidate:undefined}
  await run()
  assert.equal(plan.label,'自动调节')
  assert.deepEqual(values,['status'])
  route='compact'
  props.working=true
  await run()
  assert.match(plan.label,/按需加载/)
  props.open=true
  props.blocked=true
  await run()
  assert.match(main.textContent,/96 GB/)
  assert.match(main.textContent,/15 GB/)
  assert.ok(all('[data-policy]').length===3&&all('[data-policy]').every(b=>b.disabled))
  props.blocked=props.working=false
  await run()
  await click(q('[data-policy=standard]'))
  assert.equal(policy,'standard')
  await click(q('[data-policy=auto]'))
  assert.equal(policy,'auto')
  assert.equal(values.filter(v=>v==='start').length,0)
})

test('分工协作默认使用当前输入，保留两种原场景，点预览不启用团队或发送',async t=>{
  const [child,history]=scene({initial:'together',canArrange:true,savedPlans:1,plainInput:()=> '设计浇灌排班，再写一份说明。'})
  await render(t,child)
  assert.match(q('.folio-custom').textContent,/浇灌排班.*已保存的分工/)
  assert.equal(q('.sc-switch button[aria-pressed=true]').textContent,'按我的需求')
  await click('一起写周报')
  assert.ok(q('.sc-example'))
  await click('检查一份草稿')
  assert.ok(q('.sc-example'))
  await click('按我的需求')
  assert.deepEqual(history,[])
  await click('预览分工')
  assert.deepEqual(history,[['go','plan']])
})
test('输入为空时继续在同一个输入框编写需求，离线可以先预览',async t=>{
  const [child,history]=scene({initial:'together',canArrange:true,offline:true,plainInput(){throw Error('empty')}})
  await render(t,child)
  assert.match(q('dialog').textContent,/离线预览/)
  await click('回到输入框写需求')
  assert.deepEqual(history,[['go','plan']])
})

test('length feedback measures only the latest eligible reply, never the next draft or quoted source',()=>{
  const {replyLength}=load('Desk.jsx')
  const user=(text)=>({role:'user',id:'question',blocks:[{type:'text',text}]})
  const answer=(text)=>({role:'assistant',id:'answer',blocks:[{type:'text',text}]})
  const body='笔'.repeat(160)+' 🍀\n'
  const last=user('排时间，写一段通知。共160字以内。')
  assert.deepEqual(replyLength([last,answer(body)]),{id:'answer',count:161,limit:160})
  assert.equal(replyLength([last,answer(body.slice(0,160))]),null)
  assert.equal(replyLength([last,answer(body),user('再给一个例子')]),null)
  assert.equal(replyLength([last,{...answer(body),streaming:true}]),null)
  assert.equal(replyLength([last,answer('**字**'.repeat(32))]),null)
  for(const text of ['每段共100字以内。','复述原文：共10字以内。','翻译“共100字以内。”','两条共120字左右。','合计50字以上。','/协作 共100字以内。']){
    assert.equal(replyLength([user(text),answer(body)]),null,text)
  }
})

test('shortening requests use the measured count, keep schedule structure and do not repeat private content',()=>{
  const {shorteningRequest}=load('Desk.jsx')
  const info={limit:160,count:193}
  const text=shorteningRequest(info,'教阿明用表格，排一天练习计划，再出两道自测题。')
  assert.match(text,/全文最多160字.*193字.*88字/)
  assert.match(text,/保留时段/)
  assert.doesNotMatch(text,/阿明/)
  assert.doesNotMatch(shorteningRequest(info,'拟开场白，再写一份问卷。'),/时段/)
  assert.equal(load('TaskIntent.js').classifyTask(text,{hasContext:true}).kind,'direct')
})

function createPrefTest(t,narrow){
  const queries=new Set(),calls=[]
  const query={matches:narrow,addEventListener:(type,cb)=>queries.add(cb),removeEventListener:(type,cb)=>queries.delete(cb)}
  const original=window.matchMedia
  window.matchMedia=()=>query
  t.after(()=>{window.matchMedia=original})
  const host={settings:{theme:'system',nativeChatAppearance:{fontSize:15,width:'comfortable'}},
    async updateSettingsOrThrow(delta){calls.push(delta)}}
  const store=selector=>selector(host)
  store.getState=()=>host
  const Prefs=load('Preferences.jsx').createPreferences(React,store,
    ({part})=>h('div',{'data-test-maintenance':part}),()=>null)
  return {view:opts=>h(Prefs,{close:()=>calls.push('close'),advanced:key=>calls.push(['advanced',key]),
    openLocal:key=>calls.push(['chat',key]),canRoute:true,...opts}),calls}
}

test('Preferences keep host values, separate local chat controls from settings links and make no automatic changes',async t=>{
  const {view,calls}=createPrefTest(t,false)
  await render(t,view({model:'自动选模型 · 自动调节'}))
  assert.equal(document.activeElement,q('[role=tab][aria-selected=true]'))
  assert.match(all('select')[1].querySelector('option[value="13"]').textContent,/13 · 默认/)
  assert.equal(q('[role=tablist]').getAttribute('aria-orientation'),'vertical')
  assert.deepEqual(all('select').map(el=>el.value),['system','15','comfortable'])
  assert.deepEqual(all('[role=tab]').map(b=>b.innerText||b.textContent),['外观','本次对话','通知与权限','数据与关于'])
  for(const b of all('[role=tab]')){
    const pane=document.getElementById(b.getAttribute('aria-controls'))
    assert.equal(pane.getAttribute('aria-labelledby'),b.id)
    assert.equal(pane.hidden,b.getAttribute('aria-selected')!=='true')
  }
  await click('本次对话')
  assert.match(q('[role=tabpanel]:not([hidden])').textContent,/自动选模型 · 自动调节/)
  assert.deepEqual(calls,[])
  for(const k of ['teams','routing','behavior','memory'])await click(q('[data-setting='+k+']'))
  await click('通知与权限')
  for(const k of ['notifications','shortcuts','developer-permissions','privacy'])await click(q('[data-setting='+k+']'))
  await click('数据与关于')
  assert.ok(q('[role=tabpanel]:not([hidden]) [data-test-maintenance=data]'))
  await click('完整设置…')
  assert.deepEqual(calls,[...['teams','routing','behavior','memory'].map(k=>['chat',k]),
    ...['notifications','shortcuts','developer-permissions','privacy',undefined].map(k=>['advanced',k])])
})

test('Narrow settings tabs follow keyboard focus. A pending plan keeps route controls disabled',async t=>{
  const {view,calls}=createPrefTest(t,true)
  await render(t,view({canRoute:false,locked:true}))
  assert.equal(q('[role=tablist]').getAttribute('aria-orientation'),'horizontal')
  const press=key=>act(async()=>q('[role=tab][aria-selected=true]').dispatchEvent(new window.KeyboardEvent('keydown',{key,bubbles:true})))
  await press('ArrowRight')
  assert.equal(document.activeElement.textContent,'本次对话')
  assert.equal(q('[data-setting=routing]').disabled,true)
  assert.match(q('[data-setting=routing]').textContent,/确认或取消/)
  await press('End')
  assert.equal(document.activeElement.textContent,'数据与关于')
  await press('ArrowRight')
  assert.equal(document.activeElement.textContent,'外观')
  await press('ArrowUp')
  assert.equal(document.activeElement.textContent,'外观')
  assert.deepEqual(calls,[])
  await act(async()=>{
    const font=all('select')[1]
    font.value='18'
    font.dispatchEvent(new window.Event('change',{bubbles:true}))
  })
  assert.deepEqual(calls,[{nativeChatAppearance:{width:'comfortable',fontSize:18}}])
})

test('Appearance preferences allow switching Light/Dark/System mode pills and user-selected UI accent presets or custom colors with WCAG AA contrast',async t=>{
  const {UI_ACCENTS,deriveCustomPalette,contrastRatio,readUiTheme,setUiAccent}=load('Theme.jsx')
  t.after(()=>act(async()=>{setUiAccent('cobalt');window.localStorage.removeItem('studio.ui.custom')}))
  const {view,calls}=createPrefTest(t,false)
  await render(t,view({}))
  await click(q('[data-theme-mode=dark]'))
  await click(q('[data-theme-mode=light]'))
  assert.deepEqual(calls,[{theme:'dark'},{theme:'light'}])
  for(const item of UI_ACCENTS){
    await click(q('[data-accent-choice='+item.id+']'))
    assert.equal(document.documentElement.dataset.studioAccent,item.id)
    assert.equal(readUiTheme().accent,item.id)
    assert.ok(contrastRatio(item.lightPrimary,'#f4f7fc')>=4.5,item.id+' light contrast')
    assert.ok(contrastRatio(item.darkAccent,'#162235')>=4.5,item.id+' dark contrast')
  }
  for(const extreme of ['#fff8b0','#05070d','#22d3ee','#ff3388']){
    const custom=deriveCustomPalette(extreme)
    assert.ok(contrastRatio(custom.lightPrimary,'#f4f7fc')>=4.5,extreme+' clamped light')
    assert.ok(contrastRatio(custom.partner,'#ffffff')>=4.5,extreme+' clamped button gradient')
    assert.ok(contrastRatio(custom.darkAccent,'#162235')>=4.5,extreme+' clamped dark')
  }
  await act(async()=>{
    const input=q('.studio-swatch-custom input[type=color]')
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(input,'#10b981')
    input.dispatchEvent(new window.Event('change',{bubbles:true}))
  })
  assert.equal(document.documentElement.dataset.studioAccent,'custom')
  assert.equal(readUiTheme().custom,'#10b981')
})

test('Dynamic theme reveal radius, damped spring physics and 1-click Light/Dark quick capsule settle deterministically',async t=>{
  const {revealRadius,springStep,isEffectiveDark,runThemeReveal}=load('Theme.jsx')
  assert.ok(Math.abs(revealRadius(0,0,800,600)-1000)<1e-6)
  assert.ok(Math.abs(revealRadius(700,500,800,600)-Math.hypot(700,500))<1e-6)
  let s={x:5,v:0}
  for(let i=0;i<180;i++)s=springStep(s,0,1/60)
  assert.ok(Math.abs(s.x)<.01&&Math.abs(s.v)<.01)
  assert.equal(isEffectiveDark('dark'),true)
  assert.equal(isEffectiveDark('light'),false)
  let ran=0
  runThemeReveal({clientX:120,clientY:640},()=>{ran++})
  assert.equal(ran,1)
})

test('short corrections separate action and timing without imposing a duration or title',()=>{
  const {shorteningRequest}=load('Desk.jsx')
  const info={limit:125,count:160}
  const task='拍24秒海边短片，写脚本，列镜头表，拟标题。全文最多125字。'
  const correction=shorteningRequest(info,task)
  assert.match(correction,/脚本用短句.*起止秒数.*24秒/)
  assert.doesNotMatch(correction,/海边/)
  assert.equal(load('TaskIntent.js').classifyTask(correction,{hasContext:true}).kind,'direct')
  for(const time of ['10 到 15 秒','20 或 30 秒','至多 20 秒','1分20秒','约 20 秒','20 秒 左右']){
    assert.doesNotMatch(shorteningRequest(info,task.replace('24秒',time)),/起止秒数/,time)
  }
  assert.doesNotMatch(shorteningRequest(info,task.replace('拟标题','不要标题')),/标题只给标题本身/)
  assert.doesNotMatch(shorteningRequest(info,task+'脚本也标时间码。'),/时间只标在镜头表/)
})

test('a quoted dash is a list marker only in an isolated layout instruction, including after a project handoff',()=>{
  const {replyLength,shorteningRequest}=load('Desk.jsx')
  const task='安排一场读书会，列3件物资，再写一句招募语。用列表排成三行，每行用「- 」开头。只给三条成稿，共120字以内。'
  const measure=(request,body)=>replyLength([{role:'user',id:'u',blocks:[{type:'text',text:request}]},
    {role:'assistant',id:'a',blocks:[{type:'text',text:body}]}])
  const long='- '+'甲'.repeat(100)+'\n- '+'乙'.repeat(30)+'\n- 丙'
  const info=measure(task,long)
  assert.deepEqual(info,{id:'a',count:134,lines:3,wanted:3,limit:120})
  const edit=shorteningRequest(info,task)
  assert.match(edit,/全文恰好3行.*120字以内/)
  assert.match(edit,/每行以短横线和一个空格开头/)
  assert.doesNotMatch(edit,/读书会|物资|招募/)
  assert.equal(load('TaskIntent.js').classifyTask(edit,{hasContext:true}).kind,'direct')
  assert.equal(measure(task,'- 甲\n- 乙\n- 丙'),null)
  for(const symbol of ['「-」','“- ”','"- "']){
    const q=task.replace('「- 」',symbol)
    assert.deepEqual(measure(q,'- 甲'),{id:'a',count:2,lines:1,wanted:3,limit:120})
  }
  for(const q of ['原文：'+task,task+'附「另一个例子」。',task.replace('「- 」','「任意短语」'),
                   task.replace('每行用','避免每行用'),task.replace('开头。','开头的资料。'),
                   '每段'+task,'/命令 '+task])assert.equal(measure(q,long),null,q)
  assert.equal(measure('用列表排成三行以内。','甲'),null)
  assert.equal(measure('用列表排成三行。','甲').wanted,3)
  assert.doesNotMatch(shorteningRequest(info,'全文三行。'),/短横线/)
})

test('whole reply line checks use explicit, nonempty source lines and offer an editable correction',()=>{
  const {replyLength,shorteningRequest}=load('Desk.jsx')
  const task='拍15秒的阿明雪景短片，写脚本，列镜头表，拟标题。三行共120字以内。'
  const measure=(q,body,more={})=>replyLength([{role:'user',id:'u',blocks:[{type:'text',text:q}]},
    {role:'assistant',id:'a',blocks:[{type:'text',text:body}],...more}])
  const info=measure(task,'甲\n\n乙\r\n丙\n  \n丁')
  assert.deepEqual(info,{id:'a',count:4,lines:4,wanted:3,limit:120})
  assert.equal(measure(task,'甲\n 乙 \n\n丙'),null)
  assert.equal(measure(task,'甲\n乙',{streaming:true}),null)
  assert.equal(measure('请写一首诗。全文两行。','甲').wanted,2)
  assert.equal(measure('另拟海报标题。恰好 3 行。','甲\n乙').lines,2)
  assert.equal(measure('只给结论。总共1行。','甲\n乙').wanted,1)
  for(const text of ['每项三行。','原文：全文三行。','全文三行以内。','请翻译。共三行。','全文三行。全文两行。','给两个建议，标题三行。','示例：三行共120字以内。','给我三个选项，最多三行。','这篇文章有三行。','/协作 全文三行。']){
    assert.equal(measure(text,'甲'),null,text)
  }
  const correction=shorteningRequest(info,task)
  assert.match(correction,/全文恰好3行.*120字以内/)
  assert.match(correction,/起止秒数.*15秒/)
  assert.doesNotMatch(correction,/阿明|雪景/)
  const over=shorteningRequest({...info,count:151,lines:3},task)
  assert.match(over,/151字.*目标约\d+字/)
  assert.match(over,/标题只给标题本身/)
  assert.doesNotMatch(shorteningRequest(info,'写标题，解释标题含义。全文三行。'),/标题只给标题本身/)
  assert.equal(load('TaskIntent.js').classifyTask(over,{hasContext:true}).kind,'direct')
  assert.doesNotMatch(shorteningRequest({wanted:2},'全文两行。'),/秒|undefined|NaN|标题/)
  assert.equal(load('TaskIntent.js').classifyTask(correction,{hasContext:true}).kind,'direct')
})

test('清楚标出收费、准确定位第二笔同额数字、只改副本，支持撤销及保留后续手改',async t=>{
  const question='办亲子课，12张卡纸每张2元，画笔3支每支4元。帮我算材料费用，再写一句活动招募语。'
  const body='材料合计36元。招募语：周末亲子课，仅需36元材料费，带上孩子一起做手工吧！'
  const turns=[message('user',question,'q1'),message('assistant',body,'a1')]
  const prompt=factReview(turns)
  assert.equal(prompt.id,'a1')
  assert.equal(prompt.free,false)
  const history=[]
  await render(t,h(Proof,{seed:prompt.seed,close:()=>history.push('closed')}))
  const [source,draft]=all('.sp-fields textarea')
  assert.equal(source.value,question)
  assert.equal(draft.value,body)
  assert.deepEqual(all('.sp-mark span').map(el=>el.textContent),['36元'])
  assert.match(q('.sp-tally summary').textContent,/36 元/)
  assert.equal(all('.sp-tally dt').length,2)
  await click(q('.sp-mark'))
  assert.equal(draft.selectionStart,body.lastIndexOf('36元'))
  assert.equal(draft.value.slice(draft.selectionStart,draft.selectionEnd),'36元')
  await click(q('.sp-remove'))
  assert.equal(draft.value,body.replace('仅需36元材料费，',''))
  assert.equal(q('.sp-mark'),null)
  assert.equal(turns[1].blocks[0].text,body)
  assert.equal(source.value,question)
  await click('撤销修改')
  assert.equal(draft.value,body)
  await click(q('.sp-remove'))
  await type(draft,draft.value+' 欢迎！')
  assert.equal(q('.sp-omission'),null)
  assert.equal(q('.sp-results'),null)
  await click(q('[aria-label="关闭发前核对"]'))
  assert.deepEqual(history,[])
  await click('取消')
  assert.ok(draft.value.endsWith(' 欢迎！'))
  await click(q('[aria-label="关闭发前核对"]'))
  await click('放弃并关闭')
  assert.deepEqual(history,['closed'])
})
test('自动提醒只看当前完整答复，明确报名条件或主动定价不误拦，附件、命令不评判',()=>{
  const prompt='我准备办一个小活动，材料费36元，请写招募海报。'
  const reply=message('assistant','邀请朋友共度周末，仅需36元材料费，快来参加吧！','a1')
  const q1=message('user',prompt,'q1')
  const ask=s=>message('user',s,'q2')
  const check=(text,answer=reply)=>factReview([ask(text),answer])
  assert.equal(check(prompt)?.id,'a1')
  assert.equal(check(prompt,message('assistant','周末请来参加活动，全程免费，期待你的到来。','a2'))?.free,true)
  assert.equal(factReview([q1,reply,ask('换个话题')]),null)
  for(const input of [prompt+'报名费36元',prompt+'请建议定价方案。',prompt+'示例',prompt+'根据 @报价', '/mac '+prompt]){
    assert.equal(check(input),null,input)
  }
  assert.equal(factReview([{...q1,blocks:[...q1.blocks,{type:'attachment'}]},reply]),null)
  for(const answer of [{...reply,streaming:true},{...reply,blocks:[...reply.blocks,{type:'text',text:'其他'}]},
    {...reply,id:'orca:error%3A1'},{...reply,blocks:[{...reply.blocks[0],failure:true}]}]){
    assert.equal(check(prompt,answer),null)
  }
})

const {draftSections,locateMark}=load('ProofPanel.jsx')
const report='**费用核算（供组织者参考）**\n卡纸：12张 × 2元/张 = 24元（已知金额）\n画笔：3支 × 4元/支 = 12元（已知金额）\n合计：36元\n\n**活动招募语**\n周末亲子手工课，用卡纸与画笔共创温馨时光，欢迎报名。'
const notice=report.split('\n').at(-1)
test('只按明确的并列标题选段，普通列表、未标出的正文、代码和多级标题保持原样',()=>{
  const parts=draftSections(report)
  assert.equal(parts.length,3)
  assert.equal(parts[0].body,report)
  assert.equal(parts[2].body,notice)
  assert.deepEqual(draftSections('## 第一部分\r\n甲\r\n## 第二部分\r\n乙').slice(1),[{name:'第一部分',body:'甲'},{name:'第二部分',body:'乙'}])
  assert.equal(draftSections('【纪要】甲\n【待办】乙')[2].body,'乙')
  assert.equal(draftSections('**给自己**：先问昵称\n**给客户**：您好')[2].body,'您好')
  for(const s of ['结论：没问题。\n详情：暂无。','开头\n'+report,'## A\n甲\n### B\n乙',
    '## A\n甲\n## A\n乙','**总览**\n一段\n**细节**','**总览**\n1\n## 第二部\n2',
    '## 一\n~~~\n代码\n~~~\n## 二\n内容',report+'\n注意：收费未确认。',
    '**示例**\n内容\n**私信**\n|姓名|年龄|',report+'\u202e',report.repeat(900)]){
    assert.equal(draftSections(s).length,0,s.slice(0,40))
  }
  assert.equal(locateMark('12元，12元',1,'12元',3),null)
  assert.deepEqual(locateMark('🐶\n12元，12元',2,'12元',4),[7,10])
})
test('待发范围切换不会改原文，选段与全文各自保留手改，复制只取当前范围',async t=>{
  const source='12张卡纸每张2元，画笔3支每支4元。算材料费用，写招募语。'
  const sent=[],closed=[]
  const original=Object.getOwnPropertyDescriptor(global,'navigator')
  Object.defineProperty(global,'navigator',{value:{clipboard:{writeText:async content=>sent.push(content)}},configurable:true})
  t.after(()=>original?Object.defineProperty(global,'navigator',original):delete global.navigator)
  await render(t,h(Proof,{seed:{source,draft:report},close:()=>closed.push(true)}))
  const draft=all('.sp-fields textarea')[1],selector=q('.sp-range')
  const change=value=>act(async()=>{selector.value=String(value);selector.dispatchEvent(new window.Event('change',{bubbles:true}))})
  assert.equal(selector.options.length,3)
  assert.equal(draft.value,report)
  await change(2)
  assert.equal(draft.value,notice)
  assert.equal(q('.sp-mark'),null)
  assert.ok(!q('.sp-tally'),'选取招募语后不要混入成本明细')
  await type(draft,notice+' 欢迎！')
  await change(0)
  assert.equal(draft.value,report)
  await type(draft,report+'\n内部进度')
  await change(2)
  assert.equal(draft.value,notice+' 欢迎！')
  await click('只复制这段')
  assert.deepEqual(sent,[notice+' 欢迎！'])
  await change(1)
  assert.doesNotMatch(draft.value,/内部进度|招募|欢迎/)
  await change(0)
  assert.equal(draft.value,report+'\n内部进度')
  assert.equal(all('.sp-fields textarea')[0].value,source)
  await click(q('[aria-label="关闭发前核对"]'))
  assert.deepEqual(closed,[])
  await click('放弃并关闭')
  assert.deepEqual(closed,[true])
})

test('空工具只能恢复当前对话中相邻的同一指令，附件、重复标识、伪造回执不准代填',()=>{
  const {missingToolDraft}=load('Desk.jsx')
  const entries=Object.entries(require('../src/input-prompts.json'))
  for(const [name,row] of entries){
    const prompt='/'+name, content='**补充内容 · '+row.title+'**\n\n'+row.hint
    const pair=[message('user',prompt,'u'),message('assistant',content,'a')]
    const detail={id:'a',content}
    assert.equal(missingToolDraft(pair,detail),prompt+' ')
    assert.equal(missingToolDraft([...pair,message('user','稍等','u2')],detail),prompt+' ')
    assert.equal(missingToolDraft([message('user',prompt+' 帮我写','u'),pair[1]],detail),'')
    assert.equal(missingToolDraft([message('user','请帮我看看','u'),pair[1]],detail),'')
    assert.equal(missingToolDraft([...pair,...pair],detail),'')
    assert.equal(missingToolDraft(pair,{...detail,content:content+'...'}),'')
    assert.equal(missingToolDraft([pair[0],{...pair[1],streaming:true}],detail),'')
    assert.equal(missingToolDraft([{...pair[0],blocks:[...pair[0].blocks,{type:'file'}]},pair[1]],detail),'')
  }
})

test('只识别明确的成组纯文本成果，备注、重复名称、额外文字和单项保持整篇',()=>{
  const pair='材料费用：36元。\n活动招募语：亲子手作，欢迎来参加。'
  assert.deepEqual(draftSections(pair).map(p=>p.body),[pair,'36元。','亲子手作，欢迎来参加。'])
  const movie='脚本：小猫睡醒。\n镜头表：特写。\n发布标题：小憩。'
  assert.equal(draftSections(movie)[3].body,'小憩。')
  for(const input of ['材料费用：36元。',pair.replace('\n',' '),pair+'\n备注：待确认。',pair+'\n待确认。',
    pair+'\n材料费用：待确认',pair.replace('材料费用','用户名'),pair.replace('材料费用','合计'),
    '## 标题'+(' '.repeat(30000))+'附注\n文字\n## 结尾\n文字','\n'.repeat(31000)+'这一段没有标题']){
      assert.deepEqual(draftSections(input),[])
  }
})
test('用点击段落的序号重新提取正文，允许编辑再核对，拒绝过期、重复或越界的选择',async t=>{
  const content='费用明细：材料费36元。\n活动招募语：请和我们一起体验亲子手工。'
  const turns=[message('user','活动预算36元，写招募语。','q1'),message('assistant',content,'a1')]
  const payload={id:'a1',content,kind:'proof',section:2}
  const seed=answerSeed(turns,payload)
  for(const details of [{section:3},{section:0},{section:1.1},{section:'1'},{kind:'notes'},
                         {content:content+'。'},{selection:'材料费36元。'},{id:'expired'}])
    assert.equal(answerSeed(turns,{...payload,...details}),null)
  assert.equal(answerSeed([...turns,turns[1]],payload),null)
  assert.equal(seed.section,2)
  assert.equal(seed.draft,content)
  await render(t,h(Proof,{seed,close(){}}))
  assert.ok(q('[aria-label="关闭选段编辑"]'))
  assert.equal(all('.sp-fields textarea').length,1)
  const draft=q('.sp-fields textarea')
  assert.equal(draft.value,content.split('活动招募语：')[1])
  assert.equal(document.activeElement,draft)
  await type(draft,draft.value+'欢迎报名！')
  await click('用本轮需求核对')
  const [record,updated]=all('.sp-fields textarea')
  assert.equal(record.value,turns[0].blocks[0].text)
  assert.equal(updated.value,'请和我们一起体验亲子手工。欢迎报名！')
  assert.ok(q('[aria-label="关闭发前核对"]'))
  assert.equal(turns[1].blocks[0].text,content)
  await click(q('[aria-label="关闭发前核对"]'))
  assert.ok(q('[role=alertdialog]'))
})
test('没有金额的活动邀请也不承诺免费，明确免费和否定描述可以正常使用',()=>{
  const check=(question,answer)=>factReview([message('user',question,'q'),message('assistant',answer,'a')])
  assert.equal(check('帮我写活动招募语。','本周末全程免费，欢迎带上家人来。')?.free,true)
  assert.equal(check('仅免报名费，帮我写活动邀请。','本周末全程免费，欢迎带上家人来。')?.free,true)
  assert.equal(check('写活动邀请，全程免费。','本周末全程免费，欢迎带上家人来。'),null)
  assert.equal(check('帮我写活动邀请。','活动并不免费参加，请提前了解费用。'),null)
})

test('同一个自然段的三项独立成果可逐项取用，保留句号和完整原文',()=>{
  const first='周一设备调试，周二员工培训，周三内部试饮，周四至周日对外营业。每日营业前清洁，营业后盘点。'
  const items='设备类含咖啡机、磨豆机、冰箱；物料类含咖啡豆、牛奶、杯具、清洁用品；耗材类含纸巾、包装袋。'
  const invite='诚邀您于周四至周日莅临社区咖啡店，体验新品咖啡，共享邻里时光。'
  const coffee='试营业流程：'+first+'采购清单：'+items+'开业邀请：'+invite
  const expected=[{name:'完整答复',body:coffee},{name:'试营业流程',body:first},{name:'采购清单',body:items},{name:'开业邀请',body:invite}]
  assert.deepEqual(draftSections(coffee),expected)
  assert.deepEqual(draftSections(coffee.replaceAll('。','。  ').replace(/ +$/u,'')).map(p=>p.name),expected.map(p=>p.name))
  assert.deepEqual(draftSections(coffee.replace('采购清单','\n采购清单').replace('开业邀请','\n开业邀请')).slice(1),expected.slice(1))
  const other='活动流程：14:10入场。器材清单：支架、气球。招募文案：周末来动手做实验！'
  assert.deepEqual(draftSections(other).slice(1).map(p=>p.body),['14:10入场。','支架、气球。','周末来动手做实验！'])
  for(const bad of [coffee+'备注：先不要发！',coffee+'内部说明：费用待核。',coffee.replace('采购清单','试营业流程'),
    coffee.replace('开业邀请','运费'),coffee.replace('日营业前','日营业前，附注：'),coffee.replace('开业邀请',''),
    coffee.replace('采购清单：','“采购清单：')+'”',coffee.replace(items,''),coffee.replace(invite,' '),'例如，'+coffee,
    '活动流程：周六上午。采购清单：食品。开业邀请：电话：未公布。','材料费：24元。招募语：来吧。',
    '活动流程：'+('a'.repeat(32000))+'。材料清单：纸。招募语：本周末欢迎来参加绘画交流。']){
    assert.deepEqual(draftSections(bad),[],bad.slice(-65))
  }
})
test('手动选区编辑只取选中的正文，不扩展为原答复，可修改后核对',async t=>{
  const selection='初雪初遇'
  const content='小狗第一次看到雪。\n镜头由窗边切到门口。\n'+selection
  const turns=[message('user','帮我写一个15秒的短片脚本、镜头表与标题。','ask'),message('assistant',content,'movie')]
  const detail={id:'movie',kind:'proof',content,selection,editSelection:true}
  for(const value of [{selection:''},{selection:'不存在'},{selection:undefined},{kind:'notes'},{editSelection:'yes'},
                          {section:1},{id:'other'},{content:'新版'}])assert.equal(answerSeed(turns,{...detail,...value}),null)
  const seed=answerSeed(turns,detail)
  assert.equal(seed.draft,selection)
  assert.ok(seed.fragment)
  await render(t,h(Proof,{seed,close(){}}))
  assert.equal(all('.sp-fields textarea').length,1)
  const draft=q('.sp-fields textarea')
  assert.equal(draft.value,selection)
  assert.equal(document.activeElement,draft)
  assert.equal(q('.sp-range'),null)
  assert.match(q('.sd-footer').textContent,/只复制这段/)
  await type(draft,'小狗的初雪')
  await click('用本轮需求核对')
  assert.deepEqual(all('.sp-fields textarea').map(e=>e.value),[turns[0].blocks[0].text,'小狗的初雪'])
  assert.equal(turns[1].blocks[0].text,content)
})

test('只在最后一条完整结果里提示超出时段，汇总保留对应请求，允许只改一段',async t=>{
  const question='社区书店准备在周六下午三点到四点办旧书交换。排流程、列物资、写一句邀请。三项都要，全文不超过160字。'
  const body='流程：14:30签到登记，15:00自由交换，15:45收尾。物资：登记表、笔、分类标签、展示桌。邀请：周六下午三点，来社区书店以书会友，让旧书遇见新读者。'
  const content='**编辑 · 汇总答复**\n\n'+body
  const q1=message('user',question,'q1'), answer=message('assistant',content,'a1')
  const turns=[q1,message('assistant','**策划 · 成员意见**\n\n提议15:15开始。','other'),answer]
  const alarm=factReview(turns)
  assert.equal(alarm.time,'14:30')
  assert.equal(alarm.id,'a1')
  assert.equal(alarm.seed.request,question)
  assert.equal(alarm.seed.draft,body)
  assert.equal(factReview(turns,{section:1})?.time,'14:30')
  assert.equal(factReview(turns,{section:2}),null)
  assert.equal(factReview(turns,{section:3}),null)
  assert.equal(factReview(turns,{fragment:true,draft:'以书会友'}),null)
  assert.equal(factReview(turns,{fragment:true,draft:'14:30签到登记'})?.time,'14:30')
  assert.equal(factReview(turns.slice(0,2)),null)
  for(const changed of [question+'另外安排提前半小时签到。','示例：'+question,'/协作 '+question,'排流程，几点开始合适？']){
    assert.equal(factReview([message('user',changed,'q'),answer]),null)
  }
  assert.equal(factReview([q1,{...answer,streaming:true}]),null)
  assert.equal(factReview([q1,message('assistant',body.replace('14:30','15:00'),'b')]),null)
  assert.equal(factReview([...turns,message('user','改天再办。','q2')]),null)
  assert.equal(answerSeed(turns,{kind:'proof',id:'a1',content,section:3}).section,3)
  assert.equal(answerSeed(turns,{kind:'proof',id:'a1',content,selection:'编辑 · 汇总答复'}),null)
  await render(t,h(Proof,{seed:alarm.seed,close:()=>{}}))
  const [source,draft]=all('.sp-fields textarea')
  assert.equal(source.value,question)
  assert.equal(draft.value,body)
  assert.deepEqual(all('.sp-mark span').map(el=>el.textContent),['14:30'])
  await click(q('.sp-mark'))
  assert.equal(draft.selectionStart,body.indexOf('14:30'))
  assert.equal(draft.selectionEnd,body.indexOf('14:30')+5)
})
test('只有一个本地模型且所有成员均使用默认设置时，固定讨论才显示自动调节',()=>{
  const {automaticDiscussion}=load('Teams.jsx')
  const team={id:'t1',mode:'discussion',members:[{name:'编辑'},{name:'策划'}]}
  assert.equal(automaticDiscussion(team,[{}]),true)
  for(const patch of [{id:3},{id:null},{mode:'independent'},{members:[team.members[0]]},
      {members:[team.members[0],null]},{members:[...team.members,{name:'复核',model:'other'}]},
      {members:[...team.members,{name:'复核',botId:'b'}]}]){
    assert.equal(automaticDiscussion({...team,...patch},[{}]),false)
  }
  for(const models of [[],null,[{},{}]])assert.equal(automaticDiscussion(team,models),false)
})
