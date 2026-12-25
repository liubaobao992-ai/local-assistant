const assert=require('node:assert/strict')
const {test}=require('node:test')
const fs=require('node:fs')
const {join}=require('node:path')
const {randomUUID}=require('node:crypto')
const {tmpdir}=require('node:os')
const {maintenance,context,request}=require('../src/session.cjs')
const {starter}=require('../src/library.cjs')

test('Main actions have a single owner and explanations, all previous shortcuts remain searchable',async()=>{
  const {menuGroups,searchTools}=await import('../src/assistant.js')
  const rows=menuGroups.flatMap(g=>g.rows)
  assert.equal(new Set(rows.map(([id])=>id)).size,rows.length)
  assert.deepEqual(menuGroups.find(g=>g.id==='tools').rows.map(([id])=>id),['文稿','表格','纪要','比价','清单','复核'])
  for (const [id,label,note,cmd] of rows){
    assert.ok(label&&note.length>=8,id)
    if(cmd)assert.ok(searchTools(cmd.trim()).some(r=>r.row[0]===id))
  }
  assert.deepEqual(rows.filter(r=>r[3]).map(r=>r[3].trim().slice(1)).sort(),
    '协作 请教 比价 纪要 文稿 表格 清单 复核 会诊 出处 mac 审阅 read write 验收 检查点 对照 恢复检查点 索引 检索 清除索引 扩展 服务 规则 诊断 帮助'.split(' ').sort())
  assert.equal(searchTools('运费')[0].row[0],'比价')
  assert.equal(searchTools('编队')[0].row[0],'crew')
  assert.equal(searchTools('切换本机模型')[0].row[0],'teams')
  assert.equal(searchTools('模型与权限')[0].row[0],'teams')
  assert.equal(searchTools('本机小组')[0].row[0],'crew')
  assert.equal(searchTools('怎么用')[0].row[0],'guide')
  for(const term of ['分工协作','一起写周报','检查一份草稿'])assert.equal(searchTools(term)[0].row[0],'together',term)
  assert.equal(searchTools('发前核对')[0].row[0],'proof')
  assert.equal(searchTools('随手整理')[0].row[0],'notes')
  assert.equal(searchTools('常用模板')[0].row[0],'gallery')
  assert.equal(searchTools('MCP')[0].row[0],'服务')
  assert.equal(searchTools('旧记录')[0].row[0],'system')
  for(const [term,id] of Object.entries({'圆桌':'crew','回滚':'恢复检查点','手机':'devices','侧栏':'system',
    '/竞技场':'arena','/重跑':'steps','OCR':'quick','周报':'文稿','xlsx':'表格'})) {
    assert.equal(searchTools(term)[0].row[0],id,term)
  }
  assert.equal(searchTools('项目 确认 文件').length>0,true)
  assert.deepEqual(searchTools('   '),[])
  assert.equal(starter.mode,'smart')
})

test('Maintenance is read-only, profile scoped, and refuses changed or private archives',async t=>{
  const home=fs.mkdtempSync(join(tmpdir(),'assistant-ui-'))
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}))
  const legacy=join(home,'previous')
  fs.mkdirSync(legacy)
  const chat={id:randomUUID(),workspace:'/fixture',turns:[{state:'complete',question:'hello',answer:'world'}]}
  const source=join(legacy,'conversations.json')
  fs.writeFileSync(source,JSON.stringify({version:1,chats:[chat,{...chat,privateSession:true,id:randomUUID()}]}))
  const inspect=(op,value)=>maintenance(home,legacy,op,value)
  assert.deepEqual(await inspect('status'),{teams:0,workflows:0})
  assert.equal(fs.existsSync(join(home,'LocalAssistant')),false)
  for(const op of ['change','removeTeam','device','quick','saveTeam','attach'])await assert.rejects(inspect(op),/维护操作/)
  const list=await inspect('archive')
  assert.equal(list.length,1)
  assert.equal(list[0].rows,undefined)
  const ctx=context(home,randomUUID(),legacy)
  const data=await request(ctx,'get')
  assert.equal(data.profileKey.length,64)
  assert.deepEqual(await request(ctx,'preview',list[0]),[{q:'hello',a:'world'}])
  fs.writeFileSync(source,JSON.stringify({version:1,chats:[]}))
  await assert.rejects(inspect('preview',list[0]),/已变更/)
  fs.writeFileSync(join(home,'orca-profile-index.json'),JSON.stringify({activeProfileId:'new-profile'}))
  await assert.rejects(request(ctx,'preview',list[0]),/切换/)
  assert.deepEqual(await inspect('archive'),[])
  assert.notEqual((await request(context(home,ctx.id,legacy),'get')).profileKey,data.profileKey)
})

test('Model selection may refresh the transport snapshot only within the exact local conversation',async()=>{
  const {sameLocalChat}=await import('../src/assistant.js')
  const before={sessionId:'a',worktreeId:'folder',runtime:'local',optionSnapshot:['auto']}
  const after={...before,optionSnapshot:['team-weekly']}
  assert.ok(sameLocalChat(before,after,'a'))
  assert.equal(sameLocalChat(before,after,'b'),false)
  for(const diff of [{sessionId:'a2'},{worktreeId:'folder2'},{runtime:'remote'},{runtimeEnvironmentId:'other'}])
    assert.equal(sameLocalChat(before,{...after,...diff},'a'),false)
})

test('Multi-bot creation stays searchable under Bot keywords in tools palette',async()=>{
  const {searchTools}=await import('../src/assistant.js')
  for(const query of ['新建机器人','新建bot','多bot']){
    const hit=searchTools(query).find(({row})=>row[0]==='newbot')
    assert.ok(hit,`Expected query "${query}" to resolve newbot entry`)
  }
})
