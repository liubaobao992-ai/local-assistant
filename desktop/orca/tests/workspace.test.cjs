'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const api=import('../src/Workspace.js')

const root='/tmp/春日读书会'
const tree='repo::'+root
const text='材料/报名 规则.txt'
const editor={id:'editor-id',contentType:'editor',entityId:'file-id',executionHostId:'local',
  worktreeId:tree,label:'报名 规则.txt'}
const file={id:'file-id',worktreeId:tree,filePath:root+'/'+text,relativePath:text,isDirty:false,
  mode:'edit',lastKnownDiskSignature:{kind:'file'},
  operationProvenance:{generation:{route:{executionHostId:'local',runtimeEnvironmentId:null}}}}
const chat={id:'chat-a',entityId:'session-a',executionHostId:'local',agentSessionAgent:'studio-local',
  contentType:'agent-session',worktreeId:tree,label:'新对话'}
const project={repoId:'repo',path:root,displayName:'main',displayNameMode:'automatic',branch:'refs/heads/main',isMainWorktree:true}
const state=(extra={})=>({
  activeView:'terminal',activeWorkspaceExecutionHostId:'local',activeWorktreeId:tree,activeWorkspaceKey:'worktree:'+tree,
  openFiles:[file],unifiedTabsByWorktree:{[tree]:[editor,chat]},getActiveTab:()=>chat,
  repos:[{id:'repo',kind:'git',displayName:'春日读书会'}],getKnownWorktreeById:()=>project,...extra
})

