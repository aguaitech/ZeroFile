const { test } = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const fs = require('node:fs')
const path = require('node:path')
const i18n = require('../src/i18n')
const en = require('../src/locales/en.json')
const tokens = (text) => text.match(/\{\w+\}/g)?.sort() || []

test('all locales have matching keys and parameters', () => {
  for (const language of i18n.supported) {
    const catalog = require('../src/locales/' + language + '.json')
    assert.deepEqual(Object.keys(catalog).sort(), Object.keys(en).sort(), language)
    for (const [key, text] of Object.entries(catalog)) {
      assert(text.trim(), language + ' ' + key)
      assert.deepEqual(tokens(text), tokens(en[key]), language + ' ' + key)
    }
  }
  const html = fs.readFileSync(path.join(__dirname, '../ui/index.html'), 'utf8')
  for (const match of html.matchAll(/data-(?:text|title|placeholder|aria-label)="([^"]+)"/g))
    assert(Object.hasOwn(en, match[1]), match[1])
})

test('script, region, malformed and unsupported locale handling', () => {
  for (const [tag, expected] of [
    ['zh', 'zh-Hans'],
    ['zh_CN.UTF-8', 'zh-Hans'],
    ['zh-Hans-HK', 'zh-Hans'],
    ['zh-Hant-CN', 'zh-Hant'],
    ['zh-HK', 'zh-Hant'],
    ['zh-MO', 'zh-Hant'],
    ['zh-TW', 'zh-Hant'],
    ['fr-CA', 'fr'],
    ['pt_BR', 'pt'],
    ['es-419', 'es'],
    ['de-CH', 'de'],
    ['en-GB', 'en'],
    ['it-IT', 'en'],
    ['ar-EG', 'en'],
    ['bogus$$', 'en'],
    [null, 'en'],
    ['', 'en'],
  ])
    assert.equal(i18n.resolve(tag).language, expected, tag)
  assert.equal(i18n.resolve('fr_CA').locale, 'fr-CA')
})

test('system changes use the primary language without falling through to a secondary preference', () => {
  const app = new EventEmitter()
  let tags = ['zh-Hant-HK', 'de']
  app.getPreferredSystemLanguages = () => tags
  app.getSystemLocale = () => 'de-DE'
  const notifications = []
  const stop = i18n.onChange(({ language }) => notifications.push(language))
  i18n.trackSystem(app)
  assert.equal(i18n.t('access'), '存取權限')
  tags = ['de-AT']
  app.emit('browser-window-focus')
  tags = ['fi-FI', 'zh-Hans']
  app.emit('browser-window-focus')
  assert.equal(i18n.t('access'), 'Permissions')
  assert.deepEqual(notifications, ['zh-Hant', 'de', 'en'])
  app.emit('will-quit')
  stop()
})

test('remote errors use the receiver language and preserve paths and machine codes', () => {
  i18n.setLanguage('de-DE')
  const err = i18n.failure('exists', 'EEXIST', { path: 'C:\\{path}\\資料.txt' })
  i18n.setLanguage('en')
  assert.equal(
    i18n.describe(JSON.parse(JSON.stringify(err))),
    en.exists.replace('{path}', 'C:\\{path}\\資料.txt'),
  )
  assert.equal(err.code, 'EEXIST')
  assert.equal(
    i18n.describe({ message: 'legacy remote error', messageKey: 'unknown' }),
    'legacy remote error',
  )
})
