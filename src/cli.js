#!/usr/bin/env node
const { t, describe, cliLanguage, setLanguage, snapshot } = require('./i18n')
setLanguage(cliLanguage())
const { networks, check, policy, configure } = require('./network')
const { service, select, scan } = require('./service')
const { probe, remote } = require('./transport')
const fileSort = require('./file-sort')
const { disk } = require('./disk')
const { copy } = require('./copy')
const { createInterface } = require('node:readline/promises')
const { parseArgs } = require('node:util')
const path = require('node:path')
const log = (data) => console.log(JSON.stringify(data))
const schema = {
  version: 1,
  commands: [
    'networks',
    'update [--check]',
    'policy',
    'policy NETWORK blacklist|whitelist|off',
    'device NETWORK NODE allow|deny|inherit',
    'serve',
    'peers [--wait 2500]',
    'probe IP',
    'roots IP',
    'ls IP [ABSOLUTE_PATH] [--sort name|size|mtime] [--order asc|desc]',
    'stat IP ABSOLUTE_PATH',
    'get IP REMOTE_PATH LOCAL_DIR',
    'put IP LOCAL_PATH REMOTE_DIR',
  ],
  options: {
    '--network': t('cliNetwork'),
    '--node': t('cliNode'),
    '--sort': 'ls: name | size | mtime',
    '--order': 'ls: asc | desc',
    '--parallel': t('cliParallel'),
    '--progress': t('cliProgress'),
    '--dry-run': t('cliPreview'),
    '--conflict': 'get/put: skip | rename | overwrite | error',
  },
  output: 'stdout JSON {ok,result} / {ok:false,error:{code,message}}. ' + t('cliOutput'),
  copy: t('cliCopy'),
}
async function askConflict({ source, existing, dest, multiple }) {
  const input = createInterface({ input: process.stdin, output: process.stderr })
  const safe = (p) => String(p).replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g, '�')
  const options = { s: 'skip', r: 'rename' }
  if (existing.revision) options.o = 'overwrite'
  try {
    console.error(t('conflictTitle', { name: safe(existing.name) }))
    console.error(
      safe(source.path) + ' (' + source.size + ' B) → ' + safe(dest) + ' (' + existing.size + ' B)',
    )
    if (!existing.revision) console.error(t('upgradeTarget'))
    const labels = Object.entries(options).map(([letter, key]) => '[' + letter + '] ' + t(key))
    if (multiple)
      labels.push('[+a] ' + t('applyAll') + ' (sa / ra' + (options.o ? ' / oa' : '') + ')')
    for (;;) {
      const answer = (await input.question(labels.join('  ') + ' > ')).trim().toLowerCase() || 's'
      if (
        options[answer[0]] &&
        (answer.length === 1 || (multiple && answer.length === 2 && answer[1] === 'a'))
      )
        return { action: options[answer[0]], applyAll: answer.length === 2 }
    }
  } finally {
    input.close()
  }
}
async function main() {
  const {
    values: v,
    positionals: [cmd, a, b, c],
  } = parseArgs({
    allowPositionals: true,
    options: {
      network: { type: 'string' },
      check: { type: 'boolean' },
      node: { type: 'string' },
      parallel: { type: 'string' },
      wait: { type: 'string' },
      sort: { type: 'string' },
      order: { type: 'string' },
      progress: { type: 'boolean' },
      'dry-run': { type: 'boolean' },
      conflict: { type: 'string' },
      help: { type: 'boolean', short: 'h' },
      json: { type: 'boolean' },
    },
  })
  if (!cmd || cmd === 'help' || cmd === 'schema' || v.help) return schema
  if (v.conflict !== undefined)
    check(
      ['get', 'put'].includes(cmd) && ['error', 'skip', 'rename', 'overwrite'].includes(v.conflict),
      'usage',
    )
  const key = v.sort ?? 'name'
  const order = v.order ?? fileSort.next(key).order
  if (v.sort !== undefined || v.order !== undefined)
    check(cmd === 'ls' && fileSort.valid(key, order), 'usage')
  check(!v['dry-run'] || ['get', 'put'].includes(cmd), 'dryOnly')
  check(!v.check || cmd === 'update', 'usage')
  if (cmd === 'update') {
    const fs = require('node:fs'),
      os = require('node:os')
    const versionFile = path.join(__dirname, '..', 'VERSION')
    const version = fs.existsSync(versionFile)
      ? fs.readFileSync(versionFile, 'utf8').trim()
      : require('../package.json').version
    const base =
      process.platform === 'win32'
        ? process.env.LOCALAPPDATA
        : process.platform === 'darwin'
          ? path.join(os.homedir(), 'Library', 'Caches')
          : process.env.XDG_CACHE_HOME
    const cache = path.join(base || path.join(os.homedir(), '.cache'), 'zerofile', 'updates')
    const result = await require('./updates').getUpdate({
      version,
      cache,
      checkOnly: v.check,
      onProgress: v.progress
        ? (percent, tag) => console.error(JSON.stringify({ percent, tag }))
        : undefined,
    })
    return { version, ...result }
  }
  if (cmd === 'policy') return a ? configure(a, b) : policy()
  if (cmd === 'device') {
    check(b && c, 'deviceArgs')
    return configure(a, c, b)
  }
  if (cmd === 'serve') {
    const s = service()
    await s.refresh()
    const state = s.state()
    if (!state.networks.some((n) => n.listening)) {
      s.close()
      check(
        false,
        state.error || state.networks.find((n) => n.error)?.error || 'needPolicy',
        'ENETWORK',
      )
    }
    for (const sig of ['SIGINT', 'SIGTERM']) process.once(sig, () => s.close())
    return state
  }
  check(['networks', 'peers', 'roots', 'probe', 'ls', 'stat', 'get', 'put'].includes(cmd), 'usage')
  const nets = await networks()
  if (cmd === 'networks') return nets.map((n) => ({ ...n, rule: policy()[n.id] || null }))
  if (cmd === 'peers') {
    const ms = Number(v.wait || 2500)
    check(ms > 0 && ms <= 60000, 'waitRange')
    return scan(
      nets.filter((n) => !v.network || v.network === n.id),
      ms,
    )
  }
  check(['roots', 'probe', 'ls', 'stat', 'get', 'put'].includes(cmd) && a, 'usage')
  const n = select(nets, a, v.network)
  if (cmd === 'probe') return probe(n, a, v.node)
  const call = remote(n, a, { node: v.node })
  try {
    if (cmd === 'roots') return await call('roots')
    if (cmd === 'ls') {
      const listing = await call('list', { path: b || (await call('roots')).home })
      listing.items.sort(fileSort.compare({ key, order }, snapshot().locale))
      return listing
    }
    if (cmd === 'stat') return await call('stat', { path: b })
    check(b && c, 'needPaths')
    const local = disk(),
      [src, dst] = cmd === 'get' ? [call, local] : [local, call]
    const source = cmd === 'get' ? b : path.resolve(b),
      dir = cmd === 'get' ? path.resolve(c) : c
    if (v['dry-run'])
      return {
        source: await src('stat', { path: source }),
        target: await dst('stat', { path: dir }),
      }
    const result = await copy(src, dst, [source], dir, {
      onConflict:
        v.conflict === 'error'
          ? undefined
          : v.conflict || (process.stdin.isTTY && process.stderr.isTTY ? askConflict : undefined),
      parallel: Number(v.parallel || 4),
      progress: v.progress ? (event) => console.error(JSON.stringify(event)) : undefined,
    })
    if (result.skipped.length) process.exitCode = 2
    return result
  } finally {
    call.close()
  }
}
main()
  .then((result) => log({ ok: !process.exitCode, result }))
  .catch((e) => {
    log({ ok: false, error: { code: e.code || 'EUNKNOWN', message: describe(e) } })
    process.exitCode = 1
  })
