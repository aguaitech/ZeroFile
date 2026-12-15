const dgram = require('node:dgram')
const { contains, broadcastAddress } = require('./network')

const GROUP = '239.255.43.81'
const PORT = 43781

// The wildcard socket receives multicast for this group. Use an independent sender
// bound to the selected ZeroTier address, even on a Mac with several routes.
function discover(n, onPeer, onStatus, advertise, probe, socketFactory = dgram.createSocket) {
  const recent = new Map()
  let session,
    timer,
    stopped = false,
    failures = 0,
    lastReply = 0

  function reset() {
    clearTimeout(timer)
    const old = session
    session = null
    if (!old) return
    for (const socket of [old.rx, old.tx]) {
      try {
        socket.close()
      } catch {}
    }
  }

  function start() {
    if (stopped) return
    reset()
    const current = {}
    session = current
    const live = () => !stopped && current === session
    function fail(error) {
      if (!live()) return
      reset()
      onStatus(error)
      if (!stopped) {
        const ms = Math.min(12000, 600 * 2 ** Math.min(failures++, 5))
        timer = setTimeout(start, ms)
      }
    }

    function send(query, next) {
      if (!live()) return
      const packet = Buffer.from(JSON.stringify({ zf: 1, id: n.id, query }))
      // Some virtual switches silently drop multicast. Send the same hint
      // to the subnet only when the private ZeroTier network permits broadcast.
      let remaining = current.targets.length
      let success = false
      function sent(error) {
        if (!live()) return
        if (!error) success = true
        if (--remaining > 0) return
        if (success) next?.()
        else fail(error)
      }
      for (const address of current.targets) {
        try {
          current.tx.send(packet, PORT, address, sent)
        } catch (e) {
          sent(e)
        }
      }
    }

    function ready() {
      failures = 0
      onStatus(null)
      if (advertise && live()) timer = setTimeout(announce, 12000)
    }
    function announce() {
      send(false, ready)
    }

    function receive(buf, r) {
      if (!live() || !current.ready || buf.length > 256 || !contains(n, r.address)) return
      let msg
      try {
        msg = JSON.parse(buf)
      } catch {
        return
      }
      if (msg?.zf !== 1 || msg.id !== n.id || typeof msg.query !== 'boolean') return
      if (msg.query) {
        if (advertise && Date.now() - lastReply > 800) {
          lastReply = Date.now()
          send(false)
        }
        return
      }
      if (Date.now() - (recent.get(r.address) || 0) < 5000) return
      recent.set(r.address, Date.now())
      probe(n, r.address)
        .then((p) => {
          if (live()) onPeer(p)
        })
        .catch(() => {})
    }

    try {
      const rx = (current.rx = socketFactory({ type: 'udp4', reuseAddr: true }))
      rx.on('error', fail)
      rx.on('message', receive)
      rx.bind(PORT, () => {
        if (!live()) return
        try {
          const broadcast = broadcastAddress(n)
          let multicast = true
          try {
            rx.addMembership(GROUP, n.ip)
          } catch (e) {
            if (!broadcast) throw e
            multicast = false
          }
          const tx = (current.tx = socketFactory('udp4'))
          tx.on('error', fail)
          tx.bind(0, n.ip, () => {
            if (!live()) return
            try {
              current.targets = []
              if (multicast) {
                try {
                  tx.setMulticastInterface(n.ip)
                  tx.setMulticastTTL(1)
                  current.targets.push(GROUP)
                } catch (e) {
                  if (!broadcast) throw e
                }
              }
              if (broadcast) {
                try {
                  tx.setBroadcast(true)
                  current.targets.push(broadcast)
                } catch (e) {
                  if (!current.targets.length) throw e
                }
              }
              current.ready = true
              send(true, advertise ? announce : ready)
            } catch (e) {
              fail(e)
            }
          })
        } catch (e) {
          fail(e)
        }
      })
    } catch (e) {
      fail(e)
    }
  }
  start()
  return {
    refresh: start,
    close() {
      stopped = true
      reset()
    },
  }
}

module.exports = { discover, PORT, GROUP }
