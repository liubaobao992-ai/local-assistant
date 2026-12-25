import {createTaskBoard} from './TaskWindow.jsx'
import {projectLabel,liveLabel} from './Workspace.js'
import {activityRows,createActivity} from './Activity.jsx'
import {createProjectDesk} from './ProjectDesk.jsx'
import {sceneTitle} from './SceneText.js'
import {syncUiThemeDom,createThemeWidgets} from './Theme.jsx'
export {createFolderScope} from './FolderScope.jsx'
// A projection of this project's tabs and recent chats. Orca remains the only owner
// of sessions, worktree selection, permissions, tab lifecycle and resizing.
export function chatStatus(tab,state,plan){
  return liveLabel(state)||
    (plan&&tab.entityId===plan.id?plan.label:undefined)
}
const modeKey='studio.sidebar.v1'
const modeEvent='studio-sidebar-mode'
const railCollapsedKey='studio.rail.collapsed'
function subscribeMode(fn){
  window.addEventListener(modeEvent,fn)
  window.addEventListener('storage',fn)
  return ()=>{window.removeEventListener(modeEvent,fn);window.removeEventListener('storage',fn)}
}
function getMode(){return window.localStorage.getItem(modeKey)!=='workspace'}
function setMode(chat){
  window.localStorage.setItem(modeKey,chat?'chat':'workspace')
  window.dispatchEvent(new Event(modeEvent))
}
export function localProject(s){
  return s.activeView==='terminal'&&!!s.activeWorktreeId&&!s.activePendingCreationId&&
    !s.activeWorkspaceKey?.startsWith('person:')&&!s.activeWorktreeId.startsWith('person:')&&
    s.activeWorkspaceExecutionHostId==='local'
}
export function canFocus(s){
  if(!localProject(s))return false
  const tab=s.getActiveTab(s.activeWorktreeId)
  return tab?.contentType==='agent-session'&&tab.agentSessionAgent==='studio-local'&&
    tab.executionHostId==='local'
}
const icons={
  folders:'M3 6h6l2 2h10v11H3zM4 3h6l2 2h8',
  folderPlus:'M3 6h6l2 2h10v11H3zM9 14h6m-3-3v6',
  file:'M6 3h8l4 4v14H6ZM14 3v5h4M9 12h6M9 16h4',
  terminal:'M3 5h18v14H3zM7 9l3 3-3 3m6 0h4',
  change:'M6 4a2 2 0 1 0 .1 0ZM6 16a2 2 0 1 0 .1 0ZM18 4a2 2 0 1 0 .1 0ZM6 8v8m12-8v1q0 4-6 4t-6 3',
  globe:'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0m0 0h18M12 3c-5 5-5 13 0 18 5-5 5-13 0-18Z',
  clock:'M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0m9-5v5l3 2',
  book:'M5 3h14v17H7a2 2 0 0 1-2-2Zm0 15q0-2 2-2h12M9 7h6',
  plugin:'M4 4h6v2a2 2 0 1 0 4 0V4h6v6h-2a2 2 0 1 0 0 4h2v6h-6v-2a2 2 0 1 0-4 0v2H4Z',
  mobile:'M7 2h10a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1ZM10 18h4',
  plus:'M5 12h14M12 5v14',
  collapse:'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM9 4v16',
  drafts:'M4 4h16v16H4zM4 13h5l1 2h4l1-2h5M9 9h6',
  gallery:'M3 3h8v8H3zM14 3h7v5h-7zM3 14h8v7H3zM14 11h7v10h-7z',
  journal:'M6 4h14v16H6zM3 8h5M3 12h5M3 16h5M11 8h6M11 12h4',
  resume:'M4 12a8 8 0 1 1 2.3 5.7M4 6v6h6m2-5v5l3 2',
  list:'M10 6h11M10 12h11M10 18h11M2 6l1.8 1.8L7 4m-5 8 1.8 1.8L7 10M3 18h2',
  edit:'M4 20l4-1L20 7l-4-4L4 15l-1 5h1ZM13 6l4 4M11 20h9',
  refresh:'M4 12a8 8 0 0 1 13-6l3 3M20 4v5h-5M20 12a8 8 0 0 1-13 6l-3-3m0 5v-5h5',
  progress:'M4 4h6v6H4zM14 14h6v6h-6zM10 7h7v7',
  guide:'M12 6Q7 3 3 5v14q4-2 9 1 5-3 9-1V5q-4-2-9 1v14',
  new:'M14 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 4l4 4m-11 7 1-4 8-8a1.4 1.4 0 0 1 2 0l1 1a1.4 1.4 0 0 1 0 2l-8 8z',
  search:'M18 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5',
  folder:'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM3 10h18',
  chat:'M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 3v-4q-1 0-1-2V6a2 2 0 0 1 2-2Z',
  history:'M3 11a9 9 0 1 1 2 7M3 5v6h6m3-5v6l4 2',
  close:'m6 6 12 12m0-12L6 18',
  prefs:'M3 6h3m4 0h11M3 18h11m4 0h3M6 4h4v4H6zM14 16h4v4h-4zM3 12h18',
  forward:'m9 6 6 6-6 6',
  left:'m15 6-6 6 6 6',
  tabs:'M3 5h18v14H3zM3 10h18M9 5v5M15 5v5'
}

