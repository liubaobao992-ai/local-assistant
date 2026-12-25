'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {join}=require('node:path')
const {JSDOM}=require('jsdom')
const {buildSync}=require('esbuild')
const {window}=new JSDOM('<div class="app-shell-frame" data-studio-focus><div data-native-chat-root><main></main><div id="bar"></div></div></div>',{url:'https://studio.invalid/'})
Object.assign(global,{window,document:window.document,IS_REACT_ACT_ENVIRONMENT:true,MutationObserver:window.MutationObserver,
  requestAnimationFrame:f=>setTimeout(f,0),cancelAnimationFrame:clearTimeout})
window.HTMLElement.prototype.scrollIntoView=()=>{}
const React=require('react')
const {createElement:h,act}=React
const {createRoot}=require('react-dom/client')
const main=document.querySelector('main')
const q=sel=>main.querySelector(sel)
const button=text=>[...main.querySelectorAll('button')].find(b=>b.textContent.trim()===text)
const click=target=>act(async()=>{
  const node=typeof target==='string'?button(target):target
  assert.ok(node,'missing '+target)
  assert.ok(!node.disabled)
  node.click()
})
const type=(node,value)=>act(async()=>{
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(node),'value').set.call(node,value)
  node.dispatchEvent(new window.Event('input',{bubbles:true}))
})
function load(file){
  const {outputFiles}=buildSync({entryPoints:[join(__dirname,'..','src',file)],format:'cjs',bundle:true,write:false})
  const target={exports:{}}
  new Function('module',outputFiles[0].text)(target)
  return target.exports
}
const {createProposal,studioBeforeSend,portableSteps}=load('Proposal.jsx')
const {useProposal,Proposal}=createProposal(React)
const plan={outcome:'活动流程、预算和邀请',reason:'先定流程，再核算费用',resolved:'Qwen',
  steps:[{name:'活动策划',role:'列出半天流程'},{name:'预算核算',role:'核算 7300 元的花费'},{name:'文案编辑',role:'整合流程并写邀请'}]}
