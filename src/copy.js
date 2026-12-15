const { conflictResolver, numberedPath } = require('./conflict')
const path = require('node:path')
const { setTimeout: delay } = require('node:timers/promises')
const { BLOCK, sha, segment } = require('./disk')
const { check } = require('./network')
async function pool(count, limit, task) {
  let next = 0,
    error
  await Promise.all(
    Array.from({ length: Math.min(count, limit) }, async () => {
      while (!error && next < count) {
        try {
          await task(next++)
        } catch (e) {
          error ??= e
        }
      }
    }),
  )
  if (error) throw error
}
async function retry(fn, signal) {
  for (let attempt = 0; ; attempt++) {
    signal?.throwIfAborted()
    try {
      return await fn()
    } catch (e) {
      if (
        attempt >= 3 ||
        ![
          'ECONNRESET',
          'EPIPE',
          'ECONNREFUSED',
          'ETIMEDOUT',
          'ENETUNREACH',
          'EHOSTUNREACH',
          'EBADHASH',
        ].includes(e.code)
      )
        throw e
      await delay(350 * 2 ** attempt, null, { signal })
    }
  }
}
// A directory argument always means "copy into this directory".
async function copy(
  src,
  dst,
  paths,
  dir,
  { progress = () => {}, signal, parallel = 4, rename, onConflict } = {},
) {
  check(
    paths.length > 0 && Number.isInteger(parallel) && parallel >= 1 && parallel <= 8,
    'parallel',
  )
  const [sourceRoots, targetRoots] = await Promise.all([src('roots'), dst('roots')])
  const windows = targetRoots.windows
  const api = windows ? path.win32 : path.posix
  check(api.isAbsolute(dir), 'absolute')
  const result = {
    files: 0,
    dirs: 0,
    bytes: 0,
    reused: 0,
    skipped: [],
    skippedBytes: 0,
    renamed: [],
    overwritten: [],
    total: 0,
  }
  const queue = []
  async function visit(item, parent, name, depth) {
    signal?.throwIfAborted()
    check(depth < 256, 'depth')
    const dest = api.join(parent, segment(name, windows))
    if (item.kind === 'dir') {
      if (src === dst)
        check(
          !api.resolve(dest).startsWith(api.resolve(item.path) + api.sep) &&
            api.resolve(dest) !== api.resolve(item.path),
          'selfCopy',
        )
      const listing = await src('list', { path: item.path })
      await dst('mkdir', { path: dest })
      result.dirs++
      for (const child of listing.items) {
        const childPath = sourceApi.join(item.path, segment(child.name, sourceWindows))
        await visit({ ...child, path: childPath }, dest, child.name, depth + 1)
      }
    } else if (item.kind === 'file') {
      result.total += item.size
      queue.push({ item, dest })
    } else result.skipped.push(item.path)
  }
  const sourceWindows = sourceRoots.windows
  const sourceApi = sourceWindows ? path.win32 : path.posix
  for (const p of paths) {
    const item = await src('stat', { path: p })
    await visit({ ...item, path: p }, dir, rename || sourceApi.basename(p), 0)
  }
  const tick = (file) =>
    progress({
      ...result,
      skipped: result.skipped.length,
      renamed: result.renamed.length,
      overwritten: result.overwritten.length,
      file,
    })
  tick('')
  // Share a single block budget across files, including mixed-size directories.
  let slots = parallel
  const waiting = []
  async function withSlot(fn) {
    if (slots) slots--
    else await new Promise((resolve) => waiting.push(resolve))
    try {
      return await fn()
    } finally {
      if (waiting.length) waiting.shift()()
      else slots++
    }
  }
  // Reserve even names that have not started yet. A renamed file should
  // never take the intended destination of another file in this batch.
  const keyOf = (p) => (windows ? p.toLowerCase() : p)
  const groups = new Map()
  for (const entry of queue) {
    const key = keyOf(entry.dest)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(entry)
  }
  const reserved = new Set(groups.keys())
  const decide = onConflict && conflictResolver(onConflict)
  async function freeName(dest) {
    for (let i = 1; ; i++) {
      signal?.throwIfAborted()
      const candidate = numberedPath(api, dest, i)
      const key = keyOf(candidate)
      if (reserved.has(key)) continue
      try {
        await dst('stat', { path: candidate })
      } catch (e) {
        if (e.code !== 'ENOENT') throw e
        if (!reserved.has(key)) {
          reserved.add(key)
          return candidate
        }
      }
    }
  }

  async function write(item, dest, flags) {
    const { size, mtime } = item
    const args = { path: dest, size, mtime, ...flags }
    if (size <= 1024 * 1024) {
      const { reused } = await retry(
        () =>
          withSlot(async () => {
            let data
            if (size) data = await src('read', { path: item.path, size, mtime, offset: 0 })
            else {
              const meta = await src('stat', { path: item.path })
              check(
                meta.kind === 'file' && meta.size === 0 && meta.mtime === mtime,
                'changed',
                'ESTALE',
              )
              data = Buffer.alloc(0)
            }
            signal?.throwIfAborted()
            return dst('small', { ...args, hash: sha(data) }, data)
          }),
        signal,
      )
      result.bytes += size
      result.reused += reused
      return
    }
    const { id, resume, existing } = await dst('begin', args)
    const parts = Math.ceil(size / BLOCK)
    // A matching prefix does not count as transferred if a later block
    // differs and the user chooses a different destination.
    if (existing) {
      await pool(parts, parallel, (part) =>
        retry(
          () =>
            withSlot(async () => {
              signal?.throwIfAborted()
              const offset = part * BLOCK
              const source = await src('digest', { path: item.path, size, mtime, offset })
              const target = await dst('digest', { ...existing, offset })
              check(source === target, 'exists', 'EEXIST', { path: dest })
            }),
          signal,
        ),
      )
      const final = await src('stat', { path: item.path })
      check(final.size === size && final.mtime === mtime, 'changed', 'ESTALE')
      result.bytes += size
      result.reused += size
      return
    }
    let bytes = 0,
      reused = 0
    try {
      await pool(parts, parallel, async (part) => {
        const offset = part * BLOCK,
          len = Math.min(size - offset, BLOCK)
        const meta = { path: item.path, size, mtime, offset }
        await retry(
          () =>
            withSlot(async () => {
              signal?.throwIfAborted()
              if (resume >= offset + len) {
                const hash = await src('digest', meta)
                if (await dst('reuse', { id, offset, hash })) {
                  result.reused += len
                  reused += len
                  return
                }
              }
              const data = await src('read', meta)
              check(data.length === len, 'invalidChunk', 'ECONNRESET')
              signal?.throwIfAborted()
              await dst('write', { id, offset, hash: sha(data) }, data)
            }),
          signal,
        )
        result.bytes += len
        bytes += len
        tick(item.path)
      })
      signal?.throwIfAborted()
      const final = await src('stat', { path: item.path })
      check(final.size === size && final.mtime === mtime, 'changed', 'ESTALE')
      await dst('finish', { id })
    } catch (e) {
      result.bytes -= bytes
      result.reused -= reused
      await dst('cancel', { id }).catch(() => {})
      throw e
    }
  }
  async function transfer({ item, dest }) {
    signal?.throwIfAborted()
    try {
      await write(item, dest)
    } catch (error) {
      if (error.code !== 'EEXIST' || !decide) throw error
      const existing = await dst('stat', { path: dest })
      if (existing.kind !== 'file') throw error
      const action = await decide(
        { source: item, existing, dest, multiple: queue.length > 1 },
        signal,
      )
      signal?.throwIfAborted()
      if (action === 'skip') {
        result.skipped.push(item.path)
        result.skippedBytes += item.size
        tick(item.path)
        return
      }
      if (action === 'rename') {
        for (;;) {
          const path = await freeName(dest)
          try {
            await write(item, path, { newOnly: true })
            result.renamed.push({ source: item.path, path })
            break
          } catch (e) {
            if (e.code !== 'EEXIST' && e.code !== 'EBUSY') throw e
          }
        }
      } else {
        await write(item, dest, { replace: existing.revision })
        result.overwritten.push(dest)
      }
    }
    result.files++
    tick(item.path)
  }
  const batches = [...groups.values()]
  await pool(batches.length, parallel, async (index) => {
    for (const entry of batches[index]) await transfer(entry)
  })
  return result
}
module.exports = { copy }
