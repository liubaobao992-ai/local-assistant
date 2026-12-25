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
test('Home example can be tried, corrected, reversed and cleared without touching external state',async t=>{
  await render(t,h(Proof,{trial:true}))
  assert.equal(all('.sp-mark').length,3)
  assert.doesNotMatch(q('footer').textContent,/复制待发稿/)
  await click('看修订示例')
  assert.equal(all('.sp-mark').length,0)
  assert.match(q('.sp-results').textContent,/未发现明显差异/)
  await click('回看原稿')
  assert.equal(all('.sp-mark').length,3)
  await click('换成我的内容')
  assert.equal(q('.sp-results'),null)
  assert.deepEqual(all('textarea').map(e=>e.value),['',''])
  assert.equal(document.activeElement,q('textarea'))
  await click('试用示例')
  await type(all('textarea')[1],'我编辑过的内容')
  assert.equal(q('.sp-results'),null)
  assert.doesNotMatch(q('footer').textContent,/修订示例|换成我的内容/)
  await click(q('[aria-label="关闭发前核对"]'))
  assert.ok(q('[role=alertdialog]'))
  await click('取消')
  assert.equal(all('textarea')[1].value,'我编辑过的内容')
})
test('Guide publishes the current action only when its explicit button is selected',async t=>{
  const calls=[]
  await render(t,h(Guide,{start:id=>calls.push(id)}))
  assert.equal(q('[aria-current=true]').dataset.guide,'plan')
  assert.match(main.textContent,/帮我分工/)
  assert.match(main.textContent,/按此分工开始/)
  for(const id of ['plan','review','crew','proof','excerpt','notes','gallery','teams','drafts','sheet','compare']){
    const count=calls.length
    await click(q('[data-guide="'+id+'"]'))
    assert.equal(q('[aria-current=true]').dataset.guide,id)
    assert.equal(all('ol li').length,3)
    assert.ok(q('.sd-guide-path').textContent.includes('→'))
    assert.doesNotMatch(q('.sd-guide-path').textContent,/新对话/)
    assert.equal(calls.length,count)
    await click(q('.sd-primary'))
    assert.equal(calls.at(-1),id)
  }
})
test('Guide search filters lessons with live preview, roving tabIndex, ArrowDown roaming and Escape query clear',async t=>{
  const calls=[]
  let closed=false
  await render(t,h(Guide,{start:id=>calls.push(id),close:()=>{closed=true}}))
  assert.equal(all('[data-guide][tabindex="0"]').length,1)
  assert.equal(q('[data-guide][tabindex="0"]').dataset.guide,'plan')
  const search=q('input[aria-label="查找使用指南"]')
  assert.ok(search)
  search.focus()
  await type(search,'报价')
  assert.equal(all('[data-guide]').length,2)
  assert.equal(q('[aria-current=true]').dataset.guide,'compare')
  assert.equal(q('.sd-detail h3').textContent,'比较几份报价')
  await act(async()=>search.dispatchEvent(new window.KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true})))
  assert.equal(document.activeElement.dataset.guide,'compare')
  await act(async()=>document.activeElement.dispatchEvent(new window.KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true,cancelable:true})))
  assert.equal(document.activeElement.dataset.guide,'review')
  assert.equal(q('.sd-detail h3').textContent,'请模型分步复核一次')
  assert.deepEqual(calls,[])
  search.focus()
  await act(async()=>search.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})))
  assert.equal(search.value,'')
  assert.equal(closed,false)
  assert.equal(all('[data-guide]').length,11)
})
test('A team can be previewed without changing a chat. Saving and enabling preserve the host and the original order',async t=>{
  const teams=[],choices=[],drafts=[]
  const Teams=createTeams(React,{useBots:()=>[],Icon:()=>null,errorText:String})
  function Fixture(){
    const [edit,setEdit]=React.useState(null)
    return h(Teams,{context:{teams,modes:{smart:'自动分工',discussion:'全员讨论'}},edit,setEdit,models:[],
      draft:text=>drafts.push(text),save:async team=>{const saved={...team,id:'demo-'+teams.length};teams.push(saved);return saved},
      choose:async team=>choices.push(team)})
  }
  await render(t,h(Fixture))
  await click(q('.sd-crew-once button'))
  assert.deepEqual(drafts,['/协作 '])
  await click('从周报审校开始')
  assert.equal(choices.length+teams.length,0)
  assert.deepEqual(all('.studio-member input').map(x=>x.value),['审校','编辑'])
  assert.match(q('.studio-member label').textContent,/第 1 步/)
  await click('保存并启用')
  assert.equal(teams.length,1)
  assert.deepEqual(choices,teams)
  assert.deepEqual(teams[0].members.map(x=>x.name),['编辑','审校'])
  assert.ok(weeklyExample(teams[0]).includes('草稿：'))
  await click('新建团队')
  await type(q('.studio-fields input'),'第二份分工')
  await click('只保存')
  assert.match(q('[role=status]').textContent,/为本聊天启用/)
  assert.equal(teams.length,2)
  assert.equal(choices.length,1)
  assert.equal(drafts.length,1)
})
test('Only the originally labeled record is used for the comparison. Editing invalidates the previous report',async t=>{
  const source='内部试用共 12 人，其中 8 人提出建议，已修复 3 个问题。'
  const old='收集到 8 条建议，已修复 5 个问题。'
  const body='共 12 人试用，8 人提出建议，已修复 3 个问题。'
  const seed=reviewPair([{role:'user',blocks:[{type:'text',text:'请整理周报。\n原文：'+source+'\n草稿：'+old}]},
    {role:'assistant',id:'editor',blocks:[{type:'text',text:'**编辑 · 汇总答复**\n\n'+body}]}],{id:'editor',body})
  let closed=false
  await render(t,h(Proof,{seed,close:()=>{closed=true}}))
  assert.deepEqual(all('textarea').map(e=>e.value),[source,body])
  assert.deepEqual(all('.sp-baseline li strong').map(e=>e.textContent),['8 条','5 个'])
  assert.match(q('.sp-results').textContent,/未发现明显差异/)
  await click(q('[aria-label="关闭发前核对"]'))
  assert.equal(closed,true)
  await type(q('textarea'),'不同的原文')
  assert.equal(q('.sp-baseline'),null)
  assert.equal(q('.sp-results'),null)
})


