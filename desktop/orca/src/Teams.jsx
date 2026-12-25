import {weeklySample} from './SceneText.js'
const info={smart:'选择合适的成员先答，其他人按需补充。',independent:'其他成员分别作答，主持人汇总。',
      mention:'用 @成员名 点名，或用 @全体 邀请所有人。',debate:'先分别陈述观点，再质疑和汇总。',
      roundtable:'成员自行决定接话、提问或补充，最后汇总。',
      team:'成员自主分工、认领和互评。团队最多可只读项目。'}

const starter={title:'',mode:'discussion',members:[
  {name:'主笔',role:'根据本轮要求、原始材料和复核意见，交付用户要的最终结果。'},
  {name:'复核',role:'核对要求与材料，提出需要更正的事实、数字和遗漏。依据不足时标明待确认。'}
]}
const weekly={title:'周报审校',mode:'discussion',members:[
  {name:'编辑',role:'核对记录和审校意见，按「本周进展」「下周计划」写周报。只交付可直接发送的正文，不附审校过程。'},
  {name:'审校',role:'核对数字、单位和计算关系。列出原文中能确认的数字，有具体矛盾时指出依据。不代写周报。'}
]}
export function memberOrder(team){
  const indexes=team.members.map((_,i)=>i)
  return team.mode==='discussion'?[...indexes.slice(1),0]:indexes
}
export function automaticDiscussion(team,models){
  return typeof team?.id==='string'&&!!team.id&&team.mode==='discussion'&&Array.isArray(models)&&models.length===1&&
    Array.isArray(team.members)&&team.members.length>=2&&team.members.length<=6&&
    team.members.every(m=>m&&typeof m.name==='string'&&!m.model&&!m.botId)
}
export function weeklyExample(team){
  if(team?.mode===weekly.mode&&team.members.length===2&&team.members.every((m,i)=>m.name===weekly.members[i].name&&m.role===weekly.members[i].role))
    return weeklySample
  return ''
}
export function weeklySetup(teams){
  // A matching name alone does not confer permission to use an attached
  // assistant or a model chosen in a different, customized workflow.
  const existing=teams.find(t=>weeklyExample(t)&&t.members.every(m=>!m.model&&!m.botId))
  if(existing)return existing
  const names=new Set(teams.map(t=>t.title))
  let title=weekly.title
  for(let n=2;names.has(title);n++)title=weekly.title+' '+n
  return {...weekly,title,members:weekly.members.map(m=>({...m}))}
}
// Fixed discussions store the host first, but speak in the order shown
// to the user. Import only names and duties, never the original chat,
// attached assistant, model, privileges or the saved plan's identifier.
export function teamDraft(plan){
  if(typeof plan?.title!=='string'||!plan.title.trim()||!Array.isArray(plan.steps)||plan.steps.length<2||plan.steps.length>4||
     plan.steps.some(step=>typeof step?.name!=='string'||typeof step.role!=='string'))return null
  const speakers=plan.steps.map(({name,role})=>({name,role}))
  return {title:plan.title,mode:'discussion',members:[speakers.at(-1),...speakers.slice(0,-1)]}
}
function editIssue(edit,teams){
  if(!edit)return ''
  const title=edit.title.trim()
  if([...title].length>40)return '团队名称最多 40 个字，请缩短后再保存。'
  if(title&&teams.some(t=>t.title===title&&t.id!==edit.id))return '已有同名团队。请为这份分工换一个名称。'
  const names=new Set(['全体','全体成员','everyone'])
  for(const i of memberOrder(edit)){
    const {name,role}=edit.members[i],label=name.trim()
    if(label&&!/^[\p{L}\p{N}_-]{1,12}$/u.test(label))
      return '成员名限 12 个字，可用文字、数字、下划线或短横线。'
    if(names.has(label.toLowerCase()))return '请使用不同的成员名，避开全体称呼。'
    if(label)names.add(label.toLowerCase())
    if([...role.trim()].length>200)return '请把「'+label+'」的职责缩短到 200 字以内。'
  }
  return ''
}
export function rolesAsTitle(team){
  return team?.mode==='discussion'&&memberOrder(team).map(i=>team.members[i].name).join(' · ')===team.title
}
export function teamSummary(team){
  const names=team.members.map((m,i)=>m.name.trim()||'成员 '+(i+1))
  if(team.mode==='discussion')return names.slice(1).join('、')+(names.length>2?'依次发言，':'先发言，')+names[0]+'汇总。'
  if(team.mode==='independent')return names.slice(1).join('、')+'独立作答，'+names[0]+'汇总。'
  if(team.mode==='mention')return '在任务前输入 @'+names[0]+' 点名，或用 @全体 邀请所有人。'
  if(team.mode==='smart')return names.join('、')+'按需发言，可能只由一人回答。'
  return names.join('、')+'。'+(info[team.mode]||'')
}
export function createTeams(React,{useBots,api,callRuntimeRpc,Icon,errorText}){
  const {useState,useId}=React
  function Teams({context,choose,save,current,remove,edit,setEdit,createBot,models,blocked,draft,preview,close,plans=[],suggest}) {
    const bots=useBots().filter(b=>b.hostId==='local'&&b.agent==='studio-local'&&!b.paused)
    const [problem,setProblem]=useState(''), [waiting,setWaiting]=useState(false)
    const [catalog,setCatalog]=useState(null), [confirm,setConfirm]=useState(null)
    const [savedTitle,setSavedTitle]=useState('')
    const nameId=useId()
    const all=context.teams
    const invalid=editIssue(edit,all)
    const templates=plans.map(plan=>({id:plan.id,team:teamDraft(plan)})).filter(row=>row.team)
    function begin(value) {
      setProblem('')
      setConfirm(null);setCatalog(null);setSavedTitle('')
      setEdit({...value,members:value.members.map(m=>({...m}))})
    }
    async function loadCatalog() {
      setProblem('');setWaiting(true)
      try {
        const legacy=await api.chat(context.token,'roster')
        const native=bots.length?(await callRuntimeRpc({kind:'local'},'bots.roster',{withoutChats:true})).bots:[]
        const people=bots.map(b=>{
          const role=native.find(n=>!n.server&&n.id===b.id)?.specialty
          return {botId:b.id,folder:b.folder,name:b.name.replace(/[^\p{L}\p{N}_-]/gu,'').slice(0,12)||'成员',role:role||'按助手设定参与协作'}
        })
        setCatalog({...legacy,agents:[...people,...legacy.agents]})
      }
      catch(e) {setProblem(errorText(e))}
      finally {setWaiting(false)}
    }
    async function discard(id) {
      setWaiting(true);setProblem('')
      try {await remove(id);setConfirm(null);setSavedTitle('')}
      catch(e){setProblem(errorText(e))}
      finally {setWaiting(false)}
    }
    function update(index,patch) {
      setEdit({...edit,members:edit.members.map((m,i)=>i===index?{...m,...patch}:m)})
    }
    async function submit(e) {
      e.preventDefault()
      const activate=e.nativeEvent.submitter?.value==='activate'
      if(waiting||invalid||activate&&blocked)return
      setWaiting(true);setProblem('')
      try {
        const saved=await save(edit)
        setEdit(null);setCatalog(null)
        if(activate)await choose(saved)
        else if(!edit.id)setSavedTitle(saved.title)
      }
      catch(e){setProblem(errorText(e))}
      finally{setWaiting(false)}
    }
    if(preview){
      const team=weeklySetup(all)
      async function enable(){
        if(waiting||blocked)return
        setWaiting(true);setProblem('')
        try{await choose(team.id?team:await save(team))}
        catch(e){setProblem(errorText(e))}
        finally{setWaiting(false)}
      }
      return <section className="studio-view sd-week-preview">
        <div className="studio-log">
          <h3>{team.title}</h3>
          <p>每周把新记录贴进这个聊天，点发送后按两步完成。</p>
          <ol>
            <li><strong>审校</strong>对照原文，找出数字和单位的出入。</li>
            <li><strong>编辑</strong>根据核对结果写出本周进展和下周计划。</li>
          </ol>
          <p className="studio-note">两个角色可能共用同一本机模型。启用后可以试填示例，随时切回单聊。</p>
          {blocked&&<p role="status">等本轮回答结束后再启用。</p>}
          {problem&&<p role="alert">{problem}</p>}
        </div>
        <div className="studio-actions studio-inline">
          <button type="button" onClick={close} disabled={waiting}>取消</button>
          <span className="studio-grow"/>
          <button type="button" className="studio-solid" disabled={blocked||waiting} onClick={enable}>
            {team.id?'为本聊天启用':'保存并启用'}
          </button>
        </div>
      </section>
    }
    const sequential=edit?.mode==='discussion'
    if(edit) return <form className="studio-view" onSubmit={submit} onChange={()=>setProblem('')}>
      <div className="studio-log">
          {!edit.id&&<div className="sd-crew-tip">
            <p>{weeklyExample(edit)?'点「保存并启用」，再点「填入周报示例」。检查记录后由你发送。':
              '核对名称、职责和顺序。「只保存」不切换当前聊天。「保存并启用」后，发新任务才开始。'}</p>
            {!edit.title&&edit.members.length===2&&edit.members.every((m,i)=>m.name===starter.members[i].name&&m.role===starter.members[i].role&&!m.model&&!m.botId)&&
              <button type="button" onClick={()=>begin(weekly)}>试填「周报审校」示例</button>}
          </div>}
          {edit.id&&<p className="studio-note">使用此团队的聊天从下一轮起应用更改。正在执行的任务不受影响。</p>}
        <div className="studio-fields">
        <label>团队名称<input autoFocus required maxLength={40} placeholder="例如：客户回复复核" value={edit.title}
            onChange={e=>setEdit({...edit,title:e.target.value})}/></label>
            <label>协作方式<select aria-describedby={nameId+'-order'} value={edit.mode} onChange={e=>setEdit({...edit,mode:e.target.value})}>
            {Object.entries(context.modes).map(([key,label])=><option key={key} value={key}>{label}</option>)}
            </select></label>
        </div>
        <p className="sd-order" id={nameId+'-order'}>{teamSummary(edit)}</p>
        <div className="sd-members">
        {memberOrder(edit).map((i,position)=>{
          const m=edit.members[i]
          const label=sequential?'第 '+(position+1)+' 步 · '+(i===0?'主持人汇总':'成员发言'):'成员 '+(i+1)+(i===0?' · 主持人':'')
          return <fieldset className="studio-member" key={i}>
          <div><label htmlFor={nameId+'-'+i}>{label}</label>
            <span className="studio-grow"/>
            {m.botId&&<button type="button" onClick={()=>update(i,{botId:undefined,folder:undefined})}>解除助手关联</button>}
            {edit.members.length>2&&<button type="button" aria-label={'移除'+label+' '+m.name}
              onClick={()=>{setProblem('');setEdit({...edit,members:edit.members.filter((_,j)=>i!==j)})}}>移除</button>}</div>
          <input required id={nameId+'-'+i} placeholder="成员名称" maxLength={12} value={m.name} onChange={e=>update(i,{name:e.target.value})}/>
          <label>职责{m.botId?'（沿用助手设定）':''}<textarea aria-label={label+' 职责'} readOnly={!!m.botId} required rows="3" maxLength={200} placeholder="用一两句话描述职责"
            value={m.role} onChange={e=>update(i,{role:e.target.value})}/></label>
          <label>本机模型<select aria-label={label+' 本机模型'} value={m.model||''} onChange={e=>update(i,{model:e.target.value})}>
            <option value="">本机自动选择</option>
            {models.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}
          </select></label>
        </fieldset>})}
        </div>
        {new Set(edit.members.map(m=>m.model||'auto')).size===1&&
          <p className="studio-note">成员可能使用同一个模型。请对照原文确认关键事实。</p>}
        <div className="studio-inline">
          <button type="button" disabled={edit.members.length>=6}
            onClick={()=>{setProblem('');setEdit({...edit,members:[...edit.members,{name:'',role:''}]})}}><Icon name="plus"/>添加成员</button>
          {!catalog&&<button type="button" disabled={waiting||edit.members.length>=6} onClick={loadCatalog}>从助手中选择</button>}
        </div>
        {catalog&&(catalog.agents.length?<select aria-label="从已有助手中选择" disabled={edit.members.length>=6} value=""
          onChange={e=>{
            if(e.target.value!=='') setEdit({...edit,members:[...edit.members,catalog.agents[Number(e.target.value)]]})
          }}>
          <option value="">添加已有成员…</option>
          {catalog.agents.map((a,i)=><option key={i} value={i} disabled={edit.members.some(m=>m.name===a.name||a.botId&&m.botId===a.botId)}>{a.botId?'助手 · ':''}{a.name} · {a.role.slice(0,23)}</option>)}
        </select>:<p className="studio-note">没有可导入的助手。</p>)}
      </div>
      <div className="studio-actions">
        {invalid?<p role="status">{invalid}</p>:problem&&<p role="alert">{problem}</p>}
        <div className="studio-inline">
          <small>{edit.members.length} / 6 人{!edit.id&&blocked?' · 本轮结束后可启用':''}</small><span className="studio-grow"/>
          <button type="button" disabled={waiting} onClick={()=>setEdit(null)}>取消</button>
          <button className={edit.id?'studio-solid':'studio-outline'} type="submit" disabled={waiting||!!invalid}>{edit.id?'保存更改':'只保存'}</button>
          {!edit.id&&<button className="studio-solid" type="submit" value="activate" disabled={waiting||blocked||!!invalid}>保存并启用</button>}
        </div>
      </div>
    </form>
    return <section className="studio-view">
      <div className="studio-bar"><h3>固定分工</h3><span className="studio-grow"/>
        <button disabled={waiting} onClick={()=>catalog?setCatalog(null):loadCatalog()}>{catalog?'返回列表':'已有助手'}</button>
        <button type="button" disabled={waiting} onClick={()=>createBot({name:'',role:'',model:'auto'})} title="创建独立的本机机器人助手（Bot）"><Icon name="plus"/>新建助手</button>
        <button className="studio-solid" onClick={()=>begin(starter)}><Icon name="plus"/>新建团队</button></div>
      <div className="studio-log">
        {problem&&<p role="alert">{problem}</p>}
        {savedTitle&&<p role="status" className="sd-order">已保存「{savedTitle}」。点「为本聊天启用」后即可发送任务。</p>}
        {waiting&&<p role="status">正在处理…</p>}
        {catalog?<><p className="studio-note">保存后可在本聊天使用团队，不带入原有权限或账号。</p>
          {catalog.teams.map((t,i)=><button key={i} className="studio-item" onClick={()=>begin(t)}>
            <span>{t.title} · {context.modes[t.mode]}</span><small>{t.members.map(m=>m.name).join('、')}</small>
          </button>)}
          {!catalog.teams.length&&<p>暂无可导入的旧团队。</p>}
          <button type="button" className="studio-outline" disabled={waiting} onClick={()=>createBot({name:'',role:'',model:'auto'})}><Icon name="plus"/>新建本机助手（Bot）</button>
          {!!catalog.agents.length&&<p className="studio-note">关联的本机助手按最新职责参与当前对话，不会带入私聊记录或工具权限。旧成员也可以创建为助手。</p>}
          {catalog.agents.map((m,i)=><button key={'person'+i} className="studio-item" onClick={()=>m.botId?begin({title:m.name+'小组',mode:'smart',members:[m,context.starter.members.find(x=>x.name!==m.name)]}):createBot(m)}>
            <span>{m.name} · {m.botId?'以此助手组队':'新建助手'}</span><small>{m.role}</small>
          </button>)}
        </>:<>

        {!current&&!all.length&&<div className="sd-crew-intro">
          <h3>先试一次，再决定是否固定</h3>
          <p>说一件想做的事，先看建议，确认后才开始。常做的事可以保存分工，或点「新建团队」自己安排。</p>
          {suggest&&<button className="studio-outline" type="button" disabled={waiting||blocked} onClick={suggest}>
            按手头任务建议分工</button>}
        </div>}
        {templates.length>0&&<details className="sd-from-plan" open={!all.length&&!current}>
          <summary>从已保存的分工创建团队（{templates.length}）</summary>
          <p className="studio-note">只带入名称和职责。最后一步汇总，保存后不影响原分工。</p>
          {templates.map(({id,team})=><button key={id} type="button" className="studio-item" disabled={waiting}
              onClick={()=>begin(team)}>
            <span>{team.title}</span><small>{teamSummary(team)}</small>
          </button>)}
        </details>}
        {!all.length&&!current&&<div className="sd-crew-starter">
          <span>想看看固定分工的例子？</span>
          <button type="button" disabled={waiting} onClick={()=>begin(weekly)}>从周报审校开始</button>
        </div>}
        {!current&&<div className="sd-crew-once">
          <button type="button" className="studio-item" onClick={()=>draft('/协作 ')}>
            <span>只想复核一次？</span><small>填入分步复核指令。发送后只处理本次任务，无需建团队。</small>
          </button>
        </div>}
        {current&&!all.some(t=>t.id===current.id)&&
          <button onClick={()=>begin({...current,id:undefined})}>保存当前会话的团队</button>}
        {all.map(t=><div key={t.id} className="studio-team">
          <div className="studio-inline"><strong>{t.title}</strong><small>{context.modes[t.mode]}</small></div>
          <p>{teamSummary(t)}</p>
          <small>{new Set(t.members.map(m=>m.model||'auto')).size===1?'成员可能共用一个本机模型':'成员使用不同的模型设置'} · 只在启用的聊天中生效</small>
          {confirm===t.id&&t.id?<div className="studio-inline"><span>从列表移除？已有聊天会保留团队，直到切回单聊。</span>
            <button onClick={()=>setConfirm(null)}>取消</button>
            <button disabled={waiting} onClick={()=>discard(t.id)}>确认移除</button></div>:<div className="studio-inline">
            <button onClick={()=>begin(t)}>编辑</button>
            <button onClick={()=>setConfirm(t.id)}>移除</button>
      
            <span className="studio-grow"/>
            <button className="studio-outline" aria-label={'使用'+t.title} disabled={blocked||waiting||current===t} onClick={()=>choose(t)}>{current===t?'当前聊天已启用':'为本聊天启用'}</button>
          </div>}
        </div>)}
        </>}
      </div>
    </section>
  }
  return Teams
}
