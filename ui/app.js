'use strict'
const $ = (q) => document.querySelector(q)
const { call } = window.zf
let language, dateFormat, timestampFormat, numberFormat
function tr(key, values = {}) {
  const message = language.messages[key]
  return typeof message === 'string'
    ? message.replace(/\{(\w+)\}/g, (match, k) => values[k] ?? match)
    : key
}
function itemsLabel(n) {
  return tr(n === 1 ? 'item' : 'items', { n: numberFormat.format(n) })
}
function useLanguage(next) {
  language = next
  document.documentElement.lang = language.locale
  dateFormat = new Intl.DateTimeFormat(language.locale)
  timestampFormat = new Intl.DateTimeFormat(language.locale, {
    dateStyle: 'medium',
    timeStyle: 'medium',
  })
  numberFormat = new Intl.NumberFormat(language.locale, { maximumFractionDigits: 1 })
}
function translate(root) {
  for (const node of root.querySelectorAll('[data-text]')) node.textContent = tr(node.dataset.text)
  for (const attr of ['title', 'aria-label', 'placeholder']) {
    for (const node of root.querySelectorAll('[data-' + attr + ']'))
      node.setAttribute(attr, tr(node.getAttribute('data-' + attr)))
  }
}
function label(node, key) {
  node.dataset.text = key
  node.textContent = tr(key)
  return node
}
useLanguage(zf.locale)
translate(document)
$('#status').textContent = tr('reading')
document.body.classList.toggle('mac', zf.mac)
const shapes = {
  controls:
    'M3 6h4m6 0h8M3 18h10m6 0h2M13 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0M19 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  shield: 'M12 2 3 6v6q0 6 9 10 9-4 9-10V6z M8 12l3 3 5-6',
  eye: 'M2 12q10-16 20 0-10 16-20 0 M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  back: 'M15 6l-6 6 6 6',
  up: 'M5 11l7-7 7 7 M12 4v16',
  refresh: 'M20 10a8 8 0 1 0 0 5 M20 4v6h-6',
  home: 'M3 10l9-8 9 8v11h-6v-7H9v7H3z',
  transfer: 'M3 7h17l-4-4 M21 17H4l4 4',
  right: 'M3 12h18l-6-6 M21 12l-6 6',
  left: 'M21 12H3l6-6 M3 12l6 6',
  computer: 'M3 4h18v13H3z M12 17v4 M8 21h8',
  network: 'M9 3h6v6H9z M2 16h6v6H2z M16 16h6v6h-6z M5 16v-4h14v4 M12 9v3',
  plus: 'M12 4v16 M4 12h16',
  x: 'M5 5l14 14 M19 5 5 19',
  file: 'M5 2h9l5 5v15H5z M14 2v6h5 M9 13h6 M9 17h6',
  cloud: 'M7 18H6A5 5 0 1 1 6.8 8a6 6 0 0 1 11.5 1A4.5 4.5 0 0 1 18 18h-1 M9 15l3-3 3 3 M12 12v10',
  folder: 'M2 6q0-2 2-2h6l2 2h8q2 0 2 2v10q0 2-2 2H4q-2 0-2-2z',
}
function icon(which) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  const d = document.createElementNS(s.namespaceURI, 'path')
  s.setAttribute('viewBox', '0 0 24 24')
  d.setAttribute('d', shapes[which])
  for (const [k, v] of Object.entries(
    which === 'folder'
      ? { fill: '#74b2fa' }
      : {
          fill: 'none',
          stroke: 'currentColor',
          'stroke-width': 1.7,
          'stroke-linecap': 'round',
          'stroke-linejoin': 'round',
        },
  ))
    d.setAttribute(k, v)
  s.append(d)
  return s
}
function el(tag, cls = '', text = '') {
  const n = document.createElement(tag)
  n.className = cls
  n.textContent = text
  return n
}
function btn(text, fn, cls = '', symbol) {
  const b = el('button', cls, text)
  b.onclick = fn
  if (symbol) b.prepend(icon(symbol))
  return b
}
function icons(root) {
  root.querySelectorAll('[data-i]').forEach((n) => n.prepend(icon(n.dataset.i)))
}
icons(document)
function size(n) {
  if (!n) return '0 B'
  const i = Math.min(4, Math.floor(Math.log(n) / Math.log(1024)))
  return numberFormat.format(n / 1024 ** i) + ' ' + ['B', 'KB', 'MB', 'GB', 'TB'][i]
}
const clean = (e) =>
  String(e.message || e).replace(/^Error invoking remote method .*?: (?:Error: )?/, '')
