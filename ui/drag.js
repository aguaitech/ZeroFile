'use strict'

// Keep one gesture while the pointer is inside the window. Crossing the window
// boundary hands the still-pressed mouse to Finder / Explorer exactly once.
function fileDrags({ itemsLabel, destination, transfer, exportFiles }) {
  const preview = document.createElement('div')
  preview.className = 'drag-preview'
  preview.hidden = true
  document.body.append(preview)
  let gesture, highlighted, scrollFrame

  function clearTarget() {
    highlighted?.pane.classList.remove('drop')
    highlighted?.folder?.classList.remove('drop-folder')
    highlighted = null
    cancelAnimationFrame(scrollFrame)
  }
  function hover(x, y, fromRemote) {
    const hit = document.elementFromPoint(x, y)
    const target = destination(hit, fromRemote)
    clearTarget()
    if (!target) return
    highlighted = target
    target.pane.classList.add('drop')
    target.folder?.classList.add('drop-folder')
    const list = hit?.closest('.list')
    if (!list) return
    const rect = list.getBoundingClientRect()
    const dy = y < rect.top + 24 ? -7 : y > rect.bottom - 24 ? 7 : 0
    if (dy)
      scrollFrame = requestAnimationFrame(() => {
        const prev = list.scrollTop
        list.scrollTop += dy
        if (prev !== list.scrollTop) hover(x, y, fromRemote)
      })
  }
  function cancel() {
    const g = gesture
    gesture = null
    if (g?.row.hasPointerCapture(g.id)) g.row.releasePointerCapture(g.id)
    clearTarget()
    preview.hidden = true
    document.body.classList.remove('dragging')
  }
  function start(event, fromRemote, getItems) {
    if (event.button !== 0 || !event.isPrimary || gesture) return
    const row = event.currentTarget
    row.setPointerCapture(event.pointerId)
    gesture = {
      id: event.pointerId,
      row,
      fromRemote,
      getItems,
      x: event.clientX,
      y: event.clientY,
    }
  }
  window.addEventListener('pointermove', (event) => {
    const g = gesture
    if (!g || event.pointerId !== g.id) return
    if (!g.row.isConnected) return cancel()
    const { clientX: x, clientY: y } = event
    if (!g.items) {
      if (Math.hypot(x - g.x, y - g.y) < 5) return
      g.items = g.getItems()
      if (!g.items.length) return cancel()
      preview.textContent = g.items.length === 1 ? g.items[0].name : itemsLabel(g.items.length)
      preview.hidden = false
      document.body.classList.add('dragging')
    }
    if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) {
      cancel()
      exportFiles(g.fromRemote, g.items)
      return
    }
    preview.style.transform = 'translate(' + (x + 14) + 'px,' + (y + 14) + 'px)'
    hover(x, y, g.fromRemote)
  })
  window.addEventListener('pointerup', (event) => {
    const g = gesture
    if (!g || event.pointerId !== g.id) return
    const hit = document.elementFromPoint(event.clientX, event.clientY)
    const target = g.items && g.row.isConnected && destination(hit, g.fromRemote)
    cancel()
    if (!g.items) return
    // A captured pointer can still synthesize a click on its source after drop.
    const swallow = (e) => e.stopImmediatePropagation()
    window.addEventListener('click', swallow, { capture: true, once: true })
    setTimeout(() => window.removeEventListener('click', swallow, true), 0)
    if (target)
      transfer(
        g.fromRemote,
        g.items.map((i) => i.path),
        target.dir,
      )
  })
  for (const event of ['pointercancel', 'lostpointercapture']) {
    window.addEventListener(event, (e) => {
      if (gesture?.id === e.pointerId) cancel()
    })
  }
  window.addEventListener('blur', cancel)
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') cancel()
  })

  // System file drags enter with native File objects. A drop over a folder and
  // a drop on the pane background use the same destination logic as above.
  document.addEventListener('dragover', (e) => {
    e.preventDefault()
    if (!e.dataTransfer.types.includes('Files')) return
    hover(e.clientX, e.clientY, false)
    e.dataTransfer.dropEffect = highlighted ? 'copy' : 'none'
  })
  document.addEventListener('dragleave', (e) => {
    if (!e.relatedTarget) clearTarget()
  })
  document.addEventListener('drop', (e) => {
    e.preventDefault()
    clearTarget()
    const target = destination(e.target, false)
    if (!target) return
    const paths = zf.paths([...e.dataTransfer.files])
    if (paths.length) transfer(false, paths, target.dir)
  })
  return start
}
