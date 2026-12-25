import topics from './guide.json'
import {nextSend} from './Submission.js'
import {quoteSample,weeklySample} from './SceneText.js'
export const lessons=topics
export const excerptExample={
  draft:'学习计划：每天观察一种光线，拍三张相同主体的照片，对比阴影和色彩。\n自测题：选出最满意的一张。如果换个时间拍，主体和背景会有什么变化？',
  section:2,example:true
}
// Short instructions live at the point where the action is taken. Only a
// command name and whether its arguments exist are retained, never the draft.
const directions={
  '文稿':['生成文稿','在后面写主题和要点，再点发送。会先预览 Word 文稿。','为读书会写一份换书通知。周六下午两点在社区图书室，每人带一本书。'],
  '表格':['生成表格','在后面粘贴数据并写明列名，再点发送。会先预览 Excel 表格。','用物品、数量、单价三列做表。签字笔 12 支，每支 3.5 元。文件夹 20 个，每个 2 元。'],
  '纪要':['会议纪要','在后面粘贴会议记录，点发送提取分工和截止日期。','试用会定在下周三。小周周五前交邀请名单，小何周一确认场地。预算待定。'],
  '比价':['对比报价','输入 @ 选择至少两份报价，再点发送。会先请求读取附件。'],
  '清单':['文件清单','输入 @ 选择项目文件或文件夹，点发送预览清单。'],
  '复核':['复核附件','输入 @ 选取文件，写明要核对的内容，再点发送。'],
  '协作':['分步复核','在后面写下要核对的问题，贴入原文和草稿，再点发送。',quoteSample],
  '请教':['请教一次','输入 @ 选择助手，再写问题。发送后只请它参与这一轮。'],
  '会诊':['按需咨询','在后面写问题和关注点，点发送后允许只读当前项目。'],
  '工作流':['运行工作流','写下本次任务，再点发送。新任务将替换本聊天的上次进度。'],
  '重跑':['重做一步','核对步骤编号，按需补充要求和附件，再点发送。'],
  '继续':['继续工作流','点发送从未完成的步骤继续。不会重做已完成的步骤。'],
  '进度':['查看进度','点发送查看上次工作流执行到哪一步。'],
  '出处':['查看出处','输入 @ 选一个项目文件，再输入要查找的关键词。'],
  '检索':['检索本机资料','在后面输入关键词，再点发送。首次使用请先建立索引。'],
  '索引':['建立索引','点发送，确认后会读取本项目资料并在本机建立索引。'],
  '清除索引':['清除索引','点发送，再确认是否移除索引。源文件会保留。'],
  read:['只读分析','写明项目中要查什么，点发送。只读当前项目。'],
  '审阅':['审阅代码','写下关注点，点发送后只读检查当前 Git 分支。'],
  write:['修改项目','写明要改的文件和要求，再点发送。授权后才可修改文件。'],
  '验收':['修改并验收','写下修改目标和验收标准，再点发送并检查授权范围。'],
  mac:['操作 Mac','写明应用、窗口和动作，点发送后会分别请求查看和操作权限。'],
  '检查点':['查看检查点','点发送查看本聊天的文件改动和编号。'],
  '对照':['对照文件','在后面输入项目内的相对路径，点发送比较差异。'],
  '恢复检查点':['恢复文件','在后面输入检查点编号，点发送后需再次确认恢复。'],
  '竞技场':['比较代码方案','写下同一任务的目标，再点发送。确认后会创建独立工作树。'],
  '方案':['查看候选','点发送查看本聊天的候选方案和编号。'],
  '采纳':['采纳候选','写下方案编号，点发送后会另行请求合入。'],
  '诊断':['会话信息','点发送查看当前助手、模型和权限。'],
  '扩展':['查看扩展','点发送查看当前项目可用的扩展。'],
  '服务':['MCP 服务','点发送查看已接入的服务，连接与调用需另行确认。'],
  '规则':['命令规则','点发送查看本机命令的审批规则。'],
  '帮助':['命令帮助','点发送查看可用命令及示例。'],
  '导入旧记录':['导入聊天记录','请先检查下方内容。点发送后会成为本聊天的上下文。'],
  '仅对话':['仅对话','确认内容后，点输入框右下角的发送按钮。不会读取文件。']
}
export function commandHint(text,team=false,record){
  if(typeof text!=='string'||!text.startsWith('/'))return null
  const name=text.slice(1,24).split(/\s/u,1)[0]
  if(!Object.hasOwn(directions,name))return null
  const [title,message,example]=directions[name]
  const hasText=!!text.slice(1+name.length).trim()
  const needsSingle=team&&['会诊','审阅','write','验收','mac'].includes(name)
  const attachment=['比价','复核','清单','出处','请教'].includes(name)
  const filled=hasText&&example&&name!=='协作'
  let advice=message
  if(name==='出处'){
    let count=0
    for(const line of record?.document?.content||[]){
      for(const part of line.content||[])if(part.type==='nativeChatFileReference')count++
    }
    if(count===1)advice='输入关键词，再点发送。允许读取后，本机会列出原文和行号，无需等待模型。'
    if(count>1)advice='查原文时只选一份文件，请移除多余的引用。'
  }
  const hint=needsSingle?'此操作只支持单聊。先切回单聊，再补充要求并发送。':
    filled?'检查内容后点发送。结果会先预览，确认后才新建文件。':
    name==='协作'?(hasText?'检查材料后点发送，将依次整理、核对、成稿。':message)+
      (team?'仅这次按当前团队分工。':'仅这次使用同一个本机模型分步处理。'):advice
  return {name,title,hint,example:!hasText&&example||'',attachment,needsSingle}
}
export const reviewExample='/协作 '+directions['协作'][2]
export function createGuidance(React,{Window,Glyph}){
  const {useState,useRef,useLayoutEffect}=React
  function Guide({close,start}){
    const [current,setCurrent]=useState(lessons[0])
    const [detail,setDetail]=useState(false)
    const [query,setQuery]=useState('')
    const menu=useRef(null),head=useRef(null),searchRef=useRef(null),listRef=useRef(null)
    const filter=query.trim().toLowerCase()
    const visible=filter?lessons.filter(row=>
      (row.title+' '+row.path+' '+row.intro+' '+row.steps.join(' ')).toLowerCase().includes(filter)):lessons
    const active=visible.includes(current)?current:(visible[0]||current)
    function show(row){setDetail(true);setCurrent(row)}
    function back(){setDetail(false);requestAnimationFrame(()=>menu.current?.querySelector('[aria-current=true]')?.focus())}
    useLayoutEffect(()=>{
      if(detail&&!menu.current?.offsetWidth)head.current?.focus({preventScroll:true})
      if(head.current)head.current.parentElement.scrollTop=0
    },[active,detail])
    return <Window type="guide" title="使用指南" close={close} escape={()=>{
      if(query&&document.activeElement===searchRef.current){setQuery('');return}
      if(detail&&!menu.current?.offsetWidth)back();else close()
    }}>
      <div className="sd-heading">
        {detail&&<button className="sd-icon sd-small-only" aria-label="返回指南目录" onClick={back}><Glyph name="left"/></button>}
        <Glyph name="book" size={18}/><h2>使用指南</h2><span className="sd-gap"/>
        <button className="sd-icon" aria-label="关闭使用指南" onClick={close}><Glyph name="close" size={18}/></button>
      </div>
      <div className="sd-library" data-detail={detail}>
        <aside ref={menu} aria-label="指南目录">
          <label className="sd-search"><Glyph name="search"/>
            <input ref={searchRef} type="search" aria-label="查找使用指南" placeholder="查找指南或操作" value={query}
              onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{
                if(e.nativeEvent.isComposing)return
                if(e.key==='Escape'&&query){e.preventDefault();e.stopPropagation();setQuery('')}
                if(e.key==='Enter'&&visible.length){e.preventDefault();show(visible[0])}
                if(e.key==='ArrowDown'){e.preventDefault();(listRef.current?.querySelector('[aria-current=true]')||listRef.current?.querySelector('[data-guide]'))?.focus()}
              }}/>
          </label>
          <div className="sd-index scrollbar-sleek" ref={listRef} onKeyDown={e=>{
            if(!['ArrowUp','ArrowDown'].includes(e.key)||e.nativeEvent.isComposing)return
            const els=[...e.currentTarget.querySelectorAll('[data-guide]')]
            const idx=els.indexOf(e.target)
            if(idx<0)return
            e.preventDefault()
            if(e.key==='ArrowUp'&&idx===0)searchRef.current?.focus()
            else{
              const nextIdx=Math.max(0,Math.min(els.length-1,idx+(e.key==='ArrowDown'?1:-1)))
              els[nextIdx]?.focus()
              if(visible[nextIdx])setCurrent(visible[nextIdx])
            }
          }}>
            {!visible.length&&<p>没有匹配的指南。</p>}
            {filter?visible.map(row=><button key={row.id} type="button" data-guide={row.id} data-autofocus={row===lessons[0]}
              tabIndex={row===active?0:-1} aria-current={row===active?'true':undefined} onClick={()=>show(row)}>
              <Glyph name={row.icon}/><span>{row.title}</span>
            </button>):[
              ['分工与协作',['plan','review','crew']],
              ['核对与整理',['proof','excerpt','notes','drafts']],
              ['模板与本机模型',['sheet','compare','gallery','teams']]
            ].map(([groupTitle,ids])=>{
              const items=ids.map(id=>visible.find(r=>r.id===id)).filter(Boolean)
              return items.length?<section key={groupTitle}><h3>{groupTitle}</h3>
                {items.map(row=><button key={row.id} type="button" data-guide={row.id} data-autofocus={row===lessons[0]}
                  tabIndex={row===active?0:-1} aria-current={row===active?'true':undefined} onClick={()=>show(row)}>
                  <Glyph name={row.icon}/><span>{row.title}</span>
                </button>)}</section>:null
            })}
          </div>
        </aside>
        <div className="sd-detail">
          <div className="sd-flow scrollbar-sleek">
            <h3 ref={head} tabIndex={-1}>{active.title}</h3>
            <p className="sd-guide-path">{active.path}</p>
            <p>{active.intro}</p>
            <ol>{active.steps.map((step,i)=><li key={i}>{step}</li>)}</ol>
            <p className="sd-guide-note">{active.note}</p>
          </div>
          <div className="sd-footer"><small>不会自动发送</small><span className="sd-gap"/>
            <button className="sd-primary" onClick={()=>start(active.id)}>{active.cta}<Glyph name="arrow"/></button>
          </div>
        </div>
      </div>
    </Window>
  }
  function PromptHint({composerRef,bar,active,sessionId,team,choose,sample,clearMode,blocked,crew,offline,personalize,direction,mode}){
    const [current,setCurrent]=useState(null)
    const [occupied,setOccupied]=useState(false)
    const [exampleScene,setExampleScene]=useState('')
    const [hidden,setHidden]=useState('')
    useLayoutEffect(()=>{
      if(!active){setCurrent(null);setExampleScene('');return}
      let handle=0,timer
      function predict(){
        const editor=composerRef.current
        if(editor?.isComposing?.())return
        const hint=nextSend(editor?.studioDraft?.(),sessionId,mode)
        direction(prev=>prev?.sessionId===sessionId&&prev.mode===mode&&prev.kind===hint.kind&&
          prev.detail===hint.detail&&prev.count===hint.count?prev:{...hint,mode,sessionId})
      }
      const update=()=>{
        handle=0
        const editor=composerRef.current
        if(editor?.isComposing?.())return
        const state=editor?.studioDraft?.()
        const value=state?.sessionId===sessionId&&!state.goal?state.input?.value:''
        const rich=!!(state?.images||state?.reply||state?.staged||state?.record?.targetSelection||
          state?.record?.images?.length||Object.keys(state?.record?.pastedTextFiles||{}).length)
        setOccupied(!!state?.input?.value||!!state?.goal||rich)
        setExampleScene(rich?'':value===reviewExample?'review':team&&value===weeklySample?'weekly':'')
        if(direction){
          clearTimeout(timer)
          if(!value||rich||state?.goal)predict()
          else timer=setTimeout(predict,160)
        }
        const hint=commandHint(value,team,state?.record)
        setCurrent(previous=>previous?.name===hint?.name&&previous?.hint===hint?.hint&&previous?.example===hint?.example?previous:hint)
        setHidden(previous=>previous===hint?.name?previous:'')
      }
      const schedule=()=>{if(!handle)handle=requestAnimationFrame(update)}
      const parent=bar.current?.closest('.studio-composer-scope')
      if(!parent)return
      // Observe the native editor for undo, restore and programmatic changes.
      // Read only its native handle; do not parse the rendered text or tokens.
      const observer=new MutationObserver(events=>{
        if(events.some(e=>e.target.parentElement?.closest('[data-native-chat-prompt-editor]')||
             e.target.matches?.('[data-native-chat-prompt-editor]')))schedule()
      })
      observer.observe(parent,{subtree:true,childList:true,characterData:true})
      parent.addEventListener('input',schedule)
      parent.addEventListener('compositionend',schedule)
      schedule()
      return ()=>{
        clearTimeout(timer);cancelAnimationFrame(handle);observer.disconnect()
        parent.removeEventListener('input',schedule)
        parent.removeEventListener('compositionend',schedule)
      }
    },[sessionId,active,team,direction,mode])
    if(!active)return null
    const replace=personalize&&!offline&&exampleScene&&<button type="button" data-personalize={exampleScene}
      disabled={blocked} onClick={()=>personalize(exampleScene,'sample')}>换成我的材料</button>
    const connect='先点「查看连接步骤」，连上本机模型后再发送。'
    if((!current||current.name===hidden)&&crew)return <div className="sd-team-current sd-hintline" data-compact={crew.compact||undefined}>
      <div role="status"><strong>{crew.rolesAsTitle&&!crew.compact?'固定分工':crew.title}</strong>{crew.compact&&!offline?'下一条仍按此分工。':<>
        {crew.summary}<span>{offline?connect:occupied?'核对内容后点发送。':'写好任务后点发送。'}</span></>}</div>
      {!occupied&&crew.example&&<>
        {!offline&&personalize&&<button type="button" disabled={blocked} onClick={()=>personalize('weekly','empty')}>填入本周记录</button>}
        {!crew.compact&&<button type="button" disabled={blocked} onClick={()=>crew.fill(crew.example)}>填入周报示例</button>}
      </>}
      {exampleScene==='weekly'&&crew.example&&replace}
      <button type="button" onClick={()=>choose(null,'auto')} disabled={blocked}>切回单聊</button>
    </div>
    if(!current||current.name===hidden)return null
    const needsConnection=offline&&!current.needsSingle&&['协作','文稿','表格','纪要','请教','会诊','工作流','仅对话','审阅'].includes(current.name)
    return <div className="sd-hintline">
      <div role="status"><strong>{crew?crew.title+' · ':''}{current.title}</strong><span>{needsConnection?connect:current.hint}</span></div>
      {exampleScene==='review'&&replace}
      {(current.needsSingle||crew)&&<button type="button" disabled={blocked} onClick={()=>choose(null,'auto')}>切回单聊</button>}
      {!current.needsSingle&&current.example&&<button type="button" onClick={()=>sample(current.name,current.example)}>填入示例</button>}
      <button type="button" title="去掉开头的指令，保留后面的内容" onClick={()=>clearMode(current.name)}>移除指令</button>
      <button type="button" aria-label="隐藏操作提示" title="隐藏操作提示" onClick={()=>setHidden(current.name)}><Glyph name="close" size={14}/></button>
    </div>
  }
  return {Guide,PromptHint}
}
