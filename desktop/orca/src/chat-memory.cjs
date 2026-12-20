'use strict'
// A shared, temporary service supports adaptive and explicit per-chat use.
// A private UNIX socket gives already-open ACP sessions their short-lived
// connection details. Nothing is saved in chat history or model settings.
const fs=require('node:fs')
const net=require('node:net')
const {tmpdir}=require('node:os')
const {join}=require('node:path')
const {createHash}=require('node:crypto')
const {execFile,spawn}=require('node:child_process')
const {uuid}=require('./library.cjs')
const unavailable='无法开启省内存模式。请确认本机 Sushi 正在运行且模型已下载。'
const lost='本聊天的省内存服务已断开。请关闭后重新开启。'
const python='/usr/bin/python3'
const runtime=engine=>['-I','-B',join(engine,'studio_memory.py')]
const environment=()=>({PATH:'/usr/bin:/bin',LANG:'en_US.UTF-8'})
const validModel=model=>typeof model==='string'&&/^[\w.-]{1,81}\/[\w.-]{1,161}$/.test(model)

function checkInstalled(engine){
  return new Promise(resolve=>{
    execFile(python,[...runtime(engine),'--check'],{
      cwd:engine,env:environment(),timeout:9000,maxBuffer:2048
    },(error,text)=>{
      try{
        if(!error){
          const {model}=JSON.parse(text)
          if(validModel(model))return resolve(model)
        }
      }catch{}
      resolve(null)
    })
  })
}
function startInstalled(engine,automatic=false){
  return new Promise((resolve,reject)=>{
    const child=spawn(python,[...runtime(engine),automatic?'--automatic':'--run'],{
      cwd:engine,env:environment(),stdio:['pipe','pipe','ignore']
    })
    let text='',ended=false,ready=false,callback
    const timer=setTimeout(fail,24000)
    function stop(){child.stdin.end()}
    function fail(){
      clearTimeout(timer)
      stop()
      reject(Error(unavailable))
    }
    function closed(){
      if(ended)return
      ended=true
      if(!ready)fail()
      else callback?.()
    }
    child.once('error',closed)
    child.once('exit',closed)
    child.stdin.on('error',closed)
    child.stdout.setEncoding('utf8')
    child.stdout.on('data',chunk=>{
      if(ended||ready)return
      text+=chunk
      if(text.length>1024)return fail()
      if(!text.includes('\n'))return
      try{
        const {model,key,port,budget,hold}=JSON.parse(text)
        if(automatic&&['pressure','native'].includes(hold)){
          clearTimeout(timer);ready=true;stop();return resolve({hold})
        }
        if(!validModel(model)||typeof key!=='string'||!/^[0-9a-f]{64}$/.test(key)||
            !Number.isInteger(port)||port<1024||port>65535)return fail()
        clearTimeout(timer)
        ready=true
        text=''
        resolve({model,key,port,budget,stop,onExit(fn){callback=fn;if(ended)fn()}})
      }catch{fail()}
    })
  })
}


// Return only hardware totals and a route recommendation. This process never
// receives question text. Ineligible installations use the original transport.
function assessInstalled(engine){
  return new Promise(resolve=>{
    execFile(python,[...runtime(engine),'--assess'],{
      cwd:engine,env:environment(),timeout:4800,maxBuffer:2048
    },(error,text)=>{
      try{
        if(!error){
          const row=JSON.parse(text)
          const {model,ram,available,pressure,budget,route,loaded}=row
          if(validModel(model)&&['native','compact','pressure'].includes(route)&&
            [ram,available,pressure,budget].every(Number.isSafeInteger)&&ram>=1&&available>=0&&
            budget>=0&&budget<=24&&typeof loaded==='boolean')
            return resolve({model,ram,available,pressure,budget,route,loaded})
        }
      }catch{}
      resolve(null)
    })
  })
}
function isWarm(worker){
  return new Promise(resolve=>{
    const request=require('node:http').get({host:'127.0.0.1',port:worker.port,agent:false,path:'/v1/models',
      headers:{Authorization:'Bearer '+worker.key},timeout:950},response=>{
      let text=''
      response.on('data',chunk=>{if(text.length<262144)text+=chunk})
      response.on('error',()=>resolve(false))
      response.on('end',()=>{
        try{
          const rows=JSON.parse(text).data
          resolve(rows.length===1&&rows[0].id===worker.model&&rows[0].loaded===true)
        }catch{resolve(false)}
      })
    })
    request.once('error',()=>resolve(false))
    request.once('timeout',()=>{request.destroy();resolve(false)})
  })
}

