const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getState: () => ipcRenderer.invoke('get-state'),
  checkNow: () => ipcRenderer.invoke('check-now'),
  installUpdate: () => ipcRenderer.invoke('install-update'),
  openItem: (key) => ipcRenderer.invoke('open-item', key),
  deleteItem: (key) => ipcRenderer.invoke('delete-item', key),
  undoDelete: (key) => ipcRenderer.invoke('undo-delete', key),
  markAllRead: () => ipcRenderer.invoke('mark-all-read'),
  setRegions: (list) => ipcRenderer.invoke('set-regions', list),
  saveSettings: (s) => ipcRenderer.invoke('save-settings', s),
  onState: (cb) => ipcRenderer.on('state', (_e, s) => cb(s)),
});