test('a weekly preview never changes a chat on open, avoids names in use, and reuses an existing weekly setup',async t=>{
  const Teams=createTeams(React,{useBots:()=>[],Icon:()=>null,errorText:String})
  const existing={id:'user',mode:'discussion',title:'周报审校',members:[{name:'负责人',role:'提交'},{name:'管理员',role:'查阅'}]}
  const teams=[existing],choices=[]
  function Fixture(){
    const [preview,setPreview]=React.useState(true)
    if(!preview)return h('button',{onClick:()=>setPreview(true)},'重新预览')
    return h(Teams,{context:{teams,modes:{discussion:'全员讨论'}},models:[],preview:true,close:()=>setPreview(false),
      save:async team=>{const saved={...team,id:'saved'};teams.push(saved);return saved},
      choose:async team=>{choices.push(team.id);setPreview(false)}})
  }
  await render(t,h(Fixture))
  assert.deepEqual(all('ol li strong').map(e=>e.textContent),['审校','编辑'])
  assert.match(main.textContent,/周报审校 2/)
  await click('取消')
  assert.deepEqual(teams,[existing])
  assert.deepEqual(choices,[])
  await click('重新预览')
  await click('保存并启用')
  assert.equal(teams.length,2)
  assert.equal(teams[1].title,'周报审校 2')
  assert.ok(weeklyExample(teams[1]))
  assert.deepEqual(choices,['saved'])
  await click('重新预览')
  assert.doesNotMatch(main.textContent,/保存并启用/)
  await click('为本聊天启用')
  assert.equal(teams.length,2)
  assert.deepEqual(choices,['saved','saved'])
})

test('when a draft and its source cannot be separated, do not accept the old claims as evidence',async t=>{
  const seed={source:'原文：本周修复 3 个问题。\n草稿：修复 5 个问题。\n草稿：修复 6 个问题。',draft:'修复 6 个问题。'}
  await render(t,h(Proof,{seed}))
  assert.equal(q('.sp-results')?.textContent??'', '')
  assert.deepEqual(all('textarea').map(e=>e.value),['',seed.draft])
  assert.match(main.textContent,/粘贴原文/)
  await type(q('textarea'),'本周修复 3 个问题。')
  await click(q('footer .sd-primary'))
  assert.match(q('.sp-results').textContent,/6 个/)
})

