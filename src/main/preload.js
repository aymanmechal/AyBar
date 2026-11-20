const { contextBridge, ipcRenderer } = require('electron');

const invoke = (ch, ...a) => ipcRenderer.invoke(ch, ...a);
const on = (ch, cb) => {
  const h = (_e, d) => cb(d);
  ipcRenderer.on(ch, h);
  return () => ipcRenderer.removeListener(ch, h);
};

contextBridge.exposeInMainWorld('ay', {
  getConfig: () => invoke('config:get'),
  setConfig: (patch) => invoke('config:set', patch),
  onConfig: (cb) => on('config', cb),

  setInteractive: (v) => ipcRenderer.send('mouse:interactive', v),
  setFocusable: (v) => ipcRenderer.send('window:focusable', v),

  stats: () => invoke('stats'),

  pinnedApps: () => invoke('apps:pinned'),
  launch: (p) => invoke('apps:launch', p),
  onWindows: (cb) => on('windows', cb),
  focusWindow: (h) => invoke('win:focus', h),
  closeWindow: (h) => invoke('win:close', h),
  minimizeWindow: (h) => invoke('win:minimize', h),
  appMenu: (item) => ipcRenderer.send('menu:app', item),

  start: () => invoke('sys:start'),
  search: () => invoke('sys:search'),
  taskView: () => invoke('sys:taskview'),
  showDesktop: () => invoke('sys:desktop'),
  open: (t) => invoke('sys:open', t),
  quit: () => invoke('sys:quit'),
});
