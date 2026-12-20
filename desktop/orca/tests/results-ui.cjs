const {test} = require('node:test')
const assert = require('node:assert/strict')
const React = require('react')
const {renderToStaticMarkup} = require('react-dom/server')

test('only a settled, local stop row is localized in the transcript and find retains the journal content', async () => {
  const {createStudioResults} = await import('../src/results.js')
  const {Scope, Reply} = createStudioResults(React)
  const original = 'Cancellation requested.'
  const stop = 'orca:stop%3Ap%3Aservice%3Aprompt%253A123'
  const markdown = ({content}) => React.createElement('p', null, content)
  function visible({agent='studio-local',rowKey=stop,findActive=false,streaming=false}={}) {
    const row = React.createElement(markdown, {content:original, rowKey, streaming})
    const body = React.createElement(Reply, {findContext:React.createContext({findActive})}, row)
    const html = renderToStaticMarkup(React.createElement(Scope, {view:{session:{agent}}}, body))
    assert.equal(row.props.content, original)
    return html
  }
  assert.equal(visible(), '<p>已请求停止。</p>')
  for(const opts of [{agent:'other'}, {rowKey:'orca:reply%3Ap'}, {findActive:true}, {streaming:true}]) {
    assert.equal(visible(opts), '<p>'+original+'</p>')
  }
})

test('local role progress follows real plan markers. Search, interrupted and mixed plans show all original lines',async()=>{
  const {createStudioResults}=await import('../src/results.js')
  const {Scope,Plan}=createStudioResults(React)
  const h=React.createElement
  function visible({findActive=false,working=true,steps=['x','~',' '],document=false,written=0}={}){
    const text=steps.map((state,i)=>'- ['+state+'] 第 '+(i+1)+' 步，共 3 步'+(state==='~'&&written?'（本步已写 '+written+' 字）':'')+' · 角色'+i+' · 职责'+i).join('\n')+
      (document?'\n- [ ] 确认并校验 Word':'')
    const row=h(()=>h('p',null,'original'),{block:{text,type:'text',presentation:'plan-document'},messageId:'one'})
    const body=h(Plan,{working,findContext:React.createContext({findActive}),
      scrollContext:React.createContext(null),disclosureContext:React.createContext(null)},row)
    return renderToStaticMarkup(h(Scope,{view:{session:{agent:'studio-local'}}},body))
  }
  const html=visible()
  assert.match(html,/folio-run-track/)
  assert.match(html,/aria-current="step"/)
  assert.match(html,/职责1/)
  const writing=visible({written:83})
  assert.match(writing,/folio-run-track/)
  assert.match(writing,/本步已写 83 字/)
  assert.doesNotMatch(html,/本步已写/)
  assert.doesNotMatch(visible({written:83,working:false}),/folio-run-track/)
  assert.doesNotMatch(html,/职责0/)
  for(const input of [{working:false},{findActive:true},{document:true},{steps:['x','~','~']}]){
    const expanded=visible(input)
    assert.doesNotMatch(expanded,/folio-run-track/)
    for(let i=0;i<3;i++)assert.match(expanded,new RegExp('职责'+i))
  }
})

test('waiting help is scoped to the visible unfinished step and never claims progress',async t=>{
  const {JSDOM}=require('jsdom')
  const {window}=new JSDOM('<!doctype html><main></main>',{url:'https://studio.invalid/'})
  global.window=window
  global.document=window.document
  global.IS_REACT_ACT_ENVIRONMENT=true
  const {createRoot}=require('react-dom/client')
  const {createStudioResults}=await import('../src/results.js')
  const {Scope,Plan}=createStudioResults(React)
  const {createElement:h,act,createContext}=React
  const root=createRoot(document.querySelector('main'))
  t.after(()=>{
    act(()=>root.unmount())
    window.close()
    delete global.window
    delete global.document
    delete global.IS_REACT_ACT_ENVIRONMENT
  })
  const contexts={findContext:createContext({findActive:false}),
    scrollContext:createContext(null),disclosureContext:createContext(null)}
  const hint=()=>document.querySelector('.folio-run-wait')
  function show({step=0,written=0,working=true,id='a'}={}){
    const text=[0,1,2].map(i=>'- ['+(i===step?'~':i<step?'x':' ')+'] 第 '+(i+1)+' 步，共 3 步'+
      (i===step&&written?'（本步已写 '+written+' 字）':'')+' · 角色'+i+' · 职责'+i).join('\n')
    const row=h(()=>null,{messageId:id,block:{text,type:'text',presentation:'plan-document'}})
    act(()=>root.render(h(Scope,{view:{session:{agent:'studio-local'}}},h(Plan,{...contexts,working},row))))
  }
  t.mock.timers.enable({apis:['setTimeout']})
  const tick=ms=>act(()=>t.mock.timers.tick(ms))
  show()
  tick(19999)
  assert.equal(hint(),null)
  show()
  tick(1)
  assert.match(hint().textContent,/切换对话.*停止按钮/)
  assert.equal(hint().role,'status')
  assert.doesNotMatch(document.body.textContent,/本步已写/)
  show({step:1})
  assert.equal(hint(),null)
  tick(19990)
  show({step:1,id:'b'})
  tick(10)
  assert.equal(hint(),null)
  tick(19990)
  assert.ok(hint())
  show({step:1,id:'b',written:5})
  tick(30000)
  assert.equal(hint(),null)
  assert.match(document.body.textContent,/本步已写 5 字/)
  tick(59999)
  assert.equal(hint(),null)
  tick(1)
  assert.match(hint().textContent,/还在等待下一次进度更新.*停止按钮/)
  assert.match(document.body.textContent,/本步已写 5 字/)
  show({step:1,id:'b',written:6})
  assert.equal(hint(),null)
  tick(15000)
  assert.equal(hint(),null)
  show({step:2})
  tick(1000)
  show({step:2,working:false})
  tick(30000)
  assert.equal(hint(),null)
})
