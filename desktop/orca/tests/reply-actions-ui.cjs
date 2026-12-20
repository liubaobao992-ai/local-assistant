const {test} = require('node:test')
const assert = require('node:assert/strict')
const {JSDOM} = require('jsdom')
const {window} = new JSDOM('<main></main><aside></aside>', {url:'https://studio.invalid/'})
global.window = window
global.document = window.document
global.CustomEvent = window.CustomEvent
global.IS_REACT_ACT_ENVIRONMENT = true
Object.defineProperty(globalThis,'navigator',{value:window.navigator,configurable:true})
const React = require('react')
const {createElement:el,act} = React
const {createRoot} = require('react-dom/client')
const main = document.querySelector('main')
const get = selector => main.querySelector(selector)
const proof = () => get('button[data-kind="proof"]')
const notes = () => get('button[data-kind="notes"]')
const id = 'message-A'
const answer = '本周共有十二人参加讨论，预算总额为七千元，场地费包含在内。'
const plan = '下一步\n- 明天下午三点前核对报价\n- 周五提交预算草稿'
const Markdown = ({content}) => el('p',{'data-native-chat-quote-source':'a'},content)

async function mount(t) {
  const {createStudioResults} = await import('../src/results.js')
  const {Scope,Reply} = createStudioResults(React)
  const findContext = React.createContext({findActive:false})
  const scrollContext = React.createContext(null)
  const disclosureContext = React.createContext(null)
  const root = createRoot(main)
  const events = []
  function handle(event) {events.push(event.detail);event.preventDefault()}
  main.addEventListener('studio-follow-answer', handle)
  t.after(async () => {
    main.removeEventListener('studio-follow-answer',handle)
    window.getSelection().removeAllRanges()
    window.localStorage.clear()
    await act(async () => root.unmount())
  })
  const render = (content,{agent='studio-local',findActive=false,...props}={}) => act(async () => {
    const row=el(Markdown,{content,rowKey:id,visualMessageId:id,streaming:false,...props})
    const body=el(Reply,{Markdown,findContext,scrollContext,disclosureContext},row)
    root.render(el(Scope,{view:{session:{agent}}},el(findContext.Provider,{value:{findActive}},body)))
  })
  return {events,render,disconnect:()=>main.removeEventListener('studio-follow-answer',handle)}
}
const click = btn => act(async () => btn.click())
test('reply actions preserve Markdown and forward the clicked text to the current pane',async t=>{
  const {render,events,disconnect}=await mount(t)
  await render(answer)
  assert.equal(get('[data-native-chat-quote-source]').textContent,answer)
  assert.equal(proof()?.textContent,'复核这条答复')
  assert.ok(!notes())
  await click(proof())
  await render(plan)
  assert.equal(notes()?.textContent,'提取待办')
  await click(notes())
  assert.deepEqual(events,[{kind:'proof',id,content:answer},{kind:'notes',id,content:plan}])
  assert.ok(!get('[role=alert]'))
  disconnect()
  await click(notes())
  assert.ok(get('[role=alert]'))
})
test('never widen a selected fragment or reuse identical text from outside this answer',async t=>{
  const {render,events}=await mount(t)
  await render(answer)
  const selection=window.getSelection()
  const node=get('p').firstChild
  selection.setBaseAndExtent(node,13,node,21)
  const fragment=answer.slice(13,21)
  assert.ok(proof())
  await act(async()=>document.dispatchEvent(new window.Event('selectionchange')))
  assert.equal(proof().textContent,'复核选中内容')
  const down=new window.MouseEvent('mousedown',{bubbles:true,cancelable:true})
  proof().dispatchEvent(down)
  assert.equal(down.defaultPrevented,true)
  await click(proof())
  assert.deepEqual(events,[{kind:'proof',id,content:answer,selection:fragment}])
  assert.equal(selection.toString(),fragment)
  const code=document.createElement('code')
  code.textContent=answer
  get('p').append(code)
  selection.setBaseAndExtent(code.firstChild,13,code.firstChild,21)
  await click(proof())
  assert.equal(events.length,1)
  const other=document.querySelector('aside')
  other.textContent=answer
  selection.setBaseAndExtent(other.firstChild,13,other.firstChild,21)
  await act(async()=>document.dispatchEvent(new window.Event('selectionchange')))
  assert.equal(proof().textContent,'复核这条答复')
  await click(proof())
  assert.equal(events.length,1)
  assert.ok(get('[role=alert]'))
})
test('skip non-local, pending, find, command, diagnostic, failed and non-minimal rows',async t=>{
  const {render}=await mount(t)
  for(const opts of [{agent:'other'},{streaming:true},{findActive:true},{visualMessageId:null},{rowKey:'orca:stop%3A1'}]){
    await render(plan,opts)
    assert.ok(!proof()&&!notes())
  }
  for(const text of ['收到。','**当前助手**　单聊','**使用指南 · 如何查看记录**','**本地助手 · 当前会话**','本机模型不可用。','### 项目扩展','**审校 · 成员意见**','执行命令失败。','```sh','执行失败，请重试。','### 待办\n- [ ] 整理纪要']){
    await render(text==='收到。'?text:text+'\n\n'+plan)
    assert.ok(!proof()&&!notes(),text)
  }
  await render('### 待办\n\n'+plan)
  assert.ok(notes())
  for(const heading of ['切回单聊','第一次使用本地助手']){
    await render('**'+heading+'**\n\n'+plan)
    assert.ok(!proof()&&!notes())
  }
  window.localStorage.setItem('studio.chat.detail','standard')
  await act(async()=>window.dispatchEvent(new window.Event('studio-chat-detail')))
  await render(plan)
  assert.ok(!proof()&&!notes())
})
test('document actions refer to the complete original and do not duplicate existing comparisons',async t=>{
  const {render,events}=await mount(t)
  const content='没有创建文件。以下是本轮结果。\n\n### 会议纪要\n\n'+plan
  await render(content)
  assert.ok(proof()&&notes()&&get('.sr-copy'))
  await click(notes())
  assert.deepEqual(events,[{kind:'notes',id,content}])
  await click(get('[aria-pressed]'))
  assert.ok(!proof()&&!notes())
  await click(get('[aria-pressed]'))
  await render('**编辑 · 汇总答复**\n\n'+plan)
  assert.ok(!proof()&&get('.sr-review')&&notes())
  await render('原文有误。\n\n### 修订稿\n\n'+answer)
  assert.ok(!proof()&&get('.sr-review'))
})

