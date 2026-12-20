// Exercise the same code the Mac lazy dialog imports. File operations belong
// to the host. These tests verify precisely which user intent reaches it.
const {test}=require('node:test')
const assert=require('node:assert/strict')
const React=require('react')
const {JSDOM}=require('jsdom')
const {window}=new JSDOM('<!doctype html><main></main>',{url:'https://test.invalid/'})
Object.assign(global,{window,document:window.document,IS_REACT_ACT_ENVIRONMENT:true})
const {act,createElement:h}=React
const {createRoot}=require('react-dom/client')
const q=s=>document.querySelector(s)
const click=async s=>act(async()=>q(s).click())
async function setup(t){
  const {createFolderScope}=await import('../src/shell.js')
  const calls=[]
  const child='/摄影课/参考 <目录> & 相册',parent='/摄影课'
  const root=createRoot(q('main'))
  const Dialog=({children,onOpenChange})=>h('section',null,children,h('button',{id:'escape',onClick:()=>onOpenChange(false)}))
  const Content=({children})=>h('div',null,children)
  const View=createFolderScope(React,{Dialog,DialogContent:Content,DialogTitle:'h2',DialogDescription:'p'})
  const render=(path=child)=>act(async()=>root.render(h(View,{
    path,parent,onFolder:()=>calls.push('folder'),onParent:()=>calls.push('parent'),onCancel:()=>calls.push('cancel')
  })))
  t.after(async()=>act(async()=>root.unmount()))
  await render()
  return {calls,render,child}
}
test('a folder inside a repository is the default. Review has no side effects',async t=>{
  const {calls,child}=await setup(t)
  assert.equal(q('input:checked').value,'folder')
  assert.equal(q('.pw-scope-path').textContent,child)
  assert.equal(q('img'),null)
  assert.equal(q('button[type=submit]').textContent,'只打开文件夹')
  assert.deepEqual(calls,[])
  await click('button[type=submit]')
  assert.deepEqual(calls,['folder'])
})
test('selecting the full repository requires a separate confirmation and resets for a new path',async t=>{
  const {calls,render}=await setup(t)
  await click('input[value=parent]')
  assert.equal(q('button[type=submit]').textContent,'打开整个项目')
  assert.deepEqual(calls,[])
  await render('/摄影课/另一份资料')
  assert.equal(q('input:checked').value,'folder')
  await click('input[value=parent]')
  await click('button[type=submit]')
  assert.deepEqual(calls,['parent'])
})
test('cancelling or dismissing a range review never opens either path',async t=>{
  const {calls}=await setup(t)
  await click('input[value=parent]')
  await click('.pw-scope-cancel')
  await click('#escape')
  assert.deepEqual(calls,['cancel','cancel'])
})
