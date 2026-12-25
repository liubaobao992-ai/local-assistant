// The workbench is a projection. Do not persist another project, tab or file list.
// A pane can shrink without a keyboard event. Scroll only its focused editor,
// never the transcript, and leave the browser's selection and IME untouched.
export function watchDraftCaret(root,composing){
  const doc=root.ownerDocument
  const Observer=doc.defaultView?.ResizeObserver
  if(!Observer)return ()=>{}
  let width=root.clientWidth,height=root.clientHeight
  const observer=new Observer(()=>{
    const changed=width!==root.clientWidth||height>root.clientHeight
    width=root.clientWidth
    height=root.clientHeight
    if(!changed||!width||!height||composing())return
    const field=doc.activeElement
    if(!field?.matches('[data-native-chat-prompt-editor="true"]')||
       field.closest('[data-native-chat-root]')!==root||field.scrollHeight<=field.clientHeight)return
    const selection=doc.getSelection()
    if(!selection?.isCollapsed||!selection.rangeCount||!field.contains(selection.focusNode))return
    let caret=selection.getRangeAt(0).getBoundingClientRect()
    if(!caret.height&&selection.focusNode.matches?.('p:empty,p:has(>br:only-child)'))
      caret=selection.focusNode.getBoundingClientRect()
    if(!caret.height)return
    const view=field.getBoundingClientRect()
    if(caret.bottom>view.bottom)field.scrollTop+=caret.bottom-view.bottom+4
    else if(caret.top<view.top)field.scrollTop-=view.top-caret.top+4
  })
  observer.observe(root)
  return ()=>observer.disconnect()
}
export function folderLabel(label,path){
  const value=label?.trim()||path?.split('/').filter(Boolean).at(-1)
  return value==='~'?'个人目录':value||'当前项目'
}
export function projectLabel(state,id){
  if(!id)return ''
  const w=state.getKnownWorktreeById(id)
  if(!w)return ''
  const repo=state.repos?.find(r=>r.id===w.repoId)
  const location=folderLabel(w.displayName,w.path)
  const name=repo?.displayName?.trim()
  if(!name||name==='~'||location===name)return location
  if(w.isMainWorktree&&w.displayNameMode!=='fixed')return name
  if(repo.kind==='git')return name+' · '+location
  return location
}
export function projectBranch(state,id){
  const work=id&&state.getKnownWorktreeById(id)
  return work?.isMainWorktree&&work.branch?.startsWith('refs/heads/')?work.branch.slice(11):''
}
const kinds={
  'agent-session':['chat','对话','问答 聊天 助手 会话 chat'],
  editor:['file','文件','文稿 编辑 内容 file'],
  terminal:['terminal','终端','命令行 控制台 shell'],
  browser:['globe','网页','浏览器 页面 web'],
  'conflict-review':['change','冲突处理','合并 冲突 merge'],
  'check-details':['list','检查','状态 checks'],
  'git-graph':['change','提交历史','git 版本'],
  'pull-request':['change','合并请求','拉取请求 git pr'],
  simulator:['mobile','模拟器','模拟器 simulator'],
  room:['chat','群聊','小组 群组 群聊 group'],
  diff:['change','对比','差异 更改 版本 diff']
}
const generic=['tabs','页面','标签页']
export function pageCaption(tab){
  const title=tab.customLabel?.trim()||tab.label?.trim()
  if(!tab.customLabel?.trim()){
    if(tab.contentType==='agent-session'&&tab.agentSessionAgent==='studio-local'&&
      (!title||title==='本地助手 Chat'))return '新对话'
    if(tab.contentType==='browser'&&(!title||title==='New Tab'))return '新标签'
    if(tab.contentType==='terminal'&&/^Terminal \d+$/i.test(title)){
      const root=tab.worktreeId?.split('::').at(-1)
      const folder=root?.startsWith('/')&&root.split('/').filter(Boolean).at(-1)
      return folder||title.replace(/^Terminal/i,'终端')
    }
  }
  return title||(kinds[tab.contentType]||generic)[1]
}

const normalize=value=>value.toString().normalize('NFKC').toLowerCase().replace(/[\s·/・－—_-]+/g,'')
export function matchesQuery(query,...parts){
  const haystack=normalize(parts.filter(Boolean).join(' '))
  return query.trim().split(/\s+/).every(token=>haystack.includes(normalize(token)))
}

