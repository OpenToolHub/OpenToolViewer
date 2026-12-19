// Exposes a small, safe API to the web UI (see src/platform/index.ts).
const { contextBridge, ipcRenderer, webUtils } = require('electron');

// Files from "Open with" or a double-click can arrive before the UI has
// subscribed. Listen from the start and hold them until it does.
const openListeners = new Set();
const queued = [];
ipcRenderer.on('open-paths', (_e, paths) => {
  if (openListeners.size) openListeners.forEach((cb) => cb(paths));
  else queued.push(paths);
});

contextBridge.exposeInMainWorld('openToolDesktop', {
  pickFiles: () => ipcRenderer.invoke('pick-files'),
  pickFolder: () => ipcRenderer.invoke('pick-folder'),
  listFolder: (file) => ipcRenderer.invoke('list-folder', file),
  statPaths: (paths) => ipcRenderer.invoke('stat-paths', paths),
  pathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file) || '';
    } catch {
      return '';
    }
  },
  saveFile: (name, data) => ipcRenderer.invoke('save-file', name, data),
  trashFile: (file) => ipcRenderer.invoke('trash-file', file),
  showInFolder: (file) => ipcRenderer.invoke('show-in-folder', file),
  toggleFullscreen: () => ipcRenderer.invoke('toggle-fullscreen'),
  onFullscreen: (cb) => {
    const handler = (_e, on) => cb(on);
    ipcRenderer.on('fullscreen', handler);
    return () => ipcRenderer.removeListener('fullscreen', handler);
  },
  appInfo: () => ipcRenderer.invoke('app-info'),
  checkForUpdates: () => ipcRenderer.invoke('check-updates'),
  installUpdate: () => ipcRenderer.invoke('install-update'),
  onUpdateStatus: (cb) => {
    const handler = (_e, status) => cb(status);
    ipcRenderer.on('update-status', handler);
    return () => ipcRenderer.removeListener('update-status', handler);
  },
  onOpenPaths: (cb) => {
    openListeners.add(cb);
    queued.splice(0).forEach((paths) => cb(paths));
    return () => openListeners.delete(cb);
  },
});
