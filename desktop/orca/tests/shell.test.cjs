'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')

const local={id:'a',entityId:'in-list',agentSessionAgent:'studio-local',executionHostId:'local',contentType:'agent-session',label:'本地助手 Chat',createdAt:40}
const work={activeView:'terminal',activeWorktreeId:'id::/project',activeWorkspaceExecutionHostId:'local',getActiveTab:()=>local}

test('The simpler shell respects the active host, project, agent, and native pane',async()=>{
  const {canFocus,localProject}=await import('../src/shell.js')
  assert.ok(canFocus(work))
  const terminal={...work,getActiveTab:()=>({...local,contentType:'terminal'})}
  assert.ok(localProject(terminal))
  for(const other of [terminal,{...work,activeView:'settings'},{...work,activeWorktreeId:null},
    {...work,activePendingCreationId:'new'},{...work,activeWorkspaceKey:'person:abc'},
    {...work,activeWorkspaceExecutionHostId:'ssh:other'}, {...work,getActiveTab:()=>null},
    {...work,getActiveTab:()=>({...local,agentSessionAgent:'other'})},
    {...work,getActiveTab:()=>({...local,executionHostId:'ssh:other'})}])assert.equal(canFocus(other),false)
})

test('Bot homes retain dedicated navigation before and after catalog restore',async()=>{
  const {dedicatedHome}=await import('../src/shell.js')
  const bots=[{folderWorkspaceId:'x',hostId:'local'},{folderWorkspaceId:'y',hostId:'other'}]
  const pinned=[{...local,label:'Home',isPinned:true}]
  assert.equal(dedicatedHome('folder:x',bots,[]),true)
  assert.equal(dedicatedHome('folder:x',[],pinned),true)
  assert.equal(dedicatedHome('folder:y',bots,[local]),false)
  assert.equal(dedicatedHome('folder:y',bots,[{...local,label:'Home'}]),false)
  assert.equal(dedicatedHome('id::/project',bots,pinned),false)
  assert.equal(dedicatedHome(null,[]),false)
})

test('Search only lists local assistant chats, preserves manual titles and deduplicates recents',async()=>{
  const {chatRows,recentRows,tabTitle}=await import('../src/shell.js')
  const tabs=[local,{...local,executionHostId:'paired',id:'b'}, {...local,id:'c',agentSessionAgent:'agent'},
    {...local,id:'d',entityId:'here',label:'about',customLabel:'销售 Excel 报价',lastFocusedAt:43},
    {...local,id:'e',contentType:'browser'}]
  assert.equal(tabTitle(local),'未命名对话')
  for (const label of ['新对话','新任务']) {
    assert.equal(tabTitle({...local,label}),'未命名对话')
    assert.equal(tabTitle({...local,label,customLabel:label}),label)
  }
  assert.deepEqual(chatRows(tabs,'').map(x=>x.id),['d','a'])
  assert.deepEqual(chatRows(tabs,' exCEL ').map(x=>x.id),['d'])
  assert.equal(tabs[0],local)
  const recent=[{sessionId:'here',title:'旧标题'},{sessionId:'old',title:'2018年报价'},{sessionId:'old',title:'2018年报价'}]
  assert.deepEqual(recentRows(tabs,recent,'报价').map(x=>x.sessionId),['old'])
  assert.deepEqual(recentRows(tabs,recent,'旧标题'),[])
  assert.deepEqual(recentRows(tabs,null,''),[])
})

test('Resuming a workflow requires remaining steps, a free turn and no ambiguous pending write',async()=>{
  const {workflowState}=await import('../src/assistant.js')
  assert.equal(workflowState(null,false),null)
  const job={status:'running',steps:[{output:'done'},{}]}
  assert.equal(workflowState(job,true).label,'正在执行')
  assert.ok(!workflowState(job,true).canResume)
  assert.ok(workflowState(job,false).canResume)
  assert.equal(workflowState(job,false).count,1)
  assert.equal(workflowState({...job,status:'paused'},false).label,'已暂停')
  assert.ok(!workflowState({...job,status:'paused'},true).canResume)
  assert.equal(workflowState({...job,published:true},false).label,'需要核对导出')
  assert.ok(!workflowState({...job,published:true},false).canResume)
  const finished=workflowState({...job,steps:[{output:'done'}],published:true},false)
  assert.equal(finished.label,'已完成')
  assert.ok(!finished.canResume)
})

