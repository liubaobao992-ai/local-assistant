const { test } = require('node:test')
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const path = require('node:path')

const results = import('../src/results.js')
test('local stop text is a display-only change for the exact native system marker',async()=>{
  const {localStopNotice}=await results
  const stop='Cancellation requested.'
  assert.equal(localStopNotice('orca:stop%3Aexample',stop),true)
  assert.equal(localStopNotice('other',stop),false)
  assert.equal(localStopNotice('orca:stop%3Aexample',stop+'\nUser text'),false)
  assert.equal(localStopNotice('orca:stop%3Aexample','Done'),false)
})
const sample = '### 表格预览\n\n| 项目 | 金额 |\n| --- | --- |\n| A | 3.0 |\n| B | 2.8 |'
const receipt = '已创建并回读校验 [协作成果-20261218-150004-123456.xlsx](./协作成果-20261218-150004-123456.xlsx)。可用 ' + String.fromCharCode(96) + '/检查点' + String.fromCharCode(96) + ' 查看本次改动。'

test('portable previews retain escaped cells, full costs, evidence and native file receipts', async () => {
  const { parseResult, amountScale } = await results
  const exported = execFileSync('python3', ['-B', '-c', [
    'from studio_delivery import _markdown',
    'headers=["供应商","报价总价（元）","明确另收（元）","已知合计（元）","核对结果","税费","到货天数","费用条款及出处"]',
    'print("### 报价对比\\n\\n按已列明的费用，**乙** 最低。\\n\\n"+_markdown(headers, [[',
    '"A_[甲]|<X>","9800","800","10600","已核对","含税","5","物流另收800元（第 5 行）"],',
    '["乙","10200","0","10200","已知合计最低","含税","4","已含物流"]]))'
  ].join('\n')], { cwd: path.resolve(__dirname, '../../..'), encoding: 'utf8' })
  const quote = parseResult(exported)
  assert.equal(quote.rows[0].values[0], 'A_[甲]|<X>')
  assert.match(quote.rows[0].values[7], /第 5 行/)
  assert.equal(amountScale(quote), 10600)
  assert.equal(amountScale(parseResult(exported.replace('已核对', '税费待核实'))), 0)
  assert.equal(amountScale(parseResult(exported.replace('已知合计最低', '已核对'))), 0)
  const saved = parseResult(sample + '\n\n' + receipt)
  assert.equal(saved.receipt, receipt)
  const declined = parseResult('没有创建文件。以下是本轮结果。\n\n' + sample)
  assert.ok(declined.notice.includes('没有创建'))
  assert.equal(declined.receipt, '')
  const minutes = parseResult('### 会议纪要\n\n## 待办\n- 周五核实负责人')
  assert.equal(minutes.body, '## 待办\n- 周五核实负责人')
})

test('unsupported, incomplete and rich Markdown stays with the native renderer', async () => {
  const { parseResult } = await results
  for (const value of [
    '', null, '~~~\n'+sample+'\n~~~', sample+'\n| unfinished', sample.replace('3.0','3 | 0'),
    sample.replace('3.0','[附件](./报价.xlsx)'), sample.replace('3.0','<img onerror=x>'),
    sample.replace('---','-'), '### 报价对比\n\n' + sample, sample.repeat(2000)
  ]) assert.equal(parseResult(value), null)
  assert.equal(parseResult('### 文稿预览\n\n正文\n\n' + receipt.replace('./协作成果', '../协作成果')).receipt, '')
})

test('filtering and exact decimal order keep original data and empty values distinct', async () => {
  const { visibleRows } = await results
  const rows = ['9007199254740993.1','9007199254740993.01','23','—','-0.3','0']
    .map((value,index) => ({ values: [value, '文本' + index], index }))
  const sorted = direction => visibleRows(rows, '', { column: 0, direction }).map(row => row.index)
  assert.deepEqual(sorted(1), [4, 5, 2, 1, 0, 3])
  assert.deepEqual(sorted(-1), [0, 1, 2, 5, 4, 3])
  assert.deepEqual(visibleRows(rows, '文本3', null), [rows[3]])
  assert.equal(rows[0].values[0], '9007199254740993.1')
})

