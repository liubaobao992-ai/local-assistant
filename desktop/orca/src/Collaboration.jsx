import { reviewExample } from './Guidance.jsx'
import { weeklySetup, weeklyExample, teamSummary } from './Teams.jsx'
import { weeklySample } from './SceneText.js'
import { correctedExample } from './ProofPanel.jsx'

// The preview and the native composer share the very same sample input.
// The output here is a worked example, never shown as a live model result.
export const scenes=[
  {id:'review',title:'检查一份草稿',caption:'对照原文，找出差异并给出修订稿',icon:'proof'},
  {id:'weekly',title:'一起写周报',caption:'审校核对数字，编辑整理成稿',icon:'weekly'}
]
const examples=[reviewExample,weeklySample].map(text=>{
  const [instruction,source,draft]=text.split('\n')
  return {text,instruction,source:source.slice(3),draft:draft.slice(3)}
})
const normal=e=>String(e?.message||e).replace(/^Error invoking remote method .*?: Error: /,'')

export function createCollaboration(React,{Window,Confirm,Glyph}){
  const {useState,useId,useRef,useLayoutEffect}=React
  function Walkthrough({weekly,example}){
    return <section className="sc-example" aria-label="示例预览">
      <div className="sc-caption">示例预览<span>未发送</span></div>
      <div className="sc-sample">
        <p><strong>{weekly?'本周记录':'原文'}</strong>{example.source}</p>
        <p><strong>草稿</strong>{example.draft}</p>
      </div>
      <ol className="sc-steps">
        <li>
          <h3>{weekly?'审校核对数字':'找出差异'}</h3>
          <p>{weekly?<>给出建议的是 <b>8 人</b>，建议条数未知。修复了 <b>3 个</b>问题。</>:
            <>12 × 80 = <b>960 元</b>，运费另计。周五是寄出日期，到达时间未定。</>}</p>
        </li>
        <li>
          <h3>{weekly?'编辑整理成稿':'给出修订稿'}</h3>
          {weekly?<p>本周进展　12 人参与试用，8 人给出建议，已修复 3 个问题。<br/>下周计划　回访尚未提交建议的试用者。</p>:<p>{correctedExample}</p>}
        </li>
      </ol>
    </section>
  }
  return function Collaboration({initial,canArrange=false,savedPlans=0,teams=[],current,offline,blocked,plainInput,prepareInput,activate,
    close,committed,start,resume:hold,token,verify,detached,single,personalize=''}){
    // Keep temporary input in the owning chat only. A focus change unmounts
    // its dialog, whereas a deliberate close clears the parent's reference.
    const [saved]=useState(()=>token&&hold?.current?.token===token?hold.current:null)
    const [tab,setTab]=useState(saved?.tab||(initial==='weekly'?'weekly':initial==='together'&&canArrange?'plan':'review'))
    const planning=tab==='plan'&&canArrange
    const [request,setRequest]=useState('')
    // Draft ownership is rebound by the parent in a layout effect. Reading
    // in the child's layout phase would see the previous binding torn down.
    React.useEffect(()=>{
      if(!planning)return
      try{setRequest(plainInput?.()?.trim().slice(0,240)||'')}catch{setRequest('')}
    },[planning,token])
    const [editing,setEditing]=useState(!!saved||!!personalize)
    const [source,setSource]=useState(saved?.source||''),[draft,setDraft]=useState(saved?.draft||'')
    const [busy,setBusy]=useState(false),[error,setError]=useState('')
    const [confirmation,setConfirmation]=useState(null)
    const sourceField=useRef(null),flow=useRef(null),guard=useRef(false)
    const id=useId(),weekly=tab==='weekly'
    // In the current conversation, reuse the weekly roles the user already
    // activated. Starting in another chat still requires an unbound preset.
    const template=React.useMemo(()=>weeklyExample(current)?current:weeklySetup(teams),[teams,current])
    const active=!!template.id&&current?.id===template.id
    const example=examples[weekly?1:0]
    const dirty=!!(source.trim()||draft.trim())
    const referring=dirty&&!editing
    const ready=!editing||!!(source.trim()&&(weekly||draft.trim()))
    const changing=weekly&&!active
    const prompt=editing?example.instruction+'\n原文：'+source.trim()+(draft.trim()?'\n草稿：'+draft.trim():''):example.text
    const long=editing&&prompt.length>32000
    const locked=blocked||busy||!!confirmation
    useLayoutEffect(()=>{
      if(hold)hold.current=dirty?{token,tab,source,draft}:null
    },[token,tab,source,draft,hold,dirty])
    useLayoutEffect(()=>{
      if(flow.current)flow.current.scrollTop=0
      if(editing)sourceField.current?.focus({preventScroll:true})
      else if(referring)flow.current?.querySelector('[tabindex="-1"]')?.focus({preventScroll:true})
    },[editing,tab,referring])
    function exit(){
      if(busy)return
      if(confirmation){setConfirmation(null);return}
      if(dirty)setConfirmation({discard:true})
      else close()
    }
    function useExisting(set){
      try{set(plainInput());setError('')}
      catch(e){setError(normal(e))}
    }
    async function apply(prepared,mode){
      if(guard.current||blocked)return
      guard.current=true
      setBusy(true);setConfirmation(null);setError('')
      let changed=false
      try{
        prepared.check?.()
        if(changing){
          await activate(template)
          changed=true
        }else await verify?.(current)
        await prepared.apply(mode)
        committed()
      }catch(e){setError((changed?'分工已启用，未能填入。':'')+normal(e))}
      finally{guard.current=false;setBusy(false)}
    }
    function submit(){
      if(!ready||locked||offline||long||referring||(!weekly&&detached))return
      try{
        const replacing=personalize==='sample'&&editing&&tab===initial
        const prepared=prepareInput(prompt,replacing?{example:example.text}:undefined)
        if(prepared.occupied){
          if(!prepared.canStash)throw Error('输入框里有无法暂存的内容。请先处理原草稿或附件，再回来填入。')
          setConfirmation({prepared})
        }else void apply(prepared,'fill')
      }catch(e){setError(normal(e))}
    }
    async function resume(team){
      if(guard.current||locked)return
      guard.current=true;setBusy(true);setError('')
      try{await activate(team);committed()}
      catch(e){setError(normal(e))}
      finally{guard.current=false;setBusy(false)}
    }
    async function switchBack(){
      if(locked)return
      setBusy(true);setError('')
      try{await single()}catch(e){setError(normal(e))}
      finally{setBusy(false)}
    }
    const instruction=offline?
      '可以先看示例。连接本机模型后，就能'+(weekly?'用自己的记录写周报。':'核对自己的草稿并生成修订稿。'):
      !weekly&&detached?'「'+detached+'」已从团队列表移除，本对话仍保留原分工。请切回单聊再核对。':
      weekly?
      (active?'本对话已启用「'+template.title+'」。':(template.id?'使用已保存的':'保存并在本对话启用')+'「'+template.title+'」'+(current||detached?'，替换当前分工。':'。'))+
      '每次贴入新记录，点发送后开始。可随时切回单聊。':
      (current?'本轮沿用「'+current.title+'」的分工。':'仅这一次，由同一个本机模型分步处理。')+'填入后可以修改，点发送才开始。'
    return <Window type="collaboration" title="分工协作" close={exit} busy={busy}
      escape={()=>referring&&!confirmation?setEditing(true):exit()}>
      <header className="sd-heading">
        <h2>分工协作</h2>
        <span className="sd-gap"/>
        {!editing&&!referring&&<button type="button" disabled={locked} className="sd-link" onClick={()=>start('crew')}>
          <Glyph name="settings"/>管理团队</button>}
        <button type="button" className="sd-icon" aria-label="关闭分工协作" onClick={exit} disabled={busy}><Glyph name="close" size={19}/></button>
      </header>
      <div className="sd-flow sc-flow" ref={flow} inert={confirmation?true:undefined}>
        {referring?<h3 tabIndex={-1}>{scenes[weekly?1:0].title}</h3>:
          !editing?<div className="sc-switch" role="group" aria-label="选择要做的事">
          {canArrange&&<button type="button" disabled={busy} aria-pressed={planning}
            data-autofocus={planning?'true':undefined} onClick={()=>{setTab('plan');setError('')}}>
            <Glyph name="idea" size={17}/>按我的需求</button>}
          {scenes.map(row=><button type="button" key={row.id} disabled={busy} aria-pressed={row.id===tab}
            data-autofocus={row.id===tab?'true':undefined} onClick={()=>{setTab(row.id);setError('')}}>
            <Glyph name={row.id==='weekly'?'book':'proof'} size={17}/>{row.title}</button>)}
        </div>:<div className="sc-back">
          <button type="button" className="sd-link" disabled={busy} onClick={()=>{setEditing(false);setError('')}}>
            <Glyph name="left"/>{dirty?'查看示例':'返回示例'}</button>
          <h3>{scenes[weekly?1:0].title}</h3>
        </div>}
        {!planning&&<p className="sc-context" role="status">{instruction}</p>}
        {!editing?<>
          {planning?<section className="folio-custom">
            <h3>{request?'先看这件事怎么分工':'说说你想完成什么'}</h3>
            <p>{request?'用当前输入框的内容生成建议。确认前可以调整分工、顺序和要求。':
              '在对话输入框写下目标、限制和希望拿到的成果。点发送后，先看谁负责哪一步。'}</p>
            <div><strong>{request?'当前需求':'示例'}</strong>
              <p>{request||'我想办一场旧书交换活动。帮我安排流程、列出要准备的东西，再写一段邀请。'}</p></div>
            {savedPlans>0&&<button type="button" className="sd-link" disabled={locked} onClick={()=>start('library')}>
              <Glyph name="list"/>已保存的分工（{savedPlans}）</button>}
          </section>:<Walkthrough example={example} weekly={weekly}/>}
          {teams.length>0&&!offline&&!referring&&<details className="sc-saved">
            <summary>已保存的团队（{teams.length}）</summary>
            {teams.map(team=><div key={team.id}>
              <div><strong>{team.title}</strong><p>{teamSummary(team)}</p></div>
              <button type="button" disabled={locked||current?.id===team.id} className="sd-secondary"
                onClick={()=>resume(team)}>{current?.id===team.id?'使用中':'在本对话启用'}</button>
            </div>)}
          </details>}
        </>:<div className="sc-material">
          {['source','draft'].map((name,i)=>{
            const label=i?weekly?'已有草稿（选填）':'待改草稿':weekly?'本周记录':'原始记录'
            const value=i?draft:source,set=i?setDraft:setSource
            return <div key={name}>
              <div className="sd-line"><label htmlFor={id+name}>{label}</label>
                {plainInput&&!value&&<button className="sd-link" type="button" disabled={busy}
                  aria-label={'把输入框文字带入'+label} onClick={()=>useExisting(set)}>带入输入框文字</button>}
              </div>
              <textarea ref={i?null:sourceField} disabled={busy} id={id+name} rows={4} value={value}
                placeholder={i?weekly?'有初稿的话，放在这里一起核对。':'粘贴准备发出的文字。':weekly?'贴入本周进展、数据和下周计划。':'贴入原文或已经确认的事实。'}
                onChange={e=>{set(e.target.value);setError('')}}/>
            </div>
          })}
        </div>}
      </div>
      {(error||long)&&<p className="sd-issue" role="alert">{error||'合计超过 32,000 个字符，请分段处理。'}</p>}
      {confirmation?<Confirm cancel={()=>setConfirmation(null)} destructive={!confirmation.prepared}
        text={confirmation.prepared?'输入框已有内容。暂存到本聊天的草稿箱后，再填入新内容。':'离开后将清除这里还未填入的材料。'}
        label={confirmation.prepared?'暂存原稿后填入':'放弃并关闭'}
        confirm={()=>confirmation.prepared?apply(confirmation.prepared,'save'):close()}/>:
        <footer className="sd-footer">
          {planning?<><small>{offline?'可以离线预览。连接本机模型后才能执行。':'你确认后，本机模型才会开始协作。'}</small>
            <span className="sd-gap"/>
            <button type="button" className="sd-primary" disabled={locked} onClick={()=>start('plan')}>
              {request?'预览分工':'回到输入框写需求'}<Glyph name="arrow"/></button></>:
          referring?<><small>已保留正在编辑的材料。</small><span className="sd-gap"/>
            <button type="button" className="sd-primary" onClick={()=>setEditing(true)}>继续编辑材料</button></>:
          offline?<><small>未连接本机模型。</small><span className="sd-gap"/>
            {!dirty&&<><button type="button" className="sd-secondary" onClick={()=>start('demo')}>试用离线报价核对</button>
            <button type="button" className="sd-primary" onClick={()=>start('teams')}>查看连接步骤</button></>}</>:
          !weekly&&detached?<><small>切回后保留聊天和未发送文字。</small><span className="sd-gap"/>
            <button type="button" className="sd-primary" disabled={locked} onClick={switchBack}>切回单聊</button></>:
            <><small>{blocked?'请等当前操作结束。':busy?'正在准备…':editing?'填入后，请在对话里点发送。':'可以先用示例试一遍。'}</small><span className="sd-gap"/>
              {!editing&&<button type="button" className="sd-secondary" disabled={busy}
                onClick={()=>{setEditing(true);setError('')}}>用我的材料</button>}
              <button type="button" className="sd-primary" disabled={locked||!ready||long} onClick={submit}>
                {changing?editing?'启用并填入':'启用并填入示例':editing?'填入对话':'填入示例'}<Glyph name="arrow"/></button></>}
        </footer>}
    </Window>
  }
}
