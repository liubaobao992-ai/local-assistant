import {sceneTitle} from './SceneText.js'
import {liveLabel} from './Workspace.js'
// One entry per conversation. We never infer whether a worker is alive from
// its journal. Clicking a row only reveals its own tab and opens a panel.
export function activityRows(sessions,tabs,status) {
  const live=new Map((tabs||[]).filter(t=>t.contentType==='agent-session'&&
    t.agentSessionAgent==='studio-local'&&t.executionHostId==='local').map(t=>[t.entityId,t]))
  return (sessions||[]).flatMap(row=>{
    const tab=live.get(row.sessionId)
    const run=row.run?.status==='completed'?null:row.run
    if(!row.tasks&&!row.drafts&&!run)return []
    // A tab can be busy with a different turn after a workflow stopped.
    const state=tab&&status?.[tab.id]
    const step=run&&(
      run.published?'核对导出':
      ({paused:'已暂停',interrupted:'已中断',failed:'未完成'})[run.status]||
      liveLabel(state)||'进度待确认')
    return [{...row,run,step,title:tab?.customLabel?.trim()||row.customLabel?.trim()||sceneTitle(row.title)}]
  })
}
const sections=[['all','全部'],['tasks','待办'],['drafts','草稿'],['run','工作流']]
export function createActivity(React,{Glyph,timeLabel}){
  const {useState,useLayoutEffect,useRef}=React
  return function Activity({name,rows,error,loading,refresh,open,close,opening,notes}){
    const [filter,setFilter]=useState('all')
    const dialog=useRef(null)
    const list=useRef(null)
    useLayoutEffect(()=>{
      const last=document.activeElement
      const node=dialog.current
      node.showModal()
      node.querySelector('[aria-pressed=true]')?.focus({preventScroll:true})
      return ()=>{
        node.close()
        if(last?.isConnected)last.focus({preventScroll:true})
      }
    },[])
    const matches=rows.filter(row=>filter==='all'||row[filter])
    const active=!!opening
    return <dialog className="sd-window sd-activity" ref={dialog} aria-label="接着做"
      onKeyDown={e=>{e.stopPropagation();if(e.nativeEvent.isComposing&&e.key==='Escape')e.preventDefault()}}
      onCancel={e=>{e.preventDefault();close()}} onPointerDown={e=>{
        if(e.target!==dialog.current||e.button!==0)return
        const r=dialog.current.getBoundingClientRect()
        if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close()
      }}>
      <div className="sd-heading">
        <Glyph name="resume"/><h2>接着做</h2>
        <span className="sd-gap"/>
        <button className="sd-icon" title="刷新" aria-label="刷新列表" onClick={refresh} disabled={active||loading}><Glyph name="refresh"/></button>
        <button className="sd-icon" aria-label="关闭接着做" onClick={close}><Glyph name="close"/></button>
      </div>
      <div className="sa-nav" role="group" aria-label="筛选未完成的对话" onKeyDown={e=>{
        if(active||e.altKey||e.metaKey||e.ctrlKey||e.nativeEvent.isComposing)return
        const idx=sections.findIndex(([k])=>k===filter)
        const next=e.key==='Home'?0:e.key==='End'?sections.length-1:
          e.key==='ArrowLeft'?(idx+sections.length-1)%sections.length:
          e.key==='ArrowRight'?(idx+1)%sections.length:null
        if(next===null)return
        e.preventDefault()
        setFilter(sections[next][0])
        if(list.current)list.current.scrollTop=0
        e.currentTarget.children[next]?.focus()
      }}>
        {sections.map(([key,title])=><button type="button" key={key} aria-pressed={filter===key}
          disabled={active}
          onClick={()=>{setFilter(key);if(list.current)list.current.scrollTop=0}}>
          {title}{key==='all'&&!!rows.length&&<small>{rows.length}</small>}
        </button>)}
      </div>
      <div className="sa-rows scrollbar-sleek" ref={list} aria-busy={loading||active}>
        {matches.length>0&&!error&&<p className="sa-instruction">点下方的待办、草稿或进度，回到原对话。</p>}
        {error?<div className="sa-empty">
          <Glyph name="refresh"/><h3>暂时无法读取当前项目</h3>
          <p>请检查项目目录和本机配置，再刷新列表。</p>
          <button className="sd-secondary" onClick={refresh} disabled={loading}>重新读取</button>
        </div>:!matches.length?<div className="sa-empty" role="status">
          <Glyph name="resume"/>
          {loading?<p>正在查看当前项目…</p>:rows.length?<><h3>这里暂时没有{sections.find(([k])=>k===filter)?.[1]}</h3>
            <button className="sd-link" onClick={()=>setFilter('all')}>查看全部</button></>:<>
            <h3>这里暂时没有未完成的事</h3>
            <p>下次回来，可以从这里找回待办、暂存的草稿和工作流。</p>
            <button className="sd-secondary" onClick={notes}><Glyph name="list"/>试试随手整理</button>
          </>}
        </div>:matches.map(row=>{
          const choices=[]
          if(row.tasks)choices.push(['tasks','list',row.tasks+' 项待办'])
          if(row.drafts)choices.push(['drafts','edit',row.drafts+' 份草稿'])
          if(row.run)choices.push(['run','progress',row.step+' '+row.run.done+'/'+row.run.total])
          const primary=filter==='all'?choices[0][0]:filter
          const time=timeLabel(row.updatedAt)
          return <section className="sa-item" key={row.sessionId}>
            <button disabled={active} type="button" className="sa-name" title={row.title} onClick={()=>open(row.sessionId,primary)}>
              <strong>{row.title}</strong>
              {opening===row.sessionId?<small role="status">打开中…</small>:<time title={'对话时间 · '+new Date(row.updatedAt).toLocaleString('zh-CN')}>{time}</time>}
              <Glyph name="forward"/>
            </button>
            <div className="sa-options">
              {choices.map(([key,icon,title])=><button key={key} disabled={active} className={key===filter?'sd-link':''}
                aria-label={'查看'+row.title+'的'+title} data-resume={key}
                type="button" onClick={()=>open(row.sessionId,key)}><Glyph name={icon}/>{title}</button>)}
            </div>
          </section>
        })}
      </div>
      <footer className="sd-footer"><small title={name}><Glyph name="folder"/>{name}</small><span className="sd-gap"/>
        <small>最近 60 个对话 · 仅查看，不自动执行</small></footer>
    </dialog>
  }
}
