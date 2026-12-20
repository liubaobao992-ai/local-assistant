// The host owns the policy and samples RAM on real work. Expanding this
// panel can request a fresh estimate but never submits or loads a model.
const policies=[
  ['auto','自动调节','默认。按本机可用内存和模型占用决定加载方式。'],
  ['standard','原服务','只使用原来的本机服务。'],
  ['compact','省内存','手动保持按需加载，适合持续处理文字。']
]
function labelFor(info,working){
  if(!info)return ''
  if(info.active)return info.failed?'服务已断开':'省内存模式'
  if(info.policy==='standard')return '原服务'
  if(info.policy!=='auto')return ''
  if(!working)return '自动调节'
  if(info.adapting)return '正在调节内存'
  return ({compact:'按需加载',pressure:'内存紧张',failed:'连接中断'})[info.route]||'自动调节'
}
export function createChatMemoryTools(React){
  const {useState,useRef,useEffect}=React
  function useChatMemory({id,visible,open,blocked,working=false,candidate,call,close,issue}){
    const [info,setInfo]=useState(null)
    const [changing,setChanging]=useState(false)
    const [matched,setMatched]=useState(null)
    const serial=useRef(0)
    const current=useRef()
    current.current={id,open,visible,call}
    useEffect(()=>{
      if(!id||!visible)return
      let valid=true,timer,tries=0
      const n=++serial.current
      const refresh=async()=>{
        try{
          const status=await current.current.call('chatMemory',{type:open?'check':'status'})
          if(!valid||n!==serial.current)return
          setInfo({id,...status})
          // No hardware sampling loop, and no timer at all while idle.
          if(working&&!open&&status.policy==='auto'&&tries++<8)
            timer=setTimeout(refresh,tries<4?500:1500)
        }catch{}
      }
      void refresh()
      return ()=>{valid=false;clearTimeout(timer)}
    },[id,visible,open,working])
    useEffect(()=>{
      if(!candidate||!id||!visible)return
      let live=true
      void current.current.call('chatMemory',{type:'support'}).then(name=>{
        if(live)setMatched({id,name})
      },()=>{})
      return ()=>{live=false}
    },[id,visible,candidate])
    const data=info?.id===id?info:null
    const active=!!data?.active
    async function select(type){
      if(changing||blocked||current.current.id!==id)return
      const n=++serial.current
      setChanging(true)
      try{
        const next=await call('chatMemory',{type})
        if(current.current.id===id&&n===serial.current){
          setInfo({...data,id,...next,model:next.model||data?.model})
          if(current.current.open&&current.current.visible)close()
        }
      }catch(error){if(current.current.id===id)issue(error)}
      finally{setChanging(false)}
    }
    const sample=data?.sample
    const panel=open&&data?.model?<div className="sd-memory">
      {data.policy?<><strong>内存管理</strong>
        <span className="sd-session">仅本次聊天</span>
        <p>{active&&data.failed?'临时服务已断开。选「自动调节」即可恢复默认设置。':
          data.policy==='auto'?'普通文字任务会自动选择加载方式，不用手动开启。':
          data.policy==='standard'?'保持原服务的加载方式。':'正在使用同一个本机模型，按需从硬盘读取。'}</p>
        {sample&&<p className="sd-estimate">本机 {sample.ram} GB 内存 · 估计可用 {sample.available} GB
          {sample.pressure>=4?' · 系统内存紧张':sample.pressure===2?' · 内存压力较高':''}</p>}
        <div className="sd-policies" role="group" aria-label="内存管理">
          {policies.map(([id,title,detail])=><button type="button" key={id} data-policy={id}
            aria-pressed={id===data.policy} title={detail} disabled={blocked||changing||id===data.policy}
            onClick={()=>select(id==='compact'?'start':id)}>{title}</button>)}
        </div>
        <p>按需加载只支持文字，上下文较短，速度可能较慢。自动调节会在空闲后释放临时服务。</p>
      </>:<>
        <strong>{active?'本聊天已开启省内存模式':'手动管理内存'}</strong>
        <p>{active&&data.failed?'临时服务已断开。请关闭后重新开启。':
          '仍用同一个本机模型，按需从硬盘读取。只支持文字，速度可能较慢。退出应用时自动关闭。'}</p>
        <button type="button" onClick={()=>select(active?'stop':'start')} disabled={blocked||changing}>
          {changing?'切换中…':active?'关闭省内存模式':'开启省内存模式'}</button>
      </>}
    </div>:null
    const supported=active||candidate===undefined||!!id&&!!candidate&&
      (matched?.id===id&&matched?.name===candidate||data?.model===candidate||data?.route==='compact')
    return {active,changing,panel:!candidate&&candidate!==undefined&&!active?null:panel,label:supported?labelFor(data,working):'',budget:data?.budget,policy:data?.policy}
  }
  return {useChatMemory}
}
