const { app, BrowserWindow } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const folder = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'zf-smoke-'))
app.setPath('userData', folder)
assert(
  !fs.existsSync(require('../src/network').configPath),
  'Run on first setup before configuring any networks.',
)
app.on('browser-window-created', (_, win) => {
  const errors = []
  const wc = win.webContents
  wc.on('console-message', (_, details) => {
    if (details.level === 'error') errors.push(details.message)
  })
  wc.once('did-finish-load', async () => {
    try {
      const js = (s) => wc.executeJavaScript(s)
      for (
        let i = 0;
        i < 80 &&
        !(await js(
          'document.querySelector("#local .row") !== null && document.querySelector("#status").textContent!==tr("reading")',
        ));
        i++
      )
        await new Promise((r) => setTimeout(r, 120))
      console.log(
        await js(
          'JSON.stringify([document.querySelectorAll(".rule").length,document.querySelectorAll("#local .row").length,document.querySelector("#status").textContent])',
        ),
      )
      await js(
        'document.querySelector("#rules").close();local.load(' +
          JSON.stringify(path.join(__dirname, '..')) +
          ');',
      )
      await js(
        'showHidden=true;local.draw();document.querySelector("#networks").replaceChildren();document.querySelector("#peers").replaceChildren();',
      )
      win.focus()
      wc.invalidate()
      await new Promise((r) => setTimeout(r, 1100))
      fs.writeFileSync('build/smoke.png', (await wc.capturePage()).toPNG())
      await js('document.querySelector("#settings").click()')
      assert(await js('document.querySelector("#rules").open'))
      assert(await js('document.querySelectorAll("#local .row").length>0'))
      assert.deepEqual(errors, [])
      console.log('GUI smoke passed')
      app.quit()
    } catch (e) {
      console.error(e)
      app.exit(1)
    }
  })
})
setTimeout(() => app.exit(2), 20000).unref()
require('../src/main')
