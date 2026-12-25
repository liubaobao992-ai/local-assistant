'use strict'
const {test,before}=require('node:test')
const assert=require('node:assert/strict')
let readWork,decisionGate,readProjects,readAutomations,approvalInfo,readOrigin,readResult
before(async()=>{
  ({readWork,decisionGate,readProjects,readAutomations,approvalInfo,readOrigin,readResult}=await import('../src/TaskRuntime.js'))
})
const scope={profileKey:'account',workspaceId:'folder:x',sessionId:'chat'}
const current={sessionId:'chat',title:'原话'}
function setup(){
  const calls=[]
  const now=Date.now()
  const request={itemId:'ask',observedAt:now,revision:2,turnScope:{kind:'turn',turnItemId:'turn'},
    body:{kind:'approval',title:'本轮只读以下项目附件？\n目录/场地.md',detail:null,
      resolution:{state:'pending'},options:[{id:'deny',intent:'reject_once'},{id:'once',intent:'allow_once'}]}}
  const page={sessionId:'chat',epoch:'epoch',fence:3,working:true,actionablePromptIds:['ask'],
    items:[request],latestTurn:{itemId:'turn',turn:{turnId:'running',userItemId:'user'}}}
  const chat=async(token,action,data)=>{
    assert.equal(token,null);assert.equal(action,'taskPage')
    assert.deepEqual(data,scope)
    return {profileKey:'account',sessions:[current]}
  }
  const rpc=async(host,method,data)=>{
    assert.deepEqual(host,{kind:'local'})
    calls.push({method,data})
    if(method==='agentSession.history')return {ok:true,page:structuredClone(page)}
    if(method==='agentSession.item')return {item:{itemId:data.itemId,body:{kind:'message',role:'user',blocks:[{type:'text',text:'帮我查一下人数'}]}}}
    if(method==='agentSession.cancel')return {ok:true,value:{cancelled:true,turnId:data.turnId}}
    return {ok:true,value:{itemId:data.itemId,revision:3,resolution:{state:'resolved',selectedOptionId:data.optionId,answers:data.answers}}}
  }
  return {env:{rpc,chat},page,request,calls,now}
}

test('The host sees exactly one scoped approval, using the fence and revision pressed, even across rapid clicks',async()=>{
  const {env,calls}=setup(),snapshot=await readWork(env,scope)
  assert.equal(snapshot.prompts.length,1)
  assert.equal(await readOrigin(env,scope,'user'),'帮我查一下人数')
  const gate=decisionGate(env)
  const result=await Promise.allSettled([gate(scope,snapshot,'once'),gate(scope,snapshot,'once')])
  assert.deepEqual(result.map(x=>x.status),['fulfilled','rejected'])
  const rows=calls.filter(x=>x.method==='agentSession.respondToApproval')
  assert.equal(rows.length,1)
  const {envelope,...fields}=rows[0].data
  assert.deepEqual(fields,{itemId:'ask',expectedRevision:2,optionId:'once'})
  assert.equal(envelope.expectedRuntimeFence,3)
  assert.equal(envelope.sessionId,'chat')
  assert.match(envelope.clientOperationId,/^\d{13}-[a-f0-9]{32}$/)
  const fingerprint=require('node:crypto').createHash('sha256')
    .update('{"fields":{"expectedRevision":2,"itemId":"ask","optionId":"once"},"method":"agentSession.respondTo:approval","sessionId":"chat"}').digest('hex')
  assert.equal(envelope.payloadFingerprint,fingerprint)
  await assert.rejects(gate(scope,snapshot,'deny'))
})

test('Rechecks refuse changed profile, session, epoch, scope, fence, prompt, revision, completed or expired prompts',async()=>{
  for(const mutate of [
    x=>x.env.chat=async()=>({profileKey:'other',sessions:[current]}),
    x=>x.env.chat=async()=>({profileKey:'account',sessions:[{sessionId:'other'}]}),
    x=>x.page.epoch='other',x=>x.page.fence++,x=>x.page.actionablePromptIds=[],
    x=>x.request.revision++,x=>x.request.body.title+=' changed',x=>x.request.turnScope.turnItemId='different',
    x=>x.request.body.resolution.state='resolved',x=>x.request.observedAt-=301000,
    x=>x.request.body.options[1].intent='allow_always',x=>x.request.truncated=true,
    x=>x.page.sessionId='foreign'
  ]){
    const x=setup(),before=await readWork(x.env,scope)
    mutate(x)
    await assert.rejects(decisionGate(x.env)(scope,before,'once'))
    assert.ok(!x.calls.some(x=>x.method.includes('respondTo')))
  }
  const x=setup(),before=await readWork(x.env,scope)
  await assert.rejects(decisionGate(x.env)({...scope,workspaceId:'foreign'},before,'once'))
  await assert.rejects(decisionGate(x.env)(scope,before,'always'))
})

