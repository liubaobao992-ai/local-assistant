// No transport, transcript, or approval surface enters these controls. A
// successful edit only changes the existing local composer's document.
const untrustedPill = /\]\(orca-(?:paste|image):/
const separate = /^\/(?:导入旧记录|检查点|进度|继续|恢复检查点|对照|索引|清除索引|规则|帮助|诊断|服务|扩展|采纳)(?:\s|$)/
const short = text => text.trim().replace(/\s+/g,' ').slice(0,100)
const errorText = e => String(e?.message || e).replace(/^Error invoking remote method .*?: Error: /,'')
const plainQuote = answer => answer.replace(/(^|\s)@/g,'$1＠')
  .replace(/\]\((?=bot(?:-chat)?:|orca-(?:image|paste):)/g,']（')

// Serialize only native file pills whose token is literally in the prompt.
// null means an unsupported document: keep it in its original editor.
function references({document,text}) {
  if(!document)return []
  if(document.type!=='doc'||!Array.isArray(document.content))return null
  let plain=''
  const refs=[]
  for(const [index,line] of document.content.entries()){
    if(line.type!=='paragraph')return null
    if(index)plain+='\n'
    for(const part of line.content||[]){
      if(part.marks?.length)return null
      if(part.type==='text')plain+=part.text
      else if(part.type==='hardBreak')plain+='\n'
      else if(part.type==='nativeChatFileReference'&&part.attrs?.path&&part.attrs?.token){
        const from=plain.length
        plain+=part.attrs.token
        refs.push({from,to:plain.length,path:part.attrs.path})
      }else return null
    }
  }
  return plain===text ? refs : null
}

function fileDocument({text,refs},separator) {
  const content=[]
  let line,offset=0
  function add(chunk){
    for(const [i,value] of chunk.split('\n').entries()){
      if(!line||i)content.push({type:'paragraph',content:line=[]})
      if(value)line.push({type:'text',text:value})
    }
  }
  add(separator)
  for(const {from,to,path} of refs){
    add(text.slice(offset,from))
    line.push({type:'nativeChatFileReference',attrs:{token:text.slice(from,to),path}})
    offset=to
  }
  add(text.slice(offset))
  return {type:'doc',content}
}

function snapshot(editor, id) {
  const info=editor?.studioDraft?.()
  if(!info?.input || info.sessionId!==id || !editor.acceptsText() || info.input.disabled || info.goal)
    throw Error('请先回到当前聊天的输入框。')
  if(editor.isComposing?.())throw Error('请先完成输入法选字。')
  const {input,record}=info
  if(info.pending || input.value!==record.text)
    throw Error('输入内容正在更新，请稍后再试。')
  if(record.targetSelection)throw Error('请先取消输入框里的助手切换。')
  if(record.owner && (record.owner.executionHostId!=='local' ||
      (info.workspace && record.owner.workspaceId!==info.workspace)))
    throw Error('当前输入属于其他项目，请回到原聊天。')
  const refs=references(record)
  const rich=!!(info.images || record.images?.length || Object.keys(record.pastedTextFiles || {}).length ||
    info.reply || info.staged || untrustedPill.test(record.text) || !refs ||
    (refs.length && (!info.workspace || !record.owner || !input.studioRestore)))
  return {input,record,text:record.text,rich,refs,workspace:info.workspace}
}

// Insert before or after existing text with a single native undo transaction.
// Never replace a document containing a chip. Changes made during IPC win.
function insert(current, target, merge) {
  const {input,text,rich}=current
  if(rich && !merge)throw Error('草稿含有附件或引用，已保留原输入。')
  const prefix=merge && target.prefix
  const from=merge && !prefix ? text.length : 0
  const to=merge ? from : text.length
  const separator=merge&&!prefix&&text?'\n\n':''
  const addition=!merge ? target.text : prefix ?
    target.text+(!/\s$/.test(target.text)&&text?' ':'') :
    separator+target.text
  const expected=text.slice(0,from)+addition+text.slice(to)
  const end=expected.length
  const done=target.refs ? target.workspace===current.workspace &&
    input.studioRestore?.(fileDocument(target,separator),expected,merge) :
    input.applyTextEdit?.({changes:[{from,to,text:addition}],selection:{start:end,end}})
  if(!done || input.value!==expected)throw Error('未能完整更新输入框，请核对草稿。')
}

function stamp(time) {
  return new Date(time).toLocaleString('zh-CN',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false})
}

