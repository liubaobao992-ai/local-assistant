import {createProposal} from './Proposal.jsx'
import {createChatMemoryTools} from './ChatMemory.jsx'
export {studioBeforeSend,studioCanAsk} from './Proposal.jsx'
import {createDeviceRelay,sharedTranscript} from './Companion.jsx'
export {sharedTranscript,deviceProgress} from './Companion.jsx'
import {automaticDiscussion,createTeams,rolesAsTitle,teamSummary,weeklyExample,weeklySetup} from './Teams.jsx'
export {teamSummary,weeklyExample}
export {memberOrder} from './Teams.jsx'
import {projectReference,projectLabel,projectStartKind,watchDraftCaret} from './Workspace.js'
import {createDraftTools} from './Drafts.jsx'
import {createDesk,latestQuestion,latestReply,replyLength,shorteningRequest,reviewPair,answerSeed,factReview,missingToolDraft,recoveryQuestion} from './Desk.jsx'
import {reviewExample,excerptExample} from './Guidance.jsx'
export {commandHint,lessons} from './Guidance.jsx'
export {selectTasks,latestQuestion,latestReply,sampleNotes,reviewPair} from './Desk.jsx'
export {locateMark} from './ProofPanel.jsx'
import {createPanels,workflowState} from './Panels.jsx'
import {createPreferences} from './Preferences.jsx'
export {workflowState}
// Pass the local toolbar through React, keeping Orca's composer, mention
// editor, keyboard and attachment ownership intact in every tab and split.
let slot
export function createStudioSlot(React){
  slot??=React.createContext(null)
  return function StudioSlot(){return React.useContext(slot)}
}
// Mounted by Orca's NativeChatStructuredDockFooter in ordinary chats and Bot chats.
// It never renders a separate composer, transcript, window or navigation shell.
// Each tool has one owner. Search also indexes the short explanation and legacy terms.
export const menuGroups=[
  {id:'tools', title:'工具', note:'生成文件、比价、整理资料', rows:[
    ['文稿','生成文稿','确认后新建 Word 文档','/文稿 ','docx 报告 周报 写作'],
    ['表格','生成表格','确认后新建 Excel 表格','/表格 ','xlsx 电子表格 数据表'],
    ['纪要','会议纪要','提取决定与待办，可导出 Word','/纪要 ','会议记录 会议总结'],
    ['比价','报价对比','核对报价、运费和额外费用','/比价 ','比较价格 供应商 差价 隐藏费用'],
    ['清单','文件清单','确认后导出 Excel 文件清单','/清单 ','目录 文件列表'],
    ['复核','复核资料','对照附件检查遗漏与矛盾','/复核 ','核对 校对'],
  ]},
  {id:'writing',title:'输入辅助',rows:[
    ['notes','随手整理','从一段文字中挑出待办，本机识别',null,'行动项 购物清单 待办提取'],
    ['proof','发前核对','用本机规则检查数字、日期和承诺',null,'承诺 核查 金额 检查草稿 对照原文'],
    ['aside','临时提问','单独询问本机模型，可带回答复',null,'插问 旁聊 /btw /side'],
    ['drafts','草稿箱','暂存或恢复当前聊天的文字',null,'草稿 暂存 ⌘S'],
  ]},
  {id:'collab', title:'协作与流程', note:'分步复核、请教助手、工作流', rows:[
    ['together','分工协作','按需求预览分工，或使用已保存的团队',null,'分工 小组协作 修订稿 检查一份草稿 审校 编辑 一起写周报 智能分工 角色'],
    ['协作','分步复核','本轮依次梳理、对照、成稿。单聊用同一本机模型','/协作 ','多人'],
    ['请教','请教助手','用 @ 指定助手，只在本轮回答','/请教 ','bot agent'],
    ['会诊','专家会诊','单聊时按需咨询专家，可只读当前项目','/会诊 '],
    ['steps','工作流','编辑步骤、套用模板或重做其中一步',null,'SOP /工作流 /重跑'],
    ['newbot','新建助手（Bot）','创建独立本机机器人助手，用于多角色协作或单独对话',null,'新建机器人 新建bot 创建机器人 创建助手 bot agent 多bot 助手'],
    ['crew','自定义团队','反复按固定职责分工时使用，持续到切回单聊',null,'编辑成员 编队 智能体 分工 圆桌 讨论 点名 独立作答 辩论 自治 本机小组'],
  ]},
  {id:'library', title:'资料与检索', note:'查原文、检索资料库、管理索引', rows:[
    ['出处','查看出处','用 @ 选择一份文件，输入关键词定位原文','/出处 '],
    ['检索','检索资料','在已建立的本机索引里搜索关键词','/检索 '],
    ['索引','建立索引','确认后读取项目资料，建立本地搜索索引','/索引'],
    ['清除索引','清除索引','确认后移除项目索引，保留源文件','/清除索引'],
  ]},
  {id:'project', title:'项目与电脑', note:'审阅代码、修改文件、操作 Mac', rows:[
    ['snapshot','分析窗口','选择一个窗口，识别文字后填入草稿',null,'窗口快照 窗口取字'],
    ['read','只读分析','读取当前项目，分析问题，不修改文件','/read '],
    ['审阅','审阅代码','单聊时只读检查当前 Git 分支','/审阅 '],
    ['write','修改项目','确认后允许本轮修改文件，命令单独审批','/write '],
    ['验收','修改并验收','获准后修改项目，运行检查并保留检查点','/验收 '],
    ['arena','Git 多方案','在独立工作树中比较方案，另行确认合入',null,'/竞技场 /方案 /采纳 分支'],
    ['mac','操作 Mac','先申请查看指定窗口，操作控件时再次确认','/mac '],
  ]},
  {id:'changes', title:'改动记录', note:'查看检查点、对照和恢复文件', rows:[
    ['检查点','查看改动','查看本聊天记录的文件改动与恢复状态','/检查点'],
    ['对照','对照文件','输入相对路径，比较文件与检查点的差异','/对照 '],
    ['恢复检查点','恢复文件','确认后恢复未冲突的文件，请先查看改动','/恢复检查点','回滚 撤销 还原'],
  ]},
  {id:'settings', title:'对话设置', note:'对话偏好、设备和系统维护', rows:[
    ['memory','记忆','保存本次对话的约定与偏好'],
    ['behavior','回复偏好','设置本聊天的指令、回复长度和验收命令'],
    ['quick','窗口与快捷键','窗口置顶、快捷唤起、取词和截图识字',null,'OCR 划词 Safari 网页正文'],
    ['devices','设备共享','管理局域网访问、配对码和设备授权',null,'iPhone Apple Watch 手机 手表'],
    ['system','系统设置','启动方式、文件侧栏、旧记录迁移和本机诊断',null,'历史记录 导入 旧版 维护 终端 聊天界面'],
    ['service','扩展与服务','查看当前聊天的工具、命令规则和状态'],
  ]},
  {id:'service', title:'扩展与服务', note:'查看当前会话可以使用的功能', rows:[
    ['诊断','会话信息','查看本轮模型、团队、历史轮数及服务数量','/诊断','会话诊断 会话状态'],
    ['扩展','本机扩展','列出本项目已发现的技能、规则和扩展','/扩展'],
    ['服务','MCP 服务','列出接入的服务，连接或调用时需确认','/服务'],
    ['规则','命令规则','查看项目中的命令规则和审批方式','/规则'],
    ['帮助','使用帮助','查看常用说法、全部命令和使用示例','/帮助'],
  ]},
  {id:'primary', title:'当前聊天', rows:[
    ['guide','使用指南','按任务看操作步骤，直接打开工具或填入示例',null,'怎么用 如何使用 教程 新手 帮助'],
    ['teams','模型与权限','切换本机模型、内存自动调节和项目只读模式',null,'agent bot 单聊 只读 模式 本机自动 自动选模型'],
    ['gallery','常用模板','试填、置顶和保存个人模板',null,'提示词 写作 范例 填空'],
    ['tasks','待办','管理待办，查看工作流进度或从断点继续',null,'/进度 /继续 断点 续做 恢复任务'],
  ]},
]
export function searchTools(value) {
  const words=value.toLowerCase().trim().split(/\s+/).filter(Boolean)
  if(!words.length)return []
  return menuGroups.flatMap(group=>group.rows
    .filter(row=>words.every(word=>(group.title+' '+row.join(' ')).toLowerCase().includes(word)))
    .map(row=>({row,group:group.title})))
}
const menuById=Object.fromEntries(menuGroups.map(g=>[g.id,g]))
const actionById=Object.fromEntries(menuGroups.flatMap(group=>group.rows.map(row=>[row[0],row])))
// Option changes recreate Orca's transport snapshot. Bind to the native
// session and project, which stay constant through a model refresh.
export function sameLocalChat(origin,next,sessionId){
  return !!sessionId&&origin?.sessionId===sessionId&&next?.sessionId===sessionId&&
    origin.worktreeId===next.worktreeId&&origin.runtime==='local'&&next.runtime==='local'&&
    !origin.runtimeEnvironmentId&&!next.runtimeEnvironmentId
}
const labels={routing:'回答方式',draftChoice:'处理当前草稿',weekly:'预览周报分工',...Object.fromEntries(menuGroups.map(g=>[g.id,g.title])),...Object.fromEntries(Object.values(actionById).map(row=>[row[0],row[1]]))}

