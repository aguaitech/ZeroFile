const { electronFetch } = require('./electron-fetch')
const path = require('node:path')
const fs = require('node:fs/promises')
const { getUpdate, releases } = require('./updates')
const { check } = require('./network')
const { failure } = require('./i18n')

function updateController({ app, net, shell }, notify, run = getUpdate) {
  let state = { status: 'idle' }
  let pending,
    timer,
    controller,
    closed = false
  const version = require('../package.json').version
  const cache = path.join(app.getPath('userData'), 'updates')
  function publish(value) {
    state = value
    if (!closed) notify(state)
    return state
  }
  function checkNow() {
    if (pending) return pending
    if (closed) return Promise.resolve(state)
    controller = new AbortController()
    const { signal } = controller
    publish({ status: 'checking' })
    pending = Promise.resolve()
      .then(() =>
        run({
          version,
          cache,
          fetcher: (url, opts) => electronFetch(net, url, opts),
          signal: AbortSignal.any([signal, AbortSignal.timeout(10 * 60 * 1000)]),
          onProgress: (percent, tag) => {
            if (!signal.aborted) publish({ status: 'downloading', percent, tag })
          },
        }),
      )
      .then((result) => (signal.aborted ? state : publish(result)))
      .catch((e) =>
        signal.aborted
          ? state
          : publish({ status: e.code === 'EINTEGRITY' ? 'badUpdate' : 'updateFailed' }),
      )
      .finally(() => {
        pending = null
        controller = null
      })
    return pending
  }
  function automatic(enabled) {
    clearTimeout(timer)
    if (!enabled) {
      if (controller) {
        controller.abort()
        publish({ status: 'idle' })
      }
      return
    }
    function schedule(delay) {
      timer = setTimeout(() => {
        if (closed) return
        checkNow()
        schedule(12 * 60 * 60 * 1000)
      }, delay)
      timer.unref()
    }
    schedule(8000)
  }
  app.once('before-quit', () => {
    closed = true
    clearTimeout(timer)
    controller?.abort()
  })
  return {
    state: () => state,
    checkNow,
    automatic,
    openRelease: () => shell.openExternal(state.notes || releases),
    async reveal() {
      check(state.status === 'downloaded' && state.file, 'updateFailed')
      const file = state.file
      const info = await fs.lstat(file).catch(() => null)
      if (!info?.isFile()) {
        publish({ status: 'idle' })
        throw failure('updateFailed', 'ENOUPDATE')
      }
      shell.showItemInFolder(file)
    },
  }
}
module.exports = { updateController }
