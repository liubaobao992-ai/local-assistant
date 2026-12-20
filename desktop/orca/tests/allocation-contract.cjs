const {test}=require('node:test')
const assert=require('node:assert/strict')
const {resolve}=require('node:path')
const {execFileSync}=require('node:child_process')
const {buildSync}=require('esbuild')

// Exercise the real renderer-to-host wording contract. The strict path
// must not silently revert to inference after an editorial change.
test('编辑器生成的三份默认分工能直接核算，修改职责后仍按用户的方案执行',()=>{
  const {outputFiles}=buildSync({entryPoints:[resolve(__dirname,'../src/InstantPlan.js')],format:'cjs',bundle:true,write:false})
  const entry={exports:{}}
  new Function('module',outputFiles[0].text)(entry)
  const cases=[
    '我想整理家里的书架。小说有32本，科普18本，漫画10本。每格最多放15本，允许混放。帮我算出最少用几格，安排每格放哪些书，再给每格写一张标签。',
    '我要整理文具。红笔17支，蓝笔11支，黑笔5支。每盒最多装8支，可以混装。请算出最少要几盒，安排每盒装哪些笔，给每盒写个标签。',
    '有红球8个、蓝球13个、黄球4个，每箱最多放10个，可以混放。帮我算最少需要几箱，安排每箱放哪些球，给每箱写标签。'
  ].map(task=>[task,entry.exports.instantPlan(task).steps])
  const output=execFileSync(process.env.PYTHON||'python3',['-B','-c',[
    'import json, sys',
    'from studio_allocation import allocation_steps',
    'from studio_delivery import confirmed_delivery',
    'for task, steps in json.load(sys.stdin):',
    '    data=dict(prompt=task,delivery=confirmed_delivery(task,[]),confirmedPlan=dict(steps=steps,requirement=""))',
    '    result=allocation_steps(data)',
    '    print(result[0] if result else "unmatched")',
    '    steps[1]["role"]=steps[1]["role"].replace("哪些", "哪些优先")',
    '    assert allocation_steps(data) is None'
  ].join('\n')],{cwd:resolve(__dirname,'../../..'),encoding:'utf8',input:JSON.stringify(cases)})
  const rows=output.trim().split('\n')
  assert.match(rows[0],/60 本.*4 格/)
  assert.match(rows[1],/33 支.*5 盒/)
  assert.match(rows[2],/25 个.*3 箱/)
})
