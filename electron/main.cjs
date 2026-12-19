// OpenToolViewer desktop shell (Electron). The UI is the same web build that
// runs in the browser; this file adds native file dialogs, folder browsing,
// "Open with" support and streaming of local pictures and videos.
const { app, BrowserWindow, Menu, dialog, ipcMain, shell, nativeTheme } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');

const { registerScheme, serveBundle } = require('./bundle.cjs');
const { allowFile, allowDir, isAllowed, toUrl, serveMedia } = require('./media.cjs');
const { setupUpdates } = require('./updater.cjs');
const FORMATS = require('../formats.json');

registerScheme();

const MEDIA_EXTS = new Set([
  ...FORMATS.image,
  ...Object.values(FORMATS.imageDecoded).flat(),
  ...FORMATS.video,
  ...FORMATS.audio,
]);
const FOLDER_EXTS = new Set([...MEDIA_EXTS, ...FORMATS.subtitle]);
const extOf = (p) => path.extname(String(p)).slice(1).toLowerCase();
const isMedia = (p) => typeof p === 'string' && MEDIA_EXTS.has(extOf(p));

// Media paths from a command line, resolved against the folder it ran in.
const mediaArgs = (argv, cwd) =>
  argv.slice(1).filter((a) => isMedia(a) && !a.startsWith('-')).map((a) => path.resolve(cwd || process.cwd(), a));

let win = null;
let pending = []; // paths to open once the page has loaded
let pageLoaded = false;

/** What the page needs to know about a file. */
async function describe(p) {
  const st = await fs.stat(p);
  return { name: path.basename(p), path: p, url: toUrl(p), size: st.size, modified: st.mtimeMs };
}

function sendPaths(paths) {
  if (!paths.length) return;
  paths.forEach(allowFile);
  if (!win || !pageLoaded) return void pending.push(...paths);
  win.webContents.send('open-paths', paths);
}

function macMenu() {
  if (process.platform !== 'darwin') return;
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: 'appMenu' },
      { role: 'editMenu' },
      { label: 'Window', submenu: [{ role: 'minimize' }, { role: 'zoom' }, { type: 'separator' }, { role: 'front' }] },
    ]),
  );
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 420,
    minHeight: 420,
    title: 'OpenToolViewer',
    icon: path.join(__dirname, '..', 'dist', 'icon.png'),
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0c0d10' : '#f4f4f6',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.removeMenu();
  win.once('ready-to-show', () => win.show());

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) win.loadURL(devUrl);
  else win.loadURL('app://bundle/index.html');

  win.webContents.on('did-start-loading', () => (pageLoaded = false));
  win.webContents.on('did-finish-load', () => {
    pageLoaded = true;
    const paths = pending;
    pending = [];
    if (paths.length) win.webContents.send('open-paths', paths);
  });
  win.on('enter-full-screen', () => win.webContents.send('fullscreen', true));
  win.on('leave-full-screen', () => win.webContents.send('fullscreen', false));

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:|^mailto:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (url !== win.webContents.getURL()) {
      e.preventDefault();
      if (/^https?:|^mailto:/.test(url)) shell.openExternal(url);
    }
  });
  win.on('closed', () => {
    win = null;
    pageLoaded = false;
  });
}

const OPEN_FILTERS = [
  { name: 'Pictures, videos and music', extensions: [...MEDIA_EXTS] },
  { name: 'Pictures', extensions: [...FORMATS.image, ...Object.values(FORMATS.imageDecoded).flat()] },
  { name: 'Videos', extensions: FORMATS.video },
  { name: 'Music', extensions: FORMATS.audio },
  { name: 'Subtitles', extensions: FORMATS.subtitle },
  { name: 'All files', extensions: ['*'] },
];

ipcMain.handle('pick-files', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Open', properties: ['openFile', 'multiSelections'], filters: OPEN_FILTERS });
  if (r.canceled) return [];
  r.filePaths.forEach(allowFile);
  return r.filePaths;
});

/** The pictures, videos and subtitles in a folder, not its subfolders. */
async function listDir(dir) {
  allowDir(dir);
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = entries.filter((e) => e.isFile() && FOLDER_EXTS.has(extOf(e.name))).map((e) => path.join(dir, e.name));
  const out = [];
  for (const f of files) {
    try {
      out.push(await describe(f));
    } catch {
      /* removed while listing */
    }
  }
  return out;
}

ipcMain.handle('pick-folder', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Open a folder', properties: ['openDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  return { folder: r.filePaths[0], files: await listDir(r.filePaths[0]) };
});

// The folder of a file the user opened, to step through its neighbours.
ipcMain.handle('list-folder', async (_e, file) => {
  if (typeof file !== 'string' || !path.isAbsolute(file) || !isAllowed(file)) return [];
  try {
    return await listDir(path.dirname(file));
  } catch {
    return [];
  }
});

// Files dropped on the window or passed on the command line.
ipcMain.handle('stat-paths', async (_e, paths) => {
  const out = [];
  for (const p of Array.isArray(paths) ? paths : []) {
    if (typeof p !== 'string' || !path.isAbsolute(p)) continue;
    try {
      const st = await fs.stat(p);
      if (st.isDirectory()) {
        out.push(...(await listDir(p)));
      } else {
        allowFile(p);
        out.push(await describe(p));
      }
    } catch {
      /* unreadable */
    }
  }
  return out;
});

const SAVE_TYPES = {
  png: { name: 'PNG picture', extensions: ['png'] },
  jpg: { name: 'JPEG picture', extensions: ['jpg', 'jpeg'] },
  webp: { name: 'WebP picture', extensions: ['webp'] },
  avif: { name: 'AVIF picture', extensions: ['avif'] },
  mp4: { name: 'MP4 video', extensions: ['mp4'] },
  gif: { name: 'GIF animation', extensions: ['gif'] },
};
ipcMain.handle('save-file', async (_e, name, data) => {
  let ext = extOf(name);
  if (ext === 'jpeg') ext = 'jpg';
  const r = await dialog.showSaveDialog(win, {
    title: 'Save a copy',
    defaultPath: name,
    filters: SAVE_TYPES[ext] ? [SAVE_TYPES[ext]] : [],
  });
  if (r.canceled || !r.filePath) return null;
  await fs.writeFile(r.filePath, Buffer.from(data));
  allowFile(r.filePath);
  return r.filePath;
});

// "Delete" moves the file to the Recycle Bin / Trash, never deletes for good.
ipcMain.handle('trash-file', async (_e, file) => {
  if (typeof file !== 'string' || !path.isAbsolute(file) || !isAllowed(file)) return false;
  await shell.trashItem(file);
  return true;
});

ipcMain.handle('show-in-folder', (_e, file) => {
  if (typeof file === 'string' && path.isAbsolute(file) && isAllowed(file)) shell.showItemInFolder(file);
});

ipcMain.handle('toggle-fullscreen', () => win && win.setFullScreen(!win.isFullScreen()));

// Single instance: a second "Open with" hands its file to the running window.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv, workingDirectory) => {
    sendPaths(mediaArgs(argv, workingDirectory));
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  app.on('open-file', (e, file) => {
    // macOS
    e.preventDefault();
    sendPaths([file]);
  });
  app.whenReady().then(() => {
    serveBundle();
    serveMedia();
    macMenu();
    sendPaths(mediaArgs(process.argv));
    createWindow();
    setupUpdates(() => win);
    app.on('activate', () => BrowserWindow.getAllWindows().length === 0 && createWindow());
  });
  app.on('window-all-closed', () => process.platform !== 'darwin' && app.quit());
}
