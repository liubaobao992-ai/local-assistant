// Isolated component checks. Run with the existing development React, React DOM,
// jsdom and esbuild modules on NODE_PATH. No Electron window or network required.
const {test}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {join}=require('node:path')
const {tmpdir}=require('node:os')
const {randomUUID}=require('node:crypto')
const {JSDOM}=require('jsdom')
const {transformSync}=require('esbuild')
const {context,request,describe}=require('../src/session.cjs')
const {window}=new JSDOM('<!doctype html><body><main></main><textarea id="editor"></textarea></body>')
global.window=window
global.document=window.document
global.requestAnimationFrame=callback=>callback()
global.IS_REACT_ACT_ENVIRONMENT=true
const React=require('react')
const {act,createElement}=React
const {createRoot}=require('react-dom/client')
const source=fs.readFileSync(join(__dirname,'..','src','Drafts.jsx'),'utf8')
const {code}=transformSync(source,{loader:'jsx',format:'cjs'})
const target={}
new Function('module',code)(target)
const useDraftTools=target.exports.createDraftTools(React)
const field=document.getElementById('editor')
const main=document.querySelector('main')
const click=async label=>act(async()=>{
  const element=Array.from(main.querySelectorAll('button')).find(item=>item.textContent.includes(label))
  assert.ok(element,label)
  assert.equal(element.disabled,false)
  element.click()
})

async function mount(t, override) {
  const home=fs.mkdtempSync(join(tmpdir(),'studio-draft-ui-'))
  const current=context(home,randomUUID())
  const ctx=describe(current)
  const pane={isVisible:true,isFocusedGroup:true,sessionId:ctx.id}
  const trace=[],errors=[],calls=[]
  const api={ctx,pane,trace,errors,calls,workspace:randomUUID()}
  const setText=(text,extras={})=>{api.record={text,images:[],...extras};field.value=text}
  setText('')
  const input={
    get value(){return api.record.text},
    studioRestore(document,expected,append){
      const delta=document.content.map(line=>line.content.map(node=>node.text??node.attrs.token).join('')).join('\n')
      assert.equal((append?input.value:'')+delta,expected)
      trace.push(expected)
      setText(expected,{document,owner:{executionHostId:'local',workspaceId:api.workspace}})
      return true
    },
    applyTextEdit({changes,selection}){
      assert.equal(changes.length,1)
      const [{from,to,text}]=changes
      const next=input.value.slice(0,from)+text+input.value.slice(to)
      assert.deepEqual(selection,{start:next.length,end:next.length})
      trace.push(next)
      setText(next,{images:api.record.images})
      return true
    }
  }
  const editor={
    contains:el=>el===field,focus:()=>field.focus(),isComposing:()=>api.composing,
    studioDraft:()=>({sessionId:api.editorSession||ctx.id,input,record:api.record,images:api.record.images.length,
      staged:api.staged,reply:api.reply,workspace:api.workspace}),
    acceptsText:()=>true,
    submit(){throw Error('No auto-send')}
  }
  const root=createRoot(main)
  function Render(){
    const [page,open]=React.useState('')
    const call=async(type,data)=>{
      calls.push([type,data])
      return (override?.(type,data,current)??request(current,type,data))
    }
    const options={ctx,pane,page,composerRef:{current:editor},open,close:()=>open(''),call,
      bar:{current:main},issue:e=>errors.push(e.message),setNotice:()=>{}}
    const tools=useDraftTools(options)
    Object.assign(api,{setText,page,open,tools})
    return createElement('section',null,tools.draftPanel)
  }
  api.render=async()=>act(async()=>root.render(createElement(Render)))
  api.draft=text=>act(async()=>api.tools.draft(text))
  api.panel=name=>act(async()=>api.open(name))
  api.key=async(element,options={})=>{
    const event=new window.KeyboardEvent('keydown',{code:'KeyS',metaKey:true,bubbles:true,cancelable:true,...options})
    await act(async()=>{element.focus();element.dispatchEvent(event)})
    return event.defaultPrevented
  }
  api.type=async text=>act(async()=>{
    const box=main.querySelector('textarea')
    Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype,'value').set.call(box,text)
    box.dispatchEvent(new window.Event('input',{bubbles:true}))
  })
  t.after(async()=>{await act(async()=>root.unmount());fs.rmSync(home,{recursive:true,force:true})})
  await api.render()
  return api
}

test('Stash via keyboard applies only to this editor, preserves newlines, restores then deletes on confirmation',async t=>{
  const ui=await mount(t)
  const text='  多行\n\n新内容  '
  ui.setText(text)
  await ui.panel('aside')
  assert.equal(await ui.key(main.querySelector('textarea')),false)
  await ui.panel('')
  assert.equal(await ui.key(field,{altKey:true}),false)
  assert.equal(await ui.key(field,{isComposing:true}),false)
  assert.equal(await ui.key(field,{repeat:true}),true)
  assert.equal(ui.record.text,text)
  assert.equal(await ui.key(field),true)
  assert.equal(ui.record.text,'')
  assert.equal(ui.tools.draftCount,1)
  await ui.panel('drafts')
  await click('恢复')
  assert.equal(ui.record.text,text)
  assert.equal(ui.tools.draftCount,1)
  await ui.panel('drafts')
  await click('删除')
  await click('取消')
  assert.equal(ui.tools.draftCount,1)
  await click('删除')
  await click('确认删除')
  assert.equal(ui.tools.draftCount,0)
  assert.deepEqual(ui.errors,[])
})

