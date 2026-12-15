const fs = require('node:fs')
const path = require('node:path')
const { randomUUID } = require('node:crypto')
const { check } = require('./network')

// The OS owns the login item. Never register or re-enable it just because
// the app was opened, restored from the tray or updated.
function preferences(app, platform = process.platform, executable = process.execPath) {
  const file = path.join(app.getPath('userData'), 'preferences.json')
  const windows = platform === 'win32'
  const supported = app.isPackaged && (windows || platform === 'darwin')
  const loginOptions = windows ? { path: executable, args: [] } : {}
  let stored = {}
  try {
    stored = JSON.parse(fs.readFileSync(file, 'utf8')) || {}
  } catch (error) {
    // A missing or corrupt file must not leave the user with a hidden app.
    if (error.code !== 'ENOENT') stored = { autoUpdate: false }
  }
  let values = { silent: stored.silent === true, autoUpdate: stored.autoUpdate !== false }
  function read() {
    let login
    if (supported) {
      try {
        login = app.getLoginItemSettings(loginOptions)
      } catch {}
    }
    const approval = login?.status === 'requires-approval'
    return {
      ...values,
      approval,
      loginSupported: !!login,
      login:
        approval ||
        !!(windows
          ? login?.openAtLogin && login?.executableWillLaunchAtLogin !== false
          : login?.openAtLogin),
    }
  }
  function set(key, value) {
    check(typeof value === 'boolean' && ['login', 'silent', 'autoUpdate'].includes(key), 'invalid')
    if (key === 'login') {
      check(supported, 'loginUnavailable')
      app.setLoginItemSettings({
        ...loginOptions,
        openAtLogin: value,
        ...(windows ? { name: 'ZeroFile', enabled: value } : {}),
      })
      const actual = read()
      check(actual.loginSupported && actual.login === value, 'loginFailed')
      return actual
    }
    const next = { ...values, [key]: value }
    const tmp = file + '.' + randomUUID()
    fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
    try {
      fs.writeFileSync(tmp, JSON.stringify(next, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
      fs.renameSync(tmp, file)
      values = next
    } finally {
      fs.rmSync(tmp, { force: true })
    }
    return read()
  }
  return {
    read,
    set,
    get silent() {
      return values.silent
    },
  }
}
module.exports = { preferences }