test('TSV uses all preview columns, exact decimals and sorted matches, excluding summary, truncation notes and receipt', async () => {
  const { parseResult, tableText, visibleRows } = await results
  const quote = parseResult([
    '### 报价对比', '', '有资料待核对。', '',
    '| 供应商 | 报价总价（元） | 明确另收（元） | 已知合计（元） | 核对结果 | 源文件 |',
    '| --- | --- | --- | --- | --- | --- |',
    '| A | 999.0 | 20 | 1019.0 | 已核对 | 报价\\|甲 |',
    '| B | 1 | 0 | 1 | 已核对 | 原始材料 |',
    '| C | 960.000 | 40 | 1000.000 | 已知合计最低 | 报价\\_丙 |',
    '', '预览前 3 行、6 列，共 100 行、12 列。', '', receipt
  ].join('\n'))
  const rows = visibleRows(quote.rows,'报价',{column:3,direction:1},quote.type)
  assert.equal(tableText(quote.header, rows), [
    '供应商\t报价总价（元）\t明确另收（元）\t已知合计（元）\t核对结果\t源文件',
    'C\t960.000\t40\t1000.000\t已知合计最低\t报价_丙',
    'A\t999.0\t20\t1019.0\t已核对\t报价|甲'
  ].join('\r\n'))
  assert.equal(tableText(quote.header, []),'')
  assert.equal(quote.rows[0].values[0],'A')
  assert.equal(quote.receipt,receipt)
})

test('TSV prevents formulas, hidden prefix attacks and embedded row or column separators, including headings', async () => {
  const { tableText } = await results
  const untrusted = [
    '=1+1', '+A4', '-A2', '@SUM(A1)', ' \uFEFF\u200B=NOW()', '\u2066+5', '\u00AD-SUM(D3)',
    '＝1', '＋2', '－B3', '＠test', '−5+1', '"a', '\u3000"=4"', '\t\n=2', '\0@A3'
  ]
  const safe = ['-1.2500', '9007199254740993.00', '0', '1+1', 'a"b', '', '—']
  const before = [...untrusted, ...safe, 'a\tb\r\nc\rd\ne\u2028f\u2029g\u0085h']
  const data = tableText(before, [{values:before}]).split('\r\n')
  assert.equal(data.length,2)
  assert.equal(data[0],data[1])
  assert.doesNotMatch(data.join(''),/[\0\r\n\u2028\u2029\u0085]/)
  const cells = data[1].split('\t')
  assert.equal(cells.length,before.length)
  for (const value of cells.slice(0,untrusted.length)) assert.ok(value.startsWith("'"),JSON.stringify(value))
  assert.deepEqual(cells.slice(untrusted.length,-1),safe)
  assert.equal(cells.at(-1),'a b c d e f g h')
  assert.equal(before[0],'=1+1')
})

test('only local Studio sessions opt in, foreign sets preserve Orca folding', async () => {
  const { isLocalTranscript, studioFold } = await results
  const local = {session: {agent: 'studio-local'}}
  assert.ok(isLocalTranscript(local))
  assert.ok(!isLocalTranscript({session: {agent: 'codex'}}))
  assert.ok(!isLocalTranscript({...local, runtimeContext: {target: {kind: 'environment'}}}))
  assert.ok(!isLocalTranscript({...local, runtimeContext: {connectionId: 'ssh'}}))
  assert.ok(!isLocalTranscript({...local, subagentView: {agentId: 'other'}}))
  const native = {rows: [], expandedTurnKeys: new Set()}
  assert.equal(studioFold(config => config, native), native)
})

