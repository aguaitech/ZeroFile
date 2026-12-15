const { t, onChange } = require('./i18n')

// Keep Electron's native roles and keyboard shortcuts when translating labels.
function installMenu({ Menu, app }) {
  const mac = process.platform === 'darwin'
  const item = (role, key = role) => ({ role, label: t(key) })
  const separator = { type: 'separator' }
  function rebuild() {
    const edit = [item('undo'), item('redo'), separator, item('cut'), item('copy'), item('paste')]
    if (mac) edit.push(item('pasteAndMatchStyle'))
    edit.push(item('delete'), item('selectAll'))
    if (mac)
      edit.push(
        separator,
        {
          label: t('substitutions'),
          submenu: [
            item('showSubstitutions'),
            separator,
            item('toggleSmartQuotes'),
            item('toggleSmartDashes'),
            item('toggleTextReplacement'),
          ],
        },
        { label: t('speech'), submenu: [item('startSpeaking'), item('stopSpeaking')] },
      )
    const entries = []
    if (mac)
      entries.push({
        role: 'appMenu',
        label: 'ZeroFile',
        submenu: [
          item('about'),
          separator,
          item('services'),
          separator,
          item('hide'),
          item('hideOthers'),
          item('unhide'),
          separator,
          item('quit', 'trayQuit'),
        ],
      })
    entries.push(
      { role: 'editMenu', label: t('editMenu'), submenu: edit },
      {
        role: 'windowMenu',
        label: t('windowMenu'),
        submenu: mac
          ? [item('minimize'), item('zoom'), separator, item('front')]
          : [item('minimize'), item('close'), separator, item('quit', 'trayQuit')],
      },
    )
    Menu.setApplicationMenu(Menu.buildFromTemplate(entries))
  }
  rebuild()
  app.once('will-quit', onChange(rebuild))
}
module.exports = { installMenu }
