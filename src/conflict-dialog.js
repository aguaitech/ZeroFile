const { once } = require('node:events')
const { t, snapshot } = require('./i18n')

// One sheet per window. The caller, not this queue, owns the batch choice.
function conflictDialog(dialog, win) {
  let pending = Promise.resolve()
  return (details, signal) => {
    const next = pending.then(async () => {
      signal.throwIfAborted()
      if (!win.isVisible()) await once(win, 'show', { signal })
      signal.throwIfAborted()
      const { source, existing, dest, multiple, direction, peer } = details
      const { locale } = snapshot()
      const bytes = new Intl.NumberFormat(locale)
      const modified = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'medium' })
      const actions = ['skip', 'rename']
      if (existing.revision) actions.push('overwrite')
      const safe = (s) => String(s).replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, '�')
      const info = (f) => bytes.format(f.size) + ' B · ' + modified.format(f.mtime)
      const detail = [
        t(direction === 'get' ? 'download' : 'upload') + ' · ' + safe(peer.ip),
        t('incoming') + ' · ' + info(source),
        safe(source.path),
        '',
        t('existing') + ' · ' + info(existing),
        safe(dest),
        '',
        t('renameHint'),
        existing.revision ? t('overwriteHint') : t('upgradeTarget'),
      ].join('\n')
      const { response, checkboxChecked } = await dialog.showMessageBox(win, {
        type: 'question',
        title: 'ZeroFile',
        message: t('conflictTitle', { name: safe(existing.name) }),
        detail,
        buttons: actions.map((key) => t(key)),
        defaultId: 0,
        cancelId: 0,
        ...(multiple ? { checkboxLabel: t('applyAll'), checkboxChecked: false } : {}),
        signal,
        noLink: true,
      })
      signal.throwIfAborted()
      return { action: actions[response] || 'skip', applyAll: multiple && checkboxChecked }
    })
    pending = next.then(
      () => {},
      () => {},
    )
    return next
  }
}
module.exports = { conflictDialog }
