import {pageRows,projectLabel,projectBranch,pageDestinations,projectCommands,currentScope,selectPage,
  inspectorKey,showInspector,matchesQuery,supportsChanges,projectReference,currentFileForQuestion,exactNewChat} from './Workspace.js'
import {syncUiThemeDom,createThemeWidgets} from './Theme.jsx'

const pages=Object.fromEntries(pageDestinations.map(item=>[item[0],item[2]]))
const revealEvent='orca-scroll-to-current-workspace-reveal-request'
const listEvent='studio-workspace-list'
const locateEvent='studio-open-directory'
const related={
  tasks:['项目任务','先选择来源和项目，再查看议题与合并请求。','连接任务来源','integrations'],
  automations:['自动化','把重复工作设为定时任务，在「运行」里看结果。','自动化设置','automations'],
  skills:['技能','查看助手可用的方法，或从分享链接安装。','技能分享设置','share-skills'],
  plugins:['插件','按用途浏览扩展，切到「已安装」管理现有插件。','插件设置','plugins'],
  artifacts:['共享成果','管理已上传的成果和分享链接。','成果设置','artifacts'],
  mobile:['移动设备','连接手机，远程查看桌面任务。','连接设置','mobile'],
  settings:['设置','用搜索框找选项，也可以直接打开常用设置。','快捷键','shortcuts'],
  activity:['活动','查看工作动态和需要你确认的请求。','通知设置','notifications']
}
const rowTargets=['files','search','changes','vault']
const recordsEvent='studio-project-records'
const vaultEntry=['vault','history','助手会话索引','按工作区、项目或全部范围搜索已索引的会话','其他助手 历史记录 AI vault 会话查询']
const referenceCommand=['reference','chat','用这份文件提问','把当前文件引用到新对话，由你写好问题后发送','分析文档 带入文件 引用附件']
const lookupCommand=['lookup','search','查原文','用关键词找到当前文件中的原文和行号，无需等待模型','查看出处 证据 原句 原话 查找日期 数字']
const fileAction=key=>key==='reference'||key==='lookup'
const searchSelector='[data-right-sidebar-open] [data-explorer-search-toggle]'
const searching=()=>document.querySelector(searchSelector)?.getAttribute('aria-expanded')==='true'
const compact=()=>window.matchMedia('(max-width:920px)').matches
function subscribeToSearch(update){
  const panel=document.querySelector('[data-right-sidebar-open]')
  if(!panel)return ()=>{}
  let previous=searching()
  const observer=new MutationObserver(()=>{
    const next=searching()
    if(previous!==next){previous=next;update()}
  })
  observer.observe(panel,{attributes:true,attributeFilter:['aria-expanded'],childList:true,subtree:true})
  return ()=>observer.disconnect()
}
const galleryEntry=['find','search','查找项目或助手','按名称搜索工作区、助手和浏览器标签页','切换 快速跳转 命令面板 搜索对话 历史']
const botsEntry=['bots','chat','专属助手设置','启用或隐藏助手，管理已有的助手','机器人 聊天 助手恢复 显示助手 隐藏助手 我的助手 bot']
const newBotEntry=['newbot','chat','新建助手（Bot）','打开「项目与助手」并新建本机机器人助手','新建机器人 新建bot 创建机器人 创建助手 多bot agent 助手']
const prefsEntry=['settings','prefs','完整设置','外观、快捷键、模型服务和权限','偏好设置 主题 字体 键盘 本机 连接 配置']
function commands({changes,pathToAsk}){
  return [...(pathToAsk?[referenceCommand,lookupCommand]:[]),...projectCommands.slice(1).filter(([key])=>key!=='changes'||changes)]
}
const pageActions=new Set(Object.keys(pages))
const globalPages=new Set([...pageActions,'bots','newbot','settings'])