export function createDraftTools(React) {
  const {useState,useRef,useEffect,useLayoutEffect}=React
  return function useDraftTools({ctx,pane,composerRef,page,open,close,call,issue,setNotice,bar}) {
    const [shelf,setShelf]=useState(null), [deleting,setDeleting]=useState('')
    const [loadError,setLoadError]=useState(''), [reload,setReload]=useState(0)
    const [pending,setPending]=useState(null), [saving,setSaving]=useState(false)
    const [question,setQuestion]=useState(''), [answer,setAnswer]=useState('')
    const [problem,setProblem]=useState(''), [asideBusy,setAsideBusy]=useState(false)
    const latest=useRef(null), locked=useRef(false), job=useRef(null), field=useRef(null)
    const token=ctx?.token
    const visible=!!(token && ctx.id===pane.sessionId && pane.isVisible && pane.isFocusedGroup)
    useLayoutEffect(()=>{
      latest.current={token,visible,page,open,close}
      return ()=>{latest.current=null}
    })
    const mounted=()=>!!token && latest.current?.token===token
    const active=()=>mounted() && latest.current.visible
    useLayoutEffect(()=>{
      setShelf(null);setDeleting('');setPending(null);setSaving(false);setLoadError('')
      setQuestion('');setAnswer('');setProblem('');setAsideBusy(false)
      locked.current=false;job.current=null
    },[token])
    useEffect(()=>{
      if(page!=='draftChoice')setPending(null)
      if(page!=='drafts'){setDeleting('');return}
      if(!visible)return
      let live=true
      setLoadError('')
      call('drafts',{type:'list'}).then(items=>{
        if(live&&active())setShelf(items)
      },err=>{
        if(live&&active()){setShelf(null);setLoadError(errorText(err))}
      })
      return ()=>{live=false}
    },[page,token,visible,reload])
    useLayoutEffect(()=>{
      if(page==='aside'&&visible)field.current?.focus({preventScroll:true})
    },[page,visible])

    function inspect() {
      if(!active())throw Error('请回到原来的本机聊天。')
      return snapshot(composerRef.current,ctx.id)
    }
    function referenceFile(path,tree,lookup=false){
      const before=inspect()
      if(!tree||before.workspace!==tree||before.text||before.rich||before.refs?.length)return false
      if(lookup){
        // projectReference has already rejected quotes, control characters
        // and non-project paths. Use the native draft shape and one undo step.
        if(!before.input.studioRestore||!path||/["\\\x00-\x1f]/.test(path))return false
        const prefix='/出处 '
        const token=/[\s@]|^'/.test(path)?'@"'+path+'"':'@'+path
        const refs=[{from:prefix.length,to:prefix.length+token.length,path}]
        insert(before,{text:prefix+token+' ',refs,workspace:tree},false)
      }else{
        if(typeof before.input.insertFileReferences!=='function')return false
        before.input.insertFileReferences([path])
        setNotice('已引用「'+path.split('/').at(-1)+'」。写好问题再发送，读取前会请你确认。')
      }
      composerRef.current?.focus({caretAtEnd:true})
      return true
    }
    function plainInput(){
      const before=inspect()
      if(before.rich||before.refs?.length)throw Error('当前输入含有附件或引用。请只粘贴需要的文字。')
      if(!before.text.trim())throw Error('当前聊天输入框里没有文字。')
      return before.text.trim()
    }
    // Keep the filled form intact while the user decides what to do with a
    // previous draft. Never perform a late edit against a different input.
    function prepareInput(text,{example}={}){
      if(!text?.trim()||untrustedPill.test(text))throw Error('此内容无法作为纯文字填入。')
      const before=inspect()
      const target={text,prefix:true}
      // Only the explicit “换成我的材料” action passes an example. Even a
      // one-character edit or a native reference restores the draft guard.
      const untouched=!!example&&before.text===example&&!before.rich&&!before.refs?.length
      const occupied=!!(before.text||before.rich)&&!(before.text===text&&!before.rich)&&!untouched
      const canStash=!!before.text.trim()&&!before.rich
      const canMerge=!(text.startsWith('/仅对话 ')&&(before.rich||before.refs?.length))
      const check=()=>{
        if(locked.current||!active())throw Error('输入框正在更新，请稍后重试。')
        const now=inspect()
        if(now.input!==before.input||now.record!==before.record||now.text!==before.text||
           now.workspace!==before.workspace||now.rich!==before.rich)throw Error('输入已变化，请重新确认。')
        return now
      }
      return {occupied,canStash,canMerge,check,apply:async(mode='fill')=>{
        if(!['fill','merge','save'].includes(mode)||(occupied&&mode==='fill')||
           (mode==='save'&&!canStash)||(mode==='merge'&&!canMerge))throw Error('请选择处理已有输入的方式。')
        const now=check()
        locked.current=true
        try {
          if(!occupied&&now.text===text)return
          if(!await commit(before,target,mode))throw Error('请回到原来的本机聊天再填入。')
        } finally {locked.current=false}
      }}
    }

    async function guarded(task) {
      if(locked.current||!active())return
      locked.current=true
      setSaving(true)
      try { await task() }
      catch(e){if(active())issue(e)}
      finally{if(mounted()){locked.current=false;setSaving(false)}}
    }
    function exit(message) {
      latest.current.close()
      if(message)setNotice(message)
      const editor=composerRef.current
      editor?.focus({caretAtEnd:true})
      requestAnimationFrame(()=>{
        if(active() && !latest.current.page && editor===composerRef.current && !editor?.isComposing?.())
          editor?.focus({caretAtEnd:true})
      })
    }

    // Re-read the active editor after IPC. A switch, closed panel, composition,
    // another window's edit or a late image paste must never lose newer input.
    async function commit(before, target, mode) {
      const origin=latest.current.page
      let notice=''
      if(mode==='save'){
        if(before.rich)throw Error('这份草稿中的附件或引用无法完整暂存，已保留原输入。')
        if(!before.text.trim())throw Error('请先在聊天输入框里写些内容。')
        const files=before.refs.length?{workspace:before.workspace,refs:before.refs}:{}
        const items=await call('drafts',{type:'save',text:before.text,...files})
        if(mounted())setShelf(items)
        notice='草稿已暂存'
      }else if(await call('verify')!==ctx.id)return
      if(!active() || latest.current.page!==origin)return
      const now=inspect()
      if(now.input!==before.input || now.record!==before.record || now.text!==before.text ||
         now.workspace!==before.workspace || now.rich!==before.rich)
        throw Error(notice?'已暂存原稿，输入框中的新内容已保留。':'输入已变化，请重新选择。')
      insert(now,target,mode==='merge')
      exit(notice)
      return true
    }

    function offer(target) {
      if(!target.text || untrustedPill.test(target.text))throw Error('此内容含有无法还原的附件引用。')
      if(target.text.startsWith('/导入旧记录') && target.text.length>24000)throw Error('旧记录过长，未放入聊天。')
      const before=inspect()
      if(target.refs && (target.workspace!==before.workspace || !before.input.studioRestore))
        throw Error('请在原来的本机项目恢复文件引用。')
      if(!before.text && !before.rich)return commit(before,target,'fill')
      if(before.text===target.text&&JSON.stringify(before.refs)===JSON.stringify(target.refs||[])){
        exit('内容已在输入框中');return
      }
      setPending({before,target})
      const state=latest.current
      if(state.page!=='draftChoice')state.open('draftChoice',state.page?undefined:bar.current?.querySelector('[data-entry=tools]'))
    }
    function draft(text,{review=false}={}) {
      return guarded(()=>offer({text,prefix:text.startsWith('/'),alone:separate.test(text),review:review&&text.startsWith('/协作 ')}))
    }
    function changeCommand(name,example=''){
      return guarded(async()=>{
        const before=inspect()
        const prefix='/'+name
        const rest=before.text.slice(prefix.length)
        if(!before.text.startsWith(prefix)||rest&&!/^\s/u.test(rest)||example&&rest.trim())
          throw Error('输入已变化，请检查原文。')
        // Remove only the separator owned by this action, not user whitespace.
        const text=example?prefix+' '+example:rest.replace(/^ /,'')
        const target={text}
        if(before.rich||before.refs?.length){
          const cut=before.text.length-text.length
          if(before.rich||name!=='出处'||example||before.refs.some(r=>r.from<cut))
            throw Error('原稿含附件或引用。请在输入框里直接编辑开头的指令。')
          target.workspace=before.workspace
          target.refs=before.refs.map(({from,to,path})=>({from:from-cut,to:to-cut,path}))
        }
        if(!await commit(before,target,'fill'))throw Error('请回到原聊天再试。')
      })
    }
    const stash=()=>guarded(()=>commit(inspect(),{text:''},'save'))
    function restore(id) {
      return guarded(async()=>{
        const target=await call('drafts',{type:'read',id,workspace:inspect().workspace})
        if(active() && latest.current.page==='drafts')return offer(target)
      })
    }
    function remove(id) {
      return guarded(async()=>{
        const items=await call('drafts',{type:'remove',id})
        if(mounted()){setShelf(items);setDeleting('')}
      })
    }
    useEffect(()=>{
      if(!visible)return
      function shortcut(e){
        if(!e.metaKey||e.altKey||e.ctrlKey||e.shiftKey||e.code!=='KeyS'||e.defaultPrevented||e.isComposing)return
        const editor=composerRef.current
        if(!active()||editor?.isComposing?.()||!editor?.contains(e.target)||!editor.contains(document.activeElement))return
        e.preventDefault()
        e.stopPropagation()
        if(!e.repeat)void stash()
      }
      window.addEventListener('keydown',shortcut,true)
      return ()=>window.removeEventListener('keydown',shortcut,true)
    },[token,visible])

    async function ask() {
      if(!active()||asideBusy||job.current||!question.trim())return
      const request={}
      job.current=request
      setAsideBusy(true);setProblem('');setAnswer('')
      try {
        const text=await call('aside',{type:'ask',question})
        if(mounted()&&job.current===request){
          setAnswer(text)
          if(active()&&!latest.current.page)setNotice('临时提问已回答')
        }
      }catch(e){if(mounted()&&job.current===request)setProblem(errorText(e))}
      finally{
        if(mounted()&&job.current===request){job.current=null;setAsideBusy(false)}
      }
    }
    async function stop() {
      if(!job.current)return
      job.current=null
      try {await call('aside',{type:'stop'})}
      catch(e){if(mounted())setProblem(errorText(e))}
      finally{if(mounted())setAsideBusy(false)}
    }
    function bringBack() {
      // Quote model output, including any leading slash command, as data.
      const text='临时答复（仅作参考）\n'+plainQuote(answer).replace(/^/gm,'> ')
      return guarded(()=>offer({text}))
    }

    let draftPanel=null
    if(visible&&page==='drafts')draftPanel=<div className="studio-log studio-drafts">
      <div className="studio-draft-actions">
        <button type="button" className="studio-solid" aria-keyshortcuts="Meta+S" disabled={saving||!!loadError}
          onClick={stash}>暂存当前输入 <kbd>⌘S</kbd></button>
        <small>仅保存在本机的当前聊天</small>
      </div>
      {loadError?<div className="studio-draft-actions">
        <p role="alert">{loadError}</p><button type="button" className="studio-outline" onClick={()=>setReload(n=>n+1)}>重试</button>
      </div>:!shelf?<p role="status">正在读取草稿…</p>:!shelf.length?
        <p className="studio-note">在输入框按 ⌘S 暂存草稿。本机文件只保存引用，不复制内容。</p>:
        <><p className="studio-note">恢复后仍保留副本。文件只保留引用，不复制内容。</p>
          <ul aria-label="已暂存的草稿">{shelf.map(item=><li key={item.id}>
            <button type="button" className="studio-draft-row" onClick={()=>restore(item.id)}
              disabled={saving||deleting===item.id} aria-label={'恢复草稿 '+item.preview}>
              <span dir="auto">{item.preview}</span>
              <small>{stamp(item.time)}{item.files?' · '+item.files+' 个文件引用':''} · 恢复</small>
            </button>
            {deleting===item.id?<div className="studio-draft-actions">
              <button type="button" onClick={()=>setDeleting('')} disabled={saving}>取消</button>
              <button type="button" className="studio-draft-delete" disabled={saving}
                onClick={()=>remove(item.id)}>确认删除</button></div>:
              <button type="button" aria-label={'删除草稿 '+item.preview} disabled={saving}
                onClick={()=>setDeleting(item.id)}>删除</button>}
          </li>)}</ul></>}
    </div>
    if(visible&&page==='draftChoice'&&pending){
      const {before,target}=pending
      // Keep the sample's amounts, dates and claims out of a user's real material.
      const canMerge=target.review?!!before.text.trim()&&!before.rich&&!before.text.trimStart().startsWith('/'):!target.alone
      const merged=target.review?{text:'/协作 ',prefix:true}:target
      const canSwitch=!before.rich&&!!before.text.trim()
      draftPanel=<div className="studio-log studio-drafts">
        <p>输入框中已有{before.rich?'附件或引用':'草稿'}。{target.review?
          (canMerge?'用自己的内容时只加「/协作」，示例不会混进来。':'示例要单独使用，原输入会保留。'):target.alone?'这条指令需要单独使用。':
          target.prefix?'合并后，指令会放在开头。':'合并后，新内容会追加到末尾。'}</p>
        <blockquote dir="auto">{short(target.text)}</blockquote>
        {before.rich&&<p className="studio-note">附件或引用无法暂存，原输入会保留。{!canMerge?'请处理后再试。':''}</p>}
        <div className="studio-draft-actions">
          {canMerge&&<button type="button" className="studio-solid" disabled={saving}
             onClick={()=>guarded(()=>commit(before,merged,'merge'))}>{target.review?'复核我的草稿':target.prefix?'合并指令':'追加到末尾'}</button>}
          {canSwitch&&<button type="button" className={canMerge?'studio-outline':'studio-solid'} disabled={saving}
             onClick={()=>guarded(()=>commit(before,target,'save'))}>{target.review?'暂存后试用示例':'暂存后切换'}</button>}
          <button type="button" disabled={saving} onClick={()=>exit()}>取消</button>
        </div>
      </div>
    }
    if(visible&&page==='aside')draftPanel=<div className="studio-log studio-aside">
      <p className="studio-note">本机模型只回答这个问题，不读取项目，也不加入聊天记录。</p>
      <textarea ref={field} aria-label="临时问题" maxLength={6000} rows={3} placeholder="想单独问什么？"
        value={question} readOnly={asideBusy} onChange={e=>setQuestion(e.target.value)}
        onKeyDown={e=>{
          if(e.metaKey&&e.key==='Enter'&&!e.nativeEvent.isComposing&&!e.repeat){
            e.preventDefault();void ask()
          }
        }}/>
      <div className="studio-draft-actions">
        {asideBusy?<><small role="status">正在等本机模型回答…</small><span className="studio-grow"/>
          <button type="button" className="studio-outline" onClick={stop}>停止提问</button></>:<>
          {(question||answer||problem)&&<button type="button" onClick={()=>{
            setQuestion('');setAnswer('');setProblem('');field.current?.focus()
          }}>清空</button>}
          <span className="studio-grow"/>
          <button type="button" className="studio-solid" disabled={!question.trim()} onClick={ask}
            aria-keyshortcuts="Meta+Enter">提问 <kbd>⌘↵</kbd></button></>}
      </div>
      {problem&&<p role="alert">{problem}</p>}
      {answer&&<><pre dir="auto" tabIndex={0} role="region" aria-label="临时答复" aria-live="polite">{answer}</pre>
        <div className="studio-draft-actions">
          <small>{plainQuote(answer)===answer?'只填入输入框，由你决定是否发送。':'带回时会将 @ 和引用标记转成普通文字。'}</small><span className="studio-grow"/>
          <button type="button" className="studio-outline" disabled={saving} onClick={bringBack}>带回草稿</button>
        </div></>}
    </div>
    return {draft,draftPanel,draftCount:shelf?.length??ctx?.draftCount??0,asideBusy,plainInput,prepareInput,changeCommand,referenceFile}
  }
}
