const fs = require('node:fs')
const path = require('node:path')
const { promisify } = require('node:util')
const exec = promisify(require('node:child_process').execFile)
const { failure } = require('./i18n')

const options = { windowsHide: true, timeout: 4500, maxBuffer: 4 * 1024 * 1024 }
function executables(platform, env) {
  const windows = platform === 'win32'
  const p = windows ? path.win32 : path.posix
  const candidates = new Set()
  function add(file) {
    if (!file || !p.isAbsolute(file)) return
    if (windows && !/^[A-Za-z]:[\\/]/.test(file)) return
    candidates.add(p.normalize(file))
  }
  add(env.ZEROFILE_ZT_CLI)
  const search = (env.PATH || env.Path || '')
    .split(p.delimiter)
    .map((s) => s.trim().replace(/^"|"$/g, ''))
    .filter((d) => p.isAbsolute(d))
  if (!windows) {
    for (const dir of [
      '/usr/sbin',
      '/usr/bin',
      '/usr/local/sbin',
      '/usr/local/bin',
      '/opt/homebrew/bin',
      '/opt/zerotier-one',
      ...search,
    ]) {
      add(p.join(dir, 'zerotier-cli'))
    }
    for (const dir of ['/usr/sbin', '/usr/bin', '/usr/local/sbin', '/usr/local/bin'])
      add(p.join(dir, 'zerotier-one'))
  } else {
    const drive = env.SystemDrive || 'C:'
    const roots = new Set([
      env.ProgramW6432,
      env.ProgramFiles,
      env['ProgramFiles(x86)'],
      drive + '\\Program Files',
      drive + '\\Program Files (x86)',
    ])
    const dirs = []
    for (const root of roots)
      if (root) {
        for (const suffix of ['ZeroTier\\One', 'ZeroTier', 'ZeroTier One']) {
          dirs.push(p.join(root, suffix), p.join(root, suffix, 'bin'))
        }
      }
    for (const dir of [...dirs, ...search]) {
      for (const file of [
        'zerotier-cli.exe',
        'zerotier-one_x64.exe',
        'zerotier-one.exe',
        'zerotier-one_arm64.exe',
        'zerotier-one_x86.exe',
        'zerotier-cli.bat',
        'zerotier-cli.cmd',
      ])
        add(p.join(dir, file))
    }
  }
  return [...candidates]
}

function parseServicePath(value) {
  const match = String(value || '')
    .trim()
    .match(/^"?([a-z]:\\[^"]*?\\zerotier-one(?:_(?:x64|x86|arm64))?\.exe)"?(?:\s|$)/i)
  return match?.[1]
}
function invocation(file, windows, env) {
  const args = ['-j', 'listnetworks']
  if (windows && /\.(bat|cmd)$/i.test(file)) {
    // Never interpolate a path into shell syntax. Expand a single quoted
    // environment value with delayed expansion disabled, using fixed arguments.
    if (/["\r\n]/.test(file)) throw failure('readZT', 'EZT')
    return [
      path.win32.join(env.SystemRoot || 'C:\\Windows', 'System32', 'cmd.exe'),
      ['/d', '/v:off', '/s', '/c', '""%ZEROFILE_ZT_BATCH%" -j listnetworks"'],
      { ...options, windowsVerbatimArguments: true, env: { ...env, ZEROFILE_ZT_BATCH: file } },
    ]
  }
  if (/(?:^|[\\/])zerotier-one(?:_(?:x64|x86|arm64))?(?:\.exe)?$/i.test(file)) args.unshift('-q')
  return [file, args, options]
}

async function windowsInfo(run, env) {
  const exe = path.win32.join(
    env.SystemRoot || 'C:\\Windows',
    'System32',
    'WindowsPowerShell',
    'v1.0',
    'powershell.exe',
  )
  const script = path.join(__dirname, 'windows-adapters.ps1')
  // Read the bundled script from a fixed path. No network or file names
  // supplied by peers are passed to PowerShell.
  const { stdout } = await run(
    exe,
    ['-NoProfile', '-NonInteractive', '-Command', fs.readFileSync(script, 'utf8')],
    { ...options, timeout: 8000 },
  )
  return JSON.parse(stdout.trim().replace(/^\uFEFF/, ''))
}

async function readNetworks(
  parse,
  adapters,
  {
    platform = process.platform,
    env = process.env,
    run = exec,
    exists = fs.existsSync,
    inspect = windowsInfo,
  } = {},
) {
  const windows = platform === 'win32'
  let detected = false
  const tried = new Set()
  async function attempt(file) {
    if (!file || tried.has(file.toLowerCase()) || !exists(file)) return
    tried.add(file.toLowerCase())
    detected = true
    try {
      const { stdout } = await run(...invocation(file, windows, env))
      const rows = JSON.parse(stdout.trim().replace(/^\uFEFF/, ''))
      if (Array.isArray(rows)) return parse(rows)
    } catch {}
  }
  for (const file of executables(platform, env)) {
    const result = await attempt(file)
    if (result) return result
  }
  if (windows) {
    // CLI absent and CLI inaccessible are both common for non-admin installs.
    // Discover the service and driver independently of either case.
    let info
    try {
      info = await inspect(run, env)
    } catch {}
    if (info) {
      const rows = info.adapters || []
      detected ||= !!info.service || rows.length > 0
      const file = parseServicePath(info.service)
      const result = await attempt(file)
      if (result) return result
      const nets = adapters(rows)
      if (nets.length || (rows.length && rows.every((r) => !r.Up))) return nets
    }
  }
  throw failure(detected ? 'readZT' : 'installZT', 'EZT')
}
module.exports = { readNetworks, executables, parseServicePath, invocation }