let timer
function notice(e) {
  const t = $('#toast')
  t.textContent = clean(e)
  t.hidden = false
  clearTimeout(timer)
  timer = setTimeout(() => (t.hidden = true), 5200)
}
zf.onNotice(notice)
window.onunhandledrejection = (e) => notice(e.reason)
let state = { networks: [], peers: [] },
  peer = null,
  showHidden = false
const same = (a, b) => a?.node === b?.node && a?.network === b?.network
const modes = ['blacklist', 'whitelist', 'off']
function empty(title, detail, action, label, symbol = 'computer') {
  const div = el('div', 'empty')
  div.append(icon(symbol), el('b', '', title), el('p', '', detail))
  if (action) div.append(btn(label, action, 'primary'))
  return div
}
function deviceButton(n, title, sub, action, symbol, active) {
  const b = btn('', action, active ? 'active' : '', symbol)
  const label = el('span', '', title)
  label.append(el('small', '', sub))
  b.append(label)
  b.title = title + ' · ' + sub
  n.append(b)
  return b
}
function render(s) {
  state = s
  const nets = s.networks,
    enabled = nets.filter((n) => n.listening)
  $('#status').textContent =
    s.error ||
    (!nets.length
      ? tr('noNetwork')
      : tr('networkCount', { active: enabled.length, total: nets.length }))
  $('#networks').replaceChildren()
  for (const n of nets)
    deviceButton(
      $('#networks'),
      n.name,
      n.error || n.ip + ' · ' + tr(n.rule?.mode || 'pending'),
      settings,
      'network',
      n.listening,
    )
  // Update an open permissions dialog without replacing the user's edits.
  if ($('#rules').open) {
    for (const n of nets) {
      const message = document.getElementById('status-' + n.id)
      if (message) {
        message.textContent = n.error || ''
        message.hidden = !n.error
      }
    }
  }
  const box = $('#peers')
  box.replaceChildren()
  for (const p of s.peers) {
    const network = nets.find((n) => n.id === p.network)
    const override = network?.rule?.devices?.[p.node]
    const status = p.verified !== true ? 'notVerified' : override
    const button = deviceButton(
      box,
      p.name,
      p.ip + (status ? ' · ' + tr(status) : ''),
      () => choose(p),
      'computer',
      same(p, peer),
    )
    button.title += ' · ' + (network?.name || p.network) + ' · ' + p.node
    button.setAttribute('aria-haspopup', 'menu')
    button.oncontextmenu = (event) => {
      event.preventDefault()
      call('peerMenu', { network: p.network, node: p.node, ip: p.ip }).catch(notice)
    }
  }
  if (!s.peers.length)
    box.append(el('div', 'empty', enabled.length ? tr('searching') : tr('noPeers')))
  if (peer && !enabled.some((n) => n.id === peer.network)) {
    peer = null
    remote.reset()
  }
  if (!peer) remote.placeholder()
  $('#connect').disabled = !enabled.length
  local.update()
}
function settings() {
  const wrap = $('#rulesBody')
  wrap.replaceChildren()
  const dialog = $('#rules')
  const change = async (n, mode, node) => {
    try {
      render(await call('policy', n.id, mode, node))
      settings()
    } catch (e) {
      wrap.prepend(el('p', 'error', clean(e)))
    }
  }
  for (const n of state.networks) {
    const card = el('div', 'rule'),
      head = el('div', 'ruleTitle'),
      name = el('span', '', n.name)
    const detail = el('small', '', n.id + ' · ' + n.ip + ' · ')
    detail.append(label(el('span'), 'local'), ' ' + n.node)
    name.append(detail)
    head.append(name, label(el('small'), n.listening ? 'enabled' : 'disabled'))
    const group = el('div', 'mode')
    for (const mode of modes) {
      group.append(
        label(
          btn('', () => change(n, mode), n.rule?.mode === mode ? 'active' : ''),
          mode,
        ),
      )
    }
    card.append(head, group)
    const message = el('p', 'error', n.error || '')
    message.id = 'status-' + n.id
    message.hidden = !n.error
    card.append(message)
    if (n.rule && n.rule.mode !== 'off') {
      const devices = n.rule.devices || {},
        online = state.peers.filter((p) => p.network === n.id && p.verified !== false)
      for (const id of new Set([...Object.keys(devices), ...online.map((p) => p.node)])) {
        const row = el('div', 'device'),
          sel = el('select')
        for (const v of ['inherit', 'allow', 'deny']) sel.add(label(new Option('', v), v))
        sel.value = devices[id] || 'inherit'
        sel.onchange = () => change(n, sel.value, id)
        const device = el('span', 'ellipsis')
        const peerName = online.find((p) => p.node === id)?.name
        device.append(peerName || label(el('span'), 'offline'), ' · ' + id)
        row.append(device, sel)
        card.append(row)
      }
      const form = el('form'),
        input = el('input'),
        sel = el('select')
      input.dataset.placeholder = 'nodeInput'
      input.placeholder = tr('nodeInput')
      input.required = true
      input.pattern = '[a-fA-F0-9]{10}'
      sel.add(label(new Option('', 'deny'), 'deny'))
      sel.add(label(new Option('', 'allow'), 'allow'))
      sel.value = n.rule.mode === 'whitelist' ? 'allow' : 'deny'
      form.append(input, sel, label(el('button'), 'add'))
      form.onsubmit = (e) => {
        e.preventDefault()
        change(n, sel.value, input.value.toLowerCase())
      }
      card.append(form)
    }
    wrap.append(card)
  }
  if (!state.networks.length) wrap.append(el('p', 'error', state.error || tr('needIPv4')))
  if (!dialog.open) dialog.showModal()
}
function manual() {
  $('#which').replaceChildren(
    ...state.networks.filter((n) => n.listening).map((n) => new Option(n.name, n.id)),
  )
  $('.message').textContent = ''
  $('#manual').showModal()
  $('#ip').focus()
}
$('#manual form').onsubmit = async (e) => {
  e.preventDefault()
  $('.message').textContent = tr('verifying')
  try {
    const p = await call('connect', $('#ip').value.trim(), $('#which').value)
    $('#manual').close()
    choose(p)
    render(await call('state'))
  } catch (e) {
    $('.message').textContent = clean(e)
  }
}
function choose(p) {
  peer = p
  remote.reset()
  remote.load()
  render(state)
}
const preferencesDialog = $('#preferences')
let preferencesState
const switches = ['login', 'silent', 'autoUpdate']
function renderPreferences(model) {
  preferencesState = model
  const update = model.update
  for (const key of switches) {
    const field = $('#' + key)
    field.checked = model[key]
    field.disabled = key === 'login' && !model.loginSupported
  }
  const hint = $('#loginNote')
  hint.hidden = model.loginSupported && !model.approval
  hint.textContent = tr(model.approval ? 'loginApproval' : 'loginUnavailable')
  $('#version').textContent = 'ZeroFile ' + model.version
  const downloaded = update.status === 'downloaded'
  const busy = ['checking', 'downloading'].includes(update.status)
  const message = $('#updateStatus')
  message.hidden = update.status === 'idle'
  message.classList.toggle(
    'error',
    ['updateFailed', 'badUpdate', 'noPackage'].includes(update.status),
  )
  message.textContent = message.hidden
    ? ''
    : tr(downloaded ? 'updateReady' : update.status, { version: update.tag })
  const bar = $('#updateProgress')
  bar.hidden = update.status !== 'downloading'
  if (Number.isFinite(update.percent)) bar.value = update.percent
  else bar.removeAttribute('value')
  $('#signatureHint').hidden = !model.localBuild
  $('#checkUpdate').disabled = busy
  $('#revealUpdate').hidden = !downloaded
  $('#openPreferences').classList.toggle('ready', downloaded)
}
function preferenceError(error) {
  const display = $('#preferenceError')
  display.hidden = !error
  display.textContent = error ? clean(error) : ''
}
async function openPreferences() {
  preferenceError(null)
  renderPreferences(await call('settings'))
  if (!preferencesDialog.open) preferencesDialog.showModal()
}
for (const key of switches) {
  const input = $('#' + key)
  input.onchange = async () => {
    input.disabled = true
    preferenceError(null)
    try {
      renderPreferences(await call('preference', key, input.checked))
    } catch (error) {
      renderPreferences(await call('settings'))
      preferenceError(error)
    }
  }
}
$('#openPreferences').onclick = openPreferences
$('#checkUpdate').onclick = async () => {
  preferenceError(null)
  $('#checkUpdate').disabled = true
  try {
    await call('checkUpdate')
  } catch (e) {
    preferenceError(e)
  } finally {
    renderPreferences(await call('settings'))
  }
}
$('#revealUpdate').onclick = () => call('showUpdate').catch(preferenceError)
$('#releases').onclick = () => call('releases').catch(preferenceError)
zf.onSettings(openPreferences)
zf.onUpdate((update) => {
  if (preferencesState) renderPreferences({ ...preferencesState, update })
  else $('#openPreferences').classList.toggle('ready', update.status === 'downloaded')
})
window.addEventListener('focus', () => {
  if (preferencesDialog.open) call('settings').then(renderPreferences)
})
$('#connect').onclick = manual
$('#settings').onclick = settings
document.querySelectorAll('.close').forEach((b) => (b.onclick = () => b.closest('dialog').close()))
$('#discover').onclick = async () => render(await call('refresh'))
$('#hidden').onclick = () => {
  showHidden = !showHidden
  $('#hidden').classList.toggle('active', showHidden)
  local.draw()
  remote.draw()
}
function pane(isRemote) {
  const root = $(isRemote ? '#remote' : '#local')
  root.append($('#pane').content.cloneNode(true))
  const find = (q) => root.querySelector('.' + q)
  translate(root)
  icons(root)
  find('deviceIcon').append(icon(isRemote ? 'network' : 'computer'))
  const title = find('title'),
    list = find('list'),
    field = find('path'),
    foot = find('foot'),
    drives = find('drives'),
    action = find('transfer')
  title.textContent = tr(isRemote ? 'remote' : 'local')
  action.append(
    icon(isRemote ? 'left' : 'right'),
    label(el('span'), isRemote ? 'download' : 'upload'),
  )
  let data,
    seq = 0,
    history = [],
    anchor = -1,
    visible = []
  const selection = new Set()
  const sortKey = 'zerofile.sort.' + root.id
  const headers = root.querySelectorAll('[data-sort]')
  let sort = fileSort.next('name')
  try {
    const saved = JSON.parse(localStorage.getItem(sortKey))
    if (fileSort.valid(saved?.key, saved?.order)) sort = saved
  } catch {} // Sorting also works when persistent storage is unavailable.
  function updateHeaders() {
    for (const header of headers) {
      const current = header.dataset.sort === sort.key
      header.parentElement.setAttribute(
        'aria-sort',
        current ? (sort.order === 'asc' ? 'ascending' : 'descending') : 'none',
      )
    }
  }
  for (const header of headers) {
    header.onclick = () => {
      sort = fileSort.next(header.dataset.sort, sort)
      try {
        localStorage.setItem(sortKey, JSON.stringify(sort))
      } catch {}
      updateHeaders()
      draw(true)
    }
  }
  updateHeaders()
  function reset() {
    seq++
    data = null
    history = []
    selection.clear()
    field.value = ''
    drives.replaceChildren()
    list.replaceChildren()
    foot.replaceChildren()
    update()
  }
  function placeholder() {
    title.textContent = tr('remote')
    root.classList.add('idle')
    const enabled = state.networks.some((n) => n.listening)
    list.replaceChildren(
      enabled
        ? empty(tr('choosePeer'), tr('choosePeerInfo'), manual, tr('byIP'), 'network')
        : empty(
            tr('chooseNet'),
            state.error || tr('chooseNetInfo'),
            settings,
            tr('setAccess'),
            'network',
          ),
    )
    foot.textContent = tr('onlyZT')
    action.disabled = true
  }
  async function load(p, remember = true) {
    if (isRemote && !peer) return placeholder()
    const turn = ++seq,
      old = data?.path
    root.classList.remove('idle')
    title.textContent = isRemote ? peer.name : tr('local')
    data = null
    selection.clear()
    update()
    list.replaceChildren(el('div', 'empty', tr('loading')))
    try {
      const result = await call('browse', isRemote ? peer : null, p)
      if (turn !== seq) return
      if (old && remember && old !== result.path) history.push(old)
      data = result
      field.value = field.title = data.path
      field.scrollLeft = field.scrollWidth
      find('back').disabled = !history.length
      find('up').disabled = data.parent === data.path
      drives.replaceChildren(
        label(new Option('', ''), 'drives'),
        ...data.drives.map((d) => new Option(d, d)),
      )
      draw()
      local.update()
      remote.update()
    } catch (e) {
      if (turn !== seq) return
      field.value = p || ''
      find('back').disabled = !history.length
      list.replaceChildren(empty(tr('cannotOpen'), clean(e), () => load(p, false), tr('reconnect')))
      foot.textContent = isRemote
        ? tr('localID') + ' · ' + (state.networks.find((n) => n.id === peer.network)?.node || '')
        : tr('checkFiles')
    }
  }
  function update() {
    if (!data) {
      action.disabled = true
      return
    }
    action.disabled = !selection.size || !peer || !local.path() || !remote.path()
    foot.replaceChildren(
      el(
        'span',
        '',
        selection.size
          ? tr('selected', { n: numberFormat.format(selection.size) })
          : itemsLabel(visible.length),
      ),
      el('span', '', tr('dragHint', { app: tr(zf.mac ? 'finder' : 'explorer') })),
    )
  }
  function highlight() {
    for (const row of list.querySelectorAll('.row'))
      row.classList.toggle('sel', selection.has(row.item.path))
    update()
  }
  function draw(keepSelection = false) {
    if (!data) return
    const previousAnchor = keepSelection ? visible[anchor] : null
    if (!keepSelection) selection.clear()
    visible = data.items.filter((i) => showHidden || !i.name.startsWith('.'))
    visible.sort(fileSort.compare(sort, language.locale))
    anchor = previousAnchor ? visible.indexOf(previousAnchor) : -1
    const frag = document.createDocumentFragment()
    visible.forEach((item, i) => {
      const row = el('div', 'row'),
        file = el('div', 'filename')
      row.item = item
      row.classList.toggle('sel', selection.has(item.path))
      const date = el('span', 'date', '—')
      if (Number.isFinite(item.mtime)) {
        date.textContent = dateFormat.format(item.mtime)
        date.title = timestampFormat.format(item.mtime)
      }
      file.append(icon(item.kind === 'dir' ? 'folder' : 'file'), el('span', '', item.name))
      file.title = item.name
      row.append(
        file,
        el(
          'span',
          '',
          item.kind === 'file' ? size(item.size) : item.kind === 'dir' ? '—' : tr('other'),
        ),
        date,
      )
      if (['dir', 'file'].includes(item.kind)) {
        row.classList.add('draggable')
        row.onpointerdown = (event) =>
          startDrag(event, isRemote, () => {
            if (!selection.has(item.path)) {
              selection.clear()
              selection.add(item.path)
              anchor = i
              highlight()
            }
            return visible.filter((entry) => selection.has(entry.path))
          })
        row.ondblclick = () => (item.kind === 'dir' ? load(item.path) : send(isRemote, [item.path]))
        row.onclick = (e) => {
          if (e.shiftKey && anchor >= 0) {
            selection.clear()
            for (const x of visible.slice(Math.min(i, anchor), Math.max(i, anchor) + 1))
              if (['dir', 'file'].includes(x.kind)) selection.add(x.path)
          } else {
            if (!e.metaKey && !e.ctrlKey) selection.clear()
            if (selection.has(item.path)) selection.delete(item.path)
            else selection.add(item.path)
            anchor = i
          }
          highlight()
        }
      }
      frag.append(row)
    })
    list.replaceChildren(
      visible.length
        ? frag
        : empty(
            tr('empty'),
            isRemote ? tr('dropUpload') : tr('dropDownload'),
            null,
            null,
            'folder',
          ),
    )
    list.scrollTop = 0
    update()
  }
  action.onclick = () => send(isRemote, [...selection])
  find('home').onclick = () => load()
  find('up').onclick = () => data && load(data.parent)
  find('back').onclick = () => history.length && load(history.pop(), false)
  find('reload').onclick = () => load(data?.path || field.value || undefined, false)
  field.onkeydown = (e) => {
    if (e.key === 'Enter') load(field.value)
    if (e.key === 'Escape') field.value = data?.path || ''
  }
  drives.onchange = () => drives.value && load(drives.value)
  function relabel() {
    title.textContent = isRemote ? peer?.name || tr('remote') : tr('local')
    if (!data) return
    const scroll = list.scrollTop
    draw(true)
    list.scrollTop = scroll
  }
  return { reset, placeholder, load, draw, update, relabel, path: () => data?.path }
}
const local = pane(false),
  remote = pane(true)
