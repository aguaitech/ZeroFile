const { t, describe } = require('./i18n')
const path = require('node:path')
const { spawn } = require('node:child_process')
const { createInterface } = require('node:readline')
const { randomUUID } = require('node:crypto')
const fs = require('node:fs/promises')
const { segment } = require('./disk')
const { check } = require('./network')
function setup(app, transfer, report, native) {
  const jobs = new Map()
  const mac = process.platform === 'darwin'
  let helper,
    ready = false,
    busy = false
  // Finder requests one promise per item. Queue the callbacks so even large
  // selections stay within the task limit and each gets its own final URL.
  let queue = Promise.resolve()
  function promised(token, p) {
    const job = jobs.get(token)
    jobs.delete(token)
    if (!p) return
    if (!job) return native.finish(token, t('dragEnded'))
    queue = queue.then(() => writePromise(token, job, p))
  }
  async function writePromise(token, job, p) {
    let error = ''
    try {
      await transfer(
        {
          peer: job.peer,
          paths: [job.item.path],
          direction: 'get',
          dir: path.dirname(p),
          rename: path.basename(p),
        },
        job.batch,
      )
    } catch (e) {
      error = describe(e)
      report(error)
    } finally {
      native.finish(token, error)
    }
  }
  if (mac) {
    try {
      native ??= require('../build/PromiseDrag.node')
    } catch {}
  } else {
    const cache = path.join(app.getPath('temp'), 'ZeroFile-Drag')
    async function prune() {
      await fs.mkdir(cache, { recursive: true })
      for (const ent of await fs.readdir(cache, { withFileTypes: true })) {
        if (!ent.isDirectory() || !/^zf-[a-zA-Z0-9]{6}$/.test(ent.name)) continue
        const p = path.join(cache, ent.name)
        if ((await fs.lstat(p)).mtimeMs < Date.now() - 86400000)
          await fs.rm(p, { recursive: true, force: true })
      }
    }
    const prepared = prune().catch(() => {})
    const script = path.join(__dirname, '..', 'native', 'Drop.cs')
    const exe = path.join(
      process.env.SystemRoot,
      'System32',
      'WindowsPowerShell',
      'v1.0',
      'powershell.exe',
    )
    helper = spawn(
      exe,
      [
        '-NoProfile',
        '-NonInteractive',
        '-STA',
        '-Command',
        'Add-Type -Path $env:ZF_DROP -ReferencedAssemblies System.Windows.Forms,System.Drawing; [ZeroFileDrop]::Run()',
      ],
      { env: { ...process.env, ZF_DROP: script }, windowsHide: true },
    )
    helper.on('error', () => {
      ready = false
    })
    helper.stdin.on('error', () => {
      ready = false
    })
    helper.on('exit', () => {
      ready = false
    })
    helper.stderr.resume()
    createInterface({ input: helper.stdout }).on('line', async (line) => {
      const [action, token] = line.trim().split(' ')
      if (action === 'ready') {
        ready = true
        return
      }
      if (action === 'end') {
        jobs.delete(token)
        busy = false
        return
      }
      if (action !== 'fetch') return
      const job = jobs.get(token)
      try {
        await prepared
        const names = job.items.map((item) => segment(item.name, true))
        const dir = await fs.mkdtemp(path.join(cache, 'zf-'))
        await transfer({
          peer: job.peer,
          direction: 'get',
          paths: job.items.map((item) => item.path),
          dir,
        })
        const paths = names.map((name) => path.join(dir, name))
        helper.stdin.write(Buffer.from(paths.join('\0')).toString('base64') + '\n')
      } catch (e) {
        report(describe(e))
        helper.stdin.write('\n')
      }
    })
    app.once('before-quit', () => helper.kill())
  }
  return (peer, items) => {
    check(peer && Array.isArray(items) && items.length, 'selectFiles')
    for (const item of items) check(['file', 'dir'].includes(item.kind), 'selectFiles')
    if (mac) {
      check(native, 'dragUnavailable')
      const entries = items.map((item) => ({
        token: randomUUID(),
        name: segment(item.name, false),
        directory: item.kind === 'dir',
      }))
      const batch = items.length > 1 ? {} : undefined
      entries.forEach(({ token }, i) => jobs.set(token, { peer, item: items[i], batch }))
      try {
        native.start(entries, promised)
      } catch (e) {
        entries.forEach(({ token }) => jobs.delete(token))
        e.message = describe(e)
        throw e
      }
    } else {
      check(ready && !busy, 'dragUnavailable')
      const token = randomUUID()
      jobs.set(token, { peer, items })
      busy = true
      helper.stdin.write(token + '\n')
    }
  }
}
module.exports = { setup }