const demand='给 30 人设计一场活动，排流程、算费用，再写群邀请。'
async function fixture(t,text=demand){
  const root=createRoot(main)
  const record={text},input={value:text}
  const state={input,record,sessionId:'s1',workspace:'proj::/demo',images:0}
  const transport={sessionId:'s1',worktreeId:state.workspace,runtime:'local'}
  const calls=[],notices=[],store={}
  const props={bar:{current:document.getElementById('bar')},ctx:{id:'s1',token:'t1'},active:true,model:'auto',
    transport,messages:[],automatic:'Qwen',busy:false,verifyChat:()=>{},notice:v=>notices.push(v),
    composerRef:{current:{studioDraft:()=>state,isComposing:()=>false,focus(){},studioSubmit(){send();return true}}},
    call:async(action,data)=>{
      if(action!=='planLibrary'||data.type!=='list')calls.push({action,data})
      if(action==='plan')return store.generate?store.generate():structuredClone(plan)
      if(action==='confirmPlan')return '1234567890123-57ad10c0ffee00000000000000000000'
      if(action==='planLibrary')return []
    }}
  function send(){store.returned=studioBeforeSend(transport,{text:record.text,raw:record.text,images:0,reply:false})}
  function App(){
    store.flow=useProposal(props)
    return h(Proposal,{flow:store.flow,memoryActive:props.memoryActive})
  }
  const render=()=>act(async()=>root.render(h(App)))
  t.after(async()=>act(async()=>root.unmount()))
  await render()
  return {props,record,state,input,calls,notices,store,render,send:()=>act(async()=>{send()}),
          manual:()=>act(async()=>{store.flow.manual()})}
}
test('小窗分工索引按顺序展示所有角色，只定位本次预览的职责，不会提交',async t=>{
  const fx=await fixture(t)
  await fx.send()
  const index=()=>[...main.querySelectorAll('.sp-outline button')]
  const rows=()=>[...main.querySelectorAll('.sp-steps li')]
  const initial=fx.store.flow.view.steps
  assert.equal(index().length,3)
  assert.deepEqual(index().map(b=>b.textContent.trim()),initial.map(s=>s.name))
  assert.deepEqual(index().map(b=>b.getAttribute('aria-controls')),rows().map(l=>l.id))
  assert.equal(new Set(rows().map(l=>l.id)).size,3)
  for(const [i,button] of index().entries()){
    assert.equal(button.type,'button')
    assert.ok(button.getAttribute('aria-label').includes(initial[i].name))
    await click(button)
    assert.equal(document.activeElement,rows()[i])
    assert.equal(fx.input.value,demand)
    assert.equal(fx.calls.length,0)
  }
  await click('调整分工')
  assert.equal(index().length,0)
  await type(q('[aria-label="第 2 步角色"]'),'预算核对')
  await click(q('[aria-label="删除第 1 步"]'))
  await click('完成调整')
  assert.deepEqual(index().map(b=>b.textContent.trim()),['预算核对',initial[2].name])
  await click(index()[0])
  assert.equal(document.activeElement,rows()[0])
  await click('取消')
  assert.equal(fx.calls.length,0)
  assert.equal(fx.input.value,demand)
  assert.equal(await fx.store.returned,null)
})
test('小窗分工索引让位给单步答复、附件错误和离线提示',async t=>{
  const fx=await fixture(t)
  fx.props.automatic=undefined
  await fx.render()
  await fx.manual()
  assert.ok(q('.sp-offline'))
  assert.equal(q('.sp-outline'),null)
  await click('取消')
  fx.props.automatic='Qwen'
  await fx.render()
  await fx.send()
  await click('调整分工')
  await click(q('[aria-label="删除第 3 步"]'))
  await click(q('[aria-label="删除第 2 步"]'))
  assert.equal(q('.sp-outline'),null)
  await click('取消')
  const call=fx.props.call
  fx.props.call=(action,data)=>{
    if(action==='confirmPlan')throw Error('有附件无法关联。请重新选择文件。')
    return call(action,data)
  }
  await fx.render()
  await fx.send()
  await click('按此分工开始')
  assert.ok(q('.sp-error'))
  assert.equal(q('.sp-outline'),null)
  await click('返回编辑')
  assert.equal(fx.input.value,demand)
})
test('初次提交当场显示可修改建议，不调用模型。确认只发送所见职责',async t=>{
  const fx=await fixture(t,'周六给30人办亲子活动，预算3000元。帮我排半天流程、算费用，写一段能发到群里的邀请。')
  await fx.send()
  const request=fx.store.returned
  assert.equal(fx.calls.length,0)
  assert.match(q('.sp-card').textContent,/流程/)
  assert.match(q('.sp-card').textContent,/费用/)
  assert.match(q('.sp-card').textContent,/邀请/)
  assert.equal(q('.sp-steps').children.length,3)
  assert.ok(button('用模型细化'))
  assert.deepEqual(fx.store.flow.view.steps.map(s=>s.name),[...q('.sp-steps').querySelectorAll('strong')].map(s=>s.textContent))
  const steps=structuredClone(fx.store.flow.view.steps)
  await click('按此分工开始')
  assert.equal(fx.calls.length,1)
  assert.equal(fx.calls[0].action,'confirmPlan')
  assert.equal(fx.calls[0].data.resolved,'Qwen')
  assert.deepEqual(fx.calls[0].data.steps,steps)
  await act(async()=>{(await request).settled(true)})
})
test('模型细化可中途撤回。迟到的结果不会覆盖即时建议或自动执行',async t=>{
  const fx=await fixture(t)
  let resolve
  fx.store.generate=()=>new Promise(r=>{resolve=r})
  await fx.send()
  const initial=main.textContent
  await click('用模型细化')
  assert.ok(button('用原分工'))
  await click('用原分工')
  await act(async()=>resolve(plan))
  assert.equal(main.textContent,initial)
  assert.equal(fx.calls.map(c=>c.action).join(','),'plan,cancelPlan')
  await click('调整分工')
  await type(q('[aria-label="补充总要求"]'),'20 分钟')
  await click('完成调整')
  assert.ok(!button('用模型细化'))
  await click('取消')
  assert.equal(fx.input.value,demand)
})
test('无模型照样预览与编辑，重新检查连接不会自动开工',async t=>{
  const fx=await fixture(t)
  fx.props.automatic=undefined
  let n=0
  fx.props.refreshModel=async()=>{n++;return 'Qwen'}
  await fx.render()
  await fx.send()
  assert.ok(button('调整分工'))
  assert.ok(!button('按此分工开始'))
  assert.equal(n,0)
  await click('重新检查连接')
  assert.equal(n,1)
  assert.equal(fx.calls.length,0)
  assert.ok(button('按此分工开始'))
  await click('取消')
})
test('普通消息立即放行；手动建议只到预览，取消后完整保留原稿',async t=>{
  const fx=await fixture(t,'给我的小店想个名字')
  await fx.send()
  assert.equal(fx.store.returned,null)
  assert.equal(fx.calls.length,0)
  await fx.manual()
  assert.equal(fx.calls.length,0)
  await click('用模型细化')
  assert.equal(fx.calls[0].action,'plan')
  assert.match(main.textContent,/活动流程、预算和邀请/)
  await click('取消')
  assert.equal(await fx.store.returned,null)
  assert.equal(fx.input.value,'给我的小店想个名字')
  assert.ok(!fx.calls.some(r=>r.action==='confirmPlan'))
  assert.equal(main.textContent,'')
})
test('否定复核、示例和同类备选交回原生输入，建议器调用次数为零',async t=>{
  const fx=await fixture(t)
  for(const phrase of ['帮我写一个标题，再写一个更短的','帮我改一下措辞，不用交叉复核','帮我润色一句话，比如：请帮我分工写通知']){
    fx.record.text=fx.input.value=phrase
    await fx.send()
    assert.equal(fx.store.returned,null,phrase)
    assert.equal(fx.input.value,phrase)
    assert.equal(fx.calls.length,0)
  }
})
test('编辑后变更顺序、删除、新增和总要求仅提交最后一次决定',async t=>{
  const fx=await fixture(t)
  await fx.send()
  const request=fx.store.returned
  await click('用模型细化')
  assert.equal(fx.calls.length,1)
  await click('调整分工')
  await click(q('[aria-label="删除第 2 步"]'))
  await click(q('[aria-label="上移第 2 步"]'))
  await type(q('[aria-label="第 1 步职责"]'),'先写给家长看的邀请初稿')
  await type(q('[aria-label="补充总要求"]'),'50 字以内')
  await click('增加一步')
  await type(q('[aria-label="第 3 步角色"]'),'总编')
  await type(q('[aria-label="第 3 步职责"]'),'整合后精简')
  await click('完成调整')
  assert.doesNotMatch(main.textContent,/先定流程，再核算费用/)
  assert.match(main.textContent,/调整后的分工/)
  const submit=button('按此分工开始')
  await act(async()=>{submit.click();submit.click()})
  const approval=fx.calls.filter(r=>r.action==='confirmPlan')
  assert.equal(approval.length,1)
  assert.equal(approval[0].data.text,demand)
  assert.equal(approval[0].data.requirement,'50 字以内')
  assert.deepEqual(approval[0].data.steps,[{name:'文案编辑',role:'先写给家长看的邀请初稿'},plan.steps[0],{name:'总编',role:'整合后精简'}])
  const receipt=await request
  assert.match(receipt.id,/57ad10c0ffee/)
  assert.equal(receipt.valid(),true)
  await act(async()=>receipt.settled(true))
  assert.equal(main.textContent,'')
})
test('重新按回车不会重复生成，改原文、换模型或离开后旧建议失效',async t=>{
  const fx=await fixture(t)
  for(const change of ['text','model','active','workspace','file']){
    let release
    fx.store.generate=()=>new Promise(r=>{release=r})
    await fx.send()
    await click('用模型细化')
    const pending=fx.store.returned
    await fx.send()
    assert.equal(await fx.store.returned,null)
    if(change==='text')fx.record.text=fx.input.value=demand+' 希望简单。'
    if(change==='model')fx.props.model='Qwen'
    if(change==='active')fx.props.active=false
    if(change==='workspace')fx.state.workspace='p2::/temp'
    if(change==='file')fx.record.document={type:'doc',content:[{type:'paragraph'}]}
    await fx.render()
    await act(async()=>release(plan))
    assert.equal(await pending,null)
    assert.equal(main.textContent,'')
    fx.props.model='auto'
    fx.props.active=true
    fx.state.workspace='proj::/demo'
    await fx.render()
  }
  assert.equal(fx.calls.filter(r=>r.action==='plan').length,5)
  assert.equal(fx.calls.filter(r=>r.action==='confirmPlan').length,0)
})
test('删到一步只发原文，直接回答从不保存角色',async t=>{
  const fx=await fixture(t)
  await fx.send()
  await click('调整分工')
  await click(q('[aria-label="删除第 3 步"]'))
  await click(q('[aria-label="删除第 2 步"]'))
  assert.ok(!button('按此分工开始'))
  await click('直接回答')
  const result=await fx.store.returned
  assert.match(result.id,/57ad10d1ec70/)
  assert.ok(!fx.calls.some(c=>c.action==='confirmPlan'))
  await act(async()=>result.settled(true))
})
test('输入为空时不调用模型，澄清、服务失败、重试都保留主动选择',async t=>{
  const fx=await fixture(t,'')
  await fx.manual()
  assert.match(main.textContent,/写下|输入/)
  assert.equal(fx.calls.length,0)
  fx.input.value=fx.record.text='帮我看看这个'
  await fx.send()
  assert.match(main.textContent,/贴上|添加/)
  assert.equal(fx.calls.length,0)
  await click('取消')
  fx.input.value=fx.record.text=demand
  fx.store.generate=()=>{throw Error('连接超时')}
  await fx.send()
  await click('用模型细化')
  assert.match(main.textContent,/连接超时/)
  fx.store.generate=null
  await click('重试')
  assert.ok(button('按此分工开始'))
  await click('取消')
})
test('模型内存不足时优先打开恢复选项，保留草稿且不重复提交',async t=>{
  const fx=await fixture(t)
  let opened=0
  fx.props.connect=()=>{opened++}
  fx.store.generate=()=>{throw Error('本机模型加载时内存不足。')}
  await fx.render()
  await fx.send()
  await click('用模型细化')
  const mainAction=q('.sp-actions button')
  assert.equal(mainAction,button('模型与权限'))
  assert.ok(mainAction.classList.contains('sp-primary'))
  assert.ok(button('重试'))
  await click(mainAction)
  assert.equal(opened,1)
  assert.equal(fx.record.text,demand)
  assert.equal(q('.sp-card'),null)
  assert.deepEqual(fx.calls.map(c=>c.action),['plan'])
})
test('已开启省内存模式仍不足时，可稍后重试，不再提示去开启',async t=>{
  const fx=await fixture(t)
  fx.props.memoryActive=true
  fx.store.generate=()=>{throw Error('本机模型加载时内存不足。可在「模型与权限」查看省内存选项。')}
  await fx.render()
  await fx.send()
  await click('用模型细化')
  assert.match(q('.sp-error').textContent,/省内存模式已开启.*稍后重试/)
  assert.doesNotMatch(q('.sp-error').textContent,/查看省内存选项/)
  assert.equal(q('.sp-actions button').textContent,'重试')
  assert.ok(button('模型与权限'))
  assert.equal(fx.calls.length,1)
  assert.equal(fx.record.text,demand)
  fx.store.generate=null
  await click('重试')
  assert.ok(button('按此分工开始'))
})
test('旧模板只带经用户预览的通用职责，不复刻姓名、金额和项目文字',()=>{
  const clean=portableSteps([...plan.steps,{name:'张三项目负责人',role:'张三的私密发布会，电话 13911112222'}])
  assert.equal(clean.length,4)
  assert.ok(!/张三|7300|私密|13911112222/.test(JSON.stringify(clean)))
  assert.match(JSON.stringify(clean),/预算|核算/)
})
test('选字、固定团队、斜杠操作和引用内容不会发起后台分工',async t=>{
  const fx=await fixture(t,'/协作 先写一份讲稿，再设计海报')
  await fx.send()
  assert.equal(fx.store.returned,null)
  fx.input.value=fx.record.text=demand
  fx.props.composerRef.current.isComposing=()=>true
  await fx.manual()
  fx.props.model='team-sample'
  await fx.render()
  await fx.send()
  assert.equal(fx.calls.length,0)
})
test('only completed native stages including their real titles can seed a reusable structure',()=>{
  const {confirmedSteps,parsePlan}=load('Results.jsx')
  const block={type:'text',presentation:'plan-document',text:'- [x] 第 1 步，共 2 步 · 策划 · 确定活动形式\n- [x] 第 2 步，共 2 步 · 总编 · 合成完整方案'}
  const result=confirmedSteps(parsePlan(block,false))
  assert.deepEqual(result,[{name:'策划',role:'确定活动形式'},{name:'总编',role:'合成完整方案'}])
  assert.equal(confirmedSteps(parsePlan({...block,text:block.text.replace('[x]','[~]')},true)),null)
  assert.equal(confirmedSteps(parsePlan({...block,text:'- [x] 这份原文说要安排分工'},false)),null)
  assert.equal(confirmedSteps(parsePlan({...block,presentation:undefined},false)),null)
})

