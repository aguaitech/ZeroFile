const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { preferences } = require('../src/preferences')

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zf-preferences-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const calls = []
  let login = { openAtLogin: false, status: 'not-registered' }
  const app = {
    isPackaged: true,
    getPath: () => dir,
    getLoginItemSettings: () => login,
    setLoginItemSettings(opts) {
      calls.push(opts)
      login = { openAtLogin: opts.openAtLogin }
    },
  }
  return {
    dir,
    calls,
    app,
    setSystem: (v) => {
      login = v
    },
  }
}
for (const platform of ['darwin', 'win32'])
  test(platform + ' login item is opt-in and independent from silent launch', (t) => {
    const { dir, app, calls, setSystem } = fixture(t)
    const exe = 'C:\\Apps Folder\\ZeroFile.exe'
    const p = preferences(app, platform, exe)
    assert.deepEqual(p.read(), {
      login: false,
      approval: false,
      loginSupported: true,
      silent: false,
      autoUpdate: true,
    })
    p.set('silent', true)
    p.set('autoUpdate', false)
    assert.equal(calls.length, 0)
    assert.equal(p.set('login', true).login, true)
    assert.equal(calls.length, 1)
    assert.deepEqual(
      calls[0],
      platform === 'darwin'
        ? { openAtLogin: true }
        : { openAtLogin: true, enabled: true, name: 'ZeroFile', path: exe, args: [] },
    )
    const again = preferences(app, platform, exe)
    assert.equal(again.silent, true)
    assert.equal(again.read().autoUpdate, false)
    assert.equal(again.set('login', false).login, false)
    assert(again.silent)
    assert.equal(calls.length, 2)
    setSystem({ openAtLogin: platform === 'win32', executableWillLaunchAtLogin: false })
    assert(!again.read().login)
    assert.throws(() => again.set('login', 'true'))
    assert.throws(() => again.set('notASetting', true))
    assert.deepEqual(fs.readdirSync(dir), ['preferences.json'])
  })
test('macOS pending approval is distinguished from a working login item', (t) => {
  const { app, setSystem, calls } = fixture(t)
  setSystem({ openAtLogin: false, status: 'requires-approval' })
  const p = preferences(app, 'darwin')
  assert.equal(p.read().approval, true)
  assert.equal(calls.length, 0)
  app.setLoginItemSettings = () => {}
  assert.throws(() => p.set('login', false), { messageKey: 'loginFailed' })
})
test('a damaged preferences file or an unpackaged build cannot silently enroll', (t) => {
  const { dir, app, calls } = fixture(t)
  fs.writeFileSync(path.join(dir, 'preferences.json'), '{')
  app.isPackaged = false
  const p = preferences(app, 'darwin')
  assert.equal(p.silent, false)
  assert.equal(p.read().loginSupported, false)
  assert.throws(() => p.set('login', true), { messageKey: 'loginUnavailable' })
  assert.equal(calls.length, 0)
})
