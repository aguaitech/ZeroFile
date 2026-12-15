const { t, describe } = require('./i18n')
const { networks, policy, check, contains } = require('./network')
const { serve, discover, probe, remote } = require('./transport')
const { disk } = require('./disk')
const { copy } = require('./copy')
const { setTimeout: delay } = require('node:timers/promises')
function select(nets, ip, id) {
  const found = nets.filter((n) => (!id || id === n.id) && contains(n, ip))
  check(found.length === 1, found.length ? 'overlap' : 'subnet', 'ENETWORK')
  return found[0]
}
function service() {
  const peers = new Map(),
    active = new Map(),
    errors = new Map()
  let nets = [],
    error = '',
    refreshing,
    closed = false
  const local = disk()
  function remember(p) {
    const key = p.network + ':' + p.node
    const previous = peers.get(key)
    if (previous?.verified && !p.verified && previous.ip !== p.ip) return previous
    peers.set(key, { ...p, last: Date.now() })
    return p
  }
  function stop(id) {
    active.get(id)?.stop()
    active.delete(id)
    errors.delete(id)
    for (const [key, p] of peers) if (p.network === id) peers.delete(key)
  }
  async function sync() {
    let rules = {}
    try {
      rules = policy()
      nets = await networks()
      error = ''
    } catch (e) {
      nets = []
      error = e
    }
    const desired = nets.filter((n) => ['whitelist', 'blacklist'].includes(rules[n.id]?.mode))
    for (const [id, entry] of active)
      if (
        !desired.some(
          (n) =>
            n.id === id &&
            n.ip === entry.ip &&
            n.iface === entry.iface &&
            n.prefix === entry.prefix,
        )
      )
        stop(id)
    for (const n of desired) {
      if (active.has(n.id) || closed) continue
      try {
        const end = await serve(n)
        if (closed) {
          end()
          return
        }
        errors.delete(n.id)
        const discovery = discover(n, remember, (e) => {
          if (!e) return errors.delete(n.id)
          const needsPermission =
            process.platform === 'darwin' && ['EHOSTUNREACH', 'EACCES', 'EPERM'].includes(e.code)

          errors.set(
            n.id,
            () =>
              t('retryDiscovery', { code: e.code || e.message }) +
              (needsPermission ? ' ' + t('privacy') : ''),
          )
        })
        active.set(n.id, {
          discovery,
          ip: n.ip,
          iface: n.iface,
          prefix: n.prefix,
          stop() {
            discovery.close()
            end()
          },
        })
      } catch (e) {
        errors.set(n.id, () => describe(e))
      }
    }
    for (const [key, p] of peers) if (Date.now() - p.last > 45000) peers.delete(key)
  }
  function refresh() {
    return (refreshing ??= sync().finally(() => {
      refreshing = null
    }))
  }
  function state() {
    let rules = {}
    try {
      rules = policy()
    } catch (e) {
      error = e
    }
    return {
      networks: nets.map((n) => ({
        ...n,
        rule: rules[n.id],
        listening: active.has(n.id),
        error: errors.get(n.id)?.(),
      })),
      peers: [...peers.values()],
      error: error ? describe(error) : '',
    }
  }
  function endpoint(peer) {
    if (!peer) return local
    const n = select(nets, peer.ip, peer.network)
    check(peer.node && active.has(n.id), 'enableNetwork', 'ENETWORK')
    return remote(n, peer.ip, { node: peer.node })
  }
  const timer = setInterval(refresh, 8000)
  return {
    refresh,
    async rediscover() {
      const before = new Set(active.values())
      await refresh()
      for (const entry of active.values()) if (before.has(entry)) entry.discovery.refresh()
    },
    state,
    async connect(ip, id) {
      const n = select(nets, ip, id)
      check(active.has(n.id), 'enableNetwork')
      return remember(await probe(n, ip))
    },
    async browse(peer, p) {
      const call = endpoint(peer)
      try {
        const roots = await call('roots')
        return { ...roots, ...(await call('list', { path: p || roots.home })) }
      } finally {
        call.close?.()
      }
    },
    async transfer({ peer, direction, paths, dir, rename }, options) {
      check(peer && ['get', 'put'].includes(direction), 'choosePeer')
      const call = endpoint(peer)
      try {
        return await copy(...(direction === 'get' ? [call, local] : [local, call]), paths, dir, {
          ...options,
          rename,
        })
      } finally {
        call.close()
      }
    },
    close() {
      closed = true
      clearInterval(timer)
      for (const id of active.keys()) stop(id)
    },
  }
}
async function scan(nets, ms) {
  const peers = new Map(),
    errors = new Map()
  const stops = nets.map((n) =>
    discover(
      n,
      (p) => peers.set(p.network + p.node, p),
      (e) => (e ? errors.set(n.id, () => describe(e)) : errors.delete(n.id)),
      false,
    ),
  )
  try {
    await delay(ms)
    return { peers: [...peers.values()], errors: [...errors.values()].map((format) => format()) }
  } finally {
    stops.forEach((discovery) => discovery.close())
  }
}
module.exports = { service, select, scan }
