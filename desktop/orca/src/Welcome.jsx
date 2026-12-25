// Reopening the original wizard from Settings also resets its step counter.
// Remember just the object dispatched by that command, never the saved profile.
const manualRuns = new WeakSet()
export function manualSetup(state) {
  manualRuns.add(state)
  return state
}

function localHost(state) {
  return state.activeWorkspaceExecutionHostId === 'local' ||
    (state.activeWorkspaceExecutionHostId === null && !state.activeWorktreeId && !state.activeWorkspaceKey)
}

// The language and skip dialogs have their own focus scopes and keyboard handlers.
function cycleTab(event) {
  if (event.key !== 'Tab' || event.defaultPrevented || !event.currentTarget.contains(event.target)) return
  const items = event.currentTarget.querySelectorAll('button:enabled')
  const first = items[0], last = items[items.length - 1]
  if (!first || event.target !== (event.shiftKey ? first : last)) return
  event.preventDefault()
  const destination = event.shiftKey ? last : first
  destination.focus()
}

export function createWelcome(React, useStore, isMainWindow) {
  function useEntry(state, flow, locale) {
    const [custom, setCustom] = React.useState(false)
    const local = useStore(localHost)
    const eligible = local && typeof window !== 'undefined' && !!window.studio && isMainWindow() &&
      /^zh(?:$|-(?:CN|Hans)(?:-|$))/i.test(locale) &&
      state.closedAt === null && state.outcome === null && state.lastCompletedStep === -1 &&
      !state.checklist?.ranFirstAgent && !manualRuns.has(state) &&
      flow.stepIndex === 0 && flow.currentStep.id === 'agent_surface'
    return {
      active: eligible && !custom,
      back: eligible && custom,
      customize: () => setCustom(true),
      returnHome: () => setCustom(false)
    }
  }

  function Back({entry, disabled}) {
    return <button type="button" className="studio-welcome-back" disabled={disabled}
      onClick={entry.returnHome} autoFocus>
      <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none"
        stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M10 3 5 8l5 5"/>
      </svg>
      返回欢迎页
    </button>
  }

  function Page({flow, entry, icon, language, modifier, blocked}) {
    const busy = Boolean(flow.busyLabel)
    const terminal = flow.agentSurface === 'terminal'
    const start = React.useRef(null)
    const panel = React.useRef(null)
    React.useLayoutEffect(() => {
      const button = start.current
      if (!busy && !blocked && button && !panel.current?.contains(document.activeElement)) {
        button.focus({preventScroll:true})
      }
    }, [busy, blocked])
    return <div ref={panel} className="studio-welcome scrollbar-sleek" onKeyDown={blocked ? undefined : cycleTab}>
      <div className="studio-welcome-language">{language}</div>
      <div className="folio-welcome-copy">
      <img src={icon} alt="" width="96" height="96" draggable={false}/>
      <h1>欢迎使用本地助手</h1>
      <p>{terminal
        ? '已选择终端。你可以在自定义设置里改回聊天界面。'
        : <>想做什么，直接说。简单问题直接答。<br/>复杂任务先看分工，确认后才开始。</>}</p>
      <div className="studio-welcome-actions">
        <button type="button" ref={start} className="studio-welcome-start" disabled={busy || blocked}
          aria-busy={busy} aria-keyshortcuts={modifier === 'Ctrl' ? 'Control+Enter' : 'Meta+Enter'}
          onClick={() => void flow.setUpLater()}>
          <span aria-live="polite">{busy ? '正在准备…' : terminal ? '使用终端' : '进入任务首页'}</span>
          <kbd aria-hidden="true">{modifier}<svg width="14" height="14" viewBox="0 0 16 16" fill="none"
            stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M13.5 3v5a2 2 0 0 1-2 2h-9m3-3-3 3 3 3"/>
          </svg></kbd>
        </button>
        <button type="button" className="studio-welcome-custom" disabled={busy || blocked}
          onClick={entry.customize}>自定义设置</button>
      </div>
      </div>
      {!terminal&&<section className="folio-welcome-preview" aria-label="分工示例">
        <strong>比如，你可以这样说</strong>
        <p>“想给家人办一场小型音乐会。帮我排流程、列器材清单，再写一封邀请函。”</p>
        <span>先给你一份能修改的分工</span>
        <ol>
          <li><i>1</i>排好演出顺序和时长</li>
          <li><i>2</i>按节目整理所需器材</li>
          <li><i>3</i>起草邀请函，汇总三项成果</li>
        </ol>
        <small>预览不需要加载模型。由你确认何时开始。</small>
      </section>}
    </div>
  }
  return {useEntry, Page, Back}
}
