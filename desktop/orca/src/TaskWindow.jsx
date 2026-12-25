import {createSymbols} from './TaskSymbols.jsx'
import {createTaskFeed} from './TaskFeed.js'
import {createTaskList} from './TaskList.jsx'
import {createInspector} from './TaskInspector.jsx'
import {projectRows,groupRows,nextPending,catalog} from './TaskBoard.js'
import {recheck,decisionGate,approvalInfo} from './TaskRuntime.js'

const defaults=()=>({workspace:'',type:'',query:'',ascending:false,selected:null,collapsed:[],limit:60})
const focus=node=>node?.focus({preventScroll:true})
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const composing=e=>e.isComposing||e.keyCode===229||e.nativeEvent?.isComposing
function localChat(state){
  return !state.activeWorkspaceKey?.startsWith('person:')&&
    (!state.activeWorkspaceExecutionHostId||state.activeWorkspaceExecutionHostId==='local')
}
export function createTaskBoard(React,useStore,tools,nav){
  const {useState,useEffect,useLayoutEffect,useRef,useMemo}=React
  const {Icon,Brand}=createSymbols(React)
  const {timeLabel,setMode,startChat,reveal}=tools
  const env={chat:(...args)=>window.studio.chat(...args),rpc:(...args)=>nav.rpc(...args)}
  const useFeed=createTaskFeed(React,useStore,env)
  const {Header,List}=createTaskList(React,{Icon,Brand,timeLabel,useStore})
  const Inspector=createInspector(React,{Icon,env})
  const state=()=>useStore.getState()

  function Divider({width,setWidth}){
    const drag=useRef(null),bar=useRef(null)
    const minimum=336
    const [range,setRange]=useState({now:minimum,max:minimum})
    useLayoutEffect(()=>{
      const frame=bar.current.parentElement
      function measure(){
        // Read the rendered column after media queries, zoom and CSS clamping.
        // A stored preference may be wider than this window can accommodate.
        const space=frame.getBoundingClientRect().width||window.innerWidth
        const max=Math.max(minimum,Math.round(Math.min(space-423,space*.59)))
        const actual=frame.querySelector('.tb-inspector')?.getBoundingClientRect().width
        const now=Math.max(minimum,Math.min(max,Math.round(actual||width||minimum)))
        setRange(last=>last.now===now&&last.max===max?last:{now,max})
      }
      measure()
      window.addEventListener('resize',measure)
      return ()=>window.removeEventListener('resize',measure)
    },[width])
    function clamp(value){
      setWidth(Math.max(minimum,Math.min(range.max,Math.round(value))))
    }
    return <div ref={bar} className="tb-divider" role="separator" aria-orientation="vertical" aria-label="调整详情宽度"
      tabIndex={0} aria-valuemin={minimum} aria-valuemax={range.max} aria-valuenow={range.now}
      aria-valuetext={range.now+' 像素'} onDoubleClick={()=>setWidth(0)}
      onPointerDown={e=>{
        if(e.button!==0)return
        e.currentTarget.setPointerCapture(e.pointerId)
        drag.current=e.pointerId
      }} onPointerMove={e=>{if(drag.current===e.pointerId)clamp(window.innerWidth-e.clientX)}}
      onLostPointerCapture={()=>{drag.current=null}}
      onKeyDown={e=>{
        if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
          e.preventDefault()
          clamp(range.now+(e.key==='ArrowLeft'?24:-24))
        }
        if(e.key==='Home'){e.preventDefault();setWidth(0)}
      }}/>
  }
  function TaskPicker({projects,active,choose,close,busy,problem}){
    const dialog=useRef(null),locationId=React.useId()
    const [id,setId]=useState(projects.some(p=>p.id===active)?active:projects[0]?.id||'')
    useLayoutEffect(()=>{
      const panel=dialog.current
      panel.showModal()
      return ()=>panel.close()
    },[])
    return <dialog ref={dialog} className="tb-picker-dialog" aria-label="新建任务" data-paints-over-native-views=""
      onCancel={e=>{e.preventDefault();if(!busy)close()}} onKeyDown={e=>e.stopPropagation()}>
      <h2>新建任务<button aria-label="关闭" onClick={close} disabled={busy}><Icon name="close"/></button></h2>
      <label>所属项目<select aria-describedby={locationId} value={id} disabled={busy} onChange={e=>setId(e.target.value)}>
        {projects.map(p=><option key={p.id} value={p.id}>{p.name}
          {projects.some(other=>other.name===p.name&&other.id!==p.id)?' · '+p.path:''}</option>)}
      </select></label>
      <p id={locationId} className="tb-picker-location" dir="ltr">{projects.find(p=>p.id===id)?.path}</p>
      <p>在新对话里输入任务，用 @ 添加这个项目中的材料。需要分工时，先查看建议再确认。</p>
      {problem&&<p role="alert" className="tb-fault">{problem}</p>}
      <div className="tb-actions"><button className="tb-later" onClick={()=>choose('')} disabled={busy}>添加项目</button>
        <button className="tb-secondary" type="button" onClick={close} disabled={busy}>取消</button>
        <button className="tb-primary" onClick={()=>choose(id)} disabled={!projects.some(p=>p.id===id)||busy}>{busy?'正在打开…':'开始输入'}<Icon name="next"/></button></div>
    </dialog>
  }
  return function Board({fullScreen}){
    const [visible,setVisible]=useState(()=>localChat(state()))
    const [entered,setEntered]=useState(()=>!localChat(state()))
    const [mode,setModePage]=useState('tasks')
    const [views,setViews]=useState(()=>({tasks:defaults(),history:defaults()}))
    const [panel,setPanel]=useState(false)
    const [picker,setPicker]=useState(false)
    const [width,setWidth]=useState(0)
    const [error,setError]=useState('')
    const [message,setMessage]=useState('')
    const [busy,setBusy]=useState(false)
    const [now,setNow]=useState(Date.now)
    const [drafts,setDrafts]=useState({})
    const [refused,setRefused]=useState({})
    const gate=useMemo(()=>decisionGate(env),[])
    const root=useRef(null),scroll=useRef(null),heading=useRef(null),search=useRef(null)
    const positions=useRef({tasks:0,history:0}),restore=useRef(true),lock=useRef(false),cooldown=useRef(0)
    const intent=useRef(null),sequence=useRef([]),latest=useRef(null),account=useRef(null)
    const {feed,plan,refresh}=useFeed(visible)
    const options=views[mode]
    const {selected,collapsed,limit}=options
    const data=useMemo(()=>{
      const projects=feed.projects.map((p,n)=>({...p,tone:n%4}))
      return projectRows({...feed,projects,plan,now:Math.max(now,feed.updated||0)})
    },[feed,plan,now])
    const grouped=useMemo(()=>groupRows(data[mode],options),[data,mode,options])
    const shown=grouped.flatMap(g=>collapsed.includes(g.key)?[]:
      g.key==='done'||g.key==='history'?g.rows.slice(0,limit):g.rows)
    const total=grouped.reduce((n,g)=>n+g.rows.length,0)
    const row=shown.find(r=>r.key===selected)||shown[0]
    const peers=shown.filter(r=>r.group===row?.group)
    const index=peers.findIndex(r=>r.key===row?.key)
    const pending=shown.filter(r=>r.group==='pending')
    const pendingKeys=pending.map(r=>r.key)
    const queue=[...new Set([...sequence.current,...pendingKeys])].filter(key=>pendingKeys.includes(key))
    useLayoutEffect(()=>{sequence.current=queue})
    const prompt=row?.live?.prompts[0]
    const stamp=row&&JSON.stringify([row.key,prompt?.itemId,prompt?.revision,row.live?.epoch])
    const seed=prompt?.body.kind==='question'?prompt.body.freeTextInput?.initialValue:null
    const draft=drafts[stamp]??(typeof seed==='string'&&seed.length<=8000?seed:'')
    const activeKey=row?.key
    latest.current={activeKey,stamp,visible}
    const patch=(change,reset=true)=>{
      if(reset){
        sequence.current=[]
        positions.current[mode]=0
        if(scroll.current)scroll.current.scrollTop=0
        setPanel(false)
        setError('')
      }
      setViews(current=>({...current,[mode]:{...current[mode],...(reset?{collapsed:[],limit:60,selected:null}:{}),...change}}))
    }
    const showRow=(key,target='heading')=>{
      if(!key)return
      setError('');intent.current=target
      setPanel(target==='heading')
      patch({selected:key},false)
    }
    function listFocus(){
      const button=root.current?.querySelector('.tb-row[aria-pressed=true]')
      focus(button||search.current)
      button?.scrollIntoView({block:'nearest'})
    }
    function back(){
      setPanel(false)
      requestAnimationFrame(listFocus)
    }
    function remember(){
      if(scroll.current)positions.current[mode]=scroll.current.scrollTop
      restore.current=true
    }
    function close(){
      remember()
      setEntered(true);setVisible(false);setPanel(false);setPicker(false);setError('');setMessage('')
    }
    function navigate(destination){
      if(lock.current)return
      if(destination==='tasks'||destination==='history'){
        remember();setPanel(false);setError('');setMessage('')
        setModePage(destination)
        if(destination===mode)back()
        return
      }
      if(destination==='settings'){
        const hasSession=!!(state().activeWorktreeId&&state().getActiveTab?.(state().activeWorktreeId)&&localChat(state()))
        close()
        if(hasSession&&!window.dispatchEvent(new Event('studio-open-preferences',{cancelable:true})))return
        setMode(false)
        state().openSettingsPage()
        return
      }
      close()
      setMode(false)
      if(destination==='automations')nav.open('automations')
      else nav.leave(()=>{
        nav.restore(useStore)
        state().setSidebarBody('workspaces');state().setSidebarOpen(true)
        if(destination==='add')state().openModal('add-repo')
      })
    }
    function create(){
      setError('')
      if(!feed.projects.length)return navigate('add')
      setPicker(true)
    }
    async function enter(project){
      if(!project){navigate('add');return}
      if(lock.current)return
      lock.current=true;setBusy(true);setError('')
      try{
        const current=catalog(state()).find(p=>p.id===project)
        if(!current||current.path!==feed.projects.find(p=>p.id===project)?.path)throw Error()
        if(state().activeView!=='terminal')nav.restore(useStore)
        if(state().activeWorktreeId!==project||state().activeWorkspaceExecutionHostId!=='local'){
          const accepted=project.startsWith('folder:')?state().setActiveFolderWorkspace(project.slice(7),'local'):
            state().setActiveWorktree(project,'local')
          if(accepted===false)throw Error()
        }
        if(state().activeWorktreeId!==project||!localChat(state()))throw Error()
        await startChat(state(),project)
        if(state().activeWorktreeId!==project)throw Error()
        setMode(true);close()
      }catch{setError('无法在此项目中开启新对话。请在「项目」中确认目录是否可用。')}
      finally{lock.current=false;setBusy(false)}
    }
    async function goTo(raw,desk=false){
      if(lock.current)return
      if(!raw.sessionId)return navigate('automations')
      const {workspaceId,sessionId,profileKey}=raw
      lock.current=true;setBusy(true);setError('')
      try{
        if(!raw.plan?.unsent)await recheck(env,raw)
        if(latest.current.activeKey!==raw.key||!latest.current.visible)throw Error()
        const tab=state().unifiedTabsByWorktree?.[workspaceId]?.find(t=>t.entityId===sessionId&&
          t.agentSessionAgent==='studio-local'&&t.executionHostId==='local')
        if(tab&&state().activeWorktreeId===workspaceId&&localChat(state())){
          if(state().activeView!=='terminal')nav.restore(useStore)
          state().activateTab(tab.id,{worktreeId:workspaceId})
        }else if(raw.plan?.unsent||!await reveal({structuredSession:{workspaceId,sessionId},
          agent:'studio-local',executionHostId:'local'},undefined,{kind:'local'}))throw Error()
        const target=state()
        if(target.activeWorktreeId===workspaceId&&target.activeWorkspaceExecutionHostId===null&&
          target.getActiveTab(workspaceId)?.entityId===sessionId&&localChat(target)){
          if(workspaceId.startsWith('folder:'))target.setActiveFolderWorkspace(workspaceId.slice(7),'local')
          else target.setActiveWorktree(workspaceId,'local',{skipActivationSpawn:true})
        }
        if(!raw.plan)setMode(true)
        close()
      }catch{setError('原对话暂时无法打开，请刷新项目后再试。');return}
      finally{lock.current=false;setBusy(false)}
      // A delayed mount may only reveal the original turn or its own panel.
      for(let n=0;n<32&&(raw.userItemId||desk&&(raw.run||raw.todo));n++){
          await wait(n?70:24)
          const current=state()
          if(latest.current.visible||current.activeWorktreeId!==workspaceId||
            current.getActiveTab(workspaceId)?.entityId!==sessionId)break
          if(desk&&(raw.run||raw.todo)){
            if(!window.dispatchEvent(new CustomEvent('studio-open-desk',{cancelable:true,
              detail:{page:'tasks',sessionId,profileKey}})))break
          }else{
            const original=[...document.querySelectorAll('[data-native-chat-message-id]')]
              .find(n=>n.dataset.nativeChatMessageId===raw.userItemId&&n.getClientRects().length)
            if(original){original.scrollIntoView({block:'center'});break}
          }
      }
    }
    function protectNext(e){
      // Native double-clicks can hit the next button *before* React receives
      // its second click. Prevent the browser's focus default on mouse-down.
      if(!e.target?.closest?.('.tb-decision button'))return
      if(e.detail>1||Date.now()<cooldown.current){
        e.preventDefault();e.stopPropagation()
        focus(heading.current)
      }
    }
    async function decide(action,event){
      if(!row||lock.current||event?.detail>1||event?.nativeEvent?.isComposing)return
      const other=shown.find(r=>r.key!==row.key)
      if(action==='later'){
        const next=nextPending(activeKey,queue,queue)
        if(next||other)showRow(next||other.key)
        else back()
        setMessage(prompt?.body.kind==='question'?'已保留回复草稿':'请求仍在等待，时限不变')
        return
      }
      if(Date.now()<cooldown.current||!row.live||refused[stamp])return
      lock.current=true;setBusy(true);setError('');setMessage('')
      const valid=()=>latest.current.visible&&latest.current.stamp===stamp
      try{
        await gate(row,row.live,action,draft,valid)
        cooldown.current=Date.now()+800
        setRefused(s=>({...s,[stamp]:true}))
        setDrafts(s=>{const copy={...s};delete copy[stamp];return copy})
        if(!valid())return
        const scope=action==='once'?approvalInfo(prompt.body):null
        const granted=scope?.kind==='read'?'已允许读取一次':scope?.destination?'已允许新建文件':'已允许本次操作'
        setMessage(({once:granted,deny:'已拒绝本次请求',reply:'已发送回复',stop:'已提交停止请求'})[action])
        const next=action!=='stop'&&nextPending(activeKey,queue,queue)
        showRow(next||activeKey)
      }catch(err){
        setRefused(s=>({...s,[stamp]:true}))
        if(valid())setError(action==='once'&&approvalInfo(prompt.body).kind==='write'&&err.message.includes('回执')?
          '保存结果待核对。请先查看原对话和目标文件，避免重复写入。':err.message)
      }finally{
        lock.current=false;setBusy(false);refresh()
      }
    }
    function rowKeys(e){
      if(composing(e)||e.altKey||e.metaKey||e.ctrlKey)return
      if(e.key==='Tab'&&!e.shiftKey&&heading.current&&heading.current.getClientRects().length){
        e.preventDefault();focus(heading.current);return
      }
      const pos=shown.findIndex(r=>r.key===e.currentTarget.dataset.row)
      const n=({ArrowDown:pos+1,ArrowUp:pos-1,Home:0,End:shown.length-1})[e.key]
      if(n!==undefined){
        e.preventDefault()
        if(shown[n]&&!lock.current)showRow(shown[n].key,'list')
      }
    }

    useLayoutEffect(()=>{
      if(!visible||!root.current)return
      const host=root.current,previous=document.activeElement
      const disabled=[]
      function hide(){
        for(const sibling of host.parentElement?.children||[]){
          if(sibling!==host&&!sibling.hasAttribute('inert')){
            sibling.setAttribute('inert','')
            disabled.push(sibling)
          }
        }
      }
      hide()
      const observer=new MutationObserver(hide)
      observer.observe(host.parentElement,{childList:true})
      if(!document.querySelector('[data-onboarding-overlay],dialog[open]'))focus(host)
      return ()=>{
        observer.disconnect()
        for(const el of disabled)el.removeAttribute('inert')
        if(previous?.isConnected&&previous!==document.body)focus(previous)
      }
    },[visible])
    useLayoutEffect(()=>{
      if(!visible||feed.loading)return
      if(account.current&&feed.profileKey&&account.current!==feed.profileKey){
        setViews({tasks:defaults(),history:defaults()});setModePage('tasks')
        setDrafts({});setRefused({});setPanel(false);setError('');positions.current={tasks:0,history:0}
      }
      if(feed.profileKey)account.current=feed.profileKey
      if(restore.current&&scroll.current){
        scroll.current.scrollTop=positions.current[mode]
        restore.current=false
      }
      // A proposal or project may finish verification after the other rows.
      // Keep the explicit choice until it can be restored or the user moves.
      if(activeKey&&!selected)patch({selected:activeKey},false)
      const dest=intent.current
      intent.current=null
      if(dest==='list')listFocus()
      else if(dest==='heading'){
        focus(heading.current)
        root.current?.querySelector('.tb-row[aria-pressed=true]')?.scrollIntoView({block:'nearest'})
      }
    })
    useEffect(()=>{
      if(!visible)return
      const earliest=Math.min(...[...feed.live.values()].flatMap(w=>w.prompts
        .filter(p=>p.body.kind==='approval').map(p=>p.observedAt+300000)).filter(t=>t>now))
      if(!Number.isFinite(earliest))return
      const timer=setTimeout(()=>setNow(Date.now()),Math.max(0,earliest-Date.now()))
      return ()=>clearTimeout(timer)
    },[visible,feed.live,now])
    useEffect(()=>{
      if(!message)return
      const timer=setTimeout(()=>setMessage(''),3400)
      return ()=>clearTimeout(timer)
    },[message])
    const hasLiveSession=useStore(s=>!!(s.activeWorktreeId&&s.getActiveTab?.(s.activeWorktreeId)&&localChat(s)))
    const canReturn=entered&&hasLiveSession
    useEffect(()=>{
      const open=()=>{
        if(lock.current||document.querySelector('dialog[open],[data-onboarding-overlay]'))return
        if(hasLiveSession)setEntered(true)
        setVisible(true);setNow(Date.now());setPanel(false)
      }
      const keyboard=e=>{
        if(composing(e)||e.defaultPrevented)return
        const shortcut=e.metaKey||e.ctrlKey
        if(shortcut&&e.shiftKey&&(e.code==='Digit0'||e.key==='0')){
          e.preventDefault();e.stopImmediatePropagation()
          if(visible&&!picker&&!lock.current&&canReturn)close()
          else open()
          return
        }
        if(!visible||picker||document.querySelector('dialog[open],[data-onboarding-overlay],.studio-theme-popover:popover-open'))return
        if(shortcut&&!e.shiftKey&&e.key.toLowerCase()==='k'){
          e.preventDefault();e.stopImmediatePropagation();focus(search.current);search.current?.select()
        }else if(e.key==='Escape'&&!lock.current){
          const menu=root.current?.querySelector('.tb-more[open]')
          if(menu)menu.open=false
          else if(e.target===search.current&&options.query)patch({query:''})
          else back()
          e.preventDefault();e.stopImmediatePropagation()
        }else if(e.repeat&&(e.key==='Enter'||e.key===' ')&&root.current?.contains(e.target)&&
          e.target?.closest?.('button')){
          e.preventDefault();e.stopImmediatePropagation()
        }
      }
      window.addEventListener('studio-open-board',open)
      window.addEventListener('keydown',keyboard,true)
      return ()=>{
        window.removeEventListener('studio-open-board',open)
        window.removeEventListener('keydown',keyboard,true)
      }
    },[visible,picker,options.query,canReturn,hasLiveSession])
    if(!visible)return null
    const follow=nextPending(activeKey,queue,queue)
    const inspectorKey=stamp||'none'
    return <div ref={root} className="tb-root" tabIndex="-1" role="region" aria-label="本地助手任务首页"
      data-detail={panel&&!!row||undefined} data-paints-over-native-views=""
      style={width?{'--tb-width':width+'px'}:undefined}
      onMouseDownCapture={protectNext} onClickCapture={protectNext}
      onKeyDown={e=>{if(!e.metaKey&&!e.ctrlKey)e.stopPropagation()}}>
      <Header {...{fullScreen,mode,query:options.query,patch,search,go:navigate,create,busy,canReturn,onReturn:close}}/>
      <div className="tb-main">
        <List {...{feed,mode,options,patch,grouped,total,selected:activeKey,select:showRow,onKeyDown:rowKeys,
          refresh,create,scroll,collapsed,limit,error:!row&&!picker?error:''}}
          toggle={key=>patch({collapsed:collapsed.includes(key)?collapsed.filter(x=>x!==key):[...collapsed,key]},false)}
          more={()=>patch({limit:limit+60},false)}/>
        <Divider width={width} setWidth={setWidth}/>
        {row?<Inspector key={inspectorKey} {...{row,index,heading,total:peers.length,previous:peers[index-1]?.key,
          next:peers[index+1]?.key,nextTask:pending.find(r=>r.key===follow),select:showRow,back,open:goTo,decide,
          disabled:busy,draft,setDraft:text=>setDrafts(s=>({...s,[stamp]:text})),
          error:picker?'':error,now,stale:refused[stamp]}}/>:
          <aside className="tb-inspector tb-idle"><Icon name={mode==='history'?'message':'list'}/>
            <p>{mode==='history'?'选择一段对话':'选择任务查看详情'}</p>
            <small>{mode==='history'?'回到原对话，继续上次的内容。':'核对要求、操作范围和下一步。'}</small></aside>}
      </div>
      {message&&<div role="status" className="tb-notice">{message}</div>}
      {picker&&<TaskPicker projects={feed.projects} active={options.workspace||state().activeWorktreeId}
        choose={enter} close={()=>{setPicker(false);setError('')}} busy={busy} problem={error}/>}
    </div>
  }
}