test('原生单聊默认携带本机目标；换助手和切换中不进入分工',async t=>{
  const fx=await fixture(t)
  const local={agent:'studio-local'}
  const state=fx.props.transport.harnessSwitch={activeAgent:'studio-local',targetSelection:local,
    pendingSwitch:null,queuedSwitch:null,switching:false}
  await fx.send()
  assert.ok(button('按此分工开始'))
  await click('取消')
  for(const change of [{targetSelection:{agent:'other'}},{switching:true},{queuedSwitch:{agent:'other'}}]){
    fx.props.transport.harnessSwitch={...state,...change}
    await fx.send()
    assert.equal(fx.store.returned,null)
  }
  assert.equal(fx.calls.filter(r=>r.action==='plan').length,0)
})
test('等待超时只解除原生发送，迟到的建议不可复原或执行',async t=>{
  const fx=await fixture(t)
  let timeout,release
  fx.store.generate=()=>new Promise(r=>release=r)
  const original=global.setTimeout
  global.setTimeout=(f,ms,...rest)=>ms===900000?(timeout=f,0):original(f,ms,...rest)
  try{await fx.send();await click('用模型细化')}finally{global.setTimeout=original}
  assert.equal(typeof timeout,'function')
  await act(async()=>timeout())
  assert.equal(await fx.store.returned,null)
  await act(async()=>release(plan))
  assert.ok(!q('.sp-card'))
  assert.equal(fx.input.value,demand)
  assert.equal(fx.calls.map(c=>c.action).join(','),'plan,cancelPlan')
  assert.match(fx.notices.at(-1),/已到/)
})
test('专用请求不受直接模式、手动开关和复用的分工影响',async t=>{
  const fx=await fixture(t,'执行当前工作流 先排流程，再算费用，最后写通知')
  await act(async()=>fx.store.flow.selectMode('direct'))
  await fx.send()
  assert.equal(fx.store.returned,null)
  await act(async()=>fx.store.flow.manual({title:'周末计划',steps:plan.steps}))
  assert.ok(!button('按此分工开始'))
  assert.equal(fx.calls.length,0)
  assert.match(fx.notices.at(-1),/专用|原方式/)
})
test('native file tokens stay out of the proposal, including quoted names and text next to CJK characters',async t=>{
  const fx=await fixture(t,'参考@\'姓名 "核算".md\' 与@"含 \\"双\\" 号.md" ，核算预算，再写通知。')
  await fx.send()
  const request=fx.store.returned
  assert.doesNotMatch(q('.sp-card').textContent,/姓名|双|\.md/)
  await click('用模型细化')
  assert.equal(fx.calls[0].action,'plan')
  assert.ok(!/姓名|双|\.md/.test(fx.calls[0].data.text))
  await click('按此分工开始')
  const confirm=fx.calls.find(c=>c.action==='confirmPlan').data
  assert.deepEqual(confirm.references,['姓名 "核算".md','含 "双" 号.md'])
  const result=await request
  await act(async()=>result.settled(true))
})
test('missing references stay a source error with a visible return to the original editor',async t=>{
  const fx=await fixture(t)
  const call=fx.props.call
  fx.props.call=(name,data)=>{
    if(name==='confirmPlan')throw Error('有附件无法关联。请重新选择文件。')
    return call(name,data)
  }
  await fx.render()
  await fx.send()
  await click('按此分工开始')
  assert.ok(q('.sp-error'))
  assert.ok(!q('.sp-editor'))
  assert.ok(q('.sp-heading + .sp-error'))
  await click('返回编辑')
  assert.equal(fx.input.value,demand)
  assert.equal(await fx.store.returned,null)
})
test('failed permissions, expired plans and failed steps never look like actionable answers',()=>{
  const {isStatusReply}=load('Results.jsx')
  for(const text of ['附件已变化或没有随消息送达，没有执行分工。请用 @ 重新选择文件后再试。',
    '这份分工已过期或与当前聊天不符，没有执行。请核对需求后重新选择分工。',
    '第 2 步「费用复核」未完成。本机模型没有完成这一项。请重试。'])assert.ok(isStatusReply(text))
})
test('专业角色和通用短职责在通用分工中可复用，不复制一次性信息',()=>{
  const steps=portableSteps([{name:'水下声学师',role:'估算混响时间'},{name:'成员张三',role:'根据海淀区小王的 2026 年支出清单进行整理'}])
  assert.deepEqual(steps[0],{name:'水下声学师',role:'估算混响时间'})
  assert.doesNotMatch(JSON.stringify(steps),/张三|海淀|小王|2026/)
})
test('自动生成的职责在复用时保留分工，不带上次的题材、数量和附件',()=>{
  const {instantPlan}=load('InstantPlan.js')
  const actual=instantPlan('给社区天文馆排一场25分钟的夜游动线、列3件现场器材，再写一句招募语。三行共120字以内。').steps
  const saved=portableSteps(actual)
  assert.deepEqual(saved.map(s=>s.name),['流程策划','清单编制员','文案编辑'])
  assert.match(saved[0].role,/时间|顺序/)
  assert.match(saved[1].role,/清单/)
  assert.match(saved[2].role,/汇总/)
  assert.doesNotMatch(JSON.stringify(saved),/天文馆|夜游|25|器材|3件|招募|120/)
  const other=portableSteps([{name:'课程规划师',role:'给陈老师的A5班排一天的练习，见 @计划.pdf'},
    {name:'测评员',role:'陈老师需要的 15 题，每位同学附个人信息'}])
  assert.deepEqual(other.map(s=>s.name),['课程规划师','测评员'])
  assert.match(other[1].role,/检查|检验|考核|评价|标准/)
  assert.doesNotMatch(JSON.stringify(other),/陈老师|班|计划\.pdf|15|个人信息/)
  assert.equal(portableSteps(saved)[1].name,'清单编制员')
  assert.notDeepEqual(saved[1],actual[1])
})
test('所有建议分工样本都可安全保存，再次使用也保留同类角色的职责',()=>{
  const {instantPlan}=load('InstantPlan.js')
  const {stepsFor}=require('../src/planning.cjs')
  for(const {text,expected} of require('./intent-examples.json')){
    if(expected!=='suggest')continue
    const saved=portableSteps(instantPlan(text).steps)
    assert.deepEqual(stepsFor(saved),saved,text)
  }
  const repeated=portableSteps([{name:'清单编制员',role:'核对北山露营器材'},
    {name:'清单编制员（2）',role:'列一份南山物料'}])
  assert.match(repeated[1].name,/^清单编制员/)
  assert.match(repeated[1].role,/清单/)
  assert.doesNotMatch(JSON.stringify(repeated),/南山|北山|露营|器材/)
  assert.deepEqual(stepsFor(repeated),repeated)
  assert.deepEqual(portableSteps(repeated),repeated)
})