test('Losing an answer never repeats a mutation and an expired response cannot retarget another prompt',async()=>{
  const x=setup(),before=await readWork(x.env,scope)
  let writes=0
  const old=x.env.rpc
  x.env.rpc=async(...args)=>{
    if(args[1].includes('respondTo')){writes++;throw Error('lost receipt')}
    return old(...args)
  }
  const gate=decisionGate(x.env)
  await assert.rejects(gate(scope,before,'deny'),/核对/)
  await assert.rejects(gate(scope,before,'deny'))
  assert.equal(writes,1)
})

test('Only questions that accept text submit it and only the exact running turn can be stopped',async()=>{
  const {env,page,request,calls}=setup()
  request.body={kind:'question',question:'日期是？',options:[],freeTextQuestionId:'day',resolution:{state:'pending'}}
  const gate=decisionGate(env),before=await readWork(env,scope)
  await assert.rejects(gate(scope,before,'reply','   '))
  await gate(scope,before,'reply','明天')
  assert.deepEqual(calls.at(-1).data.answers,[{questionId:'day',optionIds:[],other:'明天'}])
  page.actionablePromptIds=[]
  const now=await readWork(env,scope)
  page.latestTurn.turn.turnId='other'
  await assert.rejects(gate(scope,now,'stop'))
  page.latestTurn.turn.turnId='running'
  await gate(scope,now,'stop')
  assert.equal(calls.at(-1).data.turnId,'running')
  assert.equal(calls.at(-1).method,'agentSession.cancel')
})

test('Read scope lists exact files and unknown command text is left intact',()=>{
  const {request}=setup()
  const data=approvalInfo(request.body)
  assert.equal(data.kind,'read')
  assert.deepEqual(data.files,['目录/场地.md'])
  const raw='运行以下命令？\necho "$HOME"\n  pwd'
  assert.equal(approvalInfo({title:raw}).raw,raw)
})

test('Pages pin the first profile, merge unique sessions and isolate unreadable project results',async()=>{
  const projects=[{id:'ok'},{id:'bad'},{id:'changed'}],seen=[]
  const chat=async(_,action,data)=>{
    seen.push(data)
    if(data.workspaceId==='bad')throw Error('offline')
    if(data.workspaceId==='changed')return {profileKey:'other',sessions:[{sessionId:'x'}]}
    if(!data.cursor)return {profileKey:'account',sessions:[current],cursor:[123,'y']}
    assert.equal(data.profileKey,'account')
    return {profileKey:'account',sessions:[current,{sessionId:'old'}]}
  }
  const result=await readProjects({chat},projects)
  assert.equal(result.profileKey,'account')
  assert.deepEqual(result.sessions.map(x=>x.sessionId),['chat','old'])
  assert.deepEqual(result.errors.map(x=>x.id).sort(),['bad','changed'])
  assert.equal(seen.length,4)
})

test('Only actual local runs are requested, without private plans or output snapshots',async()=>{
  const calls=[]
  const rpc=async(target,method,args)=>{
    calls.push([target.kind,method,args])
    if(method==='automation.list')return {automations:[{id:'x'},{id:'archived',archived:true},{id:'empty'},{id:'remote',executionHostId:'ssh:a'}]}
    return {runs:args.automationId==='x'?[{id:'a',automationId:'x',title:'清单',workspaceId:'folder:x',status:'dispatched',outputSnapshot:{content:'敏感结果'}}]:[]}
  }
  const {runs}=await readAutomations({rpc})
  assert.equal(runs.length,1)
  assert.doesNotMatch(JSON.stringify(runs),/敏感结果/)
  assert.deepEqual(calls.map(z=>z[2]?.automationId),[undefined,'x','empty'])
})

