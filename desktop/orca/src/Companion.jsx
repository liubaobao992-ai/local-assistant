// A sent request can cross the renderer twice. The send slot becomes free
// before the model starts. A free slot alone never proves there is an answer.
export function sharedTranscript(messages) {
  const rows=[]
  let question=null
  for(const m of messages){
    if(m.role!=='user'&&m.role!=='assistant')continue
    const text=(m.blocks||[]).filter(b=>b.type==='text'&&b.presentation!=='plan-document')
        .map(b=>b.text).join('\n').trim()
    if(m.role==='user'){
      question=text&&!text.startsWith('Orca: you were just created.')?{q:text,id:m.id}:null
    } else if(question&&text) {
      rows.push({...question,a:text})
      question=null
    }
  }
  return rows.slice(-24)
}

export function deviceProgress(request,messages,rows,busy) {
  const user=messages.findLast(m=>m.role==='user')
  const ours=m=>!!request.key&&m?.id===request.key
  const active=ours(user)
  const answered=rows.some(ours)
  const done=!!request.failed || (answered&&(!busy || !active))
  return {active,done,answered}
}

// The bridge already appends the pending user message. Never send it twice or
// publish a half-written answer before it has been committed to this chat.
export function createDeviceRelay(React) {
  const {useEffect,useRef,useReducer}=React
  return function useDeviceRelay({ctx,latest,sharing,deviceCall,issue,pairs,busy,pane,messages,working}){
    const remote=useRef(null)
    const [revision,refresh]=useReducer(n=>n+1,0)
    const visible=pane.isVisible
    useEffect(()=>()=>{remote.current=null},[ctx?.token])

    async function relay(event){
      if(event.kind==='stop'){
        if(event.id===remote.current?.id){
          remote.current.cancel=true
          refresh()
        }
        return
      }
      if(event.kind!=='send'||remote.current)return
      const state=latest.current
      const job={id:event.id,key:null}
      remote.current=job
      const current=()=>remote.current===job && latest.current.ctx?.token===ctx.token
      try{
        if(!state.visible||state.busy||state.transport.sendBlockedReason)
          throw Error('当前聊天不可用，请在设备上检查发送状态。')
        const accepted=await state.transport.send('/chat '+event.text,[],{
          callerKeepsText:true,
          onCreated(id){if(current()){job.key='orca:'+id;refresh()}},
          onSettled(outcome){
            if(!current())return
            if(outcome==='returned'||outcome==='dropped'){
              job.failed=true
              issue('设备消息没有送达，请在 Mac 检查聊天状态。')
            }
            refresh()
          }
        })
        if(accepted!==true&&accepted!=='queued')throw Error('设备消息未确认发送，请检查当前聊天。')
        if(current())refresh()
      }catch(err){
        if(current()){job.failed=true;issue(err);refresh()}
      }
    }
    useEffect(()=>{
      if(!sharing){remote.current=null;return}
      if(!visible){void deviceCall('stop').catch(issue);return}
      const job=remote.current
      if(!job){
        void deviceCall('sync',{rows:pairs,busy}).catch(issue)
        return
      }
      const {active,done,answered}=deviceProgress(job,messages,pairs,busy)
      if(active&&working){
        job.started=true
        if(job.cancel&&!job.stopping){
          job.stopping=true
          latest.current.controls.onStop?.()
        }
      }
      if(done){
        remote.current=null
        void deviceCall('sync',{rows:pairs,busy,done:true,id:job.id,
          failure:!answered?(job.cancel?'stopped':'failed'):null}).catch(issue)
        return
      }
      // Preserve the exact pre-send snapshot during streaming. A stopped
      // or refused request can have no text at all. Wait for the journal
      // projection, then report the missing answer, never a false success.
      if(!busy){
        const timer=setTimeout(()=>{
          if(remote.current!==job)return
          job.failed=true
          if(!job.cancel)issue('未收到完整的设备答复，请核对当前聊天。')
          refresh()
        },job.started?2500:30000)
        return ()=>clearTimeout(timer)
      }
    },[revision,pairs,busy,working,sharing,visible,ctx?.token,messages])
    return relay
  }
}