const startDrag = fileDrags({
  itemsLabel,
  destination(hit, fromRemote) {
    const pane = $(fromRemote ? '#local' : '#remote')
    const dir = (fromRemote ? local : remote).path()
    if (!peer || !dir || !hit || !pane.contains(hit)) return null
    const row = hit.closest('.row')
    const folder = row?.item.kind === 'dir' ? row : null
    return { pane, folder, dir: folder?.item.path || dir }
  },
  transfer: send,
  exportFiles(fromRemote, items) {
    const task = fromRemote
      ? call('drag', peer, items)
      : call(
          'localDrag',
          items.map((item) => item.path),
        )
    task.catch(notice)
  },
})
async function send(get, paths, dir) {
  const target = get ? local : remote
  const job = { direction: get ? 'get' : 'put', paths, dir: dir || target.path(), peer }
  if (!peer || !job.dir) return notice(tr('openBoth'))
  await run(job)
}
async function run(job) {
  const target = job.direction === 'get' ? local : remote
  const key = (job.id = crypto.randomUUID())
  retries.set(key, job)
  try {
    const result = await call('transfer', job)
    if (result.skipped.length) notice(tr('skipped', { n: result.skipped.length }))
    retries.delete(key)
  } catch (e) {
    notice(e)
  } finally {
    if (target.path()) target.load(target.path(), false)
  }
}
const tasks = new Map(),
  retries = new Map()
