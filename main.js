'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, Menu, Notification, powerSaveBlocker, nativeTheme } = require('electron');
const path = require('path');
const { Controller } = require('./engine/controller');

let win = null;
let controller = null;
let blocker = null;

const host = {
  userData: '',
  defaultOutDir: '',
  home: '',
  version: app.getVersion(),
  emit: (ch, data) => { if (win && !win.isDestroyed()) win.webContents.send(ch, data); },
  async pickFolders() {
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'multiSelections', 'createDirectory'] });
    return r.canceled ? [] : r.filePaths;
  },
  async pickFolder(def) {
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'], defaultPath: def || undefined });
    return r.canceled ? null : r.filePaths[0];
  },
  async saveDialog({ defaultPath, ext }) {
    const r = await dialog.showSaveDialog(win, { defaultPath, filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
    return r.canceled ? null : r.filePath;
  },
  reveal: (p) => shell.showItemInFolder(p),
  openPath: (p) => shell.openPath(p),
  async trash(paths) {
    const failed = [];
    for (const p of paths) { try { await shell.trashItem(p); } catch { failed.push(p); } }
    return failed;
  },
  keepAwake(on) {
    if (on && blocker === null) blocker = powerSaveBlocker.start('prevent-app-suspension');
    else if (!on && blocker !== null) { powerSaveBlocker.stop(blocker); blocker = null; }
  },
  setProgress(f) {
    if (win && !win.isDestroyed()) win.setProgressBar(f);
    if (app.dock) app.dock.setBadge(f >= 0 ? `${Math.floor(f * 100)}%` : '');
  },
  notify(sum, elapsed) {
    try {
      if (!Notification.isSupported() || (win && win.isFocused())) return;
      new Notification({ title: 'MediaDoctor', body: `${sum.total} files · ${sum.corrupt} corrupt · ${sum.ok} valid` }).show();
    } catch { /* ignore */ }
  },
};

function createWindow() {
  win = new BrowserWindow({
    width: 1360, height: 860, minWidth: 1020, minHeight: 640,
    title: 'MediaDoctor',
    backgroundColor: '#0d1220',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 18, y: 18 },
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false },
  });
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.on('closed', () => { win = null; });
}

app.whenReady().then(() => {
  host.userData = app.getPath('userData');
  host.home = app.getPath('home');
  host.defaultOutDir = path.join(app.getPath('documents'), 'MediaDoctor Output');
  nativeTheme.themeSource = 'dark';
  controller = new Controller(host);
  ipcMain.handle('rpc', async (_e, ch, payload) => {
    try { return await controller.handle(ch, payload || {}); }
    catch (err) { return { error: String(err && err.message || err) }; }
  });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'MediaDoctor', submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { type: 'separator' }, { role: 'quit' }] },
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    { label: 'View', submenu: [{ role: 'reload' }, { role: 'toggleDevTools' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }] },
    { label: 'Window', submenu: [{ role: 'minimize' }, { role: 'zoom' }, { role: 'close' }] },
  ]));
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on('window-all-closed', () => { app.quit(); });
