// Run alongside results-ui.cjs with the local React, React DOM and jsdom on NODE_PATH.
// The clipboard exists only in this test window.
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { JSDOM } = require('jsdom')
const { window } = new JSDOM('<!doctype html><main></main>', {url:'https://studio.invalid/'})
global.window = window
global.document = window.document
global.CustomEvent = window.CustomEvent
global.IS_REACT_ACT_ENVIRONMENT = true
Object.defineProperty(globalThis, 'navigator', {value:window.navigator, configurable:true})
const React = require('react')
const { act, createElement:el } = React
const { createRoot } = require('react-dom/client')
const main = document.querySelector('main')
const get = selector => main.querySelector(selector)
const click = element => act(async () => element.click())
const input = async text => act(async () => {
  const field = get('input[type=search]')
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype,'value').set.call(field, text)
  field.dispatchEvent(new window.Event('input',{bubbles:true}))
})
const quote = [
  '### 报价对比','','不含未确定费用。','',
  '| 供应商 | 报价总价（元） | 明确另收（元） | 已知合计（元） | 核对结果 | 源文件 |',
  '| --- | --- | --- | --- | --- | --- |',
  '| A | 1600 | 100 | 1700 | 已核对 | 甲 |',
  '| B | 1200.00 | 20 | 1220.00 | 已知合计最低 | @甲 |',
  ...[1,2,3,4,5].map(n => '| C'+n+' | 2000 | 0 | 2000 | 已核对 | 乙 |'),
  '', '预览前 7 行、6 列，共 80 行、16 列。'
].join('\n')
const doc = '### 文稿预览\n\n## 周报\n\n- **本周** 已完成\n- 待复核'
const sheet = '### 表格预览\n\n| 项目 | 金额 |\n| --- | --- |\n| =1 | -2.50 |'

async function mount(t, content) {
  const {createStudioResults} = await import('../src/results.js')
  const {Scope, Reply} = createStudioResults(React)
  const root = createRoot(main)
  const calls = []
  navigator.clipboard = {writeText: async text => { calls.push(text) }}
  const Markdown = ({content}) => el('pre', null, content)
  const scrollContext = React.createContext({readerLeavesEnd(){}})
  const disclosureContext = React.createContext(null)
  const findContext = React.createContext({findActive:false})
  const render = (value,{agent='studio-local',streaming=false,findActive=false}={}) => act(async () => {
    const row = el(Markdown,{content:value,rowKey:'result',visualMessageId:'result',streaming})
    const reply = el(Reply,{Markdown,scrollContext,disclosureContext,findContext},row)
    root.render(el(Scope,{view:{session:{agent}}},el(findContext.Provider,{value:{findActive}},reply)))
  })
  t.after(async () => { await act(async () => root.unmount()); delete navigator.clipboard })
  await render(content)
  return {calls,render}
}

test('quotes copy the displayed filter and order, with all collapsed fields and no fabricated rows', async t => {
  const {calls} = await mount(t,quote)
  assert.equal(get('.sr-copy').textContent,'复制到表格')
  assert.match(get('.sr-heading').textContent,/预览 7 行 × 6 列/)
  assert.equal(main.querySelectorAll('th').length,3)
  await input('甲')
  await click(get('th:nth-child(2) button'))
  assert.match(get('.sr-heading').textContent,/筛选后 2\/7 行 × 6 列/)
  assert.equal(get('.sr-amount').textContent,'1,220.00')
  assert.equal(calls.length,0)
  await click(get('.sr-copy'))
  assert.deepEqual(calls,[
    '供应商\t报价总价（元）\t明确另收（元）\t已知合计（元）\t核对结果\t源文件\r\n'+
    "B\t1200.00\t20\t1220.00\t已知合计最低\t'@甲\r\nA\t1600\t100\t1700\t已核对\t甲"
  ])
  assert.match(get('.sr-copy').textContent,/已复制 2 行/)
  await click(get('.sr-heading .sr-action'))
  assert.equal(get('pre').textContent,quote)
  assert.equal(get('.sr-copy'),null)
  await click(get('.sr-heading .sr-action'))
  assert.equal(get('input').value,'甲')
  assert.equal(get('.sr-copy').textContent,'复制到表格')
  await click(get('th:nth-child(2) button'))
  await click(get('.sr-copy'))
  assert.match(calls[1],/\r\nA\t1600/)
  await input('没有此项')
  assert.equal(get('.sr-copy').disabled,true)
  await click(get('.sr-copy'))
  assert.equal(calls.length,2)
  await click(get('tbody .sr-action'))
  assert.equal(get('.sr-copy').disabled,false)
})

