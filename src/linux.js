const { readFile } = require('node:fs/promises')
const { promisify } = require('node:util')
const run = promisify(require('node:child_process').execFile)
const { failure } = require('./i18n')

const mac = /^(?:[a-f0-9]{2}:){5}[a-f0-9]{2}$/i
function fromArp(text, iface, ip) {
  for (const line of text.split('\n')) {
    const [address, type, flags, hw, , dev] = line.trim().split(/\s+/)
    if (address === ip && dev === iface && Number(type) === 1 && Number(flags) & 2 && mac.test(hw))
      return hw
  }
}
function fromNeighbor(text, iface, ip) {
  for (const line of text.split('\n')) {
    const [address, key, dev, link, hw, ...states] = line.trim().split(/\s+/)
    if (
      address === ip &&
      key === 'dev' &&
      dev === iface &&
      link === 'lladdr' &&
      mac.test(hw) &&
      states.some((s) => ['REACHABLE', 'STALE', 'DELAY', 'PROBE', 'PERMANENT'].includes(s)) &&
      !states.some((s) => ['FAILED', 'INCOMPLETE', 'NOARP'].includes(s))
    )
      return hw
  }
}
async function neighbor(iface, ip) {
  try {
    const hw = fromArp(await readFile('/proc/net/arp', 'utf8'), iface, ip)
    if (hw) return hw
  } catch {}
  for (const file of ['/usr/sbin/ip', '/sbin/ip', '/usr/bin/ip', '/bin/ip']) {
    try {
      const { stdout } = await run(file, ['-4', 'neigh', 'show', 'to', ip], {
        timeout: 2000,
      })
      const hw = fromNeighbor(stdout, iface, ip)
      if (hw) return hw
      break
    } catch (e) {
      if (e.code !== 'ENOENT') break
    }
  }
  throw failure('identify', 'EIDENTITY')
}
module.exports = { fromArp, fromNeighbor, neighbor }
