'use strict'
const { test } = require('node:test')
const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const fs = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { context,request,describe } = require('../src/session.cjs')
const { askAside,stopAside } = require('../src/drafts.cjs')

function project(t) {
  const home = fs.mkdtempSync(join(tmpdir(),'studio-draft-test-'))
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}))
  return context(home,randomUUID())
}
const shelf=(ctx,type,args={})=>request(ctx,'drafts',{type,...args})
const file=ctx=>join(ctx.base,'drafts',ctx.id+'.json')
const save=(ctx,text)=>shelf(ctx,'save',{text})

test('Multiple exact drafts survive reopen. Listing or restoring one never consumes it',async t=>{
  const a=project(t), b=context(a.home,a.id)
  const text='  你好，👩🏿‍💻！ \n\n \tא\n@资料/核对.xlsx\n '
  assert.deepEqual(await shelf(a,'list'),[])
  assert.equal(fs.existsSync(file(a)),false)
  const [first]=await save(a,text)
  const [second]=await save(b,'第二份')
  assert.equal(describe(a).draftCount,2)
  assert.doesNotMatch(JSON.stringify(describe(a)),/第二份|核对.xlsx/)
  assert.equal(fs.statSync(file(a)).mode & 0o777,0o600)
  assert.equal(fs.statSync(join(a.base,'drafts')).mode & 0o777,0o700)
  assert.deepEqual((await shelf(a,'list')).map(row=>row.id),[second.id,first.id])
  assert.equal(first.text,undefined)
  assert.equal((await shelf(b,'read',first)).text,text)
  assert.deepEqual((await save(b,text)).map(row=>row.id),[first.id,second.id])
  assert.deepEqual(await shelf(b,'remove',first),[second])
  await assert.rejects(shelf(a,'read',first),/删除/)
  await assert.rejects(shelf(a,'remove',first),/删除/)
  assert.equal((await shelf(a,'read',second)).text,'第二份')
  assert.equal(fs.existsSync(a.file),false)
})

test('Opaque draft IDs cannot cross chats or profiles, even in a copied file',async t=>{
  const a=project(t), b=context(a.home,randomUUID())
  const [row]=await save(a,'只属于原聊天')
  await assert.rejects(shelf(b,'read',row),/删除/)
  await assert.rejects(shelf(b,'remove',row),/删除/)
  fs.copyFileSync(file(a),file(b))
  await assert.rejects(shelf(b,'list'),/无法读取/)
  fs.writeFileSync(join(a.home,'orca-profile-index.json'),JSON.stringify({activeProfileId:randomUUID()}))
  await assert.rejects(shelf(a,'read',row),/已切换/)
  await assert.rejects(save(a,'来自另一个配置'),/已切换/)
  await assert.rejects(request(a,'verify'),/已切换/)
  const c=context(a.home,a.id)
  assert.deepEqual(await shelf(c,'list'),[])
  fs.mkdirSync(join(c.base,'drafts'))
  fs.copyFileSync(file(a),file(c))
  await assert.rejects(shelf(c,'list'),/无法读取/)
})

test('Corrupt or linked draft storage fails closed without preventing chat',async t=>{
  const a=project(t)
  await save(a,'正常')
  fs.writeFileSync(file(a),'[')
  await assert.rejects(save(a,'错误'),/无法读取/)
  assert.equal(describe(a).draftCount,0)
  assert.equal(fs.readFileSync(file(a),'utf8'),'[')
  const copy=file(a)+'.bak'
  fs.renameSync(file(a),copy)
  fs.symlinkSync(copy,file(a))
  await assert.rejects(save(a,'错误'),/无法读取/)
  assert.equal(fs.readFileSync(copy,'utf8'),'[')
  assert.equal(fs.lstatSync(file(a)).isSymbolicLink(),true)
})

test('Whitespace, long text, orphaned attachment tokens and overflow cannot evict a draft',async t=>{
  const a=project(t)
  for(const text of [' \t\n','a'.repeat(32001),null,'[Image](orca-image:demo)','[Pasted text](orca-paste:000)'])
    await assert.rejects(save(a,text),/临时附件/)
  const [oldest]=await save(a,'第一份')
  for(let index=1;index<32;index++)await save(a,'当前 '+index)
  await assert.rejects(save(a,'太多了'),/32/)
  assert.equal((await save(a,'第一份')).length,32)
  assert.equal((await shelf(a,'read',oldest)).text,'第一份')
  assert.equal((await shelf(a,'list'))[0].id,oldest.id)
})

test('Local file pills keep verified paths and offsets without opening files, switching projects or retaining grants',async t=>{
  const a=project(t), workspace=randomUUID(), path=join(a.home,'未创建的 文档.md')
  const leading='🧭 核对\n',token='@"'+path+'"'
  const text=leading+token+'\n正文'
  const ref={from:leading.length,to:leading.length+token.length,path}
  const body={text,workspace,refs:[{...ref,allow:true,contents:'secret'}],accessToken:'secret'}
  const [item]=await shelf(a,'save',body)
  assert.equal(item.files,1)
  assert.equal(fs.existsSync(path),false)
  assert.doesNotMatch(fs.readFileSync(file(a),'utf8'),/secret|accessToken|allow/)
  await assert.rejects(shelf(a,'read',item),/工作区/)
  await assert.rejects(shelf(a,'read',{...item,workspace:randomUUID()}),/工作区/)
  assert.deepEqual(await shelf(a,'read',{...item,workspace}),{text,workspace,refs:[ref]})
  assert.equal((await save(a,text)).length,2)
  for(const refs of [[{...ref,path:'不同的标签'}],[{...ref,from:-1}],[ref,ref],[]])
    await assert.rejects(shelf(a,'save',{...body,refs}),/引用/)
  for(const path of ['../private.md','https://localhost/x','/x/agent-session-attachments/y/z','//remote/share','/x/orca-paste-a.txt']){
    const text='@'+path
    await assert.rejects(shelf(a,'save',{text,workspace,refs:[{from:0,to:text.length,path}]}),/引用/)
  }
})

