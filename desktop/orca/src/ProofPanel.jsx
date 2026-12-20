import {checkProof,labeledReview,omitCharge} from './Proof.js'

export const proofSample=[
  '样品 12 套，单价 80 元。\n周五寄出，运费另计，尚未确认到达时间。',
  '您订购的 12 套样品共 980 元包邮，周五保证送到。'
]
export const correctedExample='您订购的 12 套样品共 960 元，运费另计。我们将于周五寄出，到达时间尚未确认。'
const normal=e=>String(e?.message||e).replace(/^Error invoking remote method .*?: Error: /,'')
const limit=32000
const lines=value=>value.replace(/\r\n?|[\u2028\u2029]/g,'\n')
const tooLong='每栏最多 32,000 个字符，请分段核对。'
const needSource='无法单独识别原始记录。请在「原始记录」粘贴原文，再点「开始核对」。'
function evidence(value){
  const text=lines(value||'')
  // With malformed or repeated labels, accepting the whole question as
  // evidence could validate the old draft's very mistake.
  const pair=labeledReview(text)
  if(pair)return pair
  return {source:/(?:旧稿|草稿|待发稿)[ \t]*[一二三四五六七八九十\d]*[ \t]*[:：]/u.test(text)?'':text}
}
// Without Markdown, accept only a list of complete, labeled deliverables.
// A field such as "运费" or an unlabeled continuation invalidates that form.
const outputLine=/^(物资|材料(?:费用|费|成本|清单)|成本(?:核算|清单|明细)|费用(?:核算|明细|估算)|预算(?:明细|安排)?|报价(?:对比|汇总|分析)|询价邮件|邮件正文|对外回复|客户回复|(?:活动)?(?:招募语|招募文案|宣传语|邀请语|邀请函|通知|通知文案)|(?:发布|视频|短片)?标题|(?:拍摄|短片|视频)?脚本|镜头(?:表|清单)|分镜(?:表|清单|脚本)|练习计划|学习计划|自测题|参考答案|行动清单|会议纪要|待办事项|(?:[\p{Script=Han}]{1,6})?(?:流程|路线|清单|日程|邀请|方案|海报文案|时间表|检查表))[ \t]*[:：][ \t]*(\S.*)$/u
// Local models sometimes put several labeled outputs in one paragraph.
// Require three clean boundaries. Never guess from commas, quoted examples
// or ordinary line wrapping. Keep the complete answer exactly as received.
function paragraphOutputs(row){
  if(/[“”‘’"'「」『』《》【】<>#*|\x60]/u.test(row))return null
  const starts=[]
  for(const match of row.matchAll(/(?:^|[。！？])[ \t]*([\p{Script=Han}]{2,14})[ \t]*[：:]/gu)){
    const name=match[1]
    if(starts.length===8||!outputLine.test(name+'：x')||
       /^(?:请|例如|比如|示例|备注|注意|附注|声明|内部|不要|优先)/u.test(name))return null
    starts.push(match.index+match[0].indexOf(name))
  }
  if(starts.length<3||starts[0]!==0)return null
  const parts=starts.map((i,n)=>row.slice(i,starts[n+1]).trim())
  for(const part of parts){
    const body=outputLine.exec(part)?.[2]
    if(!body||!/[\p{L}\p{N}]/u.test(body)||/：|(?<!\d):|:(?!\d)/u.test(body))return null
  }
  return parts
}
// Offer a range only when the reply consists of two or more explicit
// sibling sections. Do not split ordinary sentences or infer what is public.
export function draftSections(text){
  if(typeof text!=='string'||!text.trim()||text.length>limit||
     /^(?:[ \t]*(?:~~~|\x60{3}|[|>]|-{3,}|<!--))|[\u202a-\u202e\u2066-\u2069]/mu.test(text))return []
  const original=lines(text).trim().split('\n')
  const rows=original.length===1?paragraphOutputs(original[0])||original:original
  const sections=[], names=new Set()
  let style, current
  for(const row of rows){
    const value=row.trim()
    if(!value){if(current)current.body.push(row);continue}
    const plain=(!style||style==='plain')&&outputLine.exec(value)
    const markdown=/^(#{1,4})[ \t]+([^ \t].{0,43}?)[ \t]*[:：]?$/.exec(value)
    const bold=/^\*\*([^*]{1,42}?)[:：]?\*\*(?:[ \t]*[:：][ \t]*(.*))?$/.exec(value)
    const bracket=/^【([^【】]{1,42})】(?:[ \t]*[:：]?[ \t]*(.*))?$/.exec(value)
    const format=markdown?.[1]||(bold?'bold':bracket?'bracket':plain?'plain':'')
    if(format){
      if((style&&style!==format)||sections.length>=8)return []
      const name=(markdown?.[2]||bold?.[1]||bracket?.[1]||plain?.[1]).trim().replace(/^\*\*([^*]+)\*\*$/u,'$1').trim()
      if(!name||name.length>36||/[*#\x60<>{}\[\]。！？?!]/u.test(name)||names.has(name)||name==='完整答复')return []
      names.add(name)
      style=format
      current={name,body:[bold?.[2]||bracket?.[2]||plain?.[2]||'']}
      sections.push(current)
    }else{
      if(!current||style==='plain'||/^(?:#{1,6}\s|\*\*[^*]+\*\*$|【[^】]+】|(?:注|备注|附注|声明|免责声明|注意|提示|补充说明|内部说明)[:：])/.test(value))return []
      current.body.push(row)
    }
  }
  if(sections.length<2)return []
  const parts=sections.map(s=>({name:s.name,body:s.body.join('\n').trim()}))
  return parts.every(s=>s.body)?[{name:'完整答复',body:text},...parts]:[]
}
export function locateMark(text,line,mark,offset){
  if(!Number.isInteger(line)||line<1||!mark)return null
  const rows=text.split('\n')
  const current=rows[line-1]
  const index=offset??current?.indexOf(mark)
  if(!Number.isInteger(index)||index<0||!current?.startsWith(mark,index))return null
  const start=rows.slice(0,line-1).reduce((n,s)=>n+s.length+1,0)+index
  return [start,start+mark.length]
}
export function createProof(React,{Window,Confirm,Glyph}){
  const {useState,useLayoutEffect,useRef,useId}=React
  return function Proof({close,latest,question,plainInput,seed,trial=false}){
    const [pair,setPair]=useState(()=>evidence(seed?.source))
    const [initialSource]=useState(pair.source)
    const request=initialSource?'':lines(seed?.request||'')
    const [initialDraft]=useState(()=>lines(seed?.draft||''))
    const fragment=seed?.fragment===true
    const [parts]=useState(()=>fragment?[]:draftSections(initialDraft))
    const firstPart=Number.isInteger(seed?.section)&&parts[seed.section]?seed.section:0
    const [part,selectPart]=useState(firstPart)
    const [excerpt,setExcerpt]=useState((fragment||!!firstPart)&&!trial&&!initialSource&&!seed?.compareRequest)
    const partial=fragment||!!part
    const title=(excerpt?'选段编辑':'发前核对')+(seed?.example?' · 示例':'')
    const [edits,setEdits]=useState({})
    const switching=useRef(false)
    const compareSoon=useRef(false)
    const [source,setSource]=useState(trial?proofSample[0]:initialSource||(seed?.compareRequest?request:''))
    const [draft,setDraft]=useState(trial?proofSample[1]:parts[firstPart]?.body??initialDraft)
    const [doc,setDoc]=useState(()=>source&&draft?checkProof(source,draft):null)
    const [demo,setDemo]=useState(trial)
    const [problem,setProblem]=useState('')
    const [copied,setCopied]=useState(false)
    const [omission,remember]=useState(null)
    const [busy,setBusy]=useState(false)
    const [discard,setDiscard]=useState(false)
    const fields=useId()
    const before=useRef(null),after=useRef(null),heading=useRef(null)
    const partDirty=parts.length>0&&draft!==parts[part].body
    const dirty=!demo&&(Object.keys(edits).length>0||partDirty||
      !!(source.trim()||draft.trim())&&(source!==initialSource&&(!request||source!==request)||!parts.length&&draft!==initialDraft))
    const baseline=source===pair.source?pair.comparison:null
    const long=source.length>limit||draft.length>limit
    const ready=!long&&!!source.trim()&&!!draft.trim()
    function leave(){if(!busy&&!discard){if(dirty)setDiscard(true);else close()}}
    function edit(fn,value){remember(null);setDemo(false);fn(lines(value));setProblem('');setCopied(false);setDoc(null)}
    function choosePart(index){
      if(busy||discard||index===part||!parts[index])return
      const saved={...edits}
      if(partDirty)saved[part]=draft
      const next=saved[index]??parts[index].body
      delete saved[index]
      setEdits(saved)
      selectPart(index)
      edit(setDraft,next)
      if(doc&&source.trim()&&next.trim()&&next.length<=limit){
        switching.current=true
        examine(source,next)
      }
    }
    function compareExcerpt(){
      if(busy||discard)return
      compareSoon.current=true
      setExcerpt(false)
      if(request&&draft.trim()&&!long)examine(request,draft)
    }
    useLayoutEffect(()=>{
      if(!excerpt&&compareSoon.current){
        compareSoon.current=false
        if(!doc)before.current?.focus()
      }
    },[excerpt,doc])
    function reset(){
      if(!demo||busy)return
      edit(setSource,'');setDraft('')
      before.current?.focus()
    }
    function take(read){
      try {
        const text=read()
        if(text.length>limit)throw Error(tooLong)
        edit(setDraft,text)
        if(!source.trim())before.current?.focus()
      }catch(e){setProblem(normal(e))}
    }
    function compareLatest(){
      if(question.length>limit||latest.length>limit){setProblem(tooLong);return}
      const record=evidence(question)
      setPair(record)
      if(record.source)examine(record.source,latest)
      else {
        edit(setDraft,latest);setProblem(needSource)
        before.current?.focus()
      }
    }
    function examine(s=source,d=draft){
      if(!s.trim()||!d.trim()||busy||discard)return
      if(s.length>limit||d.length>limit){setProblem(tooLong);return}
      try {
        setDoc(checkProof(lines(s),lines(d)))
        setSource(lines(s));setDraft(lines(d));setProblem('')
      }catch{setProblem('这段内容暂时无法核对，原文已保留。请分段再试。')}
    }
    useLayoutEffect(()=>{
      if(switching.current){switching.current=false;return}
      if(doc&&heading.current){
        heading.current.focus({preventScroll:true})
        const container=heading.current.closest('.sd-flow')
        if(demo&&container)container.scrollTop=0
        else if(container&&heading.current.parentElement?.offsetHeight>container.clientHeight)
          heading.current.scrollIntoView({block:'start'})
        else (heading.current.parentElement||heading.current).scrollIntoView({block:'nearest'})
      }
    },[doc])
    const removable=doc?.flags.find(f=>f.charge&&omitCharge(draft,f))
    const change=removable&&!omission?omitCharge(draft,removable):null
    function removeOffer(){
      if(!change||busy||discard)return
      remember({previous:draft,phrase:change.phrase})
      setCopied(false)
      examine(source,change.text)
    }
    function undoOffer(){
      if(!omission||busy||discard)return
      setCopied(false)
      examine(source,omission.previous)
      remember(null)
    }
    function go({draftLine,mark,draftOffset}){
      const location=locateMark(draft,draftLine,mark,draftOffset)
      const target=after.current
      target.focus()
      if(location)target.setSelectionRange(...location)
      target.scrollIntoView({block:'nearest'})
    }
    async function copy(){
      setBusy(true);setProblem('')
      try{await navigator.clipboard.writeText(draft);setCopied(true)}
      catch{after.current?.select();setProblem('请按 ⌘C 复制已选中的文字。')}
      finally{setBusy(false)}
    }
    return <Window title={title} type="proof" busy={busy} close={leave} escape={()=>discard?setDiscard(false):leave()}>
      <div className="sd-heading" inert={discard?true:undefined}>
        <Glyph name="proof" size={19}/><h2>{title}</h2>
        <span className="sd-gap"/><small><Glyph name="lock" size={14}/>{excerpt?'仅在本机':'本机核对'}</small>
        <button className="sd-icon" aria-label={'关闭'+title} onClick={leave} disabled={busy}><Glyph name="close" size={18}/></button>
      </div>
      <div className="sd-flow scrollbar-sleek" data-example={demo||undefined} inert={discard?true:undefined} onKeyDown={e=>{
        if(e.metaKey&&e.key==='Enter'&&!e.repeat&&!e.nativeEvent.isComposing&&e.keyCode!==229&&ready){
          e.preventDefault();examine()
        }
      }}>
        {!excerpt&&<div className="sp-overview">
          <h3>{demo?'报价示例'+(draft===correctedExample?' · 修订后':' · 发送前'):seed?'对照这一轮的记录和答复':'对照原文检查待发稿'}</h3>
          <p>{demo?(draft===correctedExample?'12 套共 960 元，运费另计。周五寄出，不能承诺周五到达。点「换成我的内容」核对自己的消息。':
            '点标记修改待发稿，或点「看修订示例」对比改前改后。'):
            seed?(seed.large?'超出 32,000 个字符的内容未带入。请分段粘贴后点「开始核对」。':
            source&&source===request?'已带入本轮需求。修改待发稿只影响副本，聊天原文会保留。':
            !source&&request?'点「用本轮需求核对」，或粘贴实际记录再点「开始核对」。':
            !source?needSource:
            baseline?'以提问中的原文为依据。展开「原草稿」查看改前的疑点，下方是对成稿的核对结果。':
            '已带入本轮文字，检查数字、单位、时间和承诺。修改后点「重新核对」，确认后复制。'):
            '分别贴入原文和回复，再点「开始核对」，检查金额、时间和承诺。'}</p>
        </div>}
        <div className="sp-fields" data-excerpt={excerpt||undefined}>
          {!excerpt&&<div>
            <div className="sd-line"><label htmlFor={fields+'-source'}>原始记录</label><span className="sd-gap"/>
              {request&&!source&&draft.trim()&&<button type="button" className="sd-link" disabled={busy||long}
                onClick={()=>examine(request,draft)}>用本轮需求核对</button>}
              {!fragment&&!parts.length&&!source&&!draft&&<button className="sd-link" type="button" onClick={()=>{setDemo(true);examine(...proofSample)}}>试用示例</button>}
            </div>
            <textarea ref={before} id={fields+'-source'} value={source} rows={5} data-autofocus="true"
              disabled={busy} onChange={e=>edit(setSource,e.target.value)} placeholder="粘贴报价、客户原话或会议决定"/>
          </div>}
          <div>
            <div className="sd-line"><label htmlFor={fields+'-draft'}>{fragment?'选中的文字':'待发稿'}</label><span className="sd-gap"/>
              {parts.length>0&&<select className="sp-range" value={part} aria-label="选择待发内容" disabled={busy}
                onChange={e=>choosePart(Number(e.target.value))}>
                {parts.map((p,i)=><option key={i} value={i}>
                  {i?'只用「'+p.name+'」':p.name}{(i===part?partDirty:edits[i]!==undefined)?' · 已修改':''}
                </option>)}
              </select>}
              {!fragment&&!parts.length&&!draft&&<button className="sd-link" onClick={()=>take(plainInput)}>用当前输入</button>}
              {!fragment&&!parts.length&&!draft&&latest&&<button className="sd-link" onClick={()=>take(()=>latest)}>用上条回复</button>}
            </div>
            <textarea ref={after} data-autofocus={excerpt||undefined} id={fields+'-draft'} value={draft} rows={5} readOnly={busy}
              onChange={e=>edit(setDraft,e.target.value)} placeholder="粘贴准备发送的文字，可直接在这里修改"/>
            {fragment&&<p className="sp-range-note">只带入选中的内容。关闭前请先复制，原答复会保留。</p>}
            {parts.length>0&&<p className="sp-range-note" role="status">
              {excerpt?'只复制当前内容。各段修改互不影响，关闭后不保留。':part||partDirty||Object.keys(edits).length?'只复制当前内容，各处修改分别保留到关闭。':'可切换为单独一段，复制前可修改。'}
            </p>}
          </div>
        </div>
        {baseline&&<details className="sp-baseline">
          <summary>原草稿 · {baseline.truncated?'仅检查了部分内容':baseline.flags.length?
            baseline.flags.length+' 处需要核对':baseline.checked?'未发现明显差异':'未找到可对照的片段'}</summary>
          <blockquote>{pair.prior}</blockquote>
          {baseline.flags.length>0&&<ul>{baseline.flags.map((f,i)=><li key={i}>
            <strong>{f.mark}</strong><span>{f.reason}</span>
          </li>)}</ul>}
        </details>}
        {long&&<p role="alert">{tooLong}</p>}
        {!doc&&!excerpt&&<div className="sd-line sp-disclaimer">
          <small>只检查常见写法，无法判断全部语义。不会自动保存或发送。</small>
          {!fragment&&!parts.length&&!source&&!draft&&question&&latest&&<button className="sd-link" onClick={compareLatest}>核对上次问答</button>}
        </div>}
        {doc&&<section className="sp-results">
          <h3 tabIndex={-1} ref={heading} aria-live="polite">{baseline?'待发稿 · ':''}{doc.flags.length?doc.flags.length+' 处需要核对':
            doc.checked?'已检查的片段中未发现明显差异':'未识别到可对照的数字、时间或承诺'}</h3>
          {omission&&<div className="sp-omission" role="status">
            <span>已从待发稿删去「{omission.phrase}」</span>
            <button type="button" className="sd-link" disabled={busy} onClick={undoOffer}>撤销修改</button>
          </div>}
          {doc.math&&<details className="sp-tally">
            <summary>按原文计算，合计 <strong>{doc.math.total} 元</strong><span>查看算式</span></summary>
            <dl>{doc.math.rows.map(item=><div key={item.label}>
              <dt>{item.label}</dt><dd>{item.text}</dd><dd>原文第 {item.line} 行</dd>
            </div>)}</dl>
          </details>}
          {!demo&&<p className="sp-advice">{doc.truncated?'只展示部分结果。请缩短记录后重新核对。':'规则检查可能遗漏上下文和对象变化，请对照原文确认。'}
            {doc.flags.length?'点下方标记可回到待发稿修改。':''}</p>}
          <ol>{doc.flags.map((flag,i)=><li key={i} data-charge={flag.charge||undefined}>
            <button className="sp-mark" type="button" title="在待发稿中定位" aria-label={'定位第 '+flag.draftLine+' 行的「'+flag.mark+'」'} onClick={()=>go(flag)}>
              <span>{flag.mark}</span><Glyph name="edit" size={14}/>
            </button>
            <div>
              <strong>{flag.reason}</strong>
              {flag===removable&&change&&<div>
                <button type="button" disabled={busy} className="sd-link sp-remove" onClick={removeOffer}>
                  仅从待发稿删去「{change.phrase}」
                </button>
              </div>}
              {flag.source&&<details><summary>查看原文第 {flag.sourceLine} 行</summary><blockquote>{flag.source}</blockquote></details>}
            </div>
          </li>)}</ol>
        </section>}
      </div>
      {problem&&<p className="sd-issue" role="alert">{problem}</p>}
      {discard?<Confirm cancel={()=>setDiscard(false)} confirm={close} text="关闭后不会保留核对内容和修改。" label="放弃并关闭"/>:
        <footer className="sd-footer">
          <small role="status">{copied?(partial?'已复制所选段落':'已复制待发稿'):excerpt?'原答复不会改变。':'只用本机规则，不调用模型。'}</small><span className="sd-gap"/>
          {excerpt?<><button className="sd-secondary" disabled={busy||!draft.trim()||long} onClick={compareExcerpt}>
            {request?'用本轮需求核对':'对照原文'}</button>
            <button className="sd-primary" disabled={busy||!draft.trim()||long} onClick={copy}>{copied?'已复制':partial?'只复制这段':'复制待发稿'}</button></>:
          demo?<>{draft===correctedExample?<button className="sd-secondary" onClick={()=>examine(...proofSample)}>回看原稿</button>:null}
            <button className={draft===correctedExample?'sd-primary':'sd-secondary'} onClick={reset}>换成我的内容</button>
            {draft!==correctedExample&&<button className="sd-primary" onClick={()=>examine(proofSample[0],correctedExample)}>看修订示例</button>}</>:
          <>{draft.trim()&&<button disabled={busy} className="sd-secondary" onClick={copy}>{copied?'已复制':partial?'只复制这段':'复制待发稿'}</button>}
          <button className="sd-primary" disabled={!ready||busy} onClick={()=>examine()}>{doc?'重新核对':'开始核对'}<kbd>⌘↵</kbd></button></>}
        </footer>}
    </Window>
  }
}
