const english = require('./locales/en.json')
const supported = ['en', 'zh-Hans', 'zh-Hant', 'ja', 'ko', 'de', 'fr', 'es', 'pt', 'ru']
let current = { language: 'en', locale: 'en', messages: english }
const listeners = new Set()

// Language is the system's first UI preference. Keep the region for dates
// and numbers; never substitute a second preference for an unsupported first.
function resolve(tag) {
  try {
    const loc = new Intl.Locale(tag.replaceAll('_', '-').split(/[.@]/)[0])
    const language = loc.language === 'zh' ? 'zh-' + loc.maximize().script : loc.language
    if (supported.includes(language)) return { language, locale: loc.baseName }
  } catch {}
  return { language: 'en', locale: 'en' }
}
function setLanguage(tag) {
  const { language, locale } = resolve(tag)
  if (locale === current.locale) return
  const messages = { ...english, ...require('./locales/' + language + '.json') }
  current = { language, locale, messages }
  for (const fn of listeners) fn(current)
}
function onChange(fn) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}
function trackSystem(app) {
  const update = () => {
    let tag
    try {
      tag = app.getPreferredSystemLanguages()[0] || app.getSystemLocale()
    } catch {}
    setLanguage(tag)
  }
  update()
  const timer = setInterval(update, 5000)
  timer.unref()
  app.on('browser-window-focus', update)
  app.once('will-quit', () => {
    clearInterval(timer)
    app.off('browser-window-focus', update)
  })
}
function cliLanguage() {
  if (process.platform === 'linux') {
    const { LC_ALL, LC_MESSAGES, LANG } = process.env
    return LC_ALL || LC_MESSAGES || LANG || 'en'
  }
  const { execFileSync } = require('node:child_process')
  const options = {
    encoding: 'utf8',
    windowsHide: true,
    timeout: 2000,
    stdio: ['ignore', 'pipe', 'ignore'],
  }
  try {
    if (process.platform === 'darwin') {
      const languages = execFileSync('/usr/bin/defaults', ['read', '-g', 'AppleLanguages'], options)
      const tag = languages.match(/[a-zA-Z]{2,3}(?:[-_][a-zA-Z0-9]+)*/)?.[0]
      if (tag) return tag
    }
    if (process.platform === 'win32') {
      const exe = require('node:path').join(
        process.env.SystemRoot,
        'System32',
        'WindowsPowerShell',
        'v1.0',
        'powershell.exe',
      )
      const tag = execFileSync(
        exe,
        ['-NoProfile', '-NonInteractive', '-Command', '(Get-WinUserLanguageList)[0].LanguageTag'],
        options,
      ).trim()
      if (tag) return tag
    }
  } catch {}
  return Intl.DateTimeFormat().resolvedOptions().locale
}
function t(key, values = {}) {
  const text = Object.hasOwn(current.messages, key) ? current.messages[key] : key
  return text.replace(/\{(\w+)\}/g, (match, name) => values[name] ?? match)
}
function failure(key, code, values = {}) {
  return Object.assign(new Error(t(key, values)), { code, messageKey: key, values })
}
const systemKeys = {
  EACCES: 'permission',
  EPERM: 'permission',
  ENOENT: 'notFound',
  ENOSPC: 'noSpace',
  ECONNREFUSED: 'unreachable',
  EHOSTUNREACH: 'unreachable',
  ENETUNREACH: 'unreachable',
  ETIMEDOUT: 'timeout',
  EADDRINUSE: 'portUsed',
  ZF_DRAG_HOLD: 'holdDrag',
  ZF_DRAG_EMPTY: 'selectFiles',
}
function describe(e) {
  if (e.messageKey && Object.hasOwn(english, e.messageKey)) return t(e.messageKey, e.values)
  const key = systemKeys[e.code]
  return key ? t(key) + ' (' + e.code + ')' + (e.path ? ' ' + e.path : '') : e.message
}
module.exports = {
  supported,
  resolve,
  setLanguage,
  onChange,
  trackSystem,
  cliLanguage,
  t,
  failure,
  describe,
  snapshot: () => current,
}
