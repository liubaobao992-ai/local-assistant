import { extractNotes } from './Notes.js'
import { draftSections } from './ProofPanel.jsx'
import { teamAnswer, revisionAnswer } from './TeamAnswer.js'
import topics from './guide.json'
import prompts from './input-prompts.json'

// Local descriptions are inert. Only the current composer can validate
// the preceding user command, and even then the action just fills a draft.
const inputPrompts = new Map(Object.entries(prompts).map(([key,value])=>[
  '**补充内容 · '+value.title+'**\n\n'+value.hint,{...value,command:'/'+key}
]))
export function toolPrompt(content){
  if(typeof content!=='string'||content.length>512)return null
  return inputPrompts.get(content.trim().replace(/\r\n?/g,'\n'))||null
}

// Keep search, export and non-Studio clients on plain Markdown. Only an
// entire local help reply gets actions. No transcript text enters the event.
const teamLesson = topics.find(row => row.id === 'crew')
// Existing local help replies keep working after guide copy changes.
const teamGuides = new Set([teamLesson,teamLesson.previous].flatMap(lesson =>
  ['',teamLesson.legacy].map(prefix=>[
    '**使用指南 · '+teamLesson.title+'**',
    prefix+lesson.intro,
    '**打开「'+lesson.path+'」**',
    lesson.steps.map((step,i)=>(i+1)+'. '+step).join('\n'),
    lesson.note
  ].join('\n\n'))))
// The transcript stays portable Markdown. Only complete, recognized previews gain a second view.
const titles = /^### (报价对比|资料清单|表格预览|文稿预览|会议纪要)\n\n/
const declined = '没有创建文件。以下是本轮结果。\n\n'
const created = /\n\n已创建并回读校验 \[((?:报价对比|资料清单|协作成果|表格|文稿|会议纪要)-\d{8}-\d{6}-\d{6}\.(?:xlsx|docx))\]\(\.\/\1\)。可用 \x60\/检查点\x60 查看本次改动。$/
const quoteHeader = ['供应商', '报价总价（元）', '明确另收（元）', '已知合计（元）', '核对结果']
const numeric = /^-?(?:0|[1-9]\d{0,22})(?:\.\d{1,10})?$/

function cells(line) {
  if (!line || !line.startsWith('|') || !line.endsWith('|')) return null
  const parts = []
  let cell = ''
  for (let i = 1; i < line.length; i++) {
    const ch = line[i]
    if (ch === '|') {
      parts.push(cell.trim())
      if (parts.length > 24) return null
      cell = ''
    } else if (ch === '\\' && /[\\|<>*_~\x60[\]]/.test(line[i + 1])) {
      cell += line[++i]
      if (i === line.length - 1) return null
    } else if (/[\x60<>[\]]/.test(ch)) {
      // Leave inline code, markup and links to the native Markdown engine.
      return null
    } else cell += ch
  }
  return parts
}

export function parseResult(text) {
  if (typeof text !== 'string' || !text || text.length > 65536) return null
  let source = text.trim().replace(/\r\n?/g, '\n')
  const notice = source.startsWith(declined) ? declined.trim() : ''
  if (notice) source = source.slice(declined.length)
  const match = titles.exec(source)
  const title = match?.[1]
  if (match) source = source.slice(match[0].length)
  const receipt = created.exec(source)?.[0] || ''
  if (receipt) source = source.slice(0, -receipt.length)
  const common = { title, notice, receipt: receipt.trim() }
  if (!source.trim()) return null
  if (title === '会议纪要' || title === '文稿预览') return { ...common, type: 'document', body: source }
  if (!title && !source.startsWith('|') && !source.includes('| 供应商 | 报价总价（元） |')) return null
  const lines = source.split('\n')
  const start = lines.findIndex(line => line.startsWith('|'))
  if (start < 0 || start > 4 || (start > 0 && lines[start - 1] !== '')) return null
  const before = lines.slice(0, start).join('\n').trim()
  if (/^(?:\s{4}|\s*(?:\x60{3}|~~~))/m.test(before)) return null
  const header = cells(lines[start])
  const separators = cells(lines[start + 1])
  if (!header?.length || header.some(c => !c) || header.length !== separators?.length ||
      !separators.every(c => /^:?-{3,}:?$/.test(c))) return null
  const rows = []
  let end = start + 2
  while (end < lines.length && lines[end].trim()) {
    const values = cells(lines[end++])
    if (!values || values.length !== header.length || rows.length >= 100) return null
    rows.push({ values, index: rows.length })
  }
  if (!rows.length) return null
  const after = lines.slice(end).join('\n').trim()
  const quote = quoteHeader.every((h, i) => header[i] === h)
  const inventory = header[0] === '文件' && header[1] === '读取状态'
  if ((title === '报价对比' && !quote) || (title === '资料清单' && !inventory)) return null
  if (!title && !quote && !inventory && (before || after || header.length < 2)) return null
  const type = quote ? 'quotes' : inventory ? 'inventory' : 'table'
  return {
    ...common, type, header, rows, before, after,
    title: title || (quote ? '报价对比' : inventory ? '资料清单' : '表格')
  }
}

const collator = new Intl.Collator('zh-CN', { numeric: true })
function compare(a, b) {
  if (!numeric.test(a) || !numeric.test(b)) return collator.compare(a, b)
  const fixed = value => {
    const [whole, decimal = ''] = value.split('.')
    return BigInt(whole + decimal.padEnd(10, '0'))
  }
  const diff = fixed(a) - fixed(b)
  return diff > 0n ? 1 : diff < 0n ? -1 : 0
}

function matchesCell(value, needle, amount) {
  return value.toLowerCase().includes(needle) || (amount && grouped(value).includes(needle))
}
export function visibleRows(rows, search, sort, type) {
  const needle = search.trim().toLowerCase()
  const matched = rows.filter(({values}) => !needle || values.some((v,i) => matchesCell(v,needle,type==='quotes' && i>=1 && i<=3)))
  if (!sort) return matched
  const { column, direction } = sort
  return matched.sort((left, right) => {
    const a = left.values[column], b = right.values[column]
    const blankA = !a || a === '—', blankB = !b || b === '—'
    if (blankA || blankB) return Number(blankA) - Number(blankB)
    return direction * compare(a, b)
  })
}

