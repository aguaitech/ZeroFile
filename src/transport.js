const { failure, describe } = require('./i18n')
const http = require('node:http')
const net = require('node:net')
const os = require('node:os')
const { discover: openDiscovery, PORT } = require('./discovery')
const { BLOCK, disk, sha } = require('./disk')
const { identify, check, allowed, contains, policy } = require('./network')
const timeout = () => failure('timeout', 'ETIMEDOUT')
const hello = (n) => ({
  v: 1,
  network: n.id,
  ip: n.ip,
  node: n.node,
  name: os.hostname(),
  platform: process.platform,
})
function pack(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url')
}
function unpack(value) {
  return JSON.parse(Buffer.from(value, 'base64url').toString())
}
async function body(stream, max) {
  const chunks = []
  let size = 0
  for await (const chunk of stream) {
    size += chunk.length
    check(size <= max, 'tooLarge', 'E2BIG')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks, size)
}
// A missing neighbor record may be tolerated for the name exchange only.
// A positive mismatch, a cross-subnet address, or a pinned ID always fails.
async function identifyForRequest(n, ip, resolve, allowUnverified) {
  try {
    return await resolve(n, ip)
  } catch (error) {
    if (allowUnverified && error.code === 'ENONEIGHBOR' && contains(n, ip)) return null
    throw error
  }
}
function serve(
  n,
  { port = PORT, resolve = identify, rule = () => policy()[n.id], call = disk() } = {},
) {
  const clients = new WeakMap()
  const server = http.createServer(
    { maxHeaderSize: 32768, requestTimeout: 90000 },
    async (req, res) => {
      try {
        check(
          req.method === 'POST' &&
            req.url === '/v1' &&
            !req.headers.origin &&
            req.headers.host === n.ip + ':' + port &&
            req.headers['x-zerofile'] === n.id,
          'invalid',
          'EACCES',
        )
        const { op, args } = unpack(req.headers['x-call'])
        const socket = req.socket
        let device = clients.get(socket)
        if (!device || Date.now() - device.at > 15000) {
          const id = await identifyForRequest(n, socket.remoteAddress, resolve, op === 'hello')
          device = id ? { id, at: Date.now() } : null
          if (device) clients.set(socket, device)
        }
        const config = rule()
        check(
          ['whitelist', 'blacklist'].includes(config?.mode) &&
            (op === 'hello' || allowed(config, device?.id)),
          'denied',
          'EACCES',
        )
        const buf = await body(req, op === 'write' ? BLOCK : op === 'small' ? 1024 * 1024 : 0)
        const value = op === 'hello' ? hello(n) : await call(op, args, buf, device.id)
        if (Buffer.isBuffer(value)) {
          res.setHeader('x-sha256', sha(value))
          res.end(value)
        } else res.end(JSON.stringify(value))
      } catch (e) {
        if (!res.destroyed) {
          res.statusCode = e.code === 'EACCES' ? 403 : 400
          res.end(
            JSON.stringify({
              code: e.code || 'ERPC',
              message: e.message,
              messageKey: e.messageKey,
              values: e.values,
              path: e.path,
            }),
          )
        }
      }
    },
  )
  server.maxConnections = 48
  server.keepAliveTimeout = 20000
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, n.ip, () =>
      resolve(() => {
        server.close()
        server.closeAllConnections()
      }),
    )
  })
}
function remote(n, ip, { node, port = PORT, resolve = identify, discoveryOnly = false } = {}) {
  let unverified = false
  const agent = new http.Agent({
    keepAlive: true,
    maxSockets: 8,
    maxFreeSockets: 4,
    timeout: 60000,
  })
  // Verify the peer on the established route before sending any paths or bytes.
  agent.createConnection = (_, done) => {
    const sock = net.connect({ host: ip, port, localAddress: n.ip, family: 4 })
    let settled = false
    function fail(e) {
      if (!settled) {
        settled = true
        sock.destroy()
        done(e)
      }
    }
    const stalled = () => fail(timeout())
    sock.setTimeout(6000, stalled)
    sock.once('error', fail)
    sock.once('connect', async () => {
      try {
        const actual = await identifyForRequest(n, ip, resolve, discoveryOnly && !node)
        check(!node || actual === node, 'changedPeer', 'EIDENTITY')
        node = actual
        unverified = !actual
        if (settled) return
        settled = true
        sock.removeListener('error', fail)
        sock.removeListener('timeout', stalled)
        sock.setTimeout(0)
        done(null, sock)
      } catch (e) {
        fail(e)
      }
    })
  }
  async function call(op, args = {}, data) {
    check(!discoveryOnly || op === 'hello', 'invalid', 'EACCES')
    const response = await new Promise((resolve, reject) => {
      const r = http.request(
        {
          agent,
          host: ip,
          port,
          method: 'POST',
          path: '/v1',
          headers: {
            'X-ZeroFile': n.id,
            'X-Call': pack({ op, args }),
            'Content-Length': data?.length || 0,
          },
        },
        resolve,
      )
      r.on('error', reject)
      r.setTimeout(60000, () => r.destroy(timeout()))
      r.end(data)
    })
    const bytes = await body(response, op === 'read' ? BLOCK : 64 * 1024 * 1024)
    if (response.statusCode !== 200) {
      const e = JSON.parse(bytes)
      throw Object.assign(new Error(describe(e)), {
        code: e.code,
        messageKey: e.messageKey,
        values: e.values,
        path: e.path,
      })
    }
    if (op === 'read') {
      check(sha(bytes) === response.headers['x-sha256'], 'integrity', 'EBADHASH')
      return bytes
    }
    const value = JSON.parse(bytes)
    if (op === 'hello') {
      check(
        value?.v === 1 &&
          value.network === n.id &&
          value.ip === ip &&
          /^[a-f0-9]{10}$/.test(value.node) &&
          typeof value.name === 'string' &&
          (unverified || value.node === node),
        'verifyFailed',
        'EIDENTITY',
      )
      return {
        v: 1,
        network: n.id,
        ip,
        node: value.node,
        name: value.name.slice(0, 255),
        platform: String(value.platform).slice(0, 32),
        verified: !unverified,
      }
    }
    return value
  }
  call.close = () => agent.destroy()
  return call
}
async function probe(n, ip, node) {
  check(contains(n, ip), 'subnet')
  const client = remote(n, ip, { node, discoveryOnly: !node })
  try {
    return { ...(await client('hello')), ip, network: n.id }
  } finally {
    client.close()
  }
}
function discover(n, onPeer, onStatus, advertise = true) {
  return openDiscovery(n, onPeer, onStatus, advertise, probe)
}
module.exports = { serve, remote, probe, discover, PORT, identifyForRequest }
