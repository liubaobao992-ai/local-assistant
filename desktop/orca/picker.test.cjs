// Run with node --test picker.test.cjs and the project's local React and jsdom dependencies.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const React = require('react')
const { act } = React
const { JSDOM } = require('jsdom')
const dom = new JSDOM('<!doctype html><body></body>')
global.window = dom.window
global.document = dom.window.document
global.IS_REACT_ACT_ENVIRONMENT = true
const { createRoot } = require('react-dom/client')
const source = path.join(__dirname, 'src/agent-portraits')
const component = fs.readFileSync(path.join(source, 'picker.js'), 'utf8')
const lib = import('data:text/javascript;base64,' + Buffer.from(component).toString('base64'))
const rows = JSON.parse(fs.readFileSync(path.join(source, 'portraits.json'), 'utf8')).map(row=>({
  ...row, png:fs.readFileSync(path.join(source, row.id+'.png')).toString('base64')
}))
async function render(t, load=async()=>rows, autoSave=false) {
  const {createPortraits} = await lib
  const el = document.createElement('form')
  document.body.append(el)
  const root = createRoot(el)
  const submitted = []
  el.addEventListener('submit',e=>{e.preventDefault();submitted.push(true)})
  const queue = []
  const View = createPortraits(React, load)
  const mount = async(onTake)=>act(async()=>{
    root.render(React.createElement(View,{intake:{take:onTake},autoSave}))
  })
  await mount(image=>queue.push(image))
  t.after(async()=>{await act(async()=>root.unmount());el.remove()})
  return {el,root,mount,queue,submitted,buttons:[...el.querySelectorAll('button')]}
}

test('opening the six choices sends no upload and retains accessible labels',async t=>{
  const {buttons,queue}=await render(t)
  assert.equal(buttons.length,6)
  assert.equal(queue.length,0)
  buttons.forEach((button,i)=>{
    assert.equal(button.type,'button')
    assert.ok(button.getAttribute('aria-label').includes(rows[i].name))
    assert.equal(button.textContent,rows[i].role)
    assert.equal(button.querySelector('img').alt,'')
  })
})
test('each button sends exactly its original PNG through the shared intake',async t=>{
  const {buttons,queue,submitted}=await render(t)
  for(const b of buttons)b.click()
  assert.equal(submitted.length,0)
  assert.equal(queue.length,6)
  for(const [index,blob] of queue.entries()){
    assert.equal(blob.type,'image/png')
    assert.equal(Buffer.from(await blob.arrayBuffer()).toString('base64'),rows[index].png)
  }
})
test('failed image loading leaves an upload hint and no action',async t=>{
  const {el,queue,buttons}=await render(t,async()=>{throw new Error('offline')})
  assert.match(el.querySelector('[role=status]').textContent,/上传/)
  assert.equal(buttons.length,0)
  assert.equal(queue.length,0)
})
test('a late load after closing a picker does not apply a picture',async t=>{
  const pending=Promise.withResolvers()
  const {root,el,queue}=await render(t,()=>pending.promise)
  assert.ok(el.querySelector('[aria-busy=true]'))
  await act(async()=>root.render(null))
  await act(async()=>{pending.resolve(rows);await pending.promise})
  assert.equal(el.innerHTML,'')
  assert.equal(queue.length,0)
})
test('editing uses the latest intake and clearly indicates immediate saving',async t=>{
  const {el,mount,queue}=await render(t,async()=>rows,true)
  const newer=[]
  await mount(blob=>newer.push(blob))
  assert.match(el.textContent,/选择即保存/)
  el.querySelector('button').click()
  assert.equal(queue.length,0)
  assert.equal(newer.length,1)
})
