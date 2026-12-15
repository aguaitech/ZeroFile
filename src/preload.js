const { contextBridge, ipcRenderer, webUtils } = require('electron')
contextBridge.exposeInMainWorld('zf', {
  locale: ipcRenderer.sendSync('zf:locale'),
  onLocale: (fn) => ipcRenderer.on('locale', (_, value) => fn(value)),
  mac: process.platform === 'darwin',
  call: (op, ...args) => ipcRenderer.invoke('zf', op, ...args),
  paths: (files) => files.map((f) => webUtils.getPathForFile(f)).filter(Boolean),
  onUpdate: (fn) => ipcRenderer.on('update', (_, value) => fn(value)),
  onSettings: (fn) => ipcRenderer.on('open-settings', () => fn()),
  onTask: (fn) => ipcRenderer.on('task', (_, value) => fn(value)),
  onPeerRule: (fn) => ipcRenderer.on('peer-rule', (_, value) => fn(value)),
  onNotice: (fn) => ipcRenderer.on('notice', (_, value) => fn(value)),
})
