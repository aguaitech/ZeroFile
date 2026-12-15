const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const path = require('node:path')
const os = require('node:os')
const { randomBytes } = require('node:crypto')
const { copy } = require('../src/copy')
const { disk, BLOCK, sha, segment } = require('../src/disk')
const { serve, remote } = require('../src/transport')
const { parseArp, nodeId, configure, policy, allowed, contains } = require('../src/network')
const { select } = require('../src/service')
const n = {
  ip: '127.0.0.1',
  node: '0011223344',
  id: '8056c2e21c123452',
  iface: 'feth7',
  prefix: 24,
}
async function temp(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'zf-test-'))
  t.after(() => fs.rm(dir, { recursive: true, force: true }))
  return dir
}
test('policies: first run, per-device rules, per-group isolation, persistence', async (t) => {
  const file = path.join(await temp(t), 'policy.json')
  assert.equal(allowed(undefined, n.node), false)
  configure(n.id, 'blacklist', undefined, file)
  assert.equal(allowed(policy(file)[n.id], n.node), true)
  configure(n.id, 'deny', n.node, file)
  assert.equal(allowed(policy(file)[n.id], n.node), false)
  const id = '0011223344556677'
  configure(id, 'allow', n.node, file)
  assert.equal(allowed(policy(file)[id], n.node), true)
  assert.equal(allowed(policy(file)[id], 'abcde12345'), false)
  configure(id, 'off', undefined, file)
  assert.equal(allowed(policy(file)[id], n.node), false)
})
test('ZeroTier address, subnet, network selection and path validation', () => {
  const net = { ...n, ip: '10.4.5.6' }
  const mac = '32:34:03:3e:d1:86'
  assert.equal(nodeId(n.id, mac), n.node)
  assert.equal(
    parseArp(n, '10.4.5.7', '? (10.4.5.7) at 32:34:3:3e:d1:86 on feth7 ifscope [ethernet]', false),
    n.node,
  )
  assert.equal(parseArp(n, '10.4.5.7', '  10.4.5.7    32-34-03-3e-d1-86    dynamic', true), n.node)
  assert.throws(() => parseArp(n, '10.4.5.7', '? (10.4.5.7) at ' + mac + ' on en0 foo', false))
  assert.equal(contains(net, '10.4.4.7'), false)
  assert.throws(() => select([net, net], '10.4.5.7'))
  for (const bad of ['..', '../bad', 'c:x', 'a\\b', 'CON.txt'])
    assert.throws(() => segment(bad, true))
})
test('interrupted copy resumes, detects corrupt ranges and rejects overwrite', async (t) => {
  const dir = await temp(t),
    src = path.join(dir, 'data'),
    dst = path.join(dir, 'to')
  await fs.mkdir(dst)
  const bytes = randomBytes(2 * BLOCK + 77)
  await fs.writeFile(src, bytes)
  const local = disk(),
    out = disk()
  const broken = (op, a, data) => {
    if (op === 'write' && a.offset === 2 * BLOCK) throw new Error('interrupted')
    return out(op, a, data)
  }
  await assert.rejects(copy(local, broken, [src], dst, { parallel: 1 }), /interrupted/)
  const part = path.join(dst, (await fs.readdir(dst))[0])
  assert.match(part, /\.part$/)
  const fd = await fs.open(part, 'r+')
  await fd.write(Buffer.from([bytes[1] ^ 1]), 0, 1, 1)
  await fd.close()
  const r = await copy(local, disk(), [src], dst)
  assert.equal(r.reused, BLOCK)
  assert.equal(sha(await fs.readFile(path.join(dst, 'data'))), sha(bytes))
  assert.equal((await copy(local, out, [src], dst)).reused, bytes.length)
  await fs.writeFile(src, Buffer.alloc(bytes.length))
  await assert.rejects(copy(local, out, [src], dst), { code: 'EEXIST' })
  assert.equal(sha(await fs.readFile(path.join(dst, 'data'))), sha(bytes))
})
test(
  'RPC loopback: identity checks, upload, download, access revocation and directories',
  { timeout: 20000 },
  async (t) => {
    const dir = await temp(t),
      src = path.join(dir, '文 件'),
      dst = path.join(dir, 'to'),
      back = path.join(dir, 'back')
    await Promise.all([src, dst, back].map((p) => fs.mkdir(p)))
    await fs.mkdir(path.join(src, 'empty'))
    await fs.writeFile(path.join(src, 'data'), randomBytes(BLOCK + 307))
    await fs.writeFile(path.join(src, 'zero'), '')
    await fs.writeFile(path.join(src, '文档.txt'), '你好，世界')
    await fs.symlink(src, path.join(src, 'link'))
    const config = { mode: 'whitelist', devices: {} }
    const opts = {
      port: 49152 + Math.floor(Math.random() * 15000),
      resolve: async () => n.node,
      rule: () => config,
    }
    const stop = await serve(n, opts)
    const call = remote(n, n.ip, opts)
    const wrong = remote(n, n.ip, { ...opts, node: '0000000000' })
    t.after(() => {
      call.close()
      wrong.close()
      stop()
    })
    await assert.rejects(wrong('roots'), { code: 'EIDENTITY' })
    await assert.rejects(call('roots'), { code: 'EACCES' })
    config.devices[n.node] = 'allow'
    const r = await copy(disk(), call, [src], dst)
    assert.equal(r.files, 3)
    assert.equal((await copy(disk(), call, [src], dst)).reused, r.bytes)
    await fs.writeFile(path.join(src, '文档.txt'), '你好，朋友')
    await assert.rejects(
      copy(disk(), call, [path.join(src, '文档.txt')], path.join(dst, '文 件')),
      { code: 'EEXIST' },
    )
    assert.equal(r.skipped.length, 1)
    const target = path.join(dst, '文 件')
    const r2 = await copy(call, disk(), [target], back)
    assert.equal(r2.bytes, r.bytes)
    assert.equal((await fs.stat(path.join(back, '文 件', 'empty'))).isDirectory(), true)
    assert.equal(
      sha(await fs.readFile(path.join(back, '文 件', 'data'))),
      sha(await fs.readFile(path.join(src, 'data'))),
    )
    config.devices[n.node] = 'deny'
    await assert.rejects(call('roots'), { code: 'EACCES' })
  },
)
test('Windows service account fallback requires a ZeroTier driver and matching adapter', () => {
  const { windowsAdapters } = require('../src/network')
  const Name = 'ZeroTier One [' + n.id + ']'
  const interfaces = {
    [Name]: [{ cidr: '10.2.3.4/24', address: '10.2.3.4', mac: '32:34:03:3e:d1:86' }],
  }
  const row = {
    Name,
    MacAddress: '32-34-03-3E-D1-86',
    InterfaceDescription: 'ZeroTier Virtual Port #2',
  }
  assert.equal(windowsAdapters(row, interfaces)[0].node, n.node)
  assert.equal(windowsAdapters({ ...row, InterfaceDescription: 'Ethernet' }, interfaces).length, 0)
  assert.equal(windowsAdapters({ ...row, MacAddress: '00-11-22-33-44-55' }, interfaces).length, 0)
})
test('a failed block is retried, mixed files share bounded concurrency', async (t) => {
  const dir = await temp(t),
    from = path.join(dir, 'from'),
    to = path.join(dir, 'to')
  await fs.mkdir(from)
  await fs.mkdir(to)
  for (const f of ['a', 'b', 'c'])
    await fs.writeFile(path.join(from, f), Buffer.alloc(BLOCK + 13, 2))
  let running = 0,
    max = 0,
    retried = false
  const local = disk()
  async function reader(op, a) {
    if (op !== 'read') return local(op, a)
    if (!retried) {
      retried = true
      throw Object.assign(new Error('reset'), { code: 'ECONNRESET' })
    }
    running++
    max = Math.max(max, running)
    await new Promise((resolve) => setTimeout(resolve, 20))
    try {
      return await local(op, a)
    } finally {
      running--
    }
  }
  const r = await copy(reader, disk(), [from], to, { parallel: 2 })
  assert.equal(max, 2)
  assert.equal(r.files, 3)
  assert.equal(r.bytes, 3 * (BLOCK + 13))
})
