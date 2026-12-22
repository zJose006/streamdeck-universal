const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('deck', {
  call: (name, ...args) => ipcRenderer.invoke('api', name, ...args),
  on: (channel, listener) => ipcRenderer.on(channel, (_, ...args) => listener(...args)),
});