test('保存预览中的职业和职责不能夹带短姓名、客户名或一次性地点',()=>{
  const steps=portableSteps([{name:'王明顾问',role:'核算王明费用'},{name:'星桥工程师',role:'检查星桥项目进度'},
    {name:'苏州策划',role:'设计苏州流程'},{name:'李楠复核',role:'评估李楠需求'}])
  assert.doesNotMatch(JSON.stringify(steps),/王明|星桥|苏州|李楠/)
  assert.equal(new Set(steps.map(s=>s.name)).size,4)
  assert.match(steps[3].role,/汇总|整合/)
  assert.equal(portableSteps([{name:'活动策划',role:'制定活动流程'},{name:'费用复核',role:'核对费用'}])[0].name,'活动策划')
})
test('Escape inside the native editor cancels only the plan, not an IME selection or nested control',async t=>{
  const fx=await fixture(t)
  await fx.send()
  const editor=document.createElement('div')
  editor.dataset.nativeChatPromptEditor='true'
  editor.addEventListener('keydown',e=>{e.preventDefault();e.stopPropagation()})
  main.parentNode.appendChild(editor)
  t.after(()=>editor.remove())
  const escape=(composing=false)=>act(async()=>editor.dispatchEvent(new window.KeyboardEvent('keydown',
    {key:'Escape',isComposing:composing,bubbles:true,cancelable:true})))
  await escape(true)
  assert.ok(q('.sp-card'))
  const dialog=document.createElement('dialog')
  dialog.open=true
  main.parentNode.appendChild(dialog)
  await escape()
  assert.ok(q('.sp-card'))
  dialog.remove()
  await escape()
  assert.ok(!q('.sp-card'))
  assert.equal(fx.input.value,demand)
  assert.equal(await fx.store.returned,null)
})