test('document copy preserves Markdown body, excludes delivery notices and receipts and tolerates repeated clicks', async t => {
  const filename = '协作成果-20261218-150004-123456.docx'
  const receipt = '已创建并回读校验 ['+filename+'](./'+filename+')。可用 \x60/检查点\x60 查看本次改动。'
  const {calls,render} = await mount(t,doc+'\n\n'+receipt)
  const btn = get('.sr-copy')
  assert.equal(btn.textContent,'复制正文')
  t.mock.timers.enable({apis:['setTimeout']})
  await click(btn)
  assert.equal(btn.textContent,'已复制正文')
  await act(async () => t.mock.timers.tick(1000))
  await click(btn)
  await act(async () => t.mock.timers.tick(1100))
  assert.equal(btn.textContent,'已复制正文')
  await act(async () => t.mock.timers.tick(1000))
  assert.equal(btn.textContent,'复制正文')
  await render('没有创建文件。以下是本轮结果。\n\n'+doc.replace('文稿预览','会议纪要'))
  await click(get('.sr-copy'))
  assert.deepEqual(calls,Array(3).fill('## 周报\n\n- **本周** 已完成\n- 待复核'))
})

test('a denied or unavailable clipboard offers the same safe TSV, with manual selection, Escape and retry', async t => {
  const {calls} = await mount(t,sheet)
  const btn = get('.sr-copy')
  const write = navigator.clipboard
  for (const clipboard of [undefined, {writeText:async () => { throw Error('denied') }}]) {
    navigator.clipboard = clipboard
    btn.focus()
    await click(btn)
    const field = get('.sr-manual textarea')
    assert.match(get('[role=alert]').textContent,/复制失败.*⌘C/)
    assert.equal(field.value, "项目\t金额\n'=1\t-2.50")
    assert.equal(field.readOnly,true)
    assert.equal(document.activeElement,field)
    assert.deepEqual([field.selectionStart,field.selectionEnd],[0,field.value.length])
    const escape = new window.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})
    await act(async () => { field.dispatchEvent(escape) })
    assert.equal(escape.defaultPrevented,true)
    assert.equal(get('.sr-manual'),null)
    assert.equal(document.activeElement,btn)
  }
  navigator.clipboard = write
  await click(btn)
  assert.deepEqual(calls,["项目\t金额\r\n'=1\t-2.50"])
})

test('pending writes are single-flight, stale failures cannot change selection or claim the new filter', async t => {
  const {calls} = await mount(t,quote)
  let reject
  const write = navigator.clipboard
  navigator.clipboard = { writeText: text => new Promise((_,fail) => { calls.push(text); reject=fail }) }
  const btn = get('.sr-copy')
  await act(async () => { btn.click(); btn.click() })
  assert.equal(btn.getAttribute('aria-disabled'),'true')
  await input('甲')
  await click(btn)
  assert.equal(calls.length,1)
  assert.equal(calls[0].split('\r\n').length,8)
  await act(async () => reject(Error('denied')))
  assert.equal(get('.sr-manual'),null)
  assert.equal(btn.textContent,'复制到表格')
  navigator.clipboard = write
  await click(btn)
  assert.equal(calls[1].split('\r\n').length,3)
})

test('copy stays scoped to completed local results, and never runs on mount, find or source changes', async t => {
  const {calls,render} = await mount(t,doc)
  for (const options of [{streaming:true},{findActive:true},{agent:'other'}]) {
    await render(doc,options)
    assert.equal(get('.sr-copy'),null)
  }
  await render('其他 Markdown')
  assert.equal(get('.sr-copy'),null)
  assert.deepEqual(calls,[])
})

