// Common settings use the host's own preferences. Keep the complete settings
// view, the importer and the diagnostics as the single source for those actions.
import {createThemeWidgets} from './Theme.jsx'

const tabs=[
  ['display','外观','project'],['chat','本次对话','collab'],
  ['access','通知与权限','settings'],['data','数据与关于','library']
]
const accessLinks=[
  ['notifications','桌面通知','任务完成或需要你确认时，选择怎样提醒。'],
  ['shortcuts','键盘快捷键','查看组合键，修改常用操作的按键。'],
  ['developer-permissions','macOS 权限','查看本机工具需要的系统权限，按需授权。'],
  ['privacy','隐私与遥测','管理诊断报告和使用情况数据。']
]

export function createPreferences(React,useStore,Maintenance,Icon){
  const {useLayoutEffect,useState,useRef}=React
  const {ThemePanel}=createThemeWidgets(React,useStore)
  return function Preferences({close,advanced,loadDraft,openLocal,model,mode,canRoute,locked}){
    const id=React.useId()
    const [section,select]=useState('display')
    const [narrow,setNarrow]=useState(false)
    const profileLinks=[
      ['teams','模型与权限',model||'查看本机服务和可用模型。'],
      ['routing','回答方式与分工',canRoute?mode==='direct'?'直接回答。也可以手动要求分工。':'自动判断。先看建议，确认后才协作。':
        locked?'确认或取消当前分工后可以更改。':'普通单聊可设置自动判断和复用分工。',!canRoute],
      ['behavior','回复偏好','设置本次对话的指令、回复长度和验收命令。'],
      ['memory','对话记忆','保存希望助手记住的约定和偏好。']
    ]
    function move(e,index){
      const keys=narrow?['ArrowLeft','ArrowRight']:['ArrowUp','ArrowDown']
      const next=e.key==='Home'?0:e.key==='End'?tabs.length-1:
        e.key===keys[0]?(index+tabs.length-1)%tabs.length:e.key===keys[1]?(index+1)%tabs.length:null
      if(next===null||e.altKey||e.metaKey||e.ctrlKey||e.nativeEvent.isComposing)return
      e.preventDefault()
      e.stopPropagation()
      select(tabs[next][0])
      e.currentTarget.parentElement.children[next].focus()
    }
    function link([key,title,caption,disabled],go){
      return <button key={key} data-setting={key} disabled={disabled} className="folio-setting-link"
        onClick={()=>go(key)} type="button">
        <span>{title}<small>{caption}</small></span><Icon name="next"/>
      </button>
    }
    const dialog=useRef(null)
    const [pending,setPending]=useState(false)
    const [problem,setProblem]=useState('')
    const settings=useStore(state=>state.settings)
    useLayoutEffect(()=>{
      const el=dialog.current
      el.showModal()
      el.querySelector('[role=tab][aria-selected=true]')?.focus({preventScroll:true})
      const query=window.matchMedia('(max-width: 714px)')
      const update=()=>setNarrow(query.matches)
      update()
      query.addEventListener('change',update)
      return ()=>{query.removeEventListener('change',update);el.close()}
    },[])
    const appearance=settings?.nativeChatAppearance||{}
    const persist=async delta=>{
      const state=useStore.getState()
      if(!state.settings||!state.updateSettingsOrThrow)throw Error('设置尚未加载。')
      await state.updateSettingsOrThrow(delta)
    }
    async function save(change){
      if(pending)return
      setPending(true);setProblem('')
      try{await persist(change)}catch{setProblem('没有保存这项更改，请重试。')}
      finally{setPending(false)}
    }
    const adjust=(key,value)=>save({nativeChatAppearance:{...useStore.getState().settings?.nativeChatAppearance,[key]:value}})
    const font=appearance.fontSize||13
    const hostScope={target:{kind:'local'},available:true}
    const panel=name=>({role:'tabpanel',hidden:section!==name,id:id+'-'+name,'aria-labelledby':id+'-tab-'+name})
    return <dialog className="studio-preferences" ref={dialog} aria-labelledby="studio-settings-title"
      onCancel={e=>{e.preventDefault();close()}}
      onPointerDown={e=>{
        if(e.target!==dialog.current)return
        const b=e.currentTarget.getBoundingClientRect()
        if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)close()
      }}>
      <div className="studio-settings-heading">
        <span className="studio-settings-mark" aria-hidden="true"><Icon name="settings"/></span>
        <h2 id="studio-settings-title">系统设置</h2>
        <button type="button" aria-label="关闭系统设置" onClick={close}>
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M6 18 18 6"/></svg>
        </button>
      </div>
      <div className="folio-pref-body">
        <div className="folio-pref-tabs" role="tablist" aria-label="设置分类" aria-orientation={narrow?'horizontal':'vertical'}>
          {tabs.map(([key,title,icon],i)=><button key={key} type="button" role="tab"
            id={id+'-tab-'+key} aria-controls={id+'-'+key} aria-selected={section===key} tabIndex={section===key?0:-1}
            onClick={()=>select(key)} onKeyDown={e=>move(e,i)}><Icon name={icon}/>{title}</button>)}
        </div>
        <div className="studio-settings-content scrollbar-sleek" {...panel('display')}>
          <ThemePanel mode={settings?.theme||'system'} onMode={value=>save({theme:value})} disabled={!settings||pending}/>
          <fieldset disabled={!settings||pending}>
            <legend>阅读与布局</legend>
            <label className="studio-pref">应用主题
              <select value={settings?.theme||'system'} onChange={e=>save({theme:e.target.value})}>
                <option value="system">跟随系统</option><option value="light">浅色</option><option value="dark">深色</option>
              </select>
            </label>
            <label className="studio-pref"><span>聊天字号{appearance.matchTerminalInterface&&<small>当前跟随终端外观</small>}</span>
              <select value={font} disabled={!!appearance.matchTerminalInterface} onChange={e=>adjust('fontSize',Number(e.target.value))}>
                {Array.from({length:17},(_,n)=>n+12).map(n=><option key={n} value={n}>{n}{n===13?' · 默认':n===15?' · 舒适':n===18?' · 大字':''}</option>)}
              </select>
            </label>
            <label className="studio-pref">对话宽度
              <select value={appearance.width||'comfortable'} onChange={e=>adjust('width',e.target.value)}>
                <option value="comfortable">标准</option><option value="wide">加宽</option><option value="full">填满窗口</option>
              </select>
            </label>
          </fieldset>
          {problem&&<p role="alert">{problem}</p>}
          <Maintenance settings={settings} updateSettings={persist} hostScope={hostScope} part="display"/>
          {link(['appearance','更多外观设置','界面语言、字体和窗口样式。'],advanced)}
        </div>
        <div className="studio-settings-content scrollbar-sleek" {...panel('chat')}>
          <h3>仅对当前聊天生效</h3>
          {profileLinks.map(row=>link(row,openLocal))}
        </div>
        <div className="studio-settings-content scrollbar-sleek" {...panel('access')}>
          <h3>系统提醒与隐私</h3>
          {accessLinks.map(row=>link(row,advanced))}
        </div>
        <div className="studio-settings-content scrollbar-sleek" {...panel('data')}>
          <Maintenance settings={settings} updateSettings={persist} hostScope={hostScope} part="data" loadDraft={loadDraft}/>
        </div>
      </div>
      <div className="studio-settings-footer">
        <button type="button" onClick={()=>advanced()}>完整设置…</button>
        <button type="button" className="studio-done" onClick={close}>完成</button>
      </div>
    </dialog>
  }
}