test('最近对话会显示真实执行状态，切换选项不会伪装成正在工作',async t=>{
  const events=[]
  const capture=({detail})=>events.push({...detail})
  window.addEventListener('studio-plan-state',capture)
  t.after(()=>window.removeEventListener('studio-plan-state',capture))
  const {props,render}=await fixture(t,'询问天气')
  props.busy=true
  await render()
  assert.equal(events.length,0)
  props.working=true
  await render()
  assert.deepEqual(events.at(-1),{id:'s1',label:'进行中'})
  events.length=0
  window.dispatchEvent(new window.Event('studio-check-plan'))
  assert.deepEqual(events.at(-1),{id:'s1',label:'进行中'})
  props.active=false
  await render()
  assert.deepEqual(events.at(-1),{id:'s1',label:''})
  props.working=props.busy=false
  props.active=true
  await render()
  window.dispatchEvent(new window.Event('studio-check-plan'))
  assert.equal(events.at(-1).label,'')
})


test('离线复用重试只检查连接，保留所选职责，不请求重写分工',async t=>{
  const fx=await fixture(t)
  let probes=0
  fx.props.automatic=undefined
  fx.props.refreshModel=async()=>{probes++;return 'Qwen'}
  const saved={title:'旅行计划',steps:[{name:'行程策划',role:'列路线'},{name:'费用复核',role:'核对预算'}]}
  await fx.render()
  await act(async()=>fx.store.flow.manual(saved))
  assert.match(main.textContent,/请先连接/)
  await click('重试')
  assert.equal(probes,1)
  assert.match(main.textContent,/复用「旅行计划」/)
  assert.match(main.textContent,/行程策划.*费用复核/)
  assert.equal(fx.calls.length,0)
  await click('按此分工开始')
  assert.equal(fx.calls[0].action,'confirmPlan')
  assert.equal(fx.calls[0].data.resolved,'Qwen')
  assert.deepEqual(fx.calls[0].data.steps,saved.steps)
  await act(async()=>{(await fx.store.returned).settled(true)})
})
test('复用重试途中编辑原文，不恢复过期的复用建议',async t=>{
  const fx=await fixture(t)
  let release
  fx.props.automatic=undefined
  fx.props.refreshModel=()=>new Promise(r=>{release=r})
  await fx.render()
  await act(async()=>fx.store.flow.manual({title:'旅行计划',steps:plan.steps}))
  await click('重试')
  fx.record.text=fx.input.value='换了一条需求'
  await fx.render()
  await act(async()=>release('Qwen'))
  assert.equal(q('.sp-card'),null)
  assert.equal(fx.calls.length,0)
  assert.equal(await fx.store.returned,null)
})