export function liveLabel(state){
  switch(state){
    case 'working':return '进行中'
    case 'blocked':return '需确认'
    case 'waiting':return '待回复'
  }
}

export function pageRows(tabs,files,worktree,states,query=''){
  const rows=[],names=new Map(),dirty=new Set()
  for(const file of files||[])if(file.worktreeId===worktree&&file.isDirty)dirty.add(file.id)
  const progress=new Map()
  for(const row of states?.values?.()||[]){
    if(row.worktreeId===worktree&&row.state!=='done')progress.set(row.tabId,row.state)
  }
  for(const tab of tabs||[]){
    if(!worktree||tab.worktreeId!==worktree||!tab.id)continue
    const title=pageCaption(tab)
    const [icon,kind,tags]=kinds[tab.contentType]||generic
    const status=liveLabel(progress.get(tab.id))||
      (tab.contentType==='editor'&&dirty.has(tab.entityId)?'未保存':'')
    const key=kind+' '+title
    const sequence=(names.get(key)||0)+1
    names.set(key,sequence)
    rows.push({id:tab.id,key,title,icon,kind,status,tags,sequence})
  }
  return rows.flatMap(({key,sequence,tags,...item})=>{
    const suffix=names.get(key)>1?' '+sequence:''
    const caption=item.title+suffix
    if(!matchesQuery(query,caption,item.kind,item.status,tags))return []
    return [{...item,caption}]
  })
}

export const pageDestinations=[
  ['tasks','list','项目任务','跟进外部项目的议题和合并请求','任务管理 看板 待办 issue jira linear'],
  ['automations','clock','自动化','安排定时或重复执行的任务','提醒 自动 定时 计划 schedule'],
  ['artifacts','file','共享成果','管理已上传的内容和分享链接','制品 产物 artifacts 结果'],
  ['skills','book','技能','管理助手能用的操作方法','skills 指令 能力'],
  ['plugins','plugin','插件','查看已安装的插件和扩展','plugins 扩展'],
  ['mobile','mobile','移动设备','查看手机连接与配对选项','手机 配对 ipad iphone 安卓 远程 移动端']
]
export const projectCommands=[
  ['directory','folders','项目与助手','切换项目、添加文件夹或管理专属助手','打开 选择 目录 工作区 聊天 机器人 群组 添加项目 克隆 git 信任 远程 仓库'],
  ['new','chat','新建对话','在当前项目打开一段本机对话','任务 咨询 提问 分工 协作 聊天 助手'],
  ['files','folder','项目文件','浏览目录，打开或编辑文件','找文件 打开文件 找资料 文件树 资源管理器 文件夹 资料 explorer 查看 文档'],
  ['search','search','搜索内容','在当前项目的文件里查找文字','搜索文件 找文字 搜索文字 搜全文 全文 检索 查询 关键字 查找内容'],
  ['history','history','对话记录','找回当前项目里最近的本机对话','查历史 历史记录 以前的对话 聊天记录 会话历史 找对话 找回会话'],
  ['changes','change','版本更改','查看代码差异与提交选项','git 暂存 提交 历史 修改 版本控制 比较 对比 diff'],
  ['terminal','terminal','新建终端','打开命令行，等待你输入命令','terminal 控制台 脚本 shell 运行'],
  ['browser','globe','新建网页','在工作区打开浏览器标签页','浏览器 上网 网址 web 页面']
]

