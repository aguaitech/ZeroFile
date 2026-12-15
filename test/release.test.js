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