test('Only same-owner workflow and checkpoint display fields reach the UI',async t=>{
  const ctx=project(t), folder=join(ctx.base,'continuity')
  const file=join(folder,ctx.id+'.json')
  const stat=fs.statSync(ctx.home)
  const data={version:1,owner:ctx.id,cwd:ctx.home,workspace:[stat.dev,stat.ino],
    workflow:{id:randomUUID(),task:'核对',status:'failed',updatedAt:123,published:true,attachments:[{path:'secret'}],
      steps:[{title:'开始',output:'结果',speaker:'规划',command:'secret'},{title:'下一步'}]},
    checkpoints:[{id:randomUUID(),number:1,createdAt:123,files:[{path:'说明.md',action:'created',bytes:56,extra:'secret'}],
      command:'secret',restoredPaths:['说明.md'],restoredAt:456}]}
  fs.mkdirSync(folder)
  assert.equal((await request(ctx,'get')).continuity,null)
  fs.writeFileSync(file,JSON.stringify(data))
  const view=(await request(ctx,'get')).continuity
  assert.equal(view.workflow.published,true)
  assert.equal(view.workflow.steps[0].output,'结果')
  assert.deepEqual(view.checkpoints[0].restoredPaths,['说明.md'])
  assert.doesNotMatch(JSON.stringify(view),/secret|workspace|cwd|attachments/)
  for(const patch of [{owner:randomUUID()},{workspace:[0,0]},{version:2}]){
    fs.writeFileSync(file,JSON.stringify({...data,...patch}))
    assert.equal((await request(ctx,'get')).continuity,null)
  }
})

function runner() {
  const pending=[]
  function launch(file,args,options,finish){
    const child={file,args,options,finish,killed:false,kill(){child.killed=true},
      stdin:{on(){},end(text){child.input=JSON.parse(text)}}}
    pending.push(child)
    return child
  }
  return {pending,launch}
}

test('Temporary questions use isolated stdin and discard stale answers; stopping one never stops a sibling',async t=>{
  const a=project(t), b=context(a.home,randomUUID())
  const {pending,launch}=runner()
  const ask=(ctx,valid=()=>true)=>askAside(ctx,'/engine','问题保密',valid,launch)
  const first=ask(a),second=ask(b)
  await assert.rejects(ask(a),/正在回答/)
  assert.equal(pending.length,2)
  const child=pending[0]
  assert.equal(child.file,'/usr/bin/python3')
  assert.deepEqual(child.args,['-I','-B','/engine/studio_aside.py'])
  assert.deepEqual(child.input,{question:'问题保密'})
  assert.doesNotMatch(JSON.stringify(child.options),/问题保密|proxy|api_key|workspace|profile|token/i)
  stopAside(a)
  assert.equal(child.killed,true)
  assert.equal(pending[1].killed,false)
  const third=ask(a,()=>false)
  child.finish(null,'{"answer":"过期答复"}')
  await assert.rejects(first,/停止/)
  pending[1].finish(null,'{"answer":"本机答复","history":"discard"}')
  assert.equal(await second,'本机答复')
  pending[2].finish(null,'{"answer":"跨配置"}')
  await assert.rejects(third,/已切换/)
  assert.equal(fs.existsSync(file(a)),false)
  assert.equal(fs.existsSync(a.file),false)
})

test('Temporary requests bound input size, handle errors and never expose model error output',async t=>{
  const ctx=project(t),{pending,launch}=runner()
  const send=q=>askAside(ctx,'/engine',q,()=>true,launch)
  for(const question of ['  ','长'.repeat(6001),null,{text:'x'}])await assert.rejects(send(question),/6000/)
  assert.equal(pending.length,0)
  for(const response of ['secret','{"answer":null}','{"tool_calls":[{}]}','{"answer":"  "}']){
    const result=send('普通问题')
    pending.at(-1).finish(null,response)
    await assert.rejects(result,/没有返回文字答复/)
    assert.equal(ctx.aside,null)
  }
  const timeout=send('问题')
  pending.at(-1).finish({killed:true},'secret')
  await assert.rejects(timeout,/超时/)
})

test('Real subprocess passes only one plain-text turn to LocalModel without tools or project data',async t=>{
  const ctx=project(t),engine=join(ctx.home,'isolated engine')
  fs.mkdirSync(engine)
  fs.copyFileSync(join(__dirname,'..','src','studio_aside.py'),join(engine,'studio_aside.py'))
  fs.writeFileSync(join(engine,'agent.py'),`
class LocalModel:
    def __init__(self, desktop):
        assert desktop
        self.model='local/fixture'
    def chat(self, messages, schemas=None):
        assert schemas == []
        assert [m["role"] for m in messages] == ["system","user"]
        assert messages[1] == {"role":"user", "content":"/write 这是一条临时问题"}
        assert self.max_tokens == 2048
        return {"content":"纯文字答复"}
`)
  const answer=await askAside(ctx,engine,'/write 这是一条临时问题',()=>true)
  assert.equal(answer,'纯文字答复')
  assert.deepEqual(fs.readdirSync(engine).sort(),['agent.py','studio_aside.py'])
})
