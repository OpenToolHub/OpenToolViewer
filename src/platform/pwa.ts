/**
 * Installable web app (PWA) support: registers the service worker built from
 * pwa/sw.js, reports new versions through the same update card the desktop
 * app uses, and picks up pictures and videos shared to the installed app on Android.
 */
import type { UpdateStatus, Updates } from './index';

const SIX_HOURS = 6 * 60 * 60 * 1000;

function canUseServiceWorker() {
  return import.meta.env.PROD && 'serviceWorker' in navigator && window.isSecureContext && /^https?:$/.test(location.protocol);
}

function askVersion(worker: ServiceWorker): Promise<string> {
  return new Promise((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = (e) => resolve(String(e.data).split('-')[0]);
    worker.postMessage({ type: 'version' }, [channel.port2]);
    setTimeout(() => resolve(''), 2000);
  });
}

/** Registers the service worker. Returns update controls, or undefined where unsupported. */
export function setupPwa(): Updates | undefined {
  if (!canUseServiceWorker()) return undefined;

  const listeners = new Set<(s: UpdateStatus) => void>();
  const emit = (s: UpdateStatus) => listeners.forEach((cb) => cb(s));
  const hadController = !!navigator.serviceWorker.controller;
  const ready = navigator.serviceWorker.register('./sw.js', { scope: './' });

  // A new version finished downloading and is waiting for the app to restart.
  const announce = async (worker: ServiceWorker) => emit({ state: 'ready', version: await askVersion(worker) });
  const watch = (worker: ServiceWorker | null) =>
    worker?.addEventListener('statechange', () => {
      if (worker.state === 'installed' && navigator.serviceWorker.controller) announce(worker);
    });

  ready
    .then((reg) => {
      if (reg.waiting && hadController) announce(reg.waiting);
      reg.addEventListener('updatefound', () => watch(reg.installing));
      setInterval(() => reg.update().catch(() => {}), SIX_HOURS);
    })
    .catch(() => {});

  // Reload once the new version has taken over, but only when the user asked.
  let reloading = false;
  let userAsked = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!userAsked || reloading) return;
    reloading = true;
    location.reload();
  });

  return {
    info: async () => ({ version: __APP_VERSION__, canUpdate: true }),
    async check() {
      emit({ state: 'checking' });
      try {
        const reg = await ready;
        await reg.update();
        const next = reg.installing || reg.waiting;
        if (!next) return emit({ state: 'latest', version: __APP_VERSION__ });
        if (next.state === 'installed') return announce(next);
        emit({ state: 'downloading' });
      } catch {
        emit({ state: 'error', message: 'offline' });
      }
    },
    async install() {
      const reg = await ready;
      if (!reg.waiting) return location.reload();
      userAsked = true;
      reg.waiting.postMessage({ type: 'skip-waiting' });
    },
    onStatus(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
  };
}

/** Pictures and videos shared to the installed app ("Share → OpenToolViewer" on Android). */
export async function takeSharedFiles(): Promise<File[]> {
  const params = new URLSearchParams(location.search);
  if (!params.has('share-target') || !('caches' in window)) return [];
  history.replaceState(null, '', location.pathname);
  const cache = await caches.open('otv-share');
  const files: File[] = [];
  for (const req of await cache.keys()) {
    const res = await cache.match(req);
    if (res) {
      const name = decodeURIComponent(res.headers.get('x-file-name') || 'Shared');
      const blob = await res.blob();
      files.push(new File([blob], name, { type: blob.type, lastModified: Date.now() }));
    }
    await cache.delete(req);
  }
  return files;
}
