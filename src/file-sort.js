'use strict'

// Shared by the sandboxed file panes and the CLI. Only sort listings, never
// change the order of the underlying network response or transfer queue.
const fileSort = {
  valid(key, order) {
    return ['name', 'size', 'mtime'].includes(key) && ['asc', 'desc'].includes(order)
  },
  next(key, current) {
    const reverse = current?.key === key ? current.order === 'asc' : key !== 'name'
    return { key, order: reverse ? 'desc' : 'asc' }
  },
  compare({ key, order }, locale) {
    const direction = order === 'asc' ? 1 : -1
    const names = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' })
    function byName(a, b) {
      return names.compare(a.name, b.name) || (a.name > b.name) - (a.name < b.name)
    }
    // Directory sizes are not recursive totals. Only compare displayed file sizes.
    const value =
      key === 'size' ? (item) => (item.kind === 'file' ? item.size : null) : (item) => item.mtime
    return (a, b) => {
      if ((a.kind === 'dir') !== (b.kind === 'dir')) return a.kind === 'dir' ? -1 : 1
      if (key === 'name') return direction * byName(a, b)
      const x = value(a),
        y = value(b)
      const hasX = Number.isFinite(x),
        hasY = Number.isFinite(y)
      if (hasX !== hasY) return hasX ? -1 : 1
      return hasX && x !== y ? direction * (x - y) : byName(a, b)
    }
  },
}
if (typeof module !== 'undefined') module.exports = fileSort
