'use strict'
const { join, basename } = require('node:path')
const { networkInterfaces } = require('node:os')
const { spawn, execFile } = require('node:child_process')
const { createInterface } = require('node:readline')
const { readFileSync, unlinkSync } = require('node:fs')
const { uuid,read:readFile,save } = require('./library.cjs')

function localAddresses() {
  return Object.entries(networkInterfaces()).flatMap(([name,list]) =>
    /^en\d+$/.test(name) ? list.filter(e=>e.family==='IPv4' && !e.internal &&
      /^(?:10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(e.address)).map(e=>e.address) : [])
}
function deviceCount(dir) {
  try {
    const items=JSON.parse(readFileSync(join(dir,'devices.json'),'utf8'))
    return Array.isArray(items) ? items.length : null
  } catch(e) { return e.code==='ENOENT' ? 0 : null }
}
function revokeOffline(dir) {
  try { unlinkSync(join(dir,'devices.json')) }
  catch(e) {if(e.code!=='ENOENT') throw Error('撤销失败，请检查目录权限。')}
}
function png(engine,link,done) {
  const child=execFile(join(engine,'studio-qr'),[],{encoding:'buffer',timeout:6000},(err,result)=>{
    done(err ? null : 'data:image/png;base64,'+result.toString('base64'))
  })
  child.stdin.on('error',()=>{})
  child.stdin.end(link)
}

function conversation(thread,rows,running) {
  const messages=[]
  for (const row of rows.slice(-24)) {
    if(row.q) messages.push({kind:'user',speaker:'我',text:row.q})
    if(row.replies?.length) {
      for(const r of row.replies) messages.push({kind:r.summary?'summary':'reply',speaker:r.name,text:r.text})
    } else messages.push({kind:'answer',speaker:'本地助手',text:row.a})
  }
  if(running) messages.push({kind:'user',speaker:'我',text:running.prompt})
  return {id:thread,title:(rows[0]?.title || rows[0]?.q || '本地助手').slice(0,70),messages}
}

// The desktop owns the thread, local provider, directory and permission mode.
// Companion requests cannot switch them, launch a tool or approve a Mac action.
function serveShared({thread,model,root,read,busy,start,stop,receipts}) {
  let current=null,problem=null
  const prior=new Set(receipts?readFile(receipts,[]):[])
  return {
    begin(id,prompt,remote) {problem=null;current={id,prompt,remote}},
    finish(id,failure) {
      if(current?.id!==id)return
      current=null
      if(failure==='failed'||failure==='stopped'){
        const last=read().filter(r=>r.thread===thread).at(-1)
        problem={state:failure,q:last?.q,a:last?.a,notice:failure==='stopped'?'已停止设备请求':'Mac 未确认完整答复，请在 Mac 核对这段聊天。'}
      }
    },
    cancelRemote(){if(current?.remote) stop(current.id)},
    reply(method,path,body) {
      const rows=read().filter(r=>r.thread===thread)
      const data=conversation(thread,rows,current)
      const ok=[200,{ok:true,chat:thread}]
      const notFound=[404,{error:'此会话未共享。'}]
      if (method==='GET') {
        if (path==='/v1/state') {
          const last=rows.at(-1)
          if(problem&&(problem.q!==last?.q||problem.a!==last?.a))problem=null
          return [200,{model,connected:!!model,canFocus:false,selected:thread,
            running:current?thread:null,defaultAgentAvailable:false,recipients:[],
            usage:{input:0,output:0,calls:0,measurable:false},approvals:[],
            chats:[{id:thread,title:data.title,kind:last?.mode||'direct',project:basename(root),
              state:current?'working':problem?.state||(last?'complete':'idle'),turn:current?.id,canSend:!!model&&!current&&!busy(),
              activity:problem?.notice,summary:(current?.prompt||problem?.notice||last?.a||'').slice(0,144)}]}]
        }
        if (path.toLowerCase()==='/v1/chats/'+thread.toLowerCase()) return [200,data]
        return notFound
      }
      if (method!=='POST' || typeof body?.chat!=='string' || body.chat.toLowerCase()!==thread.toLowerCase()) return notFound
      if (path==='/v1/stop') {
        if (!current?.remote || current.id!==body.turn) return [409,{error:'请求已过期，或需在 Mac 上停止。'}]
        stop(current.id)
        return ok
      }
      if (path!=='/v1/message') return [403,{error:'此操作需在 Mac 上确认。'}]
      if (typeof body.requestID!=='string' || !uuid.test(body.requestID) || body.recipient || body.newSession ||
          typeof body.text!=='string' || !body.text.trim() || body.text.length>16000)
        return [400,{error:'请在已共享的对话内发送文字。'}]
      const key=body.requestID.toLowerCase()
      if (prior.has(key) || rows.some(r=>r.remoteID===key)) return ok
      if (!model || current || busy()) return [409,{error:'请等待 Mac 就绪后重试。'}]
      // Reserve before dispatch. A dropped connection never resubmits a possibly sent turn.
      if(receipts)save(receipts,[...prior,key].slice(-4096))
      prior.add(key)
      start(body.text.trim(),key)
      return ok
    }
  }
}

function createHub({engine,dir,notify,shared,loopback=false,onClose}) {
  const env={HOME:process.env.HOME,LANG:'en_US.UTF-8',PATH:'/usr/bin:/bin'}
  if (loopback) env.LOCAL_AGENT_REMOTE_LOOPBACK='1'
  const addresses=loopback ? ['127.0.0.1'] : localAddresses()
  if(!addresses.length) throw Error('没有可用的局域网地址，请连接 Wi-Fi 或以太网后重试。')
  const worker=spawn('/usr/bin/python3',['-I','-B','-u',join(engine,'remote_server.py'),dir],{
    env,stdio:['pipe','pipe','ignore']
  })
  let closed=false,epoch=0,code=null,port,pin,revoking=false,revision=0
  let status={phase:'starting',count:deviceCount(dir),addresses,address:addresses[0]}
  const publish=fields=>{status={...status,...fields};notify(status)}
  function send(data){if(!closed) worker.stdin.write(JSON.stringify(data)+'\n')}
  function clear(){code=null;revision++;delete status.qr;delete status.expiry}
  function finish(problem) {
    if(closed) return
    closed=true
    shared.cancelRemote()
    clear()
    status={phase:'off',count:deviceCount(dir),problem}
    onClose()
    notify(status)
  }
  function image(address) {
    if(!code || !addresses.includes(address)) return
    const rev=++revision
    publish({address,qr:null,problem:''})
    const link='localagent://pair?'+new URLSearchParams({host:address,port:String(port),pin,code})
    png(engine,link,result=>{
      if(!closed && rev===revision && code) publish({qr:result,problem:result?'':'无法生成二维码，请刷新配对码。'})
    })
  }
  const fail='无法启动共享。请先检查是否有其他程序正在使用端口 8766。'
  worker.on('error',()=>finish(fail))
  worker.stdin.on('error',()=>finish(fail))
  worker.on('close',()=>finish(status.phase==='stopping'?'':fail))
  createInterface({input:worker.stdout,crlfDelay:Infinity}).on('line',line=>{
    if(closed || status.phase==='stopping') return
    let packet
    try {packet=JSON.parse(line)} catch {return}
    if (packet.kind==='request') {
      let response=[403,{error:'共享已关闭或请求已过期。'}]
      if (status.phase==='on' && !revoking && epoch===packet.epoch && packet.deadline>Date.now()/1000) {
        try {response=shared.reply(packet.method,packet.path,packet.body)}
        catch {response=[409,{error:'Mac 无法处理请求，请在 Mac 检查会话。'}]}
      }
      send({op:'response',id:packet.id,status:response[0],body:response[1]})
    } else if(packet.kind==='revoked') {
      clear()
      revoking=false
      epoch=packet.epoch
      publish({count:0,revoking:false,notice:'已撤销这段会话的全部设备授权。'})
    } else if(packet.kind==='pairing' && !revoking) {
      port=packet.port||port
      pin=packet.pin||pin
      code=packet.code
      status={...status,phase:'on',count:packet.devices,notice:'',expiry:Date.now()+300000}
      image(status.address)
    } else if(['expired','paired'].includes(packet.kind) && !revoking) {
      clear()
      publish({count:packet.devices??status.count,notice:packet.kind==='paired'?'设备已配对。':'二维码已过期。'})
    }
  })
  const hub={
    shared,
    get status(){return status},
    command(action,address) {
      if(status.phase!=='on' || revoking || closed) throw Error('共享状态已变化，请重试。')
      if(action==='refresh'){clear();publish({notice:'正在更新配对码…'});send({op:'pair'})}
      else if(action==='address') image(address)
      else if(action==='revoke'){
        clear()
        revoking=true
        shared.cancelRemote()
        publish({revoking:true,notice:'正在撤销授权…'})
        send({op:'revoke'})
      } else throw Error('设备操作无效。')
    },
    stop(){
      if(closed || status.phase==='stopping') return
      shared.cancelRemote()
      clear()
      publish({phase:'stopping'})
      send({op:'stop'})
      worker.stdin.end()
      setTimeout(()=>{if(!closed)worker.kill('SIGTERM')},2000).unref()
    }
  }
  return hub
}

module.exports={createHub,serveShared,deviceCount,revokeOffline}