function createChatMemory(engine,{check=checkInstalled,launch=startInstalled,assess=assessInstalled,warm=isWarm}={}){
  let dir,service,starting,disposed=false,server,opening,idle,recognition
  const channels=new Map(),choices=new Map(),connections=new Set()
  // Set up the private directory before the app starts any local ACP processes.
  delete process.env.STUDIO_MEMORY_DIR
  if(process.env.STUDIO_SUSHI_PORT===undefined&&process.platform==='darwin'){
    try{
      const folder=fs.mkdtempSync(join(tmpdir(),'oa-'))
      if(Buffer.byteLength(folder)+33<104){
        dir=folder
        process.env.STUDIO_MEMORY_DIR=dir
      }else fs.rmdirSync(folder)
    }catch{/* A missing private runtime directory must not block normal chat. */}
  }
  const idFor=ctx=>{
    if(!uuid.test(ctx?.id)||!ctx.base)throw Error('请先打开本机聊天。')
    return createHash('sha256').update(join(ctx.base,ctx.id).normalize('NFC')).digest('hex').slice(0,32)
  }
  function status(ctx){
    const id=idFor(ctx),entry=channels.get(id),choice=choices.get(id)
    const result={active:!!entry,model:entry?.model||null,failed:!!entry?.failed}
    if(!choice)return result
    return {...result,policy:entry?'compact':choice.policy,route:entry?'compact':choice.route,
      budget:entry?service?.budget:choice.budget,adapting:!!choice.preparing}
  }
  function transport(ctx){
    const id=idFor(ctx),entry=channels.get(id)
    if(!entry)return choices.get(id)?.policy==='auto'&&dir?{STUDIO_MEMORY_DIR:dir,STUDIO_MEMORY_SCOPE:id}:{}
    if(!service||entry.failed)throw Error(lost)
    return {STUDIO_SUSHI_PORT:String(service.port),STUDIO_SUSHI_SESSION:service.key}
  }
  const inUse=()=>[...channels.values()].some(c=>!c.failed)||[...choices.values()].some(c=>c.leases)
  function release(){
    if(!service||inUse())return
    const old=service
    service=null
    for(const item of choices.values())if(item.route==='compact'){item.route=undefined;item.budget=undefined}
    old.stop()
  }
  function retire(){
    clearTimeout(idle)
    if(!disposed&&!inUse()&&service){
      idle=setTimeout(release,145000)
      idle.unref?.()
    }
  }
  function disconnect(id){
    const entry=channels.get(id)
    if(!entry)return
    channels.delete(id)
    entry.socket.close()
    release()
  }
  async function ensure(automatic){
    if(disposed)throw Error(unavailable)
    if(service)return service
    if(!starting)starting=(async()=>{
      const worker=await launch(engine,automatic)
      if(worker.hold)return worker
      if(disposed){worker.stop();throw Error(unavailable)}
      service=worker
      worker.onExit(()=>{
        if(service!==worker)return
        service=null
        for(const entry of channels.values())entry.failed=true
        for(const entry of choices.values())if(entry.route==='compact')entry.route='failed'
      })
      if(service!==worker)throw Error(unavailable)
      return worker
    })().finally(()=>{starting=null})
    return starting
  }
  // A single private control socket for the lifetime of the app. A request
  // contains a registered scope digest and model id, never a path or prompt.
  // Keep the connection open as a lease, including during attachment consent.
  async function route(conn,packet){
    const {scope,model}=packet||{}
    const entry=choices.get(scope)
    if(!entry||Object.keys(packet).length!==2||model!=='auto'&&!validModel(model))
      throw Error(unavailable)
    if(entry.policy!=='auto'||channels.has(scope))return conn.end('{}\n')
    entry.preparing++
    try{
      const data=await assess(engine)
      if(disposed||conn.destroyed)return
      if(!data||model!=='auto'&&model!==data.model||data.route==='native'){
        entry.route='native';entry.budget=undefined
        return conn.end('{}\n')
      }
      // Re-evaluate on real work. A resident helper may itself account for
      // the missing free memory; never start a second copy of its weights.
      const existing=service
      const ready=existing&&existing.model===data.model&&(inUse()||await warm(existing))
      if(disposed||conn.destroyed)return
      if(data.route==='pressure'&&(!ready||data.pressure>=4)){
        entry.route='pressure';entry.budget=undefined
        if(!inUse()&&existing===service)release()
        return conn.end('{"hold":"pressure"}\n')
      }
      if(existing&&existing===service&&!ready&&!inUse()&&
          (existing.model!==data.model||existing.budget>data.budget||data.budget>=existing.budget+5))release()
      const worker=await ensure(true)
      if(disposed||conn.destroyed)return
      if(worker.hold==='native'){entry.route='native';return conn.end('{}\n')}
      if(worker.hold==='pressure'){entry.route='pressure';return conn.end('{"hold":"pressure"}\n')}
      if(!service||service!==worker||worker.model!==data.model)throw Error(unavailable)
      clearTimeout(idle)
      entry.leases++
      entry.route='compact'
      entry.budget=worker.budget
      conn.once('close',()=>{entry.leases--;retire()})
      conn.write(JSON.stringify({key:worker.key,port:worker.port})+'\n')
    }catch(e){
      entry.route='failed'
      throw e
    }finally{
      entry.preparing--
      retire()
    }
  }
  function watch(ctx){
    if(!dir||disposed)return
    const id=idFor(ctx)
    if(!choices.has(id))choices.set(id,{policy:'auto',leases:0,preparing:0})
    if(!opening)opening=new Promise(resolve=>{
      server=net.createServer(conn=>{
        connections.add(conn)
        conn.once('close',()=>connections.delete(conn))
        conn.on('error',()=>conn.destroy())
        conn.setTimeout(3600,()=>conn.destroy())
        let text=''
        function read(chunk){
          text+=chunk
          if(text.length>1024)return conn.destroy()
          if(!text.includes('\n'))return
          conn.off('data',read)
          conn.setTimeout(0)
          let packet
          try{packet=JSON.parse(text)}catch{}
          void route(conn,packet).catch(()=>{if(!conn.destroyed)conn.end('{"hold":"unavailable"}\n')})
        }
        conn.setEncoding('utf8')
        conn.on('data',read)
      })
      server.on('error',()=>resolve(false))
      server.listen(join(dir,'automatic'),()=>resolve(true))
    })
    return opening
  }
  async function action(ctx,data,valid){
    const id=idFor(ctx)
    if(!data||Object.keys(data).length!==1||!valid()||disposed)throw Error(unavailable)
    const {type}=data,choice=choices.get(id)
    if(type==='status')return status(ctx)
    if(type==='support'){
      // This catalog-only check is for the label. It cannot select the
      // transport. Each real request gets a separate fresh assessment.
      if(!choice||!dir)return null
      if(!recognition||Date.now()-recognition.at>30000)recognition={at:Date.now(),value:check(engine)}
      return await recognition.value
    }
    if(type==='check'){
      if(choice){
        const sample=await assess(engine)
        if(!valid()||disposed)throw Error(unavailable)
        return {...status(ctx),model:channels.get(id)?.model||sample?.model||null,sample}
      }
      if(channels.has(id))return status(ctx)
      const model=dir?await check(engine):null
      return {...status(ctx),model}
    }
    if(!dir||starting||ctx.planning||ctx.aside||choice?.preparing||choice?.leases)
      throw Error('等当前操作结束后再切换本机模型。')
    if(type==='stop'||choice&&['standard','auto'].includes(type)){
      disconnect(id)
      if(choice){
        choice.policy=type==='standard'?'standard':'auto'
        choice.route=undefined;choice.budget=undefined
        if(type==='standard'&&![...choices.values()].some(c=>c.route==='compact'))release()
      }
      return status(ctx)
    }
    if(type!=='start')throw Error(unavailable)
    if(channels.has(id))return status(ctx)
    let socket
    try{
      const worker=await ensure(false)
      if(!service||service!==worker||disposed||!valid())throw Error(unavailable)
      const entry={model:worker.model,failed:false}
      socket=net.createServer(conn=>{
        conn.on('error',()=>{})
        if(service!==worker||entry.failed||channels.get(id)!==entry)return conn.end('{}')
        conn.end(JSON.stringify({key:worker.key,port:worker.port}))
      })
      await new Promise((resolve,reject)=>{
        socket.once('error',()=>reject(Error(unavailable)))
        socket.listen(join(dir,id),resolve)
      })
      if(service!==worker||disposed||!valid())throw Error(unavailable)
      entry.socket=socket
      channels.set(id,entry)
      return status(ctx)
    }finally{
      if(socket&&!channels.has(id))socket.close()
      release()
    }
  }
  function dispose(){
    disposed=true
    clearTimeout(idle)
    for(const conn of connections)conn.destroy()
    server?.close()
    for(const id of channels.keys())disconnect(id)
    choices.clear()
    release()
    if(dir){
      if(process.env.STUDIO_MEMORY_DIR===dir)delete process.env.STUDIO_MEMORY_DIR
      try{fs.rmdirSync(dir)}catch{}
    }
  }
  return {status,transport,action,dispose,watch}
}
module.exports={createChatMemory}