function drawTasks() {
  const box = $('#tasks')
  box.replaceChildren()
  if (!tasks.size) box.append(el('div', 'empty', tr('queueHint')))
  $('#count').textContent = tasks.size || ''
  for (const t of [...tasks.values()].reverse()) {
    const row = el('div', 'task')
    const name = el('span', 'ellipsis', t.source.split(/[\\/]/).pop())
    name.title = t.source
    row.append(icon(t.direction === 'get' ? 'left' : 'right'), name)
    const bar = el('progress')
    bar.value = t.total ? (t.bytes + (t.skippedBytes || 0)) / t.total : t.done && !t.failed ? 1 : 0
    const speed = (t.bytes - t.reused) / Math.max(0.1, (Date.now() - t.start) / 1000)
    row.append(
      el(
        'span',
        '',
        size(t.bytes) + (t.done ? '' : ' / ' + size(t.total) + ' · ' + size(speed) + '/s'),
      ),
      bar,
    )
    const status = t.status
      ? tr(t.status, { n: t.skipped })
      : t.messageKey
        ? tr(t.messageKey, t.values)
        : t.error
    const result = el('span', 'result ellipsis' + (t.failed ? ' error' : ''), status)
    result.title = status
    row.append(result)
    if (!t.done) row.append(btn(tr('pause'), () => call('pause', t.id)))
    const job = retries.get(t.id)
    if (t.failed && job)
      row.append(
        btn(tr('retry'), () => {
          tasks.delete(t.id)
          retries.delete(t.id)
          run(job)
        }),
      )
    box.append(row)
  }
}
zf.onPeerRule(({ state: next, ip, action }) => {
  render(next)
  notice(ip + ' · ' + tr(action))
})
zf.onTask((t) => {
  tasks.set(t.id, t)
  drawTasks()
})
$('#clear').onclick = () => {
  for (const [id, t] of tasks)
    if (t.done) {
      tasks.delete(id)
      retries.delete(id)
    }
  drawTasks()
}
zf.onLocale((next) => {
  useLanguage(next)
  translate(document)
  if (preferencesState) renderPreferences(preferencesState)
  local.relabel()
  remote.relabel()
  drawTasks()
  render(state)
  call('state').then(render)
})
drawTasks()
local.load()
call('state').then((s) => {
  render(s)
  if (s.networks.some((n) => !n.rule)) settings()
  setInterval(async () => render(await call('state')), 4000)
})
