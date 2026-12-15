const { failure } = require('./i18n')
const { execFile } = require('node:child_process')
const { promisify } = require('node:util')
const exec = promisify(execFile)
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const net = require('node:net')
const crypto = require('node:crypto')
const win = process.platform === 'win32'
const { readNetworks } = require('./zerotier')
const linux = process.platform === 'linux'
function policyPath(platform, env, home) {
  if (platform === 'linux') {
    const dir = env.XDG_CONFIG_HOME
    return path.posix.join(
      dir && path.posix.isAbsolute(dir) ? dir : path.posix.join(home, '.config'),
      'zerofile',
      'policy.json',
    )
  }
  if (platform === 'win32')
    return path.win32.join(
      env.APPDATA || path.win32.join(home, 'AppData', 'Roaming'),
      'ZeroFile',
      'policy.json',
    )
  return path.join(home, 'Library', 'Application Support', 'ZeroFile', 'policy.json')
}
const configPath = policyPath(process.platform, process.env, os.homedir())
const modes = ['blacklist', 'whitelist', 'off']
function check(ok, key, code = 'EINVAL', values) {
  if (!ok) throw failure(key, code, values)
}
function policy(file = configPath) {
  try {
    const obj = JSON.parse(fs.readFileSync(file, 'utf8'))
    check(obj && typeof obj === 'object' && !Array.isArray(obj), 'badPolicy')
    return obj
  } catch (e) {
    if (e.code === 'ENOENT') return {}
    throw e
  }
}
function configure(id, action, device, file = configPath) {
  check(/^[a-f0-9]{16}$/.test(id), 'netID')
  const rules = policy(file)
  const rule = (rules[id] ||= { mode: 'whitelist', devices: {} })
  if (device !== undefined) {
    check(/^[a-f0-9]{10}$/.test(device), 'nodeID')
    check(['allow', 'deny', 'inherit'].includes(action), 'badDevice')
    if (action === 'inherit') delete rule.devices[device]
    else rule.devices[device] = action
  } else {
    check(modes.includes(action), 'badMode')
    rule.mode = action
  }
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 })
  const tmp = file + '.' + crypto.randomUUID()
  fs.writeFileSync(tmp, JSON.stringify(rules, null, 2), { flag: 'wx', mode: 0o600 })
  fs.renameSync(tmp, file)
  return rule
}
function allowed(rule, device) {
  if (!/^[a-f0-9]{10}$/.test(device) || !['blacklist', 'whitelist'].includes(rule?.mode))
    return false
  const value = rule.devices?.[device]
  return value === 'allow' || (!value && rule.mode === 'blacklist')
}
function macBytes(mac) {
  return mac
    .toLowerCase()
    .split(/[:-]/)
    .map((h) => parseInt(h, 16))
}
// Reverse ZeroTier's network-specific Ethernet address mapping (node/MAC.hpp).
function nodeId(id, mac) {
  const bytes = Buffer.from(id, 'hex'),
    m = macBytes(mac)
  const head = (bytes[7] & 254) | 2
  check(
    m.length === 6 && m.every(Number.isInteger) && m[0] === (head === 0x52 ? 0x32 : head),
    'wrongNetwork',
    'EIDENTITY',
  )
  return Buffer.from(m.slice(1).map((v, i) => v ^ bytes[6 - i])).toString('hex')
}
function ipv4(ip) {
  return ip.split('.').reduce((v, n) => (v << 8) | Number(n), 0)
}
function broadcastAddress(n) {
  if (n.type !== 'PRIVATE' || n.broadcastEnabled !== true || n.prefix < 1 || n.prefix > 30)
    return null
  const address = ipv4(n.ip) | (0xffffffff >>> n.prefix)
  const bytes = [24, 16, 8, 0].map((shift) => (address >>> shift) & 255)
  return bytes[0] === 255 ? null : bytes.join('.')
}
function contains(n, ip) {
  if (!net.isIPv4(ip) || ip === n.ip || ip.startsWith('127.') || !n.prefix) return false
  const mask = -1 << (32 - n.prefix)
  return ((ipv4(n.ip) ^ ipv4(ip)) & mask) === 0
}
function parseNetworks(rows, interfaces = os.networkInterfaces(), platform = process.platform) {
  const result = []
  for (const row of rows) {
    const id = String(row.nwid || row.id).toLowerCase()
    const mac = String(row.mac).toLowerCase().replaceAll('-', ':')
    if (!/^(?:[0-9a-f]{2}:){5}[0-9a-f]{2}$/.test(mac)) continue
    if (row.status !== 'OK' || !/^[a-f0-9]{16}$/.test(id)) continue
    for (const cidr of row.assignedAddresses || []) {
      const [ip, bits] = cidr.split('/')
      if (!net.isIPv4(ip) || !Number.isInteger(+bits) || Number(bits) < 1 || Number(bits) > 31)
        continue
      const entry = Object.entries(interfaces).find(([name, addrs]) =>
        addrs.some(
          (a) =>
            a.address === ip &&
            !a.internal &&
            (a.mac.toLowerCase().replaceAll('-', ':') === mac ||
              (platform === 'darwin' && name === row.portDeviceName)),
        ),
      )
      if (!entry) continue
      result.push({
        id,
        ip,
        prefix: +bits,
        iface: entry[0],
        node: nodeId(id, mac),
        name: row.name || id,
        type: row.type,
        broadcastEnabled: row.broadcastEnabled === true,
      })
      break
    }
  }
  return result
}
// The Windows service may keep the control token private to the service account.
// Use only active ZeroTier adapters with a network ID and a matching virtual MAC.
function windowsAdapters(rows, interfaces = os.networkInterfaces()) {
  const links = []
  for (const row of [rows].flat()) {
    const { Name, InterfaceDescription, MacAddress, NetworkId, Up } = row
    if (
      Up === false ||
      !/^ZeroTier Virtual Port(?: #\d+)?$/i.test(InterfaceDescription) ||
      !MacAddress
    )
      continue
    const named = Name?.match(/^ZeroTier One \[([0-9a-f]{16})\](?: #\d+)?$/i)?.[1]?.toLowerCase()
    const id = NetworkId?.toLowerCase() || named
    if (!id || !/^[0-9a-f]{16}$/.test(id) || (named && named !== id)) continue
    const mac = MacAddress.replaceAll('-', ':').toLowerCase()
    try {
      nodeId(id, mac)
    } catch {
      continue
    }
    const addresses =
      interfaces[Name] ||
      Object.values(interfaces).find((list) => list.some((a) => a.mac?.toLowerCase() === mac)) ||
      []
    const assignedAddresses = addresses
      .filter((a) => a.cidr && a.mac?.toLowerCase() === mac && !a.address?.startsWith('169.254.'))
      .map((a) => a.cidr)
    links.push({ id, mac, status: 'OK', assignedAddresses, portDeviceName: Name })
  }
  return parseNetworks(links, interfaces, 'win32')
}
function networks() {
  return readNetworks(parseNetworks, windowsAdapters)
}
function parseArp(n, ip, out, isWin = win) {
  for (const line of out.split(/\r?\n/)) {
    if (
      isWin
        ? line.trim().split(/\s+/)[0] !== ip
        : !line.includes('(' + ip + ')') || !line.includes(' on ' + n.iface + ' ')
    )
      continue
    const m = line.match(/\b(?:[\da-f]{1,2}[:-]){5}[\da-f]{1,2}\b/i)
    if (m) return nodeId(n.id, m[0])
  }
  check(false, 'identify', 'EIDENTITY')
}
// Local development builds may include an in-process lookup module signed
// with the macOS Network Topology Observation entitlement.
let neighbor
if (
  process.platform === 'darwin' &&
  fs.existsSync(path.join(__dirname, '../build/Neighbor.node'))
) {
  neighbor = require('../build/Neighbor.node')
}
async function identify(n, ip) {
  check(contains(n, ip), 'subnet', 'EIDENTITY')
  if (linux) return nodeId(n.id, await require('./linux').neighbor(n.iface, ip))
  if (neighbor) {
    const mac = neighbor(n.iface, ip)
    if (mac) return nodeId(n.id, mac)
  }
  const file = win ? path.join(process.env.SystemRoot, 'System32', 'arp.exe') : '/usr/sbin/arp'
  let stdout
  try {
    ;({ stdout } = await exec(file, win ? ['-a', ip, '-N', n.ip] : ['-n', ip], {
      timeout: 3000,
      windowsHide: true,
    }))
  } catch (e) {
    // macOS 27 can suppress the ARP table for an app without Network
    // Topology Observation. Never trust a node ID claimed by such a peer.
    if (
      process.platform === 'darwin' &&
      e.code === 1 &&
      e.stdout?.includes('(' + ip + ') -- no entry')
    ) {
      throw failure('noNeighbor', 'ENONEIGHBOR')
    }
    throw failure('identify', 'EIDENTITY')
  }
  return parseArp(n, ip, stdout)
}
module.exports = {
  networks,
  windowsAdapters,
  policy,
  configure,
  allowed,
  check,
  parseNetworks,
  parseArp,
  nodeId,
  identify,
  contains,
  configPath,
  policyPath,
  broadcastAddress,
}
