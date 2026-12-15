const { test } = require('node:test')
const assert = require('node:assert/strict')
const { mkdtempSync, rmSync } = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { configure, policy, allowed } = require('../src/network')
const { openPeerMenu } = require('../src/peer-menu')
const { supported, t, setLanguage } = require('../src/i18n')
function fixture(test, mode) {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'zf-menu-'))
  test.after(() => {
    rmSync(dir, { recursive: true, force: true })
    setLanguage('en')
  })
  const file = path.join(dir, 'policy.json')
  const save = (network, action, node) => configure(network, action, node, file)
  const network = '1234567890abcdef',
    other = 'fedcba0987654321'
  const device = { node: '12345abcde', network, ip: '10.2.4.10', verified: true }
  save(network, mode)
  save(other, 'whitelist')
  save(other, 'allow', device.node)
  const read = () => policy(file)
  const service = {
    state: () => ({
      networks: [network, other].map((id) => ({
        id,
        rule: read()[id],
        name: 'Test',
        listening: true,
      })),
      peers: [device, { ...device, network: other }],
    }),
  }
  const events = []
  function open() {
    let items
    const Menu = {
      buildFromTemplate: (template) => ({
        popup() {
          items = template
        },
      }),
    }
    openPeerMenu(
      Menu,
      {},
      service,
      { ...device, verified: true },
      (...args) => events.push(args),
      save,
    )
    return items.filter((i) => i.type === 'radio')
  }
  return { network, other, read, save, device, open, events }
}
for (const mode of ['blacklist', 'whitelist'])
  test('Right-click changes a single inbound rule in ' + mode, (t) => {
    const { network, other, read, device, open, events } = fixture(t, mode)
    const original = read()[other]
    for (const [index, decision] of [
      [0, false],
      [1, true],
      [2, mode === 'blacklist'],
    ]) {
      const item = open()[index]
      assert(item.enabled)
      item.click()
      assert.equal(events.at(-1)[0], 'peer-rule')
      assert.equal(open()[index].checked, true)
      assert.equal(read()[network].mode, mode)
      assert.equal(allowed(read()[network], device.node), decision)
      assert.deepEqual(read()[other], original)
    }
    assert.deepEqual(read()[network].devices, {})
  })
test('Reject unverified devices and stale menus, including changed IP or disabled network', (test) => {
  const { network, read, device, open, events, save } = fixture(test, 'whitelist')
  const items = open()
  device.verified = false
  assert(open().every((i) => !i.enabled))
  items[1].click()
  device.verified = true
  device.ip = '10.2.4.11'
  items[1].click()
  const active = open()
  save(network, 'off')
  active[1].click()
  assert.deepEqual(
    events.map((e) => e[0]),
    ['notice', 'notice', 'notice'],
  )
  assert.deepEqual(read()[network], { mode: 'off', devices: {} })
})
test('Device menu follows all app languages', (test) => {
  const { open } = fixture(test, 'blacklist')
  for (const lang of supported) {
    setLanguage(lang)
    assert.deepEqual(
      open().map((i) => i.label),
      [t('addBlock'), t('addAllow'), t('inherit')],
    )
  }
})
