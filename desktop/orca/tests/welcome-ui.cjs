// Offline React + jsdom checks. No Electron profile or installed app is used.
const {test} = require('node:test')
const assert = require('node:assert/strict')
const {readFileSync} = require('node:fs')
const {join} = require('node:path')
const {JSDOM} = require('jsdom')
const {transformSync} = require('esbuild')
const {window} = new JSDOM('<!doctype html><main></main>')
global.window = window
global.document = window.document
global.IS_REACT_ACT_ENVIRONMENT = true
const React = require('react')
const {act,createElement:h} = React
const {createRoot} = require('react-dom/client')
const target = {}
const source = readFileSync(join(__dirname, '..', 'src', 'Welcome.jsx'), 'utf8')
new Function('module', transformSync(source, {loader:'jsx',format:'cjs'}).code)(target)
const {createWelcome,manualSetup} = target.exports
const main = document.querySelector('main')
const find = selector => main.querySelector(selector)
const click = selector => act(async () => find(selector).click())
const tab = async (button,shiftKey=false) => act(async () => {
  button.focus()
  const event = new window.KeyboardEvent('keydown', {key:'Tab',shiftKey,cancelable:true,bubbles:true})
  button.dispatchEvent(event)
  assert.equal(event.defaultPrevented,true)
})

async function mount(t) {
  window.studio = {}
  const root = createRoot(main)
  const input = {main:true,locale:'zh-CN',blocked:false,store:{activeWorkspaceExecutionHostId:'local'}}
  const state = {closedAt:null, outcome:null, lastCompletedStep:-1, checklist:{ranFirstAgent:false}}
  const calls = []
  const flow = {
    stepIndex:0, currentStep:{id:'agent_surface'}, busyLabel:null, agentSurface:'chat',
    setUpLater:() => calls.push(flow.agentSurface)
  }
  const Studio = createWelcome(React,select => select(input.store),() => input.main)
  function Render() {
    const entry = Studio.useEntry(state,flow,input.locale)
    const language = h('button',{onClick:() => calls.push('language')},'Language')
    if (entry.active) return h(Studio.Page,{
      entry,flow,language,modifier:'⌘',icon:'./icon-DcVXyfru.png',blocked:input.blocked
    })
    return h('div',null,entry.back && h(Studio.Back,{entry,disabled:Boolean(flow.busyLabel)}),'Native')
  }
  const render = () => act(async () => root.render(h(Render)))
  t.after(async () => act(async () => root.unmount()))
  await render()
  return {input, state, flow, calls, render}
}

test('Fresh local profile presents the app icon and a single explicit start action',async t => {
  const {calls} = await mount(t)
  assert.equal(find('img').getAttribute('src'),'./icon-DcVXyfru.png')
  assert.equal(find('h1').textContent,'欢迎使用本地助手')
  assert.match(main.textContent,/想.*直接.*分工.*确认/)
  assert.doesNotMatch(main.textContent,/周报|核对数字/)
  assert.equal(document.activeElement,find('.studio-welcome-start'))
  assert.equal(document.activeElement.getAttribute('aria-keyshortcuts'),'Meta+Enter')
  assert.deepEqual(calls,[])
  await click('.studio-welcome-start')
  assert.deepEqual(calls,['chat'])
})

test('Tab wraps between native language control and custom setup in both directions',async t => {
  const {calls} = await mount(t)
  const language = find('.studio-welcome-language button'), custom = find('.studio-welcome-custom')
  await tab(custom)
  assert.equal(document.activeElement,language)
  await tab(language,true)
  assert.equal(document.activeElement,custom)
  await click('.studio-welcome-language button')
  assert.deepEqual(calls,['language'])
})

test('Custom setup and Back preserve the chosen surface and never submit it on navigation',async t => {
  const {calls,flow,render} = await mount(t)
  await click('.studio-welcome-custom')
  assert.equal(document.activeElement,find('.studio-welcome-back'))
  flow.agentSurface = 'terminal'
  flow.busyLabel = 'Continue'
  await render()
  assert.equal(find('.studio-welcome-back').disabled,true)
  flow.busyLabel = null
  await render()
  await click('.studio-welcome-back')
  assert.match(find('.studio-welcome-start').textContent,/使用终端/)
  assert.deepEqual(calls,[])
  await click('.studio-welcome-start')
  assert.deepEqual(calls,['terminal'])
})

test('Busy, language and confirmation dialogs prevent submitting until dismissed',async t => {
  const {input,flow,render,calls} = await mount(t)
  flow.busyLabel = 'Continue'
  await render()
  assert.equal(find('.studio-welcome-start').getAttribute('aria-busy'),'true')
  await click('.studio-welcome-start')
  await click('.studio-welcome-custom')
  flow.busyLabel = null
  input.blocked = true
  await render()
  await click('.studio-welcome-start')
  assert.deepEqual(calls,[])
  input.blocked = false
  await render()
  await click('.studio-welcome-start')
  assert.deepEqual(calls,['chat'])
})

test('Keep native onboarding on replay, resume, other locales, remote hosts and secondary windows',async t => {
  const {input,state,flow,render} = await mount(t)
  for (const [obj,key,value] of [
    [input,'main',false], [window,'studio',null], [input,'locale','en-US'], [input,'locale','zh-Hant'],
    [input.store,'activeWorkspaceExecutionHostId','ssh:example'], [state,'lastCompletedStep',1],
    [state,'closedAt',1000], [state,'outcome','dismissed'], [state.checklist,'ranFirstAgent',true],
    [flow,'stepIndex',1], [flow.currentStep,'id','agent']
  ]) {
    const before = obj[key]
    obj[key] = value
    await render()
    assert.equal(main.textContent,'Native',key)
    obj[key] = before
  }
  input.store.activeWorkspaceExecutionHostId = null
  await render()
  assert.ok(find('.studio-welcome'))
  input.store.activeWorktreeId = 'unknown-host'
  await render()
  assert.equal(main.textContent,'Native')
  input.store.activeWorkspaceExecutionHostId = 'local'
  const saved = JSON.stringify(state)
  assert.equal(manualSetup(state),state)
  assert.equal(JSON.stringify(state),saved)
  await render()
  assert.equal(main.textContent,'Native')
})
