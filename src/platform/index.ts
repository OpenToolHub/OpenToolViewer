/**
 * Platform bridge.
 *
 * The UI only talks to this module, never to Electron directly, so the same
 * React code runs on the web and on desktop. Every opened file becomes a
 * `MediaSource`: a name, a size and a URL the browser can load (a blob: URL
 * on the web, a streamed media:// URL on desktop).
 */
import { setupPwa, takeSharedFiles } from './pwa';

export interface MediaSource {
  name: string;
  url: string;
  size: number;
  modified: number;
  /** Where the file lives on disk (desktop only). */
  path?: string;
  /** The picked or dropped file (web only). */
  file?: File;
}

export interface OpenResult {
  files: MediaSource[];
  /** Index of the file to show first. */
  start?: number;
}

export type UpdateStatus =
  | { state: 'checking' }
  | { state: 'downloading'; version?: string; percent?: number }
  | { state: 'ready'; version: string }
  | { state: 'available'; version: string }
  | { state: 'latest'; version: string }
  | { state: 'error'; message: string }
  | { state: 'unsupported' };

export interface Updates {
  info(): Promise<{ version: string; canUpdate: boolean }>;
  check(): Promise<void>;
  install(): Promise<void>;
  onStatus(cb: (s: UpdateStatus) => void): () => void;
}

export interface Platform {
  kind: 'web' | 'desktop';
  /** Pick files. Returns nothing if the user cancelled. */
  pickFiles(): Promise<OpenResult | null>;
  /** Pick a folder and list its media. */
  pickFolder(): Promise<OpenResult | null>;
  /** The other files in the folder of an opened file (desktop only). */
  siblings?(file: MediaSource): Promise<MediaSource[]>;
  /** Files dropped on the window. */
  fromDrop(e: DragEvent): Promise<OpenResult | null>;
  /** Save a new file (an edited picture, a video frame). Returns where, or null if cancelled. */
  saveFile(name: string, data: Uint8Array): Promise<string | null>;
  /** Move a file to the Recycle Bin (desktop only). */
  trash?(file: MediaSource): Promise<boolean>;
  showInFolder?(file: MediaSource): void;
  /** Files handed to the app by the OS (double-click, "Open with", share sheet). */
  onExternalFiles(cb: (r: OpenResult) => void): () => void;
  toggleFullscreen(): Promise<void>;
  onFullscreen(cb: (on: boolean) => void): () => void;
  updates?: Updates;
}

interface DesktopEntry {
  name: string;
  path: string;
  url: string;
  size: number;
  modified: number;
}

interface DesktopBridge {
  pickFiles(): Promise<string[]>;
  pickFolder(): Promise<{ folder: string; files: DesktopEntry[] } | null>;
  listFolder(file: string): Promise<DesktopEntry[]>;
  statPaths(paths: string[]): Promise<DesktopEntry[]>;
  pathForFile(file: File): string;
  saveFile(name: string, data: Uint8Array): Promise<string | null>;
  trashFile(path: string): Promise<boolean>;
  showInFolder(path: string): Promise<void>;
  toggleFullscreen(): Promise<void>;
  onFullscreen(cb: (on: boolean) => void): () => void;
  appInfo(): Promise<{ version: string; canUpdate: boolean }>;
  checkForUpdates(): Promise<void>;
  installUpdate(): Promise<void>;
  onUpdateStatus(cb: (s: UpdateStatus) => void): () => void;
  onOpenPaths(cb: (paths: string[]) => void): () => void;
}

declare global {
  interface Window {
    openToolDesktop?: DesktopBridge;
  }
}

const fromFile = (f: File): MediaSource => ({
  name: f.name,
  url: URL.createObjectURL(f),
  size: f.size,
  modified: f.lastModified,
  file: f,
});

function pickWithInput(folder: boolean): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    if (folder) input.webkitdirectory = true;
    input.onchange = () => resolve([...(input.files ?? [])]);
    input.oncancel = () => resolve([]);
    input.click();
  });
}