test('reviewing the last question does not treat a draft quoted in the question as a source',async t=>{
  const question='请整理周报。\n原文：计划修复 3 个问题。\n草稿：计划修复 5 个问题。'
  await render(t,h(Proof,{question,latest:'计划修复 5 个问题。'}))
  await click('核对上次问答')
  assert.equal(q('textarea').value,'计划修复 3 个问题。')
  assert.match(q('.sp-results').textContent,/5 个/)
})
test('two drafts in the last question prompt for a separate original with the answer intact',async t=>{
  const question='原文：修复 3 个问题。\n草稿：修复 5 个问题。\n旧稿：修复 6 个问题。'
  await render(t,h(Proof,{question,latest:'修复 6 个问题。'}))
  await click('核对上次问答')
  assert.deepEqual(all('textarea').map(e=>e.value),['','修复 6 个问题。'])
  assert.ok(!q('.sp-results'))
  assert.match(main.textContent,/粘贴原文/)
})

test('a disconnected review or crew points to the connection steps, with ordinary hints back after recovery',async t=>{
  const {createGuidance}=load('Guidance.jsx')
  const {PromptHint}=createGuidance(React,{Glyph:()=>null})
  const parent=document.createElement('section')
  parent.className='studio-composer-scope'
  document.body.appendChild(parent)
  const bar={current:parent}
  global.MutationObserver=window.MutationObserver
  global.requestAnimationFrame=cb=>setTimeout(cb,0)
  global.cancelAnimationFrame=clearTimeout
  const composerRef={current:{studioDraft:()=>({input:{value:'/协作 核对这笔金额'},sessionId:'x'})}}
  const crew={title:'周报审校',summary:'审校先发言，编辑汇总。'}
  function Fixture(){
    const [offline,update]=React.useState(true)
    const [team,setTeam]=React.useState(false)
    return h('section',null,h('button',{onClick:()=>update(false)},'重新连接'),
      h('button',{onClick:()=>{composerRef.current.studioDraft=()=>({input:{value:''},sessionId:'x'});setTeam(true)}},'切至团队'),
      h(PromptHint,{bar,composerRef,team,crew:team?crew:null,active:true,sessionId:'x',offline}))
  }
  await render(t,h(Fixture))
  t.after(()=>{parent.remove();delete global.MutationObserver;delete global.requestAnimationFrame;delete global.cancelAnimationFrame})
  const flush=()=>act(async()=>new Promise(r=>setTimeout(r,15)))
  await flush()
  assert.match(q('[role=status]').textContent,/查看连接步骤/)
  assert.doesNotMatch(q('[role=status]').textContent,/检查材料后点发送/)
  await click('切至团队')
  await flush()
  assert.match(q('[role=status]').textContent,/周报审校.*查看连接步骤/)
  await click('重新连接')
  assert.doesNotMatch(q('[role=status]').textContent,/查看连接步骤/)
  assert.match(q('[role=status]').textContent,/点发送/)
})

test('A saved weekly team offers real records immediately and only offers the trial before the first response',async t=>{
  const {PromptHint}=load('Guidance.jsx').createGuidance(React,{Glyph:()=>null})
  const parent=document.createElement('section')
  parent.className='studio-composer-scope'
  document.body.appendChild(parent)
  const bar={current:parent}
  global.MutationObserver=window.MutationObserver
  global.requestAnimationFrame=cb=>setTimeout(cb,0)
  global.cancelAnimationFrame=clearTimeout
  const composerRef={current:{studioDraft:()=>({input:{value:''},sessionId:'x'})}}
  const calls=[]
  function Fixture(){
    const [compact,set]=React.useState(false)
    const [offline,disable]=React.useState(false)
    const crew={title:'周报审校',summary:'审校先发言，编辑汇总。',example:'示例',compact}
    return h('section',null,h('button',{onClick:()=>set(true)},'完成一次'),
      h('button',{onClick:()=>disable(value=>!value)},'切换连接'),
      h(PromptHint,{bar,composerRef,team:true,crew,active:true,sessionId:'x',offline,personalize:(...a)=>calls.push(a)}))
  }
  await render(t,h(Fixture))
  t.after(()=>{parent.remove();delete global.MutationObserver;delete global.requestAnimationFrame;delete global.cancelAnimationFrame})
  await act(async()=>new Promise(r=>setTimeout(r,15)))
  assert.match(main.textContent,/填入本周记录.*填入周报示例/)
  await click('填入本周记录')
  assert.deepEqual(calls,[['weekly','empty']])
  await click('切换连接')
  assert.match(main.textContent,/查看连接步骤.*填入周报示例/)
  assert.doesNotMatch(main.textContent,/填入本周记录/)
  await click('切换连接')
  await click('完成一次')
  assert.match(main.textContent,/填入本周记录/)
  assert.doesNotMatch(main.textContent,/填入周报示例/)
  await click('切换连接')
  assert.doesNotMatch(main.textContent,/填入本周记录|填入周报示例/)
  assert.match(main.textContent,/查看连接步骤/)
})

