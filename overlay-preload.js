const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('ov', { onShow: (cb) => ipcRenderer.on('show', (_e, d) => cb(d)) });