export function currentScope(state,id,host){
  return !!id&&state.activeView==='terminal'&&!state.activePendingCreationId&&
    state.activeWorktreeId===id&&state.activeWorkspaceExecutionHostId===host
}
export function selectPage(state,id,host,tabId){
  if(!currentScope(state,id,host))return false
  const tab=state.unifiedTabsByWorktree[id]?.find(t=>t.id===tabId&&t.worktreeId===id)
  if(!tab)return false
  state.activateTab(tab.id,{worktreeId:id})
  return true
}
// The explorer keeps the search field inside the files view. Query drafts
// and a committed search can both be empty while that field is expanded.
export function inspectorKey(state,expanded=false){
  if(!state.rightSidebarOpen)return ''
  const tab=state.rightSidebarTab
  if(tab==='explorer')return expanded||state.rightSidebarExplorerView==='search'?'search':'files'
  if(tab==='source-control')return 'changes'
  if(tab==='vault')return 'vault'
  return ''
}
// Pick starting actions from the existing project record. Never scan the user's disk.
export function projectStartKind(state,id){
  if(!currentScope(state,id,'local')||id.startsWith('folder:')||id.startsWith('person:'))return null
  const w=state.getKnownWorktreeById(id)
  const repo=w&&state.repos?.find(r=>r.id===w.repoId)
  if(!repo)return null
  if(supportsChanges(state))return 'git'
  return repo.displayName==='~'&&w.displayName==='~'?'home':'folder'
}
export function supportsChanges(state){
  const id=state.activeWorktreeId
  if(!id||id.startsWith('folder:'))return false
  const w=state.getKnownWorktreeById(id)
  if(!w)return false
  const repo=state.repos?.find(r=>r.id===w.repoId)
  return !!repo&&(repo.kind!=='folder'||!!(w.taskFolderRoot&&w.taskFolderMembers?.some(m=>m.kind==='git')))
}
export function showInspector(state,key,toggle,expanded=false){
  if(toggle&&key===inspectorKey(state,expanded))return state.setRightSidebarOpen(false)
  if(key==='files')return state.showRightSidebarFiles()
  if(key==='search')return state.showRightSidebarSearch()
  if(key==='vault'){
    state.setRightSidebarTab('vault',{focusVaultSearch:true})
    state.setRightSidebarOpen(true)
  }
  if(key==='changes'&&supportsChanges(state)){
    state.setRightSidebarTab('source-control')
    state.setRightSidebarOpen(true)
  }
}

// Only reference a saved local project file from the originating editor.
// The existing attachment path still resolves symlinks, checks the project
// boundary and asks for permission at send time. No file I/O here.
const textFile=/\.(?:txt|md|mdx|markdown|csv|tsv|jsonl?|ya?ml|toml|html?|css|jsx?|tsx?|[mc]js|py|rs|go|java|c|cpp|h|swift|xml|log|sh|sql)$/i
function localEditorFile(state,tree,tabId){
  if(!tree||!tabId||!currentScope(state,tree,'local')||state.activeWorkspaceKey?.startsWith('person:'))return null
  const tab=state.unifiedTabsByWorktree[tree]?.find(t=>t.id===tabId&&t.worktreeId===tree)
  if(tree.startsWith('folder:')||tree.startsWith('person:')||tab?.contentType!=='editor'||tab.executionHostId!=='local')return null
  const f=state.openFiles.find(file=>file.worktreeId===tree&&file.id===tab.entityId)
  if(!f||f.mode!=='edit'||f.isUntitled||f.runtimeEnvironmentId||
      f.externalSshTargetId||f.terminalArtifactGrantId||!f.lastKnownDiskSignature)return null
  const route=f.operationProvenance?.generation?.route
  if(route?.executionHostId!=='local'||route.runtimeEnvironmentId)return null
  const path=f.relativePath
  const root=state.getKnownWorktreeById(tree)?.path
  if(!root?.startsWith('/')||root==='/'||!path||!textFile.test(path)||f.filePath!==root+'/'+path||
      /[\\":\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(path)||
      path.split('/').some(part=>!part||part==='..'||part==='.'||part.trim()!==part))return null
  return f
}
export function projectReference(state,tree,tabId){
  const file=localEditorFile(state,tree,tabId)
  return file&&!file.isDirty?file.relativePath:null
}
// A short reason replaces the action while the saved document is out of date.
export function currentFileForQuestion(state){
  const tree=state.activeWorktreeId
  const tab=tree&&state.getActiveTab(tree)
  if(tab?.contentType!=='editor')return null
  const file=localEditorFile(state,tree,tab.id)
  return !file?null:file.isDirty?false:file.relativePath
}
export function exactNewChat(state,tree,tabId,previous){
  if(!tabId||!currentScope(state,tree,'local'))return false
  const tab=state.getActiveTab(tree)
  return tab?.id===tabId&&tab.worktreeId===tree&&tab.contentType==='agent-session'&&
    tab.agentSessionAgent==='studio-local'&&tab.executionHostId==='local'&&!!tab.entityId&&
    !previous.some(old=>old.id===tab.id||old.entityId===tab.entityId)
}