test('Generated collaboration titles start with the purpose and stay searchable without rewriting chat labels',async()=>{
  const {chatRows,recentRows,tabTitle}=await import('../src/shell.js')
  const quote='/协作 请逐项指出草稿里不符合原文的说法，并附上修订稿。 原文：样品 12 套，每套 80…'
  const weekly='请对照原文核实数字和单位，整理一份简短周报。只发更正后的周报正文，不生成文件。 原文：内部试用…'
  const tab={...local,label:quote}
  assert.equal(tabTitle(tab),'核对草稿 · 样品 12 套，每套 80…')
  assert.equal(tabTitle({...tab,label:weekly}),'周报 · 内部试用…')
  assert.equal(tabTitle({...tab,customLabel:'业务周报'}),'业务周报')
  assert.equal(tabTitle({...tab,customLabel:weekly}),weekly)
  assert.equal(tabTitle({...tab,label:'请自行输入。 原文：保留内容'}),'请自行输入。 原文：保留内容')
  assert.equal(chatRows([tab],'核对草稿')[0],tab)
  assert.equal(chatRows([tab],'/协作')[0],tab)
  assert.equal(chatRows([{...tab,customLabel:'标题'}],'/协作').length,0)
  const recents=[{sessionId:'1',title:weekly},{sessionId:'2',title:quote}]
  assert.equal(recentRows([],recents,'周报 ·')[0].title,'周报 · 内部试用…')
  assert.equal(recents[0].title,weekly)
  assert.equal(tab.label,quote)
})
test('Only the matching session can display a pending suggestion and real execution wins',async()=>{
  const {chatStatus}=await import('../src/shell.js')
  const plan={id:'in-list',label:'等你确认'}
  assert.equal(chatStatus(local,undefined,plan),'等你确认')
  assert.equal(chatStatus({...local,entityId:'other'},undefined,plan),undefined)
  assert.equal(chatStatus(local,'working',plan),'进行中')
  assert.equal(chatStatus(local,'blocked',plan),'需确认')
  assert.equal(chatStatus(local,undefined,null),undefined)
})
test('auto titles prioritize the request, not the native local path, and respect manual names', async()=>{
  const {tabTitle,recentRows}=await import('../src/shell.js')
  const title='材料费是多少？ @"/Users/test/Library/Application Supp…'
  assert.equal(tabTitle({...local,label:title}),'材料费是多少？')
  assert.equal(tabTitle({...local,label:'@"/Users/test/Library/Application Support/本地助…'}),'所选资料')
  assert.equal(tabTitle({...local,label:'@小周 会后反馈…'}),'@小周 会后反馈…')
  assert.equal(tabTitle({...local,label:'请看 @"/Users/test/one.txt" 的第二行'}),'请看 @"/Users/test/one.txt" 的第二行')
  assert.equal(tabTitle({...local,customLabel:title}),title)
  assert.equal(recentRows([],[{sessionId:'x',title}],'材料')[0].title,'材料费是多少？')
})
test('only ordinary local auto-naming removes pasted text paths before clipping',()=>{
  const {chatTitleSeed}=require('../src/chat-title.cjs')
  const record={provider:'studio-local',location:{executionHostId:'local'}}
  const link='@"/Users/test/Library/Application Support/Studio/agent-session-attachments/42234cd7-2011-4f22-8248-849bdef8eb83/orca-paste-1797657660637-4e6684ed-7f84-422f-9060-3a446cdfcd24.txt"'
  const goal='帮我计算年费用。'
  for(const input of [link+' '+goal,goal+' '+link,'@A.md @B.md '+goal,link+' '+link+' '+goal,'@"报价 A.xlsx" '+goal]){
    assert.equal(chatTitleSeed(record,input),goal)
    assert.equal(chatTitleSeed({...record,provider:'other'},input),input)
    assert.equal(chatTitleSeed({...record,location:{executionHostId:'remote'}},input),input)
  }
  assert.equal(chatTitleSeed(record,link),'粘贴的文本')
  assert.equal(chatTitleSeed(record,'给 team@example.org 写信'),'给 team@example.org 写信')
  assert.equal(chatTitleSeed(record,'@王先生 明天来吗？'),'@王先生 明天来吗？')
  assert.equal(chatTitleSeed(record,'帮我看看 @report.md 的说明。'),'帮我看看 @report.md 的说明。')
})