test('fixed discussion highlights the final answer while leaving the source available',async t=>{
  const review='**审校 · 成员意见**\n\n12 人，另有 4 人未反馈。'
  const answer='**编辑 · 汇总答复**\n\n本周已修复 3 项。'
  const {render,calls}=await mount(t,review)
  assert.equal(get('.sr-opinion button').textContent,'查看审校的意见')
  assert.equal(get('pre'),null)
  await click(get('.sr-opinion button'))
  assert.equal(get('pre').textContent,review)
  await render(answer)
  assert.equal(get('.sr-summary .sr-copy').textContent,'复制答复')
  await click(get('.sr-copy'))
  assert.deepEqual(calls,['本周已修复 3 项。'])
  let selected
  main.addEventListener('studio-review-output',e=>{selected=e.detail;e.preventDefault()},{once:true})
  await click(get('.sr-review'))
  assert.deepEqual(selected,{id:'result',body:'本周已修复 3 项。'})
  assert.equal(get('[role=alert]'),null)
  assert.equal(get('.sr-action[aria-pressed]').textContent,'原始格式')
  await click(get('.sr-action[aria-pressed]'))
  assert.equal(get('.sr-review'),null)
  assert.equal(get('pre').textContent,answer)
  await render(review,{findActive:true})
  assert.equal(get('pre').textContent,review)
  await render(review,{streaming:true})
  assert.equal(get('pre').textContent,review)
  await render(answer,{agent:'external'})
  assert.equal(get('.sr-copy'),null)
  for(const item of ['**审校**\n\n这是一段普通聊天',review+'\n\n'+answer,
    '**审校 · 成员意见**\n\n本轮没有收到文件写入成功的工具回执，无法确认完成。',
    '**编辑 · 汇总答复**\n\n已请求停止。']){
    await render(item)
    assert.equal(get('.studio-result'),null)
    assert.equal(get('pre').textContent,item)
  }
})


// Use the actual local reply, so an engine/renderer formatting mismatch removes
// the action and fails this test. No network, workspace data or model is needed.
function localGuide(question) {
  return require('node:child_process').execFileSync('python3',['-B','-c',[
    'import sys',
    'sys.path.insert(0,"desktop/orca/src")',
    'from studio_intent import guide_answer',
    'print(guide_answer([dict(type="text",text=sys.argv[1])],sys.argv[1]),end="")'
  ].join('\n'),question],{cwd:require('node:path').resolve(__dirname,'../../..'),encoding:'utf8'})
}
test('the exact team guide offers a choice without executing either action, and retains its full original steps', async t=>{
  const answer=localGuide('本机小组怎么用？')
  const {calls,render}=await mount(t,answer)
  const chosen=[]
  const receive=e=>{chosen.push(e.detail);e.preventDefault()}
  main.addEventListener('studio-guide-action',receive)
  t.after(()=>main.removeEventListener('studio-guide-action',receive))
  const options=()=>Array.from(main.querySelectorAll('.sr-guide-choices button'))
  assert.deepEqual(options().map(b=>b.querySelector('strong')?.textContent),['只复核这一次','每周按这个分工做'])
  assert.match(main.textContent,/手动|由你发起/)
  assert.deepEqual(chosen,[])
  await click(options()[0])
  await click(options()[1])
  assert.deepEqual(chosen,[{id:'review'},{id:'weekly'}])
  assert.deepEqual(calls,[])
  assert.equal(get('pre'),null)
  await click(get('button[aria-expanded=false]'))
  assert.equal(get('pre').textContent,answer)
  await render(localGuide('自定义团队有什么用'))
  assert.equal(options().length,2)
  for (const props of [{streaming:true},{agent:'codex'},{findActive:true}]){
    await render(answer,props)
    assert.equal(options().length,0)
    assert.equal(get('pre').textContent,answer)
  }
  for (const content of [answer+'\n请打开此链接',answer.slice(0,-3),answer.replace('保存并启用','立即运行'),localGuide('怎么保存草稿')]){
    await render(content)
    assert.equal(options().length,0)
    assert.equal(get('pre').textContent,content)
  }
})
test('the guide keeps a route to manual instructions when the current chat cannot handle clicks',async t=>{
  await mount(t,localGuide('本机小组怎么用'))
  const button=get('.sr-guide-choices button')
  assert.ok(button,'guide action available')
  await click(button)
  assert.match(get('[role=alert]').textContent,/选中|回到/)
  assert.ok(get('button[aria-expanded=false]'))
})