/** Everything inside dropped folders, read through the File and Directory Entries API. */
async function readEntry(entry: FileSystemEntry, out: File[], depth = 0): Promise<void> {
  if (entry.isFile) {
    out.push(await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej)));
  } else if (entry.isDirectory && depth < 2) {
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
      if (!batch.length) break;
      for (const e of batch) await readEntry(e, out, depth + 1);
    }
  }
}

function download(name: string, data: Uint8Array) {
  const url = URL.createObjectURL(new Blob([data as BlobPart]));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

const web: Platform = {
  kind: 'web',
  async pickFiles() {
    const files = await pickWithInput(false);
    return files.length ? { files: files.map(fromFile) } : null;
  },
  async pickFolder() {
    const files = await pickWithInput(true);
    return files.length ? { files: files.map(fromFile) } : null;
  },
  async fromDrop(e) {
    const items = [...(e.dataTransfer?.items ?? [])];
    const entries = items.map((i) => i.webkitGetAsEntry?.()).filter((x): x is FileSystemEntry => !!x);
    const files: File[] = [];
    if (entries.length) {
      for (const entry of entries) await readEntry(entry, files);
    } else {
      files.push(...(e.dataTransfer?.files ?? []));
    }
    return files.length ? { files: files.map(fromFile) } : null;
  },
  async saveFile(name, data) {
    download(name, data);
    return name;
  },
  onExternalFiles(cb) {
    // Installed web app opened via "Open with" (file handling).
    const lq = (window as unknown as { launchQueue?: { setConsumer(fn: (p: { files: FileSystemFileHandle[] }) => void): void } }).launchQueue;
    lq?.setConsumer(async ({ files }) => {
      if (!files.length) return;
      cb({ files: await Promise.all(files.map(async (h) => fromFile(await h.getFile()))) });
    });
    // Installed app on Android: pictures and videos shared to it with "Share".
    takeSharedFiles().then((files) => files.length && cb({ files: files.map(fromFile) }));
    return () => {};
  },
  async toggleFullscreen() {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  },
  onFullscreen(cb) {
    const h = () => cb(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', h);
    return () => document.removeEventListener('fullscreenchange', h);
  },
};

function desktop(bridge: DesktopBridge): Platform {
  const open = async (paths: string[]): Promise<OpenResult | null> => {
    if (!paths.length) return null;
    const files = await bridge.statPaths(paths);
    return files.length ? { files } : null;
  };
  return {
    kind: 'desktop',
    pickFiles: async () => open(await bridge.pickFiles()),
    async pickFolder() {
      const r = await bridge.pickFolder();
      return r ? { files: r.files } : null;
    },
    siblings: (f) => (f.path ? bridge.listFolder(f.path) : Promise.resolve([])),
    async fromDrop(e) {
      const paths = [...(e.dataTransfer?.files ?? [])].map((f) => bridge.pathForFile(f)).filter(Boolean);
      return open(paths);
    },
    saveFile: (n, d) => bridge.saveFile(n, d),
    trash: (f) => (f.path ? bridge.trashFile(f.path) : Promise.resolve(false)),
    showInFolder: (f) => f.path && bridge.showInFolder(f.path),
    onExternalFiles: (cb) =>
      bridge.onOpenPaths(async (paths) => {
        const r = await open(paths);
        if (r) cb(r);
      }),
    toggleFullscreen: () => bridge.toggleFullscreen(),
    onFullscreen: (cb) => bridge.onFullscreen(cb),
    updates: {
      info: () => bridge.appInfo(),
      check: () => bridge.checkForUpdates(),
      install: () => bridge.installUpdate(),
      onStatus: (cb) => bridge.onUpdateStatus(cb),
    },
  };
}

function detect(): Platform {
  if (window.openToolDesktop) return desktop(window.openToolDesktop);
  return { ...web, updates: setupPwa() };
}

export const platform = detect();
