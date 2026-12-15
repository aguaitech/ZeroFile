const path = require('node:path')
const fs = require('node:fs')
const { execFileSync } = require('node:child_process')
const assert = require('node:assert/strict')
const { packageName } = require('../src/updates')
const names = [
  ['darwin', 'arm64'],
  ['win32', 'x64'],
  ['linux', 'arm64'],
  ['linux', 'x64'],
].map((args) => packageName(...args))

function verifyVersion(env, version, lock) {
  assert.match(version, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/)
  assert.equal(lock.version, version)
  assert.equal(lock.packages[''].version, version)
  if (env.GITHUB_EVENT_NAME === 'push') {
    assert.equal(env.GITHUB_REF_TYPE, 'tag')
    assert.equal(env.GITHUB_REF_NAME, 'v' + version, 'The release tag must match package.json')
  }
}

function verifySigningFiles(listing, name, signed) {
  const allowed =
    signed && name === packageName('darwin', 'arm64')
      ? [
          'ZeroFile.app/Contents/embedded.provisionprofile',
          'ZeroFile.app/Contents/Resources/app/build/Neighbor.node',
        ]
      : []
  for (const entry of allowed)
    assert.equal(listing.filter((file) => file === entry).length, 1, 'Expected one ' + entry)
  assert(
    !listing.some(
      (entry) =>
        !allowed.includes(entry) &&
        /(^|\/)(embedded\.provisionprofile|Neighbor\.node|identity\.txt|team\.txt|policy\.json|preferences\.json|local-sign|local-development-build|\.env|[^/]+\.(?:p12|pfx|pem|key|mobileprovision|provisionprofile|cer|p8|certSigningRequest|keychain-db))(\/|$)/i.test(
          entry,
        ),
    ),
    'Private development files in ' + name,
  )
}

function verifyArchives(dir, version, signed = false) {
  const manifest = fs.readFileSync(path.join(dir, 'SHA256SUMS'), 'utf8').trim().split(/\r?\n/)
  assert.deepEqual(
    manifest
      .map((line) => {
        assert.match(line, /^[a-f0-9]{64}  [\w.-]+$/)
        return line.slice(66)
      })
      .sort(),
    [...names].sort(),
  )
  for (const name of names) {
    const archive = path.join(dir, name)
    const zip = name.endsWith('.zip')
    const listing = execFileSync(zip ? 'unzip' : 'tar', [zip ? '-Z1' : '-tzf', archive], {
      encoding: 'utf8',
      maxBuffer: 8 * 1024 * 1024,
    }).split('\n')
    verifySigningFiles(listing, name, signed)
    const root = zip
      ? name.includes('macOS')
        ? 'ZeroFile.app/Contents/Resources/app'
        : 'ZeroFile-Windows-x64/resources/app'
      : name.replace('.tar.gz', '')
    for (const entry of ['src/updates.js', 'src/cli.js', 'src/locales/en.json'])
      assert(listing.includes(root + '/' + entry), name + ' missing ' + entry)
    const data = execFileSync(
      zip ? 'unzip' : 'tar',
      [zip ? '-p' : '-xOzf', archive, root + (zip ? '/package.json' : '/VERSION')],
      { encoding: 'utf8' },
    )
    assert.equal(zip ? JSON.parse(data).version : data.trim(), version)
  }
}
if (require.main === module) {
  const { version } = require('../package.json')
  verifyVersion(process.env, version, require('../package-lock.json'))
  if (['archives', 'signed'].includes(process.argv[2]))
    verifyArchives('dist', version, process.argv[2] === 'signed')
  console.log('Verified ZeroFile', version, process.argv[2])
}
module.exports = { verifyVersion, verifyArchives, verifySigningFiles }