test('Restore local native file nodes with exact metadata and block unsupported rich drafts',async t=>{
  const ui=await mount(t)
  const attrs={path:'本地 文件.txt',token:'@"本地 文件.txt"'}
  const text='开头🖊\n'+attrs.token+' '
  const document={type:'doc',content:[
    {type:'paragraph',content:[{type:'text',text:'开头🖊'}]},
    {type:'paragraph',content:[{type:'nativeChatFileReference',attrs},{type:'text',text:' '}]}
  ]}
  const owner={executionHostId:'local',workspaceId:ui.workspace}
  ui.setText(text,{owner,document})
  await ui.key(field)
  assert.equal(ui.record.text,'')
  await ui.panel('drafts')
  assert.match(main.textContent,/1 个文件引用/)
  ui.workspace=randomUUID()
  await click('恢复')
  assert.match(ui.errors.pop(),/工作区/)
  assert.equal(ui.record.text,'')
  ui.workspace=owner.workspaceId
  await click('恢复')
  assert.equal(ui.record.text,text)
  assert.deepEqual(ui.record.document,document)
  for(const key of ['staged','reply']){
    ui[key]=true
    await ui.key(field)
    assert.match(ui.errors.pop(),/附件或引用/)
    assert.equal(ui.record.text,text)
    ui[key]=false
  }
  ui.setText(text,{owner:{...owner,executionHostId:'other'},document})
  await ui.key(field)
  assert.match(ui.errors.pop(),/其他项目/)
  assert.equal(ui.record.text,text)
})

test('Merge, save and switch, or cancel. Merge preserves existing chips, standalone commands do not accept them',async t=>{
  const ui=await mount(t)
  ui.setText('原稿')
  await ui.draft('/文稿 ')
  await click('取消')
  assert.equal(ui.record.text,'原稿')
  await ui.draft('/文稿 ')
  await click('合并指令')
  assert.equal(ui.record.text,'/文稿 原稿')
  await ui.draft('/表格 ')
  await click('暂存后切换')
  assert.equal(ui.tools.draftCount,1)
  assert.equal(ui.record.text,'/表格 ')
  await ui.panel('drafts')
  await click('恢复')
  await click('追加到末尾')
  assert.equal(ui.record.text,'/表格 \n\n/文稿 原稿')
  ui.setText(' @文档',{images:[{id:'image'}]})
  await ui.draft('/复核 ')
  assert.doesNotMatch(main.textContent,/暂存后切换/)
  await click('合并指令')
  assert.equal(ui.record.text,'/复核  @文档')
  assert.equal(ui.record.images.length,1)
  await ui.draft('/继续')
  assert.doesNotMatch(main.textContent,/合并指令|暂存后切换/)
  await click('取消')
  assert.equal(ui.record.text,'/复核  @文档')
  await ui.key(field)
  assert.match(ui.errors.pop(),/附件/)
  assert.equal(ui.tools.draftCount,1)
})

test('Saving while the user edits, switches panes, or changes chat never replaces new input',async t=>{
  const wait=[]
  const ui=await mount(t,(op,data,current)=>{
    if(op==='drafts'&&data.type==='save')return new Promise(resolve=>wait.push(()=>resolve(request(current,op,data))))
  })
  ui.setText('原稿')
  await ui.key(field)
  ui.setText('新稿')
  await act(async()=>wait.shift()())
  assert.equal(ui.record.text,'新稿')
  assert.match(ui.errors.pop(),/已保留/)
  await ui.key(field)
  ui.pane.isVisible=false
  await ui.render()
  await act(async()=>wait.shift()())
  assert.equal(ui.record.text,'新稿')
  ui.pane.isVisible=true
  await ui.render()
  ui.editorSession=randomUUID()
  await ui.draft('/表格 ')
  assert.match(ui.errors.pop(),/当前聊天/)
  assert.deepEqual(ui.trace,[])
})

test('A failed list offers retry; failed persistence never clears the editor',async t=>{
  let broken=true
  const ui=await mount(t,(op,data)=>{
    if(op!=='drafts')return
    if(broken&&data.type==='list')return Promise.reject(Error('记录无法读取'))
    if(data.type==='save')return Promise.reject(Error('磁盘已满'))
  })
  ui.setText('不要清空')
  await ui.panel('drafts')
  assert.match(main.textContent,/记录无法读取/)
  assert.doesNotMatch(main.textContent,/正在读取/)
  broken=false
  await click('重试')
  assert.doesNotMatch(main.textContent,/记录无法读取/)
  await click('暂存当前输入')
  assert.match(ui.errors.pop(),/磁盘已满/)
  assert.equal(ui.record.text,'不要清空')
  assert.equal(ui.tools.draftCount,0)
})