export function tabTitle(tab){
  if(tab.customLabel?.trim())return tab.customLabel.trim()
  const label=(tab.label||'').trim()
  return label==='本地助手 Chat'||label==='新任务'||label==='新对话'||!label?'未命名对话':sceneTitle(label)
}
export function chatRows(tabs,query){
  const filter=query.trim().toLowerCase()
  return (tabs||[]).filter(t=>t.contentType==='agent-session'&&t.executionHostId==='local'&&
      t.agentSessionAgent==='studio-local'&&
      (tabTitle(t).toLowerCase().includes(filter)||!t.customLabel&&t.label?.toLowerCase().includes(filter)))
    .sort((a,b)=>(b.lastFocusedAt||b.createdAt||0)-(a.lastFocusedAt||a.createdAt||0))
}

export function recentRows(tabs,items,query){
  const seen=new Set((tabs||[]).map(t=>t.entityId))
  const filter=query.trim().toLocaleLowerCase()
  return (items||[]).flatMap(item=>{
    if(!item.sessionId||seen.has(item.sessionId)||!item.title)return []
    const title=item.customLabel?.trim()||sceneTitle(item.title)
    if(!title.toLocaleLowerCase().includes(filter)&&(item.customLabel||!item.title.toLocaleLowerCase().includes(filter)))return []
    seen.add(item.sessionId)
    return [title===item.title?item:{...item,title}]
  })
}
function timeLabel(ts){
  const when=new Date(ts)
  if(!Number.isFinite(when.getTime()))return ''
  const today=when.toDateString()===new Date().toDateString()
  return today?when.toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}):
    when.toLocaleDateString('zh-CN',{month:'numeric',day:'numeric'})
}
export function dedicatedHome(worktree,bots,tabs){
  if(!worktree?.startsWith('folder:'))return false
  // A Home tab can be restored a moment before the agent catalog arrives.
  return bots.some(b=>b.hostId==='local'&&b.folderWorkspaceId&&'folder:'+b.folderWorkspaceId===worktree)||
    !!tabs?.some(t=>t.contentType==='agent-session'&&t.isPinned&&t.label==='Home')
}
export function createStudioShell(React,useStore,launch,workspaceOf,reveal,useBots,nav){
  const {useState,useRef,useMemo,useEffect,useLayoutEffect}=React
  const {ThemeQuickButton}=createThemeWidgets(React,useStore)
  const scope=s=>canFocus(s)?workspaceOf(s.activeWorkspaceKey,s.activeWorktreeId):null
  async function startChat(state,w){
    const result=await launch({requestId:crypto.randomUUID(),requestedSurface:'chat',selectedExecutionHostId:'local',
      agent:'studio-local',worktreeId:w,groupId:state.activeGroupIdByWorktree[w]})
    if(!result||result.refused)throw Error()
    return result
  }
  function useShellState(){
    const project=useStore(localProject)
    const w=useStore(s=>project?s.activeWorktreeId:null)
    const bots=useBots(!!w?.startsWith('folder:'))
    const dedicated=useStore(s=>dedicatedHome(w,bots,s.unifiedTabsByWorktree[w]))
    const active=useStore(canFocus)
    const chat=React.useSyncExternalStore(subscribeMode,getMode)
    return {allowed:project&&!dedicated,focus:active&&chat&&!dedicated}
  }
  function useMode(){
    return useShellState().focus
  }
  function Glyph({name}){
    return <svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={icons[name]}/></svg>
  }
  const Activity=createActivity(React,{Glyph,timeLabel})
  function OpenChats(){
    const w=useStore(s=>s.activeWorktreeId)
    const workspaceId=useStore(scope)
    const tabs=useStore(s=>s.unifiedTabsByWorktree[w])
    const current=useStore(s=>s.getActiveTab(w)?.id)
    const name=useStore(s=>projectLabel(s,w))
    const path=useStore(s=>s.getKnownWorktreeById(w)?.path)
    const [query,setQuery]=useState('')
    const [launching,setLaunching]=useState(false)
    const [problem,setProblem]=useState('')
    const [history,setHistory]=useState(null)
    const [opening,setOpening]=useState(null)
    const [resume,setResume]=useState(false)
    const [summary,setSummary]=useState(null)
    const [loading,setLoading]=useState(false)
    const [version,setVersion]=useState(0)
    const [plan,setPlan]=useState(null)
    const drawer=useRef(null),recall=useRef(null)
    const [browsing,setBrowsing]=useState(false)
    const [collapsed,setCollapsed]=useState(()=>{
      try{return window.localStorage.getItem(railCollapsedKey)==='1'}catch{return false}
    })
    const drawerId=React.useId()
    const rawBots=useBots?useBots(true):[]
    const localBots=useMemo(()=>(Array.isArray(rawBots)?rawBots:[]).filter(b=>b?.hostId==='local'&&!b.paused),[rawBots])
    function toggleCollapsed(){
      setCollapsed(prev=>{
        const next=!prev
        try{window.localStorage.setItem(railCollapsedKey,next?'1':'0')}catch{}
        return next
      })
    }
    function triggerNewBot(){
      if(!window.dispatchEvent(new CustomEvent('studio-create-bot',{cancelable:true})))return
      showProject()
      requestAnimationFrame(()=>{
        document.querySelector('.pw-switch [data-area="directory"]')?.click()
        requestAnimationFrame(()=>document.querySelector('[data-sidebar-header-actions] button[aria-label="新建助手"]')?.click())
      })
    }
    function triggerCrew(){
      if(!window.dispatchEvent(new CustomEvent('studio-open-crew',{cancelable:true})))return
      openDesk('tools')
    }
    function openBotSeat(bot){
      if(bot?.folderWorkspaceId){
        const state=useStore.getState()
        const target='folder:'+bot.folderWorkspaceId
        if(typeof state.activateWorktree==='function'){state.activateWorktree(target);return}
        if(typeof state.setActiveWorktreeId==='function'){state.setActiveWorktreeId(target);return}
      }
      triggerCrew()
    }
    useLayoutEffect(()=>{syncUiThemeDom()},[])
    function hideHistory(){
      if(drawer.current?.matches(':popover-open'))drawer.current.hidePopover()
    }
    function toggleHistory(){
      if(drawer.current.matches(':popover-open')){hideHistory();return}
      setProblem('')
      drawer.current.showPopover()
      drawer.current.querySelector('input')?.focus({preventScroll:true})
    }
    useEffect(()=>{
      const change=({detail})=>{
        if(!detail?.id)return
        setPlan(previous=>detail.label?detail:previous?.id===detail.id?null:previous)
      }
      window.addEventListener('studio-plan-state',change)
      window.dispatchEvent(new Event('studio-check-plan'))
      return ()=>window.removeEventListener('studio-plan-state',change)
    },[workspaceId])
    const request=useRef(0)
    const rows=useMemo(()=>chatRows(tabs,query),[tabs,query])
    const recent=useMemo(()=>recentRows(tabs,history?.workspaceId===workspaceId?history?.sessions:[],query),[tabs,history,workspaceId,query])
    // The status store can reuse the same backing rows across transactions.
    const activity=useStore(s=>s.agentStatusByPaneKey)
    const status=useMemo(()=>{
      const statuses={}
      for(const row of activity?.values?.()||[]){
        if(row.worktreeId===w&&row.state!=='done')statuses[row.tabId]=row.state
      }
      return statuses
    },[activity,w])
    // Refresh on changes to tab membership or window focus, never on typing or streaming.
    const memberKey=(tabs||[]).map(t=>t.entityId).join('|')
    const highlights=useMemo(()=>activityRows(summary?.workspaceId===workspaceId?summary.sessions:[],tabs,status),[summary,workspaceId,tabs,status])
    useEffect(()=>{
      hideHistory()
      setQuery('');setProblem('');setHistory(null);setOpening(null);setResume(false);setSummary(null)
      return ()=>{request.current++}
    },[workspaceId])
    useEffect(()=>{
      if(!workspaceId||!window.studio)return
      let timer,sequence=0
      const schedule=(ms=250)=>{
        clearTimeout(timer)
        const revision=++sequence
        timer=setTimeout(async()=>{
          setLoading(true)
          let result
          try{result=await window.studio.chat(null,'activity',{workspaceId})}catch{}
          if(sequence!==revision||scope(useStore.getState())!==workspaceId)return
          setSummary({...result,workspaceId,error:!result?.profileKey})
          setLoading(false)
        },ms)
      }
      const changed=()=>schedule()
      schedule(resume?0:350)
      window.addEventListener('focus',changed)
      window.addEventListener('studio-activity-changed',changed)
      return ()=>{
        sequence++;clearTimeout(timer)
        window.removeEventListener('focus',changed)
        window.removeEventListener('studio-activity-changed',changed)
      }
    },[workspaceId,memberKey,version,resume])
    useEffect(()=>{
      if(!workspaceId||!window.studio)return
      let sequence=0
      const refresh=async()=>{
        const revision=++sequence
        try{
          const result=await window.studio.chat(null,'history',{workspaceId})
          if(revision===sequence&&scope(useStore.getState())===workspaceId)
            setHistory({...result,workspaceId,error:!result.profileKey})
        }catch{
          if(revision===sequence)setHistory({workspaceId,sessions:[],error:true})
        }
      }
      void refresh()
      window.addEventListener('focus',refresh)
      return ()=>{sequence++;window.removeEventListener('focus',refresh)}
    },[workspaceId,memberKey])
    async function reopen(sessionId){
      if(opening||!history?.profileKey||scope(useStore.getState())!==workspaceId)return
      const ticket=++request.current
      const valid=()=>ticket===request.current&&scope(useStore.getState())===workspaceId
      setOpening(sessionId);setProblem('')
      try{
        const check=await window.studio.chat(null,'history',{workspaceId,sessionId,profileKey:history.profileKey})
        if(!valid())return
        if(check.profileKey!==history.profileKey||check.sessions[0]?.sessionId!==sessionId){
          setHistory(null)
          throw Error()
        }
        if(!await reveal({structuredSession:{workspaceId,sessionId},agent:'studio-local',executionHostId:'local'},
          undefined,{kind:'local'}))throw Error()
        if(valid()){setQuery('');hideHistory()}
      }catch{
        if(valid())setProblem('未能打开这段对话，请检查当前项目和本机配置。')
      }finally{if(ticket===request.current)setOpening(null)}
    }
    async function newChat(){
      const state=useStore.getState()
      if(launching||!canFocus(state)||state.activeWorktreeId!==w)return
      request.current++;setOpening(null)
      setLaunching(true);setProblem('')
      try {
        await startChat(state,w)
        setQuery('')
      }catch{setProblem('未能新建对话。请在工作区检查模型服务。')}
      finally{setLaunching(false)}
    }
    function closeChat(tab){
      const state=useStore.getState()
      if(w!==state.activeWorktreeId||scope(state)!==workspaceId||status[tab.id])return
      // Keep pin checks, running-task guards and tab retirement in the native strip.
      const target=document.querySelector('[data-shell-top-strip] [data-tab-id="'+CSS.escape(tab.id)+'"] [data-tab-close-button]')
      if(!target||target.disabled){
        setProblem('请在完整工作区关闭这个标签页。')
        return
      }
      setProblem('')
      target.click()
    }
    function activate(id){
      const state=useStore.getState()
      if(scope(state)!==workspaceId||w!==state.activeWorktreeId||!state.unifiedTabsByWorktree[w]?.some(t=>t.id===id))return
      request.current++;setOpening(null);setProblem('')
      state.activateTab(id,{worktreeId:w})
      setQuery('');hideHistory()
    }
    function openSettings(){
      const state=useStore.getState()
      if(!window.dispatchEvent(new Event('studio-open-preferences',{cancelable:true})))return
      state.setSettingsSearchQuery('')
      state.openSettingsTarget({pane:'chat',repoId:null,hostScope:{kind:'local'},sectionId:'studio-maintenance'})
      state.openSettingsPage()
    }
    function dismiss(){
      request.current++;setOpening(null);setResume(false)
    }
    async function showWork(sessionId,key){
      if(opening||!sessionId||scope(useStore.getState())!==workspaceId)return
      const ticket=++request.current
      const valid=()=>ticket===request.current&&scope(useStore.getState())===workspaceId
      const page=key==='run'?'tasks':key
      const profileKey=summary?.profileKey
      setProblem('');setOpening(sessionId)
      try{
        if(!['notes','guide','gallery','tools'].includes(key)){
          if(!profileKey)throw Error()
          const checked=await window.studio.chat(null,'activity',{workspaceId,sessionId,profileKey})
          if(!valid())return
          const item=checked.sessions[0]
          if(checked.profileKey!==profileKey||item?.sessionId!==sessionId||!item[key]||
            (key==='run'&&item.run.status==='completed'))throw Error()
          const state=useStore.getState()
          const existing=chatRows(state.unifiedTabsByWorktree[w],'').find(t=>t.entityId===sessionId)
          if(existing)state.activateTab(existing.id,{worktreeId:w})
          else if(!await reveal({structuredSession:{workspaceId,sessionId},agent:'studio-local',executionHostId:'local'},
            undefined,{kind:'local'}))throw Error()
        }
        if(!valid())return
        setResume(false);setQuery('')
        // Wait for the exact editor to attach. No fallback to the next tab.
        for(let n=0;n<42;n++){
          await new Promise(resolve=>setTimeout(resolve,n?80:25))
          if(!valid())return
          if(useStore.getState().getActiveTab(w)?.entityId!==sessionId)continue
          if(!window.dispatchEvent(new CustomEvent('studio-open-desk',{cancelable:true,
            detail:{page,sessionId,profileKey}})))return
        }
        throw Error()
      }catch{
        if(valid()){
          setResume(false);setVersion(n=>n+1)
          setProblem('暂时无法打开这项内容，请在原对话中查看。')
        }
      }finally{if(ticket===request.current)setOpening(null)}
    }
    const openDesk=key=>showWork(useStore.getState().getActiveTab(w)?.entityId,key)
    const running=Object.values(status).filter(s=>s==='working').length
    const currentTab=tabs?.find(tab=>tab.id===current)
    const alert=Object.entries(status).some(([id,s])=>id!==current&&(s==='blocked'||s==='waiting'))||
      (['待补充','等你确认'].includes(plan?.label)&&plan?.id!==currentTab?.entityId)
    const inChat=!!currentTab&&(tabTitle(currentTab)!=='未命名对话'||plan?.id===currentTab.entityId||
      ['working','blocked','waiting'].includes(status[current]))
    const inbox=highlights.length
    const openPreview=useMemo(()=>chatRows(tabs,'').slice(0,4),[tabs])
    const recentPreview=useMemo(()=>openPreview.length>=4?[]:recentRows(tabs,history?.workspaceId===workspaceId?history?.sessions:[], '').slice(0,4-openPreview.length),[tabs,history,workspaceId,openPreview.length])
    return <><nav className="studio-sidebar" aria-label="任务导航" data-collapsed={collapsed||undefined}>
      <div className="folio-rail scrollbar-sleek">
        <div className="folio-brand-row">
          <button type="button" className="folio-brand tb-daily-home" title="所有任务 ⇧⌘0" aria-label="所有任务"
            onClick={()=>window.dispatchEvent(new Event('studio-open-board'))}>
            <span className="folio-brand-badge" aria-hidden="true">
              <svg className="folio-brand-mark" viewBox="0 0 36 36" width="24" height="24" aria-hidden="true">
                <path fill="#9bd0ff" d="M3 7a3 3 0 0 1 3-3h16l-6 6H9v15l-6 6z"/>
                <path fill="#fff" d="M33 29a3 3 0 0 1-3 3H13l6-6h8V11l6-6z"/>
                <path fill="#fff" d="m10 18 3.5-3.5 3.3 3.3L29 5.6l3.5 3.5-15.7 15.7Z"/>
              </svg>
            </span>
            <span className="folio-brand-copy">
              <strong>所有任务</strong>
              <kbd className="folio-brand-kbd" aria-hidden="true">⇧⌘0</kbd>
            </span>
          </button>
          <button type="button" className="folio-collapse-btn" aria-pressed={collapsed}
            aria-label={collapsed?'展开侧边栏':'收起侧边栏'}
            title={collapsed?'展开液态工作台侧栏':'折叠为灵动窄岛'}
            onClick={toggleCollapsed}>
            <Glyph name="collapse"/>
          </button>
        </div>
        <button className="studio-new" type="button" data-start={!inChat||undefined} onClick={newChat} disabled={launching} title="新建一段对话">
          <Glyph name="plus"/><span>新任务</span>
        </button>
        <span className="folio-rail-label" aria-hidden="true">工作台</span>
        <button className="studio-recall" ref={recall} type="button" onClick={toggleHistory}
          aria-current={inChat?'location':undefined}
          aria-expanded={browsing} aria-controls={drawerId} aria-haspopup="dialog" title="搜索对话或切换任务">
          <Glyph name="journal"/><span>对话</span>
          {(alert||running>0)&&<small data-attention={alert||undefined} aria-label={alert?'有对话待处理':running+' 项进行中'}>{alert?'!':running}</small>}
        </button>
        <button className="sa-resume" type="button" aria-haspopup="dialog" disabled={!!opening}
          title="继续草稿、待办和未完成的工作"
          onClick={()=>{setProblem('');setResume(true);setLoading(true)}}>
          <Glyph name="resume"/><span>接着做</span>
          {inbox>0&&<small aria-label={inbox+' 个未完成的对话'}>{inbox}</small>}
        </button>
        <div className="folio-quick-duo">
          <button type="button" data-desk="gallery" disabled={!!opening} aria-haspopup="dialog" onClick={()=>openDesk('gallery')} title="场景与文档模板">
            <Glyph name="gallery"/><span>模板</span>
          </button>
          <button type="button" data-desk="tools" disabled={!!opening} aria-haspopup="dialog" onClick={()=>openDesk('tools')} title="全部本机工具与配置">
            <Glyph name="list"/><span>工具</span>
          </button>
        </div>
        <div className="folio-live-zone scrollbar-sleek">
          {(openPreview.length>0||recentPreview.length>0)&&<div className="folio-live-section">
            <div className="folio-section-bar">
              <span>最近对话</span>
              <button type="button" className="folio-section-more" onClick={toggleHistory} title="搜索全部对话记录">全部</button>
            </div>
            <div className="folio-live-threads" role="group" aria-label="会话快捷切换">
              {openPreview.map(tab=>{
                const tTitle=tabTitle(tab)
                const tInfo=chatStatus(tab,status[tab.id],plan)
                return <button type="button" key={tab.id} className="folio-live-thread"
                  aria-current={tab.id===current?'true':undefined}
                  onClick={()=>activate(tab.id)} title={tTitle}>
                  <i className="folio-live-dot" data-state={status[tab.id]||(tab.id===current?'active':'idle')} aria-hidden="true"/>
                  <span>{tTitle}</span>
                  {tInfo&&<small data-state={status[tab.id]||'plan'}>{tInfo}</small>}
                </button>
              })}
              {recentPreview.map(row=><button type="button" key={row.sessionId}
                className="folio-live-thread folio-live-recent" disabled={!!opening}
                onClick={()=>reopen(row.sessionId)} title={row.title}>
                <i className="folio-live-dot" data-state="recent" aria-hidden="true"/>
                <span>{row.title}</span>
              </button>)}
            </div>
          </div>}
          <div className="folio-live-section">
            <div className="folio-section-bar">
              <span>多 Bot 席位</span>
              <button type="button" className="folio-section-more folio-newbot-btn" onClick={triggerNewBot} title="新建本地机器人助手">+ 新建</button>
            </div>
            <div className="folio-bot-seats" role="group" aria-label="多 Bot 快捷席位">
              <button type="button" className="folio-bot-seat" data-seat="crew" onClick={triggerCrew}
                title="查看或编排多 Bot 协作团队">
                <i className="folio-bot-orb" data-tone="0" aria-hidden="true">协</i>
                <span>主笔 · 复核组</span>
                <small>团队</small>
              </button>
              {localBots.slice(0,3).map((b,idx)=><button type="button" key={b.id||idx}
                className="folio-bot-seat" onClick={()=>openBotSeat(b)}
                title={(b.name||'助手')+(b.purpose?' · '+b.purpose:'')}>
                <i className="folio-bot-orb" data-tone={String((idx%3)+1)} aria-hidden="true">
                  {(b.name||'B').trim().slice(0,1)}
                </i>
                <span>{b.name||'本地助手'}</span>
                <small>就绪</small>
              </button>)}
              {localBots.length===0&&<button type="button" className="folio-bot-seat folio-bot-create"
                onClick={triggerNewBot} title="创建一个拥有独立角色指令的本机机器人">
                <i className="folio-bot-orb" data-tone="add" aria-hidden="true">+</i>
                <span>创建新机器人 Bot</span>
              </button>}
            </div>
          </div>
        </div>
        <div className="folio-flex"/>
        <span className="folio-rail-label" aria-hidden="true">外观与系统</span>
        <ThemeQuickButton className="folio-rail-theme" placement="side" compact={collapsed}/>
        <div className="folio-footer-row">
          <button type="button" data-desk="guide" aria-haspopup="dialog" disabled={!!opening} onClick={()=>openDesk('guide')} title="使用指南">
            <Glyph name="guide"/><span>指南</span>
          </button>
          <button type="button" onClick={openSettings} title="系统设置"><Glyph name="prefs"/><span>设置</span></button>
        </div>
        <button type="button" className="folio-expand" onClick={showProject} title="完整工作区 · 项目、文件、终端和自动化">
          <Glyph name="folder"/><span>工作区</span>
        </button>
      </div>
      {problem&&!browsing&&<button className="folio-problem" type="button" role="alert" onClick={()=>setProblem('')}><span>{problem}</span><span className="folio-problem-close" aria-hidden="true">关闭</span></button>}
      <div className="folio-history" popover="auto" ref={drawer} id={drawerId}
        role="dialog" aria-label="对话记录" onToggle={e=>setBrowsing(e.newState==='open')}
        onKeyDown={e=>{
          if(e.key==='Escape'&&!e.nativeEvent.isComposing&&!query){
            e.preventDefault();e.stopPropagation();hideHistory();recall.current?.focus()
          }
        }}>
        <div className="folio-history-title"><strong>对话记录</strong>
          <button type="button" aria-label="收起对话记录" onClick={()=>{hideHistory();recall.current?.focus()}}><Glyph name="close"/></button>
        </div>
        <div className="studio-sidebar-head">
        <label className="studio-filter"><Glyph name="search"/><input type="search"
          placeholder="搜索最近对话标题" aria-label="搜索最近对话标题" title="搜索本项目已打开的对话和最近 60 条可用记录" value={query}
          onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{
            if(e.nativeEvent.isComposing||e.keyCode===229)return
            if(e.key==='Enter'&&rows.length){e.preventDefault();activate(rows[0].id)}
            else if(e.key==='Enter'&&recent.length){e.preventDefault();void reopen(recent[0].sessionId)}
            if(e.key==='ArrowDown'){
              e.preventDefault()
              drawer.current?.querySelector('.studio-threads .studio-thread>button:first-child,.studio-threads .studio-recent')?.focus()
            }
            if(e.key==='Escape'&&query){e.preventDefault();e.stopPropagation();setQuery('')}
          }}/></label>
        {problem&&<p role="alert">{problem}</p>}
      </div>
      <div className="studio-current-project" title={path}>
        <Glyph name="folder"/><span>{name==='~'?'个人目录':name||'当前项目'}</span>
      </div>
      <div className="studio-threads scrollbar-sleek" onKeyDown={e=>{
        if(!['ArrowUp','ArrowDown'].includes(e.key)||e.nativeEvent.isComposing)return
        const items=[...e.currentTarget.querySelectorAll('.studio-thread>button:first-child,.studio-recent')]
        const idx=items.indexOf(e.target)
        if(idx<0)return
        e.preventDefault()
        if(e.key==='ArrowUp'&&idx===0)drawer.current?.querySelector('.studio-filter input')?.focus()
        else items[Math.max(0,Math.min(items.length-1,idx+(e.key==='ArrowDown'?1:-1)))]?.focus()
      }}>
        {rows.map(tab=>{
          const title=tabTitle(tab)
          const info=chatStatus(tab,status[tab.id],plan)
          const when=new Date(tab.createdAt)
          const time=timeLabel(tab.createdAt)
          return <div className="studio-thread" key={tab.id}>
            <button type="button" aria-current={tab.id===current?'page':undefined}
            onClick={()=>activate(tab.id)} title={title+' · '+when.toLocaleString('zh-CN')}>
            <Glyph name="chat"/><span>{title}</span>
            {info?<small data-state={status[tab.id]||'plan'}>{info}</small>:title==='未命名对话'?<small>{time}</small>:null}
            </button>
            {!status[tab.id]&&info!=='进行中'&&<button type="button" tabIndex={-1} className="studio-close-thread" title="关闭标签页" aria-label={'关闭标签页，'+title}
              onClick={()=>closeChat(tab)}><Glyph name="close"/></button>}
          </div>
        })}
        {!!recent.length&&<p className="studio-recent-label">最近对话</p>}
        {recent.map(row=><button type="button" className="studio-recent" key={row.sessionId}
          disabled={!!opening} onClick={()=>reopen(row.sessionId)} title={row.title+' · '+new Date(row.updatedAt).toLocaleString('zh-CN')}>
          <Glyph name="history"/><span>{row.title}</span>
          <small>{opening===row.sessionId?'打开中':timeLabel(row.updatedAt)}</small>
        </button>)}
        {!!query.trim()&&history?.error&&<p role="status">暂时只能搜索已打开的对话</p>}
        {!rows.length&&!recent.length&&!history?.error&&<p role="status">{!history?'正在查找最近对话…':'没有匹配的对话标题'}</p>}
      </div>
      </div>
    </nav>
    {resume&&<Activity name={name==='~'?'个人目录':name||'当前项目'} rows={highlights} error={summary?.error}
      loading={loading} refresh={()=>setVersion(n=>n+1)} open={showWork} close={dismiss} opening={opening}
      notes={()=>showWork(useStore.getState().getActiveTab(w)?.entityId,'notes')}/>}</>
  }
  const {Band,Index,Way,showProject}=createProjectDesk(React,useStore,{
    Glyph,useShellState,startChat,setMode,canFocus,localProject,chatRows,
    workspaceOf,reveal,recentRows,timeLabel
  },nav)
  function Sidebar({children}){
    const {focus}=useShellState()
    return focus?<OpenChats/>:<Index>{children}</Index>
  }
  function Title(){
    const active=useStore(s=>s.activeWorktreeId?s.getActiveTab(s.activeWorktreeId):null)
    const projectName=useStore(s=>{
      if(!s.activeWorktreeId)return '本地助手'
      const label=projectLabel(s,s.activeWorktreeId)
      return label==='~'?'个人目录':label||'本地助手'
    })
    const projectPath=useStore(s=>s.activeWorktreeId?s.getKnownWorktreeById?.(s.activeWorktreeId)?.path:'')
    const [editing,setEditing]=useState(null)
    const expanded=useStore(s=>s.sidebarOpen)
    const [unavailable,setUnavailable]=useState('')
    useEffect(()=>{
      if(!unavailable)return
      const timer=setTimeout(()=>setUnavailable(''),3600)
      return ()=>clearTimeout(timer)
    },[unavailable,active?.id])
    const canceled=useRef(false)
    if(!active||active.agentSessionAgent!=='studio-local')return null
    const title=tabTitle(active)
    function save(){
      if(!canceled.current&&editing?.id===active.id&&editing.value.trim()!==title){
        useStore.getState().setTabCustomLabel(active.id,editing.value.trim()||null)
      }
      setEditing(null)
    }
    function panel(event,page){
      const state=useStore.getState()
      const current=state.activeWorktreeId&&state.getActiveTab(state.activeWorktreeId)
      if(!canFocus(state)||current?.id!==active.id||!current.entityId)return
      const missed=event.currentTarget.dispatchEvent(new CustomEvent('studio-open-desk',{
        bubbles:true,cancelable:true,detail:{page,sessionId:current.entityId}
      }))
      setUnavailable(missed?'请等对话连接后再试。':'')
    }
    return <div className="studio-chat-title">
      <button type="button" className="folio-fold" onClick={()=>useStore.getState().toggleSidebar()}
        title={expanded?'收起任务导航':'显示任务导航'} aria-label={expanded?'收起任务导航':'显示任务导航'}
        aria-expanded={!!expanded}><Glyph name="collapse"/></button>
      <span className="folio-wordmark" title={projectPath||undefined}>{projectName}</span><span className="folio-separator" aria-hidden="true">/</span>
      {editing?.id===active.id?<input autoFocus aria-label="对话名称" value={editing.value} maxLength={100}
        onFocus={e=>e.target.select()} onChange={e=>setEditing({...editing,value:e.target.value})}
        onKeyDown={e=>{
          e.stopPropagation()
          if(e.nativeEvent.isComposing||e.keyCode===229)return
          if(e.key==='Enter'){e.preventDefault();e.currentTarget.blur()}
          if(e.key==='Escape'){e.preventDefault();canceled.current=true;e.currentTarget.blur()}
        }} onBlur={save}/>:
        <button className="folio-rename" title="重命名对话" aria-label={'重命名对话，当前为'+title}
          onClick={()=>{canceled.current=false;setEditing({id:active.id,value:title==='未命名对话'?'':title})}}>{title==='未命名对话'?'新任务':title}</button>}
      <div className="folio-title-actions">
        {unavailable&&<span role="status">{unavailable}</span>}
        <button type="button" data-page="drafts" aria-label="草稿箱" title="草稿箱 · ⌘S 暂存" aria-haspopup="dialog"
          onClick={e=>panel(e,'drafts')}><Glyph name="drafts"/><span>草稿箱</span></button>
        <button type="button" data-page="tasks" aria-label="待办" title="查看当前对话的待办" aria-haspopup="dialog"
          onClick={e=>panel(e,'tasks')}><Glyph name="list"/><span>待办</span></button>
        {!expanded&&<button type="button" aria-label="在完整工作区显示标签页" title="显示所有标签页、文件和终端"
          onClick={showProject}><Glyph name="tabs"/></button>}
      </div>
    </div>
  }
  const Board=createTaskBoard(React,useStore,{setMode,startChat,reveal,timeLabel},nav)
  return {useMode,Sidebar,Title,Band,Way,Board}
}
