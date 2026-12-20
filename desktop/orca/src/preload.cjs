;(() => {
  const {contextBridge, ipcRenderer} = require('electron')
  if(!process.isMainFrame||!location.pathname.endsWith('/out/renderer/index.html'))return
  contextBridge.exposeInMainWorld('studio',{
    chat:(token,action,data)=>ipcRenderer.invoke('studio:chat',token,action,data),
    subscribe(listener){
      const relay=(_event,token,packet)=>listener(token,packet)
      ipcRenderer.on('studio:event',relay)
      return ()=>ipcRenderer.removeListener('studio:event',relay)
    }
  })
})()
