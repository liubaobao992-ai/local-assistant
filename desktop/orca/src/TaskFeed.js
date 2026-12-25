import {catalog,liveTargets,admittedTabs} from './TaskBoard.js'
import {readProjects,readAutomations,readWork} from './TaskRuntime.js'

function initial(){
  return {projects:[],sessions:[],runs:[],errors:[],healthy:[],live:new Map(),tabs:new Map(),last:new Map(),loading:true}
}
export function createTaskFeed(React,useStore,env){
  const {useEffect,useLayoutEffect,useState,useRef,useCallback}=React
  return function useFeed(visible){
    const [feed,setFeed]=useState(initial)
    const [plan,setPlan]=useState(null)
    const run=useRef(null)
    const refresh=useCallback(()=>run.current?.(true),[])
    // A closed board retains navigation, not the last profile's actions.
    useLayoutEffect(()=>{if(!visible)setFeed(initial())},[visible])
    const folders=useStore(s=>s.folderWorkspaces)
    const trees=useStore(s=>s.worktreesByRepo)
    const repos=useStore(s=>s.repos)
    const signals=useStore(s=>s.agentStatusByPaneKey)
    const status=[...signals?.values?.()||[]].map(s=>[s.worktreeId,s.tabId,s.state].join(':')).join('|')
    useEffect(()=>{
      if(!visible)return
      let revision=0
      const change=async({detail})=>{
        if(!detail?.id)return
        const ticket=++revision
        setPlan(prev=>prev?.id===detail.id?null:prev)
        const {id:sessionId,profileKey,workspaceId,label}=detail
        if(!profileKey||!workspaceId||!['准备分工','等你确认','待补充'].includes(label))return
        const current=()=>{
          const state=useStore.getState()
          const tab=state.getActiveTab(workspaceId)
          return state.activeWorktreeId===workspaceId&&state.activeWorkspaceExecutionHostId==='local'&&
            tab?.entityId===sessionId&&tab.agentSessionAgent==='studio-local'&&tab.executionHostId==='local'&&
            !tab.privateSession&&!tab.memoryOnly&&!tab.archived
        }
        if(!current())return
        try{
          const page=await env.chat(null,'taskPage',{workspaceId,sessionId,profileKey,preview:true})
          if(ticket===revision&&page.preview&&page.profileKey===profileKey&&current())
            setPlan({...detail,verified:true,unsent:true,updatedAt:Date.now()})
        }catch{} // The proposal can still be reviewed from the current composer.
      }
      window.addEventListener('studio-plan-state',change)
      window.dispatchEvent(new Event('studio-check-plan'))
      return ()=>{revision++;window.removeEventListener('studio-plan-state',change);setPlan(null)}
    },[visible])
    useEffect(()=>{
      if(!visible)return
      let timer,active=false,again=false,unreadySince=null,autoAt=0,autoRevision=0,automation={runs:[],error:false}
      const openedAt=Date.now()
      const controller=new AbortController(),{signal}=controller
      async function load(force=false){
        if(signal.aborted)return
        clearTimeout(timer)
        if(force)autoAt=0
        if(active){again=true;return}
        active=true
        let busy=false
        try{
          const projects=catalog(useStore.getState())
          const autoPending=Date.now()-autoAt>=30000
          // A slow automation host must not hold up local permission requests.
          if(autoPending){
            autoAt=Date.now()
            const request=++autoRevision
            readAutomations(env,signal).then(result=>{
              if(signal.aborted||request!==autoRevision)return
              automation=result
              setFeed(old=>({...old,runs:result.runs,autoError:result.error}))
            })
          }
          const data=await readProjects(env,projects,signal)
          if(signal.aborted)return
          // The native catalog can be briefly unavailable during the welcome
          // transaction. Focus and tab changes can fire several times within
          // that transaction, so bound settling by elapsed time, not attempts.
          const firstFailure=unreadySince===null
          if(!data.errors.length)unreadySince=null
          else if(firstFailure)unreadySince=Date.now()
          const settling=unreadySince!==null&&Date.now()-unreadySince<2400
          if(settling&&(firstFailure||!data.healthy.length))again='settling'
          if(settling&&!data.healthy.length&&!data.sessions.length){
            // Never reuse old decisions. With partial results the healthy
            // projects and the list of unavailable ones are shown immediately.
            setFeed(old=>({...initial(),projects,last:old.last,profileKey:old.profileKey}))
            return
          }
          const state=useStore.getState()
          const tabs=admittedTabs(data.sessions,state)
          const sessions=liveTargets(data.sessions,state)
          const live=new Map()
          for(let n=0;n<sessions.length&&!signal.aborted;n+=4){
            await Promise.all(sessions.slice(n,n+4).map(async scope=>{
              try{live.set(scope.sessionId,await readWork(env,scope))}
              catch{} // An unreadable host is rendered as unverified, never actionable.
            }))
          }
          if(signal.aborted)return
          const updated=Date.now()
          busy=[...live.values()].some(w=>w.working||w.prompts.length>0)
          setFeed(previous=>{
            const last=previous.profileKey===data.profileKey?new Map(previous.last):new Map()
            for(const id of data.healthy)last.set(id,updated)
            return {...data,projects,live,tabs,updated,last,loading:false,runs:automation.runs,autoError:automation.error}
          })
        }catch{
          if(!signal.aborted)setFeed({...initial(),failed:true,loading:false})
        }finally{
          active=false
          if(!signal.aborted){
            // A new turn can be running before its journal has reached disk.
            // Check the first few seconds without waiting for an idle poll.
            const changing=[...useStore.getState().agentStatusByPaneKey?.values?.()||[]]
              .some(s=>['blocked','working','waiting'].includes(s.state))
            const timely=Date.now()-openedAt<3500
            timer=setTimeout(load,again==='settling'?400:again?20:document.hidden?30000:
              timely?750:busy||changing?2200:13000)
            again=false
          }
        }
      }
      run.current=load
      const focus=()=>{if(!document.hidden)load()}
      load()
      window.addEventListener('focus',focus)
      document.addEventListener('visibilitychange',focus)
      return ()=>{
        controller.abort();clearTimeout(timer);run.current=null
        window.removeEventListener('focus',focus)
        document.removeEventListener('visibilitychange',focus)
      }
    },[visible,folders,trees,repos])
    useEffect(()=>{
      if(!visible)return
      const timer=setTimeout(()=>run.current?.(),140)
      return ()=>clearTimeout(timer)
    },[status])
    return {feed,plan,refresh}
  }
}
