// Old diff previews survive on disk without their in-memory view. A live
// view may reopen the same entity in a different split. Keep each tab with
// its own view, not the empty records that happen to share that entity.
export function shadowedDiffPreviews(entries, views) {
  const hidden = new Set()
  if (!views || !entries.some(tab => tab.contentType === 'diff')) return hidden
  const seen = new Set()
  const ambiguous = new Set()
  const live = new Set()
  for (const tab of entries) {
    if (seen.has(tab.id)) ambiguous.add(tab.id)
    seen.add(tab.id)
    if (tab.contentType !== 'diff' || !views[tab.id] || !tab.groupId || !tab.entityId) continue
    live.add(JSON.stringify([tab.worktreeId, tab.executionHostId, tab.entityId]))
  }
  if (!live.size) return hidden
  for (const tab of entries) {
    if (tab.contentType !== 'diff' || !tab.groupId || (!tab.isPreview && tab.label) || tab.isPinned || tab.customLabel ||
        tab.color || views[tab.id] || ambiguous.has(tab.id)) continue
    if (live.has(JSON.stringify([tab.worktreeId, tab.executionHostId, tab.entityId]))) {
      hidden.add(tab.id)
    }
  }
  return hidden
}
