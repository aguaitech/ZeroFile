const fs = require('node:fs/promises')
const { createReadStream } = require('node:fs')
const { createHash, randomUUID } = require('node:crypto')
const path = require('node:path')
const { Transform, Readable } = require('node:stream')
const { pipeline } = require('node:stream/promises')
const { failure } = require('./i18n')
const repo = 'aguaitech/ZeroFile'
const releases = 'https://github.com/' + repo + '/releases'
const api = 'https://api.github.com/repos/' + repo + '/releases?per_page=100'
const maxSize = 512 * 1024 * 1024
const digestPattern = /^sha256:([a-f0-9]{64})$/i

function parseVersion(tag) {
  const match = typeof tag === 'string' && tag.match(/^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/)
  if (!match) return null
  const parts = match.slice(1).map(Number)
  return parts.every(Number.isSafeInteger) ? parts : null
}
function compare(a, b) {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2]
}
function packageName(platform, arch) {
  if (!['arm64', 'x64'].includes(arch)) return
  if (platform === 'darwin') return 'ZeroFile-macOS-' + arch + '.zip'
  if (platform === 'win32' && arch === 'x64') return 'ZeroFile-Windows-x64.zip'
  if (platform === 'linux') return 'ZeroFile-Linux-' + arch + '.tar.gz'
}
function selectRelease(entries, version, platform, arch) {
  const current = parseVersion(version)
  if (!current || !Array.isArray(entries)) throw failure('updateFailed', 'EUPDATE')
  let release, latest
  for (const r of entries) {
    const parts = parseVersion(r?.tag_name)
    if (!parts || r.draft || r.prerelease) continue
    if (!latest || compare(parts, latest) > 0) {
      latest = parts
      release = r
    }
  }
  if (!release) return { status: 'noReleases' }
  if (compare(latest, current) <= 0) return { status: 'upToDate' }
  const tag = release.tag_name
  const assets = Array.isArray(release.assets)
    ? release.assets.filter((a) => a?.state === 'uploaded')
    : []
  const name = packageName(platform, arch)
  const asset = name && assets.find((a) => a.name === name)
  const notes = releases + '/tag/' + tag
  if (!asset) return { status: 'noPackage', tag, notes }
  if (!Number.isSafeInteger(asset.size) || asset.size < 1 || asset.size > maxSize)
    throw failure('badUpdate', 'EINTEGRITY')
  // Never trust arbitrary URLs or paths from release metadata.
  const url = releases + '/download/' + tag + '/'
  const sha = assets.find((a) => a.name === 'SHA256SUMS')
  return {
    status: 'available',
    tag,
    notes,
    name,
    size: asset.size,
    url: url + name,
    digest: asset.digest,
    checksums: sha ? url + 'SHA256SUMS' : null,
  }
}

