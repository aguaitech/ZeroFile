const { test } = require('node:test')
const { EventEmitter } = require('node:events')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const os = require('node:os')
const { createHash } = require('node:crypto')
const { getUpdate, selectRelease, packageName, releases, api } = require('../src/updates')
const { updateController } = require('../src/update-controller')

const bytes = Buffer.from('verified package')
const hash = createHash('sha256').update(bytes).digest('hex')
const name = 'ZeroFile-macOS-arm64.zip'
const asset = { name, state: 'uploaded', size: bytes.length, digest: 'sha256:' + hash }
const release = { tag_name: 'v0.1.10', assets: [asset] }
const target = releases + '/download/' + release.tag_name + '/'
const opts = { platform: 'darwin', arch: 'arm64', version: '0.1.9' }
async function tmp(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'zf-update-'))
  t.after(() => fs.rm(dir, { recursive: true, force: true }))
  return dir
}
function mock(data, log = []) {
  return async (url, options) => {
    assert.equal(options.redirect, 'manual')
    assert.equal(options.credentials, 'omit')
    log.push(url)
    assert(Object.hasOwn(data, url), url)
    const response = data[url]
    return response instanceof Response ? response.clone() : new Response(response)
  }
}
const raw = JSON.stringify([release])
const redirect = (location) => new Response(null, { status: 302, headers: { location } })
test('select newest numeric stable version and exact platform, no downgrade', () => {
  const select = (rows) => selectRelease(rows, opts.version, opts.platform, opts.arch)
  assert.equal(select([]).status, 'noReleases')
  assert.equal(select([{ tag_name: '0.1.9' }]).status, 'upToDate')
  assert.equal(
    select([
      release,
      { tag_name: 'v2.0.0', prerelease: true },
      { tag_name: '2.0.1', draft: true },
      { tag_name: 'v2.0.0-rc1' },
      { tag_name: '../../0.1.12' },
      { tag_name: '0.1.8' },
    ]).tag,
    release.tag_name,
  )
  assert.equal(
    select([{ ...release, assets: [{ ...asset, name: 'other.zip' }] }]).status,
    'noPackage',
  )
  assert.equal(packageName('win32', 'x64'), 'ZeroFile-Windows-x64.zip')
  assert.equal(packageName('linux', 'arm64'), 'ZeroFile-Linux-arm64.tar.gz')
  assert.equal(packageName('linux', 'x64'), 'ZeroFile-Linux-x64.tar.gz')
  assert.equal(packageName('linux', 'ia32'), undefined)
})
test('verified download follows GitHub redirects, reuses cache and repairs corrupted cache', async (t) => {
  const cache = await tmp(t),
    log = []
  const cdn = 'https://release-assets.githubusercontent.com/example'
  const fetcher = mock({ [api]: raw, [target + name]: redirect(cdn), [cdn]: bytes }, log)
  const check = await getUpdate({ ...opts, cache, fetcher, checkOnly: true })
  assert.equal(check.status, 'available')
  assert.deepEqual(log, [api])
  const result = await getUpdate({ ...opts, cache, fetcher })
  assert.equal(result.status, 'downloaded')
  assert.deepEqual(await fs.readFile(result.file), bytes)
  assert.equal(result.file, path.join(cache, release.tag_name, name))
  await getUpdate({ ...opts, cache, fetcher })
  assert.equal(log.filter((x) => x === cdn).length, 1)
  await fs.writeFile(result.file, Buffer.alloc(bytes.length))
  await getUpdate({ ...opts, cache, fetcher })
  assert.deepEqual(await fs.readFile(result.file), bytes)
  assert.equal(log.filter((x) => x === cdn).length, 2)
})
test('reject unsigned, oversized, corrupt or redirected packages and clean up incomplete files', async (t) => {
  const cache = await tmp(t)
  const bad = [
    [{ ...asset, digest: null }, bytes],
    [{ ...asset, size: 1 }, bytes],
    [asset, Buffer.alloc(bytes.length)],
    [asset, redirect('http://github.com/bad')],
    [asset, redirect('https://github.com.example.org/file.zip')],
    [{ ...asset, size: 1024 ** 3 }, bytes],
  ]
  for (const [item, body] of bad) {
    const fetcher = mock({
      [api]: JSON.stringify([{ ...release, assets: [item] }]),
      [target + name]: body,
    })
    await assert.rejects(getUpdate({ ...opts, cache, fetcher }), { code: 'EINTEGRITY' })
  }
  assert.deepEqual(await fs.readdir(path.join(cache, release.tag_name)), [])
})
test('API rate limit uses the official latest release and checksum manifest', async (t) => {
  const cache = await tmp(t)
  const fallback = {
    [api]: new Response(null, { status: 403 }),
    [releases + '/latest']: redirect(releases + '/tag/v0.1.10'),
    [target + 'SHA256SUMS']: hash + '  ' + name + '\n',
    [target + name]: bytes,
  }
  const r = await getUpdate({ ...opts, cache, fetcher: mock(fallback) })
  assert.equal(r.status, 'downloaded')
  assert.deepEqual(await fs.readFile(r.file), bytes)
  const empty = await getUpdate({
    ...opts,
    cache,
    fetcher: mock({ ...fallback, [releases + '/latest']: redirect(releases) }),
  })
  assert.equal(empty.status, 'noReleases')
  await assert.rejects(
    getUpdate({
      ...opts,
      cache,
      fetcher: mock({
        ...fallback,
        [releases + '/latest']: redirect('https://github.com/else/other/releases/tag/v3.0.0'),
      }),
    }),
    { code: 'EUPDATE' },
  )
})
test('automatic and manual checks share a single download, stop on disable and clean timers on quit', async (t) => {
  const app = new EventEmitter()
  app.getPath = () => os.tmpdir()
  const statuses = []
  let calls = 0
  const updater = updateController(
    { app },
    (s) => statuses.push(s.status),
    async ({ signal, onProgress }) => {
      calls++
      onProgress(35, release.tag_name)
      return new Promise((_, reject) =>
        signal.addEventListener('abort', () => reject(signal.reason)),
      )
    },
  )
  const first = updater.checkNow()
  assert.equal(updater.checkNow(), first)
  await Promise.resolve()
  assert.equal(calls, 1)
  updater.automatic(false)
  await first
  assert.deepEqual(statuses, ['checking', 'downloading', 'idle'])
  app.emit('before-quit')
  await updater.checkNow()
  assert.equal(calls, 1)
})
