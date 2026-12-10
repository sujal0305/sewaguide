// The only bridge between the window and the main process.
// The window gets these functions and nothing else.

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('sewaguide', {
  hasAccount: () => ipcRenderer.invoke('auth:hasAccount'),
  createAccount: (password) => ipcRenderer.invoke('auth:create', password),
  unlock: (password) => ipcRenderer.invoke('auth:unlock', password),
  lock: () => ipcRenderer.invoke('auth:lock'),
  touch: () => ipcRenderer.invoke('auth:touch'),
  getService: () => ipcRenderer.invoke('content:getService'),
  buildChecklist: (facts) => ipcRenderer.invoke('content:buildChecklist', facts),
  getProfile: () => ipcRenderer.invoke('vault:getProfile'),
  saveProfile: (profile) => ipcRenderer.invoke('vault:saveProfile', profile),
  onAutoLocked: (callback) => ipcRenderer.on('auto-locked', () => callback()),
});