// A single source of truth for the open rows and the command palette. Project
// operations are checked again at dispatch, after any page or focus handoff.
export function createProjectDesk(React,useStore,tools,nav){
  function BrandMark(){
    return <span className="pw-brand-badge" aria-hidden="true">
      <svg className="pw-brand-mark" viewBox="0 0 36 36" width="20" height="20" aria-hidden="true">
        <path fill="#9bd0ff" d="M3 7a3 3 0 0 1 3-3h16l-6 6H9v15l-6 6z"/>
        <path fill="#fff" d="M33 29a3 3 0 0 1-3 3H13l6-6h8V11l6-6z"/>
        <path fill="#fff" d="m10 18 3.5-3.5 3.3 3.3L29 5.6l3.5 3.5-15.7 15.7Z"/>
      </svg>
    </span>
  }
  const {useState,useMemo,useRef,useEffect,useLayoutEffect}=React
  const {ThemeQuickButton}=createThemeWidgets(React,useStore)
  const {Glyph,useShellState,startChat,setMode,canFocus,localProject,chatRows,
    workspaceOf,reveal,recentRows,timeLabel}=tools
  const {AddProjectMenu}=nav||{}
  const state=()=>useStore.getState()
  function useContext(){
    const tree=useStore(s=>s.activeWorktreeId)
    const host=useStore(s=>s.activeWorkspaceExecutionHostId)
    const view=useStore(s=>s.activeView)
    const tabs=useStore(s=>tree?s.unifiedTabsByWorktree[tree]:null)
    const project=useStore(s=>projectLabel(s,tree))
    const branch=useStore(s=>projectBranch(s,tree))
    const path=useStore(s=>tree?s.getKnownWorktreeById(tree)?.path:null)
    const {allowed}=useShellState()
    const changes=useStore(s=>allowed&&supportsChanges(s))
    const pathToAsk=useStore(s=>allowed?currentFileForQuestion(s):null)
    const scope=useStore(s=>s.activeWorkspaceKey)
    const valid=()=>currentScope(state(),tree,host)&&state().activeWorkspaceKey===scope
    return {tree,host,view,tabs,project,branch,path,scope,allowed,valid,changes,pathToAsk}
  }
  function useRows(ctx,search){
    const {tree,tabs}=ctx
    const current=useStore(s=>tree?s.getActiveTab(tree)?.id:null)
    const files=useStore(s=>s.openFiles)
    const progress=useStore(s=>s.agentStatusByPaneKey)
    const rows=useMemo(()=>pageRows(tabs,files,tree,progress,search),[tabs,files,tree,progress,search])
    return {current,rows}
  }
  function useCommands(ctx){
    const {tree,host,valid,view,allowed}=ctx
    const [busy,setBusy]=useState('')
    const pending=useRef(false)
    const [error,setError]=useState('')
    useEffect(()=>{setError('')},[tree,host,view])
    const select=tab=>{
      if(!valid()||!selectPage(state(),tree,host,tab)){
        setError('这个页面已关闭或移到了别处，请从列表重新选择。')
        return
      }
      setError('')
    }
    function openList(){
      const next=state()
      if(compact()&&next.rightSidebarOpen)next.setRightSidebarOpen(false)
      requested=next.activeWorktreeId
      next.setSidebarBody('workspaces')
      next.setSidebarOpen(true)
      window.dispatchEvent(new Event(listEvent))
    }
    async function run(key,toggle=false){
      if(pending.current||view!==state().activeView)return
      setError('')
      if(pageActions.has(key)){nav.open(key);return}
      if(key==='settings'){state().openSettingsPage();return}
      if(key==='bots'){
        if(view!=='settings')state().openSettingsPage()
        state().openSettingsTarget({pane:'bots',repoId:null})
        return
      }
      if(key==='newbot'){
        nav.leave(()=>{
          nav.restore(useStore)
          const next=state()
          if(compact()&&next.rightSidebarOpen)next.setRightSidebarOpen(false)
          if(next.sidebarBody==='agents')next.setSidebarBody('workspaces')
          next.setSidebarOpen(true)
          const clickLabel=(root,label)=>root&&Array.from(root.querySelectorAll('button,[role="tab"]'))
            .find(b=>(b.getAttribute('aria-label')||b.textContent||'').trim()===label)
          setTimeout(()=>{
            clickLabel(document,'项目与助手')?.click()
            setTimeout(()=>{
              const shell=document.querySelector('[data-sidebar-content-shell]')||document
              clickLabel(shell,'新建助手')?.click()
            },90)
          },70)
        })
        return
      }
      if(key==='workbench'||key==='directory'||key==='find'){
        nav.leave(()=>{
          nav.restore(useStore)
          if(key==='workbench'&&state().sidebarBody==='agents')state().setSidebarBody('workspaces')
          if(key==='directory')openList()
          if(key==='find')state().openModal('worktree-palette')
        })
        return
      }
      if(!allowed||!valid()||!localProject(state()))return
      if(key==='history'){
        window.dispatchEvent(new CustomEvent(recordsEvent,{detail:{tree,host}}))
        return
      }
      if(rowTargets.includes(key)){
        // Going back to Files collapses the native search field too. Its
        // toggle owns both the pending query and the expanded state.
        if(key==='files'&&state().rightSidebarOpen&&state().rightSidebarTab==='explorer'&&searching()){
          document.querySelector(searchSelector)?.click()
          return
        }
        showInspector(state(),key,toggle,searching())
        return
      }
      const now=state()
      const group=now.activeGroupIdByWorktree[tree]
      pending.current=true
      setBusy(key)
      try{
        if(fileAction(key)){
          const fileTabId=now.getActiveTab(tree)?.id
          const path=projectReference(now,tree,fileTabId)
          if(!path||path!==ctx.pathToAsk)throw Error()
          const before=now.unifiedTabsByWorktree[tree]||[]
          const {surface}=await startChat(now,tree)
          if(surface?.kind!=='local-chat')throw Error()
          const {tabId}=surface
          for(let i=0;i<42;i++){
            await new Promise(resolve=>setTimeout(resolve,i?75:20))
            const live=state()
            if(!valid()||!canFocus(live)||!exactNewChat(live,tree,tabId,before)||
              !document.querySelector('[data-project-desk]'))return
            if(projectReference(live,tree,fileTabId)!==path)throw Error()
            const sessionId=live.getActiveTab(tree).entityId
            if(!window.dispatchEvent(new CustomEvent('studio-project-reference',{cancelable:true,
              detail:{tree,tabId,sessionId,fileTabId,path,lookup:key==='lookup'}})))return
          }
          throw Error()
        }else if(key==='new'||key==='daily'){
          const existing=key==='daily'&&chatRows(now.unifiedTabsByWorktree[tree],'')[0]
          if(!existing)await startChat(now,tree)
          else if(!canFocus(now))select(existing.id)
          if(key==='daily'&&valid()&&canFocus(state()))setMode(true)
        }else if(key==='terminal'||key==='browser'){
          if(!group)throw Error()
          if(key==='terminal')await now.openNewTerminalTabInActiveWorkspace(group)
          else await now.openNewBrowserTabInActiveWorkspace(group)
        }
      }catch{
        if(valid())setError(fileAction(key)?'未带入文件。可以在对话输入框里用 @ 选择这份文件。':key==='terminal'?'终端暂未打开，请从标签栏的加号重试。':
          key==='browser'?'浏览器暂不可用，请检查当前项目的浏览器设置。':'未能打开对话，请检查本机助手并重试。')
      }finally{pending.current=false;setBusy('')}
    }
    return {busy,run,select,openList,error,clear:()=>setError('')}
  }
  function FileActions({ctx,actions,band=false}){
    const {pathToAsk:path}=ctx
    const {run,busy}=actions
    const style=band?'pw-file-ask':'pw-reference'
    if(path===false)return <span className={style+' pw-unsaved'} role="status" title="请先保存，再查原文或提问">
      {band?'请先保存':'保存后可用这份文件提问或查原文'}</span>
    if(!path)return null
    return <div className="pw-file-actions" role="group" aria-label="使用当前文件">
      <button type="button" className={style} disabled={!!busy}
        title={'在新对话中引用「'+path+'」，不会自动发送'} aria-label="用这份文件提问" onClick={()=>run('reference')}>
        {!band&&<Glyph name="chat"/>}{busy==='reference'?'带入中…':band?'用文件提问':'用这份文件提问'}</button>
      <button type="button" className="pw-lookup" disabled={!!busy}
        title={'在「'+path+'」中按关键词找原文和行号。确认读取后在本机查找，无需等待模型。'}
        onClick={()=>run('lookup')}>{!band&&<Glyph name="search"/>}{busy==='lookup'?'带入中…':'查原文'}</button>
    </div>
  }
  function Way(){
    const view=useStore(s=>s.activeView)
    if(!Object.hasOwn(related,view))return null
    const [label,description,action,pane]=related[view]
    const go=()=>{
      const now=state()
      if(now.activeView!==view)return
      if(view!=='settings')now.openSettingsPage()
      state().openSettingsTarget({pane,repoId:null})
    }
    return <div className="pw-way" aria-label={label}>
      <strong>{label}</strong>
      <span title={description}>{description}</span>
      <button type="button" onClick={go}>{action}<Glyph name="forward"/></button>
    </div>
  }
  function RowIcon({row}){
    return <span className="pw-glyph" title={row.kind}><Glyph name={row.icon}/></span>
  }
  function Finder({ctx,actions,section,close}){
    const [category,setCategory]=useState(section)
    const records=category==='history'
    const all=category==='all'
    const [history,setHistory]=useState(null)
    const [fetchId,setFetchId]=useState(0)
    const [opening,setOpening]=useState('')
    const [problem,setProblem]=useState('')
    const ticket=useRef(0)
    const {tree,tabs,scope}=ctx
    const workspaceId=records&&tree&&ctx.allowed?workspaceOf(scope,tree):null
    useEffect(()=>{
      if(!workspaceId)return
      const job=++ticket.current
      setHistory(null)
      setProblem('')
      const valid=()=>ticket.current===job&&ctx.valid()
      window.studio.chat(null,'history',{workspaceId}).then(result=>{
        if(valid())setHistory({...result,workspaceId,error:!result?.profileKey})
      }).catch(()=>{if(valid())setHistory({workspaceId,error:true})})
      return ()=>{ticket.current++}
    },[workspaceId,fetchId])
    async function reopen(sessionId){
      if(!ctx.valid()||!workspaceId||history?.workspaceId!==workspaceId||!history?.profileKey||opening)return
      const job=++ticket.current
      const valid=()=>ticket.current===job&&ctx.valid()&&node.current?.open
      setProblem('');setOpening(sessionId)
      try{
        const check=await window.studio.chat(null,'history',{workspaceId,sessionId,profileKey:history.profileKey})
        if(!valid())return
        if(check.profileKey!==history.profileKey||check.sessions[0]?.sessionId!==sessionId)throw Error()
        const existing=chatRows(state().unifiedTabsByWorktree[tree],'').find(t=>t.entityId===sessionId)
        if(existing)actions.select(existing.id)
        else if(!await reveal({structuredSession:{workspaceId,sessionId},agent:'studio-local',executionHostId:'local'},
          undefined,{kind:'local'}))throw Error()
        if(valid())close()
      }catch{
        if(valid())setProblem('未能打开这段对话，记录可能已有变化。请刷新后重试。')
      }finally{if(ticket.current===job)setOpening('')}
    }
    const node=useRef(null),input=useRef(null)
    const [query,setQuery]=useState('')
    const {rows}=useRows(ctx,query)
    const {allowed,view}=ctx
    const matches=(list)=>list.filter(item=>matchesQuery(query,...item.slice(2)))
    const recent=records&&history?.workspaceId===workspaceId?recentRows(tabs,history?.sessions,query):[]
    const groups=allowed?[['all','全部'],['pages','已打开'],['history','对话记录'],['tools','工作区功能']]:[]
    const entries=[
      ...(allowed?[projectCommands[0],galleryEntry,...commands(ctx),vaultEntry]:[projectCommands[0],galleryEntry]),
      ...pageDestinations,newBotEntry,botsEntry,...(view==='settings'?[]:[prefsEntry])
    ]
    const results=records||category==='pages'?[]:matches(all?entries:entries.filter(([key])=>globalPages.has(key)))
    function changeGroup(key,retainQuery=false){
      setCategory(key)
      setOpening('')
      setProblem('')
      if(!retainQuery)setQuery('')
      node.current.querySelector('.pw-results').scrollTop=0
      input.current.focus()
    }
    useLayoutEffect(()=>{
      const dialog=node.current
      const last=document.activeElement
      dialog.showModal()
      input.current.focus()
      return ()=>{
        dialog.close()
        if(last?.isConnected)last.focus({preventScroll:true})
      }
    },[])
    function choose(key,isPage){
      if(!isPage&&key==='history'){changeGroup('history');return}
      node.current.close()
      close()
      if(isPage)actions.select(key)
      else actions.run(key)
    }
    function keys(e){
      if(e.nativeEvent.isComposing||e.keyCode===229)return
      if(e.key==='Escape'&&query){
        e.preventDefault();e.stopPropagation();setQuery('');input.current.focus()
        return
      }
      if(!['ArrowDown','ArrowUp','Enter'].includes(e.key)||opening)return
      const items=[input.current,...node.current.querySelectorAll('[data-pick]')]
      const i=items.indexOf(e.target)
      if(i<0)return
      if(e.key==='Enter'&&i!==0)return
      e.preventDefault()
      e.stopPropagation()
      if(e.key==='Enter'){
        if(items.length===2||(query.trim()&&items.length>=2))items[1].click()
        else items[1]?.focus()
      }else items[(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length]?.focus()
    }
    const local=records?new Set(chatRows(tabs,'').map(t=>t.id)):null
    const listed=local?rows.filter(row=>local.has(row.id)):rows
    const visible=allowed&&(records||category==='pages'||all&&query.trim())&&listed.length>0
    const empty=!visible&&!recent.length&&!results.length&&!problem
    const widen=!all&&!!query.trim()
    return <dialog ref={node} className="pw-find" aria-label="查找工作区功能" data-query={query.trim()?true:undefined} data-paints-over-native-views=""
      onCancel={close} onKeyDown={keys} onClick={e=>{if(e.target===node.current)close()}}>
      <div className="pw-find-inner">
        <div className="pw-find-title">
          <Glyph name="search"/>
          <input autoComplete="off" ref={input} type="text" aria-label="按用途、功能或页面名称查找"
            placeholder={records?'按标题查找对话':category==='pages'?'查找已打开的页面':allowed&&all?'输入用途、功能或已打开的页面':'查找工作区功能'} value={query}
            onChange={e=>{setQuery(e.target.value);node.current.querySelector('.pw-results').scrollTop=0}}/>
          <button type="button" onClick={close} aria-label="关闭查找"><Glyph name="close"/></button>
        </div>
        {!!groups.length&&<div className="pw-filters" role="group" aria-label="查找范围">
          {groups.map(([key,label])=><button key={key} aria-pressed={category===key} type="button"
            disabled={!!opening} onClick={()=>changeGroup(key)}>{label}</button>)}
        </div>}
        <div className="pw-results scrollbar-sleek" aria-busy={!!opening||records&&!history}>
          {records&&<div className="pw-record-heading">
            <span title={ctx.project}>{ctx.project}</span>
            <button type="button" aria-label="刷新对话记录" title="刷新对话记录" disabled={!!opening}
              onClick={()=>setFetchId(v=>v+1)}><Glyph name="refresh"/></button>
          </div>}
          {visible&&<><h3>{records?'已打开的对话':'当前项目 · 已打开'}</h3>{listed.map(row=>
            <button key={row.id} type="button" data-pick="page" disabled={!!opening} onClick={()=>choose(row.id,true)}>
              <RowIcon row={row}/><span><strong>{row.caption}</strong><small>{row.kind}{row.status&&' · '+row.status}</small></span>
            </button>)}</>}
          {records&&visible&&!problem&&!history?.error&&history?.sessions?.length===0&&!query.trim()&&
            <p className="pw-no-match" role="status">发出第一条消息后，关闭标签也能在这里找回对话。</p>}
          {records&&recent.length>0&&<><h3>最近的对话</h3>{recent.map(row=>
            <button type="button" key={row.sessionId} data-pick="recent" disabled={!!opening}
              title={row.title} onClick={()=>reopen(row.sessionId)}>
              <Glyph name="history"/><span>{row.title}</span>
              <small>{opening===row.sessionId?'正在打开…':timeLabel(row.updatedAt)}</small>
            </button>)}</>}
          {records&&(problem||!history||history.error)?
            <p className="pw-no-match" role="status">{problem||(!history?'正在查看最近的对话…':'暂时无法读取记录，请刷新后重试。')}</p>:
          empty&&<div className="pw-no-match" role="status">
            {query.trim()?'没找到匹配项。':records?'这个项目还没有本机对话。':'这里暂时没有打开的页面。'}
            <button type="button" onClick={()=>changeGroup('all',widen)}>{widen?'在全部中查找':'查看全部'}</button></div>}
          {records&&<button type="button" className="pw-index-link" disabled={!!opening}
            onClick={()=>choose('vault')}>搜索其他助手的会话索引<Glyph name="forward"/></button>}
          {results.map(([key,icon,title,description],index)=>{
            const global=globalPages.has(key)
            return <React.Fragment key={key}>
              {(index===0||global&&!globalPages.has(results[index-1][0]))&&
              <h3>{global?'工作区页面':'项目与工具'}</h3>}
              <button type="button" data-pick={key} onClick={()=>choose(key)}>
                <Glyph name={icon}/><span><strong>{title}</strong><small>{description}</small></span>
                {global&&view===key?<small>当前</small>:<Glyph name="forward"/>}
              </button>
            </React.Fragment>
          })}
        </div>
      </div>
    </dialog>
  }

  function Message({actions}){
    if(fileAction(actions.busy))return <div className="pw-problem" role="status">正在把文件引用带到新对话…</div>
    if(!actions.error)return null
    return <div className="pw-problem" role="alert">
      <span>{actions.error}</span><button type="button" aria-label="关闭提示" onClick={actions.clear}><Glyph name="close"/></button>
    </div>
  }
  function Band({children,fullScreen}){
    const ctx=useContext()
    const {allowed,tabs,view}=ctx
    const actions=useCommands(ctx)
    const [finding,setFinding]=useState(false)
    const sideRail=useStore(s=>s.settings?.appRailAutoHide===true)
    const right=useStore(s=>s.rightSidebarOpen)
    const hasChat=useMemo(()=>chatRows(tabs,'').length>0,[tabs])
    const back=view!=='terminal'
    useLayoutEffect(()=>{setFinding(false)},[view,ctx.tree,ctx.host,ctx.scope,allowed])
    function returnFromPanel(e){
      if(!right||!compact()||view!=='terminal'||e.target.closest('[data-app-rail-hide-handle]'))return
      const target=e.target.closest('[data-app-rail-item]')?.dataset.appRailItem
      if(!['workspaces','activity','revealCurrent'].includes(target))return
      state().setRightSidebarOpen(false)
      if(target==='workspaces'){
        e.preventDefault()
        e.stopPropagation()
        state().setSidebarOpen(true)
        state().setSidebarBody('workspaces')
      }
    }
    useLayoutEffect(()=>{
      if(!allowed)return
      const locate=e=>{
        if(e.defaultPrevented||!ctx.valid()||!e.detail?.sessionId||
          state().getActiveTab(ctx.tree)?.entityId!==e.detail.sessionId)return
        e.preventDefault()
        actions.openList()
        requestAnimationFrame(()=>{
          if(ctx.valid())document.querySelector('.pw-library:not([inert]) .pw-add')?.focus({preventScroll:true})
        })
      }
      window.addEventListener(locateEvent,locate)
      return ()=>window.removeEventListener(locateEvent,locate)
    },[allowed,ctx.tree,ctx.host,ctx.scope])
    useEffect(()=>{
      const open=e=>{
        if(allowed&&ctx.valid()&&ctx.tree===e.detail?.tree&&ctx.host===e.detail.host)setFinding('history')
      }
      window.addEventListener(recordsEvent,open)
      return ()=>window.removeEventListener(recordsEvent,open)
    },[allowed,ctx.tree,ctx.host,ctx.scope])
    useEffect(()=>{
      const shortcut=e=>{
        if(e.defaultPrevented||e.isComposing||e.keyCode===229)return
        if((e.metaKey||e.ctrlKey)&&!e.shiftKey&&!e.altKey&&e.key.toLowerCase()==='k'){
          if(document.querySelector('dialog[open],.tb-root,[data-onboarding-overlay]'))return
          e.preventDefault();e.stopPropagation();setFinding('all')
        }
      }
      window.addEventListener('keydown',shortcut,true)
      return ()=>window.removeEventListener('keydown',shortcut,true)
    },[])
    useLayoutEffect(()=>{syncUiThemeDom()},[])
    const verb=back?'返回项目':hasChat?'回到日常对话':'新建本机对话'
    return <header className="pw-band" data-full={fullScreen||undefined} aria-label="本地助手工作区">
      {allowed||back?
        <button type="button" className="pw-brand studio-back-chat" disabled={!!actions.busy}
          title={back?'回到工作区，保留已打开的项目':hasChat?'回到日常对话，保留项目和标签页':'打开一段新的本机对话'}
          aria-label={verb} onClick={()=>actions.run(back?'workbench':'daily')}>
          <BrandMark/>
          <span>{actions.busy?'正在打开…':back?'返回项目':hasChat?'日常对话':'新建对话'}</span>
        </button>:
        <div className="pw-brand"><BrandMark/><span>本地助手</span></div>}
      <div className="pw-deck" onClickCapture={returnFromPanel} data-fly={sideRail&&!!children||undefined}>{children}</div>
      {(sideRail||!children)&&<strong className="pw-page">{pages[view]||({settings:'设置',activity:'活动',space:'空间管理'})[view]||'工作区'}</strong>}
      {sideRail&&!!children&&<button type="button" className="pw-dock"
        title="将导航固定在窗口顶部" onClick={()=>state().updateSettings({appRailAutoHide:false})}>
        <Glyph name="collapse"/><span>固定导航</span>
      </button>}
      <div className="pw-band-actions">
        <button className="tb-workspace-home" type="button" aria-label="所有任务" title="所有任务 ⇧⌘0"
          onClick={()=>window.dispatchEvent(new Event('studio-open-board'))}><Glyph name="list"/><span>所有任务</span></button>
        <FileActions ctx={ctx} actions={actions} band/>
        {right&&view==='terminal'&&<button type="button" className="pw-hide-inspector" title="收起右侧面板" aria-label="收起右侧面板" onClick={()=>state().setRightSidebarOpen(false)}><Glyph name="collapse"/><span>收起面板</span></button>}
        {!children&&view!=='settings'&&<button type="button" className="pw-standalone-settings"
          onClick={()=>actions.run('settings')}><Glyph name="prefs"/>设置</button>}
        <ThemeQuickButton className="pw-band-theme" placement="bottom"/>
        <button className="pw-find-button" type="button" title="按用途查找功能或已打开的页面 (⌘K)"
          aria-label="查找功能" aria-keyshortcuts="Meta+K" aria-haspopup="dialog" onClick={()=>setFinding('all')}>
          <Glyph name="search"/><span>查找功能</span><kbd className="pw-find-kbd" aria-hidden="true">⌘K</kbd>
        </button>
      </div>
      <Message actions={actions}/>
      {finding&&<Finder section={finding} ctx={ctx} actions={actions} close={()=>setFinding(false)}/>}
    </header>
  }
  function ProjectMenu({ctx}){
    if(!AddProjectMenu)return null
    return <AddProjectMenu side="bottom" align="start" onOpenEntryRequest={entryRequest=>{
      if(ctx.valid())state().openModal('add-repo',{entryRequest})
    }}>
      <button type="button" className="pw-add" title="选择文件夹、新建项目或克隆仓库">
        <Glyph name="folderPlus"/><span>添加项目</span>
      </button>
    </AddProjectMenu>
  }
  function OpenItems({ctx,actions}){
    const [search,setSearch]=useState('')
    const [filter,setFilter]=useState(false)
    const finder=useRef(null),toggle=useRef(null)
    const {current,rows}=useRows(ctx,search)
    const list=useRef(null)
    function clear(){
      setSearch('')
      setFilter(false)
      toggle.current?.focus({preventScroll:true})
    }
    useLayoutEffect(()=>{
      if(filter)finder.current?.focus()
    },[filter])
    useLayoutEffect(()=>{
      const node=list.current
      if(!node||filter)return
      // The project name and commands should stay put when a tab opens.
      // Short windows have a single, manually scrollable sidebar instead.
      const reveal=()=>{
        if(node.clientHeight>0&&node.scrollHeight>node.clientHeight){
          node.querySelector('[aria-current]')?.scrollIntoView({block:'nearest',container:'nearest'})
        }
      }
      reveal()
      if(typeof ResizeObserver==='undefined')return
      const observer=new ResizeObserver(reveal)
      observer.observe(node)
      return ()=>observer.disconnect()
    },[current,filter,rows.length])
    return <section className="pw-open" aria-label="已打开的页面">
      <div className="pw-open-title">
        <h3>已打开 <span>{rows.length}</span></h3>
        <button type="button" ref={toggle} aria-expanded={filter} title="筛选已打开的页面" aria-label="筛选已打开的页面"
          onClick={()=>filter?clear():setFilter(true)}><Glyph name={filter?'close':'search'}/></button>
      </div>
      {filter&&<input type="text" autoComplete="off" ref={finder} aria-label="筛选页面" placeholder="名称或类型"
        value={search} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>{
          if(e.nativeEvent.isComposing||e.keyCode===229)return
          if(e.key==='Escape'){e.preventDefault();e.stopPropagation();clear()}
          if(e.key==='Enter'&&rows.length){e.preventDefault();e.stopPropagation();actions.select(rows[0].id);clear()}
        }}/>}
      <div className="pw-open-list" ref={list}>
        {rows.map(row=><button type="button" key={row.id} data-pw-page={row.id}
          aria-current={current===row.id?'page':undefined}
          title={row.kind+' · '+row.caption} aria-label={[row.kind,row.caption,row.status].filter(Boolean).join('，')}
          onClick={()=>actions.select(row.id)}>
          <RowIcon row={row}/><span className="pw-caption">{row.caption}</span>
          {row.status&&<small>{row.status}</small>}
        </button>)}
        {!rows.length&&(search?<p role="status">没有匹配的页面。<button type="button" onClick={clear}>重置筛选</button></p>:
          <p>打开文件或新建对话后，可以在这里切换。</p>)}
      </div>
    </section>
  }
  const idle=()=>()=>{}
  function Project({ctx}){
    const actions=useCommands(ctx)
    const panel=useStore(s=>inspectorKey(s))
    const expanded=React.useSyncExternalStore(panel==='files'?subscribeToSearch:idle,searching)
    const active=panel==='files'&&expanded?'search':panel
    const {run,busy}=actions
    return <div className="pw-content scrollbar-sleek">
      <div className="pw-current">
        <h2 title={ctx.project}>{ctx.project}</h2>
        {ctx.branch&&<span className="pw-branch" title={ctx.branch}>分支　<bdi>{ctx.branch}</bdi></span>}
        {ctx.path&&<textarea className="pw-location" aria-label="项目完整路径" title="选中后可复制项目路径"
          value={ctx.path} rows={1} dir="ltr" readOnly spellCheck={false}/>}
      </div>
      <button className="pw-new" type="button" aria-label="在当前项目新建对话"
        disabled={!!busy} onClick={()=>run('new')}><Glyph name="plus"/>{busy==='new'?'正在打开…':'新建对话'}</button>
      <FileActions ctx={ctx} actions={actions}/>
      <Message actions={actions}/>
      <nav className="pw-commands" aria-label="当前项目工具">
        {commands(ctx).filter(([key])=>key!=='new'&&!fileAction(key)).map(([key,icon,title,tip])=>
          <button type="button" key={key} data-command={key} title={tip}
            aria-pressed={rowTargets.includes(key)?active===key:undefined}
            aria-haspopup={key==='history'?'dialog':undefined}
            disabled={!!busy} onClick={()=>run(key,true)}>
            <Glyph name={icon}/><span>{busy===key?'正在打开…':title}</span>
            <Glyph name={active===key?'close':rowTargets.includes(key)||key==='history'?'forward':'plus'}/>
          </button>)}
      </nav>
      <OpenItems ctx={ctx} actions={actions}/>
    </div>
  }
  // The original project list stays mounted, including pending dialogs and
  // virtual scroll anchors. Its own drag and board logic still owns each row.
  function Index({children}){
    const ctx=useContext()
    const activity=useStore(s=>s.sidebarBody==='agents')
    const [shown,setShown]=useState(()=>requested===ctx.tree&&!!ctx.tree)
    const [forTree,setTree]=useState(ctx.tree)
    const local=useStore(s=>!s.settings?.activeRuntimeEnvironmentId?.trim())
    const canBrowse=ctx.allowed&&!activity
    const list=!canBrowse||shown&&ctx.tree===forTree
    function change(toDirectory){
      requested=toDirectory?state().activeWorktreeId:null
      setTree(requested)
      setShown(toDirectory)
    }
    useLayoutEffect(()=>{
      if(ctx.tree!==forTree)change(requested===ctx.tree&&!!ctx.tree)
    },[ctx.tree])
    useLayoutEffect(()=>{
      const reveal=e=>{
        if(e.type===revealEvent&&e.detail?.highlight===false)return
        change(true)
      }
      window.addEventListener(revealEvent,reveal,true)
      window.addEventListener(listEvent,reveal)
      return ()=>{
        window.removeEventListener(revealEvent,reveal,true)
        window.removeEventListener(listEvent,reveal)
      }
    },[])
    const nodes=children?.type===React.Fragment?children.props.children:children
    const [tree,...footer]=React.Children.toArray(nodes)
    return <>
      {canBrowse&&<div className="pw-switch" role="group" aria-label="项目导航">
        <button type="button" data-area="current" aria-pressed={!list} onClick={()=>change(false)}>当前项目</button>
        <button type="button" data-area="directory" aria-pressed={list} onClick={()=>change(true)}>项目与助手</button>
      </div>}
      <div className="pw-stage" data-list={list||undefined}>
        {canBrowse&&!list&&<Project ctx={ctx} key={ctx.tree}/>}
        <div key="tree" className="pw-library" aria-hidden={list?undefined:true} inert={list?undefined:true}>
          {canBrowse&&<div className="pw-manage">
            <button type="button" className="pw-go" title="搜索并切换项目或助手" onClick={()=>state().openModal('worktree-palette')}>
              <Glyph name="search"/>查找
            </button>
            <ProjectMenu ctx={ctx}/>
          </div>}
          {canBrowse&&local&&<p className="pw-drop-tip">也可以把文件夹拖到这里。</p>}
          {tree}
        </div>
      </div>
      {footer}
    </>
  }
  let requested=null
  function showProject(){
    const now=state()
    if(!canFocus(now))return
    requested=null
    if(now.sidebarBody==='agents')now.setSidebarBody('workspaces')
    setMode(false)
  }
  return {Band,Index,Way,showProject}
}
