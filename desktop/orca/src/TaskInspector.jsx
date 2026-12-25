import {readOrigin,readResult,approvalInfo,editable,expiresAt} from './TaskRuntime.js'
import {groups} from './TaskBoard.js'

const fullTime=t=>new Date(t).toLocaleString('zh-CN',{hour12:false})
const when=t=>new Date(t).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false})
function summary(row,prompt,info){
  if(row.progress==='请求已过期')return ['请求已过期','这次请求已超过有效期。请回到原对话核对结果。','核对原操作','回到原对话','确认最新状态后再决定是否需要重试。']
  if(prompt?.body.kind==='question')return ['需要你补充信息',prompt.body.question,'你的回复','继续当前任务','回复只会发给这条请求。']
  if(info){
    const reason=prompt.body.decisionReason||prompt.body.description
    if(info.kind==='read')return [
      info.files.length===1?'允许读取'+info.files[0].split('/').at(-1)+'？':'允许读取这 '+info.files.length+' 项资料？',
      reason||'本轮需要读取你选中的资料，才能按要求核对内容。','确认本次读取范围',
      row.job?.kind==='source'?'查找原文':'继续核对资料',
      row.job?.kind==='source'?'查找匹配的原文和位置。拒绝后停止本次查找，原对话保留。':'拒绝后停止这次读取，原对话保留。后续操作需要单独确认。']
    if(info.destination)return ['允许新建 '+info.format+' 文件吗？',
      reason||'内容已生成，确认后将在下方位置创建文件。','确认新建位置','核对保存结果',
      '新建后会回读文件并报告结果。拒绝后仍可在原对话查看内容。']
    if(info.kind==='write')return [
      info.head,reason||'请核对目标位置和写入范围。','确认本次写入范围','核对写入结果',
      '允许只代表已授权。请在原对话核对执行结果和文件位置。']
    return ['允许执行这项操作吗？',reason||'请核对请求原文和工作目录，决定是否允许本次操作。',
      '本次操作','查看执行结果','只答复当前请求。后续权限需要单独确认。']
  }
  if(row.group==='history')return [row.title,'在原对话中继续提问或查看答复。','所属项目','继续对话','已打开的标签和未发送的内容会保留。']
  if(row.todo)return [row.title,'这条待办保存在原对话中。','待办状态','查看待办','打开原对话的待办面板，查看或更新进度。']
  if(row.plan?.label==='待补充')return ['需要你补充信息',row.plan.question||'请补充本次任务的要求。','当前进度','补充要求','回到原对话补充要求。原来的内容还在输入框中。']
  if(row.plan?.label==='准备分工')return ['正在准备分工','分工建议生成后，你可以先核对再决定是否开始。','当前进度','查看分工','在原对话查看或取消这次分工。']
  if(row.plan)return ['确认任务分工','可在原对话调整每一步的分工。','执行顺序','确认后开始','分工和文件权限分别确认。']
  if(row.automation&&!row.live)return [row.title,'自动化的实际运行记录。','本次运行','查看运行记录','打开自动化查看本次运行的详情和输出。']
  if(row.group==='done')return [row.title,'原会话已经结束这次执行。','执行结果','查看成果','在原对话核对完整答复、原文依据和相关文件。']
  if(row.group==='running')return [row.title,'本机助手正在处理这项任务。','当前进度','接下来','可以回到原对话查看详细进度。需要你决定时，请求会出现在清单中。']
  const text=({
    已拒绝:'本次请求已拒绝，其他请求不受影响。',已暂停:'原进度已经保留，可以先查看已完成的步骤。',
    已中断:'执行中断，建议先核对最后完成的步骤。',已停止:'任务已停止，原对话仍然保留。',
    未完成:'这次任务未完成，请核对原因后再试。',核对导出:'已授权导出，保存结果待核对。请先查看项目文件和检查点。'
  })[row.progress]||'还没有确认当前执行状态，请回到原对话核对。'
  if(!row.run&&row.job?.kind==='source'&&row.progress==='未完成')
    return [row.title,text,'失败原因','补全查找条件','回到原对话，用 @ 选择一个项目文件，再输入想查找的关键词。']
  return [row.title,text,'最近进度',row.run&&!row.run.published?'查看工作流':'检查原对话',
    row.run&&!row.run.published?'核对进度后，可在原对话发送 /继续 从未完成的步骤接着做。':'如果涉及写入，请先核实结果，避免重复操作。']
}
function scopeSummary(info){
  if(info.destination)return '新建 · '+info.destination.split('/').at(-1)
  if(info.kind!=='read')return info.head||'本次操作'
  if(info.files.length===1)return '读取 · '+info.files[0]
  return '读取 '+info.files.length+' 项 · '+info.files[0]+' 等'
}
export function createInspector(React,{Icon,env}){
  const {useState,useEffect}=React
  function Node({step,title,extra,children,anchor,id}){
    return <section className={'tb-node tb-'+step} ref={anchor} id={id} tabIndex={anchor?-1:undefined}>
      <span className="tb-spot" aria-hidden="true">{step==='first'&&<Icon name="tick"/>}</span>
      <div className="tb-line"><h3>{title}</h3>{extra}</div>
      {children}
    </section>
  }
  function Scope({row,info}){
    if(info.destination){
      const path=info.destination
      const prefix=row.project.path.replace(/\/$/,'')+'/'
      const local=path.startsWith(prefix)
      return <>
        <div className="tb-path"><Icon name="fileUp"/><div>
          <strong dir="ltr">{path.split('/').at(-1)}</strong>
          <small dir="ltr">{local?row.project.name+'/'+path.slice(prefix.length):path}</small>
        </div></div>
        <p className="tb-note"><Icon name="safe"/>仅创建这一个文件，不覆盖已有文件。</p>
        <details className="tb-raw"><summary>完整请求与绝对路径</summary><pre dir="ltr">{info.raw}</pre></details>
      </>
    }
    return <>
      {info.kind==='read'?<>
        {info.files.map((path,n)=><div className="tb-path" key={n}>
          <Icon name="file"/><div><strong>{path.split('/').at(-1)}</strong>
          <small>{path.startsWith('粘贴的文本 ')?path:row.project.name+'/'+path}</small></div>
        </div>)}
        <p className="tb-note"><Icon name="safe"/>仅限本轮读取，文件修改和命令另行确认。</p>
      </>:<pre className="tb-command" dir="ltr">{info.raw}</pre>}
      {info.kind!=='read'&&<p className="tb-note"><Icon name="folder"/>工作目录　{row.project.path}</p>}
      {info.kind==='read'&&<details className="tb-raw"><summary>完整请求与工作目录</summary><pre dir="ltr">{info.raw}</pre><p>{row.project.path}</p></details>}
    </>
  }
  function Result({row}){
    const [result,setResult]=useState('')
    useEffect(()=>{
      let live=true
      readResult(env,row).then(text=>{if(live)setResult(text)},()=>{})
      return ()=>{live=false}
    },[row.key,row.group,row.job.status,row.job.resultItemId])
    return result?<p className="tb-quote tb-excerpt">{result}</p>:null
  }
  function Status({row}){
    const steps=row.plan?.steps||row.live?.steps
    return <>
      <p>{row.group==='history'?row.project.path:row.progress}
        {row.run&&' · 已完成 '+row.run.done+' / '+row.run.total+' 步'}</p>
      {row.job?.resultItemId&&<Result key={row.job.resultItemId} row={row}/>}
      {steps?.length>0&&<ol className="tb-steps">{steps.map((s,n)=><li key={n}>
        <span>{s.status==='completed'?'已完成':s.status==='in_progress'?'进行中':n+1}</span>
        <span>{s.content||s.name}{s.role?' · '+s.role:''}</span></li>)}</ol>}
      {row.automation&&<p className="tb-note">{({manual:'手动运行',scheduled:'定时运行',event:'事件触发'})[row.automation.trigger]||'自动化记录'}
        {row.automation.occurrenceCount>1?' · 合并 '+row.automation.occurrenceCount+' 次':''}</p>}
      {row.updatedAt>0&&<p className="tb-note"><Icon name="clock"/>{fullTime(row.updatedAt)} 更新</p>}
    </>
  }
  function Original({row}){
    const [text,setText]=useState(null)
    useEffect(()=>{
      if(!row.userItemId)return
      let mounted=true
      readOrigin(env,row,row.userItemId).then(value=>{if(mounted)setText(value)},()=>{if(mounted)setText('')})
      return ()=>{mounted=false}
    },[row.profileKey,row.workspaceId,row.sessionId,row.userItemId])
    if(row.plan?.intent)return <p className="tb-quote">{row.plan.intent}</p>
    if(!row.userItemId)return <p>{row.subject||row.title}</p>
    if(text===null)return <p>正在查看原始要求…</p>
    if(!text)return <p>请在原对话查看完整要求。</p>
    return text.length>220?<details className="tb-raw"><summary>{text.slice(0,110)}…　展开原话</summary>
      <p>{text}</p></details>:<p className="tb-quote">{text}</p>
  }
  return function Inspector({row,previous,next,index,total,nextTask,select,back,open,decide,disabled,heading,
    draft,setDraft,error,now,stale}){
    const [stopping,setStopping]=useState(false)
    const scope=React.useRef(null),scopeId=React.useId()
    const prompt=row.live?.prompts[0]
    const info=prompt?.body.kind==='approval'?approvalInfo(prompt.body):null
    const question=prompt?.body.kind==='question'
    const [headline,reason,middle,last,detail]=summary(row,prompt,info)
    const expiry=expiresAt(prompt)
    const expired=expiry>0&&expiry<=now
    const choose=!expired&&!stale&&editable(prompt)&&row.progress!=='请求已过期'
    const canStop=row.group==='running'&&row.live?.working&&!!row.live.turnId&&!prompt&&!stale
    const scopeLabel=info?.kind==='read'?'允许读取一次':info?.destination?'允许新建一次':info?.kind==='write'?'允许本次写入':'允许本次操作'
    const primary=row.plan?.label==='待补充'?'回到原对话补充':row.plan?'查看并调整分工':row.todo?'打开待办':row.automation&&!row.sessionId?'查看自动化':
      row.group==='done'?'查看成果':row.group==='history'?'继续对话':row.run?'查看工作流':'回到原对话'
    const [label,icon]=groups[row.group]
    return <aside className="tb-inspector" aria-label="任务详情">
      <div className="tb-bar">
        <button className="tb-return" onClick={back} aria-label="返回清单"><Icon name="previous"/>清单</button>
        <Icon name={icon} data-tone={row.group}/><strong>{row.group==='attention'&&question?'等你回复':label}</strong>
        {total>0&&<div className="tb-cycle">
          <button aria-label="上一项" disabled={!previous||disabled} onClick={()=>select(previous)}><Icon name="previous"/></button>
          第 {index+1} / {total} 条
          <button aria-label="下一项" disabled={!next||disabled} onClick={()=>select(next)}><Icon name="next"/></button>
        </div>}
      </div>
      <div className="tb-review scrollbar-sleek">
        <div className="tb-meta"><Icon name="folder" data-folder={row.project.tone}/>
          <span title={row.project.path}>{row.project.name}</span><i>·</i>
          <span>{prompt?row.title:row.subject||'对话历史'}</span></div>
        <h2 ref={heading} tabIndex="-1">{headline}</h2>
        <p className="tb-intro">{reason}</p>
        <div className="tb-nodes">
          <Node step="first" title={row.userItemId||row.plan?.intent?'你的要求':row.group==='history'?'对话标题':'任务来源'}
            extra={row.sessionId&&<button data-open-original="" disabled={disabled} onClick={()=>open(row)}>
              查看原对话<Icon name="open"/></button>}>
            <Original row={row}/>
          </Node>
          <Node step="focus" title={middle} anchor={info?scope:undefined} id={scopeId}
            extra={expiry>0&&<span className="tb-deadline" title={fullTime(expiry)}>{expired?'已过期':when(expiry)+' 前有效'}</span>}>
            {info?<Scope row={row} info={info}/>:question&&choose?
              <textarea className="tb-answer" rows={4} value={draft} maxLength={8000} aria-label="你的回复"
                placeholder={prompt.body.freeTextInput?.placeholder||'补充这项任务需要的信息'} onChange={e=>setDraft(e.target.value)} disabled={disabled}
                onKeyDown={e=>e.stopPropagation()}/>:<Status row={row}/>}
            {prompt&&!choose&&!expired&&<p className="tb-note">请回到原对话核对完整请求。</p>}
          </Node>
          <Node step="last" title={last}><p>{detail}</p></Node>
        </div>
      </div>
      <div className="tb-decision">
        {choose&&info&&!error&&<button className="tb-scope-jump" aria-controls={scopeId} disabled={disabled}
          onClick={()=>{
            scope.current?.focus({preventScroll:true})
            scope.current?.scrollIntoView({block:'start'})
          }}>
          <span>{scopeSummary(info)}</span><b>查看范围</b><Icon name="down"/>
        </button>}
        {error?<p className="tb-fault" role="alert">{error}</p>:
          choose&&info?<p className="tb-next">{nextTask?<><span>下一项</span><b>{nextTask.title}</b><small>需单独确认</small></>:
            row.live.prompts.length>1?'同一任务还有其他请求，请逐项确认。':'本次决定只适用于这条请求。'}</p>:
          canStop&&stopping?<p>停止当前执行？已完成的操作会保留。</p>:null}
        <div className="tb-actions">
          {choose&&<button className="tb-later" data-choice="later" onClick={()=>decide('later')} disabled={disabled}>
            <Icon name="clock"/>{question?'保留草稿':'稍后处理'}</button>}
          {choose&&info?<><button className="tb-secondary" data-choice="deny" disabled={disabled}
            onClick={e=>decide('deny',e)}>拒绝</button>
            <button className="tb-primary" data-choice="once" disabled={disabled}
              onClick={e=>decide('once',e)}><Icon name="safe"/>{disabled?'处理中…':scopeLabel}</button></>:
          choose&&question?<button className="tb-primary" disabled={!draft.trim()||disabled}
            data-choice="reply" onClick={e=>decide('reply',e)}>发送回复</button>:
          canStop&&stopping?<><button className="tb-secondary" onClick={()=>setStopping(false)}>继续执行</button>
            <button className="tb-primary tb-danger" disabled={disabled} onClick={e=>decide('stop',e)}>确认停止</button></>:
          <>{canStop&&<button className="tb-later" onClick={()=>setStopping(true)}><Icon name="stop"/>停止任务</button>}
            <button className="tb-primary" disabled={disabled} onClick={()=>open(row,true)}>{primary}<Icon name="open"/></button></>}
        </div>
      </div>
    </aside>
  }
}
