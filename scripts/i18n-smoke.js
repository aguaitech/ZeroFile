// Real Electron window, simulated system preference changes, no real network or policy.
const { app, Menu } = require('electron')
const { setTimeout: delay } = require('node:timers/promises')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const assert = require('node:assert/strict')
const i18n = require('../src/i18n')
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zf-i18n-'))
app.setPath('userData', dir)
let primary = 'zh-Hans-CN',
  trayMenu
app.getPreferredSystemLanguages = () => [primary, 'ja-JP']
const peer = {
  verified: true,
  name: 'Office PC',
  node: '1234500000',
  network: '0000111122223333',
  ip: '10.1.2.3',
}
const state = {
  networks: [
    {
      name: 'Lab',
      ip: '10.1.2.12',
      id: peer.network,
      rule: { mode: 'whitelist', devices: {} },
      node: 'abcd123456',
      listening: true,
    },
  ],
  peers: [peer],
}
let deviceMenu
const originalPopup = Menu.prototype.popup
Menu.prototype.popup = function (options) {
  if (this.items.some((i) => i.type === 'radio' && i.label === i18n.t('addBlock'))) {
    deviceMenu = this
    return
  }
  return originalPopup.call(this, options)
}
const network = require('../src/network')
const file = path.join(dir, 'menu-policy.json')
const write = network.configure
write(peer.network, 'whitelist', undefined, file)
network.configure = (id, action, node) => {
  state.networks[0].rule = write(id, action, node, file)
}
require('../src/service').service = () => ({
  state: () => state,
  refresh: async () => {},
  close: () => {},
  browse: async () => ({
    path: dir,
    drives: ['/'],
    home: dir,
    parent: dir,
    items: [
      {
        name: 'report.csv',
        path: path.join(dir, 'report.csv'),
        mtime: 1711855529000,
        kind: 'file',
        size: 1536,
      },
    ],
  }),
})
const moduleTray = require('../src/tray')
const attach = moduleTray.attachTray
moduleTray.attachTray = (electron, win, ...args) =>
  attach(
    {
      ...electron,
      Menu: {
        buildFromTemplate(items) {
          trayMenu = electron.Menu.buildFromTemplate(items)
          return trayMenu
        },
      },
    },
    win,
    ...args,
  )
app.on('browser-window-created', (_, win) => {
  const wc = win.webContents
  const js = (code) => wc.executeJavaScript(code)
  const errors = []
  wc.on('console-message', (e) => {
    if (e.level === 'error') errors.push(e.message)
  })
  wc.once('did-finish-load', async () => {
    try {
      win.setSize(960, 650)
      wc.setBackgroundThrottling(false)
      for (let i = 0; i < 50 && !(await js('!!document.querySelector("#local .row")')); i++)
        await delay(40)
      await js(`document.querySelector('#local .row').click()
      tasks.set('a',{id:'a',start:Date.now(),source:'report.csv',direction:'get',status:'done',bytes:1024,done:true})
      document.querySelector('#settings').click()
      document.querySelector('.rule input').value='ab01'
      document.querySelector('.rule input').focus()`)
      for (const tag of [
        'en-US',
        'de-DE',
        'es-MX',
        'ja-JP',
        'fr-CA',
        'ko-KR',
        'pt-BR',
        'ru-RU',
        'zh-TW',
        'zh-CN',
        'fi-FI',
      ]) {
        primary = tag
        app.emit('browser-window-focus', {}, win)
        const { language, locale } = i18n.resolve(tag)
        const strings = require('../src/locales/' + language + '.json')
        for (let i = 0; i < 40 && (await js('document.documentElement.lang')) !== locale; i++)
          await delay(25)
        assert.equal(await js('document.documentElement.lang'), locale)
        const edit = Menu.getApplicationMenu().items.find((i) => i.role === 'editmenu')
        assert.equal(edit.label, strings.editMenu)
        assert.equal(edit.submenu.items[0].label, strings.undo)
        assert.equal(trayMenu.items[0].label, strings.trayOpen)
        assert.equal(trayMenu.items.at(-1).label, strings.trayQuit)
        const result = await js(`[document.querySelector('#settings').textContent,
          document.querySelector('.rule .mode .active').textContent,
          document.querySelector('#rules input').value,
          document.querySelector('#local .sel .filename').textContent,
          document.querySelector('.task .result').textContent,
          document.querySelector('#local .path').placeholder,
          document.querySelector('#local .date').textContent,
          document.querySelector('#local .transfer').textContent,
          document.querySelector('#remote .empty b').textContent,
          document.querySelector('#rules').scrollWidth<=document.querySelector('#rules').clientWidth,
          document.querySelector('#connect').scrollWidth<=document.querySelector('#connect').clientWidth,
          document.querySelector('#local .foot').scrollWidth<=document.querySelector('#local .foot').clientWidth]`)
        assert.deepEqual(
          result,
          [
            strings.access,
            strings.whitelist,
            'ab01',
            'report.csv',
            strings.done,
            strings.path,
            new Intl.DateTimeFormat(locale).format(1711855529000),
            strings.upload,
            strings.choosePeer,
            true,
            true,
            true,
          ],
          tag + ' ' + JSON.stringify(result),
        )
        if (tag === 'de-DE' || tag === 'fi-FI') {
          await delay(180)
          fs.writeFileSync('build/lang-' + tag + '.png', (await wc.capturePage()).toPNG())
        }
      }
      await js('document.querySelector("#rules").close()')
      for (const [key, rule] of [
        ['addBlock', 'deny'],
        ['addAllow', 'allow'],
        ['inherit', undefined],
      ]) {
        deviceMenu = null
        await js(
          `document.querySelector('#peers button').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,button:2}))`,
        )
        for (let i = 0; i < 50 && !deviceMenu; i++) await delay(20)
        const item = deviceMenu?.items.find((item) => item.label === i18n.t(key))
        assert(item?.enabled)
        item.click()
        assert.equal(network.policy(file)[peer.network].devices[peer.node], rule)
        for (
          let i = 0;
          i < 50 && (await js('state.networks[0].rule.devices["1234500000"]')) !== rule;
          i++
        )
          await delay(20)
        assert.equal(await js('state.networks[0].rule.devices["1234500000"]'), rule)
        assert.equal(await js('peer===null'), true)
      }
      console.log('Device context menu IPC, temporary policy and UI feedback passed')
      assert.deepEqual(errors, [])
      console.log('All languages, live switching, UI state, tray and English fallback passed')
      app.quit()
    } catch (e) {
      console.error(e, errors)
      app.exit(1)
    }
  })
})
setTimeout(() => app.exit(2), 18000).unref()
require('../src/main')
