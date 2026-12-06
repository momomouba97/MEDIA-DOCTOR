'use strict';
const { contextBridge, ipcRenderer } = require('electron');
let webUtils = null;
try { ({ webUtils } = require('electron')); } catch { /* older Electron */ }

const CHANNELS = ['scan:state', 'scan:progress', 'scan:batch', 'scan:done', 'items:update', 'items:remove', 'repair:progress', 'repair:done', 'sort:progress', 'sort:done'];

contextBridge.exposeInMainWorld('api', {
  invoke: (ch, payload) => ipcRenderer.invoke('rpc', ch, payload),
  on: (ch, cb) => {
    if (!CHANNELS.includes(ch)) return () => {};
    const fn = (_e, data) => cb(data);
    ipcRenderer.on(ch, fn);
    return () => ipcRenderer.removeListener(ch, fn);
  },
  pathFor: (file) => (webUtils && webUtils.getPathForFile ? webUtils.getPathForFile(file) : file.path),
});