function preserveFrom(button,steps=plan.steps){
  return act(async()=>{button.dispatchEvent(new window.CustomEvent('studio-preserve-plan',
    {bubbles:true,cancelable:true,detail:{steps}}))})
}
function workspaceResult(t){
  const frame=document.querySelector('.app-shell-frame')
  frame.removeAttribute('data-studio-focus')
  frame.setAttribute('data-project-desk','')
  const node=document.createElement('button')
  node.className='sp-preserve'
  document.getElementById('bar').before(node)
  t.after(()=>act(async()=>{
    node.remove()
    frame.removeAttribute('data-project-desk')
    frame.setAttribute('data-studio-focus','')
  }))
  return node
}
test('项目答复可以保存通用分工，确认才写入，不复制本次要求，未发送草稿保留',async t=>{
  const node=workspaceResult(t)
  const fx=await fixture(t)
  assert.equal(fx.store.flow.simple,false)
  assert.equal(fx.store.flow.canPreserve,true)
  await preserveFrom(node)
  assert.equal(q('.sp-card').dataset.phase,'saving')
  assert.equal(fx.store.flow.canPreserve,false)
  assert.equal(fx.calls.length,0)
  assert.doesNotMatch(JSON.stringify(fx.store.flow.view.steps),/7300|半天/)
  await type(q('.sp-editor>label input'),'常用安排')
  await preserveFrom(node)
  assert.equal(q('.sp-editor>label input').value,'常用安排')
  await click('保存分工')
  assert.deepEqual(fx.calls,[{action:'planLibrary',data:{type:'save',title:'常用安排',steps:portableSteps(plan.steps)}}])
  assert.match(fx.notices.at(-1),/已保存.*分工协作/)
  assert.equal(fx.input.value,demand)
  assert.equal(q('.sp-card'),null)
  assert.equal(fx.store.flow.canPreserve,true)
})
test('分屏焦点、待确认方案和模型切换均不能把保存操作带到另一对话',async t=>{
  const node=workspaceResult(t)
  const fx=await fixture(t)
  for(const change of [{active:false},{busy:true},{model:'studio-team'},{model:'team-studio'},{model:'read-auto'}]){
    Object.assign(fx.props,{active:true,busy:false,model:'auto'},change)
    await fx.render()
    assert.equal(fx.store.flow.canPreserve,false)
    await preserveFrom(node)
    assert.equal(q('.sp-card'),null)
  }
  fx.props.model='auto'
  await fx.render()
  await fx.manual()
  assert.equal(fx.store.flow.canPreserve,false)
  await preserveFrom(node)
  assert.equal(q('.sp-card').dataset.phase,'ready')
  await click('取消')
  await preserveFrom(node)
  assert.equal(q('.sp-card').dataset.phase,'saving')
  fx.props.ctx={id:'s2',token:'t2'}
  await fx.render()
  assert.equal(q('.sp-card'),null)
  assert.equal(fx.calls.length,0)
  assert.equal(fx.input.value,demand)
})