test('A native ACP plan document reflects only the selected turn, not a previous plan in this session',async()=>{
  const {env,page}=setup()
  for(const [turnItemId,text] of [['turn','- [x] 阅读资料\n- [~] 核对数字\n- [ ] 汇总'],['another','- [~] 无关计划']]){
    page.items.push({turnScope:{turnItemId},body:{kind:'status',presentation:'plan-document',text}})
  }
  assert.deepEqual((await readWork(env,scope)).steps.map(s=>[s.status,s.content]),[
    ['completed','阅读资料'],['in_progress','核对数字'],['pending','汇总']])
})


test('An abandoned approval is never offered again after its owning turn ends',async()=>{
  const x=setup(),before=await readWork(x.env,scope)
  x.page.latestTurn.turn.state='completed'
  assert.equal((await readWork(x.env,scope)).prompts.length,0)
  await assert.rejects(decisionGate(x.env)(scope,before,'once'))
  assert.equal(x.calls.some(x=>x.method.includes('respondTo')),false)
})


test('Receipt text requires the exact job, status, local profile and attached item, even for an error or refusal',async()=>{
  for(const status of ['completed','failed','denied','expired']){
    const job={id:'t1',status,resultItemId:'receipt'}
    const row={...scope,job,group:status==='completed'?'done':'attention'}
    const item={itemId:'receipt',turnScope:{turnItemId:'t1'},body:status==='failed'?
      {kind:'status',tone:'error',text:'请先选择文件。'}:
      {kind:'message',role:'assistant',blocks:[{type:'text',text:'已收到决定。'}]}}
    const env={rpc:async()=>({item}),chat:async()=>({profileKey:'account',sessions:[{...current,jobs:[job]}]})}
    assert.equal(await readResult(env,row),status==='failed'?'请先选择文件。':'已收到决定。')
    item.turnScope.turnItemId='t2'
    await assert.rejects(readResult(env,row))
    item.turnScope.turnItemId='t1'
    await assert.rejects(readResult(env,{...row,profileKey:'other'}))
  }
})

test('Team step labels keep actionable text without repeating the host index',async()=>{
  const {env,page}=setup()
  page.items.push({turnScope:{turnItemId:'turn'},body:{kind:'status',presentation:'plan-document',
    text:'- [x] 第 1 步，共 2 步 · 核算人 · 计算金额\n- [~] 第 2 步，共 2 步（本步已写 12 字） · 总编 · 核对'}})
  assert.deepEqual((await readWork(env,scope)).steps.map(x=>x.content),['核算人 · 计算金额','总编 · 核对'])
})

test('Automation history requests bounded pages, follows the cursor once and reports broken pagination',async()=>{
  const calls=[]
  const rpc=async(host,method,args)=>{
    if(method==='automation.list')return {automations:[{id:'x'}]}
    calls.push(args)
    return {runs:[{id:args.cursor?'second':'first',automationId:'x',workspaceId:'folder:x',status:'completed'}],nextCursor:'next'}
  }
  const result=await readAutomations({rpc})
  assert.deepEqual(result.runs.map(x=>x.id),['first','second'])
  assert.equal(result.error,true)
  assert.deepEqual(calls.map(x=>[x.preview,x.limit,x.cursor]),[[true,25,undefined],[true,25,'next']])
})

test('A single document creation retains its exact target, format and original request; other write scopes stay verbatim',()=>{
  const title='将以上结果新建为 Word 文件？\n/日常办公/周报.docx\n仅创建这一个文件，不覆盖已有文件。'
  const info=approvalInfo({title})
  assert.equal(info.raw,title)
  assert.equal(info.kind,'write')
  assert.equal(info.destination,'/日常办公/周报.docx')
  assert.equal(info.format,'Word')
  for(const other of [title+'\n第二个文件',title.replace('不覆盖','可覆盖'),title.replace('周报','../周报')]){
    assert.equal(approvalInfo({title:other}).destination,undefined)
    assert.equal(approvalInfo({title:other}).raw,other)
  }
})

