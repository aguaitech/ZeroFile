const { test } = require('node:test')
const assert = require('node:assert/strict')
const { verifyVersion } = require('../scripts/verify-release')
const version = '0.1.10'
const lock = { version, packages: { '': { version } } }
test('the release tag has to match the package and lockfile exactly', () => {
  const push = { GITHUB_EVENT_NAME: 'push', GITHUB_REF_TYPE: 'tag', GITHUB_REF_NAME: 'v0.1.10' }
  verifyVersion(push, version, lock)
  verifyVersion({ GITHUB_EVENT_NAME: 'workflow_dispatch' }, version, lock)
  for (const tag of ['v0.1.9', 'v0.1.10-beta', 'v0.1.10/other', '0.1.10']) {
    assert.throws(() => verifyVersion({ ...push, GITHUB_REF_NAME: tag }, version, lock))
  }
  assert.throws(() => verifyVersion(push, version, { ...lock, version: '0.1.9' }))
  assert.throws(() => verifyVersion({ ...push, GITHUB_REF_TYPE: 'branch' }, version, lock))
})

test('only the signed Mac archive carries the profile and native neighbor module', () => {
  const { verifySigningFiles } = require('../scripts/verify-release')
  const mac = 'ZeroFile-macOS-arm64.zip'
  const files = [
    'ZeroFile.app/Contents/embedded.provisionprofile',
    'ZeroFile.app/Contents/Resources/app/build/Neighbor.node',
  ]
  verifySigningFiles(files, mac, true)
  verifySigningFiles([], mac, false)
  assert.throws(() => verifySigningFiles(files, mac, false))
  assert.throws(() => verifySigningFiles(files, 'ZeroFile-Windows-x64.zip', true))
  for (const file of files) {
    assert.throws(() => verifySigningFiles([file], mac, true))
    assert.throws(() => verifySigningFiles([...files, file], mac, true))
  }
  for (const extra of [
    'dev.provisionprofile',
    'ZeroFile.app/Contents/Resources/local-development-build',
    'key.p12',
    'private.p8',
    'local-sign/identity.txt',
    'foo/Neighbor.node',
    'sign.keychain-db',
  ])
    assert.throws(() => verifySigningFiles([...files, extra], mac, true))
})
