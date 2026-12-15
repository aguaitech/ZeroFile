// Isolated Electron regression test. Neither network access nor real policy changes.
const { app } = require('electron')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const assert = require('node:assert/strict')
const { disk } = require('../src/disk')
const { copy } = require('../src/copy')
const manual = process.argv.includes('--manual')
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ZeroFile-drag-'))
const left = path.join(dir, 'local'),
  right = path.join(dir, 'remote')
const marker = 'drag smoke test'
for (const p of [left, right]) fs.mkdirSync(path.join(p, 'Folder'), { recursive: true })
for (const name of ['alpha.txt', 'beta.txt']) fs.writeFileSync(path.join(left, name), marker)
for (const name of ['Remote A.txt', 'Remote B.txt'])
  fs.writeFileSync(path.join(right, name), marker)
fs.writeFileSync(path.join(right, 'Folder', 'Nested.txt'), marker)
app.setPath('userData', dir)
const peer = { node: '0011223344', network: '1122334455667788', name: '测试电脑', ip: '10.0.0.1' }
const local = disk(),
  remote = disk()
const jobs = [],
  exportsStarted = []
require('../src/network').configure = () => {
  throw Error('policy disabled in test')
}
require('../src/service').service = () => ({
  refresh: async () => {},
  close: () => {},
  state: () => ({
    peers: [peer],
    networks: [
      {
        id: peer.network,
        ip: '10.0.0.2',
        name: '测试网络',
        node: '1122334455',
        listening: true,
        rule: { mode: 'blacklist', devices: {} },
      },
    ],
  }),
  async browse(peer, p) {
    const folder = p || (peer ? right : left)
    assert(folder.startsWith(dir))
    return { ...(await local('roots')), ...(await local('list', { path: folder })) }
  },
  async transfer(job, options) {
    jobs.push(job)
    const fromRemote = job.direction === 'get'
    if (!manual) assert(job.dir.startsWith(dir))
    assert(job.paths.every((p) => p.startsWith(dir)))
    return copy(fromRemote ? remote : local, fromRemote ? local : remote, job.paths, job.dir, {
      ...options,
      rename: job.rename,
    })
  },
})
const destination = path.join(dir, 'output')
if (!manual) {
  fs.mkdirSync(destination)
  const mod = require('../src/drag')
  const original = mod.setup
  const target = process.platform === 'darwin' ? require('../build/PromiseTest.node') : null
  mod.setup = (...args) => {
    const native = target && {
      start: (entries, cb) => target.receive(entries, cb, destination),
      finish: target.finish,
    }
    const send = native && original(...args, native)
    return (peer, items) => {
      exportsStarted.push(items)
      send?.(peer, items)
    }
  }
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
async function until(fn) {
  for (let i = 0; i < 100; i++) {
    if (await fn()) return
    await wait(30)
  }
  throw Error('Timeout: ' + fn.toString())
}
app.on('browser-window-created', (_, win) => {
  const wc = win.webContents
  const js = (s) => wc.executeJavaScript(s)
  const errors = []
  wc.on('console-message', (d) => {
    if (d.level === 'error') errors.push(d.message)
  })
  wc.once('did-finish-load', async () => {
    try {
      win.setBounds({ x: 20, y: 45, width: 980, height: 650 })
      win.show()
      win.focus()
      wc.setBackgroundThrottling(false)
      await until(() => js('document.querySelector("#peers button")!=null'))
      await js('document.querySelector("#peers button").click()')
      await until(() =>
        js(
          'document.querySelectorAll("#remote .row").length===3 && document.querySelectorAll("#local .row").length===3',
        ),
      )
      if (manual) {
        console.log('ready', dir)
        return
      }
      await js(`window.trace=[]
       for(const k of ['pointerdown','pointermove','pointerup','blur','pointercancel','lostpointercapture','gotpointercapture']) window.addEventListener(k,e=>trace.push([k,e.clientX,e.clientY,e.buttons,e.target.className,document.body.className]),true)`)
      const point = (sel, x = 0.5) =>
        js(
          '(()=>{let r=document.querySelector(' +
            JSON.stringify(sel) +
            ').getBoundingClientRect();return {x:Math.floor(r.x+r.width*' +
            x +
            '),y:Math.floor(r.y+r.height/2)}})()',
        )
      async function mouse(type, at, modifiers = []) {
        // Wait for Chromium to dispatch the requested event before the next one.
        const expected = type.replace('mouse', 'pointer').toLowerCase()
        await js(`window.gotInput=false
          window.addEventListener('${expected}',function watch(e){
            if(Math.abs(e.clientX-${at.x})>1||Math.abs(e.clientY-${at.y})>1)return
            window.removeEventListener('${expected}',watch,true)
            window.gotInput=true
          },true)`)
        wc.sendInputEvent({ type, ...at, button: 'left', clickCount: 1, modifiers })
        await until(() => js('window.gotInput'))
      }
      async function click(p, mods = []) {
        await mouse('mouseDown', p, mods)
        await mouse('mouseUp', p, mods)
      }
      async function drag(a, b, expectHover) {
        await mouse('mouseDown', a)
        await mouse('mouseMove', { x: a.x + 12, y: a.y }, ['leftbuttondown'])
        await mouse('mouseMove', b, ['leftbuttondown'])
        if (expectHover)
          assert(await js('!!document.querySelector(' + JSON.stringify(expectHover) + ')'))
        await mouse('mouseUp', b)
        await wait(100)
      }
      await js('document.querySelector("#settings").click()')
      assert.deepEqual(
        await js('Array.from(document.querySelectorAll(".mode button"),n=>n.textContent)'),
        ['blacklist', 'whitelist', 'off'].map((k) => require('../src/i18n').t(k)),
      )
      await js('document.querySelector("#rules").close()')
      win.focus()
      wc.focus()
      await until(
        () =>
          win.isFocused() && js('document.hasFocus() && !document.querySelector("dialog[open]")'),
      )
      await js(
        'new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))',
      )
      assert.equal(await js('document.querySelectorAll(".row button").length'), 0)
      const a = await point('#local .row:nth-child(2)', 0.91),
        b = await point('#local .row:nth-child(3)')
      await click(a)
      assert.equal(await js('document.querySelectorAll("#local .row.sel").length'), 1)
      await click(b, [process.platform === 'darwin' ? 'meta' : 'control'])
      assert.equal(await js('document.querySelectorAll("#local .row.sel").length'), 2)
      await drag(a, await point('#remote .row'), '.drop-folder')
      assert.equal(jobs[0].paths.length, 2)
      for (const name of ['alpha.txt', 'beta.txt'])
        assert.equal(fs.readFileSync(path.join(right, 'Folder', name), 'utf8'), marker)
      await drag(
        await point('#remote .row:nth-child(2) .filename'),
        await point('#local .list'),
        '#local.drop',
      )
      assert.equal(fs.readFileSync(path.join(left, 'Remote A.txt'), 'utf8'), marker)
      await drag(await point('#remote .row'), await point('#local .list'), '#local.drop')
      assert.equal(fs.readFileSync(path.join(left, 'Folder', 'Nested.txt'), 'utf8'), marker)
      await drag(await point('#remote .row'), await point('#remote .list'))
      assert.equal(jobs.length, 3)
      const outside = { x: 1024, y: 290 }
      await click(await point('#remote .row:nth-child(2)'))
      await click(await point('#remote .row:nth-child(3)'), [
        process.platform === 'darwin' ? 'meta' : 'control',
      ])
      await drag(await point('#remote .row:nth-child(3)', 0.95), outside)
      await until(() => exportsStarted.length > 0)
      assert.deepEqual(
        exportsStarted.map((items) => items.map((i) => i.name)),
        [['Remote A.txt', 'Remote B.txt']],
      )
      if (process.platform === 'darwin') {
        await until(() => fs.existsSync(path.join(destination, 'Remote B.txt')))
        for (const name of ['Remote A.txt', 'Remote B.txt'])
          assert.equal(fs.readFileSync(path.join(destination, name), 'utf8'), marker)
        await drag(await point('#remote .row'), outside)
        await until(() => fs.existsSync(path.join(destination, 'Folder', 'Nested.txt')))
        assert.equal(jobs.length, 6)
      } else assert.equal(jobs.length, 3)
      assert.equal(
        await js('document.querySelectorAll(".drop,.drop-folder,body.dragging").length'),
        0,
      )
      assert.deepEqual(errors, [])
      console.log('Drag and permissions UI passed')
      app.quit()
    } catch (e) {
      console.error(e, errors, await js('window.trace?.slice(-16)'))
      app.exit(1)
    }
  })
})
if (!manual) setTimeout(() => app.exit(2), 18000).unref()
require('../src/main')