test('The summary displays the exported name as text, not clickable markup or a duplicate path',async()=>{
  const job={id:'t1',status:'completed',resultItemId:'receipt'}
  const item={itemId:'receipt',turnScope:{turnItemId:'t1'},body:{kind:'message',role:'assistant',
    blocks:[{type:'text',text:'已创建并回读校验 [周报.docx](./周报.docx)。可用 `/检查点` 查看。'}]}}
  const env={rpc:async()=>({item}),chat:async()=>({profileKey:'account',sessions:[{...current,jobs:[job]}]})}
  assert.equal(await readResult(env,{...scope,job,group:'done'}),'已创建并回读校验 周报.docx。可用 /检查点 查看。')
})

test('Two independently mounted windows revalidate a shared prompt. A late decision cannot reach the next request',async()=>{
  const {env,page,request,calls}=setup()
  const snapshot=await Promise.all([readWork(env,scope),readWork(env,scope)])
  const first=decisionGate(env),other=decisionGate(env)
  const accepted=await first(scope,snapshot[0],'deny')
  request.body.resolution=accepted.resolution
  request.revision=accepted.revision
  const next=structuredClone(snapshot[0].prompts[0])
  next.itemId='second'
  next.body.title='确认新建文件？\n资料/记录.md'
  page.items.push(next)
  page.actionablePromptIds=[next.itemId]
  await assert.rejects(other(scope,snapshot[1],'once'),/变化|过期/)
  const updated=await readWork(env,scope)
  assert.deepEqual(updated.prompts.map(p=>p.itemId),['second'])
  assert.deepEqual(calls.filter(x=>x.method.includes('respondTo')).map(x=>[x.data.itemId,x.data.optionId]),[['ask','deny']])
})

test('A racing duplicate window cannot claim success without a matching resolution from the runtime',async()=>{
  const {env}=setup()
  const original=env.rpc
  let stored
  env.rpc=async(...args)=>{
    if(args[1]==='agentSession.respondToApproval'){
      if(stored)return {ok:false,error:{code:'stale_revision'}}
      assert.equal(args[2].expectedRevision,2)
      stored=args[2].optionId
    }
    return original(...args)
  }
  const snapshot=await readWork(env,scope)
  const results=await Promise.allSettled(['once','deny'].map(option=>decisionGate(env)(scope,snapshot,option)))
  assert.equal(results.filter(x=>x.status==='fulfilled').length,1)
  assert.equal(results.find(x=>x.status==='fulfilled').value.resolution.selectedOptionId,stored)
  assert.equal(results.filter(x=>x.status==='rejected').length,1)
})

async function invalidReceipt(action,mutate){
  const {page,request,env,calls}=setup()
  if(action==='stop')page.actionablePromptIds=[]
  if(action==='reply')request.body={kind:'question',question:'哪天开会？',options:[],
    freeTextQuestionId:'day',resolution:{state:'pending'}}
  const original=env.rpc
  env.rpc=async(...args)=>{
    const res=structuredClone(await original(...args))
    if(res.value)mutate(res)
    return res
  }
  const before=await readWork(env,scope),gate=decisionGate(env)
  await assert.rejects(gate(scope,before,action,'周五'),/回执/)
  await assert.rejects(gate(scope,before,action,'周五'),/回执/)
  assert.equal(calls.filter(c=>/respondTo|cancel/.test(c.method)).length,1)
}

test('A missing, fractional, unsafe or non-numeric prompt revision cannot prove approval',async()=>{
  for(const revision of [undefined,'3',3.5,Number.MAX_SAFE_INTEGER+1,NaN,2]){
    await invalidReceipt('once',result=>{result.value.revision=revision})
  }
})
test('Only explicit success and an exact answer can close a request',async()=>{
  await invalidReceipt('deny',result=>{result.ok='true'})
  await invalidReceipt('once',result=>{delete result.ok})
  await invalidReceipt('once',result=>{result.value.resolution.selectedOptionId='deny'})
  await invalidReceipt('stop',result=>{result.value.cancelled='false'})
})
test('An unrelated, changed, or missing text response must not count as our reply',async()=>{
  for(const answers of [undefined,[],[{questionId:'other',optionIds:[],other:'周五'}],
    [{questionId:'day',optionIds:[],other:'周四'}],[{questionId:'day',optionIds:['other'],other:'周五'}],
    [{questionId:'day',optionIds:[],other:'周五',attachments:['/X']}]]){
    await invalidReceipt('reply',result=>{result.value.resolution.answers=answers})
  }
})