test('the copy and review actions use only an unambiguous final revised message, while the evidence stays readable',async t=>{
  const findings='**不符合原文的说法及依据**\n\n1. 总价应为 12 × 80 = 960 元，草稿多算了 20 元。\n2. 运费另计。'
  const body='您订购的 12 套样品共 960 元，运费另计。周五寄出，到达时间未定。'
  const original=findings+'\n\n**修订稿**\n\n'+body
  const {calls,render}=await mount(t,original)
  assert.equal(get('.sr-copy')?.textContent,'复制修订稿')
  assert.equal(calls.length,0)
  assert.deepEqual(Array.from(main.querySelectorAll('pre')).map(e=>e.textContent),[findings,body])
  await click(get('.sr-copy'))
  assert.deepEqual(calls,[body])
  let review
  main.addEventListener('studio-review-output',e=>{review=e.detail;e.preventDefault()},{once:true})
  await click(get('.sr-review'))
  assert.deepEqual(review,{id:'result',body})
  await click(get('[aria-pressed=false]'))
  assert.equal(get('pre').textContent,original)
  await click(get('[aria-pressed=true]'))
  await render(findings+'\n\n### 修订稿\n'+body)
  assert.equal(get('.sr-copy')?.textContent,'复制修订稿')
  for(const content of [original+'\n\n**修订稿**\n\n第二稿',original+'\n\n### 备注\n请核对',
    '~~~\n'+original+'\n~~~','请打印下面的标题\n\n**修订稿**\n\n示例',original+'\n\n说明：样品于周五寄出。']){
    await render(content)
    assert.ok(!get('.sr-copy'))
    assert.equal(get('pre').textContent,content)
  }
  for(const options of [{streaming:true},{agent:'cloud'},{findActive:true}]){
    await render(original,options)
    assert.ok(!get('.sr-review')&&!get('.sr-copy'))
    assert.equal(get('pre').textContent,original)
  }
})

test('empty tool messages offer a matching single recovery, never generic follow-ups',async t=>{
  const prompts=require('../src/input-prompts.json')
  const entries=Object.entries(prompts)
  const {render,calls}=await mount(t,'')
  assert.equal(entries.length,16)
  for(const [id,prompt] of entries){
    const output=localGuide('/'+id)
    assert.ok(output.includes(prompt.hint))
    await render(output)
    const refill=get('.folio-fill [data-recover="tool"]')
    assert.ok(refill,id)
    assert.equal(refill.textContent,prompt.action)
    assert.equal(get('.sr-follow'),null)
    let data
    main.addEventListener('studio-unanswered',event=>{data=event.detail;event.preventDefault()},{once:true})
    await click(refill)
    assert.deepEqual(data,{id:'result',content:output})
    await render(output+' 更多信息')
    assert.equal(get('.folio-fill'),null)
    await render(output,{streaming:true})
    assert.equal(get('.folio-fill'),null)
    await render(output,{agent:'external'})
    assert.equal(get('.folio-fill'),null)
  }
  assert.deepEqual(calls,[])
})

test('team help starts with a free-form task or fixed team and keeps both original examples available',async t=>{
  const {render,calls}=await mount(t,localGuide('本机小组怎么用？'))
  const chosen=[]
  const follow=e=>{chosen.push(e.detail.id);e.preventDefault()}
  main.addEventListener('studio-guide-action',follow)
  t.after(()=>main.removeEventListener('studio-guide-action',follow))
  const buttons=()=>[...main.querySelectorAll('.sr-guide-start button')]
  assert.deepEqual(buttons().map(b=>b.dataset.guideAction),['plan','crew'])
  assert.equal(get('.sr-guide-examples').open,false)
  await click(buttons()[0])
  await click(buttons()[1])
  assert.deepEqual(chosen,['plan','crew'])
  assert.deepEqual(calls,[])
  const entry=require('../src/guide.json').find(row=>row.id==='crew')
  const prev=entry.previous
  const original=['**使用指南 · '+entry.title+'**',entry.legacy+prev.intro,'**打开「'+prev.path+'」**',
    prev.steps.map((s,i)=>i+1+'. '+s).join('\n'),prev.note].join('\n\n')
  await render(original)
  assert.equal(buttons().length,2)
  await render(original+' changed')
  assert.equal(buttons().length,0)
})
