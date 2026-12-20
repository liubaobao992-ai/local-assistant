const stamp=value=>new Date(value).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})
export function workflowState(work,busy){
  if(!work)return null
  const count=work.steps.filter(s=>s.output).length
  const finished=count===work.steps.length
  const uncertain=work.published&&!finished
  const running=busy&&work.status==='running'
  const label=finished?'已完成':uncertain?'需要核对导出':running?'正在执行':
    work.status==='failed'?'执行失败':work.status==='paused'?'已暂停':'未完成'
  return {label,count,finished,uncertain,running,canResume:!busy&&!finished&&!uncertain}
}
export function createPanels(React){
  function Display(){
    const [mode,setMode]=React.useState(()=>window.localStorage.getItem('studio.chat.detail')||'minimal')
    function select(e){
      const value=e.target.value
      window.localStorage.setItem('studio.chat.detail',value)
      window.dispatchEvent(new Event('studio-chat-detail'))
      setMode(value)
    }
    return <div className="studio-detail">
      <label>执行过程<select value={mode} onChange={select}>
        <option value="minimal">简洁 · 收起已完成的操作</option>
        <option value="standard">标准 · 显示执行步骤</option>
        <option value="detailed">详细 · 展开工具记录</option>
      </select></label>
    </div>
  }
  function Progress({work,busy,draft,open}){
    const state=workflowState(work,busy)
    if(!state)return busy?<div className="studio-log studio-working" role="status">正在处理当前请求</div>:null
    const {label,count,finished,uncertain,canResume,running}=state
    return <section aria-label="最近的工作流" className="studio-log studio-run">
      <div className="studio-inline"><strong>{label} · {count}/{work.steps.length}</strong>
        <span className="studio-grow"/><small>{stamp(work.updatedAt)}</small></div>
      <p className="studio-goal">{work.task}</p>
      <details open={!finished||undefined}>
        <summary>步骤与成果</summary>
        <ol>{work.steps.map(({title,output,speaker},i)=>
          <li key={i}>{output?<details><summary>{speaker?speaker+' · ':''}{title}</summary>
            <pre>{output}</pre></details>:<span>{title} · {running&&i===count?'进行中':'待完成'}</span>}</li>)}</ol>
      </details>
      {uncertain&&<p role="alert">已请求导出，写入结果还未确认。请先核对项目文件，避免重复生成。</p>}
      <div className="studio-inline">
        {canResume&&<button className="studio-solid" onClick={()=>draft('/继续')}>从第 {count+1} 步继续</button>}
        {canResume&&<button onClick={()=>open('teams')}>切换模型</button>}
        {uncertain&&<button onClick={()=>open('changes')}>核对改动</button>}
        <span className="studio-grow"/><button onClick={()=>draft('/进度')}>在聊天中查看</button>
      </div>
    </section>
  }
  function Changes({items,draft}){
    return <div className="studio-log studio-history">
      <p className="studio-note">{items?.length?'恢复前需确认。若所选文件已另行修改，本次恢复会停止。':'这里还没有记录。点「查看改动」可查找早期检查点。'}</p>
      {items?.map(({id,number,createdAt,files,restoredPaths=[]},i)=>
        <details open={i===0||undefined} key={id}>
          <summary>记录 {number}　{stamp(createdAt)} · {files.length} 个文件</summary>
          {files.map(({path,action},idx)=><div key={idx} className="studio-change">
            <span dir="auto">{path}</span>
            <div className="studio-inline">
              <small>{restoredPaths.includes(path)?'已恢复':action==='created'?'新建':'修改'}</small>
              <span className="studio-grow"/>
              <button aria-label={'对照 '+path} onClick={()=>draft('/对照 '+number+' #'+(idx+1))}>对照</button>
              {!restoredPaths.includes(path)&&<button aria-label={'恢复 '+path} onClick={()=>draft('/恢复检查点 '+number+' #'+(idx+1))}>恢复…</button>}
            </div>
          </div>)}
          {files.length>1&&restoredPaths.length<files.length&&<button className="studio-outline" onClick={()=>draft('/恢复检查点 '+number)}>恢复此批改动…</button>}
        </details>)}
    </div>
  }
  return {Display,Progress,Changes}
}
