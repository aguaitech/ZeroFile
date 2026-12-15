const { Readable } = require('node:stream')

// Electron's fetch cancels manual redirects. Use net.request to expose each
// hop to the same URL checks as the CLI, while honoring the OS proxy.
function electronFetch(net, url, { headers, signal }) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const req = net.request({
      url,
      method: 'GET',
      redirect: 'manual',
      credentials: 'omit',
      useSessionCookies: false,
    })
    const abort = () => {
      req.abort()
      reject(signal.reason)
    }
    signal.addEventListener('abort', abort, { once: true })
    req.once('close', () => signal.removeEventListener('abort', abort))
    req.on('error', reject)
    req.on('redirect', (status, _method, location) => {
      resolve({ status, headers: new Headers({ location }) })
      req.abort()
    })
    req.on('response', (res) => {
      res.on('error', reject)
      const body = Readable.toWeb(res)
      resolve({ status: res.statusCode, headers: new Headers(res.headers), body })
    })
    for (const [name, value] of Object.entries(headers)) req.setHeader(name, value)
    req.setHeader('Cache-Control', 'no-cache')
    req.end()
  })
}
module.exports = { electronFetch }