function trustedRedirect(url) {
  return (
    url.protocol === 'https:' &&
    !url.username &&
    !url.password &&
    !url.port &&
    [
      'api.github.com',
      'github.com',
      'release-assets.githubusercontent.com',
      'objects.githubusercontent.com',
      'github-releases.githubusercontent.com',
    ].includes(url.hostname)
  )
}
async function request(fetcher, url, signal) {
  for (let i = 0; i < 6; i++) {
    const response = await fetcher(url, {
      redirect: 'manual',
      credentials: 'omit',
      signal,
      cache: 'no-store',
      headers: {
        'User-Agent': 'ZeroFile-updater',
        Accept: url === api ? 'application/vnd.github+json' : 'application/octet-stream',
      },
    })
    if (response.status === 200 && response.body) return response
    await response.body?.cancel()
    if (url === api && [403, 429].includes(response.status))
      throw failure('updateFailed', 'ERATELIMIT')
    if (![301, 302, 303, 307, 308].includes(response.status))
      throw failure('updateFailed', 'EUPDATE')
    const location = response.headers.get('location')
    if (!location) throw failure('updateFailed', 'EUPDATE')
    const next = new URL(location, url)
    if (!trustedRedirect(next)) throw failure('badUpdate', 'EINTEGRITY')
    url = next.href
  }
  throw failure('updateFailed', 'EUPDATE')
}
async function text(fetcher, url, signal, limit) {
  const res = await request(fetcher, url, signal)
  const chunks = []
  let total = 0
  for await (const chunk of res.body) {
    total += chunk.length
    if (total > limit) throw failure('badUpdate', 'EINTEGRITY')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks, total).toString('utf8')
}
async function expectedHash(release, fetcher, signal) {
  if (release.digest) {
    const match = String(release.digest).match(digestPattern)
    if (!match) throw failure('badUpdate', 'EINTEGRITY')
    return match[1].toLowerCase()
  }
  if (release.checksums) {
    const manifest = await text(fetcher, release.checksums, signal, 64 * 1024)
    const matches = manifest
      .split(/\r?\n/)
      .map((line) => line.match(/^([a-f0-9]{64})\s+\*?([^/\\]+)$/i))
      .filter((m) => m?.[2] === release.name)
    if (matches.length === 1) return matches[0][1].toLowerCase()
  }
  throw failure('badUpdate', 'EINTEGRITY')
}
async function matches(file, hash, size, signal) {
  try {
    const info = await fs.lstat(file)
    if (!info.isFile() || info.size > maxSize || (size && info.size !== size)) return false
    const digest = createHash('sha256')
    for await (const chunk of createReadStream(file, { signal })) digest.update(chunk)
    return digest.digest('hex') === hash
  } catch (e) {
    if (e.code === 'ENOENT') return false
    throw e
  }
}
async function download(release, cache, fetcher, signal, onProgress) {
  const dir = path.join(cache, release.tag)
  const target = path.join(dir, release.name)
  const hash = await expectedHash(release, fetcher, signal)
  await fs.mkdir(dir, { recursive: true, mode: 0o700 })
  if (await matches(target, hash, release.size, signal)) return target
  const tmp = target + '.' + randomUUID() + '.part'
  const digest = createHash('sha256')
  let total = 0,
    last = 0
  const check = new Transform({
    transform(chunk, enc, done) {
      total += chunk.length
      if (total > (release.size || maxSize)) return done(failure('badUpdate', 'EINTEGRITY'))
      digest.update(chunk)
      if (Date.now() - last >= 250) {
        last = Date.now()
        onProgress(release.size ? Math.floor((100 * total) / release.size) : null)
      }
      done(null, chunk)
    },
  })
  const res = await request(fetcher, release.url, signal)
  if (!release.size) {
    const length = Number(res.headers.get('content-length'))
    if (Number.isSafeInteger(length) && length > 0 && length <= maxSize) release.size = length
  }
  try {
    await pipeline(
      Readable.fromWeb(res.body),
      check,
      require('node:fs').createWriteStream(tmp, { flags: 'wx', mode: 0o600 }),
      { signal },
    )
    if (!total || (release.size && total !== release.size) || digest.digest('hex') !== hash)
      throw failure('badUpdate', 'EINTEGRITY')
    signal.throwIfAborted()
    await fs.rename(tmp, target)
    return target
  } finally {
    await fs.rm(tmp, { force: true })
  }
}

// GitHub's public latest link still works when the shared API quota is spent.
// Only accept this repository's stable release tags, and require SHA256SUMS.
async function latestLink(fetcher, signal, version, platform, arch) {
  const response = await fetcher(releases + '/latest', {
    redirect: 'manual',
    credentials: 'omit',
    signal,
    headers: { 'User-Agent': 'ZeroFile-updater' },
  })
  await response.body?.cancel()
  if (![301, 302, 303, 307, 308].includes(response.status)) throw failure('updateFailed', 'EUPDATE')
  const link = new URL(response.headers.get('location'), releases)
  if (link.href === releases) return { status: 'noReleases' }
  const prefix = releases + '/tag/'
  const tag = link.href.startsWith(prefix) ? link.href.slice(prefix.length) : ''
  const latest = parseVersion(tag)
  if (!latest || !parseVersion(version)) throw failure('updateFailed', 'EUPDATE')
  if (compare(latest, parseVersion(version)) <= 0) return { status: 'upToDate' }
  const name = packageName(platform, arch)
  if (!name) return { status: 'noPackage', tag, notes: link.href }
  const url = releases + '/download/' + tag + '/'
  return {
    status: 'available',
    tag,
    notes: link.href,
    name,
    url: url + name,
    checksums: url + 'SHA256SUMS',
  }
}
async function getUpdate({
  version,
  platform = process.platform,
  arch = process.arch,
  fetcher = fetch,
  cache,
  checkOnly = false,
  signal = AbortSignal.timeout(10 * 60 * 1000),
  onProgress = () => {},
}) {
  let info
  const lookup = AbortSignal.any([signal, AbortSignal.timeout(30000)])
  try {
    const metadata = await text(fetcher, api, lookup, 4 * 1024 * 1024)
    info = selectRelease(JSON.parse(metadata), version, platform, arch)
  } catch (error) {
    if (error.code !== 'ERATELIMIT') throw error
    info = await latestLink(fetcher, lookup, version, platform, arch)
  }
  const { status, tag, notes } = info
  if (status !== 'available' || checkOnly) return { status, tag, notes }
  onProgress(0, tag)
  const file = await download(info, cache, fetcher, signal, (pct) => onProgress(pct, tag))
  return { status: 'downloaded', tag, notes, file }
}
module.exports = { getUpdate, selectRelease, packageName, releases, api }
