'use strict'
const {test} = require('node:test')
const assert = require('node:assert/strict')
const api = import('../src/DiffPreviews.js')

const base = {
  groupId: 'left', worktreeId: 'project', executionHostId: 'local', contentType: 'diff',
  entityId: 'project::diff::unstaged::报名说明.txt', isPreview: true,
  color: null, customLabel: null
}
const tab = (id, options = {}) => Object.freeze({...base, id, ...options})

test('Reopening a Git preview after two cold launches keeps only the live same-group view', async () => {
  const {shadowedDiffPreviews} = await api
  const old = tab('old')
  const first = tab('first')
  const now = tab('now')
  const views = Object.freeze({now: {}})
  for (const records of [[old, first, now], [now, first, old]]) {
    const hidden = shadowedDiffPreviews(Object.freeze(records), views)
    assert.deepEqual([...hidden].sort(), ['first', 'old'])
    assert.equal(shadowedDiffPreviews(records.filter(t => !hidden.has(t.id)), views).size, 0)
  }
})

test('A Git view cannot shadow another host, tree, kind or diff source', async () => {
  const {shadowedDiffPreviews} = await api
  for (const other of [
    {worktreeId: 'another'}, {executionHostId: 'remote'},
    {contentType: 'editor'}, {contentType: 'conflict-review'}, {contentType: 'agent-session'},
    {entityId: 'project::diff::staged::报名说明.txt'}, {groupId: ''}, {entityId: ''}
  ]) {
    const rows = [tab('a'), tab('b', other)]
    assert.equal(shadowedDiffPreviews(rows, {a: {}}).size, 0)
    assert.equal(shadowedDiffPreviews(rows, {b: {}}).size, 0)
  }
})

test('After a split is restored a live preview belongs to its own tab, never to empty copies in either pane', async () => {
  const {shadowedDiffPreviews} = await api
  const right = {groupId: 'right'}
  const entries = [tab('actual-left'), tab('actual-right', right),
                   tab('old-left'), tab('old-right', right), tab('viewless', {isPreview: false, label: ''})]
  const both = {'actual-left': {}, 'actual-right': {}}
  assert.deepEqual([...shadowedDiffPreviews(entries, both)].sort(), ['old-left', 'old-right', 'viewless'])
  assert.deepEqual([...shadowedDiffPreviews(entries, {'actual-right': {}})].sort(),
    ['actual-left', 'old-left', 'old-right', 'viewless'])
})

test('Two live views, no owner, named or pinned tabs and saved edits are left to the layout owner', async () => {
  const {shadowedDiffPreviews} = await api
  for (const views of [undefined, {}, {one: {}, two: {}}, {unrelated: {}}]) {
    assert.equal(shadowedDiffPreviews([tab('one'), tab('two')], views).size, 0)
  }
  for (const fields of [{isPinned: true}, {color: 'red'}, {customLabel: '留着对照'},
                        {isPreview: false, label: '已保留'}, {isPreview: undefined, label: '已保留'}]) {
    assert.equal(shadowedDiffPreviews([tab('one'), tab('two', fields)], {one: {}}).size, 0)
  }
  assert.equal(shadowedDiffPreviews([tab('dup'), tab('dup', {contentType: 'editor'}), tab('next')], {next: {}}).size, 0)
})
