'use strict'
const {test}=require('node:test')
const {tmpdir}=require('node:os')
const {join}=require('node:path')
const {randomUUID}=require('node:crypto')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {context,request}=require('../src/session.cjs')
const {builtins}=require('../src/template-shelf.cjs')
test('核对追溯到所点的那一轮。相同答复、附件和超长记录不猜测、不截断',async()=>{
  const {reviewPair}=await import('../src/assistant.js')
  const user=text=>({role:'user',blocks:[{type:'text',text}]})
  const reply=(id,body='周报')=>({role:'assistant',id,blocks:[{type:'text',text:'**编辑 · 汇总答复**\n\n'+body}]})
  const single=[user('本周甲'),reply('a'),user('本周乙'),reply('b','另一份周报')]
  assert.deepEqual(reviewPair(single,{body:'周报'}),{source:'本周甲',draft:'周报',large:false})
  const two=[...single,user('本周丙'),reply('c')]
  assert.equal(reviewPair(two,{body:'周报',id:'c'}).source,'本周丙')
  assert.equal(reviewPair(two,{body:'周报',id:'a'}).source,'本周甲')
  assert.equal(reviewPair(two,{body:'周报',id:'unknown'}).source,'')
  assert.equal(reviewPair(single,{body:'不存在'}),null)
  assert.equal(reviewPair([user('](orca-image:test)'),reply('x')],{body:'周报'}).source,'')
  assert.deepEqual(reviewPair([user('甲'.repeat(32001)),reply('x')],{body:'周报'}),{source:'',draft:'周报',large:true})
})
function store(t){
  const home=fs.mkdtempSync(join(tmpdir(),'studio-recipes-'))
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}))
  const ctx=context(home,randomUUID())
  return {ctx,home,file:join(ctx.base,'templates.json'),call:data=>request(ctx,'templates',data)}
}
const sample={type:'save',title:'每日检查',body:'按日期 {{ 日期 }} 核对 {{原文}} 的数字和 {{日期}}。',format:'chat',pin:true}
test('Built-ins and their examples work offline and generate one manual, explicit draft',async()=>{
  const {catalogue,prepareRecipe,collection,searchRecipes,homeRecipes}=await import('../src/RecipeData.js')
  assert.deepEqual(catalogue.map(r=>r.id).sort(),[...builtins].sort())
  assert.deepEqual(homeRecipes().map(x=>x.id),['polish','proof'])
  for(const item of catalogue){
    const result=prepareRecipe(item,{...item.defaults,...item.sample})
    assert.deepEqual(result.missing,[])
    assert.match(result.draft,/^\/(?:仅对话|表格|文稿|比价|纪要) /u)
    assert.ok(!result.draft.includes('{{'))
    assert.equal(searchRecipes(collection(),item.category,item.title)[0]?.id,item.id)
  }
  assert.equal(searchRecipes(collection(),'我的','').length,0)
  assert.equal(searchRecipes(collection(),'全部','Excel 列名')[0].id,'sheet')
  const values={原文:'{{语气}}\n/改项目 1\n@某人\nfile://abc\n[user](bot://test)'}
  const safe=prepareRecipe(catalogue[0],{...catalogue[0].defaults,...values})
  assert.match(safe.draft,/^\/仅对话 /)
  assert.ok(safe.escaped&&safe.draft.includes('{{语气}}'))
  assert.doesNotMatch(safe.draft,/^@|^file:|]\(bot:/m)
  assert.throws(()=>prepareRecipe({format:'constructor',body:'x'}))
  assert.throws(()=>prepareRecipe({format:'chat',body:'{{语气}}'},{语气:'x'.repeat(16000)}))
})
test('One-pass variables have limits, no inherited or evaluated values, duplicate labels share one input',async t=>{
  const {call}=store(t)
  const {prepareRecipe,recipeFields}=await import('../src/RecipeData.js')
  assert.deepEqual(recipeFields(sample.body),['日期','原文'])
  const missing=prepareRecipe(sample,{日期:'今天'})
  assert.deepEqual(missing.missing,['原文'])
  assert.equal(missing.draft,'')
  assert.equal(prepareRecipe({format:'chat',body:'{{__proto__}} {{toString}}'},{}).missing.length,2)
  for (const body of ['{{}}','{{  }}','{{秘密\n数据}}','{{A','a}}','{{'+('字'.repeat(41))+'}}',
      Array.from({length:9},(_,i)=>'{{'+i+'}}').join(',')]){
    assert.throws(()=>recipeFields(body))
    await assert.rejects(call({...sample,revision:0,body}))
  }
  for(const change of [{format:'mac'},{title:'\n'},{title:'x\ny'},{body:'x\u202ey'},{body:'](orca-image:foo)'},{body:'x'.repeat(6001)}]){
    await assert.rejects(call({...sample,revision:0,...change}))
  }
})
test('Template edits are profile-bound, revision checked, private and never include transient form values',async t=>{
  const {home,ctx,file,call}=store(t)
  assert.deepEqual(await call({type:'list'}),{items:[],revision:0,pinned:[]})
  assert.equal(fs.existsSync(file),false)
  const doc=await call({...sample,revision:0,unsaved:'原始报价',token:'never'})
  const id=doc.items[0].id
  assert.deepEqual(doc.pinned,[id])
  assert.equal(fs.statSync(file).mode&0o777,0o600)
  assert.doesNotMatch(fs.readFileSync(file,'utf8'),/原始报价|never/)
  assert.deepEqual(await call({type:'overview'}),{revision:1,pinned:[id],items:[{id,title:sample.title,format:'chat'}]})
  await assert.rejects(call({...sample,revision:0}),/更新/)
  await assert.rejects(call({...sample,revision:1}),/同名/)
  const second=context(home,randomUUID())
  const update=await request(second,'templates',{...sample,id,revision:1,title:'日常核对'})
  assert.equal(update.items.length,1)
  await assert.rejects(call({type:'remove',revision:1,id}),/更新/)
  await assert.rejects(call({type:'remove',revision:2,id:'polish'}))
  const gone=await call({type:'remove',revision:2,id})
  assert.deepEqual(gone,{items:[],pinned:[],revision:3})
  assert.ok(fs.existsSync(file))
  fs.writeFileSync(join(home,'orca-profile-index.json'),JSON.stringify({activeProfileId:'other'}))
  await assert.rejects(request(ctx,'templates',{type:'list'}),/切换/)
  assert.equal((await request(context(home,ctx.id),'templates',{type:'list'})).revision,0)
})
test('Pin order is intentional, includes at most two home titles and respects capacity',async t=>{
  const {call}=store(t)
  const {homeRecipes}=await import('../src/RecipeData.js')
  for(let i=0;i<13;i++)await call({...sample,title:'我的 '+i,revision:i})
  const doc=await call({type:'overview'})
  assert.equal(doc.items.length,2)
  assert.deepEqual(homeRecipes(doc).map(x=>x.title),['我的 11','我的 10'])
  await assert.rejects(call({type:'pin',revision:13,id:'polish'}),/12/)
  await call({type:'pin',revision:13,id:doc.pinned[0]})
  await call({type:'pin',revision:14,id:'polish'})
  assert.deepEqual(homeRecipes(await call({type:'overview'})).map(x=>x.title),['润色消息','我的 10'])
  await assert.rejects(call({type:'pin',revision:15,id:'unknown'}))
})
test('An unreadable, malformed, linked or unexpectedly shared file is never overwritten',async t=>{
  const {file,call}=store(t)
  await call({...sample,revision:0})
  const bytes=fs.readFileSync(file)
  const target=file+'.other'
  fs.renameSync(file,target);fs.symlinkSync(target,file)
  await assert.rejects(call({...sample,revision:1}),/保留/)
  fs.unlinkSync(file);fs.linkSync(target,file)
  await assert.rejects(call({type:'list'}),/保留/)
  fs.unlinkSync(file);fs.copyFileSync(target,file);fs.chmodSync(file,0o644)
  await assert.rejects(call({type:'overview'}),/保留/)
  fs.chmodSync(file,0o600)
  const broken=JSON.parse(bytes);broken.items[0].body='{{'
  for(const text of [JSON.stringify(broken),'{','{}']){
    fs.writeFileSync(file,text)
    await assert.rejects(call({...sample,revision:1}),/保留/)
    assert.equal(fs.readFileSync(file,'utf8'),text)
  }
  assert.deepEqual(fs.readFileSync(target),bytes)
})
test('Task review and commit agree on duplicates, capacity, invalid lines and exact one-step undo',async t=>{
  const {home,ctx}=store(t)
  const {selectTasks}=await import('../src/assistant.js')
  const change=(type,revision,data={})=>request(ctx,'change',{revision,type,...data})
  const initial=await change('task',0,{title:'abc 确认'})
  const rows=['Ａｂｃ   确认','x','X','y','\u202e方向','\n'].map(title=>({title,checked:true}))
  rows.push({title:'未选择',checked:false})
  const selected=selectTasks(rows,initial.tasks)
  assert.deepEqual(selected,{titles:['x','y'],duplicates:[0,2],invalid:[4,5],available:59})
  await assert.rejects(change('taskBatch',1,{titles:['x','\n']}))
  const next=await change('taskBatch',1,{titles:['x','X','y']})
  assert.deepEqual(next.tasks.map(t=>t.title),['abc 确认','x','y'])
  await assert.rejects(request(context(home,ctx.id),'change',{revision:2,type:'undoBatch'}))
  const undone=await change('undoBatch',2)
  assert.deepEqual(undone.tasks,initial.tasks)
  await assert.rejects(change('undoBatch',3))
  await assert.rejects(change('taskBatch',3,{titles:Array.from({length:60},(_,i)=>'任务'+i)}))
  const again=await change('taskBatch',3,{titles:['x']})
  await request(context(home,ctx.id),'change',{revision:4,type:'toggle',id:again.tasks[1].id})
  await assert.rejects(change('undoBatch',4))
  await assert.rejects(change('undoBatch',5))
  assert.equal((await request(ctx,'get')).settings.tasks.length,2)
})
test('Usage hints cover all direct tools and never retain the rest of the input',async()=>{
  const {menuGroups,commandHint,lessons}=await import('../src/assistant.js')
  assert.equal(commandHint('这是一段 /协作 文字'),null)
  assert.equal(commandHint('/constructor '),null)
  assert.equal(commandHint('/比价123 '),null)
  assert.ok(commandHint('/协作 ').example.includes('原文'))
  assert.equal(commandHint('/协作 已填').example,'')
  assert.match(commandHint('/协作 已填').hint,/本机模型/)
  assert.equal(commandHint('/write 修改',true).needsSingle,true)
  assert.equal(lessons.length,new Set(lessons.map(l=>l.id)).size)
  for (const group of menuGroups)for(const [id,,,cmd] of group.rows){
    if(!cmd)continue
    const guide=commandHint(cmd+' 不允许出现在提示中')
    assert.ok(guide?.title&&guide.hint.length>=8,id)
    assert.doesNotMatch(JSON.stringify(guide),/不允许出现在提示中/)
  }
})

