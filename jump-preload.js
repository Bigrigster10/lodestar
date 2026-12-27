const { contextBridge, ipcRenderer } = require('electron');
const inv = (c) => (...a) => ipcRenderer.invoke(c, ...a);
contextBridge.exposeInMainWorld('jump', { play: inv('jump-play'), see: inv('jump-see'), hide: inv('jump-hide'), onShow: (cb) => ipcRenderer.on('jump', (_e, d) => cb(d)) });