export function createLocalActions(React,loadBotDialog,useBots,callRuntimeRpc,useStore) {
  const {useState,useEffect,useRef,useLayoutEffect}=React
  const getStore=useStore.getState
  const Preferences=createPreferences(React,useStore,createStudioSettings(React,useStore),Icon)
  const api=window.studio
  createStudioSlot(React)
  const useDraftTools=createDraftTools(React)
  const {useProposal,Proposal}=createProposal(React)
  const {useChatMemory}=createChatMemoryTools(React)
  const {Progress,Display,Changes}=createPanels(React)
  const {Shortcuts,Actions,Recipes,Proof,Guide,PromptHint,Collaboration}=createDesk(React)
  const errorText=e=>String(e?.message||e).replace(/^Error invoking remote method .*?: Error: /,'')
  function ProjectPosition({tree,sessionId}){
    const title=useStore(s=>{
      if(!tree||tree!==s.activeWorktreeId||s.activeWorkspaceExecutionHostId!=='local'||
        tree.startsWith('folder:')||tree.startsWith('person:')||s.activeView!=='terminal')return ''
      return projectLabel(s,tree)
    })
    if(!title)return null
    function locate(){
      const s=getStore()
      if(s.activeView!=='terminal'||s.activeWorktreeId!==tree||!sessionId||
        s.getActiveTab(tree)?.entityId!==sessionId)return
      if(window.dispatchEvent(new CustomEvent('studio-open-directory',{cancelable:true,detail:{sessionId}})))
        s.openModal('worktree-palette')
    }
    return <button type="button" className="pw-position" title={'当前项目为「'+title+'」，点击切换或添加项目'}
      onClick={locate}>
      <Icon name="folder"/><strong>{title}</strong><span>切换项目</span><Icon name="next"/>
    </button>
  }
  const paths={
    gallery:'M3 4h7v16H3zM14 4h7v7h-7zM14 15h7v5h-7z',
    notes:'M10 6h11M10 12h11M10 18h11M2 6l1.8 1.8L7 4m-5 8 1.8 1.8L7 10M3 18h2',
    proof:'M5 4h11l3 3v13H5zM14 4v5h5M8 14l3 3 5-6',
    aside:'M4 4h16v12H9l-5 4V4zm5.5 4a2.5 2.5 0 1 1 4 2l-1.5 1m0 2v.1',
    drafts:'M4 3h12l4 4v14H4zM14 3v6h6M8 13h8M8 17h5',
    文稿:'M5 3h10l4 4v14H5zM14 3v6h5M9 13h6M9 17h4',
    表格:'M3 4h18v16H3zM3 10h18M3 15h18M10 10v10',
    纪要:'M8 5H5v16h14V5h-3M8 3h8v4H8zM9 12h6M9 16h5',
    比价:'M4 4v16h17M8 15v-4m5 4V6m5 9V9',
    清单:'M3 6h7l2 2h9v11H3zM8 12h8M8 15h6',
    复核:'M16 9a6 6 0 1 1-12 0 6 6 0 0 1 12 0ZM15 14l6 6M7.5 9l2 2 3-4',
    settings:'M3 7h5m4 0h9M3 17h10m4 0h4M8 4h4v6H8zM13 14h4v6h-4z',
    next:'m9 5 7 7-7 7',search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5',
    collab:'M3 4h13v10H8l-4 4v-4H3zM19 8h2v12l-3-3h-7',
    folder:'M3 6h6l2 2h10v11H3zM4 3h6l2 2h8',
    project:'M3 4h18v13H3zM8 21h8m-4-4v4M7 9l-2 2 2 2m10-4 2 2-2 2',
    changes:'M4 10a8 8 0 1 1 2 8M4 4v6h6m2-3v5l4 2',
    library:'M4 4h4v16H4zM11 4v16M14 5l4-1 4 15-4 1z',
    tools:'M4 5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2ZM8 10l2.6 2.2L8 14.5M12.5 15H16',
    routing:'M4 6h8m4 0h4M4 18h4m4 0h8M16 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0M12 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
    plus:'M5 12h14M12 5v14',close:'m6 6 12 12M6 18 18 6',back:'m14 5-7 7 7 7',
    newbot:'M12 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M4 20v-2c0-2.5 3-4.5 7-4.5M18 14v6M15 17h6',
    together:'M16 20v-2c0-3-2-5-7-5s-7 2-7 5v2M9 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 1 0 0 7M17 4q5 3 0 6M18 14q4 1 4 6',
    teams:'M12 2 2 7l10 5 10-5-10-5ZM2 12l10 5 10-5M2 17l10 5 10-5',
    memory:'M5 4h14v16H5zM10 8h5M10 12h5M3 8h3M3 13h3M3 17h3',
    tasks:'M4 4h16v16H4zM8 12l3 3 5-6',
    steps:'M3 4h7v6H3zM14 14h7v6h-7zM10 7h7v7',
    more:'M5 12h.4M12 12h.4M19 12h.4'
  }
  function Icon({name}) {return <svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={name==='more'?3:1.75} strokeLinecap="round" strokeLinejoin="round" fill="none"><path d={paths[name]}/></svg>}
  const useDeviceRelay=createDeviceRelay(React)
  const Teams=createTeams(React,{useBots,api,callRuntimeRpc,Icon,errorText})
  function Devices({status,command,chatTitle,canShare,onChat}) {
    const [confirm,setConfirm]=useState(false)
    const active=status.phase==='on', changing=!['on','off'].includes(status.phase)||status.revoking
    return <section className="studio-view"><div className="studio-log">
      <div className="studio-inline"><h3>iPhone 与 Apple Watch</h3><span className="studio-grow"/>
        <small>{status.count==null?'无法读取配对':'已配对 '+status.count+' 台'}</small></div>
      <p className="studio-note">只共享这段会话最近 24 轮问答。已配对设备可发送消息和停止设备任务。设备发起的对话不会调用项目工具。</p>
      <div className="studio-team">
        <span>{chatTitle||'尚未完成对话'}</span>
        <p className="studio-note">离开当前聊天会停止共享，授权保留在本会话。再次开启后，已配对设备可重新连接。</p>
        <div className="studio-inline">
          {!chatTitle?<button className="studio-outline" onClick={onChat}>先开始对话</button>:
            <button className={active?'studio-outline':'studio-solid'} disabled={changing||(!active&&!canShare)}
              onClick={()=>command(active?'stop':'start')}>{changing?'正在处理…':active?'停止共享':'开启局域网共享'}</button>}
          {active&&<button disabled={changing} onClick={()=>command('refresh')}>刷新配对码</button>}
        </div>
        {status.phase==='off'&&chatTitle&&!canShare&&<small>请等本机模型连通且任务完成后再开启。</small>}
        {status.problem&&<p role="alert">{status.problem}</p>}
      </div>
      {active&&status.addresses?.length>1&&<label>Mac 地址<select value={status.address} onChange={e=>command('address',e.target.value)}>
        {status.addresses.map(a=><option key={a}>{a}</option>)}</select></label>}
      {active&&status.qr&&<div className="studio-pair">
        <img width="208" height="208" src={status.qr} alt="本次设备配对二维码"/>
        <strong>用 iPhone 相机扫码</strong>
        <p className="studio-note">二维码仅限一次，5 分钟内有效。请勿转发。</p>
      </div>}
      {status.notice&&<p role="status">{status.notice}</p>}
      {status.count!==0 && (confirm?<div className="studio-verify">
        <p>撤销本会话的全部配对？设备需要重新扫码。</p>
        <div className="studio-inline"><button onClick={()=>setConfirm(false)}>取消</button>
          <button disabled={changing} onClick={()=>{setConfirm(false);command('revoke')}}>确认撤销</button></div>
      </div>:<button disabled={changing} onClick={()=>setConfirm(true)}>撤销本会话的全部配对</button>)}
    </div></section>
  }
  const defaultSteps=['分析目标、约束和需要的证据','提出方案并逐项核对','总结结果和未解决的问题']
  function Steps({value,setValue,settings,draft}){
    const rows=value.split('\n')
    const set=items=>setValue(items.join('\n'))
    const move=(from,to)=>{
      const items=rows.slice()
      items.splice(to,0,...items.splice(from,1))
      set(items)
    }
    const saved=settings.steps.length?settings.steps:defaultSteps
    const changed=saved.join('\n')!==value
    return <div className="local-steps">
      {rows.map((step,i)=><div className="local-step" key={i}>
        <div className="studio-inline">
          <strong>第 {i+1} 步</strong>
          <span className="studio-grow"/>
          <button type="button" disabled={i===0} onClick={()=>move(i,i-1)} aria-label={'上移第 '+(i+1)+' 步'}>上移</button>
          <button type="button" disabled={i===rows.length-1} onClick={()=>move(i,i+1)} aria-label={'下移第 '+(i+1)+' 步'}>下移</button>
          <button type="button" disabled={changed||!step.trim()} title={changed?'请先保存步骤':'引用上次任务，仅重做这一步'}
            onClick={()=>draft('/重跑 '+(i+1)+' ')} aria-label={'重跑第 '+(i+1)+' 步'}>重跑</button>
          <button type="button" onClick={()=>set(rows.filter((_,n)=>n!==i))} aria-label={'移除第 '+(i+1)+' 步'}><Icon name="close"/></button>
        </div>
        <input aria-label={'第 '+(i+1)+' 步内容'} placeholder="写下这一步要做的事" value={step} maxLength={1200}
          onPaste={e=>{
            const text=e.clipboardData.getData('text')
            if(!text.includes('\n'))return
            e.preventDefault()
            const parts=text.split(/\r?\n/).map(s=>s.trim()).filter(Boolean)
            set([...rows.slice(0,i),...parts,...rows.slice(i+1)])
          }}
          onChange={e=>set(rows.map((s,n)=>n===i?e.target.value:s))}/>
      </div>)}
      <div className="studio-inline">
        <button type="button" disabled={rows.length>=8} onClick={()=>set([...rows,''])}>＋ 添加步骤</button>
        <span className="studio-grow"/>
        <button type="button" onClick={()=>set(defaultSteps)}>恢复默认</button>
      </div>
      <p className="studio-note">最多 8 步。保存后可单独重跑一步，沿用上次任务，附件需重新引用。</p>
    </div>
  }
  function Editor({kind,settings,change,draft,workflows,updateTemplates,undo,launch}){
    const [title,setTitle]=useState(''),[selection,setSelection]=useState(''),[removing,setRemoving]=useState(false)
    async function modify(data){
      if(saving)return
      setSaving(true)
      try {await updateTemplates(data);setTitle('');setSelection('');setRemoving(false);setError('')}
      catch(e){setError(errorText(e))}finally{setSaving(false)}
    }
    const [value,setValue]=useState(()=>kind==='steps'?(settings.steps.length?settings.steps:defaultSteps).join('\n'):kind==='memory'?settings.notes:kind==='behavior'?settings.instruction:'')
    const [limit,setLimit]=useState(settings.limit),[quality,setQuality]=useState(settings.quality)
    const [saving,setSaving]=useState(false),[error,setError]=useState('')
    const save=async data=>{
      if(saving)return
      setSaving(true)
      try {
        await change(data)
        setError('')
        if(data.type==='task')setValue(previous=>previous===data.title?'':previous)
      }
      catch(err){setError(errorText(err))}finally{setSaving(false)}
    }
    if(kind==='tasks')return <div className="studio-log">
      {undo&&<div className="studio-inline sd-undo" role="status">
        <strong>已添加 {undo.count} 项待办</strong><span className="studio-grow"/>
        <button type="button" disabled={saving} onClick={()=>save({type:'undoBatch'})}>撤销添加</button>
      </div>}
      <div className="studio-inline"><h3>我的待办</h3><span className="studio-grow"/>
        <button type="button" onClick={()=>launch('notes')} disabled={saving||!!value}
          title={value?'请先添加这条待办':'从一段文字中提取待办'}><Icon name="notes"/>从文字提取</button>
      </div>
      {[...settings.tasks].sort((a,b)=>Number(a.done)-Number(b.done)).map(t=><div key={t.id} className="studio-inline">
        <input type="checkbox" aria-label={'完成 '+t.title} disabled={saving} checked={t.done} onChange={()=>save({type:'toggle',id:t.id})}/>
        <button className="studio-task" style={{textDecoration:t.done?'line-through':undefined}} onClick={()=>draft(t.title)}>{t.title}</button>
        <button disabled={saving} onClick={()=>save({type:'remove',id:t.id})} aria-label={'删除 '+t.title}><Icon name="close"/></button></div>)}
      <form className="studio-inline" onSubmit={e=>{e.preventDefault();save({type:'task',title:value})}}>
        <input autoFocus value={value} maxLength={360} aria-label="待办内容" placeholder="添加待办" onChange={e=>setValue(e.target.value)}/>
        <button className="studio-solid" disabled={saving||!value.trim()}>添加</button></form>
      <small>未完成项会随本次对话发给本机模型。点文字可填入草稿。</small>
      {error&&<p role="alert">{error}</p>}</div>
    return <form className="studio-log" onSubmit={e=>{e.preventDefault();save({type:kind,notes:value,steps:value.split('\n').map(s=>s.trim()).filter(Boolean),instruction:value,limit,quality})}}>
      {kind==='steps'&&workflows?.length>0&&<div className="studio-inline">
        <select aria-label="使用工作流模板" value={selection} onChange={e=>{
          const id=e.target.value
          setSelection(id);setRemoving(false);setValue((workflows.find(w=>w.id===id)?.steps||(settings.steps.length?settings.steps:defaultSteps)).join('\n'))
        }}><option value="">当前聊天的步骤</option>
          {workflows.map(w=><option key={w.id} value={w.id}>{w.name}</option>)}</select>
        {selection&&<button type="button" disabled={saving} onClick={()=>removing?modify({remove:selection}):setRemoving(true)}>{removing?'确认移除':'移除模板'}</button>}
      </div>}
      {kind==='steps'?<Steps value={value} setValue={setValue} settings={settings} draft={draft}/>:<label>{kind==='memory'?'本次聊天的长期记忆':'本次聊天的补充指令'}
        <textarea rows={5} maxLength={kind==='memory'?5000:4000} autoFocus value={value} onChange={e=>setValue(e.target.value)}
          placeholder={kind==='memory'?'记下项目约定或偏好':'例如，使用中文，先给结论'}/></label>}
      {kind==='steps'&&<div className="studio-inline"><input aria-label="工作流模板名称" placeholder="模板名称，可留空" maxLength={40} value={title} onChange={e=>setTitle(e.target.value)}/>
        <button type="button" disabled={!title.trim()||!value.trim()||saving}
          onClick={()=>modify({name:title,steps:value.split('\n').map(s=>s.trim()).filter(Boolean)})}>另存为模板</button></div>}
      {kind==='behavior'&&<><label>输出上限<select value={limit} onChange={e=>setLimit(Number(e.target.value))}>
        {[1024,2048,4096,8192,16384].map(n=><option value={n} key={n}>{n} tokens</option>)}</select></label>
        <label>验收命令<input value={quality} placeholder="留空自动检测" maxLength={320} onChange={e=>setQuality(e.target.value)}/></label></>}
      <p className="studio-note">{kind==='steps'?'直接说“按工作流整理资料”，也可以在上方填入指令。加上“生成 Excel”或“生成 Word”，可在复核后预览并确认保存。':'仅在当前对话生效，保存后从下一轮开始使用。'}</p>
      {error&&<p role="alert">{error}</p>}
      <div className="studio-inline"><span className="studio-grow"/><button disabled={saving} className="studio-solid">保存</button></div>
    </form>
  }
  function ToolList({simple,taskCount,page,draft,open,query,setQuery,systemSettings,draftCount,asideBusy,launch,createBot}){
    const [preview,setPreview]=useState(null)
    const results=page==='tools'?searchTools(query):[]
    const searching=page==='tools'&&!!query.trim()
    function moveFocus(e){
      if(e.nativeEvent.isComposing||e.keyCode===229||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return
      if(e.key!=='ArrowUp'&&e.key!=='ArrowDown')return
      const items=Array.from(e.currentTarget.querySelectorAll('input[type=search],button:not(:disabled)'))
      const index=items.indexOf(e.target)
      if(index<0||items.length<2)return
      e.preventDefault()
      const next=items[(index+(e.key==='ArrowUp'?-1:1)+items.length)%items.length]
      next.focus({preventScroll:true})
      next.scrollIntoView({block:'nearest'})
    }
    function renderRow(row,group){
      const [id,name,description,command]=row
      const handle=()=>command?draft(command):id==='system'?systemSettings():
        id==='newbot'?createBot({name:'',role:'',model:'auto'}):
        ['gallery','notes','proof','guide','together'].includes(id)?launch(id):open(id)
      return <button key={id} type="button" className="studio-entry" data-entry={id}
        onClick={handle} onFocus={()=>setPreview(row)} onMouseEnter={()=>setPreview(row)}
        onMouseLeave={()=>setPreview(null)} onBlur={()=>setPreview(null)}
        title={description+(command?' · 点此填入聊天框，确认后手动发送':'')}>
        {paths[id]&&page!=='settings'&&<Icon name={id}/>}
        <span className="studio-entry-content">
          <span className="studio-entry-heading">{name}
            {id==='drafts'&&draftCount>0&&<small>{draftCount}</small>}
            {id==='aside'&&asideBusy&&<small>回答中</small>}
            {group&&<small>{group}</small>}
          </span>
          <span className="studio-explanation">{description}</span>
        </span>
        {!command&&<Icon name="next"/>}
      </button>
    }
    return <div className="studio-log local-library" onKeyDown={moveFocus}>
      {page==='tools'&&<div className="sd-search-bar"><div className="studio-search">
        <Icon name="search"/>
        <input autoFocus type="search" aria-label="搜索全部功能" placeholder="搜索名称、用途或 / 指令" value={query}
          onChange={e=>setQuery(e.target.value)}
          onKeyDown={e=>{
            if(e.nativeEvent.isComposing||e.keyCode===229)return
            if(e.key==='Enter'&&searching&&results.length>=1){
              e.preventDefault();e.currentTarget.closest('.local-library').querySelector('button[data-entry]')?.click()
            }
            if(e.key==='Escape'&&query){e.preventDefault();setQuery('')}
          }}/>
      </div>
      {!searching&&<button type="button" data-entry="gallery" onClick={()=>launch('gallery')}><Icon name="gallery"/>常用模板</button>}
      </div>}
      {searching?<div aria-live="polite">
        {!results.length&&<p className="studio-note">没有匹配的功能。试试「费用」「模型」或「文件」。</p>}
        {results.map(({row,group})=>renderRow(row,group))}
      </div>:<>
        {page==='tools'&&simple&&<div className="sp-tool-nav">
          {['teams','tasks','settings'].map((id,i)=><button key={id} type="button" data-entry={id} onClick={()=>open(id)}>
            <Icon name={id}/>{['模型与权限',taskCount?'待办 '+taskCount:'待办','对话设置'][i]}</button>)}
        </div>}
        {page==='tools'&&<><p className="studio-group-label">输入与核对</p><div className="studio-favorites studio-writing">
          {menuById.writing.rows.map(row=>renderRow(row))}
        </div><p className="studio-group-label">文稿、表格与比价</p></>}
        <div className={page==='tools'?'studio-favorites':'studio-list'}>
          {menuById[page].rows.map(row=>renderRow(row))}
        </div>
        {page==='tools'&&<nav aria-label="其他工具" className="studio-categories">
          {['collab','library','project','changes'].map(id=><button key={id} data-group={id} onClick={()=>open(id)}>
            <Icon name={id}/><strong>{labels[id]}</strong><small>{menuById[id].note}</small><Icon name="next"/>
          </button>)}
        </nav>}
      </>}
      {page==='tools'&&<p className="studio-note studio-caption">{preview?preview[2]+(preview[3]?' · 点击填入，手动发送':''):'⌥⌘L 搜索工具　·　⌘S 暂存草稿'}</p>}
    </div>
  }
  function NativeActions({pane,transport,composerRef,controls,messages,children}) {
    const rawBots=useBots?useBots():[]
    const localBots=React.useMemo(()=>(Array.isArray(rawBots)?rawBots:[]).filter(b=>b?.hostId==='local'&&!b.paused),[rawBots])
    const [query,setQuery]=useState(''), [trail,setTrail]=useState([])
    const [notice,setNotice]=useState('')
    const [direction,setDirection]=useState(null)
    const [hiddenLength,hideLength]=useState(null)
    const [hiddenFact,hideFact]=useState(null)
    const [preferences,setPreferences]=useState(false)
    const [desk,setDesk]=useState(null),[shelf,setShelf]=useState(null),[undo,setUndo]=useState(null)
    const materials=useRef(null)
    const inCollaboration=['together','review','weekly'].includes(desk)||desk?.type==='personalize'
    useLayoutEffect(()=>{
      if(!inCollaboration)materials.current=null
    },[inCollaboration])
    useEffect(()=>{
      if(!notice)return
      const timer=setTimeout(()=>setNotice(''),3600)
      return ()=>clearTimeout(timer)
    },[notice])
    const [ctx,setCtx]=useState(null),[error,setError]=useState(''),[page,setPage]=useState(''),[bot,setBot]=useState(null)
    const [edit,setEdit]=useState(null),[device,setDevice]=useState({phase:'off',count:0})
    const [waiting,setWaiting]=useState(false)
    const [checking,setChecking]=useState(false),[availability,setAvailability]=useState(null)
    const [activated,setActivated]=useState('')
    const [scanning,setScanning]=useState(false)
    const [quick,setQuick]=useState({on:false,pinned:false})
    const pop=useRef(),bar=useRef(),anchor=useRef(),latest=useRef()
    const oid=React.useId()
    const busy=!!(controls?.isWorking||transport.sendOut)
    const sharing=device.phase!=='off'
    const options=transport.optionSnapshot?.find(o=>o.category==='model'||o.id==='model')?.kind
    const model=options?.currentValue
    const choices=options?.choices||[]
    const activeChoice=choices.find(o=>o.value===model)
    const personal=choices.filter(o=>o.value!=='studio-team'&&!o.value.startsWith('team-'))
    const models=choices.filter(o=>!['auto','studio-team'].includes(o.value)&&!o.value.startsWith('team-')&&!o.value.startsWith('read-'))
    const missingModel=personal.length>0&&(availability?!availability.catalog:!models.length)
    const current=model==='studio-team'?ctx?.starter:ctx?.teams.find(t=>model==='team-'+t.id)
    const isTeam=model==='studio-team'||model?.startsWith('team-')
    const call=(action,data)=>api.chat(ctx?.token,action,data)
    const issue=e=>setError(errorText(e))
    const pairs=React.useMemo(()=>sharing||page==='devices'?sharedTranscript(messages):[],[messages,sharing,page])
    latest.current={transport,controls,messages,busy,ctx,model,visible:pane.isVisible&&pane.isFocusedGroup}
    const activePane=!!ctx&&ctx.id===pane.sessionId&&pane.isVisible&&pane.isFocusedGroup
    useLayoutEffect(()=>{
      hideLength(null);hideFact(null)
      setDesk(null);setShelf(null);setUndo(null);setEdit(null);setAvailability(null);setChecking(false);setActivated('')
    },[pane.sessionId])
    useLayoutEffect(()=>{if(busy)setActivated('')},[busy])
    useEffect(()=>{
      if(!activePane||messages.length)return
      let live=true
      const refresh=()=>call('templates',{type:'overview'}).then(doc=>{
        if(live)setShelf(prev=>!prev||doc.revision>=prev.revision?doc:prev)
      },()=>{if(live)setShelf(null)})
      void refresh()
      window.addEventListener('focus',refresh)
      return ()=>{live=false;window.removeEventListener('focus',refresh)}
    },[activePane,ctx?.token,!messages.length])
    useEffect(()=>{
      let live=true,token
      api.chat(null,'attach',pane.sessionId).then(value=>{
        if(!live){void api.chat(value.token,'detach');return}
        token=value.token
        setCtx(value)
      },issue)
      return ()=>{live=false;if(token)void api.chat(token,'detach').catch(()=>{})}
    },[pane.sessionId])
    useEffect(()=>{
      // Settings can unmount the entire workspace. Re-read the same version
      // only after the originating profile and pane have both been restored.
      const pending=pendingImport
      if(!ctx||!pane.isVisible||!pane.isFocusedGroup||!pending||
         pending.id!==ctx.id||pending.profile!==ctx.profileKey)return
      let live=true
      const timer=setTimeout(async()=>{
        if(!live||pendingImport!==pending||getStore().activeView==='settings')return
        pendingImport=null
        try{
          const rows=await call('preview',pending.meta)
          if(live&&latest.current.visible&&latest.current.ctx?.token===ctx.token)
            draft(importBody(rows))
        }catch(err){if(live)issue(err)}
      },250)
      return ()=>{live=false;clearTimeout(timer)}
    },[ctx?.token,pane.isVisible,pane.isFocusedGroup])
    function position(){
      const panel=pop.current,el=anchor.current?.isConnected&&anchor.current.offsetWidth?anchor.current:bar.current
      if(!panel||!el)return
      const box=el.getBoundingClientRect()
      const rail=(bar.current.closest('.native-chat-composer-card')||bar.current).getBoundingClientRect()
      const edge=rail.width>=panel.offsetWidth?rail.right:innerWidth-10
      const x=Math.max(8,Math.min(box.left,edge-panel.offsetWidth,innerWidth-panel.offsetWidth-10))
      const above=box.top-10,below=innerHeight-box.bottom-10
      // Empty chats center their composer. A full-height tools menu should
      // stay usable even when the window is short or the sidebar is wide.
      const crew=panel.classList.contains('sd-crew-editor')
      const center=crew||Math.max(above,below)<465
      panel.toggleAttribute('data-center',center)
      if(center){
        panel.style.left=Math.max(10,Math.min(rail.left+(rail.width-panel.offsetWidth)/2,innerWidth-panel.offsetWidth-10))+'px'
        // Clear the draggable title bar and keep the entire close target clickable.
        panel.style.top='calc(50% + 12px)'
        panel.style.bottom='auto'
        panel.style.maxHeight=Math.max(80,Math.min(crew?696:684,innerHeight-48))+'px'
        return
      }
      panel.style.left=x+'px'
      panel.style.maxHeight=Math.max(130,Math.min(684,Math.max(above,below)-10))+'px'
      panel.style.top=above>=below?'auto':box.bottom+6+'px'
      panel.style.bottom=above>=below?innerHeight-box.top+6+'px':'auto'
    }
    function close(){pop.current?.hidePopover();setPage('');setError('');setTrail([]);setQuery('')}
    function launch(entry){
      if(!activePane||getStore().activeView!=='terminal'){setNotice('请等当前聊天连接后再试。');return}
      close();setNotice('');setDesk(entry)
    }
    useEffect(()=>{
      if(!activePane||desk||preferences||bot)return
      const request=e=>{
        const {sessionId,profileKey,page:target}=e.detail||{}
        if(e.defaultPrevented||getStore().activeView!=='terminal'||sessionId!==ctx.id||
           (profileKey&&profileKey!==ctx.profileKey)||!bar.current||document.querySelector('dialog[open]'))return
        if(!['tasks','drafts','notes','guide','gallery','tools'].includes(target))return
        e.preventDefault()
        if(['notes','guide','gallery'].includes(target))launch(target)
        else if(page!==target||!pop.current?.matches(':popover-open')){
          const titleButton=e.target?.closest?.('.folio-title-actions button[data-page]')
          open(target,titleButton||bar.current.querySelector(target==='tasks'?'[data-entry=tasks]':'[data-entry=tools]'))
        }
      }
      window.addEventListener('studio-open-desk',request)
      return ()=>window.removeEventListener('studio-open-desk',request)
    },[activePane,ctx?.token,page,desk,preferences,bot])
    useEffect(()=>{
      if(!activePane||desk||preferences||bot)return
      const root=bar.current?.closest('[data-native-chat-root]')
      if(!root)return
      function inThisChat(event){
        return !event.defaultPrevented&&event.target?.closest('[data-native-chat-root]')===root&&
          latest.current.visible&&latest.current.ctx?.token===ctx.token&&getStore().activeView==='terminal'&&
          !document.querySelector('dialog[open]')
      }
      function review(event){
        if(!inThisChat(event))return
        const seed=reviewPair(latest.current.messages,event.detail||{})
        if(!seed)return
        event.preventDefault()
        launch({type:'proof',seed})
      }
      function follow(event){
        if(!inThisChat(event)||!event.target.matches('.sr-follow button[data-kind]')||
          event.detail?.kind!==event.target.dataset.kind||pop.current?.matches(':popover-open'))return
        if(event.target.hasAttribute('data-edit-selection')!==(event.detail.editSelection===true))return
        const section=event.target.dataset.section
        if(section===undefined?event.detail.section!==undefined:Number(section)!==event.detail.section)return
        const seed=answerSeed(latest.current.messages,event.detail)
        if(!seed)return
        if((seed.section||seed.fragment)&&seed.request&&factReview(latest.current.messages,seed)?.id===event.detail.id)seed.compareRequest=true
        event.preventDefault()
        launch({type:event.detail.kind,seed})
      }
      function guide(event){
        const id=event.detail?.id
        if(!inThisChat(event)||!event.target.matches('.sr-guide button[data-guide-action]')||
           event.target.dataset.guideAction!==id||!['plan','crew','review','weekly'].includes(id)||
           pop.current?.matches(':popover-open'))return
        event.preventDefault()
        followGuide(id)
      }
      const stopWatching=watchDraftCaret(root,()=>composerRef.current?.isComposing?.())
      root.addEventListener('studio-review-output',review)
      root.addEventListener('studio-follow-answer',follow)
      root.addEventListener('studio-guide-action',guide)
      return ()=>{
        stopWatching()
        root.removeEventListener('studio-review-output',review)
        root.removeEventListener('studio-follow-answer',follow)
        root.removeEventListener('studio-guide-action',guide)
      }
    },[activePane,ctx?.token,desk,preferences,bot,page,composerRef])
    function systemSettings(){
      close()
      setPreferences(true)
    }
    const preferenceLink=useRef(null)
    function openPreferenceTool(key){
      if(!activePane||!['teams','routing','behavior','memory'].includes(key))return
      preferenceLink.current={key,token:ctx.token}
      setPreferences(false)
    }
    useLayoutEffect(()=>{
      if(preferences||!preferenceLink.current)return
      const {key,token}=preferenceLink.current
      preferenceLink.current=null
      if(!bar.current||!activePane||ctx?.token!==token||getStore().activeView!=='terminal')return
      const target=bar.current.querySelector('[data-entry="'+key+'"]')
      if(key==='routing'&&(!target||target.disabled))return
      open(key,target||bar.current.querySelector('[data-entry=tools]')||bar.current)
    },[preferences,activePane,ctx?.token])
    function advancedSettings(pane='chat'){
      if(!['chat','appearance','shortcuts','notifications','privacy','developer-permissions'].includes(pane))return
      setPreferences(false)
      close()
      if(!ctx||ctx.token!==latest.current?.ctx?.token)return
      settingsOrigin={id:ctx.id,profile:ctx.profileKey,back:()=>getStore().closeSettingsPage()}
      const store=getStore()
      store.setSettingsSearchQuery('')
      store.openSettingsTarget({pane,repoId:null,hostScope:{kind:'local'},...(pane==='chat'?{sectionId:'studio-maintenance'}:{})})
      store.openSettingsPage()
    }
    useEffect(()=>{
      if(!pane.isVisible||!pane.isFocusedGroup||!ctx){setPreferences(false);return}
      const request=e=>{
        if(e.defaultPrevented||getStore().activeView!=='terminal')return
        e.preventDefault()
        systemSettings()
      }
      const onCreateBot=e=>{
        if(e.defaultPrevented||getStore().activeView!=='terminal'||document.querySelector('dialog[open]'))return
        e.preventDefault()
        void createBot(e.detail?.name||'',e.detail?.role||'')
      }
      const onOpenCrew=e=>{
        if(e.defaultPrevented||getStore().activeView!=='terminal'||document.querySelector('dialog[open]'))return
        e.preventDefault()
        open('crew',bar.current?.querySelector('.local-strip [data-entry=teams]')||bar.current)
      }
      window.addEventListener('studio-open-preferences',request)
      window.addEventListener('studio-create-bot',onCreateBot)
      window.addEventListener('studio-open-crew',onOpenCrew)
      return ()=>{
        window.removeEventListener('studio-open-preferences',request)
        window.removeEventListener('studio-create-bot',onCreateBot)
        window.removeEventListener('studio-open-crew',onOpenCrew)
      }
    },[pane.isVisible,pane.isFocusedGroup,ctx?.token])
    function moreProviders(){
      const button=bar.current.closest('.studio-composer-scope')?.querySelector('[data-studio-picker] button')
      if(!button||button.disabled||button.getAttribute('aria-disabled')==='true'){issue('模型服务暂不可切换，请稍后再试。');return}
      close()
      button.click()
    }
    function back(){
      setError('')
      setPage(trail[trail.length-1]);setTrail(t=>t.slice(0,-1))
    }
    function open(kind,target){
      if(target){anchor.current=target;setTrail([]);setQuery('')}
      else if(page)setTrail(t=>[...t,page])
      if(page===kind&&pop.current?.matches(':popover-open')){close();return}
      setPage(kind);setError('');setNotice('')
      if(ctx)void call('get').then(fresh=>setCtx(old=>old&&old.settings.revision<=fresh.settings.revision?fresh:old),issue)
      if(!pop.current?.matches(':popover-open'))pop.current?.showPopover()
      position()
    }
    useLayoutEffect(()=>{
      if(!page||!pop.current)return
      pop.current.scrollTop=0
      position()
      if(pop.current&&!pop.current.contains(document.activeElement))
        (pop.current.querySelector('input[type=search]')||pop.current.querySelector('.local-title strong'))?.focus({preventScroll:true})
      const observer=new ResizeObserver(position)
      observer.observe(bar.current)
      window.addEventListener('resize',position)
      return ()=>{observer.disconnect();window.removeEventListener('resize',position)}
    },[page,!!edit])
    useEffect(()=>{
      if(!pane.isVisible||!pane.isFocusedGroup){close();return}
      const keys=e=>{
        if(getStore().activeView!=='settings'&&e.altKey&&e.metaKey&&e.code==='KeyL'&&!e.repeat&&!e.isComposing&&!document.querySelector('[role=dialog][data-state=open],dialog[open]')){
          e.preventDefault();e.stopPropagation()
          open('tools',bar.current.querySelector('[data-entry=tools]'))
        }
      }
      window.addEventListener('keydown',keys,true)
      return ()=>window.removeEventListener('keydown',keys,true)
    },[page,pane.isVisible,pane.isFocusedGroup])
    useEffect(()=>{
      if(!ctx||!pane.isVisible||!pane.isFocusedGroup)return
      let live=true
      const refresh=()=>call('get').then(fresh=>{
        if(live)setCtx(old=>old&&old.settings.revision<=fresh.settings.revision?fresh:old)
      },err=>{if(live)issue(err)})
      if(!busy)void refresh()
      const timer=busy&&page==='tasks'?setInterval(refresh,1800):null
      return ()=>{live=false;clearInterval(timer)}
    },[busy,ctx?.token,page==='tasks',pane.isFocusedGroup,pane.isVisible])
    async function scan(){
      if(scanning||!ctx)return
      setScanning(true)
      setError('')
      try{
        const result=await call('quick','window')
        if(latest.current?.visible&&latest.current.ctx?.token===ctx.token)await draft(result.text)
      }catch(err){if(latest.current?.visible&&latest.current.ctx?.token===ctx.token)issue(err)}
      finally{setScanning(false)}
    }
    const deviceCall=(action,value)=>call('device',{action,value})
    const relay=useDeviceRelay({ctx,latest,sharing,deviceCall,issue,pairs,busy,pane,messages,working:!!controls?.isWorking})
    const quickAction=action=>call('quick',action).then(setQuick,issue)
    useEffect(()=>{
      if(ctx&&page==='quick')void quickAction('status')
    },[ctx?.token,page])
    useEffect(()=>{
      if(ctx&&quick.on&&(!pane.isVisible||!pane.isFocusedGroup))void quickAction('off')
    },[ctx?.token,quick.on,pane.isVisible,pane.isFocusedGroup])
    useEffect(()=>{
      if(!ctx)return
      return api.subscribe(async(token,event)=>{
        if(ctx.token!==token)return
        const current=latest.current
        if(event.kind==='quick'){
          if(!current.visible||ctx.token!==current.ctx?.token)return
          if(event.error){setError(event.error);return}
          if(event.text)draft(event.text)
          else composerRef.current?.focus({caretAtEnd:true})
          return
        }
        if(event.kind==='state'){setDevice(event.state);return}
        await relay(event)
      })
    },[ctx?.token])
    useEffect(()=>{
      if(page==='devices'&&ctx)void deviceCall('status').then(setDevice,issue)
    },[page,ctx?.token])
    const {draft,draftPanel,draftCount,asideBusy,plainInput,prepareInput,changeCommand,referenceFile}=useDraftTools({ctx,pane,composerRef,page,open,close,call,issue,setNotice,bar})
    const flow=useProposal({bar,ctx,active:activePane,transport,composerRef,model,working:busy,busy:busy||waiting,
      automatic:availability?availability.catalog?.automatic:models[0]?.value,
      refreshModel:checkConnection,messages,notice:setNotice,verifyChat,call,
      connect:()=>open('teams',bar.current?.querySelector('.local-strip [data-entry=tools]'))})
    const presenting=!!flow.view&&flow.view.phase!=='armed'
    const workspaceKind=useStore(s=>flow.simple||busy||messages.length||presenting?null:projectStartKind(s,transport.worktreeId))
    useLayoutEffect(()=>{
      if(!activePane||desk||preferences||bot||page||busy||waiting||messages.length||flow.view||isTeam)return
      const receive=e=>{
        const {tree,tabId,sessionId,fileTabId,path,lookup}=e.detail||{}
        const live=latest.current
        if(e.defaultPrevented||!sessionId||sessionId!==ctx.id||live.ctx?.token!==ctx.token||
           !live.visible||live.busy||live.messages.length||document.querySelector('dialog[open]'))return
        const state=getStore()
        const tab=tree&&tree===state.activeWorktreeId&&state.getActiveTab(tree)
        if(!tab||tab.id!==tabId||tab.entityId!==ctx.id||tab.agentSessionAgent!=='studio-local'||
           tab.executionHostId!=='local'||!path||path!==projectReference(state,tree,fileTabId))return
        try{
          if(referenceFile(path,tree,lookup===true))e.preventDefault()
        }catch{ /* The new editor has not attached to this session yet. */ }
      }
      window.addEventListener('studio-project-reference',receive)
      return ()=>window.removeEventListener('studio-project-reference',receive)
    },[activePane,ctx?.token,page,desk,preferences,bot,busy,waiting,messages.length,flow.view,isTeam])
    const previewHome=activePane&&flow.canPlan&&!flow.view&&!busy&&!waiting&&!messages.length
    // Checking a completed answer works in project chats too. Keep automatic
    // interception of the send action limited to the daily task view.
    const showLength=activePane&&flow.allowManual&&!flow.view&&!busy&&!waiting&&!desk&&!page&&!preferences&&!bot
    const over=React.useMemo(()=>showLength?replyLength(messages):null,[showLength,messages])
    const checkFact=activePane&&(flow.canPlan||isTeam)&&!flow.view&&!busy&&!waiting&&!preferences&&!bot&&!page
    const reminder=React.useMemo(()=>checkFact?factReview(messages):null,[checkFact,messages])
    function openFact(){
      if(!reminder||latest.current?.ctx?.token!==ctx?.token||latest.current.busy||!latest.current.visible||
          latest.current.messages.at(-1)?.id!==reminder.id||document.querySelector('dialog[open]'))return
      const now=factReview(latest.current.messages)
      if(now?.seed.draft===reminder.seed.draft&&now.seed.request===reminder.seed.request)
        launch({type:'proof',seed:now.seed})
    }
    function shorten(){
      if(!over||latest.current?.ctx?.token!==ctx?.token||latest.current?.busy||!latest.current.visible||
         latest.current.messages.at(-1)?.id!==over.id||document.querySelector('dialog[open]'))return
      void draft(shorteningRequest(over,latestQuestion(latest.current.messages)))
    }
    const memory=useChatMemory({id:ctx?.token,visible:activePane,open:page==='teams',call,issue,close:()=>{close();committed()},
      working:busy||flow.view?.phase==='planning'||asideBusy,
      candidate:(!isTeam&&(!model||model==='auto')||isTeam&&automaticDiscussion(current,models))&&
        (availability?availability.catalog?.automatic:models[0]?.value)||null,
      blocked:busy||waiting||checking||presenting||asideBusy||sharing})
    useEffect(()=>{
      if(!activePane||desk||preferences||bot||busy||waiting||presenting||asideBusy)return
      const root=bar.current?.closest('[data-native-chat-root]')
      if(!root)return
      async function recover(e){
        const button=e.target
        if(e.defaultPrevented||!button.matches?.('.folio-interrupt button[data-recover]')||
           button.closest('[data-native-chat-root]')!==root||latest.current.ctx?.token!==ctx.token||
           !latest.current.visible||latest.current.busy||getStore().activeView!=='terminal'||
           document.querySelector('dialog[open]')||pop.current?.matches(':popover-open'))return
        const tool=button.dataset.recover==='tool'
        if(isTeam&&!tool)return
        e.preventDefault()
        if(button.dataset.recover==='model'){open('teams',button);return}
        const text=tool?missingToolDraft(latest.current.messages,e.detail):recoveryQuestion(latest.current.messages,e.detail)
        if(!text){setNotice(tool?'未找到对应的原指令。请从「工具」重新选择。':'请手动复制原问题，并检查原来的附件或引用。');return}
        try{
          const input=prepareInput(text)
          if(input.occupied){setNotice(tool?'已保留你的输入。按 ⌘S 暂存后再补充。':'当前输入已保留。先暂存草稿，再放回问题。');return}
          await input.apply()
          if(latest.current.ctx?.token!==ctx.token||!latest.current.visible)return
          composerRef.current?.focus({caretAtEnd:true})
          setNotice(tool?'':'已放回问题。检查后再发送。')
        }catch{if(latest.current.ctx?.token===ctx.token)setNotice('输入已变化，请检查后再试。')}
      }
      root.addEventListener('studio-unanswered',recover)
      return ()=>root.removeEventListener('studio-unanswered',recover)
    },[activePane,ctx?.token,desk,preferences,bot,busy,waiting,presenting,asideBusy,isTeam,page])
    async function tryExample(text){
      const start=latest.current
      try{
        if(!activePane||!flow.canPlan||flow.view||busy||waiting)return
        const input=prepareInput(text)
        if(input.occupied){
          setNotice('已保留你的输入。先暂存草稿，或直接点「帮我分工」预览自己的需求。')
          return
        }
        await input.apply()
        if(!latest.current.visible||latest.current.ctx?.token!==start.ctx?.token||
          latest.current.busy||latest.current.model!==start.model||latest.current.transport!==start.transport||
          plainInput()!==text)return
        flow.manual()
      }catch(err){if(latest.current.ctx?.token===start.ctx?.token)issue(err)}
    }
    function followGuide(id){
      if(id==='excerpt'){setDesk({type:'proof',seed:excerptExample});return}
      if(!['plan','library','drafts','crew','review','teams','weekly'].includes(id)){setDesk(id);return}
      setDesk(null)
      requestAnimationFrame(()=>{
        if(!bar.current||!latest.current?.visible||latest.current?.ctx?.token!==ctx.token||
           getStore().activeView!=='terminal'||document.querySelector('dialog[open]'))return
        if(id==='plan'||id==='library'){
          if(flow.allowManual){
            if(id==='plan')flow.manual()
            else flow.openLibrary()
          }
          else if(isTeam)setNotice('当前正在使用固定团队。先点「切回单聊」再试智能分工。')
          else setNotice('请在普通本机单聊里使用分工。')
        }
        else if(id==='review')void draft(reviewExample,{review:true})
        else open(id,bar.current.querySelector('.local-strip [data-entry=teams]')||bar.current.querySelector('.local-strip [data-entry=tools]'))
      })
    }
    async function checkConnection(){
      if(checking||!ctx)return
      setChecking(true)
      try{
        const status=await api.chat(null,'maintenance',{action:'status'})
        if(ctx.token===latest.current?.ctx?.token){
          setAvailability({catalog:status.catalog})
          return status.catalog?.automatic
        }
      }catch(e){
        if(ctx.token===latest.current?.ctx?.token)issue(e)
      }finally{
        if(ctx.token===latest.current?.ctx?.token)setChecking(false)
      }
    }
    function verifyChat(){
      const view=latest.current
      if(view?.ctx?.token!==ctx.token||!view.visible||!sameLocalChat(transport,view.transport,ctx.id)||getStore().activeView!=='terminal')
        throw Error('请回到原对话再试。')
      if(view.busy)throw Error('请等本轮结束后再切换。')
    }
    async function applyChoice(team,choice){
      verifyChat()
      const id=choice??(team?.id?'team-'+team.id:team?'studio-team':'auto')
      const surface=transport.optionsSurface
      const desc=surface.getSnapshot().find(o=>o.category==='model'||o.id==='model')
      if(!desc||!desc.settable)throw Error('模型正在连接，请稍后再切换。')
      await surface.setOption(desc.id,id)
      verifyChat()
      setActivated(team?id:'')
      if(team)setNotice('')
      else if(isTeam)setNotice('已切回单聊')
    }
    async function saveTeam(data){
      const team=await call('saveTeam',data)
      const fresh=await call('get')
      if(latest.current?.ctx?.token!==ctx.token)throw Error('团队已保存，请在原聊天里选择。')
      setCtx(fresh)
      return team
    }
    function sameTeam(before,after){
      return !!after&&before.title===after.title&&before.mode===after.mode&&
        JSON.stringify(before.members)===JSON.stringify(after.members)
    }
    async function verifyDivision(team){
      verifyChat()
      if(!team&&!isTeam)return
      const fresh=await call('get')
      verifyChat()
      const found=model==='studio-team'?fresh.starter:fresh.teams.find(t=>model==='team-'+t.id)
      if(latest.current.model!==model||!team||!sameTeam(team,found)){
        setCtx(fresh)
        throw Error('团队分工已变化。请核对当前分工，再决定是否填入。')
      }
    }
    async function activate(team){
      if(waiting)throw Error('正在切换，请稍后再试。')
      verifyChat()
      setWaiting(true)
      try{
        const fresh=await call('get')
        verifyChat()
        const selected=team.id?fresh.teams.find(t=>t.id===team.id):weeklySetup(fresh.teams)
        if(!sameTeam(team,selected)||latest.current.model!==model){
          setCtx(fresh)
          throw Error('团队分工已变化。请核对当前分工，再决定是否启用。')
        }
        const saved=selected.id?selected:await saveTeam(selected)
        if(selected.id)setCtx(fresh)
        await applyChoice(saved)
        return saved
      }finally{setWaiting(false)}
    }
    function committed(){
      setDesk(null)
      requestAnimationFrame(()=>{
        if(latest.current?.ctx?.token===ctx.token&&latest.current.visible)composerRef.current?.focus({caretAtEnd:true})
      })
    }
    async function choose(team,choice) {
      if(busy||waiting)return
      setWaiting(true);setError('')
      try {
        await applyChoice(team,choice)
        close()
        composerRef.current?.focus()
      } catch(e){issue(e)}finally{setWaiting(false)}
    }
    async function createBot(member={}) {
      try{const Dialog=await loadBotDialog();close();setBot({Dialog,name:'',role:'',model:'auto',...member})}
      catch(e){issue(e)}
    }
    async function change(data) {
      const settings=await call('change',{revision:ctx.settings.revision,...data})
      if(latest.current?.ctx?.token!==ctx.token)return
      setCtx(x=>x?.token===ctx.token&&x.settings.revision<=settings.revision?{...x,settings}:x)
      setUndo(null)
      if(!['task','remove','toggle','undoBatch'].includes(data.type)){close();setNotice(labels[data.type]+'已保存')}
    }
    async function importTasks(titles) {
      if(!activePane||latest.current.ctx?.token!==ctx.token)throw Error('请回到原对话再试。')
      const settings=await call('change',{type:'taskBatch',titles,revision:ctx.settings.revision})
      if(latest.current?.ctx?.token!==ctx.token)return
      setCtx(x=>x?.token===ctx.token&&x.settings.revision<=settings.revision?{...x,settings}:x)
      setUndo({count:settings.tasks.length-ctx.settings.tasks.length,revision:settings.revision})
      setDesk(null)
      requestAnimationFrame(()=>{
        if(latest.current?.ctx?.token===ctx.token&&latest.current.visible&&bar.current)
          open('tasks',bar.current.querySelector('[data-entry=tasks]'))
      })
    }
    const work=ctx?.continuity?.workflow
    useEffect(()=>{
      if(activePane)window.dispatchEvent(new Event('studio-activity-changed'))
    },[activePane,ctx?.id,ctx?.settings.revision,draftCount,work?.status,work?.updatedAt])
    const state=workflowState(work,busy)
    const taskCount=(ctx?.settings.tasks.filter(t=>!t.done).length||0)+(state&&!state.finished&&!state.running?1:0)
    const action=(kind,label=labels[kind],detail=actionById[kind]?.[2]||menuById[kind]?.note)=> <button key={kind} type="button"
      data-entry={kind} title={detail} aria-label={kind==='teams'?'模型与权限 · '+label:label} aria-haspopup="dialog" aria-controls={oid} aria-expanded={page===kind||trail.includes(kind)}
      onClick={e=>open(kind,e.currentTarget)}><Icon name={kind}/><span>{label}</span>
      {kind==='tasks'&&taskCount>0&&<small aria-hidden="true">{taskCount}</small>}</button>
    const choiceName=current?.title||activeChoice?.label?.replace(/^团队 · /,'')||(isTeam?'原团队':'自动选模型')
    const modelLabel=isTeam?'团队 · '+choiceName:missingModel?'检查模型':model?.startsWith('read-')?'本机只读':model&&model!=='auto'?choiceName:'自动选模型'
    const routingLabel=flow.mode==='direct'?'直接回答':'自动判断'
    const toolbar=<div className={'orca-local-actions'+(ctx&&personal.length?' studio-model-ready':'')} ref={bar}>
      <div className={'local-strip'+(flow.simple?' sp-strip':'')} data-can-preserve-plan={flow.canPreserve?'':undefined}>
        {flow.simple?<>{flow.canPlan?<>
          <button type="button" data-entry="routing" aria-controls={oid} aria-haspopup="dialog"
            aria-expanded={page==='routing'} title="切换回答方式，或选择已保存的分工"
            onClick={e=>open('routing',e.currentTarget)} disabled={presenting}>
            <Icon name="routing"/><span>{flow.view?.phase==='armed'?'本次分工':routingLabel}</span>
            <svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 4l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.6"/></svg>
          </button>
          {flow.view?.phase!=='armed'&&<button type="button" data-entry="together" title="根据这次需求建议分工，确认后才开始"
            disabled={!activePane||busy||waiting||presenting} onClick={()=>{close();flow.manual()}}>
            <Icon name="together"/><span>帮我分工</span>
          </button>}
        </>:action('teams',modelLabel,'模型与权限 · 当前使用'+choiceName)}
        {action('tools','更多','模型、待办、草稿和全部工具（⌥⌘L）')}</>:<>
        {action('tools','工具','查找工具、临时提问、草稿箱（⌥⌘L）')}
        <button type="button" data-entry="together" aria-haspopup="dialog" title="按需求安排分工、套用分工或管理团队"
          aria-label="分工协作" onClick={()=>launch('together')}><Icon name="together"/><span>分工协作</span></button>
        {action('teams',modelLabel,'模型与权限 · 当前使用'+choiceName)}
        {action('tasks',taskCount?'待办 '+taskCount:'待办')}
        {action('settings','对话设置','对话设置、记忆与设备共享')}</>}
      </div>
      <div ref={pop} popover="auto" data-page={page} id={oid} role="dialog" aria-labelledby={oid+'-title'} className={page==='crew'&&edit?'local-pop sd-crew-editor':'local-pop'}
        onToggle={e=>{if(e.newState==='closed'&&!pop.current?.matches(':popover-open')){setPage('');setTrail([]);setQuery('')}}}
        onKeyDown={e=>{
          e.stopPropagation()
          if(e.key==='Escape'&&!e.nativeEvent.isComposing&&!e.defaultPrevented){
            e.preventDefault()
            if(trail.length)back()
            else{close();anchor.current?.focus()}
          }
        }}>
        <div className="local-title">{!!trail.length&&!(page==='crew'&&edit)&&<button onClick={back} aria-label={'返回'+labels[trail.at(-1)]}><Icon name="back"/></button>}
          <strong id={oid+'-title'} tabIndex={-1}>{page==='crew'&&edit?(edit.id?'编辑团队':'新建团队'):labels[page]}</strong><span className="studio-grow"/>
          <button onClick={()=>{close();anchor.current?.focus()}} aria-label="关闭面板"><Icon name="close"/></button></div>
        {error&&<p role="alert">{error}</p>}
        {!ctx&&!error&&<p>正在连接当前聊天…</p>}
        {page==='routing'&&<div className="sp-routing">
          {[['auto','自动判断','简单问题直接答，复杂任务先让你确认分工。'],['direct','直接回答','这段对话不自动建议。仍可点「帮我分工」。']].map(([id,name,caption])=>
            <button key={id} type="button" aria-pressed={flow.mode===id} data-route={id} onClick={()=>{close();flow.selectMode(id)}}>
              <span><strong>{name}</strong><small>{caption}</small></span>{flow.mode===id&&<span aria-hidden="true">✓</span>}
            </button>)}
          <button type="button" data-entry="saved" onClick={()=>{close();flow.openLibrary()}}>
            <Icon name="gallery"/><span>已保存的分工</span><small>{flow.library.length||''}</small><Icon name="next"/></button>
        </div>}
        {draftPanel}
        {page==='settings'&&ctx&&<Display/>}
        {page==='changes'&&ctx&&<Changes items={ctx.continuity?.checkpoints} draft={draft}/>}
        {page==='tasks'&&ctx&&<Progress work={work} busy={busy} open={open} draft={draft}/>}
        {menuById[page]&&ctx&&!(page==='changes'&&ctx.continuity?.checkpoints?.length)&&<ToolList simple={flow.simple} taskCount={taskCount} launch={launch} createBot={createBot} draftCount={draftCount} asideBusy={asideBusy} page={page} draft={draft} open={open} query={query} setQuery={setQuery} systemSettings={systemSettings}/>}
        {ctx&&page==='snapshot'&&<div className="studio-log">
          <p>点选要分析的 Mac 窗口。识别出的文字会放入聊天草稿，检查后再发送。</p>
          <p className="studio-note">按 Esc 取消。只在本机识别文字，用完即删除临时截图。macOS 可能会请求录屏权限。</p>
          <button type="button" className="studio-solid" disabled={scanning} onClick={scan}>{scanning?'等待选择或识别…':'选择窗口…'}</button>
        </div>}
        {ctx&&page==='quick'&&<div className="studio-log">
          <button className="studio-outline" onClick={()=>quickAction('pin')}>{quick.pinned?'取消窗口置顶':'将当前窗口置顶'}</button>
          <p>全局快捷键只关联当前聊天。切换聊天后自动停用。</p>
          <div className="local-commands">
            <span>⌃⌥⌘ J　唤起聊天</span><span>⌃⌥⌘ S　选中文字</span>
            <span>⌃⌥⌘ O　截图取字</span><span>⌃⌥⌘ P　Safari 正文</span>
          </div>
          <p className="studio-note">取字仅填入草稿，已有草稿会保留。系统可能要求辅助功能、录屏或自动化权限。</p>
          <button className="studio-solid" onClick={()=>quickAction(quick.on?'off':'on')}>{quick.on?'停用全局快捷键':'本聊天启用全局快捷键'}</button>
        </div>}
        {ctx&&page==='arena'&&<div className="studio-log">
          <p>各成员从同一次 Git 提交出发，分别在独立工作树中实现方案。单聊时默认生成两份。</p>
          <p className="studio-note">只在项目根目录使用。创建候选和合入分开确认。保留全部分支，不自动测试或推送。</p>
          <button className="studio-solid" onClick={()=>draft('/竞技场 ')}>创建候选方案</button>
          <button onClick={()=>draft('/方案')}>列出本聊天方案</button>
          <div className="studio-inline">
            <button onClick={()=>draft('/方案 ')}>按编号查看差异</button>
            <button onClick={()=>draft('/采纳 ')}>采纳已查看的方案</button>
          </div>
        </div>}
        {ctx&&page==='teams'&&<>
          <div className="studio-log studio-model">
            {isTeam&&<div className="sd-active-crew">
              <h3>{choiceName}</h3>
              <p>{model==='studio-team'?'这段旧对话沿用规划员和评审员，按需发言，可能使用同一模型。':
                current?teamSummary(current):'这段聊天正在沿用已移除的团队。'}</p>
              <button type="button" className="studio-solid" onClick={()=>choose(null,'auto')} disabled={busy||waiting}>切回单聊</button>
            </div>}
            <label>本机模型
              <select aria-label="单人助手的本机模型" value={isTeam?'':model||'auto'} disabled={!personal.length||busy||waiting}
                onChange={e=>choose(null,e.target.value)}>
                {isTeam&&<option value="" disabled>正在用{choiceName}，选择模型切回单聊</option>}
                {!personal.length&&!isTeam&&<option value="auto">正在连接模型…</option>}
                {personal.map(o=><option key={o.value} value={o.value}>{o.label||o.value}</option>)}
              </select>
            </label>
            <div className="studio-inline"><small>{busy?'本轮结束后可以切换。':isTeam?'选择模型即切回单聊。':model?.startsWith('read-')?'允许只读当前项目。':'默认仅对话，可用 @ 引用文件。'}</small>
              <span className="studio-grow"/>
              <button disabled={!personal.length||busy||waiting} onClick={moreProviders}>其他模型服务…</button>
            </div>
          </div>
          {memory.panel}
          <div className="sd-connection">
            <div role="status">
              {checking?<p>正在读取本机模型列表…</p>:availability?.catalog?<p>已找到 {availability.catalog.service} 的 {availability.catalog.count} 个模型。自动选择可用 <bdi>{availability.catalog.automatic}</bdi>。发送一句话测试回答。</p>:
                (availability||missingModel)?<p>暂未读到可选模型。请在这台 Mac 上打开 Sushi、Ollama 或 LM Studio，启动本机服务并加载模型，再点「重新检查」。随手整理和发前核对仍可用。</p>:
                <p className="studio-note">检查服务仅获取模型列表，不发送聊天内容。</p>}
            </div>
            <button type="button" disabled={checking} onClick={checkConnection}>{checking?'检查中…':availability||missingModel?'重新检查':'检查连接'}</button>
          </div>
          <div className="sd-advanced-link">
            <button type="button" onClick={()=>open('crew')}><Icon name="together"/>{isTeam?'管理当前团队':'自定义团队'}<span className="studio-grow"/><Icon name="next"/></button>
          </div>
        </>}
        {ctx&&(page==='crew'||page==='weekly')&&<>
          {page==='crew'&&isTeam&&!edit&&<div className="studio-inline sd-active-crew">
            <strong>使用中 · {choiceName}</strong><span className="studio-grow"/>
            <button type="button" className="studio-outline" disabled={busy||waiting} onClick={()=>choose(null,'auto')}>切回单聊</button>
          </div>}
          <Teams blocked={waiting||busy} context={ctx} current={current} edit={edit} setEdit={setEdit} choose={choose} createBot={createBot} models={models} draft={draft}
            plans={flow.library} suggest={flow.allowManual&&!presenting&&!isTeam?()=>{close();followGuide('plan')}:null}
            preview={page==='weekly'} close={()=>{close();anchor.current?.focus()}}
            save={saveTeam}
            remove={async id=>setCtx({...ctx,teams:await call('removeTeam',id)})}/></>}
        {ctx&&page==='steps'&&<div className="studio-inline"><button onClick={()=>draft('/工作流 ')}>使用已保存的流程</button>{work&&<button onClick={()=>open('tasks')}>查看最近进度</button>}</div>}
        {ctx&&['steps','memory','tasks','behavior'].includes(page)&&<Editor key={page} kind={page} change={change} settings={ctx.settings} draft={draft}
          launch={launch} undo={undo?.revision===ctx.settings.revision?undo:null}
          workflows={ctx.workflows} updateTemplates={async data=>setCtx(await call('workflow',data))}/>}
        {ctx&&page==='devices'&&<Devices status={device} chatTitle={pairs[0]?.q.slice(0,50)} canShare={!busy&&!!pairs.length}
          command={(action,value)=>deviceCall(action,action==='start'?{rows:pairs,busy}:value).then(setDevice,issue)} onChat={close}/>}
      </div>
    </div>
    return <slot.Provider value={toolbar}>
      {desk&&activePane&&(desk==='guide'?<Guide close={()=>setDesk(null)} start={followGuide}/>:
        inCollaboration?
        <Collaboration initial={desk?.scene||desk} personalize={desk?.origin}
          teams={ctx.teams} current={current} blocked={waiting||busy||presenting} offline={missingModel}
          canArrange={flow.allowManual} savedPlans={flow.library.length}
          key={ctx.token} token={ctx.token} resume={materials} verify={verifyDivision}
          detached={isTeam&&!current?choiceName:''} single={()=>applyChoice(null,'auto')}
          start={followGuide} close={()=>setDesk(null)} prepareInput={prepareInput} plainInput={plainInput}
          committed={committed} activate={activate}/>:
        desk==='notes'||desk?.type==='notes'?
        <Actions seed={desk?.seed} close={()=>setDesk(null)} plainInput={plainInput} latest={busy?'':latestReply(messages)}
          settings={ctx.settings} importTasks={importTasks}/>:
        desk==='demo'||desk==='proof'||desk?.type==='proof'?
        <Proof trial={desk==='demo'} seed={desk?.seed} close={()=>setDesk(null)} plainInput={plainInput} latest={busy?'':latestReply(messages)}
          question={busy?'':latestQuestion(messages)}/>:
        <Recipes entry={desk?.type==='recipe'?desk.id:desk} close={()=>setDesk(null)} call={call} onShelf={setShelf}
          plainInput={plainInput} prepareInput={prepareInput} committed={committed}/>)}
      {preferences&&ctx&&<Preferences close={()=>setPreferences(false)} advanced={advancedSettings} openLocal={openPreferenceTool}
        model={memory.label&&!isTeam&&!missingModel?modelLabel+' · '+memory.label:modelLabel} mode={flow.mode}
        canRoute={flow.canPlan&&!presenting} locked={presenting} loadDraft={async meta=>{
        const rows=await call('preview',meta)
        if(latest.current?.visible&&latest.current.ctx?.token===ctx.token){
          setPreferences(false)
          await draft(importBody(rows))
        }
      }}/>}
      {!busy&&!messages.length&&!presenting&&<div className="studio-intro">
        {flow.simple&&<div className="studio-hero-halo" role="group" aria-label="多 Bot 协作席位环">
          <button type="button" className="studio-ring-pill" data-ring="host"
            onClick={e=>open('teams',e.currentTarget)} title="切换本机主模型与运行权限">
            <i className="studio-ring-avatar" data-tone="host" aria-hidden="true">主</i>
            <span>{!personal.length?'连接本机模型…':modelLabel}</span>
            <em className="studio-ring-pulse" aria-hidden="true"/>
          </button>
          <button type="button" className="studio-ring-pill" data-ring="crew"
            aria-pressed={!!isTeam||undefined}
            onClick={e=>open('crew',e.currentTarget)} title="编排主笔、复核与多角色协作团队">
            <i className="studio-ring-avatar" data-tone="crew" aria-hidden="true">协</i>
            <span>{isTeam?choiceName:(ctx?.teams?.length?ctx.teams.length+' 组协作团队':'主笔 ⇄ 复核分工')}</span>
          </button>
          {localBots.slice(0,3).map((b,idx)=><button key={b.id||idx} type="button"
            className="studio-ring-pill" data-ring="bot"
            onClick={e=>open('crew',e.currentTarget)} title={'与「'+(b.name||'本地助手')+'」组队协作'}>
            <i className="studio-ring-avatar" data-tone={String((idx%3)+1)} aria-hidden="true">
              {(b.name||'B').trim().slice(0,1)}
            </i>
            <span>{b.name||'本地助手'}</span>
          </button>)}
          <button type="button" className="studio-ring-pill studio-ring-add"
            onClick={()=>void createBot('','')} title="新建专属本机机器人助手（Bot）">
            <Icon name="newbot"/><span>新建 Bot</span>
          </button>
        </div>}
        <div className="studio-intro-main">
          <div>
            {!flow.simple&&<ProjectPosition tree={transport.worktreeId} sessionId={pane.sessionId}/>}
            <h2>{isTeam?'交给团队做什么？':flow.simple?'你想完成什么？':
              workspaceKind==='home'?'今天想完成什么？':workspaceKind==='folder'?'想用这些文件做什么？':'这个项目需要做什么？'}</h2>
            {!flow.simple&&flow.allowManual&&!flow.view&&<p>{workspaceKind==='home'?
              '可以直接提问，也可以输入 @ 选文件。要添加文件夹，点「切换项目」。':workspaceKind==='folder'?
              '输入 @ 选择文件，或从「项目文件」打开。需要协作时，点「按我的需求分工」。':
              '说说你要的结果，用 @ 选择相关文件。需要协作时，点「按我的需求分工」。'}</p>}
            {flow.canPlan&&!flow.view&&<p>{flow.mode==='direct'?'直接回答。有需要时，点「帮我分工」。':'简单问题直接答。需要几步完成的事，先看分工再决定。'}</p>}
          </div>
          {flow.simple&&!missingModel&&<button className="folio-local" type="button" aria-haspopup="dialog"
            onClick={e=>open(isTeam?'crew':'teams',e.currentTarget)} title={isTeam?'自定义团队':'模型与权限'}>
            <Icon name={isTeam?'together':'project'}/><span>{isTeam?'管理团队':!personal.length?'检查本机模型…':memory.label?'本机 · '+memory.label:modelLabel}</span>
            <Icon name="next"/>
          </button>}
        </div>
      </div>}
      {(quick.on||sharing||asideBusy||notice||error||missingModel||memory.active||busy&&memory.label)&&!page&&<div className="studio-notices orca-local-actions">
        {(memory.active||busy&&memory.label)&&<button type="button" className="sd-memory-on" onClick={e=>open('teams',e.currentTarget)}>
          {memory.label==='按需加载'?'内存已自动调节':memory.label}{busy&&memory.budget?' · 缓存上限 '+memory.budget+' GB':''}<Icon name="next"/></button>}
        {missingModel&&!error&&!busy&&<button type="button" onClick={()=>open('teams',bar.current.querySelector('.local-strip [data-entry=teams]')||bar.current.querySelector('.local-strip [data-entry=tools]'))}>
          暂未找到本机模型 · 查看连接步骤<Icon name="next"/></button>}
        {quick.on&&<button onClick={()=>open('quick',bar.current)}>快捷键已开</button>}
        {sharing&&<button onClick={()=>open('devices',bar.current)}>正在共享 · 管理</button>}
        {asideBusy&&<button onClick={()=>open('aside',bar.current)}>临时提问进行中</button>}
        {notice&&!error&&<span role="status">{notice}</span>}
        {error&&<button role="alert" onClick={()=>setError('')}>{error}　关闭</button>}
      </div>}
      {reminder&&hiddenFact!==reminder.id&&<div className="folio-length folio-fee" role="group" aria-label={reminder.time?'上条答复的时间安排':'上条答复的收费说明'}>
        <span role="status">{reminder.time?'「'+reminder.time+'」在原定时段之外。':reminder.free?'答复里的免费条件需要确认。':'答复里的收费标准需要确认。'}</span>
        <button type="button" onClick={openFact} aria-haspopup="dialog">核对并修改</button>
        <button type="button" aria-label={reminder.time?'关闭时间提醒':'关闭收费提醒'} onClick={()=>hideFact(reminder.id)}><Icon name="close"/></button>
      </div>}
      {over&&hiddenLength!==over.id&&<div className="folio-length" role="group" aria-label={over.wanted?'上条答复格式':'上条答复字数'}>
        <span role="status" title="按原文的非空行计算，窗口折行不计。字数含标点和格式符，不计空白。">
          {over.wanted&&over.lines!==over.wanted
            ?<>上条答复有 {over.lines} 行，要求 {over.wanted} 行{over.limit&&over.count>over.limit?'，也超过 '+over.limit+' 字':''}</>
            :<>上条答复 {over.count} 字，超过 {over.limit} 字上限</>}
        </span>
        <button type="button" onClick={shorten} title="只填入要求，核对后再发送。原答复会保留。">{over.wanted&&over.lines!==over.wanted?'填入调整要求':'填入精简要求'}</button>
        <button type="button" aria-label={over.wanted?'关闭格式提醒':'关闭字数提醒'} onClick={()=>hideLength(over.id)}><Icon name="close"/></button>
      </div>}
      <PromptHint direction={previewHome?setDirection:null} mode={flow.mode} active={activePane&&!busy&&!presenting} team={!!isTeam} offline={missingModel&&!error} sessionId={pane.sessionId} composerRef={composerRef} bar={bar}
        crew={isTeam?{title:choiceName,rolesAsTitle:rolesAsTitle(current),summary:current?teamSummary(current):'列表中已移除，本聊天仍保留原分工。',
          example:weeklyExample(current),compact:!!current&&!!messages.length&&activated!==model,fill:draft}:null}
        blocked={waiting} choose={choose} sample={changeCommand} clearMode={changeCommand}
        personalize={(scene,origin)=>launch({type:'personalize',scene,origin})}/>
      <Proposal flow={flow} memoryActive={memory.active} openTeams={()=>followGuide('crew')}/>
      {children}
      {!busy&&!messages.length&&!presenting&&<Shortcuts simple={flow.simple} shelf={shelf} launch={launch} fill={draft}
        preview={previewHome?tryExample:null}
        direction={direction?.sessionId===pane.sessionId&&direction?.mode===flow.mode?direction:null}
        inspect={()=>flow.manual()} resume={flow.focus} offline={missingModel&&!error}
        workspaceKind={workspaceKind} workspacePlan={!flow.simple&&flow.allowManual&&!flow.view&&!waiting&&activePane?()=>flow.manual():null}
        library={flow.allowManual&&!flow.view&&activePane?flow.openLibrary:null} saved={flow.library.length}/>}
      {flow.simple&&!busy&&!messages.length&&!presenting&&<section className="studio-bento-grid" aria-label="快捷工作舱">
        <button type="button" className="studio-bento-card" data-bento="collab"
          onClick={e=>open('crew',e.currentTarget)}>
          <div className="studio-bento-top">
            <span className="studio-bento-icon" data-tone="violet"><Icon name="together"/></span>
            <small>{localBots.length>0?localBots.length+' 个专属 Bot':'多角色协作'}</small>
          </div>
          <strong>多 Bot 团队编排</strong>
          <p>组合主笔、审校与自定义 Bot 角色，先审分工单再按步执行。</p>
        </button>
        <button type="button" className="studio-bento-card" data-bento="recipes"
          onClick={()=>launch('gallery')}>
          <div className="studio-bento-top">
            <span className="studio-bento-icon" data-tone="teal"><Icon name="gallery"/></span>
            <small>结构化模板</small>
          </div>
          <strong>周报 · 比价 · 纪要库</strong>
          <p>一键套用高频办公与核对模板，只填草稿不抢先发送。</p>
        </button>
        <button type="button" className="studio-bento-card" data-bento="notes"
          onClick={()=>launch('notes')}>
          <div className="studio-bento-top">
            <span className="studio-bento-icon" data-tone="rose"><Icon name="notes"/></span>
            <small>零模型本机</small>
          </div>
          <strong>随手整理与发前核对</strong>
          <p>离线秒提会议待办、核对原文数字与收费时段差异。</p>
        </button>
      </section>}
      {bot&&<bot.Dialog open initialName={bot.name} initialPurpose={bot.role} hosts={['local']}
        initialSetup={{agent:'studio-local',launch:{model:bot.model||'auto'}}} onOpenChange={next=>{if(!next)setBot(null)}}/>}
    </slot.Provider>
  }
  return props=>api&&!props.transport?.runtimeEnvironmentId?<NativeActions {...props}/>:props.children
}

// The originating chat owns its draft. Never use a different pane as a fallback.
let settingsOrigin=null,pendingImport=null
function importBody(rows){
  return '/导入旧记录\n'+rows.map(r=>'我：'+r.q+'\n助手：'+r.a).join('\n\n')
}
function queueImport(origin,meta){
  const pending={id:origin.id,profile:origin.profile,meta}
  pendingImport=pending
  setTimeout(()=>{if(pendingImport===pending)pendingImport=null},10000)
  origin.back()
}
export function createStudioSettings(React,useStore){
  const {useState,useEffect}=React
  const call=(action,value)=>window.studio.chat(null,'maintenance',{action,value})
  return function StudioSettings({settings,updateSettings,hostScope,query,loadDraft,part}){
    const [mode,setMode]=useState(''),[status,setStatus]=useState(null)
    const [list,setList]=useState(null),[item,setItem]=useState(null)
    const [issue,setIssue]=useState(''),[busy,setBusy]=useState(false),[notice,setNotice]=useState('')
    const [origin]=useState(()=>loadDraft||part?null:settingsOrigin)
    const sidebar=useStore(state=>state.rightSidebarOpen)
    useEffect(()=>()=>{if(origin===settingsOrigin)settingsOrigin=null},[origin])
    if(!window.studio||hostScope?.target?.kind!=='local'||!hostScope.available)return null
    if(query?.trim()&&!/本地|助手|维护|聊天|诊断|数据|记录|迁移|导入|历史|侧栏|启动|关于|开源|许可/.test(query))return null
    async function attempt(fn){
      if(busy)return
      setIssue('');setNotice('');setBusy(true)
      try{await fn()}catch(err){setIssue(String(err.message||err).replace(/^Error invoking remote method .*?: Error: /,''))}
      finally{setBusy(false)}
    }
    function toggle(kind){
      setItem(null);setList(null);setStatus(null);setIssue('');setNotice('')
      if(mode===kind){setMode('');return}
      setMode(kind)
      attempt(async()=>{
        if(kind==='archive')setList(await call('archive'))
        else if(kind==='credits')setStatus(await window.studio.chat(null,'credits'))
        else setStatus(await call('status'))
      })
    }
    const command=item?.command||''
    return <section id={part==='display'?undefined:'studio-maintenance'} className="studio-maintenance"
      aria-label={part==='display'?'侧栏显示':'本地助手维护'}>
      {part!=='display'&&<h3>{loadDraft?'本机数据与版本':'本地助手'}</h3>}
      {part!=='data'&&<div className="studio-pref">
        <div><strong>显示文件与 Git 侧栏</strong><p>关闭后为聊天留出空间。也可以点窗口右上角的侧栏按钮切换。</p></div>
        <input type="checkbox" aria-label="显示文件与 Git 侧栏" checked={sidebar} disabled={busy}
          onChange={e=>{
            const enabled=e.target.checked
            attempt(async()=>{
              await updateSettings({rightSidebarOpenByDefault:enabled})
              useStore.getState().setRightSidebarOpen(enabled)
            })
          }}/>
      </div>}
      {part!=='display'&&<>
      <div className="studio-pref">
        <div><strong>旧记录迁移</strong><p>只读预览旧版对话。每次最多导入最近 24 轮文字，保留原记录。</p></div>
        <button disabled={busy} aria-expanded={mode==='archive'} onClick={()=>toggle('archive')}>{mode==='archive'?'收起':'查看记录'}</button>
      </div>
      {mode==='archive'&&list&&<div className="studio-maint-body">
        {item?<><button onClick={()=>{setItem(null);setNotice('')}}>返回列表</button>
          <strong>{item.title}</strong><pre>{item.command.slice('/导入旧记录\n'.length)}</pre>
          {command.length>24000?<p>记录较长，请选择需要的文字自行复制。</p>:<>
            <p>请先检查敏感信息。发送草稿后，内容将保存在目标聊天中。</p>
            {(loadDraft||origin)&&<button disabled={busy} onClick={()=>loadDraft?attempt(()=>loadDraft(item.meta)):queueImport(origin,item.meta)}>放入原聊天草稿</button>}
            <button onClick={()=>attempt(async()=>{await navigator.clipboard.writeText(command);setNotice('已复制，在目标聊天粘贴并检查后发送。')})}>复制导入指令</button></>}
        </>:<>
          {!list.length&&<p>当前配置下没有可迁移的旧记录。</p>}
          {list.map(row=><button disabled={busy} className="studio-archive-item" key={row.version} onClick={()=>attempt(async()=>{
            const rows=await call('preview',{id:row.id,version:row.version})
            setItem({title:row.title,meta:{id:row.id,version:row.version},command:importBody(rows)})
          })}>{row.title}<small>{row.folder} · {row.count} 轮</small></button>)}
        </>}
      </div>}
      <div className="studio-pref">
        <div><strong>本机诊断</strong><p>检查本机模型列表、配置和共享状态，不发送聊天内容。</p></div>
        <button disabled={busy} aria-expanded={mode==='status'} onClick={()=>toggle('status')}>{mode==='status'?'收起':'检查'}</button>
      </div>
      {mode==='status'&&status&&<div className="studio-maint-body" role="status">
        <strong>配置可读取 · 版本 {status.version}</strong>
        <p>已保存 {status.teams} 个团队、{status.workflows} 个工作流模板。本窗口{status.sharing?'正在共享聊天':'未开启设备共享'}。</p>
        {status.catalog?<p>{status.catalog.service} 列出 {status.catalog.count} 个模型，自动选择会使用 <bdi>{status.catalog.automatic}</bdi>。</p>:
          <p>未读到本机模型列表。请检查 Sushi、Ollama 或 LM Studio 等本机服务是否已启动并加载模型。</p>}
      </div>}
      <div className="studio-pref">
        <div><strong>关于本地助手</strong><p>面向 Mac 的本机优先问答、多 Bot 协同、分工确认与逐步交付工作台。</p></div>
        <button disabled={busy} aria-expanded={mode==='credits'} onClick={()=>toggle('credits')}>{mode==='credits'?'收起':'开源许可'}</button>
      </div>
      {mode==='credits'&&status&&<div className="studio-maint-body" role="region" aria-label="开源许可">
        <strong>本地助手 v{status.version}（MIT 开源许可）</strong>
        <p>跨项目任务清单、多 Bot 席位编排、零延迟分工预判、内存自动调节和三步逐项确认均在本机运行。</p>
        <pre lang="en" tabIndex={0}>{status.license}</pre>
      </div>}
      </>}
      {(busy||notice)&&<p role="status">{busy?mode==='status'?'正在检查本机服务…':'正在读取…':notice}</p>}
      {issue&&<p role="alert">{issue}</p>}
    </section>
  }
}
