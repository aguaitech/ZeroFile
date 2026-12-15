// Exercise the real BrowserWindow, Tray and Dock. No ZeroTier service or user data.
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const assert = require('node:assert/strict')
const { setTimeout: wait } = require('node:timers/promises')
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zf-tray-'))
app.setPath('userData', dir)
const mac = process.platform === 'darwin'
let menu,
  tray,
  stopped = false,
  finished = false
let finishTransfer
const pending = new Promise((resolve) => {
  finishTransfer = resolve
})
require('../src/service').service = () => ({
  refresh: async () => {},
  browse: async () => ({ path: dir, drives: [], items: [] }),
  state: () => ({ networks: [], peers: [] }),
  transfer: async (_, options) => {
    await pending
    options.signal.throwIfAborted()
    return { skipped: [] }
  },
  close() {
    stopped = true
  },
})
const integration = require('../src/tray')
const attach = integration.attachTray
integration.attachTray = (electron, win, ...args) => {
  const Menu = {
    buildFromTemplate(items) {
      return (menu = electron.Menu.buildFromTemplate(items))
    },
  }
  tray = attach({ ...electron, Menu }, win, ...args)
  return tray
}
async function until(condition) {
  for (let n = 0; n < 100; n++) {
    if (condition()) return
    await wait(35)
  }
  throw new Error('Timed out: ' + condition)
}
app.on('browser-window-created', (_, win) => {
  win.webContents.once('did-finish-load', async () => {
    try {
      await until(() => win.isVisible())
      assert(tray && !tray.isDestroyed())
      const result = win.webContents.executeJavaScript(
        "zf.call('transfer',{paths:['sample'],direction:'get'})",
      )
      await wait(100)
      win.close()
      await until(() => !win.isVisible() && (!mac || !app.dock.isVisible()))
      assert(!win.isDestroyed() && !stopped)
      finishTransfer()
      assert.deepEqual(await result, { skipped: [] })
      console.log('Closed to background, transfer completed')
      menu.items[0].click()
      await until(() => win.isVisible() && (!mac || app.dock.isVisible()))
      assert.equal(BrowserWindow.getAllWindows().length, 1)
      console.log('Restored same window and application icon')
      win.close()
      await until(() => !win.isVisible() && (!mac || !app.dock.isVisible()))
      app.emit('second-instance')
      await until(() => win.isVisible() && (!mac || app.dock.isVisible()))
      win.close()
      menu.items[0].click()
      await wait(1300)
      assert(win.isVisible() && (!mac || app.dock.isVisible()))
      console.log('Rapid close/reopen kept the application icon visible')
      win.close()
      await until(() => !win.isVisible() && (!mac || !app.dock.isVisible()))
      app.once('will-quit', () => {
        assert(stopped && tray.isDestroyed() && win.isDestroyed())
        finished = true
        console.log('Explicit quit released tray, window and service')
      })
      menu.items.at(-1).click()
    } catch (e) {
      console.error(e, win.isVisible(), app.dock?.isVisible())
      app.exit(1)
    }
  })
})
app.on('quit', () => {
  if (!finished) process.exitCode = 1
})
setTimeout(() => app.exit(2), 16000).unref()
require('../src/main')
