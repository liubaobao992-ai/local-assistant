// Keep image bytes out of the desktop startup path. Only a deliberate click
// enters the host's upload queue, preserving its decoding order and undo state.
const loadPortraits = () => import('./studio-portrait-images.js').then(m => m.default)

function toPng(data) {
  const bytes = typeof Uint8Array.fromBase64 === 'function'
    ? Uint8Array.fromBase64(data)
    : Uint8Array.from(atob(data), c => c.charCodeAt(0))
  return new Blob([bytes], { type: 'image/png' })
}

export function createPortraits(React, load = loadPortraits) {
  const h = React.createElement
  return function StudioPortraits({ intake, autoSave }) {
    const [items, setItems] = React.useState(null)
    React.useEffect(() => {
      let active = true
      load().then(
        rows => { if (active) setItems(rows) },
        () => { if (active) setItems([]) }
      )
      return () => { active = false }
    }, [])

    if (items?.length === 0) {
      return h('p', { role: 'status', className: 'studio-portraits-error' },
        '内置头像暂时不可用，仍可上传图片。')
    }
    return h('div', {
      className: 'studio-portraits', role: 'group', 'aria-label': '角色头像',
      'aria-busy': items === null
    },
    h('div', { className: 'studio-portraits-heading' },
      h('span', null, '角色头像'),
      h('span', null, autoSave ? '选择即保存' : '仅更换图片')),
    h('div', { className: 'studio-portraits-grid' },
      items === null ? h('span', { role: 'status' }, '正在载入头像…') :
        items.map(({ id, role, name, png }) =>
          h('button', {
            key: id, type: 'button', title: name + ' · ' + role,
            'aria-label': '使用' + role + '头像「' + name + '」',
            onClick: () => intake.take(toPng(png))
          },
          h('img', { src: 'data:image/png;base64,' + png, alt: '', draggable: false, width: 44, height: 44 }),
          h('span', null, role))
        )
    ))
  }
}
