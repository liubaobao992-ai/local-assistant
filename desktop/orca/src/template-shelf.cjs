'use strict'
// Local, opt-in reuse. The shelf contains only authored templates and pins.
// Rendered form values, task history and attachment handles are never persisted here.
const fs = require('node:fs')
const { join } = require('node:path')
const { randomUUID, createHash } = require('node:crypto')
const { uuid } = require('./library.cjs')

const limit = 60
const builtins = new Set(['polish','minutes','weekly','sheet','compare','explain','travel','message','study','brief'])
const unreadable = '常用模板无法读取，已保留原文件。其他对话功能可以继续使用。'
const changed = '常用模板已在别处更新，请刷新后再试。'
const normalize = s => s.normalize('NFKC').toLocaleLowerCase('zh-CN').replace(/\s+/gu,' ')
const ownerOnly = st => (!process.getuid || st.uid === process.getuid())

function clean(data) {
  if (typeof data?.title !== 'string' || typeof data?.body !== 'string') throw Error('请填写模板名称和内容。')
  const title=data.title.trim(),body=data.body.trim()
  if (!title || title.length>40 || /[\p{Cc}\p{Bidi_Control}]/u.test(title))
    throw Error('请输入不超过 40 个字符的单行名称。')
  if (!body || body.length>6000 || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\p{Bidi_Control}]/u.test(body))
    throw Error('模板正文需要 1 到 6,000 个字符，请去除隐藏控制符。')
  if (/\]\(\s*(?:orca-(?:image|paste)|bot(?:-chat)?):/iu.test(body))
    throw Error('请去掉附件和助手引用，只保存文字。')
  const slots=new Set()
  const rest=body.replace(/\{\{([^{}\r\n]{1,40})\}\}/gu,(_,value)=>{
    if(!value.trim()||/[\p{Cc}\p{Bidi_Control}]/u.test(value))throw Error('请填写有效的填空名称。')
    slots.add(value.trim())
    return ''
  })
  if(rest.includes('{{')||rest.includes('}}')||slots.size>8)
    throw Error('请使用 {{字段名}}，最多 8 个填空，名称不超过 40 个字符。')
  const format=data.format??'chat'
  if(!['chat','sheet','document','minutes','compare'].includes(format)) throw Error('请选择模板的输出方式。')
  return {title,body,format}
}

function read(ctx) {
  const profile=createHash('sha256').update(ctx.profile).digest('hex')
  if (ctx.base!==join(ctx.home,'LocalAssistant',profile)) throw Error(unreadable)
  const file=join(ctx.base,'templates.json')
  const empty={version:1,profile,revision:0,items:[],pinned:[]}
  try {
    for (const dir of [join(ctx.home,'LocalAssistant'),ctx.base]) {
      const info=fs.lstatSync(dir)
      if (!info.isDirectory() || !ownerOnly(info)) throw Error()
    }
    const fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK)
    let data
    try {
      const stat=fs.fstatSync(fd)
      if (!stat.isFile() || !ownerOnly(stat) || (stat.mode&0o077) || stat.nlink!==1 || stat.size>3*1024*1024) throw Error()
      data=JSON.parse(fs.readFileSync(fd,'utf8'))
    } finally {fs.closeSync(fd)}
    if (data?.version!==1 || data.profile!==profile || !Number.isSafeInteger(data.revision) ||
        data.revision<0 || data.revision>=Number.MAX_SAFE_INTEGER-1 ||
        !Array.isArray(data.items) || data.items.length>limit || !Array.isArray(data.pinned) ||
        data.pinned.length>12 || new Set(data.pinned).size!==data.pinned.length) throw Error()
    const ids=new Set(),names=new Set()
    const items=data.items.map(item=>{
      const {title,body,format}=clean(item)
      if (typeof item.id!=='string'|| !uuid.test(item.id) || ids.has(item.id) ||
          names.has(normalize(title)) || !Number.isSafeInteger(item.updatedAt)) throw Error()
      ids.add(item.id);names.add(normalize(title))
      return {id:item.id,title,body,format,updatedAt:item.updatedAt}
    })
    if (data.pinned.some(id=>!ids.has(id)&&!builtins.has(id))) throw Error()
    return {file,doc:{...empty,revision:data.revision,pinned:data.pinned,items}}
  } catch (e) {
    if (e.code==='ENOENT') return {file,doc:empty}
    throw Error(unreadable)
  }
}

function store(file,doc) {
  const tmp=file+'.'+randomUUID()+'.tmp'
  let created=false
  try {
    const fd=fs.openSync(tmp,'wx',0o600)
    created=true
    try {fs.writeFileSync(fd,JSON.stringify(doc),'utf8');fs.fsyncSync(fd)}
    finally {fs.closeSync(fd)}
    fs.renameSync(tmp,file)
  } catch {
    if (created) try {fs.unlinkSync(tmp)} catch {}
    throw Error('没有保存更改，请检查可用磁盘空间和访问权限。')
  }
}

function templates(ctx,data) {
  const {file,doc}=read(ctx)
  const snapshot=()=>({revision:doc.revision,items:doc.items,pinned:doc.pinned})
  if (data?.type==='list') return snapshot()
  if (data?.type==='overview'){
    const pinned=doc.pinned.slice(0,2)
    return {revision:doc.revision,pinned,items:doc.items.filter(t=>pinned.includes(t.id))
      .map(({id,title,format})=>({id,title,format}))}
  }
  if (!data || data.revision!==doc.revision) throw Error(changed)
  const {id}=data
  const index=doc.items.findIndex(item=>item.id===id)
  if (data.type==='save') {
    const {title,body,format}=clean(data)
    if (id!==undefined && index<0) throw Error('原模板已失效。请另存为新模板。')
    if (doc.items.some(item=>item.id!==id && normalize(item.title)===normalize(title)))
      throw Error('已有同名模板，请换一个名称。')
    if (index<0 && doc.items.length>=limit) throw Error('最多保存 60 个个人模板，请先整理已有模板。')
    const next={id:id??randomUUID(),title,body,format,updatedAt:Date.now()}
    if (index>=0)doc.items.splice(index,1)
    doc.items.unshift(next)
    if (index<0 && data.pin===true && doc.pinned.length<12) doc.pinned.unshift(next.id)
  } else if (data.type==='remove') {
    if(index<0)throw Error(changed)
    doc.items.splice(index,1)
    doc.pinned=doc.pinned.filter(key=>key!==id)
  } else if (data.type==='pin') {
    if(index<0&&!builtins.has(id)) throw Error('请重新选择模板。')
    if(doc.pinned.includes(id))doc.pinned=doc.pinned.filter(key=>key!==id)
    else {
      if(doc.pinned.length>=12)throw Error('最多可置顶 12 项，请先取消一项置顶。')
      doc.pinned.unshift(id)
    }
  } else throw Error('无法执行这项模板操作。')
  doc.revision++
  store(file,doc)
  return snapshot()
}
module.exports={templates,builtins}
