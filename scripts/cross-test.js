// Run from project root on macOS with Wine. All RPC connections stay on loopback.
const fs = require('node:fs/promises')
const path = require('node:path')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const exec = require('node:util').promisify(require('node:child_process').execFile)
const win = process.platform === 'win32'
const base = win
  ? '../dist/ZeroFile-Windows-x64/resources/app/src/'
  : '../dist/ZeroFile.app/Contents/Resources/app/src/'
const { disk, sha } = require(base + 'disk')
const { copy } = require(base + 'copy')
const { serve, remote } = require(base + 'transport')
const n = { id: '0000000000000001', ip: '127.0.0.1', node: '0000000001' }
const opts = {
  resolve: async () => n.node,
  port: Number(process.env.ZF_TEST_PORT || 51001),
  rule: () => ({ mode: 'whitelist', devices: { [n.node]: 'allow' } }),
}
async function windowsTest() {
  const dirs = JSON.parse(process.env.ZF_TEST_DIRS)
  const local = disk(),
    call = remote(n, n.ip, opts)
  try {
    const a = await copy(call, local, [dirs[0]], path.resolve(dirs[1]))
    const b = await copy(local, call, [path.resolve(dirs[1], '测试 目录')], dirs[2])
    assert.equal(a.bytes, b.bytes)
    const original = path.resolve(dirs[1], '测试 目录', 'empty')
    await fs.writeFile(original, 'keep')
    const file = path.posix.join(dirs[0], 'empty')
    const out = path.dirname(original)
    await copy(call, local, [file], out, { onConflict: 'rename' })
    assert.equal(await fs.readFile(original, 'utf8'), 'keep')
    assert.equal((await fs.stat(path.join(out, 'empty (1)'))).size, 0)
    await copy(call, local, [file], out, { onConflict: 'overwrite' })
    assert.equal((await fs.stat(original)).size, 0)
    await fs.writeFile('build/cross-result.json', JSON.stringify({ a, b }))
  } finally {
    call.close()
  }
}
async function host() {
  const dir = await fs.mkdtemp('build/cross-')
  const dirs = [path.resolve(dir, '测试 目录'), dir + '/windows', path.resolve(dir, 'return')]
  const rpc = disk()
  const stop = await serve(n, {
    ...opts,
    call: (op, args, ...rest) => {
      if (args?.path) assert(path.resolve(args.path).startsWith(path.resolve(dir) + path.sep))
      return rpc(op, args, ...rest)
    },
  })
  try {
    for (const p of dirs) await fs.mkdir(p)
    const buf = crypto.randomBytes(33 * 1024 * 1024 + 17)
    await fs.writeFile(path.join(dirs[0], 'hello 一.bin'), buf)
    await fs.writeFile(path.join(dirs[0], 'empty'), '')
    const env = {
      ...process.env,
      WINEPREFIX: path.resolve('build/wine'),
      WINEDEBUG: '-all',
      ELECTRON_RUN_AS_NODE: '1',
      ZF_TEST_DIRS: JSON.stringify(dirs),
    }
    await exec(
      'wine',
      [
        'cmd',
        '/c',
        'dist\\ZeroFile-Windows-x64\\ZeroFile.exe scripts\\cross-test.js > build\\win-test.log 2>&1',
      ],
      { env, timeout: 90000 },
    )
    assert.equal(sha(await fs.readFile(path.join(dirs[2], '测试 目录', 'hello 一.bin'))), sha(buf))
    console.log('Cross-platform round trip verified', buf.length)
  } finally {
    stop()
    await fs.rm(dir, { recursive: true, force: true })
  }
}
;(win ? windowsTest() : host()).catch((e) => {
  console.error(e.message)
  process.exitCode = 1
})
