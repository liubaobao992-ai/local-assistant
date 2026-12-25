import {collection,formats,searchRecipes,prepareRecipe,recipeFields} from './RecipeData.js'

const nameOf=e=>String(e?.message||e).replace(/^Error invoking remote method .*?: Error: /,'')
const large=new Set(['原始记录','原文','文章','学习笔记','对方原话','可回复的内容','要点','本周进展','下周重点','偏好与限制','会议记录'])
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
const initial=item=>({...item?.defaults})
const valueAt=(a,k)=>Object.hasOwn(a,k)?a[k]:''
const formOf=item=>({title:item?.mine?item.title:'',body:item?.body||'',format:item?.format||'chat'})

export function createRecipes(React,{Window,Confirm,Glyph,Art}){
  const {useState,useEffect,useLayoutEffect,useRef,useMemo,useId}=React
  return function Recipes({entry,close,call,onShelf,plainInput,prepareInput,committed}){
    const [shelf,setShelf]=useState(null),[problem,setProblem]=useState('')
    const [selection,setSelection]=useState(entry==='gallery'?'polish':entry)
    const [mode,setMode]=useState('fill')
    const [section,setSection]=useState('全部'),[search,setSearch]=useState('')
    const [detail,setDetail]=useState(entry!=='gallery')
    const [values,setValues]=useState({})
    const [example,setExample]=useState(false)
    const [busy,setBusy]=useState(false)
    const [ask,setAsk]=useState(null)
    const [notice,setNotice]=useState('')
    const [editor,setEditor]=useState(null),[showPreview,setPreview]=useState(false)
    const [insertion,setInsertion]=useState(null)
    const [load,setLoad]=useState(0)
    const [interrupted,setInterrupted]=useState(false)
    const live=useRef(false)
    const id=useId(),first=useRef(null),source=useRef(null),browse=useRef(null),area=useRef(null)
    const items=useMemo(()=>collection(shelf),[shelf])
    const visible=searchRecipes(items,section,search)
    const chosen=items.find(t=>t.id===selection)||items[0]
    const pinned=shelf?.pinned.includes(chosen.id)
    const editing=mode==='edit'
    const dirty=editing?(!equal(editor.start,editor.data)||editor.pin!==editor.startPin):
      !example&&!equal(values,initial(chosen))&&Object.values(values).some(v=>v.trim())
    useEffect(()=>{
      live.current=true
      let ignore=false
      setBusy(true)
      call('templates',{type:'list'}).then(doc=>{
        if(ignore)return
        setShelf(doc);onShelf(doc)
        const list=collection(doc)
        const next=list.find(t=>t.id===selection)||list[0]
        if(!editing&&(!shelf||next.id!==selection)) {
          setSelection(next.id);setValues(initial(next));setPreview(false)
        }
        setInterrupted(false);setProblem('')
      },e=>{
        if(ignore)return
        setProblem(nameOf(e))
        if(!shelf){setShelf({items:[],pinned:[],revision:null});setValues(initial(chosen))}
      }).finally(()=>{if(!ignore)setBusy(false)})
      return ()=>{ignore=true;live.current=false}
    },[load])
    useLayoutEffect(()=>{
      if(!shelf||!first.current)return
      const el=!detail&&browse.current?.offsetWidth?browse.current:first.current
      el?.focus({preventScroll:true})
      area.current?.querySelector('[aria-current=true]')?.scrollIntoView({block:'nearest'})
    },[selection,mode,detail,!!shelf])
    useEffect(()=>{
      if(!notice)return
      const timer=setTimeout(()=>setNotice(''),2800)
      return ()=>clearTimeout(timer)
    },[notice])
    function clear(){
      setProblem('');setNotice('');setAsk(null);setInsertion(null);setInterrupted(false)
    }
    function decide(text,label,resolve){setAsk({text,label,resolve})}
    function leave(next){
      if(busy)return
      if(dirty)decide(editing?'模板还有未保存的改动。':'这次填写的内容还没有放入草稿。','放弃更改',next)
      else next()
    }
    function leaveWindow(){
      if(ask||insertion)return
      leave(close)
    }
    function select(item,show=true){
      clear();setSelection(item.id);setValues(initial(item));setMode('fill')
      setEditor(null);setExample(false);setPreview(false);setDetail(show)
    }
    function edit(item,copy=false){
      const data=formOf(item)
      const existing=!!item?.mine&&!copy
      if(copy)data.title=(item.title+' 副本').slice(0,40)
      const pin=!existing&&shelf.pinned.length<12
      setEditor({data,start:data,existing:existing?item.id:undefined,revision:shelf.revision,pin,startPin:pin})
      setDetail(true);setMode('edit');clear()
    }
    function cancelEdit(){leave(()=>select(chosen))}
    function change(data){setEditor(e=>({...e,data:{...e.data,...data}}));setProblem('')}
    function escape(){
      if(ask){setAsk(null);return}
      if(insertion){setInsertion(null);return}
      if(editing){cancelEdit();return}
      if(showPreview){setPreview(false);return}
      if(detail&&!browse.current?.offsetWidth){setDetail(false);return}
      leaveWindow()
    }
    function capture(){
      try {
        const body=plainInput()
        if(body.length>6000)throw Error('当前文字超过 6,000 个字符，请粘贴需要复用的部分。')
        const format=Object.keys(formats).find(k=>body.startsWith(formats[k][1]))
        const insert=()=>{change({body:format?body.slice(formats[format][1].length):body,format:format||'chat'});source.current?.focus()}
        if(editor.data.body.trim())decide('将用当前输入框的纯文字替换模板正文。','替换正文',insert)
        else insert()
      }catch(e){setProblem(nameOf(e))}
    }
    function placeholder(){
      const el=source.current
      const before=el.value,from=el.selectionStart,to=el.selectionEnd
      const label=before.slice(from,to).trim()||'填空名称'
      if(!/^[^{}\r\n]{1,40}$/u.test(label)){setProblem('请选择不超过 40 个字符的单行名称。');return}
      const body=before.slice(0,from)+'{{'+label+'}}'+before.slice(to)
      if(body.length>6000){setProblem('请缩短内容后再加入填空。');return}
      change({body})
      requestAnimationFrame(()=>{if(el.isConnected){el.focus();el.setSelectionRange(from+2,from+2+label.length)}})
    }
    async function mutate(action,done){
      if(busy||shelf?.revision==null)return
      setBusy(true);setProblem('');setNotice('');setInterrupted(false)
      try {
        const doc=await call('templates',{revision:shelf.revision,...action})
        if(!live.current)return
        setShelf(doc);onShelf(doc);done(doc)
      }catch(e){if(live.current){setProblem(nameOf(e));setInterrupted(true)}}
      finally{if(live.current)setBusy(false)}
    }
    function save(){
      if(!editor.data.title.trim()||!editor.data.body.trim()){setProblem('请填写模板名称和内容。');return}
      try{recipeFields(editor.data.body)}catch(e){setProblem(nameOf(e));return}
      if(editor.existing&&editor.revision!==shelf.revision){
        setProblem('模板库已更新。为避免覆盖，请换个名字另存。')
        setEditor(e=>({...e,existing:undefined,revision:shelf.revision,pin:false}));return
      }
      void mutate({type:'save',id:editor.existing,...editor.data,pin:editor.pin},doc=>{
        const item=collection(doc).find(t=>t.id===doc.items[0].id)
        setSection('我的');setSearch('');select(item)
        setNotice(doc.pinned.slice(0,2).includes(item.id)?'已保存到首页':'模板已保存在本机')
      })
    }
    function remove(){
      decide('删除「'+chosen.title+'」？已经填入的草稿和聊天不会改变。','确认删除',()=>{
        void mutate({type:'remove',id:chosen.id},doc=>{
          setSection('全部');setSearch('');select(collection(doc)[0],false);setNotice('已删除模板')
        })
      })
    }
    function pin(){
      void mutate({type:'pin',id:chosen.id},doc=>{
        setNotice(doc.pinned.includes(chosen.id)?'已置顶到首页':'已取消置顶')
      })
    }
    let prepared,error=''
    try{prepared=prepareRecipe(chosen,values)}catch(e){error=nameOf(e)}
    async function insert(action,method){
      setBusy(true);clear()
      try{
        await action.apply(method)
        if(live.current)committed()
      }catch(e){if(live.current)setProblem(nameOf(e))}
      finally{if(live.current)setBusy(false)}
    }
    function apply(){
      if(!prepared?.draft||busy||ask||insertion)return
      try{
        const input=prepareInput(prepared.draft)
        if(input.occupied){setProblem('');setInsertion(input)}
        else void insert(input,'fill')
      }catch(e){setProblem(nameOf(e))}
    }
    function tryExample(){
      if(example){setValues(initial(chosen));setExample(false);setPreview(false);return}
      const fill=()=>{setValues({...initial(chosen),...chosen.sample});setExample(true);setPreview(false)}
      if(dirty)decide('试填会替换本次输入的内容。','使用示例',fill)
      else fill()
    }
    const locked=!!ask||!!insertion
    const writable=shelf?.revision!=null
    let fields=prepared?.fields
    if(!fields){try{fields=recipeFields(chosen.body)}catch{fields=[]}}
    const focusSearch=()=>{setDetail(false);requestAnimationFrame(()=>browse.current?.focus())}
    const onKey=e=>{
      if(e.nativeEvent.isComposing||e.keyCode===229||busy||locked||e.repeat)return
      if(e.key==='Enter'&&e.metaKey){e.preventDefault();if(editing)save();else apply()}
    }

    return <Window type="recipes" title="常用模板" close={leaveWindow} escape={escape} busy={busy}>
      <div className="sd-heading" inert={locked?true:undefined}>
        {detail&&<button type="button" className="sd-icon sd-small-only" aria-label="查看模板列表" onClick={()=>editing?cancelEdit():focusSearch()}><Glyph name="left" size={20}/></button>}
        <Glyph name="grid" size={18}/><h2>常用模板</h2>
        <span className="sd-gap"/>
        {notice&&<small role="status"><Glyph name="check"/>{notice}</small>}
        <button className="sd-icon" aria-label="关闭常用模板" onClick={leaveWindow} disabled={busy}><Glyph name="close" size={18}/></button>
      </div>
      {!shelf?<p className="sd-loading" role="status">正在读取模板…</p>:<div className="sd-library" data-detail={detail} inert={locked?true:undefined} onKeyDown={onKey}>
        <aside aria-label="模板列表">
          <label className="sd-search"><Glyph name="search"/>
            <input type="search" aria-label="查找模板" placeholder="查找模板" value={search} ref={browse}
              data-autofocus={!detail} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>{
                if(e.nativeEvent.isComposing)return
                if(e.key==='Escape'&&search){e.preventDefault();setSearch('')}
                if(e.key==='Enter'&&!e.metaKey&&visible.length){
                  e.preventDefault();leave(()=>{select(visible[0]);requestAnimationFrame(()=>first.current?.focus())})
                }
                if(e.key==='ArrowDown'){e.preventDefault();(area.current?.querySelector('[aria-current=true]')||area.current?.querySelector('[data-recipe]'))?.focus()}
              }}/>
          </label>
          <div className="sd-switch" role="group" aria-label="模板来源">
            {['全部','我的'].map(tab=><button type="button" key={tab} aria-pressed={tab===section}
              onClick={()=>setSection(tab)}>{tab}{tab==='我的'&&shelf.items.length?' '+shelf.items.length:''}</button>)}
          </div>
          <div className="sd-index scrollbar-sleek" ref={area} onKeyDown={e=>{
            if(!['ArrowUp','ArrowDown'].includes(e.key)||e.nativeEvent.isComposing)return
            const els=[...e.currentTarget.querySelectorAll('[data-recipe]')]
            const index=els.indexOf(e.target)
            if(index<0)return
            e.preventDefault()
            if(e.key==='ArrowUp'&&index===0)browse.current.focus()
            else els[Math.max(0,Math.min(els.length-1,index+(e.key==='ArrowDown'?1:-1)))]?.focus()
          }}>
            {!visible.length&&<p>{search?'没有匹配的模板。':'把常用写法存成模板，下次只填变化的部分。'}</p>}
            {['置顶','我的','办公','沟通','生活','学习'].map(group=>{
              const members=visible.filter(t=>(shelf.pinned.includes(t.id)?'置顶':t.category)===group)
              if(!members.length)return null
              return <section key={group}><h3>{group}</h3>
                {members.map(t=><button key={t.id} data-recipe={t.id} type="button"
                  tabIndex={chosen.id===t.id&&!editing?0:-1}
                  title={t.title+' · '+t.caption} aria-current={chosen.id===t.id&&!editing?'true':undefined}
                  onClick={()=>{if(chosen.id===t.id&&!editing){setDetail(true);first.current?.focus();return}
                    leave(()=>select(t))}}>
                  <Glyph name={t.icon}/><span>{t.title}</span>
                  {group==='置顶'&&<Glyph name="pin" size={13}/>}
                </button>)}
              </section>
            })}
          </div>
          <div className="sd-create">
            <button className="sd-secondary" disabled={busy||!writable} onClick={()=>leave(()=>edit(null))}><Glyph name="add"/>新建模板</button>
          </div>
        </aside>
        <section className="sd-detail" aria-label={editing?'编辑模板':chosen.title} key={mode+selection}>
          <div className="sd-flow scrollbar-sleek">
            {editing?<>
              <h3>{editor.existing?'编辑模板':'新建模板'}</h3>
              <div className="sd-edit-row">
                <label>名称<input placeholder="例如：每周进展" ref={first} value={editor.data.title} maxLength={40}
                  onChange={e=>change({title:e.target.value})}/></label>
                <label>输出方式<select value={editor.data.format} onChange={e=>change({format:e.target.value})}>
                  {Object.entries(formats).map(([key,[label]])=><option value={key} key={key}>{label}</option>)}
                </select></label>
              </div>
              <div className="sd-line sd-edit-label"><label htmlFor={id}>模板内容</label><span className="sd-gap"/>
                <button className="sd-link" type="button" onClick={capture}>用当前输入</button>
                <button className="sd-link" type="button" onClick={placeholder}><Glyph name="add"/>插入填空</button>
              </div>
              <textarea id={id} ref={source} value={editor.data.body} rows={6}
                onChange={e=>change({body:e.target.value})}
                placeholder="把 {{本周进展}} 写成发给 {{读者}} 的简报。"/>
              <p className="sd-hint">用 <code>{'{{字段名}}'}</code> 标出每次会变的内容。保存前请删去私人信息。</p>
              {!editor.existing&&<label className="sd-check">
                <input type="checkbox" checked={editor.pin} disabled={shelf.pinned.length>=12}
                  onChange={e=>setEditor({...editor,pin:e.target.checked})}/>
                {shelf.pinned.length>=12?'置顶已满，可先取消一项置顶':'保存后置顶到首页'}</label>}
            </>:<>
              <div className="sd-recipe-head">
                <Art name={chosen.icon}/>
                <div><h3>{chosen.title}</h3><small>{formats[chosen.format][0]} · {chosen.mine?'个人模板':chosen.caption}</small></div>
                <span className="sd-gap"/>
                <button className="sd-icon" title={pinned?'取消置顶':'置顶到首页'} aria-pressed={pinned}
                  aria-label={pinned?'取消置顶':'置顶到首页'} disabled={busy||!writable} onClick={pin}><Glyph name="pin" size={17}/></button>
              </div>
              <div className="sd-line sd-recipe-actions">
                {chosen.sample&&<button className="sd-link" onClick={tryExample}>{example?'清除示例':'试填示例'}</button>}
                {chosen.mine&&<button onClick={()=>leave(()=>edit(chosen))} disabled={busy}>编辑</button>}
                <button onClick={()=>leave(()=>edit(chosen,true))} disabled={busy||!writable}>{chosen.mine?'制作副本':'改为我的模板'}</button>
                {chosen.mine&&<button className="sd-delete" onClick={remove} disabled={busy}>删除</button>}
              </div>
              {fields.map((name,i)=>{
                const missingField=!valueAt(values,name).trim()
                const fieldProps={ref:i===0?first:undefined,disabled:busy,value:valueAt(values,name),placeholder:'填写'+name,
                  'aria-required':'true',
                  onChange:e=>{setValues({...values,[name]:e.target.value});setExample(false);setProblem('')}}
                return <label key={name} className="sd-variable" data-missing={missingField?'true':undefined}>{name}
                  {chosen.mine||large.has(name)||fields.length===1||name.length>=12?
                    <textarea {...fieldProps} rows={fields.length===1?6:3}/>:<input {...fieldProps}/>}
                </label>
              })}
              {chosen.format==='compare'&&<p className="sd-hint">填入后，在输入框用 @ 选择报价文件。每份文件对应一家报价。</p>}
              {prepared?.escaped&&<p className="sd-hint">已将提及、文件和助手引用标记转成普通文字。</p>}
              {!!fields.length&&<button className="sd-expand" type="button" aria-expanded={showPreview} onClick={()=>setPreview(v=>!v)}>
                <Glyph name="next" size={14}/>查看完整内容</button>}
              {(showPreview||!fields.length)&&prepared&&<pre tabIndex={0} ref={!fields.length?first:null} className="sd-preview">{prepared.text}</pre>}
            </>}
          </div>
          {(problem||error&&!editing)&&<p className="sd-issue" role="alert">{problem||error}
            {(interrupted||!writable)&&<button type="button" disabled={busy} className="sd-link" onClick={()=>setLoad(n=>n+1)}>刷新</button>}</p>}
          {editing?<footer className="sd-footer">
            <small>保存到本机当前配置</small><span className="sd-gap"/>
            <button type="button" disabled={busy} onClick={cancelEdit}>取消</button>
            <button type="button" className="sd-primary" disabled={busy||!writable} onClick={save}>保存模板</button>
          </footer>:<footer className="sd-footer">
            <small id={id+'-status'}>{prepared?.missing.length?prepared.missing.join('、').length>18?'还有 '+prepared.missing.length+' 项要填':'还需填写'+prepared.missing.join('、'):chosen.format==='chat'?'填入后检查文字，再点发送。':'填入后点发送。先预览，确认后才新建文件。'}</small>
            <span className="sd-gap"/>
            <button type="button" className="sd-primary" aria-describedby={id+'-status'} disabled={busy||!prepared?.draft} onClick={apply}>填入聊天框 <kbd>⌘↵</kbd></button>
          </footer>}
        </section>
      </div>}
      {ask&&<Confirm text={ask.text} label={ask.label} cancel={()=>setAsk(null)} confirm={()=>{setAsk(null);ask.resolve()}}/>}
      {insertion&&<div className="sd-footer sd-confirm" role="alertdialog" aria-label="处理已有输入">
        <p>{!insertion.canMerge&&!insertion.canStash?'已有附件或引用。请先处理原输入，再填入这份仅对话草稿。':'聊天输入框中已有内容。'}</p>
        <span className="sd-gap"/>
        <button type="button" autoFocus onClick={()=>setInsertion(null)}>返回</button>
        {insertion.canStash&&<button type="button" className="sd-secondary" onClick={()=>insert(insertion,'save')}>暂存后切换</button>}
        {insertion.canMerge&&<button type="button" className="sd-primary" onClick={()=>insert(insertion,'merge')}>保留原文并合并</button>}
      </div>}
    </Window>
  }
}