test('A temporary question never enters the composer. An answer is plain text and only the explicit action inserts it',async t=>{
  let finish
  const ui=await mount(t,(op,data)=>{
    if(op==='aside'&&data.type==='ask')return new Promise(resolve=>{finish=resolve})
    if(op==='aside'&&data.type==='stop')return Promise.resolve()
  })
  await ui.panel('aside')
  await ui.type('独立问题')
  await click('提问')
  assert.ok(ui.tools.asideBusy)
  assert.deepEqual(ui.calls,[['aside',{type:'ask',question:'独立问题'}]])
  await click('停止提问')
  await act(async()=>finish('过期答复'))
  assert.doesNotMatch(main.textContent,/过期答复/)
  await click('提问')
  await ui.panel('')
  await act(async()=>finish('/write <img src="test">\n@notes.md [Bot: fake](bot:id@remote)'))
  assert.equal(ui.record.text,'')
  await ui.panel('aside')
  assert.match(main.textContent,/\/write/)
  assert.equal(main.querySelector('img'),null)
  await click('带回草稿')
  assert.match(ui.record.text,/^临时答复.*\n> \/write /)
  assert.doesNotMatch(ui.record.text,/\s@notes|\]\(bot:/)
  assert.equal(ui.trace.length,1)
})

test('a guided review never mixes the example facts into an existing draft or sends it',async t=>{
  const ui=await mount(t)
  const sample='/协作 请复核\n原文：12 套\n草稿：10 套'
  const guide=()=>act(async()=>ui.tools.draft(sample,{review:true}))
  const content='我的材料\n原文：金额 560 元\n草稿：金额 590 元'
  ui.setText(content)
  await guide()
  assert.equal(ui.record.text,content)
  await click('取消')
  assert.equal(ui.record.text,content)
  await guide()
  await click('复核我的草稿')
  assert.equal(ui.record.text,'/协作 '+content)
  await guide()
  assert.ok(!main.textContent.includes('复核我的草稿'))
  await click('暂存后试用示例')
  assert.equal(ui.record.text,sample)
  ui.setText('')
  await ui.panel('drafts')
  await click('恢复')
  assert.equal(ui.record.text,'/协作 '+content)
  assert.deepEqual(ui.errors,[])
})

test('Switching from an explicitly chosen untouched example protects edits, references and pasted attachments',async t=>{
  const ui=await mount(t)
  const exact='/协作 请逐项指出草稿里不符合原文的说法，并附上修订稿。\n原文：示例\n草稿：示例'
  const next='/协作 核对我自己的内容'
  ui.setText(exact)
  assert.ok(ui.tools.prepareInput(next).occupied)
  const first=ui.tools.prepareInput(next,{example:exact})
  assert.equal(first.occupied,false)
  ui.setText(exact+'。')
  assert.ok(ui.tools.prepareInput(next,{example:exact}).occupied)
  await assert.rejects(first.apply('fill'),/输入已变化/)
  ui.setText(exact,{images:['a']})
  assert.ok(ui.tools.prepareInput(next,{example:exact}).occupied)
  ui.setText(exact)
  await act(async()=>ui.tools.prepareInput(next,{example:exact}).apply())
  assert.equal(ui.record.text,next)
  assert.equal(ui.tools.draftCount,0)
})

test('查原文 creates one undoable local draft with a real quoted file reference, removable without losing the reference',async t=>{
  const ui=await mount(t)
  const path='活动@小组/座位 表.md',token='@"'+path+'"'
  assert.equal(ui.tools.referenceFile(path,ui.workspace,true),true)
  assert.deepEqual(ui.trace,['/出处 '+token+' '])
  assert.equal(document.activeElement,field)
  assert.equal(ui.calls.length,0)
  const ref={type:'nativeChatFileReference',attrs:{path,token}}
  const content=ui.record.document.content[0].content
  assert.deepEqual(content,[{type:'text',text:'/出处 '},ref,{type:'text',text:' '}])
  const suffix=' 雨具放这里吗？'
  ui.setText('/出处 '+token+suffix,{owner:ui.record.owner,document:{type:'doc',content:[
    {type:'paragraph',content:[content[0],ref,{type:'text',text:suffix}]}
  ]}})
  await act(async()=>ui.tools.changeCommand('出处'))
  assert.deepEqual(ui.errors,[])
  assert.deepEqual(ui.calls.map(([type])=>type),['verify'])
  assert.equal(ui.record.text,token+suffix)
  assert.deepEqual(ui.record.document.content[0].content,[ref,{type:'text',text:suffix}])
})
test('查原文 refuses a mismatched project or an occupied, quoted or composing draft',async t=>{
  const ui=await mount(t)
  const run=()=>ui.tools.referenceFile('通知.txt',ui.workspace,true)
  assert.equal(ui.tools.referenceFile('通知.txt','other',true),false)
  ui.setText('保留原稿')
  assert.equal(run(),false)
  ui.setText('')
  ui.reply=true
  assert.equal(run(),false)
  ui.reply=false
  ui.composing=true
  assert.throws(run,/输入法/)
  assert.deepEqual(ui.trace,[])
  assert.deepEqual(ui.calls,[])
})
