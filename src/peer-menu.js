const { t, describe } = require('./i18n')
const { check, configure } = require('./network')

function findPeer(state, target) {
  const { network, node, ip } = target
  const net = state.networks.find((n) => n.id === network)
  check(
    net?.listening && ['whitelist', 'blacklist'].includes(net.rule?.mode),
    'enableNetwork',
    'ENETWORK',
  )
  const peer = state.peers.find((p) => p.network === network && p.node === node && p.ip === ip)
  check(peer, 'changedPeer', 'EIDENTITY')
  return { net, peer }
}

// Only take the target from the renderer. Verification and rules come from
// the local service, and must still match when the user picks a menu item.
function openPeerMenu(Menu, win, service, target, send, save = configure) {
  const { net, peer } = findPeer(service.state(), target)
  const current = net.rule.devices?.[peer.node] || 'inherit'
  const clean = (value) =>
    String(value)
      .replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, ' ')
      .slice(0, 64)
      .replaceAll('&', '&&')
  const template = [
    { label: clean(net.name || net.id) + ' · ' + net.id, enabled: false },
    { label: peer.ip + ' · ' + peer.node, enabled: false },
    { type: 'separator' },
  ]
  if (peer.verified !== true) template.push({ label: t('notVerified'), enabled: false })
  for (const [action, key] of [
    ['deny', 'addBlock'],
    ['allow', 'addAllow'],
    ['inherit', 'inherit'],
  ]) {
    const checked = current === action
    template.push({
      label: t(key),
      type: 'radio',
      checked,
      enabled: peer.verified === true && !checked,
      click() {
        try {
          const latest = findPeer(service.state(), target)
          check(
            peer.verified === true && latest.peer.verified === true,
            'verifyFailed',
            'EIDENTITY',
          )
          if (checked) return
          save(net.id, action, peer.node)
          send('peer-rule', { state: service.state(), ip: peer.ip, action })
        } catch (e) {
          send('notice', describe(e))
        }
      },
    })
  }
  Menu.buildFromTemplate(template).popup({ window: win })
}
module.exports = { openPeerMenu }
