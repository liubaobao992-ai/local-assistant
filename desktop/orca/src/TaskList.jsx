import {groups,typeNames} from './TaskBoard.js'
import {syncUiThemeDom,createThemeWidgets} from './Theme.jsx'

export function createTaskList(React,{Icon,Brand,timeLabel,useStore}){
  const {useRef,useEffect,useLayoutEffect}=React
  const ThemeQuickButton=useStore?createThemeWidgets(React,useStore).ThemeQuickButton:null
  function Pick({label,icon,value,onChange,items}){
    const current=items.find(x=>x.id===value)?.name||label
    return <label className="tb-picker" data-filtered={!!value||undefined} title={current}>
      <Icon name={icon}/><span>{current}</span><Icon name="down"/>
      <select aria-label={label} value={value} onChange={e=>onChange(e.target.value)}>
        <option value="">{label}</option>
        {items.map(p=><option key={p.id} value={p.id}>{p.name}
          {items.some(i=>i.id!==p.id&&i.name===p.name)&&p.path?' · '+p.path:''}</option>)}
      </select>
    </label>
  }

  function Header({fullScreen,mode,query,patch,search,go,create,busy,canReturn,onReturn}){
    const nav=[['tasks','list','所有任务'],['history','message','对话历史'],['project','folder','项目'],['automations','bolt','自动化']]
    const more=useRef(null)
    useLayoutEffect(()=>{syncUiThemeDom()},[])
    useEffect(()=>{
      const close=e=>{if(more.current&&!more.current.contains(e.target))more.current.open=false}
      document.addEventListener('pointerdown',close)
      return ()=>document.removeEventListener('pointerdown',close)
    },[])
    const links=nav.map(([key,name,title])=><button key={key} data-tab={key} aria-current={mode===key?'page':undefined}
      disabled={busy} onClick={()=>{if(more.current)more.current.open=false;go(key)}}><Icon name={name}/>{title}</button>)
    return <header className="tb-header" data-full={fullScreen||undefined}>
      <div className="tb-brand"><Brand/><span>本地助手</span></div>
      <nav aria-label="主导航">{links}</nav>
      <details className="tb-more" ref={more}>
        <summary aria-label="展开导航"><Icon name="more"/><span>{mode==='tasks'?'所有任务':'对话历史'}</span></summary>
        <nav aria-label="紧凑导航">{links}</nav>
      </details>
      <label className="tb-search">
        <Icon name="find"/>
        <input ref={search} value={query} aria-label={mode==='tasks'?'搜索任务或项目':'搜索对话或项目'} placeholder={mode==='tasks'?'搜索任务或项目':'搜索对话或项目'}
          onChange={e=>patch({query:e.target.value})}/>
        {query?<button aria-label="清空搜索" onClick={()=>{patch({query:''});search.current?.focus()}}><Icon name="close"/></button>:<kbd>⌘ K</kbd>}
      </label>
      {canReturn&&<button className="tb-back-session" data-return-chat="" disabled={busy} onClick={onReturn} title="返回当前对话 ⇧⌘0" aria-label="返回当前对话">
        <Icon name="previous"/><span>返回对话</span></button>}
      <button className="tb-create" data-create="" disabled={busy} onClick={create} aria-label="新建任务">
        <Icon name="plus"/><span>新建任务</span></button>
      {ThemeQuickButton&&<ThemeQuickButton className="tb-head-theme" compact placement="bottom"/>}
      <button className="tb-gear" title="设置" aria-label="设置" disabled={busy} onClick={()=>go('settings')}><Icon name="gear"/></button>
    </header>
  }

  function Entry({row,selected,select,onKeyDown}){
    const team=row.type==='team',auto=row.type==='automation'
    const stamp=row.updatedAt?timeLabel(row.updatedAt):''
    const meta=row.project.name+' · '+stamp
    return <button className="tb-row" data-row={row.key} aria-pressed={selected} tabIndex={selected?0:-1}
      title={[row.title,row.project.name,row.progress,stamp].join(' · ')}
      aria-label={[row.title,row.project.name,row.progress,stamp].join('，')}
      onClick={()=>select(row.key)} onKeyDown={onKeyDown}>
      <span className="tb-name"><Icon name={row.icon}/><span>
        <strong>{row.title}</strong><small>{meta}</small></span></span>
      <span className="tb-project" title={row.project.path}><Icon name="folder" data-folder={row.project.tone}/>
        <span>{row.project.name}</span></span>
      <span className="tb-progress" data-alert={row.group==='attention'&&row.progress!=='待办未完成'||undefined}>
        {(team||auto)&&<span className="tb-kind"><Icon name={team?'workflow':'bolt'}/>{typeNames[row.type]}<i/></span>}
        <span>{row.progress}</span>
      </span>
      <time title={row.updatedAt?new Date(row.updatedAt).toLocaleString('zh-CN'):''}>{stamp}</time>
    </button>
  }
  function Warning({feed,refresh}){
    if(!feed.errors.length&&!feed.failed&&!feed.autoError)return null
    const errors=feed.errors.map(p=>p.name+(feed.last.get(p.id)?'（上次成功 '+timeLabel(feed.last.get(p.id))+'）':''))
    if(feed.autoError)errors.push('自动化')
    return <div className="tb-warning" role="status"><Icon name="alert"/>
      <span title={errors.join('、')}>{feed.failed?'暂时无法读取任务':'部分记录不可用 · '+errors.join('、')}</span>
      <button onClick={refresh}><Icon name="refresh"/>重试</button></div>
  }
  function List({feed,mode,options,patch,grouped,total,selected,select,onKeyDown,refresh,create,scroll,collapsed,
    toggle,limit,more,error}){
    const {query,workspace,type,ascending}=options
    const history=mode==='history'
    const filtered=!!(query||workspace||type)
    const clear=()=>patch({query:'',type:'',workspace:''})
    const issue=feed.errors.length||feed.failed||feed.autoError
    const projects=feed.projects
    return <section className="tb-list" aria-label={history?'对话历史':'所有任务'}>
      <div className="tb-tools">
        <h1>{history?'对话历史':'所有任务'}</h1>
        <span className="tb-total">{feed.loading?'':(issue?'已载入 ':'')+total+(history?' 段':' 项')}</span>
        <div className="tb-push"/>
        <Pick label="全部项目" icon="folder" value={workspace} onChange={workspace=>patch({workspace})} items={projects}/>
        {!history&&<Pick label="筛选" icon="filter" value={type} onChange={type=>patch({type})}
          items={Object.entries(typeNames).filter(([key])=>key!=='history').map(([id,name])=>({id,name}))}/>}
      </div>
      <Warning feed={feed} refresh={refresh}/>
      {error&&<div className="tb-warning" role="alert"><Icon name="alert"/>{error}</div>}
      <div className="tb-labels" aria-label="列表列名">
        <span>{history?'对话标题':'任务名称'}</span><span>所属项目</span><span>{history?'操作':'当前进展'}</span>
        <button aria-label={ascending?'按更新时间从新到旧':'按更新时间从旧到新'} onClick={()=>patch({ascending:!ascending})}>
          更新时间<Icon name="sort" data-up={ascending||undefined}/></button>
      </div>
      <div className="tb-scroll scrollbar-sleek" ref={scroll} aria-busy={feed.loading}>
        {grouped.map(({key,rows})=>{
          const [label,icon]=groups[key]
          const closed=collapsed.includes(key)
          const paged=key==='done'||key==='history'
          return <section key={key} className="tb-group" aria-label={label}>
            <button className="tb-section" aria-expanded={!closed} onClick={()=>toggle(key)}>
              <Icon name="down"/><Icon name={icon} data-tone={key}/>{label}<small>{rows.length}</small>
            </button>
            {!closed&&<>
              {(paged?rows.slice(0,limit):rows).map(row=><Entry key={row.key} row={row} selected={row.key===selected}
                 select={select} onKeyDown={onKeyDown}/>)}
              {paged&&rows.length>limit&&<button className="tb-more-rows" onClick={more}>
                加载更多{key==='done'?'已完成的任务':'对话'} · 还剩 {rows.length-limit} 项<Icon name="down"/></button>}
            </>}
          </section>
        })}
        {!total&&<div className="tb-empty" role="status">
          <Icon name={feed.loading?'loader':filtered?'find':history?'message':'list'}/>
          <h2>{feed.loading?'正在同步项目…':filtered?'没有匹配的记录':issue?'可用项目中暂无记录':history?'还没有对话':'还没有任务'}</h2>
          {!feed.loading&&(filtered?<button className="tb-secondary" data-clear-filter="" onClick={clear}>清除筛选</button>:<>
            <p>{history?'开始对话后，可以在这里查找原文。':'开始一项任务，就能在这里查看进度和待确认的操作。'}</p>
            <button className="tb-primary" onClick={create}><Icon name="plus"/>新建任务</button>
          </>)}
        </div>}
      </div>
      <footer className="tb-footer">
        <button title="刷新任务与对话" aria-label="刷新任务与对话" onClick={refresh}>
          <Icon name="refresh"/><span>{feed.updated?'更新于 '+timeLabel(feed.updated):'刷新'}</span>
        </button>
        {filtered&&<button className="tb-clear" onClick={clear}>清除筛选</button>}
        <span className="tb-push"/><span>{feed.healthy.length} 个项目 · {total}{history?' 段对话':' 项任务'}</span>
      </footer>
    </section>
  }
  return {Header,List}
}