test('The first location shows a human project name, separate from its branch and retained overrides',async()=>{
  const {folderLabel,projectLabel,projectBranch}=await api
  assert.equal(folderLabel('~',root),'个人目录')
  assert.equal(projectLabel(state(),tree),'春日读书会')
  assert.equal(projectBranch(state(),tree),'main')
  const fixed=state({getKnownWorktreeById:()=>({...project,displayName:'校对',displayNameMode:'fixed'})})
  assert.equal(projectLabel(fixed,tree),'春日读书会 · 校对')
  assert.equal(projectLabel(state({getKnownWorktreeById:()=>null}),tree),'')
  assert.equal(projectBranch(state({getKnownWorktreeById:()=>({...project,branch:'refs/tags/v2'})}),tree),'')
})
test('Starter tools follow the active local folder without inspecting user files or matching a translated nickname',async()=>{
  const {projectStartKind}=await api
  const folder={id:'repo',kind:'folder',displayName:'~'}
  const home=state({repos:[folder],getKnownWorktreeById:()=>({...project,displayName:'~'})})
  assert.equal(projectStartKind(home,tree),'home')
  assert.equal(projectStartKind(state({repos:[{...folder,displayName:'个人目录'}]}),tree),'folder')
  assert.equal(projectStartKind(state({repos:[{...folder,displayName:'书稿'}]}),tree),'folder')
  assert.equal(projectStartKind(state(),tree),'git')
  assert.equal(projectStartKind({...home,getKnownWorktreeById:()=>({...project,taskFolderRoot:true,taskFolderMembers:[{kind:'git'}]})},tree),'git')
  for(const change of [{activeWorktreeId:'other'},{activePendingCreationId:'draft'},{activeView:'settings'},
      {activeWorkspaceExecutionHostId:'remote'},{repos:[]},{getKnownWorktreeById:()=>null}])
    assert.equal(projectStartKind({...home,...change},tree),null)
  for(const virtual of ['person:main','folder:7'])assert.equal(projectStartKind({...home,activeWorktreeId:virtual},virtual),null)
})
test('Only the active collapsed draft caret follows a pane resize, leaving selections, composition and manual scrolling intact',async()=>{
  const {watchDraftCaret}=await api
  let resize,observed,closed=false,composing=false
  class ResizeObserver{
    constructor(fn){resize=fn}
    observe(el){observed=el}
    disconnect(){closed=true}
  }
  let bounds={top:174,bottom:196,height:22}
  const cursor={rangeCount:1,isCollapsed:true,focusNode:{},getRangeAt:()=>({getBoundingClientRect:()=>bounds})}
  const doc={defaultView:{ResizeObserver},getSelection:()=>cursor}
  const root={clientHeight:490,clientWidth:710,ownerDocument:doc}
  const field=doc.activeElement={matches:s=>s.includes('data-native-chat-prompt-editor'),
    closest:()=>root,contains:node=>node===cursor.focusNode,scrollTop:20,scrollHeight:310,clientHeight:60,
    getBoundingClientRect:()=>({top:100,bottom:160})}
  const stop=watchDraftCaret(root,()=>composing)
  assert.equal(observed,root)
  resize()
  assert.equal(field.scrollTop,20)
  root.clientWidth=410
  resize()
  assert.equal(field.scrollTop,60)
  field.scrollTop=100
  bounds={top:65,bottom:87,height:22}
  resize()
  assert.equal(field.scrollTop,100,'manual scroll without resize')
  const shrink=()=>{root.clientHeight-=10;resize()}
  composing=true;shrink()
  composing=false;cursor.isCollapsed=false;shrink()
  cursor.isCollapsed=true;doc.activeElement=null;shrink()
  doc.activeElement={...field,closest:()=>({})};shrink()
  assert.equal(doc.activeElement.scrollTop,100)
  doc.activeElement=field
  assert.equal(field.scrollTop,100)
  shrink()
  assert.equal(field.scrollTop,61)
  assert.equal(cursor.rangeCount,1)
  stop()
  assert(closed)
})
test('Page projections preserve duplicate labels, custom names, original order and status without leaking another project',async()=>{
  const {pageRows,pageCaption}=await api
  const tabs=[chat,{...chat,id:'foreign',worktreeId:'other'},{...chat,id:'chat-b',entityId:'session-b'},
    editor,{...chat,id:'custom',customLabel:'名称 手工'}, {...chat,id:'future',contentType:'future-type',label:'新页面'}]
  const states=new Map([['ongoing',{worktreeId:tree,tabId:'chat-b',state:'working'}],
    ['unrelated',{worktreeId:'other',tabId:chat.id,state:'blocked'}]])
  const rows=q=>pageRows(tabs,[{...file,isDirty:true}],tree,states,q)
  assert.deepEqual(rows().map(x=>x.caption),['新对话 1','新对话 2','报名 规则.txt','名称 手工','新页面'])
  assert.equal(rows('对话 ２')[0].id,'chat-b')
  assert.equal(rows('进行中')[0].id,'chat-b')
  assert.equal(rows('未保存')[0].id,editor.id)
  assert.equal(rows('名称手工')[0].id,'custom')
  assert.equal(rows('需确认').length,0)
  assert.equal(pageCaption({...chat,label:'新任务'}),'新任务')
  assert.equal(pageCaption({...chat,label:''}),'新对话')
  assert.equal(pageCaption({...chat,customLabel:'新任务'}),'新任务')
  assert.equal(pageCaption({...chat,contentType:'browser',label:'New Tab'}),'新标签')
  assert.equal(pageCaption({...chat,contentType:'terminal',label:'Terminal 1'}),'春日读书会')
  assert.equal(pageCaption({...chat,contentType:'terminal',label:'Terminal 1',customLabel:'查日志'}),'查日志')
})
test('Command search covers nontechnical intents as well as familiar terms',async()=>{
  const {matchesQuery,projectCommands,pageDestinations}=await api
  const find=q=>[...projectCommands,...pageDestinations].filter(row=>matchesQuery(q,...row.slice(2))).map(r=>r[0])
  for(const [q,key] of [['找文件','files'],['找文字','search'],['git 提交','changes'],['浏览器','browser'],
    ['定时','automations'],['配对','mobile'],['聊天记录','history'],['助手 文件夹','directory'],
    ['控制台','terminal'],['ｐｌｕｇｉｎｓ','plugins'],['协作','new']])assert.ok(find(q).includes(key),q)
  assert.deepEqual(find('一段不存在的命令'),[])
})
test('Switching to an open tab requires the original worktree, host and a live tab',async()=>{
  const {selectPage}=await api
  const calls=[]
  const choose=(args,id=chat.id)=>selectPage(state({activateTab:(...a)=>calls.push(a),...args}),tree,'local',id)
  for(const change of [{activeWorktreeId:'different'},{activeWorkspaceExecutionHostId:'ssh:r'},
    {activeView:'settings'},{activePendingCreationId:'new'},{unifiedTabsByWorktree:{}},
    {unifiedTabsByWorktree:{[tree]:[{...chat,worktreeId:'different'}]}}])assert.equal(choose(change),false)
  assert.equal(choose({},'missing'),false)
  assert.equal(choose({},editor.id),true)
  assert.deepEqual(calls,[[editor.id,{worktreeId:tree}]])
})
test('A saved text file can be referenced without loading its bytes. Dirty, moved, external and remote files are rejected',async()=>{
  const {projectReference,currentFileForQuestion}=await api
  const call=(changes={},globals={})=>projectReference(state({openFiles:[{...file,...changes}],...globals}),tree,editor.id)
  assert.equal(call(),text)
  assert.equal(currentFileForQuestion(state({getActiveTab:()=>editor})),text)
  assert.equal(currentFileForQuestion(state({getActiveTab:()=>editor,openFiles:[{...file,isDirty:true}]})),false)
  assert.equal(currentFileForQuestion(state()),null)
  for(const changes of [{isDirty:true},{isUntitled:true},{id:'other'},{filePath:'/tmp/another.txt'},
    {worktreeId:'other'},{lastKnownDiskSignature:null},{mode:'diff'},{externalSshTargetId:'agent'},
    {runtimeEnvironmentId:'remote'},{terminalArtifactGrantId:'artifact'},{operationProvenance:null},
    {operationProvenance:{generation:{route:{executionHostId:'ssh:lab'}}}}])assert.equal(call(changes),null)
  for(const relativePath of ['../other.txt','a/../../name.txt','/abs.txt','a//file.txt','./item.txt',
    'bad\rname.txt','a"b.txt','photo.png','binary.exe','a\\b.md','\u202e.txt','.env','a:part.dat']){
      assert.equal(call({relativePath,filePath:root+'/'+relativePath}),null,relativePath)
  }
  for(const globals of [{activeView:'tasks'},{activeWorktreeId:'other'},{activeWorkspaceKey:'person:other'},
    {activeWorkspaceExecutionHostId:'ssh:r'},{unifiedTabsByWorktree:{[tree]:[chat]}}])assert.equal(call({},globals),null)
})
test('The reference handoff cannot target a reused session, a different assistant or a switched pane',async()=>{
  const {exactNewChat}=await api
  const valid=(change={},previous=[editor])=>exactNewChat(state({getActiveTab:()=>({...chat,...change})}),tree,chat.id,previous)
  assert.equal(valid(),true)
  for(const change of [{id:'other'},{worktreeId:'other'},{entityId:''},{executionHostId:'ssh:r'},
    {agentSessionAgent:'elsewhere'},{contentType:'terminal'}])assert.equal(valid(change),false)
  assert.equal(valid({},[chat]),false)
  assert.equal(valid({},[{...chat,id:'a-different-tab'}]),false)
  assert.equal(valid({},[{...chat,entityId:'new-id'}]),false)
})
test('Folder panels offer source control only for versioned roots and folders with git members',async()=>{
  const {supportsChanges,inspectorKey,showInspector}=await api
  const calls=[]
  const plain=state({repos:[{id:'repo',kind:'folder'}],setRightSidebarOpen:value=>calls.push(value),
    setRightSidebarTab:(tab,options)=>calls.push([tab,options]),showRightSidebarSearch:()=>calls.push('query'),
    showRightSidebarFiles:()=>calls.push('tree')})
  assert.ok(!supportsChanges(plain))
  assert.ok(supportsChanges(state()))
  assert.ok(!supportsChanges(state({activeWorktreeId:'folder:77'})))
  assert.ok(supportsChanges({...plain,getKnownWorktreeById:()=>({...project,taskFolderRoot:true,taskFolderMembers:[{kind:'git'}]})}))
  showInspector(plain,'changes')
  assert.deepEqual(calls,[])
  const opened={...plain,rightSidebarOpen:true,rightSidebarTab:'explorer',rightSidebarExplorerView:'files'}
  assert.equal(inspectorKey(opened,true),'search')
  assert.equal(inspectorKey(opened,false),'files')
  showInspector(opened,'search',true,true)
  showInspector(plain,'files',false)
  showInspector(plain,'search',false)
  showInspector(plain,'vault')
  assert.deepEqual(calls,[false,'tree','query',['vault',{focusVaultSearch:true}],true])
})
