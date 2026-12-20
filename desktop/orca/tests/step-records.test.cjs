const {test}=require('node:test')
const assert=require('node:assert/strict')
const blocks=[{type:'tool-call',state:'completed',name:'第 1 步记录 · 活动策划'},{type:'tool-result',content:'内容'}]
test('finished local step records are explorable without claiming a tool is running',async()=>{
  const {stepRecordLabel}=await import('../src/results.js')
  assert.equal(stepRecordLabel(blocks),'查看步骤记录')
  assert.equal(stepRecordLabel([...blocks,{...blocks[0],name:'第 2 步记录 · 审校'}]),'查看 2 步记录')
  for(const row of [[],[blocks[1]],[{...blocks[0],state:'running'}],[...blocks,{type:'tool-call',state:'completed',name:'Read'}],
     [{...blocks[0],name:'这是第 1 步记录 · 其他'}],[...blocks,{type:'tool-result',isError:true}],
     [{...blocks[0],endedAs:'cancelled'}],[{...blocks[0],state:'failed',name:'read'}]])assert.equal(stepRecordLabel(row),null)
})
test('a named failed step shows its position without hiding a live, cancelled, mixed or unknown tool',async()=>{
  const {stepRecordLabel}=await import('../src/results.js')
  const failed={...blocks[0],name:'第 2 步记录 · 成本核对',state:'failed'}
  const rows=[...blocks,failed,{type:'tool-result',isError:true}]
  assert.equal(stepRecordLabel(rows),'第 2 步未完成 · 查看记录')
  assert.equal(stepRecordLabel([failed]),'第 2 步未完成 · 查看记录')
  for(const row of [rows.concat({...failed,name:'edit'}),[{...failed,endedAs:'cancelled'}],[{...failed,state:'running'}]])assert.equal(stepRecordLabel(row),null)
})

test('step results remain next to the answer when the elapsed-time detail is collapsed',async()=>{
  const {studioFold,StudioTurns}=await import('../src/results.js')
  const step=n=>[{...blocks[0],name:'第 '+n+' 步记录 · 设计'}, {type:'tool-result',output:'资料'.repeat(220)}]
  const tool=[{...blocks[0],name:'Read'},{type:'tool-result',output:'text'.repeat(100)}]
  const messages=[[...step(1),...step(2)],step(1),tool,[...step(1),...tool]].map((blocks,i)=>({id:String(i),blocks,role:'assistant'}))
  const rows=messages.map((_,i)=>({turnKey:i<2?'first':'other',draws:true}))
  const result=studioFold(null,{rows,settledTurnKeys:new Set(['first','other']),expandedTurnKeys:new StudioTurns([],'minimal')},messages,new Map())
  assert.deepEqual([...result.foldedRows],[2,3])
  assert.deepEqual([...result.foldableTurnKeys],['other'])
})
