// Real hidden BrowserWindow, tray and preference IPC. The OS login-item
// boundary and network responses are stubbed so this does not enroll Electron.
const { app, Menu } = require('electron')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const assert = require('node:assert/strict')
const { setTimeout: wait } = require('node:timers/promises')
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zf-startup-'))
app.setPath('userData', dir)
fs.writeFileSync(
  path.join(dir, 'preferences.json'),
  JSON.stringify({ silent: true, autoUpdate: true }),
)
app.getPreferredSystemLanguages = () => ['zh-Hans-CN']
let login = false,
  menu,
  serving = false,
  everShown = false
const prefs = require('../src/preferences')
const original = prefs.preferences
prefs.preferences = () =>
  original({
    isPackaged: true,
    getPath: () => dir,
    getLoginItemSettings: () => ({ openAtLogin: login, executableWillLaunchAtLogin: login }),
    setLoginItemSettings: (opts) => {
      login = opts.openAtLogin
    },
  })
const update = require('../src/update-controller')
const control = update.updateController
update.updateController = (electron, notify) =>
  control(electron, notify, async ({ onProgress }) => {
    onProgress(50, 'v1.2.3')
    await wait(50)
    return { status: 'downloaded', tag: 'v1.2.3' }
  })
const tray = require('../src/tray')
const attach = tray.attachTray
tray.attachTray = (electron, ...args) =>
  attach(
    { ...electron, Menu: { buildFromTemplate: (items) => (menu = Menu.buildFromTemplate(items)) } },
    ...args,
  )
require('../src/service').service = () => ({
  refresh: async () => {
    serving = true
  },
  close: () => {},
  state: () => ({ networks: [], peers: [] }),
  browse: async () => ({ path: dir, home: dir, drives: [], items: [] }),
})
async function until(fn) {
  for (let i = 0; i < 100; i++) {
    if (await fn()) return
    await wait(35)
  }
  throw Error('Timeout: ' + fn.toString())
}
app.on('browser-window-created', (_, win) => {
  const wc = win.webContents
  const js = (code) => wc.executeJavaScript(code)
  win.on('show', () => {
    everShown = true
  })
  wc.once('did-finish-load', async () => {
    try {
      await wait(1100)
      assert(serving && !login && !everShown && !win.isVisible())
      if (process.platform === 'darwin') assert(!app.dock.isVisible())
      console.log('Startup stayed hidden with service active')
      menu.items[1].click()
      await until(() => win.isVisible() && js('document.querySelector("#preferences").open'))
      const click = (id) => js('document.getElementById(' + JSON.stringify(id) + ').click()')
      await click('login')
      await until(() => login)
      await click('silent')
      await until(() => !JSON.parse(fs.readFileSync(path.join(dir, 'preferences.json'))).silent)
      assert(login)
      await click('login')
      await until(() => !login)
      await click('checkUpdate')
      await until(() => js('!document.getElementById("revealUpdate").hidden'))
      assert(menu.items[1].label.includes('v1.2.3'))
      assert(await js('document.getElementById("openPreferences").classList.contains("ready")'))
      await wait(300)
      fs.writeFileSync('build/startup-smoke.png', (await wc.capturePage()).toPNG())
      console.log(
        'Restore from tray, independent login and silent controls, verified update indicator passed',
      )
      app.quit()
    } catch (e) {
      console.error(e)
      app.exit(1)
    }
  })
})
setTimeout(() => app.exit(2), 15000).unref()
require('../src/main')
