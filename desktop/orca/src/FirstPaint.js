// Desktop startup has multiple independent probes. Share only their signal.
// The host still drains these callbacks one per turn, including on timeout.
export function createFirstPaintQueue(app,isHidden,enqueue){
  const tasks=new Set()
  let pending=null
  function clearWindow(){
    if(!pending)return
    pending.off('ready-to-show',shown)
    pending.off('closed',closed)
    pending=null
  }
  function created(_,win){
    if(isHidden(win.webContents))return
    app.off('browser-window-created',created)
    pending=win
    win.once('ready-to-show',shown)
    win.once('closed',closed)
  }
  function closed(){
    clearWindow()
    if(tasks.size)app.on('browser-window-created',created)
  }
  function shown(){
    clearWindow()
    for(const finish of Array.from(tasks))finish()
  }
  return function defer(task,fallbackMs){
    const finish=()=>{
      if(!tasks.delete(finish))return
      clearTimeout(timer)
      if(!tasks.size){
        app.off('browser-window-created',created)
        clearWindow()
      }
      enqueue(task)
    }
    const timer=setTimeout(finish,fallbackMs)
    timer.unref?.()
    if(!tasks.size)app.on('browser-window-created',created)
    tasks.add(finish)
  }
}
