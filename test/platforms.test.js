const { test } = require('node:test')
const assert = require('node:assert/strict')
const { parseNetworks, windowsAdapters, policyPath } = require('../src/network')
const { readNetworks, executables, invocation, parseServicePath } = require('../src/zerotier')
const { fromArp, fromNeighbor } = require('../src/linux')
const id = '8056c2e21c123452'
const mac = '32:34:03:3e:d1:86'
const iface = 'Office'
const ip = '10.2.3.4'
const cidr = ip + '/24'
const interfaces = { [iface]: [{ address: ip, mac, cidr, internal: false }] }
const adapter = {
  Name: iface,
  NetworkId: id,
  InterfaceDescription: 'ZeroTier Virtual Port #2',
  MacAddress: mac.toUpperCase().replaceAll(':', '-'),
  Up: true,
}
const rows = [{ id, mac, status: 'OK', portDeviceName: iface, assignedAddresses: [cidr] }]
function detect(options) {
  return readNetworks(
    (rows) => parseNetworks(rows, interfaces, 'win32'),
    (list) => windowsAdapters(list, interfaces),
    { platform: 'win32', env: {}, exists: () => false, inspect: async () => ({}), ...options },
  )
}
test('Windows detects a renamed adapter via the driver ID even with no CLI executable', async () => {
  const result = await detect({ inspect: async () => ({ adapters: [adapter] }) })
  assert.equal(result[0].id, id)
  assert.equal(result[0].node, '0011223344')
  for (const edit of [
    { Up: false },
    { InterfaceDescription: 'Ethernet' },
    { MacAddress: '02:00:00:00:00:00' },
    { Name: 'ZeroTier One [0011223344556677]' },
  ]) {
    assert.deepEqual(windowsAdapters([{ ...adapter, ...edit }], interfaces), [])
  }
})
test('Windows reads a custom installation from the service path and invokes query mode only', async () => {
  const program = 'D:\\Tools Folder\\ZeroTier\\zerotier-one_x64.exe'
  const command = '"' + program + '" -C'
  assert.equal(parseServicePath(command), program)
  assert.equal(parseServicePath(program + ' -C'), program)
  assert.equal(parseServicePath('C:\\Windows\\cmd.exe /c something'), undefined)
  const result = await detect({
    exists: (file) => file === program,
    inspect: async () => ({ service: command }),
    run: async (file, args) => {
      assert.equal(file, program)
      assert.deepEqual(args, ['-q', '-j', 'listnetworks'])
      return { stdout: '\uFEFF' + JSON.stringify(rows) }
    },
  })
  assert.equal(result[0].ip, ip)
})
test('Windows supports bin, PATH and CLI wrappers with spaces', async () => {
  const bin = 'D:\\My ZeroTier\\bin'
  const paths = executables('win32', {
    Path: 'relative;"' + bin + '"',
    ProgramFiles: 'D:\\Applications',
  })
  assert(paths.includes('D:\\Applications\\ZeroTier\\One\\bin\\zerotier-one.exe'))
  assert(paths.includes(bin + '\\zerotier-cli.bat'))
  const file = bin + '\\zerotier-cli.cmd'
  const [cmd, args, options] = invocation(file, true, {})
  assert.match(cmd, /cmd\.exe$/)
  assert.equal(options.env.ZEROFILE_ZT_BATCH, file)
  assert(!args.join(' ').includes(bin))
  const result = await detect({
    env: { Path: bin },
    exists: (p) => p === file,
    run: async () => ({ stdout: JSON.stringify(rows) }),
  })
  assert.equal(result[0].id, id)
})
test('Windows distinguishes installed but inaccessible service from missing installation', async () => {
  await assert.rejects(detect({}), { messageKey: 'installZT' })
  await assert.rejects(detect({ inspect: async () => ({ service: 'D:\\Other\\service.exe' }) }), {
    messageKey: 'readZT',
  })
  const result = await detect({
    exists: (f) => f.endsWith('zerotier-one_x64.exe'),
    run: async () => {
      throw Error('unreadable')
    },
    inspect: async () => ({ adapters: [adapter] }),
  })
  assert.equal(result[0].id, id)
})
test('Linux checks the interface and accepts only complete neighbor records', () => {
  const arp = ip + ' 0x1 0x2 ' + mac + ' * zt0'
  assert.equal(fromArp(arp, 'zt0', ip), mac)
  assert.equal(fromArp(arp, 'eth0', ip), undefined)
  assert.equal(fromArp(arp.replace('0x2', '0x0'), 'zt0', ip), undefined)
  const item = ip + ' dev zt0 lladdr ' + mac + ' STALE'
  assert.equal(fromNeighbor(item, 'zt0', ip), mac)
  assert.equal(fromNeighbor(item, 'eth0', ip), undefined)
  assert.equal(fromNeighbor(item.replace('STALE', 'FAILED'), 'zt0', ip), undefined)
  assert.equal(fromNeighbor(item, 'zt0', '10.2.3.40'), undefined)
  assert.equal(parseNetworks(rows, interfaces, 'linux')[0].ip, ip)
  assert.deepEqual(
    parseNetworks([{ ...rows[0], mac: '32:00:00:00:00:00' }], interfaces, 'linux'),
    [],
  )
})
test('Linux supports standard CLI paths and absolute XDG config homes', async () => {
  assert.equal(policyPath('linux', {}, '/home/test'), '/home/test/.config/zerofile/policy.json')
  assert.equal(
    policyPath('linux', { XDG_CONFIG_HOME: '/opt/config' }, '/home/test'),
    '/opt/config/zerofile/policy.json',
  )
  assert.equal(
    policyPath('linux', { XDG_CONFIG_HOME: 'relative' }, '/home/test'),
    '/home/test/.config/zerofile/policy.json',
  )
  for (const file of ['/usr/sbin/zerotier-cli', '/usr/bin/zerotier-cli', '/alt/bin/zerotier-cli']) {
    const nets = await readNetworks((list) => parseNetworks(list, interfaces, 'linux'), null, {
      platform: 'linux',
      env: { PATH: '/alt/bin' },
      exists: (p) => p === file,
      run: async (f, args) => {
        assert.equal(f, file)
        assert.deepEqual(args, ['-j', 'listnetworks'])
        return { stdout: JSON.stringify(rows) }
      },
    })
    assert.equal(nets[0].ip, ip)
  }
})