test('从保存的分工开始只填入可编辑职责，最后发言者负责汇总，不复用任务、身份或权限',async t=>{
  const {teamDraft,memberOrder,rolesAsTitle}=load('Teams.jsx')
  const plans=[{id:'template-id',title:'出行安排',prompt:'上次的行程',steps:[
    {name:'线路规划',role:'列出路线',botId:'private-actor',model:'foo'},
    {name:'交通核算',role:'核算路费',access:'write'},
    {name:'执笔人',role:'整理成通知',folder:'project'}
  ]}]
  assert.equal(teamDraft({}),null)
  assert.equal(teamDraft({...plans[0],steps:plans[0].steps.slice(0,1)}),null)
  const original=JSON.stringify(plans)
  const team=teamDraft(plans[0])
  assert.deepEqual(team,{title:'出行安排',mode:'discussion',members:[
    {name:'执笔人',role:'整理成通知'},{name:'线路规划',role:'列出路线'},{name:'交通核算',role:'核算路费'}
  ]})
  assert.deepEqual(memberOrder(team).map(i=>team.members[i].name),plans[0].steps.map(i=>i.name))
  assert.equal(rolesAsTitle(team),false)
  assert.equal(rolesAsTitle({...team,title:'线路规划 · 交通核算 · 执笔人'}),true)
  assert.equal(rolesAsTitle({...team,title:'线路规划 · 交通核算 · 执笔人',mode:'mention'}),false)
  const saved=[],enabled=[]
  const Teams=createTeams(React,{useBots:()=>[],Icon:()=>null,errorText:String})
  let suggestions=0
  function Fixture(){
    const [edit,setEdit]=React.useState(null)
    return h(Teams,{context:{teams:saved,modes:{discussion:'全员讨论'}},edit,setEdit,models:[],plans,
      suggest:()=>{suggestions++},save:async x=>{const next={...x,id:'fixed-id'};saved.push(next);return next},
      choose:async x=>enabled.push(x)})
  }
  await render(t,h(Fixture))
  await click('按手头任务建议分工')
  assert.equal(suggestions,1)
  assert.equal(saved.length,0)
  assert.ok(q('.sd-from-plan').open)
  await click(q('.sd-from-plan button'))
  assert.deepEqual(all('.studio-member input').map(el=>el.value),['线路规划','交通核算','执笔人'])
  await type(q('.studio-member textarea'),'只列最短路线')
  await click('取消')
  assert.deepEqual([saved.length,enabled.length],[0,0])
  await click(q('.sd-from-plan button'))
  assert.equal(q('.studio-member textarea').value,'列出路线')
  await click('只保存')
  assert.equal(enabled.length,0)
  assert.deepEqual(saved,[{...team,id:'fixed-id'}])
  await click(q('.sd-from-plan button'))
  assert.match(q('.studio-actions [role=status]').textContent,/同名团队/)
  assert.ok(q('button[value=activate]').disabled)
  await type(q('.studio-fields input'),'短途旅行')
  await type(q('.studio-member input'),'交通核算')
  assert.ok(q('button[value=activate]').disabled)
  await type(q('.studio-member input'),'路线规划')
  await click('保存并启用')
  assert.equal(enabled.length,1)
  assert.equal(enabled[0].title,'短途旅行')
  assert.equal(JSON.stringify(plans),original)
})
