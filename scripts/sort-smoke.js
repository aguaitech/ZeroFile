// Exercise both panes and a window reload without reading the user's files or policy.
const { app } = require('electron')
const assert = require('node:assert/strict')
const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path')
const { setTimeout: delay } = require('node:timers/promises')
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'zf-sort-')))
const peer = {
  network: '0123456789abcdef',
  node: '0011223344',
  ip: '10.1.2.3',
  name: 'Office',
  verified: true,
}
const network = {
  id: peer.network,
  name: 'Lab',
  ip: '10.1.2.4',
  listening: true,
  rule: { mode: 'whitelist', devices: {} },
}
let calls = 0
require('../src/service').service = () => ({
  refresh: async () => {},
  close() {},
  state: () => ({ peers: [peer], networks: [network] }),
  browse: async () => {
    calls++
    const items = [
      ['Folder', 'dir', 0, 0],
      ['item10', 'file', 5, 200],
      ['item2', 'file', 1024, 300],
      ['item3', 'file', 10, 400],
    ].map(([name, kind, size, mtime]) => ({ name, kind, size, mtime, path: '/' + name }))
    return { items, path: '/', parent: '/', drives: ['/'] }
  },
})
app.on('browser-window-created', (_, win) => {
  const wc = win.webContents
  const js = (code) => wc.executeJavaScript(code)
  const click = (selector) => js('document.querySelector(' + JSON.stringify(selector) + ').click()')
  const read = (side) =>
    js(`Array.from(document.querySelectorAll('#${side} .filename'),r=>r.textContent).join(',')`)
  async function ready() {
    for (let i = 0; i < 100; i++) {
      if (
        await js(
          '!!document.querySelector("#peers button") && !!document.querySelector("#local .row")',
        )
      )
        break
      await delay(30)
    }
    await click('#peers button')
    for (let i = 0; i < 100 && !(await read('remote')); i++) await delay(30)
  }
  wc.once('did-finish-load', async () => {
    try {
      win.setSize(960, 650)
      wc.setBackgroundThrottling(false)
      await ready()
      assert.equal(await read('local'), 'Folder,item2,item3,item10')
      await click('#local .row:nth-child(3)')
      await click('#local [data-sort=size]')
      assert.equal(await read('local'), 'Folder,item2,item3,item10')
      await click('#local [data-sort=size]')
      assert.equal(await read('local'), 'Folder,item10,item3,item2')
      assert.equal(await read('remote'), 'Folder,item2,item3,item10')
      await click('#remote [data-sort=mtime]')
      assert.equal(await read('remote'), 'Folder,item3,item2,item10')
      assert.equal(await js('document.querySelector("#local .sel .filename").textContent'), 'item3')
      await click('#local [data-sort=name]')
      await click('#local [data-sort=name]')
      assert.equal(await read('local'), 'Folder,item10,item3,item2')
      assert.equal(calls, 2)
      assert.equal(
        await js(
          'Array.from(document.querySelectorAll("[data-sort]")).filter(b=>b.offsetWidth>0).length',
        ),
        6,
      )
      assert.equal(
        await js('document.querySelector("#remote [aria-sort=descending] button").dataset.sort'),
        'mtime',
      )
      await delay(250)
      fs.writeFileSync('build/sort-smoke.png', (await wc.capturePage()).toPNG())
      await new Promise((resolve) => {
        wc.once('did-finish-load', resolve)
        wc.reload()
      })
      await ready()
      assert.equal(await read('local'), 'Folder,item10,item3,item2')
      assert.equal(await read('remote'), 'Folder,item3,item2,item10')
      console.log('Independent pane sorting, selection, narrow headers and reload passed')
      app.quit()
    } catch (e) {
      console.error(e)
      app.exit(1)
    }
  })
})
setTimeout(() => app.exit(2), 16000).unref()
require('../src/main')
