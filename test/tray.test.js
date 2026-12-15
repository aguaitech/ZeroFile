const { test } = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const { attachTray } = require('../src/tray')

function fixture(platform) {
  const app = new EventEmitter(),
    win = new EventEmitter()
  const icon = { isEmpty: () => false, resize: () => icon, setTemplateImage() {} }
  const state = { visible: true, dock: true, taskbar: true, closed: false }
  app.dock = {
    isVisible: () => state.dock,
    hide() {
      state.dock = false
    },
    show() {
      state.dock = true
    },
  }
  win.isDestroyed = () => state.closed
  win.isMinimized = () => false
  win.setSkipTaskbar = (skip) => {
    state.taskbar = !skip
  }
  win.hide = () => {
    state.visible = false
  }
  win.show = () => {
    state.visible = true
  }
  win.focus = () => {}
  win.close = () => {
    let prevented = false
    win.emit('close', {
      preventDefault() {
        prevented = true
      },
    })
    if (!prevented) state.closed = true
  }
  app.quit = () => {
    app.emit('before-quit')
    win.close()
    if (state.closed) app.emit('will-quit')
  }
  class Tray extends EventEmitter {
    setToolTip() {}
    setContextMenu(menu) {
      this.menu = menu
    }
    isDestroyed() {
      return !!this.disposed
    }
    destroy() {
      this.disposed = true
    }
  }
  const tray = attachTray(
    {
      app,
      Tray,
      Menu: { buildFromTemplate: (items) => items },
      nativeImage: { createFromPath: () => icon },
    },
    win,
    platform,
  )
  return { app, win, state, tray }
}

for (const platform of ['darwin', 'win32']) {
  test(platform + ' closes to tray, reopens the same window and quits explicitly', () => {
    const { app, win, state, tray } = fixture(platform)
    const icon = platform === 'darwin' ? 'dock' : 'taskbar'
    for (const open of [
      () => tray.menu[0].click(),
      () => app.emit('second-instance'),
      () => (platform === 'darwin' ? app.emit('activate') : tray.emit('click')),
    ]) {
      win.close()
      assert.equal(state.visible, false)
      assert.equal(state.closed, false)
      assert.equal(state[icon], false)
      open()
      assert.equal(state.visible, true)
      assert.equal(state[icon], true)
    }
    win.close()
    tray.menu.at(-1).click()
    assert.equal(state.closed, true)
    assert.equal(tray.isDestroyed(), true)
  })
}
