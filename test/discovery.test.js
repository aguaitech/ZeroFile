const { test } = require('node:test')
const assert = require('node:assert/strict')
const { EventEmitter } = require('node:events')
const { discover, GROUP, PORT } = require('../src/discovery')
const n = { id: '0123456789abcdef', ip: '10.55.66.77', prefix: 24 }
function simulation(t, failAt, network = n) {
  const sockets = [],
    events = [],
    sent = [],
    peers = []
  let failing = true
  function fault(phase) {
    if (failing && phase === failAt) {
      failing = false
      return Object.assign(new Error('send EHOSTUNREACH'), { code: 'EHOSTUNREACH' })
    }
  }
  function open() {
    const socket = Object.assign(new EventEmitter(), {
      bind(port, ...args) {
        this.port = port
        this.ip = args.length === 2 ? args[0] : null
        const error = fault('bind')
        if (error) this.emit('error', error)
        else args.at(-1)()
      },
      addMembership(group, ip) {
        this.group = group
        this.iface = ip
        const error = fault('join')
        if (error) throw error
      },
      setBroadcast(flag) {
        this.broadcast = flag
      },
      setMulticastInterface(ip) {
        this.iface = ip
      },
      setMulticastTTL(ttl) {
        this.ttl = ttl
      },
      send(buf, port, group, cb) {
        sent.push({ ...JSON.parse(buf), port, group })
        cb(fault('send'))
      },
      close() {
        this.closed = true
      },
    })
    sockets.push(socket)
    return socket
  }
  const d = discover(
    network,
    (p) => peers.push(p),
    (e) => events.push(e?.code || 'ok'),
    true,
    async (_, ip) => ip,
    open,
  )
  t.after(() => d.close())
  return { sockets, events, sent, peers, d }
}
test('transient EHOSTUNREACH rebuilds sockets, retries and clears the error', async (t) => {
  const { d, sockets, events, sent } = simulation(t, 'send')
  assert.deepEqual(events, ['EHOSTUNREACH'])
  assert(sockets.every((s) => s.closed))
  await new Promise((resolve) => setTimeout(resolve, 750))
  assert.deepEqual(events, ['EHOSTUNREACH', 'ok'])
  assert.equal(sockets[2].port, PORT)
  assert.equal(sockets[2].group, GROUP)
  assert.equal(sockets[3].ip, n.ip)
  assert.equal(sockets[3].iface, n.ip)
  assert.equal(sockets[3].ttl, 1)
  assert.deepEqual(
    sent.map((p) => p.query),
    [true, true, false],
  )
  sockets[0].emit('error', new Error('stale'))
  assert.deepEqual(events, ['EHOSTUNREACH', 'ok'])
  d.close()
  d.refresh()
  assert(sockets.every((s) => s.closed))
})
test('manual refresh recovers from bind or group membership failure', (t) => {
  for (const phase of ['bind', 'join']) {
    const { d, events, sent } = simulation(t, phase)
    d.refresh()
    assert.deepEqual(events, ['EHOSTUNREACH', 'ok'])
    assert.equal(sent.length, 2)
    d.refresh()
    assert.equal(sent.length, 4)
    d.close()
  }
})
test('discovery still filters self, unrelated networks and outside addresses', async (t) => {
  const { sockets, peers, sent } = simulation(t)
  function receive(address, id = n.id, query = false) {
    sockets[0].emit('message', Buffer.from(JSON.stringify({ zf: 1, id, query })), { address })
  }
  receive(n.ip)
  receive('10.55.67.1')
  receive('10.55.66.1', 'fedcba9876543210')
  receive('10.55.66.1', n.id, true)
  receive('10.55.66.1')
  receive('10.55.66.1')
  await Promise.resolve()
  assert.deepEqual(peers, ['10.55.66.1'])
  assert.deepEqual(
    sent.map((s) => s.query),
    [true, false, false],
  )
})

test('directed broadcast is confined to explicitly enabled private subnets', (t) => {
  const { broadcastAddress } = require('../src/network')
  const net = { ...n, type: 'PRIVATE', broadcastEnabled: true }
  assert.equal(broadcastAddress({ ...net, prefix: 20 }), '10.55.79.255')
  for (const extra of [{ type: 'PUBLIC' }, { broadcastEnabled: false }, { prefix: 31 }])
    assert.equal(broadcastAddress({ ...net, ...extra }), null)
  for (const phase of ['join', 'send']) {
    const { events, sent } = simulation(t, phase, net)
    assert.deepEqual(events, ['ok'])
    assert.deepEqual(
      sent.filter((p) => p.group === '10.55.66.255').map((p) => p.query),
      [true, false],
    )
  }
})

test('only same-subnet discovery tolerates a missing neighbor and never a mismatched identity', async () => {
  const { identifyForRequest, remote } = require('../src/transport')
  const missing = async () => {
    throw Object.assign(Error('unavailable'), { code: 'ENONEIGHBOR' })
  }
  const wrong = async () => {
    throw Object.assign(Error('mismatch'), { code: 'EIDENTITY' })
  }
  const ip = '10.55.66.1'
  assert.equal(await identifyForRequest(n, ip, missing, true), null)
  await assert.rejects(identifyForRequest(n, ip, missing, false), { code: 'ENONEIGHBOR' })
  await assert.rejects(identifyForRequest(n, '10.55.67.1', missing, true), { code: 'ENONEIGHBOR' })
  await assert.rejects(identifyForRequest(n, ip, wrong, true), { code: 'EIDENTITY' })
  const client = remote(n, ip, { discoveryOnly: true, resolve: missing })
  for (const op of ['roots', 'list', 'stat', 'read', 'write', 'begin', 'small', 'mkdir']) {
    await assert.rejects(client(op), { code: 'EACCES' })
  }
  client.close()
})
