'use strict'
const {modelEnv}=require('./planning.cjs')
const fs = require('node:fs')
const { join } = require('node:path')
const { createHash, randomUUID } = require('node:crypto')
const { execFile } = require('node:child_process')
const { save, uuid } = require('./library.cjs')

const capacity = 32
const maxChars = 32000
const invalid = '草稿记录无法读取，原文件已保留。'
const isId = id => typeof id === 'string' && uuid.test(id)
const isText = text => typeof text === 'string' && text.length <= maxChars && !!text.trim() &&
  !/\]\(orca-(?:paste|image):/.test(text)

// Match formatNativeChatFileReference in Orca 1.4.310. A label may never
// conceal a different path. The shelf stores no file contents or access grant.
function fileToken(path) {
  if (!/[\s@]/.test(path) && !/^["']/.test(path)) return '@' + path
  if (!path.includes('"')) return '@"' + path + '"'
  if (!path.includes("'")) return "@'" + path + "'"
  return '@"' + path.replaceAll('"','\\"') + '"'
}

function localRefs(text, workspace, refs) {
  if (refs === undefined) return {}
  const unsupported = '这些文件引用无法安全暂存，已保留原输入。'
  if (!Array.isArray(refs) || !refs.length || refs.length > 64 ||
      typeof workspace !== 'string' || !workspace.trim() || workspace.length > 4096) throw Error(unsupported)
  let offset = 0
  const files=refs.map(item=>{
    const {from,to,path}=item || {}
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < offset || to <= from || to > text.length ||
        typeof path !== 'string' || !path.trim() || path.length > 4096 ||
        /[\\\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]|^[a-z][a-z0-9+.-]*:|^\/\/|(?:^|\/)(?:\.\.|agent-session-attachments|\.upload\.part|orca-paste-.*\.txt)(?:\/|$)/i.test(path) ||
        text.slice(from,to) !== fileToken(path)) throw Error(unsupported)
    offset=to
    return {from,to,path}
  })
  return {workspace,refs:files}
}

// Stashed drafts live outside preferences and chat history. Every write is a
// synchronous read-modify-rename in the main process, shared by all windows.
function readShelf(ctx) {
  if (!isId(ctx.id)) throw Error('请先选择本机聊天。')
  const folder = join(ctx.base, 'drafts')
  const file = join(folder, ctx.id + '.json')
  const profile = createHash('sha256').update(ctx.profile).digest('hex')
  const empty = { version:1, profile, owner:ctx.id, items:[] }
  let data
  try {
    if (!fs.lstatSync(folder).isDirectory()) throw Error()
    const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK)
    try {
      const stat = fs.fstatSync(fd)
      if (!stat.isFile() || stat.size > 16 * 1024 * 1024) throw Error()
      data = JSON.parse(fs.readFileSync(fd, 'utf8'))
    } finally { fs.closeSync(fd) }
  } catch (error) {
    if (error.code === 'ENOENT') return { folder, file, data:empty }
    throw Error(invalid)
  }
  if (data?.version !== 1 || data.owner !== ctx.id || data.profile !== profile ||
      !Array.isArray(data.items) || data.items.length > capacity ||
      !data.items.every(item => isId(item?.id) && isText(item.text) &&
        Number.isSafeInteger(item.time) && item.time > 0 && item.time < 8640000000000000) ||
      new Set(data.items.map(item => item.id)).size !== data.items.length) throw Error(invalid)
  data.items=data.items.map(({id,text,time,workspace,refs})=>({id,text,time,...localRefs(text,workspace,refs)}))
  return { folder, file, data }
}

function drafts(ctx, action) {
  const { folder, file, data } = readShelf(ctx)
  const { type, id, text } = action || {}
  if (type === 'count') return data.items.length
  if (type === 'save') {
    if (!isText(text)) throw Error('草稿需要 1 至 32000 字，且不能含临时附件，原输入已保留。')
    const files = localRefs(text, action.workspace, action.refs)
    // Repeated saves of identical text reuse a slot. Never evict an older draft.
    const previous = data.items.find(item => item.text === text && item.workspace === files.workspace &&
      JSON.stringify(item.refs) === JSON.stringify(files.refs))
    if (!previous && data.items.length >= capacity) throw Error('已暂存 32 份草稿，请先删除不再需要的草稿。')
    data.items = [{ id:previous?.id || randomUUID(), text, time:Date.now(), ...files },
      ...data.items.filter(item => item !== previous)]
    try { fs.mkdirSync(folder, { recursive:true, mode:0o700 }) }
    catch { throw Error('无法创建草稿目录，请检查磁盘空间和权限。') }
    save(file, data)
  } else if (type === 'remove' || type === 'read') {
    const item = data.items.find(item => item.id === id)
    if (!item) throw Error('这份草稿已经删除，请重新打开草稿列表。')
    if (type === 'read') {
      if (item.refs && action.workspace!==item.workspace) throw Error('文件引用属于其他工作区，请回到原项目。')
      return {text:item.text,...(item.refs?{workspace:item.workspace,refs:item.refs}:{})}
    }
    data.items = data.items.filter(row => row.id !== id)
    save(file, data)
  } else if (type !== 'list') throw Error('未知草稿操作。')
  return data.items.map(({ id, text, time, refs }) => ({
    id, time, files:refs?.length||0, preview:text.trim().replace(/\s+/g, ' ').slice(0, 100)
  }))
}

// No shell, project, credentials, history or command dispatcher. The question
// travels only over stdin, never argv. Cancel only this attachment's child.
function stopAside(ctx) {
  const child = ctx.aside
  if (!child) return
  ctx.aside = null
  child.kill()
}

async function askAside(ctx, engine, question, valid, launch = execFile) {
  if (typeof question !== 'string' || !question.trim() || question.length > 6000)
    throw Error('请填写问题，最多 6000 字。')
  if (ctx.aside) throw Error('临时提问正在回答，请稍候。')
  return new Promise((resolve, reject) => {
    const child = launch('/usr/bin/python3', ['-I', '-B', join(engine, 'studio_aside.py')], {
      cwd:engine, timeout:120000, maxBuffer:512 * 1024, encoding:'utf8',
      env:modelEnv(ctx)
    }, (error, out) => {
      if (ctx.aside !== child) return reject(Error('临时提问已停止。'))
      ctx.aside = null
      try {
        if (!valid()) throw Error('聊天已切换，请重新提问。')
        if (error?.killed) throw Error('本机模型响应超时，可稍后重试。')
        if (error) throw Error('临时提问暂不可用，请检查本机模型服务。')
        let reply
        try { reply = JSON.parse(out) } catch {}
        if (typeof reply?.answer !== 'string' || !reply.answer.trim() || reply.answer.length > 32000)
          throw Error('本机模型没有返回文字答复，请检查模型服务或缩短问题。')
        resolve(reply.answer)
      } catch (problem) { reject(problem) }
    })
    ctx.aside = child
    child.stdin.on('error', () => {})
    child.stdin.end(JSON.stringify({ question }))
  })
}

module.exports = { drafts, askAside, stopAside }
