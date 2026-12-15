const fs = require('node:fs/promises')
const path = require('node:path')
const os = require('node:os')
const { createHash, randomUUID } = require('node:crypto')
const { check } = require('./network')
const BLOCK = 8 * 1024 * 1024
const sha = (data) => createHash('sha256').update(data).digest('hex')
const win = process.platform === 'win32'
function validPath(p) {
  check(typeof p === 'string' && path.isAbsolute(p) && !p.includes('\0'), 'absolute')
  if (win) check(/^[A-Za-z]:[\\/]/.test(p) && !p.slice(2).includes(':'), 'drivePath')
  return path.normalize(p)
}
function segment(name, windows) {
  check(
    typeof name === 'string' &&
      name.length > 0 &&
      !['.', '..'].includes(name) &&
      !/[\/\0]/.test(name),
    'invalidName',
  )
  if (windows)
    check(
      !/[\\<>:"|?*\x00-\x1f]|[ .]$/.test(name) &&
        !/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name),
      'winName',
      'EINVAL',
      { path: name },
    )
  return name
}
function info(p, s) {
  return {
    name: path.basename(p) || p,
    path: p,
    kind: s.isDirectory() ? 'dir' : s.isFile() ? 'file' : s.isSymbolicLink() ? 'link' : 'other',
    size: s.size,
    mtime: s.mtimeMs,
  }
}
// Bind overwrite consent to the exact destination seen before prompting.
function revision(s) {
  return sha(JSON.stringify([s.dev, s.ino, s.size, s.mtimeMs, s.ctimeMs]))
}
async function verifyReplacement(p, expected) {
  const s = await maybeStat(p)
  check(s?.isFile() && revision(s) === expected, 'targetChanged', 'ESTALE', { path: p })
  await fs.access(p, fs.constants.W_OK)
}
const same = (a, b) => a.size === b.size && a.mtimeMs === b.mtime
async function readChunk({ path: p, offset, size, mtime }) {
  const length = Math.min(BLOCK, size - offset)
  check(
    Number.isSafeInteger(offset) && offset >= 0 && Number.isSafeInteger(size) && length > 0,
    'invalidChunk',
  )
  p = validPath(p)
  check((await fs.lstat(p)).isFile(), 'regular')
  const fd = await fs.open(p, 'r')
  try {
    const s = await fd.stat()
    check(s.isFile() && same(s, { size, mtime }), 'changed', 'ESTALE')
    const buf = Buffer.allocUnsafe(length)
    for (let done = 0; done < length;) {
      const { bytesRead } = await fd.read(buf, done, length - done, offset + done)
      check(bytesRead, 'readFailed', 'ESTALE')
      done += bytesRead
    }
    check(same(await fd.stat(), { size, mtime }), 'changed', 'ESTALE')
    return buf
  } finally {
    await fd.close()
  }
}
async function maybeStat(p) {
  try {
    return await fs.lstat(p)
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
  }
}
let cachedRoots
async function roots() {
  if (cachedRoots && Date.now() - cachedRoots.at < 12000) return cachedRoots.result
  const drives = win
    ? (
        await Promise.all(
          Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ', async (c) => {
            const p = c + ':\\'
            try {
              if ((await fs.stat(p)).isDirectory()) return p
            } catch {}
          }),
        )
      ).filter(Boolean)
    : process.platform === 'linux'
      ? ['/']
      : ['/', '/Volumes']
  const result = { home: os.homedir(), drives, windows: win }
  cachedRoots = { at: Date.now(), result }
  return result
}
function disk() {
  const jobs = new Map(),
    busy = new Set()
  async function close(id, job) {
    jobs.delete(id)
    try {
      await job.fd.close()
    } finally {
      busy.delete(job.key)
    }
  }
  const cleanup = setInterval(() => {
    for (const [id, j] of jobs) if (Date.now() - j.last > 300000) close(id, j).catch(() => {})
  }, 30000)
  cleanup.unref()
  return async function call(op, a = {}, data, owner = 'local') {
    if (op === 'roots') return roots()
    // Combine setup, validation and commit into a single RPC for small files.
    if (op === 'small') {
      check(
        a.size === data?.length && a.size <= 1024 * 1024 && sha(data) === a.hash,
        'integrity',
        'EBADHASH',
      )
      const { id, existing } = await call('begin', a, null, owner)
      if (existing) {
        if (a.size)
          check((await call('digest', { ...existing, offset: 0 })) === a.hash, 'exists', 'EEXIST', {
            path: a.path,
          })
        return { reused: a.size }
      }
      try {
        if (a.size) await call('write', { id, offset: 0, hash: a.hash }, data, owner)
        await call('finish', { id }, null, owner)
        return { reused: 0 }
      } catch (e) {
        if (jobs.has(id)) await close(id, jobs.get(id))
        throw e
      }
    }
    if (op === 'read') return readChunk(a)
    if (op === 'digest') return sha(await readChunk(a))
    if (['write', 'reuse', 'finish', 'cancel'].includes(op)) {
      const j = jobs.get(a.id)
      check(j && j.owner === owner, 'expired', 'ESESSION')
      j.last = Date.now()
      if (op === 'cancel') {
        await close(a.id, j)
        return true
      }
      if (op === 'finish') {
        check(j.parts.size === Math.ceil(j.size / BLOCK), 'incomplete', 'EINCOMPLETE')
        try {
          await j.fd.truncate(j.size)
          await j.fd.utimes(new Date(), new Date(j.mtime))
          await j.fd.sync()
          const [fdInfo, fileInfo] = await Promise.all([j.fd.stat(), fs.lstat(j.part)])
          check(
            fileInfo.isFile() && fileInfo.ino === fdInfo.ino && fileInfo.nlink === 1,
            'tempChanged',
            'ESTALE',
          )
          if (j.replace) {
            await verifyReplacement(j.dest, j.replace)
            // Same-directory rename keeps the old file intact until all blocks
            // have been verified and synced. Never unlink the original first.
            await fs.rename(j.part, j.dest)
            return true
          }
          // link creates the destination atomically and never replaces an existing name.
          try {
            await fs.link(j.part, j.dest)
          } catch (e) {
            if (!['EPERM', 'ENOSYS', 'ENOTSUP', 'EOPNOTSUPP', 'EXDEV'].includes(e.code)) throw e
            await fs.copyFile(j.part, j.dest, fs.constants.COPYFILE_EXCL)
          }
          await fs.unlink(j.part)
          return true
        } finally {
          await close(a.id, j)
        }
      }
      const pos = a.offset,
        len = Math.min(BLOCK, j.size - pos)
      check(Number.isSafeInteger(pos) && pos >= 0 && pos % BLOCK === 0 && len > 0, 'invalidChunk')
      if (op === 'reuse') {
        const buf = Buffer.allocUnsafe(len)
        const { bytesRead } = await j.fd.read(buf, 0, len, pos)
        if (bytesRead !== len || sha(buf) !== a.hash) return false
      } else {
        check(data?.length === len && sha(data) === a.hash, 'integrity', 'EBADHASH')
        let done = 0
        while (done < len) {
          const { bytesWritten } = await j.fd.write(data, done, len - done, pos + done)
          check(bytesWritten, 'writeFailed', 'EIO')
          done += bytesWritten
        }
      }
      j.parts.add(pos)
      return true
    }
    const p = validPath(a.path)
    if (op === 'stat') {
      const s = await fs.lstat(p)
      return { ...info(p, s), revision: s.isFile() ? revision(s) : undefined }
    }
    if (op === 'list') {
      const entries = await fs.readdir(p),
        items = []
      let i = 0
      await Promise.all(
        Array.from({ length: 16 }, async () => {
          while (i < entries.length) {
            const name = entries[i++],
              child = path.join(p, name)
            try {
              items.push(info(child, await fs.lstat(child)))
            } catch {
              items.push({ name, path: child, kind: 'other' })
            }
          }
        }),
      )
      items.sort((x, y) => (y.kind === 'dir') - (x.kind === 'dir') || x.name.localeCompare(y.name))
      return { path: p, parent: path.dirname(p), items }
    }
    if (op === 'mkdir') {
      try {
        await fs.mkdir(p)
      } catch (e) {
        if (e.code !== 'EEXIST' || !(await fs.lstat(p)).isDirectory()) throw e
      }
      return true
    }
    check(op === 'begin', 'invalid')
    check(Number.isSafeInteger(a.size) && a.size >= 0 && Number.isFinite(a.mtime), 'metadata')
    const key = win ? p.toLowerCase() : p
    check(!busy.has(key), 'writing', 'EBUSY')
    busy.add(key)
    let fd
    try {
      const existing = await maybeStat(p)
      if (a.replace !== undefined) {
        check(typeof a.replace === 'string' && /^[a-f0-9]{64}$/.test(a.replace), 'invalid')
        await verifyReplacement(p, a.replace)
      } else if (existing) {
        check(!a.newOnly && existing.isFile() && existing.size === a.size, 'exists', 'EEXIST', {
          path: p,
        })
        busy.delete(key)
        return { existing: info(p, existing) }
      }
      const part = path.join(
        path.dirname(p),
        '.zerofile-' + sha(JSON.stringify([key, a.size, a.mtime])).slice(0, 32) + '.part',
      )
      const old = await maybeStat(part)
      if (old) check(old.isFile() && old.nlink === 1 && old.size <= a.size, 'tempChanged', 'EEXIST')
      fd = await fs.open(part, old ? 'r+' : 'wx+', 0o600)
      const stat = await fd.stat()
      check(stat.nlink === 1 && (!old || stat.ino === old.ino), 'tempChanged', 'ESTALE')
      const id = randomUUID()
      jobs.set(id, {
        fd,
        key,
        part,
        dest: p,
        replace: a.replace,
        size: a.size,
        mtime: a.mtime,
        owner,
        last: Date.now(),
        parts: new Set(),
      })
      return { id, resume: stat.size }
    } catch (e) {
      busy.delete(key)
      await fd?.close()
      throw e
    }
  }
}
module.exports = { BLOCK, sha, disk, segment }
