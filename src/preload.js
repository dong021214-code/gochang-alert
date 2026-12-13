const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getState: () => ipcRenderer.invoke('get-state'),
  checkNow: () => ipcRenderer.invoke('check-now'),
  installUpdate: () => ipcRenderer.invoke('install-update'),
  openItem: (key) => ipcRenderer.invoke('open-item', key),
  markAllRead: () => ipcRenderer.invoke('mark-all-read'),
  saveSettings: (s) => ipcRenderer.invoke('save-settings', s),
  onState: (cb) => ipcRenderer.on('state', (_e, s) => cb(s)),
});