// Paste as plain TSV. Spreadsheet apps may treat even a pasted heading as
// a formula, or consume the next separator after an opening double quote.
function tsvCell(value) {
  const text = value.replace(/\r\n|[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ')
  if (/^-(?:\d+(?:\.\d+)?|\.\d+)$/.test(text)) return text
  const start = text.normalize('NFKC').replace(/^[\s\p{Cf}\p{Default_Ignorable_Code_Point}]+/u, '')
  return /^[=+@\u2212"-]/.test(start) ? "'" + text : text
}

export function tableText(header, rows) {
  if (!rows.length) return ''
  const line = values => values.map(tsvCell).join('\t')
  return [line(header), ...rows.map(row => line(row.values))].join('\r\n')
}

// Never derive a recommendation from amounts. Only the engine knows missing costs and eligibility.
export function amountScale(result) {
  if (result.type !== 'quotes' || result.rows.length < 2 ||
      !result.rows.some(({values: v}) => v[4] === '并列最低' || v[4] === '已知合计最低') ||
      !result.rows.every(({values: v}) => numeric.test(v[3]) && Number(v[3]) >= 0 &&
        ['已核对', '已知合计最低', '并列最低'].includes(v[4]))) return 0
  return Math.max(...result.rows.map(row => Number(row.values[3])))
}

function grouped(value) {
  if (!numeric.test(value)) return value
  const [whole, fraction] = value.split('.')
  return whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (fraction ? '.' + fraction : '')
}

// Reveal only a row that the reader just opened. Scroll the inner table
// first, then the transcript. Leave the summary row in view for tall details.
export function revealOffset(rowTop, detailBottom, viewportTop, viewportBottom) {
  return Math.max(0,Math.min(detailBottom - viewportBottom, rowTop - viewportTop))
}
function revealDetails(button) {
  if (!button.isConnected || button.getAttribute('aria-expanded') !== 'true') return
  const row = button.closest('tr')
  const details = row?.nextElementSibling
  const pane = button.closest('.sr-viewport')
  const chat = pane?.closest('[data-native-chat-scroll]')
  if (!details || !pane || !chat || details.id !== button.getAttribute('aria-controls')) return
  for (const parent of [pane, chat]) {
    if (parent.scrollHeight <= parent.clientHeight + 1) continue
    const bounds = parent.getBoundingClientRect()
    const start = row.getBoundingClientRect().top
    const end = Math.min(details.getBoundingClientRect().bottom, parent === chat ? pane.getBoundingClientRect().bottom : Infinity)
    const top = bounds.top + (parent === chat ? 8 : pane.querySelector('thead')?.offsetHeight || 0)
    const offset = revealOffset(start, end, top, bounds.bottom - (parent === chat ? 54 : 0))
    if (offset > 0) parent.scrollBy({top:offset,behavior:'instant'})
  }
}

export function isLocalTranscript({ session, runtimeContext: runtime, subagentView }) {
  return session?.agent === 'studio-local' && !subagentView?.agentId &&
    (!runtime?.target || runtime.target.kind === 'local') && !runtime?.connectionId &&
    !runtime?.expectedSshTargetId && !runtime?.expectedExternalSshTargetId &&
    (!runtime?.expectedExecutionHostId || runtime.expectedExecutionHostId === 'local')
}

export function localStopNotice(messageId, content) {
  // Keep the provider's original English stop marker for all journal logic.
  // Never translate authored Markdown that merely quotes the same words.
  return typeof messageId === 'string' && messageId.startsWith('orca:stop%3A') &&
    content === 'Cancellation requested.'
}

// Match only locally formatted transport failures. Model text can imitate
// them, so the controls can only open a panel or request a draft, never send.
export function interruptionKind(value){
  if(typeof value!=='string'||value.length>1800)return ''
  const body=value.trim()
  if(/^当前可用内存过低，本轮没有调用模型。/.test(body))return 'memory'
  if(/^(?:等待模型回复超时。|本机模型的回复中断了。)没有自动重发。|^可用内存不足，本机模型加载失败。/.test(body))return 'interrupted'
  if(/^本机模型准备中断。|^无法从 https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?\S* 取得有效响应。/.test(body))return 'connection'
  return ''
}

// Studio commands, failed runs and incomplete previews can arrive as plain
// Markdown too. This only controls display. The active chat verifies the source.
export function isStatusReply(body) {
  if(interruptionKind(body)||toolPrompt(body))return true
  if(/^(?:暂时无法读取这段对话。请稍后重试，原记录已保留。|当前对话的所有者已变更，请重新打开。|找不到此项目的会话记录，请新建对话。|项目目录已被替换，请新建聊天。)$/.test(body))return true
  if(/^(?:当前对话还没有接入 MCP 服务。|MCP 服务连接或调用失败。|本聊天还没有文件检查点。|已取消，索引没有变化。|请写下任务或用 @ 选择项目文件。|请在权限指令后面写下本次任务。|请用 @ 选择一个项目文件。)/.test(body))return true
  if (/^\*\*(?:第一次使用本地助手|切回单聊)\*\*\r?\n/.test(body)) return true
  const heading = body.replace(/^[*#\s]+/, '')
  return /^(?:使用指南 ·|本地助手 ·|当前助手|当前团队|项目命令规则|可用本机模型|项目扩展|工作流 ·|第 \d+ 步 ·|步骤 \d+\*\*|记录 \d+\*\*|会话记忆|本机索引 ·|已将旧问答)/.test(heading) ||
    /^(?:命令结果|执行结果|系统消息|错误[:：]|执行失败|工作流中断|未授权读取附件|附件已变化或没有随消息送达|这份分工已过期|第 [1-4] 步「[^」]+」未完成|Error:|Orca:)/i.test(heading) ||
    /^(?:### 待办\r?\n(?:- \[|暂无待办)|\x60|~~~|\||\/|<orca_context>|没有创建文件。以下是本轮结果。)/.test(body) ||
    / · (?:成员意见|汇总答复)\*\*|本轮没有收到|没有收到.{0,36}回执|未取得有效|未获得本轮|无法确认完成|本轮未执行|已请求停止|输出达到长度上限/.test(body) ||
    /本机模型不可用|没有返回有效|执行命令失败|命令执行失败|MCP 连接或调用失败|已创建并回读校验/.test(body)
}

// Only the ACP plan event uses this exact status encoding. Never reinterpret reply checklists.
export function parsePlan(block, working) {
  if (block?.type !== 'text' || block.presentation !== 'plan-document' ||
      typeof block.text !== 'string' || block.text.length > 32000 ||
      Object.keys(block).some(key => !['type', 'presentation', 'text'].includes(key))) return null
  const lines = block.text.trimEnd().split(/\r?\n/)
  if (lines.length > 100) return null
  const steps = []
  for (const line of lines) {
    const entry = /^- \[([x~ ])\] (.+)$/.exec(line)
    if (!entry || !entry[2].trim()) return null
    const state = entry[1] === 'x' ? 'done' :
      entry[1] === '~' && working === true ? 'current' :
      working === true ? 'pending' : 'incomplete'
    const title=entry[2].trim()
    // Only the provider may report live draft counts. Persist the original
    // role text in reusable plans and keep non-working documents intact.
    const progress=state==='current'&&/^第 [1-4] 步，共 [2-4] 步（本步已写 ([1-9]\d{0,6}) 字） · /u.exec(title)
    steps.push(progress?{title:title.replace(/（本步已写 \d+ 字）/u,''),state,written:Number(progress[1])}:{title,state})
  }
  return { steps, complete: steps.every(step => step.state === 'done') }
}

export function confirmedSteps(plan){
  return plan?.complete?assignmentRows(plan):null
}
function assignmentRows(plan){
  if(!plan?.steps?.length)return null
  const rows=[]
  let count
  for(const {title} of plan.steps){
    const match=/^第 ([1-4]) 步，共 ([2-4]) 步 · (.{1,24}?) · (.{1,240})$/u.exec(title)
    if(!match){
      if(rows.length===count&&/^确认并校验 (Excel|Word)$/u.test(title))continue
      return null
    }
    count??=Number(match[2])
    if(Number(match[1])!==rows.length+1||Number(match[2])!==count)return null
    rows.push({name:match[3],role:match[4]})
  }
  return rows.length===count?rows:null
}

// Keep mode with this transcript's own expansion set; never mutate Orca's shared empty set.
export class StudioTurns extends Set {
  constructor(turns, mode) {
    super(turns)
    this.mode = mode
  }
}

// The native run header can stay live between calls. A step receipt is
// already finished, even while another role is writing its contribution.
export function stepRecordLabel(blocks) {
  let count=0,failed=null
  for(const block of blocks) {
    if(block?.type==='tool-result'){
      if(block.isError&&!failed)return null
      continue
    }
    if(block?.type!=='tool-call'||block.endedAs||block.exitCode)return null
    const step=/^第 ([1-8]) 步记录 · [^\r\n]{1,42}$/u.exec(block.name||'')
    if(!step)return null
    if(block.state==='failed')failed=step[1]
    else if(block.state!=='completed')return null
    count++
  }
  if(failed)return '第 '+failed+' 步未完成 · 查看记录'
  return count>1?'查看 '+count+' 步记录':count?'查看步骤记录':null
}

function needsAttention(block) {
  return block?.type === 'tool-call' ? block.state !== 'completed' || !!block.endedAs || !!block.exitCode :
    block?.type === 'tool-result' && !!block.isError
}

function completedWork(message, row) {
  if (!row.draws || row.asks || row.outlivesTurn || row.explainsTurn || row.reportsFailure ||
      message.role !== 'assistant' || message.unpairedToolResults ||
      !message.blocks.some(block => block.type === 'tool-call')) return false
  return message.blocks.every(block =>
    (block.type === 'tool-call' || block.type === 'tool-result') &&
    !needsAttention(block) && !block.editPatch && !block.outputImagePaths?.length && !block.mcpApp)
}

export function studioFold(nativeFold, config, messages, receipts) {
  const { rows, settledTurnKeys, expandedTurnKeys } = config
  if (!(expandedTurnKeys instanceof StudioTurns)) return nativeFold(config)
  const foldedRows = new Set(), foldableTurnKeys = new Set()
  const turns = new Map()
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i], message = messages[i], key = row.turnKey
    if (!settledTurnKeys.has(key) || receipts.has(message.id)) continue
    let group = turns.get(key)
    if (!group) {
      group = { work: [], calls: 0, length: 0, previews: new Map() }
      turns.set(key, group)
    }
    if (completedWork(message, row)) {
      // Role results have their own disclosure. Keep it beside the finished
      // assignment so that a handoff can be checked without opening the clock.
      if (stepRecordLabel(message.blocks)) continue
      group.work.push(i)
      for (const block of message.blocks) {
        if (block.type === 'tool-call') group.calls++
        else group.length += block.output?.length || 0
      }
    } else if (message.role === 'assistant' && row.draws && !row.asks && !row.reportsFailure &&
        message.blocks.every(b => b.type === 'text' && !b.failure && b.tone !== 'error')) {
      // A preview and its post-approval receipt can be separate rows. Keep the complete final copy.
      const text = message.blocks.map(b => b.text).join('').trim()
      const original = text.startsWith(declined) ? text.slice(declined.length) : text.replace(created, '')
      if (titles.test(original)) {
        if (text !== original && group.previews.has(original)) foldedRows.add(group.previews.get(original))
        else group.previews.set(text, i)
      }
    }
  }
  if (expandedTurnKeys.mode === 'minimal') {
    for (const [key, group] of turns) {
      if (!group.calls || (group.calls === 1 && group.length < 160)) continue
      foldableTurnKeys.add(key)
      if (!expandedTurnKeys.has(key)) for (const index of group.work) foldedRows.add(index)
    }
  }
  return { foldedRows, foldableTurnKeys }
}

function detailSetting() {
  try {
    const value = window.localStorage.getItem('studio.chat.detail')
    if (value === 'standard' || value === 'detailed') return value
  } catch {}
  return 'minimal'
}

function subscribe(notify) {
  window.addEventListener('studio-chat-detail', notify)
  window.addEventListener('storage', notify)
  return () => {
    window.removeEventListener('studio-chat-detail', notify)
    window.removeEventListener('storage', notify)
  }
}

// No selected text is stored in application state. Only mounted, eligible
// replies observe the selection, and only its owner changes the button label.
function selectionSubscription(notify) {
  document.addEventListener('selectionchange', notify)
  return () => document.removeEventListener('selectionchange', notify)
}
function replySource(bar, result) {
  return result?.type === 'document'
    ? bar?.parentElement?.querySelector(':scope > .sr-document')
    : bar?.previousElementSibling
}

let shared
export function createStudioResults(React) {
  if (shared) return shared
  const Mode = React.createContext(null)
  const Panel = React.createContext(null)
  const { useState, useMemo, useContext, useId } = React

  function LocalScope({ children }) {
    const mode = React.useSyncExternalStore(subscribe, detailSetting, () => 'minimal')
    return <Mode.Provider value={mode}>{children}</Mode.Provider>
  }

  function Scope({ view, children }) {
    return isLocalTranscript(view) ? <LocalScope>{children}</LocalScope> : children
  }

  function useTurns([turns, toggle]) {
    const mode = useContext(Mode)
    return useMemo(() => [mode ? new StudioTurns(turns, mode) : turns, toggle], [mode, turns, toggle])
  }

  function useStepRecords(blocks) {
    return useContext(Mode) ? stepRecordLabel(blocks) : null
  }

  function useDisclosure(key, initial, blocks, line = false) {
    const mode = useContext(Mode)
    if (!mode) return [key, initial]
    const state = blocks.some(b => b?.state === 'failed' || b?.isError) ? 'failed' :
      blocks.some(needsAttention) ? 'pending' : 'done'
    const open = initial || state !== 'done' || mode === 'detailed' || (!line && mode === 'standard')
    return [key === undefined ? key : key + ':' + mode + ':' + state, open]
  }

  // The virtual scroller unmounts offscreen rows. Retain only disclosure flags, never file text.
  function useOpen(part) {
    const { id, store, scroll } = useContext(Panel)
    const [local, setLocal] = useState(false)
    const key = 'studio-result:' + id + ':' + part
    return [store?.read(key) ?? local, next => {
      if (next) scroll?.readerLeavesEnd()
      setLocal(next)
      store?.write(key, next)
    }]
  }

  // No progress is inferred from the clock. This is help for the currently
  // visible step. Leaving a conversation never sends a new model request.
  function WaitingHint({hasText}) {
    const [visible, setVisible] = useState(false)
    React.useEffect(() => {
      // A long response may legitimately report only once a minute.
      const timer = setTimeout(() => setVisible(true), hasText ? 90000 : 20000)
      return () => clearTimeout(timer)
    }, [hasText])
    return visible ? <p role="status" className="folio-run-wait">
      {hasText?'还在等待下一次进度更新。':'还在等这一步的正文。'}可以先切换对话，稍后回来查看。要中断任务，请点输入框右下角的停止按钮。
    </p> : null
  }

  // Only structured, in-progress assignments have a current step. Streaming
  // text, failed requests and document approvals keep their native detail.
  function ActiveAssignment({plan,roles,active}){
    const [more,toggle]=useOpen('assignments')
    const detailId=useId()
    const count=plan.steps.length
    const written=plan.steps[active].written
    return <div className="studio-plan folio-run">
      <div className="folio-run-title">
        <span role="status">第 {active+1} 步，共 {count} 步 · {written?
          <span aria-live="off">本步已写 {written} 字</span>:'正在准备'}</span>
        <button type="button" onClick={()=>toggle(!more)} aria-expanded={more} aria-controls={detailId}>
          {more?'收起职责':'全部职责'}<svg width="14" height="14" viewBox="0 0 16 16" stroke="currentColor"
            fill="none" strokeWidth="1.5" aria-hidden="true"><path d="m3 6 5 5 5-5"/></svg>
        </button>
      </div>
      <ol role="list" aria-label="执行计划" className="folio-run-track">
        {plan.steps.map(({state},i)=><li key={i} data-state={state} aria-current={active===i?'step':undefined}>
          <span className="folio-run-mark" aria-hidden="true">{state==='done'?
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.7"
              strokeLinecap="round" strokeLinejoin="round"><path d="m2.5 7 3 3 6-6"/></svg>:i+1}</span>
          <span>{roles[i].name}<span className="sr-only">，{state==='done'?'已完成':active===i?'进行中':'未开始'}</span></span>
        </li>)}
      </ol>
      <div id={detailId} className="folio-run-duty">
        {roles.map((role,i)=> (more||i===active)&&<p key={i} data-active={i===active}>
          {more&&<strong>{role.name}　</strong>}{role.role}
        </p>)}
      </div>
      <WaitingHint key={active+':'+(written||0)} hasText={!!written}/>
    </div>
  }
  function Steps({ plan, compact, showAll }) {
    const [open, setOpen] = useOpen('plan')
    const listId = useId()
    const roles = assignmentRows(plan)
    const active=plan.steps.findIndex(step=>step.state==='current')
    if(!showAll&&roles&&active>=0&&roles.length===plan.steps.length&&
       plan.steps.every(({state},i)=>state===(i<active?'done':i===active?'current':'pending')))
      return <ActiveAssignment plan={plan} roles={roles} active={active}/>
    const reusable = plan.complete && roles
    const collapsible = !showAll && (compact || !!reusable) && plan.complete
    return <div className="studio-plan text-sm text-chat-foreground-faint">
      {collapsible && <button className="sr-plan-toggle" type="button" aria-expanded={open}
        aria-controls={open ? listId : undefined} onClick={() => setOpen(!open)}>
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="m5.25 3.5 3.5 3.5-3.5 3.5"/></svg>
        已完成 {plan.steps.length} 步
      </button>}
      {reusable && <button type="button" className="sr-action sp-preserve text-xs" onClick={event=>{
        event.currentTarget.dispatchEvent(new CustomEvent('studio-preserve-plan',{bubbles:true,cancelable:true,detail:{steps:reusable}}))
      }}><svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 3a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v11l-5-3-5 3Z"/></svg>保存分工</button>}
      {(!collapsible || open) && <ol id={listId} role="list" aria-label="执行计划">
        {plan.steps.map(({state, title}, index) => <li key={index} data-state={state}
          aria-current={state === 'current' ? 'step' : undefined}>
          <span className="sr-step-mark text-xs" aria-hidden="true">{state === 'done' ?
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d="m2.5 7 3 3 6-6"/></svg> : index+1}
          </span>
          <span>{state === 'done' && <span className="sr-only">已完成 </span>}
            {roles?.[index] && !plan.complete ? <>
              <strong>{roles[index].name}</strong>　{roles[index].role}
            </> : title}
          </span>
          {state === 'current' && <span className="text-xs" role="status">{roles?'第 '+(index+1)+' 步，共 '+plan.steps.length+' 步 · ':''}进行中</span>}
          {state === 'incomplete' && <span className="text-xs">未完成</span>}
        </li>)}
      </ol>}
    </div>
  }

  function Plan({ children, working, findContext, scrollContext, disclosureContext }) {
    const mode = useContext(Mode)
    const { findActive } = useContext(findContext)
    const scroll = useContext(scrollContext)
    const store = useContext(disclosureContext)
    const { block, messageId } = children.props
    const plan = useMemo(() => mode && parsePlan(block, working), [mode, block, working])
    if (!plan) return children
    return <Panel.Provider value={{id: messageId, scroll, store}}>
      <Steps key={messageId} plan={plan} showAll={findActive} compact={mode === 'minimal' && !findActive}/>
    </Panel.Provider>
  }

  function SortIcon({ direction }) {
    return <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round">
      {direction !== -1 && <path d="M3 4.5 6 1.5 9 4.5"/>}
      {direction !== 1 && <path d="M3 7.5 6 10.5 9 7.5"/>}
    </svg>
  }

  function DataRow({ row, columns, extras, result, scale, search }) {
    const [open, setOpen] = useOpen(row.index)
    const detailId = useId()
    const quote = result.type === 'quotes'
    const v = row.values
    const needle = search.trim().toLowerCase()
    const inDetails = needle && extras.length > 0 && !columns.some(i=>matchesCell(v[i],needle,quote && i===3))
    const winner = quote && scale && ['已知合计最低', '并列最低'].includes(v[4])
    return <>
      <tr className={winner ? 'sr-best' : undefined}>
        {columns.map(i => <td key={i} className={quote && i === 3 ? 'sr-amount' : undefined}>
          {i === 0 && extras.length ? <button type="button" className="sr-expand" aria-expanded={open}
            aria-controls={open ? detailId : undefined} onClick={event => {
              const button = event.currentTarget
              setOpen(!open)
              if (!open) requestAnimationFrame(() => revealDetails(button))
            }}>
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="m5.25 3.5 3.5 3.5-3.5 3.5"/></svg>
            <span>{v[i] || '—'}{inDetails && !open && <small className="sr-match">明细匹配</small>}</span>
          </button> : quote && i === 3 ? <>
            {grouped(v[i])}
            {scale > 0 && <span className="sr-bar" aria-hidden="true"><span style={{width: (Number(v[i])/scale*100)+'%'}}/></span>}
          </> : v[i] || '—'}
        </td>)}
      </tr>
      {open && <tr id={detailId}><td className="sr-extra" colSpan={columns.length}>
        <dl>{extras.map(i => <React.Fragment key={i}><dt>{result.header[i]}</dt>
          <dd>{(quote && (i === 1 || i === 2) ? grouped(v[i]) : v[i]) || '—'}</dd>
        </React.Fragment>)}</dl>
      </td></tr>}
    </>
  }

  function ResultTable({ result, rows, sort, setSort, search, setSearch }) {
    const all = result.header.map((_, i) => i)
    const columns = result.type === 'quotes' ? [0, 3, 4] : result.type === 'inventory' ? [0, 1] : all
    const extras = all.filter(i => !columns.includes(i))
    const scale = amountScale(result)
    function toggle(column) {
      setSort(sort?.column !== column ? {column, direction: 1} :
        sort.direction === 1 ? {column, direction: -1} : null)
    }
    return <>
      {result.rows.length > 6 && <div className="sr-filter">
        <input type="search" placeholder="筛选预览内容" aria-label="筛选预览内容" value={search} onChange={e => setSearch(e.target.value)}/>
      </div>}
      <div className={'sr-viewport scrollbar-sleek'+(extras.length && result.rows.length <= 6 ? ' sr-short' : '')} role="region" aria-label={result.title} tabIndex={0}>
        <table className={result.type === 'table' ? 'sr-grid' : 'sr-summary'} aria-label={result.title}>
          <thead><tr>{columns.map(i => {
            const direction = sort?.column === i ? sort.direction : null
            return <th scope="col" key={i} aria-sort={direction === 1 ? 'ascending' : direction === -1 ? 'descending' : undefined}>
              <button type="button" className="sr-sort text-xs" title={'按'+result.header[i]+'排序'} onClick={() => toggle(i)}>
                {result.header[i]}<SortIcon direction={direction}/>
              </button>
            </th>
          })}</tr></thead>
          <tbody>
            {rows.map(row => <DataRow key={row.index} row={row} columns={columns} extras={extras} result={result} scale={scale} search={search}/>)}
            {!rows.length && <tr><td colSpan={columns.length}>没有匹配的行。<button type="button" className="sr-action" onClick={() => setSearch('')}>清除筛选</button></td></tr>}
          </tbody>
        </table>
      </div>
    </>
  }

  function Document({ title, children }) {
    const ref = React.useRef(null)
    const [long, setLong] = useState(null)
    const [expanded, setExpanded] = useOpen('body')
    React.useLayoutEffect(() => {
      const el = ref.current
      if (!el || typeof ResizeObserver === 'undefined') {
        setLong(false)
        return
      }
      const observer = new ResizeObserver(() => {
        const height = parseFloat(getComputedStyle(el).fontSize)
        setLong(el.scrollHeight > height * 22 + 1)
      })
      observer.observe(el)
      return () => observer.disconnect()
    }, [])
    return <>
      <div className={'sr-document scrollbar-sleek' + (expanded || long === false ? ' sr-full' : '')}
        role="region" aria-label={title} tabIndex={long && !expanded ? 0 : undefined}>
        <div ref={ref}>{children}</div>
      </div>
      {long && <button className="sr-action text-xs" type="button" aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}>{expanded ? '收起正文' : '展开全文'}</button>}
    </>
  }

  function ResultHeading({ result, rows, filtered, streaming, source, setSource, messageId }) {
    const { scroll } = useContext(Panel)
    const button = React.useRef(null)
    const manual = React.useRef(null)
    const scopeId = useId()
    const writing = React.useRef(false)
    const [feedback, setFeedback] = useState(null)
    const [reviewError,setReviewError]=useState(false)
    function review(e){
      const unhandled=e.currentTarget.dispatchEvent(new CustomEvent('studio-review-output',{
        bubbles:true,cancelable:true,detail:{id:messageId,body:result.body}
      }))
      setReviewError(unhandled)
    }
    const target = source || streaming ? null : rows || result
    const busy = feedback?.state === 'pending'
    const copied = feedback?.state === 'copied'
    const team=result.type==='summary'
    const revision=result.type==='revision'
    const noun=revision?'修订稿':team?'答复':'正文'
    const label = rows ? '复制到表格' : '复制'+noun
    const scope = rows
      ? (filtered ? '筛选后 ' + rows.length + '/' + result.rows.length : '预览 ' + rows.length) + ' 行 × ' + result.header.length + ' 列'
      : Array.from(result.body).length + ' 字符'
    const hint = rows
      ? rows.length ? '按当前顺序复制' + scope + '，含表头和全部预览列' : '没有匹配的行'
      : revision ? '只复制下方的修订稿，不含核对说明'
      : team ? '只复制主持人的答复，不含成员意见和姓名' : '复制预览正文，保留 Markdown 格式'

    React.useLayoutEffect(() => {
      // Do not show an earlier filter's success or fallback under a new range.
      setFeedback(old => old?.state === 'pending' ? {state:'pending'} : null)
    }, [target])

    React.useEffect(() => {
      if (!copied) return
      const timer = setTimeout(() => setFeedback(old => old === feedback ? null : old), 2000)
      return () => clearTimeout(timer)
    }, [copied, feedback])

    React.useLayoutEffect(() => {
      if (!feedback?.fallback || !manual.current) return
      const doc = manual.current.ownerDocument
      if (doc.activeElement === button.current || doc.activeElement === doc.body) {
        scroll?.readerLeavesEnd()
        manual.current.focus()
      }
    }, [feedback, scroll])

    async function copy() {
      if (!target || writing.current || rows?.length === 0) return
      const text = rows ? tableText(result.header, rows) : result.body
      const request = {state:'pending'}
      writing.current = true
      setFeedback(request)
      let outcome
      try {
        await navigator.clipboard.writeText(text)
        outcome = {state:'copied'}
      } catch {
        outcome = {state:'failed', fallback:text}
      }
      writing.current = false
      setFeedback(old => old === request ? outcome : null)
    }
    function dismiss() {
      setFeedback(null)
      button.current?.focus()
    }

    return <>
      <div className="sr-heading">
        {!source && <strong>{result.title}</strong>}
        {!source && <span id={scopeId} className="text-xs text-chat-foreground-faint" role="status">{scope}</span>}
        <div className="sr-actions">
          {(team||revision)&&target&&<button type="button" className="sr-review sr-action text-xs" onClick={review}
            title="在本机比对这一轮的输入和答复，不会发送">对照原记录</button>}
          {target && <button type="button" className="sr-copy text-xs" ref={button} title={hint}
            disabled={rows?.length === 0} aria-disabled={busy || undefined} aria-describedby={scopeId}
            onClick={copy}>
            <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {copied ? <path d="m2.5 8 3.7 3.7 7.3-7.3"/> :
                <><rect x="5.5" y="5.5" width="8.5" height="9" rx="1.5"/><path d="M10.5 3.5V3A1.5 1.5 0 0 0 9 1.5H3.5A1.5 1.5 0 0 0 2 3v6A1.5 1.5 0 0 0 3.5 10.5H4"/></>}
            </svg>
            {busy ? '复制中…' : copied ? (rows ? '已复制 ' + rows.length + ' 行' : '已复制'+noun) : label}
          </button>}
          <button type="button" className="sr-action text-xs" aria-pressed={source}
            onClick={() => setSource(!source)}>{source ? '返回预览' : team||revision ? '原始格式' : '查看原文'}</button>
        </div>
        {reviewError&&<small role="alert">请选中这段聊天再试，或把内容复制到「发前核对」。</small>}
        <span className="sr-only" role="status">{copied ? '已复制' + (rows ? scope + '，含表头' : noun) : ''}</span>
      </div>
      {feedback?.fallback && <div className="sr-manual text-xs" onKeyDown={e => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); dismiss() }
      }}>
        <span role="alert">复制失败。选中下方内容后按 ⌘C 复制。</span>
        <button type="button" className="sr-action" onClick={dismiss}>关闭</button>
        <textarea readOnly ref={manual} aria-label={label + '，' + scope} value={feedback.fallback}
          rows={4} wrap={rows ? 'off' : 'soft'} spellCheck={false}
          onFocus={e => e.currentTarget.select()} onCopy={e => e.stopPropagation()}/>
      </div>}
    </>
  }

  function Opinion({result,original}) {
    const [expanded,setExpanded]=useOpen('opinion')
    const id=useId()
    return <div className="studio-result sr-opinion">
      <button type="button" className="sr-action" aria-expanded={expanded} aria-controls={expanded?id:undefined}
        onClick={()=>setExpanded(!expanded)}>
        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5.25 3.5 3.5 3.5-3.5 3.5"/></svg>
        {expanded?'收起':'查看'}{result.title}
      </button>
      {expanded&&<div id={id}>{original}</div>}
    </div>
  }
  function RetryDraft({original,kind,tool}){
    const {content,visualMessageId:id}=original.props
    const [notice,setNotice]=useState('')
    function recover(event){
      const target=event.currentTarget
      const missed=target.dispatchEvent(new CustomEvent('studio-unanswered',{
        bubbles:true,cancelable:true,detail:{id,content}
      }))
      setNotice(missed?'请回到原对话，等本轮结束后再试。':'')
    }
    if(tool)return <div className="folio-interrupt folio-fill">
      <strong>{tool.title}</strong>
      <p>{tool.hint}</p>
      <div>
        <button type="button" data-recover="tool" onClick={recover}>{tool.action}</button>
      </div>
      {notice&&<p role="status">{notice}</p>}
    </div>
    return <div className="folio-interrupt">
      <strong>{kind==='memory'?'内存紧张，这次请求没有开始':
        kind==='interrupted'?'这次没有生成完整答复':'没有收到本机模型的答复'}</strong>
      <p>{kind==='memory'?'本轮没有调用模型。等其他任务结束，把问题放回输入框再发送。':
        '可以先检查模型连接，再把问题放回输入框。不会自动重发。'}</p>
      <div>
        <button type="button" data-recover="draft" onClick={recover}>放回问题</button>
        <button type="button" data-recover="model" onClick={recover} aria-haspopup="dialog">检查模型</button>
        <details><summary>查看详情</summary>{original}</details>
      </div>
      {notice&&<p role="status">{notice}</p>}
    </div>
  }
  function FollowAnswer({ original, result }) {
    const { content, visualMessageId:id, rowKey, streaming } = original.props
    const [error, setError] = useState('')
    const text = result?.body ?? content
    const mode = useContext(Mode)
    const actions = useMemo(() => {
      if (mode !== 'minimal' || streaming || typeof id !== 'string' || !id ||
          [rowKey,id].some(key => /^orca:(?:stop|system|command|error)%3A/i.test(key)) ||
          typeof text !== 'string' || text.length > 32000) return null
      const body = text.trim()
      if (isStatusReply(body)) return null
      const proof = (!result || result.type === 'document' || result.type === 'summary') && /(?:[\p{L}\p{N}][^\p{L}\p{N}]*){12}/u.test(body)
      // Tentative list entries alone (e.g. names or categories) are not tasks.
      const notes = extractNotes(body).items.some(item => {
        const explicit = /\[ \]|待办|行动项|负责|截止|请|之前|\S前提交/.test(item.source) ||
          /^下周计划[：:]/.test(item.title)
        if (!explicit && (result?.type === 'revision' || /您订购|运费另计|到达时间|包邮/.test(item.source))) return false
        return !/(?:共有|合计|共计|总计|累计)/.test(item.title) &&
          (item.kind === 'task' || item.owner || explicit)
      })
      const parts=proof?draftSections(body).slice(1).map(p=>p.name):[]
      return proof || notes ? {proof, notes, parts} : null
    }, [mode, streaming, id, rowKey, text, result])
    return actions && <FollowControls {...{content,id,text,result,actions,error,setError}}/>
  }

  function FollowControls({ content,id,text,result,actions,error,setError }) {
    const ref = React.useRef(null)
    const toggle=React.useRef(null)
    const [shown,show]=useState(null)
    const expanded=shown?.id===id&&shown?.content===content
    const partId=useId()
    const selected = React.useSyncExternalStore(selectionSubscription, () => {
      const selection = window.getSelection()
      if (!selection || selection.isCollapsed || selection.rangeCount !== 1) return false
      const source = replySource(ref.current,result)
      return !!source?.contains(selection.anchorNode) && source.contains(selection.focusNode)
    }, () => false)

    function follow(event) {
      const button = event.currentTarget
      const detail = {kind:button.dataset.kind, id, content}
      const selection = window.getSelection()
      if(button.dataset.editSelection){
        if(!selection||selection.isCollapsed){
          setError('选区已取消，请在这条答复里重新选择文字。')
          return
        }
        detail.editSelection=true
      }
      if(button.dataset.section!==undefined){
        if(selection&&!selection.isCollapsed){
          setError('请先取消文字选区，再选择段落。')
          return
        }
        detail.section=Number(button.dataset.section)
      }
      if (selection && !selection.isCollapsed) {
        // Keep Markdown and its native quote target intact. Only accept a
        // contiguous passage from this body, never headings, tools or receipts.
        const source = replySource(ref.current,result)
        const fragment = selection.toString().trim()
        const excluded = 'button,pre,code,input,textarea,[contenteditable=true]'
        const outside = node => !source?.contains(node) ||
          (node.nodeType === 1 ? node : node.parentElement)?.closest(excluded)
        if (selection.rangeCount !== 1 || outside(selection.anchorNode) || outside(selection.focusNode) ||
            !fragment || !text.includes(fragment) ||
            !content.includes(fragment) || selection.getRangeAt(0).cloneContents().querySelector(excluded)) {
          setError('请在这条答复内重新选择一段连续正文，或取消选区后再试。')
          return
        }
        detail.selection = fragment
      }
      const missed = button.dispatchEvent(new CustomEvent('studio-follow-answer', {
        bubbles:true, cancelable:true, detail
      }))
      setError(missed ? '未能打开，请选中这段聊天后重试。' : '')
    }
    function action(kind, label, editSelection=false) {
      return <button type="button" data-kind={kind} className="sr-action"
        data-edit-selection={editSelection||undefined}
        title="选中正文时只使用选中的片段" onClick={follow}
        onMouseDown={e => { if (e.button === 0 && window.getSelection()?.isCollapsed === false) e.preventDefault() }}>
        {label}
      </button>
    }
    return <div ref={ref} className="sr-follow" role="group" aria-label="答复操作">
      {actions.proof && (selected || result?.type!=='summary') && action('proof',selected?'复核选中内容':'复核这条答复')}
      {actions.notes && action('notes',selected?'从选中内容提取待办':'提取待办')}
      {selected&&actions.proof&&action('proof','编辑选中内容',true)}
      {!selected&&actions.parts.length>0&&<>
        <button type="button" className="sr-action sr-parts-toggle" ref={toggle} aria-expanded={expanded} aria-controls={partId}
          title="选一段编辑，预览后再复制" onClick={()=>{show(expanded?null:{id,content});setError('')}}
          onKeyDown={e=>{if(expanded&&e.key==='Escape'){e.stopPropagation();show(null)}}}>
          选段编辑<svg width="14" height="14" viewBox="0 0 16 16" stroke="currentColor" fill="none" strokeWidth="1.5"
            aria-hidden="true"><path d="m3 6 5 5 5-5"/></svg>
        </button>
        <div id={partId} className="sr-parts" hidden={!expanded} role="group" aria-label="选择要编辑或复制的段落"
          onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();show(null);toggle.current?.focus()}}}>
          {expanded&&<><span>选一段，编辑后可单独复制</span>
            {actions.parts.map((name,i)=><button key={name} type="button" className="sr-action" data-kind="proof"
              data-section={i+1} aria-haspopup="dialog" onClick={follow}>{name}</button>)}</>}
        </div>
      </>}
      {error && <small role="alert">{error}</small>}
    </div>
  }

  function Preview({ result, original, Markdown }) {
    const [source, setSource] = useOpen('source')
    const [sort, setSort] = useState(null)
    const [search, setSearch] = useState('')
    const rows = useMemo(() => result.rows && visibleRows(result.rows, search, sort, result.type), [result, search, sort])
    const { title, notice, before, after, body, receipt } = result
    const revision=result.type==='revision'
    const prose = (content, part) => content && <Markdown content={content} rowKey={original.props.rowKey + ':' + part}
      variant="document" className="text-sm" linkifyFilePaths renderImages={false}
      renderCodeBlock={original.props.renderCodeBlock}/>
    return <section className={'studio-result sr-' + result.type} aria-label={title}
      data-native-chat-quote-source={source ? undefined : original.props['data-native-chat-quote-source']}>
      {!source&&revision&&prose(before,'findings')}
      <ResultHeading result={result} rows={rows} filtered={!!search.trim()} streaming={original.props.streaming}
        source={source} setSource={setSource} messageId={original.props.visualMessageId}/>
      {source ? original : <>
        {notice && <p>{notice}</p>}
        {!revision&&prose(before, 'summary')}
        {revision||result.type==='summary'?prose(body,'summary'):body ? <Document title={title}>{prose(body, 'body')}</Document> :
          <ResultTable result={result} rows={rows} sort={sort} setSort={setSort} search={search} setSearch={setSearch}/>}
        {body && <FollowAnswer original={original} result={result}/>}
        {prose(after, 'notes')}
        {prose(receipt, 'receipt')}
      </>}
    </section>
  }

  function TeamGuide({ original }) {
    const [open, setOpen] = useOpen('team-guide')
    const [missed, setMissed] = useState(false)
    const steps = useId()
    function follow(event, id) {
      const unhandled = event.currentTarget.dispatchEvent(new CustomEvent('studio-guide-action', {
        bubbles: true, cancelable: true, detail: { id }
      }))
      setMissed(unhandled)
    }
    return <section className="studio-result sr-guide" aria-label="选择分工方式">
      <p>直接说你要做什么。只做一次，先看分工再确认。经常这样做，可以固定成员和职责。</p>
      <div className="sr-guide-start">
        <button type="button" data-guide-action="plan" onClick={event=>follow(event,'plan')}>
          <strong>帮我分工</strong><span>用自己的需求预览，确认后开始</span>
        </button>
        <button type="button" data-guide-action="crew" onClick={event=>follow(event,'crew')}>
          <strong>自定义团队</strong><span>新建或沿用已保存的分工</span>
        </button>
      </div>
      <button type="button" className="sr-action text-xs" aria-expanded={open}
        aria-controls={open ? steps : undefined} onClick={() => setOpen(!open)}>
        <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <path d={open ? 'M3 6l5 5 5-5' : 'M6 3l5 5-5 5'}/>
        </svg>
        {open ? '收起操作步骤' : '查看操作步骤和退出方法'}
      </button>
      {open && <div id={steps}>{original}</div>}
      {missed && <small role="alert">请先选中这段聊天，或展开上方步骤手动操作。</small>}
      <details className="sr-guide-examples">
        <summary className="sr-action text-xs">
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
            <path d="M6 3l5 5-5 5"/>
          </svg>
          试试草稿和周报示例
        </summary>
        <div className="sr-guide-choices">
        <button type="button" data-guide-action="review" onClick={event => follow(event, 'review')}>
          <strong>只复核这一次</strong>
          <span>先填示例，修改后发送</span>
        </button>
        <button type="button" data-guide-action="weekly" aria-haspopup="dialog" onClick={event => follow(event, 'weekly')}>
          <strong>每周按这个分工做</strong>
          <span>预览分工，手动发起</span>
        </button>
        </div>
      </details>
    </section>
  }

  function ResultPanel({ children, result, Markdown, scrollContext, disclosureContext }) {
    const scroll = useContext(scrollContext)
    const store = useContext(disclosureContext)
    return <Panel.Provider value={{id: children.props.rowKey, scroll, store}}>
      {result.type==='guide'?<TeamGuide original={children}/>:
        result.type==='opinion'?<Opinion result={result} original={children}/>:
        <Preview result={result} original={children} Markdown={Markdown}/>}
    </Panel.Provider>
  }

  function Reply({ children, findContext, ...props }) {
    const local = useContext(Mode)
    const { findActive } = useContext(findContext)
    const { content, visualMessageId, streaming, rowKey } = children.props
    const eligible = !!local && !!visualMessageId && !findActive && (!streaming || titles.test(content))
    const result = useMemo(() => {
      if(!eligible)return null
      if(!streaming&&typeof content==='string'&&content.length<1500&&teamGuides.has(content.trim()))return {type:'guide'}
      const answer=!streaming&&(teamAnswer(content)||revisionAnswer(content))
      if(answer)return answer.type==='opinion'&&local!=='minimal'?null:answer
      return parseResult(content)
    }, [content, eligible, streaming, local])
    // Orca renders a plain stop marker as paced Markdown, not a styled notice.
    if (local && !findActive && !streaming && localStopNotice(rowKey, content)) {
      return React.cloneElement(children, {content:'已请求停止。'})
    }
    const tool=eligible&&local==='minimal'&&!streaming&&toolPrompt(content)
    if(tool)return <RetryDraft key={visualMessageId} original={children} tool={tool}/>
    const interruption=eligible&&!streaming&&interruptionKind(content)
    if(interruption)return <RetryDraft key={visualMessageId} original={children} kind={interruption}/>
    if (!result && eligible && local === 'minimal' && !streaming)
      return <>{children}<FollowAnswer key={visualMessageId} original={children}/></>
    return result ? <ResultPanel {...props} result={result} key={visualMessageId}>{children}</ResultPanel> : children
  }
  shared = { Scope, useTurns, useDisclosure, useStepRecords, Reply, Plan }
  return shared
}
