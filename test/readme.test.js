const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { supported } = require('../src/i18n')
test('README navigation covers the UI locales and all command examples agree', () => {
  const files = supported.map((code) =>
    path.resolve(__dirname, '..', code === 'en' ? 'README.md' : 'docs/README.' + code + '.md'),
  )
  const scripts = (s) => s.match(/```sh[\s\S]*?```/g)
  const reference = scripts(fs.readFileSync(files[0], 'utf8'))
  assert.equal(reference.length, 4)
  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8')
    const links = [...text.matchAll(/\]\(([^)]+\.md)\)/g)].map((m) =>
      path.resolve(path.dirname(file), m[1]),
    )
    assert.deepEqual(links.sort(), files.filter((f) => f !== file).sort(), file)
    assert.deepEqual(scripts(text), reference, file)
    assert(!text.includes('§') && !text.includes('¶'))
    for (const platform of [
      'macOS-arm64.zip',
      'Windows-x64.zip',
      'Linux-x64.tar.gz',
      'Linux-arm64.tar.gz',
    ])
      assert(text.includes('ZeroFile-' + platform))
  }
})
