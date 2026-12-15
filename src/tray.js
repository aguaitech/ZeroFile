const { t, onChange } = require('./i18n')
const path = require('node:path')

// The same BrowserWindow owns the current selection and transfer history for
// the entire session. Only a real quit should destroy it or stop the service.
function attachTray(
  { app, Tray, Menu, nativeImage },
  win,
  platform = process.platform,
  { silent = false, openSettings } = {},
) {
  const mac = platform === 'darwin'
  const windows = platform === 'win32'
  const icon = nativeImage.createFromPath(
    path.join(__dirname, '..', 'ui', mac ? 'trayTemplate.png' : 'icon.png'),
  )
  if (icon.isEmpty()) throw new Error('ZeroFile: trayTemplate.png / icon.png')
  if (mac) icon.setTemplateImage(true)
  const tray = new Tray(mac ? icon : icon.resize({ width: 32, height: 32 }))
  let quitting = false
  let inBackground = silent
  let availableTag = null
  let dockCheck

  function show() {
    if (quitting || win.isDestroyed()) return
    if (inBackground) {
      inBackground = false
      if (mac) {
        clearTimeout(dockCheck)
        if (!app.dock.isVisible()) app.dock.show()
      }
      if (windows) win.setSkipTaskbar(false)
    }
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
  }
  function updateMenu() {
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: t('trayOpen'), click: show },
        ...(openSettings
          ? [
              {
                label: availableTag
                  ? t('updateReady', { version: availableTag })
                  : t('preferences') + '…',
                click() {
                  show()
                  openSettings()
                },
              },
            ]
          : []),
        { type: 'separator' },
        { label: t('trayQuit'), click: () => app.quit() },
      ]),
    )
  }
  try {
    tray.setToolTip('ZeroFile')
    updateMenu()
  } catch (error) {
    tray.destroy()
    throw error
  }
  tray.setUpdateReady = (tag) => {
    if (!tray.isDestroyed() && tag !== availableTag) {
      availableTag = tag
      updateMenu()
    }
  }
  const unsubscribe = onChange(updateMenu)
  win.on('close', (event) => {
    if (quitting || tray.isDestroyed()) return
    event.preventDefault()
    if (inBackground) return
    inBackground = true
    if (windows) win.setSkipTaskbar(true)
    win.hide()
    if (mac) {
      app.dock.hide()
      // Electron ignores dock.hide() for one second after dock.show().
      dockCheck = setTimeout(() => {
        if (inBackground && !quitting && app.dock.isVisible()) app.dock.hide()
      }, 1100)
    }
  })

  if (windows) tray.on('click', show)
  app.on('second-instance', show)
  if (mac)
    app.on('activate', () => {
      if (inBackground || win.isMinimized()) show()
    })
  app.on('before-quit', () => {
    quitting = true
    clearTimeout(dockCheck)
  })
  app.once('will-quit', () => {
    unsubscribe()
    if (!tray.isDestroyed()) tray.destroy()
  })
  return tray
}

module.exports = { attachTray }
