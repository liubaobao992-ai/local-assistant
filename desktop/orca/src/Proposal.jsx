import {reusableJob} from './InstantPlan.js'
import {bindStudioSend,createGate} from './Submission.js'
export {studioBeforeSend,studioCanAsk} from './Submission.js'

// Use a neutral starting point when saving. Never copy names, amounts, places,
// quoted material, or one-off requirements from the conversation into storage.
const purposes=[
  [/预算|成本|财务|核算|费用|报价|会计/,'预算核算','依照本次限制逐项估算，列出合计和未确定的费用'],
  [/安全|风险|应急/,'风险评估','检查风险和遗漏，列出预防措施和替代方案'],
  [/测评|小测|试题|考试|考核/,'测评设计','围绕本次目标设计自测题和检查标准'],
  [/教练|授课|教学|学习|课程/,'学习规划','梳理学习目标，安排练习和阶段任务'],
  [/文案|撰稿|广播|写作|宣传|编辑/,'文案编辑','根据已确认的信息写成适合目标读者的文字'],
  [/研究|调研|调查|资料/,'资料分析','梳理现有材料，区分已知事实和待核实内容'],
  [/校对|审阅|核查|复核|审核|评审|校验|测试/,'独立复核','按照原始需求核对内容，标出问题并给出修正建议'],
  [/活动|策划|排期|流程|路线|规划/,'流程策划','明确目标和限制，排出可操作的流程和资源需求'],
  [/设计|视觉|创意|构思/,'方案设计','围绕任务提出可选设计，说明取舍'],
  [/汇总|总编|整合|统筹/,'成果整合','检查各部分是否一致，并整理成可用的成果']
]
// Only fully generic words may enter a preset automatically. This does not
// restrict proposed roles or the user's own edits in the save dialog.
const subjects=[
  '产品 项目 技术 工程 建筑 工业 交互 空间 平面 创意 视觉 信息 数据 软件 硬件 系统 安全 测试 开发 前端 后端 质量',
  '内容 活动 课程 试题 测评 学习 教学 语言 文案 文字 市场 品牌 运营 预算 费用 成本 财务 采购 物资 物流 设备 场地 现场 器材',
  '行程 旅行 路线 进度 流程 时间 方案 任务 需求 策略 风险 材料 资料 研究 科学 物理 声学 水下 光学 环境 生态 机械 电子 电气',
  '视频 音频 摄影 音乐 动画 图形 设计 创作 剧本 独立 综合 最终'
].join(' ').replaceAll(' ','|')
const profession=new RegExp('^(?:'+subjects+'){0,3}'+
  '(?:工程师|分析师|师|专员|顾问|教练|译员|核算|编导|设计|编辑|研究员|分析员|统筹|策划|复核|评审|规划|审核|校对|总编|领队|撰稿|设计师|规划师|核算员|分析|评估)$','u')
const genericDuty=new RegExp('^(?:估算|推算|核算|核对|制定|拟定|设计|梳理|归纳|编写|撰写|安排|分析|验证|检查|评估|拟合|测量|整理|提炼|审阅|比较|校对|模拟|测试|汇总|计算|策划|规划|校验|调试)'+
  '(?:'+subjects+'|混响|响应|运行|交付|关键|相关|潜在|总体|主要|可用|备选|实施|执行|验收|使用|培训|维护|制作|总计|总){0,3}'+
  '(?:时间|成本|参数|风险|预算|范围|费用|需求|流程|步骤|指标|方法|结构|规则|条件|策略|方案|标准|取舍|内容|要点|结果|安排|练习|材料|意见|顺序|数据|结论|通知|文案|问题|计划|清单|功能|日程|进度|场次)$','u')