test('Suggest a follow-up for a weekly plan and skip a quote that only states shipping terms',async t=>{
  const {render}=await mount(t)
  await render('**编辑 · 汇总答复**\n\n本周进展：内部试用 12 人，其中 8 人给出建议，已修复 3 个问题。\n下周计划：回访尚未提交建议的试用者。')
  assert.ok(notes())
  for (const text of ['您订购的 12 套样品共 960 元，运费另计，周五寄出，到达时间未定。',
    '您订购的样品共 960 元，运费另计。我们将于周五寄出，到达时间尚未确认。']) {
    await render('原文与草稿不符。\n\n### 修订稿\n\n'+text)
    assert.ok(get('.sr-review'))
    assert.ok(!notes())
  }
})

test('labeled outputs can be picked independently, opening a preview without copying, editing or sending',async t=>{
  const {render,events}=await mount(t)
  const content='材料费用：卡纸24元，画笔12元，合计36元。\n活动招募语：欢迎带上孩子一起做手工！'
  await render(content)
  const toggle=get('.sr-parts-toggle')
  assert.equal(toggle.getAttribute('aria-expanded'),'false')
  await click(toggle)
  assert.deepEqual(events,[])
  assert.equal(toggle.getAttribute('aria-expanded'),'true')
  assert.equal(get('.sr-parts button[data-section="1"]').textContent,'材料费用')
  const select=get('.sr-parts button[data-section="2"]')
  assert.equal(select.textContent,'活动招募语')
  await click(select)
  assert.deepEqual(events,[{kind:'proof',id,content,section:2}])
  assert.equal(get('p').textContent,content)
  await act(async()=>select.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Escape',bubbles:true})))
  assert.equal(document.activeElement,toggle)
  assert.equal(toggle.getAttribute('aria-expanded'),'false')
  await render(content,{streaming:true})
  assert.equal(get('.sr-parts-toggle'),null)
  await render(content+'\n未确认，请在周五前核实')
  assert.equal(get('.sr-parts-toggle'),null)
  await render(content,{agent:'other'})
  assert.equal(get('.sr-parts-toggle'),null)
  await render(content,{findActive:true})
  assert.equal(get('.sr-parts-toggle'),null)
  assert.equal(events.length,1)
})

test('editing a manual selection never silently expands to the entire answer after selection loss',async t=>{
  const {render,events}=await mount(t)
  await render(answer)
  const sel=window.getSelection()
  const node=get('p').firstChild
  sel.setBaseAndExtent(node,13,node,21)
  await act(async()=>document.dispatchEvent(new window.Event('selectionchange')))
  const button=get('[data-edit-selection]')
  assert.equal(button?.textContent,'编辑选中内容')
  await click(button)
  assert.deepEqual(events,[{id,content:answer,kind:'proof',selection:answer.slice(13,21),editSelection:true}])
  sel.removeAllRanges()
  await click(button)
  assert.equal(events.length,1)
  assert.ok(get('[role=alert]'))
})

test('团队汇总沿用对照原记录，按标题编辑正文，拖选时只交给编辑器选中内容',async t=>{
  const {render,events}=await mount(t)
  const content='**编辑 · 汇总答复**\n\n流程：15:00开场。物资：登记表和笔。邀请：周六下午三点以书会友。'
  await render(content)
  assert.ok(!proof()&&get('.sr-review'))
  await click(get('.sr-parts-toggle'))
  const invite=get('.sr-parts button[data-section="3"]')
  assert.equal(invite.textContent,'邀请')
  await click(invite)
  assert.deepEqual(events[0],{kind:'proof',id,content,section:3})
  const target=get('.sr-follow').previousElementSibling.firstChild
  const at=target.textContent.indexOf('以书会友')
  window.getSelection().setBaseAndExtent(target,at,target,at+4)
  await act(async()=>document.dispatchEvent(new window.Event('selectionchange')))
  assert.equal(proof()?.textContent,'复核选中内容')
  await click(get('button[data-edit-selection]'))
  assert.deepEqual(events[1],{kind:'proof',id,content,selection:'以书会友',editSelection:true})
  await render(content.replace('汇总答复','成员意见'))
  assert.ok(!get('.sr-follow'))
})
