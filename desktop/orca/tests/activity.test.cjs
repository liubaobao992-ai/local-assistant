'use strict'
const {test}=require('node:test')
const assert=require('node:assert/strict')
const {join}=require('node:path')
const {buildSync}=require('esbuild')
const React=require('react')
const {renderToStaticMarkup}=require('react-dom/server')
const {JSDOM}=require('jsdom')
const mod={exports:{}}
const source=buildSync({entryPoints:[join(__dirname,'../src/Activity.jsx')],write:false,bundle:true,format:'cjs'})
new Function('module',source.outputFiles[0].text)(mod)
const {activityRows,createActivity}=mod.exports
const Activity=createActivity(React,{Glyph:()=>null,timeLabel:()=>''})
const tab={id:'tab',entityId:'session',executionHostId:'local',contentType:'agent-session',agentSessionAgent:'studio-local'}
function check(state,expected,job={}){
  const run={status:'running',done:1,total:3,...job}
  const rows=activityRows([{sessionId:'session',title:'核对',run,updatedAt:10}],[tab],{tab:state})
  const html=renderToStaticMarkup(React.createElement(Activity,{name:'本地',rows}))
  const dom=new JSDOM(html)
  try{
    const button=dom.window.document.querySelector('[data-resume=run]')
    assert.equal(button.textContent,expected+' 1/3')
    assert.equal(button.getAttribute('aria-label'),'查看核对的'+expected+' 1/3')
  }finally{dom.window.close()}
}
for(const [state,label] of [['working','进行中'],['blocked','需确认'],['waiting','待回复']]){
  test('接着做与对话记录保持相同状态 · '+label,async()=>{
    const {chatStatus}=await import('../src/shell.js')
    assert.equal(chatStatus(tab,state),label)
    check(state,label)
  })
}
test('同会话正在忙时不能把已暂停、中断或失败的工作流当作仍在执行',()=>{
  for(const [status,label] of [['paused','已暂停'],['interrupted','已中断'],['failed','未完成']])
    for(const state of ['working','waiting','blocked'])check(state,label,{status})
})
test('保留导出核对和缺少实时信号时的待核实状态',()=>{
  check('working','核对导出',{published:true})
  check(undefined,'进度待确认')
})