test('完整项目视图只在明确点分工后预览，普通发送保持原来的路径',async t=>{
  const frame=document.querySelector('.app-shell-frame')
  frame.removeAttribute('data-studio-focus')
  t.after(()=>act(async()=>{frame.setAttribute('data-studio-focus','')}))
  const fx=await fixture(t)
  assert.equal(fx.store.flow.simple,false)
  await fx.send()
  assert.equal(fx.store.returned,null)
  assert.equal(q('.sp-card'),null)
  await fx.manual()
  const request=fx.store.returned
  assert.equal(q('.sp-card').dataset.phase,'ready')
  assert.equal(fx.calls.length,0)
  await click('取消')
  assert.equal(await request,null)
  assert.equal(fx.record.text,demand)
  await fx.send()
  assert.equal(fx.store.returned,null)
  assert.equal(fx.calls.length,0)
})
test('从项目分工预览切换到任务视图就取消旧确认，原输入保留',async t=>{
  const frame=document.querySelector('.app-shell-frame')
  frame.removeAttribute('data-studio-focus')
  t.after(()=>act(async()=>{frame.setAttribute('data-studio-focus','')}))
  const fx=await fixture(t)
  await fx.manual()
  assert.ok(q('.sp-card'))
  await act(async()=>frame.setAttribute('data-studio-focus',''))
  assert.equal(await fx.store.returned,null)
  assert.equal(fx.record.text,demand)
  assert.equal(q('.sp-card'),null)
  assert.equal(fx.calls.length,0)
})