export function portableSteps(steps){
  const used=new Set()
  return steps.map((s,i)=>{
    const last=i===steps.length-1
    const purpose=purposes.find(([re])=>re.test(s.name))||purposes.find(([re])=>re.test(s.role))
    let [,name,role]=purpose||[null,...(last?['成果整合','核对目标和限制']:i===0?
      ['需求分析','确定目标、可用信息和约束，形成第一版方案']:['方案完善','补足细节，提出可执行的改进方案'])]
    const builtin=reusableJob(s.name,s.role)
    if(builtin){name=builtin.name;role=builtin.role}
    else if(profession.test(s.name))name=s.name
    if(genericDuty.test(s.role))role=s.role
    if(used.has(name)){
      const base=name.replace(/(?:（[2-4]）|[2-4])$/,'')
      for(let n=2;used.has(name);n++)name=base+'（'+n+'）'
    }
    used.add(name)
    if(last&&!/整合|汇总/.test(role))role+='，汇总并交付完整成果'
    return {name,role}
  })
}
const problem=e=>String(e?.message||e).replace(/^Error invoking remote method .*?: Error: /,'')
export function createProposal(React){
  const {useState,useRef,useEffect,useLayoutEffect}=React
  function useProposal(props){
    const [view,setView]=useState(null),[mode,setMode]=useState('auto'),[simple,setSimple]=useState(false)
    const [library,setLibrary]=useState([]),info=useRef(),origin=useRef()
    const libraryOwner=useRef(null)
    const allowManual=props.model!=='studio-team'&&!props.model?.startsWith('team-')&&!props.model?.startsWith('read-')
    const canPreserve=!!(props.active&&props.ctx?.token&&allowManual&&!props.busy&&!view)
    info.current={...props,mode,simple,canPreserve,workspaceManual:true}
    const [gate]=useState(()=>createGate(()=>info.current,setView))
    const {bar,active,busy,working,ctx,transport}=props
    useLayoutEffect(()=>{
      const frame=bar.current?.closest('.app-shell-frame')
      if(!frame)return
      const update=()=>setSimple(frame.hasAttribute('data-studio-focus'))
      update()
      const observer=new MutationObserver(update)
      observer.observe(frame,{attributes:true,attributeFilter:['data-studio-focus']})
      return ()=>observer.disconnect()
    },[bar,active,ctx?.token])
    useLayoutEffect(()=>bindStudioSend(transport,gate.before),[transport,gate])
    useLayoutEffect(()=>()=>gate.cancel(false,true),[gate])
    useLayoutEffect(()=>{gate.check()})
    useEffect(()=>{
      if(!view||!active||view.phase==='saving'||view.phase==='library')return
      const timer=setInterval(gate.check,180)
      const onInput=event=>{if(event.target.closest?.('[data-native-chat-prompt-editor]'))gate.check()}
      const parent=bar.current?.closest('.studio-composer-scope')
      parent?.addEventListener('input',onInput)
      return ()=>{clearInterval(timer);parent?.removeEventListener('input',onInput)}
    },[active,view?.phase,gate])
    const phase=view?.phase
    useEffect(()=>{
      if(!active||!ctx)return
      const status=working||phase==='sending'?'进行中':phase==='planning'?'准备分工':
        phase==='ready'?'等你确认':phase==='clarify'?'待补充':''
      if(!status)return
      const change=label=>window.dispatchEvent(new window.CustomEvent('studio-plan-state',{
        detail:{id:ctx.id,label,...(label&&view&&label!=='进行中'?{
          workspaceId:transport.worktreeId,profileKey:ctx.profileKey,title:view.outcome,question:view.question,intent:gate.previewIntent(),
          steps:view.steps?.map(({name,role})=>({name,role}))
        }:{})}
      }))
      const refresh=()=>change(status)
      refresh()
      window.addEventListener('studio-check-plan',refresh)
      return ()=>{window.removeEventListener('studio-check-plan',refresh);change('')}
    },[active,ctx?.id,phase,simple,working,view?.steps,view?.question,view?.outcome,ctx?.profileKey,transport?.worktreeId])
    useEffect(()=>{
      if(!active||!view)return
      const key=e=>{
        if(e.defaultPrevented||e.isComposing||e.keyCode===229||
          document.querySelector('dialog[open],.tb-root')||e.target.closest?.('.local-pop,[role=listbox],[role=menu]')||
          info.current.composerRef.current?.isComposing?.()||
          e.target.closest?.('[data-native-chat-root]')?.querySelector('[role=listbox],.local-strip [aria-expanded=true]'))return
        if((e.metaKey||e.ctrlKey)&&!e.shiftKey&&!e.altKey&&e.key==='Enter'&&!e.repeat){
          if(view.phase==='ready'&&!view.editing&&view.steps?.length>1&&view.resolved&&!view.sourceError&&!view.submitting&&
            view.steps.every(r=>r.name.trim()&&r.role.trim())&&!e.target.closest?.('input,textarea,select,[contenteditable=true]')){
            e.preventDefault()
            e.stopPropagation()
            gate.submit()
          }
          return
        }
        if(e.key!=='Escape'||view.phase==='sending'||view.submitting)return
        e.preventDefault()
        e.stopPropagation()
        if(view.phase==='ready'&&view.editing&&view.steps?.every(r=>r.name.trim()&&r.role.trim())){
          gate.patch({editing:false,error:''})
          return
        }
        gate.cancel()
      }
      // The native editor consumes Escape at the target. Intercept only the
      // open decision, yielding to IME, popovers and file/command pickers.
      window.addEventListener('keydown',key,true)
      return ()=>window.removeEventListener('keydown',key,true)
    },[active,simple,view])
    useEffect(()=>{
      if(!active||!ctx)return
      let live=true
      const refresh=()=>props.call('planLibrary',{type:'list'}).then(rows=>{
        if(live)setLibrary(rows||[])
      },()=>{if(live)setLibrary([])})
      refresh()
      const preserve=e=>{
        if(e.defaultPrevented||!info.current.canPreserve||info.current.ctx?.token!==ctx.token||
            e.target.closest?.('[data-native-chat-root]')!==pane||
            !Array.isArray(e.detail?.steps)||e.detail.steps.length<2||e.detail.steps.length>4)return
        e.preventDefault()
        const steps=portableSteps(e.detail.steps)
        origin.current=e.target
        libraryOwner.current=ctx.token
        gate.show({phase:'saving',title:steps.map(s=>s.name).join(' · ').slice(0,48),steps,editing:true})
      }
      const pane=bar.current?.closest('[data-native-chat-root]')
      pane?.addEventListener('studio-preserve-plan',preserve)
      window.addEventListener('studio-library-change',refresh)
      return ()=>{live=false;pane?.removeEventListener('studio-preserve-plan',preserve);window.removeEventListener('studio-library-change',refresh)}
    },[active,simple,ctx?.token,gate])
    // The same mounted composer can be reused when switching chats.
    // Don't expose another chat's unsaved title or library controls there.
    useLayoutEffect(()=>{
      if((phase==='saving'||phase==='library')&&
        (!active||!allowManual||!ctx?.token||libraryOwner.current!==ctx.token))gate.cancel(false)
    },[active,allowManual,ctx?.token,phase,gate])
    async function updateLibrary(data){
      if(!ctx||!active||view?.submitting)return
      gate.patch({submitting:true,error:''})
      try{
        const rows=await props.call('planLibrary',data)
        if(info.current.ctx?.token!==ctx.token||!info.current.active)return
        setLibrary(rows)
        window.dispatchEvent(new window.Event('studio-library-change'))
        if(data.type==='save'){
          gate.cancel(false)
          props.notice(info.current.simple?'分工已保存。在「'+(mode==='direct'?'直接回答':'自动判断')+'」里可再次使用。':'分工已保存。下次打开「分工协作」即可使用。')
          const source=origin.current
          requestAnimationFrame(()=>{
            if(source?.isConnected&&info.current.canPreserve&&info.current.ctx?.token===ctx.token)
              source.focus({preventScroll:true})
          })
        }else gate.patch({removing:null,submitting:false})
      }catch(e){if(info.current.ctx?.token===ctx.token)gate.patch({error:problem(e),submitting:false})}
    }
    return {view,simple,canPlan:simple&&allowManual,allowManual,canPreserve,mode,library,active,busy,connect:props.connect,...gate,
      save:()=>updateLibrary({type:'save',title:view.title,steps:view.steps}),
      remove:id=>updateLibrary({type:'delete',id}),
      openLibrary:()=>{
        libraryOwner.current=ctx?.token
        gate.show({phase:'library'})
      },
      selectMode(value){gate.cancel(false);setMode(value);gate.focus()}}
  }

  function SymbolIcon({name,size=16}){
    const path={people:'M5 19v-1a6 6 0 0 1 12 0v1M15 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M18 4a3.5 3.5 0 0 1 0 6.4M19 13q3 1 3 5',
      up:'M12 20V5m-6 6 6-6 6 6',down:'M12 4v15m-6-6 6 6 6-6',close:'m6 6 12 12M18 6 6 18',
      add:'M5 12h14M12 5v14',addFile:'M18 13v5m-2.5-2.5h5M10 4v6H4m16 0V7l-3-4H9L4 8v12h8',
      edit:'m14 6 4 4M5 15 16 4a2.8 2.8 0 0 1 4 4L9 19l-5 1z',go:'M5 12h14m-6-6 6 6-6 6',
      book:'M5 4a2 2 0 0 1 2-2h12v20l-7-5-7 5z',
      wait:'M21 12a9 9 0 1 1-9-9',help:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9 9a3 3 0 1 1 4 3q-1 .6-1 2m0 3h.01'}
    return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={path[name]||path.people}/></svg>
  }
  function Editor({flow,save}){
    const {view:{steps,requirement,title},patch}=flow
    const revise=(index,change)=>patch({steps:steps.map((s,i)=>i===index?{...s,...change}:s),error:''})
    function move(index,by){
      const next=steps.slice()
      next.splice(index+by,0,...next.splice(index,1))
      patch({steps:next,error:''})
      requestAnimationFrame(()=>document.querySelector('.sp-card [aria-label="第 '+(index+by+1)+' 步角色"]')?.focus())
    }
    return <div className="sp-editor">
      {save&&<label>分工名称<input value={title} maxLength={48} onChange={e=>patch({title:e.target.value,error:''})}/></label>}
      {steps.map(({name,role},i)=><div className="sp-edit-row" key={i}>
        <span className="sp-number">{i+1}</span>
        <input aria-label={'第 '+(i+1)+' 步角色'} maxLength={24} placeholder="谁来做" value={name} onChange={e=>revise(i,{name:e.target.value})}/>
        <div className="sp-row-actions">
          {['up','down','close'].map((key,k)=><button key={key} type="button" aria-label={['上移','下移','删除'][k]+'第 '+(i+1)+' 步'}
            disabled={k===0?i===0:k===1?i===steps.length-1:steps.length<=(save?2:1)}
            onClick={()=>k===2?patch({steps:steps.filter((_,n)=>n!==i),error:''}):move(i,k===0?-1:1)}>
            <SymbolIcon name={key}/></button>)}
        </div>
        <textarea aria-label={'第 '+(i+1)+' 步职责'} placeholder="这一步要交付什么" maxLength={240} rows={2} value={role}
          onChange={e=>revise(i,{role:e.target.value.replace(/[\r\n]+/g,' ')})}/>
      </div>)}
      {steps.length<4&&<button className="sp-text" type="button" onClick={()=>{
        patch({steps:[...steps,{name:'',role:''}],error:''})
        requestAnimationFrame(()=>document.querySelector('.sp-card [aria-label="第 '+(steps.length+1)+' 步角色"]')?.focus())
      }}><SymbolIcon name="add"/>增加一步</button>}
      {!save&&steps.length>1&&<label>补充总要求 <small>仅限这次</small>
        <textarea aria-label="补充总要求" maxLength={500} rows={2} value={requirement} placeholder="例如，给第一次接触这个话题的人看"
          onChange={e=>patch({requirement:e.target.value.replace(/[\r\n]+/g,' ')})}/></label>}
    </div>
  }

  function Proposal({flow,memoryActive=false,openTeams}){
    const {view:v,patch,cancel,submit}=flow
    const title=useRef(),scroll=useRef()
    const stepId=React.useId()
    function showDuty(index){
      // Keep the draft, the transcript and any neighbouring split pane still.
      const pane=scroll.current
      const row=pane?.querySelector('.sp-steps')?.children[index]
      if(!row)return
      row.focus({preventScroll:true})
      pane.scrollTop+=row.getBoundingClientRect().top-pane.getBoundingClientRect().top-10
    }
    const phase=v?.phase
    const [slow,setSlow]=useState(false)
    useEffect(()=>{
      setSlow(false)
      if(phase==='planning'){
        const timer=setTimeout(()=>setSlow(true),9000)
        return ()=>clearTimeout(timer)
      }
    },[phase])
    useLayoutEffect(()=>{
      if(!title.current)return
      if(scroll.current)scroll.current.scrollTop=0
      if(phase!=='armed'&&phase!=='sending')title.current.focus({preventScroll:true})
    },[phase,v?.editing,v?.error])
    if(!v||!flow.active)return null
    if(phase==='armed')return <section className="sp-inline" role="status">
      <SymbolIcon name="people"/><span>{v.preset?'使用「'+v.preset+'」。':''}写下想完成的事，发送后先看分工。</span>
      <button type="button" onClick={()=>cancel()}>取消</button>
    </section>
    const ready=phase==='ready',save=phase==='saving',list=phase==='library'
    const single=ready&&v.steps.length===1
    const offline=ready&&!v.resolved
    const waiting=phase==='sending'||v.submitting||v.checking
    const lowMemory=phase==='error'&&v.error?.includes('内存不足')
    const settingsFirst=lowMemory&&!memoryActive
    const connection=<button type="button" className={settingsFirst?'sp-primary':''} onClick={()=>{cancel(false);flow.connect?.()}}>
      {lowMemory?'模型与权限':'连接帮助'}</button>
    const usable=!(ready||save)||single||v.steps.every(row=>row.name.trim()&&row.role.trim())&&(!save||v.title.trim())
    const heading=ready?(v.editing?'调整分工':v.adjusted?'调整后的分工':v.preset?'复用「'+v.outcome+'」':'你会得到'+v.outcome.replace(/^你(?:将|会)?得到[：:\s]*/u,'')):
      {planning:v.checking?'正在检查本机连接':'本机模型正在细化分工',sending:'正在提交本次需求',error:'暂时没有生成分工',single:'这件事可以直接回答',
        clarify:v.question,saving:'保存为通用分工',library:'已保存的分工'}[phase]
    const label=save?'保存分工':list?'已保存的分工':ready?'建议分工':'本次需求'
    return <section className="sp-card" data-phase={phase} data-review={!save&&!list||undefined} aria-label={label}
      onKeyDown={e=>{if(e.key!=='Escape')e.stopPropagation()}}>
      <div className="sp-scroll scrollbar-sleek" ref={scroll}>
        <div className="sp-heading" tabIndex={-1} ref={title}>
          {ready&&!v.editing&&!single&&!offline&&!v.error&&!v.sourceError&&
            <div className="sp-outline" role="group" aria-label="按顺序查看分工">
              <div><strong>{v.steps.length} 步分工</strong><span>点角色看职责</span></div>
              <ol role="list">
                {v.steps.map((step,i)=><li key={i}>
                  <button type="button" aria-controls={stepId+'-'+i} disabled={waiting}
                    aria-label={'查看第 '+(i+1)+' 步「'+step.name+'」的职责'}
                    onClick={()=>showDuty(i)}>{step.name}</button>
                </li>)}
              </ol>
            </div>}
          <span className={'sp-symbol'+(phase==='planning'||phase==='sending'?' sp-wait':'')}>
            <SymbolIcon name={phase==='planning'||phase==='sending'?'wait':save||list?'book':ready?'people':'help'} size={19}/>
          </span>
          <h3 aria-live="polite">{heading}</h3>
        </div>
        {v.error&&<p className="sp-error" role="alert">{lowMemory&&memoryActive
          ?'省内存模式已开启，当前可用内存仍不足。原文已保留，请稍后重试。':v.error}</p>}
        {phase==='planning'&&<p role="status">{v.checking?'只检查可用模型，保留你选的分工。':slow?'本机模型还在准备建议，可以继续等，也可以直接回答。':'只用本次需求细化，可能需要几十秒。可以随时用原分工。'}</p>}
        {phase==='sending'&&<p role="status">请稍候，正在交给当前聊天。</p>}
        {v.question&&phase!=='clarify'&&<p>{v.question}</p>}
        {ready&&!v.editing&&<>
          {offline&&<p className="sp-offline" role="status">本机模型未连接。现在可以先调整分工，连接后再确认。</p>}
          {!v.adjusted&&<p className="sp-reason">{v.reason}</p>}
          <ol className="sp-steps" aria-label="建议的执行顺序">
            {v.steps.map((step,i)=><li key={i} id={stepId+'-'+i} tabIndex={-1}>
              <span className="sp-number">{i+1}</span>
              <strong>{step.name}</strong>
              <span>{step.role}</span>
            </li>)}
          </ol>
          {v.requirement&&<p className="sp-requirement"><strong>补充要求</strong>　{v.requirement}</p>}
        </>}
        {save&&<p>只保存下面的名称和职责，不附带原需求和文件。请核对通用说法，补充需要保留的专业分工。</p>}
        {v.editing&&<fieldset disabled={waiting}><Editor flow={flow} save={save}/></fieldset>}
        {ready&&<p className="sp-limit">{single?'只剩一步，将直接回答原需求。':<>
          {v.steps.some(s=>s.name==='分配规划员')?'本机分':'同一本机模型分'} {v.steps.length} 步完成{v.steps.at(-1).name.trim()?'，由'+v.steps.at(-1).name+'汇总':''}。
          {v.files?'读取附件和导出文件会另行询问。':'结果留在聊天里，不会对外发送。'}</>}</p>}
        {ready&&!v.editing&&!v.adjusted&&!v.sourceError&&(v.instant||v.refined)&&<div className="sp-option">
          <span>{v.refined?'模型细化':offline?'离线预览':'即时分工'}</span>
          {v.refined?<button type="button" disabled={waiting} onClick={flow.restore}>用原分工</button>:
          !offline&&v.canRefine&&<button type="button" disabled={waiting} onClick={flow.refine}
            title="根据这次的要求再拟一份分工，可能需要几十秒。原分工可以找回。">用模型细化</button>}
        </div>}
        {list&&<>
          <p>选择后会结合当前输入重新确认。不会自动开始或改动固定团队。</p>
          {!flow.library.length&&<p>完成一次分工后，在结果旁点「保存分工」，下次就能直接选用。</p>}
          {openTeams&&flow.library.length>0&&<button className="sp-text" type="button" disabled={waiting}
            onClick={()=>{cancel(false);openTeams()}}><SymbolIcon name="people"/>在自定义团队中沿用分工</button>}
          {flow.library.map(item=><div key={item.id} className="sp-saved">
            <button type="button" className="sp-pick" onClick={()=>{cancel(false);flow.manual(item)}}>
              <strong>{item.title}</strong><small>{item.steps.map(x=>x.name).join(' → ')}</small>
            </button>
            {item.id===v.removing?<><button disabled={waiting} type="button" onClick={()=>flow.remove(item.id)}>确认移除</button>
              <button type="button" onClick={()=>patch({removing:null})}>保留</button></>:
              <button type="button" onClick={()=>patch({removing:item.id})} aria-label={'移除'+item.title}>移除</button>}
          </div>)}
        </>}
      </div>
      {phase!=='sending'&&<div className="sp-actions">
        {v.sourceError&&<button type="button" className="sp-primary" onClick={()=>cancel()}>返回编辑</button>}
        {offline&&!v.sourceError&&<button type="button" disabled={waiting} className="sp-primary" onClick={flow.reconnect}>
          {v.checking?'正在检查…':'重新检查连接'}</button>}
        {offline&&!v.editing&&connection}
        {ready&&!offline&&!single&&!v.sourceError&&<button type="button" className="sp-primary" data-shortcut="⌘↵" aria-keyshortcuts="Meta+Enter" title="按此分工开始（⌘↵）" disabled={waiting||!usable} onClick={()=>submit()}>
          {v.submitting?'正在提交…':'按此分工开始'}<SymbolIcon name="go"/></button>}
        {save&&<button type="button" className="sp-primary" disabled={waiting||!usable} onClick={flow.save}>保存分工</button>}
        {ready&&!single&&!v.sourceError&&<button type="button" disabled={waiting||v.editing&&!usable} onClick={()=>patch({editing:!v.editing,error:''})}>
          {!v.editing&&<SymbolIcon name="edit"/>}{v.editing?'完成调整':'调整分工'}</button>}
        {phase==='error'&&<>
          {settingsFirst&&connection}
          <button type="button" className={settingsFirst?'':'sp-primary'} onClick={flow.retry}>重试</button>
          {!settingsFirst&&connection}
        </>}
        {['single','clarify'].includes(phase)&&<button className={phase==='clarify'?'sp-primary':''} type="button" onClick={()=>cancel()}>继续补充</button>}
        {(v.refining||v.refined&&!ready)&&<button type="button" onClick={flow.restore}>用原分工</button>}
        {!save&&!list&&!offline&&!v.sourceError&&<button type="button" disabled={waiting} className={single||phase==='single'?'sp-primary':''}
          onClick={()=>submit(true)}>直接回答</button>}
        {!v.sourceError&&<button type="button" disabled={waiting} className="sp-cancel" onClick={()=>cancel()}>{list?'关闭':'取消'}</button>}
      </div>}
    </section>
  }
  return {useProposal,Proposal,SymbolIcon}
}