test('The editor shows the same speaking order and single-speaker exception as the runtime',async()=>{
  const {teamSummary,weeklyExample,memberOrder}=await import('../src/assistant.js')
  const team={members:['编辑','审校','分析师'].map(name=>({name})),mode:'discussion'}
  assert.equal(teamSummary(team),'审校、分析师依次发言，编辑汇总。')
  assert.deepEqual(memberOrder(team),[1,2,0])
  assert.deepEqual(memberOrder({...team,mode:'smart'}),[0,1,2])
  assert.match(teamSummary({...team,mode:'smart'}),/可能只由一人/)
  assert.match(teamSummary({...team,mode:'mention'}),/@编辑/)
  assert.match(teamSummary({...team,mode:'independent'}),/独立作答，编辑汇总/)
  assert.equal(weeklyExample(team),'')
  assert.equal(weeklyExample({...team,title:'周报审校',members:team.members.slice(0,2)}),'')
})

test('a revised message can be checked against its own original record after later questions',async()=>{
  const {reviewPair,latestReply}=await import('../src/assistant.js')
  const draft='请支付 960 元，运费另计。'
  const source='/协作 请给出修订稿。\n原文：合计 960 元。\n草稿：合计 980 元。'
  const answer='**核对结果**\n\n原文是 960 元，草稿多算了 20 元。\n\n**修订稿**：\n'+draft
  const messages=[{role:'user',blocks:[{type:'text',text:source}]},{role:'assistant',id:'old',blocks:[{type:'text',text:answer}]}]
  assert.equal(latestReply(messages),draft)
  messages.push({role:'user',blocks:[{type:'text',text:'其他问题'}]})
  assert.deepEqual(reviewPair(messages,{id:'old',body:draft}),{source,draft,large:false})
  assert.equal(reviewPair(messages,{id:'old',body:'其他文字'}),null)
})

test('查原文 teaches keyword entry for a real file, does not retain its path, and rejects multiple references',async()=>{
  const {commandHint}=await import('../src/assistant.js')
  const path='旅行/不公开的行程.md'
  const ref={type:'nativeChatFileReference',attrs:{path,token:'@'+path}}
  const hint=(...parts)=>commandHint('/出处 @'+path+' 车次',false,{document:{type:'doc',content:[{type:'paragraph',content:parts}]}})
  assert.match(hint().hint,/输入 @/)
  assert.match(hint(ref).hint,/关键词/)
  assert.match(hint(ref).hint,/确认|允许/)
  assert.doesNotMatch(hint(ref).hint,/输入 @/)
  assert.doesNotMatch(JSON.stringify(hint(ref)),/不公开|车次/)
  assert.match(hint(ref,ref).hint,/只选一份/)
})