test('home hints predict the submit route without holding text or inspecting attachment data',()=>{
  const {nextSend}=load('Submission.js')
  const inspect=(value,overrides={},mode='auto')=>nextSend({sessionId:'s1',input:{value},record:{text:value},...overrides},'s1',mode)
  assert.equal(inspect('').kind,'empty')
  assert.equal(inspect('怎么把鸡蛋煮熟？').kind,'direct')
  assert.equal(inspect('把这段话翻译成法语。').kind,'clarify')
  const preview=inspect(demand)
  assert.equal(preview.kind,'suggest')
  assert.equal(preview.count,3)
  assert.match(preview.detail,/→/)
  assert.equal(inspect(demand,{},'direct').kind,'direct')
  assert.ok(!JSON.stringify(preview).includes('30'))
  for(const request of ['/纪要 '+demand,'@"/Users/private file.xlsx" '+demand,
    demand+'[secret](orca-paste:42)','a'.repeat(4097)])assert.equal(inspect(request).kind,'other')
  for(const values of [{sessionId:'old'},{record:{text:'old'}},{goal:'test'},{pending:1},
      {reply:true},{images:1},{staged:1},{record:{text:demand,targetSelection:{}}}]){
    assert.equal(inspect(demand,values).kind,'other')
  }
})

test('inline prediction previews my current task without inserting an example or sending',async t=>{
  const {Shortcuts}=load('Desk.jsx').createDesk(React)
  const root=createRoot(main)
  t.after(()=>act(async()=>root.unmount()))
  const calls=[]
  const props={simple:true,preview:v=>calls.push(v),inspect:()=>calls.push('mine'),resume:()=>calls.push('edit')}
  const render=direction=>act(async()=>root.render(h(Shortcuts,{...props,direction})))
  await render({kind:'suggest',count:2,detail:'课程规划师 → 测评员'})
  assert.match(q('.folio-direction').textContent,/2 步.*课程规划师 → 测评员/)
  assert.equal(button('换一句'),undefined)
  await click('预览分工')
  await render({kind:'direct'})
  assert.match(q('.folio-direction').textContent,/直接回答/)
  await render({kind:'clarify',detail:'请提供原文。'})
  await click('继续填写')
  await render({kind:'other'})
  assert.equal(q('.folio-try'),null)
  await render({kind:'empty'})
  assert.ok(button('换一句'))
  assert.deepEqual(calls,['mine','edit'])
})

test('分工详情只在预览有效时显示本轮意图，在任务首页按 Escape 不取消分工',async t=>{
  const fx=await fixture(t)
  const events=[]
  const change=e=>events.push(e.detail)
  window.addEventListener('studio-plan-state',change)
  const board=document.createElement('div')
  board.className='tb-root'
  t.after(()=>{board.remove();window.removeEventListener('studio-plan-state',change)})
  await fx.send()
  document.body.appendChild(board)
  await act(async()=>board.dispatchEvent(new window.KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})))
  assert.ok(q('.sp-card'))
  assert.equal(events.at(-1).intent,demand)
  assert.equal(events.at(-1).steps.length,3)
  assert.deepEqual(fx.calls,[])
  board.remove()
  await click('取消')
  assert.equal(events.at(-1).label,'')
  assert.equal(events.at(-1).intent,undefined)
})

test('分工确认单支持 ⌘↵ 一键开始并避让输入法，调整分工时按 Escape 先退出步骤编辑态',async t=>{
  const fx=await fixture(t)
  await fx.send()
  assert.equal(button('按此分工开始').getAttribute('data-shortcut'),'⌘↵')
  await act(async()=>window.dispatchEvent(new window.KeyboardEvent('keydown',
    {key:'Enter',metaKey:true,isComposing:true,bubbles:true,cancelable:true})))
  assert.equal(fx.calls.filter(r=>r.action==='confirmPlan').length,0)
  await click('调整分工')
  assert.ok(q('.sp-editor'))
  await act(async()=>window.dispatchEvent(new window.KeyboardEvent('keydown',
    {key:'Escape',bubbles:true,cancelable:true})))
  assert.ok(q('.sp-card'))
  assert.equal(q('.sp-editor'),null)
  await act(async()=>window.dispatchEvent(new window.KeyboardEvent('keydown',
    {key:'Enter',metaKey:true,bubbles:true,cancelable:true})))
  assert.equal(fx.calls.filter(r=>r.action==='confirmPlan').length,1)
  const receipt=await fx.store.returned
  await act(async()=>receipt.settled(true))
})
