const electron = require('electron')
const { app, BrowserWindow, ipcMain, nativeImage } = electron
const { t, describe, trackSystem, snapshot, onChange } = require('./i18n')
const { openPeerMenu } = require('./peer-menu')
const { attachTray } = require('./tray')
const { preferences } = require('./preferences')
const { updateController } = require('./update-controller')
const path = require('node:path')
process.noAsar = true
const { conflictDialog } = require('./conflict-dialog')
const { conflictResolver } = require('./conflict')
const { service } = require('./service')
const { configure, check } = require('./network')
const { setup } = require('./drag')
const { randomUUID } = require('node:crypto')
const root = path.join(__dirname, '..')
const mac = process.platform === 'darwin'
if (!app.requestSingleInstanceLock()) app.quit()
else {
  const prefs = preferences(app)
  const silent = prefs.silent
  if (silent && mac) app.dock.hide()
  const s = service(),
    active = new Map()
  let win, askConflict
  function send(type, value) {
    if (win && !win.isDestroyed()) win.webContents.send(type, value)
  }
  async function transfer(job, dragBatch) {
    const id = job.id || randomUUID(),
      control = new AbortController()
    const start = Date.now()
    let last = 0,
      stats = {}
    const event = (extra) =>
      send('task', {
        id,
        start,
        direction: job.direction,
        source: job.paths[0],
        ...stats,
        ...extra,
      })
    check(active.size < 4, 'busy')
    active.set(id, control)
    event({ status: 'scanning' })
    let waiting = false
    const prompt = (details, signal) =>
      askConflict({ ...details, peer: job.peer, direction: job.direction }, signal)
    // Finder submits each selected file as a separate promise in the same drag.
    if (dragBatch) dragBatch.choose ??= conflictResolver(prompt)
    try {
      const result = await s.transfer(job, {
        onConflict: async (details, signal) => {
          waiting = true
          event({ status: 'awaitingConflict' })
          try {
            if (dragBatch)
              return { action: await dragBatch.choose({ ...details, multiple: true }, signal) }
            return await prompt(details, signal)
          } finally {
            waiting = false
          }
        },
        signal: control.signal,
        progress: (p) => {
          stats = p
          if (Date.now() - last > 90) {
            last = Date.now()
            event({ status: waiting ? 'awaitingConflict' : 'transferring' })
          }
        },
      })
      event({
        status: result.skipped.length ? 'partial' : 'done',
        skipped: result.skipped.length,
        done: true,
      })
      return result
    } catch (e) {
      event({
        status: control.signal.aborted ? 'paused' : null,
        error: describe(e),
        messageKey: e.messageKey,
        values: e.values,
        done: true,
        failed: true,
      })
      throw e
    } finally {
      active.delete(id)
    }
  }
  app.whenReady().then(async () => {
    if (process.platform === 'win32') app.setAppUserModelId('ZeroFile')
    trackSystem(app)
    ipcMain.on('zf:locale', (event) => {
      event.returnValue = snapshot()
    })
    const unsubscribe = onChange((language) => send('locale', language))
    app.once('will-quit', unsubscribe)
    const drag = setup(app, transfer, (msg) => send('notice', msg))
    const icon = nativeImage.createFromPath(path.join(root, 'ui', 'icon.png'))
    const initial = s.refresh()
    let tray
    const updates = updateController(electron, (update) => {
      send('update', update)
      tray?.setUpdateReady(update.status === 'downloaded' ? update.tag : null)
    })
    const localBuild =
      mac &&
      require('node:fs').existsSync(
        path.join(process.resourcesPath, '..', 'embedded.provisionprofile'),
      )
    const settings = () => ({
      ...prefs.read(),
      version: require('../package.json').version,
      localBuild,
      update: updates.state(),
    })
    const ops = {
      settings,
      preference: (key, value) => {
        prefs.set(key, value)
        if (key === 'autoUpdate') updates.automatic(value)
        return settings()
      },
      checkUpdate: updates.checkNow,
      showUpdate: updates.reveal,
      releases: updates.openRelease,
      state: async () => {
        await initial
        return s.state()
      },
      refresh: async () => {
        await s.rediscover()
        return s.state()
      },
      policy: async (id, mode, device) => {
        configure(id, mode, device)
        await s.refresh()
        return s.state()
      },
      peerMenu: (target) => openPeerMenu(electron.Menu, win, s, target, send),
      browse: s.browse,
      connect: s.connect,
      transfer: (job) => transfer(job),
      pause: (id) => active.get(id)?.abort(),
      drag,
      localDrag: (files) =>
        win.webContents.startDrag({
          file: files[0],
          files,
          icon: icon.resize({ width: 38, height: 38 }),
        }),
    }
    ipcMain.handle('zf', async (event, op, ...args) => {
      check(event.senderFrame === win.webContents.mainFrame && Object.hasOwn(ops, op), 'invalid')
      try {
        return await ops[op](...args)
      } catch (e) {
        e.message = describe(e)
        throw e
      }
    })
    win = new BrowserWindow({
      width: 1230,
      height: 795,
      minWidth: 960,
      minHeight: 610,
      show: false,
      skipTaskbar: silent && !mac,
      title: 'ZeroFile',
      icon,
      backgroundColor: '#f4f6fb',
      ...(mac
        ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 21 } }
        : { autoHideMenuBar: true }),
      webPreferences: {
        preload: path.join(__dirname, 'preload.js'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        webviewTag: false,
      },
    })
    askConflict = conflictDialog(electron.dialog, win)
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (e) => e.preventDefault())
    win.webContents.session.setPermissionRequestHandler((_, __, cb) => cb(false))
    require('./menu').installMenu(electron)
    try {
      tray = attachTray(electron, win, process.platform, {
        silent,
        openSettings: () => send('open-settings'),
      })
    } catch (error) {
      // Leave normal close-to-quit behavior intact without a way to reopen.
      win.webContents.once('did-finish-load', () =>
        send('notice', t('trayError') + ' ' + error.message),
      )
    }
    if (!tray && silent) {
      if (mac) app.dock.show()
      else win.setSkipTaskbar(false)
    }
    if (!silent || !tray) win.once('ready-to-show', () => win.show())
    await win.loadFile(path.join(root, 'ui', 'index.html'))
    if (app.isPackaged && prefs.read().autoUpdate) updates.automatic(true)
  })
  app.on('window-all-closed', () => app.quit())
  app.on('before-quit', () => {
    for (const c of active.values()) c.abort()
    s.close()
  })
}