test('folding keeps failures, approvals, live work, unknown exits, images and final results visible', async () => {
  const { studioFold, StudioTurns } = await results
  const call = (state, props) => ({type:'tool-call', state, ...props})
  const output = (output, isError = false) => ({type:'tool-result', output, isError})
  const text = text => ({type:'text', text})
  const messages = [
    [call('completed'),output('done')], [call('completed'),output('more')],
    [call('failed')], [call('running')], [call('completed'), output('fail',true)],
    [call('completed',{exitCode: 1})], [call('completed',{endedAs: 'unverifiable'})],
    [call('completed',{outputImagePaths: ['a.png']})], [call('completed')], [output('orphan')],
    [text(sample)], [text(sample+'\n\n'+receipt)], [text('final words')], [call('completed'),output('x'.repeat(200))]
  ].map((blocks, i) => ({id: String(i), blocks, role: 'assistant'}))
  const rows = messages.map((_, i) => ({turnKey: i===13 ? 'live' : 'chat', draws: true}))
  const fold = (mode, expanded = []) => studioFold(null, {
    rows, settledTurnKeys: new Set(['chat']), expandedTurnKeys: new StudioTurns(expanded, mode)
  }, messages, new Map([['8',{kind:'approval'}]]))
  assert.deepEqual(fold('minimal').foldedRows, new Set([0,1,10]))
  assert.deepEqual(fold('minimal').foldableTurnKeys, new Set(['chat']))
  assert.deepEqual(fold('minimal',['chat']).foldedRows, new Set([10]))
  for (const mode of ['standard','detailed']) {
    assert.deepEqual(fold(mode).foldedRows, new Set([10]))
    assert.equal(fold(mode).foldableTurnKeys.size, 0)
  }
})

test('only exact ACP status plans collapse when fully checked; stale work never looks active', async () => {
  const { parsePlan } = await results
  const example = text => ({type:'text',presentation:'plan-document',text})
  const inFlight = example('- [x] 核对交期\n- [~] 检查附加费\n- [ ] 验证总价')
  const plan = parsePlan(inFlight,true)
  assert.deepEqual(plan.steps.map(s => s.state), ['done','current','pending'])
  assert.equal(plan.steps[1].title, '检查附加费')
  assert.equal(plan.complete, false)
  assert.deepEqual(parsePlan(inFlight,false).steps.map(s => s.state), ['done','incomplete','incomplete'])
  assert.equal(parsePlan(example('- [x] 核对\n- [x] 汇总'),false).complete,true)
  for (const block of [example(''), example('- [x] 核对\n失败'), example('- [!] 未通过'),
    {...inFlight,presentation:'command-output'}, {...inFlight,type:'tool-result'},
    {...inFlight,presentation:undefined}, {...inFlight,failure:{kind:'denied'}},
    {...inFlight,tone:'warning'}, {...inFlight,tone:'error'}, {...inFlight,providerFrame:{}}]) {
    assert.equal(parsePlan(block,true),null)
  }
})

test('a copied price matches the formatted quote total as well as the raw amount',async()=>{
  const {visibleRows}=await results
  const rows=[{index:0,values:['乙','10200','0','10200.50','已核对']},{index:1,values:['丙','10400','0','10400','已核对']}]
  for(const input of ['10,200','10,200.50','10200.50','乙'])assert.deepEqual(visibleRows(rows,input,null,'quotes'),[rows[0]])
  assert.deepEqual(visibleRows(rows,'10,200',null,'table'),[])
  const detailed=[{index:0,values:['乙','10000','1500','11500','已核对']}]
  for(const input of ['10,000','1,500','11,500'])assert.deepEqual(visibleRows(detailed,input,null,'quotes'),detailed)
})

test('opening a result reveals a clipped detail but never scrolls its row off the top',async()=>{
  const {revealOffset}=await results
  assert.equal(revealOffset(70,360,25,400),0)
  assert.equal(revealOffset(190,480,25,400),80)
  assert.equal(revealOffset(50,950,25,400),25)
  assert.equal(revealOffset(15,920,25,400),0)
})
