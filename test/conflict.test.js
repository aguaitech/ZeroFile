const { test } = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs/promises')
const os = require('node:os')
const { setTimeout: wait } = require('node:timers/promises')
const { copy } = require('../src/copy')
const { disk, BLOCK, sha } = require('../src/disk')
const { serve, remote } = require('../src/transport')
const { conflictDialog } = require('../src/conflict-dialog')
const { numberedPath } = require('../src/conflict')
async function dirs(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'zf-conflicts-'))
  t.after(() => fs.rm(dir, { recursive: true, force: true }))
  const src = path.join(dir, 'from'),
    dst = path.join(dir, 'to')
  await Promise.all([fs.mkdir(src), fs.mkdir(dst)])
  return {
    src,
    dst,
    async pair(name, a, b) {
      for (const [base, data] of [
        [src, a],
        [dst, b],
      ]) {
        const p = path.join(base, name)
        await fs.mkdir(path.dirname(p), { recursive: true })
        await fs.writeFile(p, data)
      }
      return path.join(src, name)
    },
    read: (name) => fs.readFile(path.join(dst, name), 'utf8'),
  }
}
test('identical bytes reuse without prompting even when dates differ, including empty files', async (t) => {
  const { dst, pair } = await dirs(t)
  const paths = await Promise.all([
    pair('same', 'hello', 'hello'),
    pair('empty', '', ''),
    pair('big', Buffer.alloc(BLOCK + 9), Buffer.alloc(BLOCK + 9)),
  ])
  for (const p of paths) await fs.utimes(p, 0, 0)
  const r = await copy(disk(), disk(), paths, dst, { onConflict: assert.fail })
  assert.equal(r.files, 3)
  assert.equal(r.reused, r.total)
  assert.equal(r.bytes, r.total)
})
test('single conflict exposes metadata and skip leaves the old file intact', async (t) => {
  const { dst, pair, read } = await dirs(t)
  const p = await pair('demo.txt', 'new', 'old')
  const r = await copy(disk(), disk(), [p], dst, {
    onConflict: async (info) => {
      assert.equal(info.multiple, false)
      assert.equal(info.source.size, info.existing.size)
      assert.equal(info.existing.name, 'demo.txt')
      return { action: 'skip' }
    },
  })
  assert.deepEqual(r.skipped, [p])
  assert.equal(r.skippedBytes, 3)
  assert.equal(r.files, 0)
  assert.equal(await read('demo.txt'), 'old')
})
test('batch choice serializes parallel conflicts, includes nested files, and resets per transfer', async (t) => {
  const { src, dst, pair, read } = await dirs(t)
  const root = path.join(src, 'folder')
  for (let i = 0; i < 8; i++)
    await pair('folder/' + (i % 2 ? 'nested/' : '') + i, 'incoming', 'old')
  await pair('folder/same', 'exact', 'exact')
  await fs.writeFile(path.join(root, 'fresh'), 'copy')
  let asks = 0
  const onConflict = async (info) => {
    assert(info.multiple)
    asks++
    await wait(15)
    return { action: 'skip', applyAll: true }
  }
  for (let i = 1; i <= 2; i++) {
    const r = await copy(disk(), disk(), [root], dst, { onConflict, parallel: 8 })
    assert.equal(asks, i)
    assert.equal(r.skipped.length, 8)
    assert.equal(r.files, 2)
    assert.equal(r.bytes + r.skippedBytes, r.total)
  }
  assert.equal(await read('folder/nested/1'), 'old')
  assert.equal(await read('folder/fresh'), 'copy')
})
test('unchecked choices can differ per file without overlapping dialogs', async (t) => {
  const { dst, pair, read } = await dirs(t)
  const files = await Promise.all(
    ['skip', 'rename', 'overwrite'].map((s) => pair(s + '.txt', 'new', 'old')),
  )
  let prompting = false,
    asked = 0
  const r = await copy(disk(), disk(), files, dst, {
    onConflict: async ({ existing }) => {
      assert(!prompting)
      prompting = true
      asked++
      await wait(5)
      prompting = false
      return { action: existing.name.split('.')[0], applyAll: false }
    },
  })
  assert.equal(asked, 3)
  assert.equal(r.files, 2)
  assert.equal(r.skipped.length, 1)
  assert.equal(await read('skip.txt'), 'old')
  assert.equal(await read('rename.txt'), 'old')
  assert.equal(await read('rename (1).txt'), 'new')
  assert.equal(await read('overwrite.txt'), 'new')
})
test('automatic names avoid existing and queued files; preserve extensions and dotfiles', async (t) => {
  const { dst, pair, read, src } = await dirs(t)
  const a = await pair('报告.pdf', 'new', 'old'),
    b = await pair('.env', 'new', 'old')
  await fs.writeFile(path.join(dst, '报告 (1).pdf'), 'keep')
  const c = path.join(src, '报告 (2).pdf')
  await fs.writeFile(c, 'sibling')
  let asks = 0
  const r = await copy(disk(), disk(), [a, b, c], dst, {
    parallel: 1,
    onConflict: () => {
      asks++
      return { action: 'rename', applyAll: true }
    },
  })
  assert.equal(asks, 1)
  assert.equal(r.renamed.length, 2)
  assert.equal(await read('报告 (1).pdf'), 'keep')
  assert.equal(await read('报告 (2).pdf'), 'sibling')
  assert.equal(await read('报告 (3).pdf'), 'new')
  assert.equal(await read('.env (1)'), 'new')
  assert.equal(numberedPath(path.win32, 'D:\\x\\report.docx', 3), 'D:\\x\\report (3).docx')
})
test('same-name sources and a late collision do not overwrite a renamed copy', async (t) => {
  const { src, dst, pair, read } = await dirs(t)
  const a = await pair('one', 'a', 'old')
  const b = path.join(src, 'sub', 'one')
  await fs.mkdir(path.dirname(b))
  await fs.writeFile(b, 'b')
  const out = disk()
  const target = async (op, args, data) => {
    if (op === 'small' && args.path.endsWith('one (1)')) await fs.writeFile(args.path, 'concurrent')
    return out(op, args, data)
  }
  await copy(disk(), target, [a, b], dst, { onConflict: 'rename' })
  assert.equal(await read('one (1)'), 'concurrent')
  assert.equal(await read('one (2)'), 'a')
  assert.equal(await read('one (3)'), 'b')
})
test('large equal-size conflict at final block transfers once with accurate counts', async (t) => {
  const { dst, pair } = await dirs(t)
  const bytes = Buffer.alloc(BLOCK + 37, 1),
    old = Buffer.from(bytes)
  old[BLOCK] = 9
  const p = await pair('movie', bytes, old)
  const progress = []
  const r = await copy(disk(), disk(), [p], dst, {
    parallel: 1,
    onConflict: 'overwrite',
    progress: (p) => progress.push(p.bytes),
  })
  assert.equal(r.reused, 0)
  assert.equal(r.total, r.bytes)
  assert(progress.every((v) => v <= r.total))
  assert.equal(sha(await fs.readFile(path.join(dst, 'movie'))), sha(bytes))
  assert.deepEqual(await fs.readdir(dst), ['movie'])
})
test('overwrite keeps the original on interruption and rejects a changed destination', async (t) => {
  const { dst, pair, read } = await dirs(t)
  const p = await pair('movie', Buffer.alloc(BLOCK + 31, 7), 'existing')
  const out = disk()
  const interrupted = async (op, args, data) => {
    if (op === 'write' && args.offset === BLOCK) throw Error('interrupted')
    return out(op, args, data)
  }
  await assert.rejects(
    copy(disk(), interrupted, [p], dst, { parallel: 1, onConflict: 'overwrite' }),
    /interrupted/,
  )
  assert.equal(await read('movie'), 'existing')
  const changed = async (op, args, data) => {
    if (op === 'finish') await fs.writeFile(path.join(dst, 'movie'), 'modified elsewhere')
    return out(op, args, data)
  }
  await assert.rejects(copy(disk(), changed, [p], dst, { onConflict: 'overwrite' }), {
    code: 'ESTALE',
  })
  assert.equal(await read('movie'), 'modified elsewhere')
  const r = await copy(disk(), out, [p], dst, { onConflict: 'overwrite' })
  assert.equal(r.reused, r.total)
})
test('never replace a symlink, directory or a destination edited during a prompt', async (t) => {
  const { dst, pair, read } = await dirs(t)
  const p = await pair('test', 'incoming', 'old'),
    target = path.join(dst, 'test')
  await assert.rejects(
    copy(disk(), disk(), [p], dst, {
      onConflict: async () => {
        await fs.writeFile(target, 'changed during prompt')
        return { action: 'overwrite' }
      },
    }),
    { code: 'ESTALE' },
  )
  assert.equal(await read('test'), 'changed during prompt')
  await fs.rename(target, target + '.real')
  await fs.symlink(target + '.real', target)
  await assert.rejects(copy(disk(), disk(), [p], dst, { onConflict: 'overwrite' }), {
    code: 'EEXIST',
  })
  assert.equal(await read('test.real'), 'changed during prompt')
  await fs.unlink(target)
  await fs.mkdir(target)
  await assert.rejects(copy(disk(), disk(), [p], dst, { onConflict: 'overwrite' }), {
    code: 'EEXIST',
  })
})
test('remote RPC supports upload overwrite, download rename and skip for an older receiver', async (t) => {
  const { dst, src, pair, read } = await dirs(t)
  const p = await pair('file', 'new', 'old')
  const n = { node: '0123456789', id: '0123456789abcdef', ip: '127.0.0.1' }
  const opts = {
    port: 48000 + Math.floor(Math.random() * 1000),
    resolve: async () => n.node,
    rule: () => ({ mode: 'blacklist' }),
  }
  const stop = await serve(n, opts),
    client = remote(n, n.ip, opts)
  t.after(() => {
    client.close()
    stop()
  })
  await copy(disk(), client, [p], dst, { onConflict: 'overwrite' })
  assert.equal(await read('file'), 'new')
  await fs.writeFile(p, 'again')
  await copy(client, disk(), [path.join(dst, 'file')], src, { onConflict: 'rename' })
  assert.equal(await fs.readFile(path.join(src, 'file (1)'), 'utf8'), 'new')
  const legacy = async (...args) => {
    const r = await client(...args)
    if (args[0] === 'stat') delete r.revision
    return r
  }
  await assert.rejects(copy(disk(), legacy, [p], dst, { onConflict: 'overwrite' }), {
    code: 'ENOTSUP',
  })
  const r = await copy(disk(), legacy, [p], dst, { onConflict: 'skip' })
  assert.equal(r.skipped.length, 1)
  assert.equal(await read('file'), 'new')
})
test('dialog exposes three choices and only shows the checkbox for batches', async () => {
  const window = { isVisible: () => true }
  const calls = []
  const prompt = conflictDialog(
    {
      showMessageBox: async (_, options) => {
        calls.push(options)
        return { response: calls.length - 1, checkboxChecked: true }
      },
    },
    window,
  )
  const info = {
    existing: { revision: '123', name: 'a.txt', size: 3, mtime: 1 },
    source: { path: '/from/a.txt', size: 1, mtime: 2 },
    dest: '/to/a.txt',
    peer: { ip: '10.2.2.1' },
    direction: 'put',
  }
  const signal = new AbortController().signal
  for (const action of ['skip', 'rename', 'overwrite']) {
    const multiple = action !== 'skip'
    assert.deepEqual(await prompt({ ...info, multiple }, signal), { action, applyAll: multiple })
  }
  assert.deepEqual(calls[0].buttons, ['Skip', 'Rename', 'Overwrite'])
  assert.equal(calls[0].checkboxLabel, undefined)
  assert(calls[1].checkboxLabel)
  assert.equal(calls[2].defaultId, 0)
  assert.equal(calls[2].cancelId, 0)
})
