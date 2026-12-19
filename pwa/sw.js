// OpenToolViewer service worker: makes the web app installable and work offline.
// Built by vite.config.ts, which fills in VERSION and the PRECACHE file list.
const VERSION = '__VERSION__';
const PRECACHE = __PRECACHE__;

const APP_CACHE = `otv-app-${VERSION}`;
const RUNTIME_CACHE = 'otv-runtime'; // the video converter, cached when first used
const SHARE_CACHE = 'otv-share'; // pictures and videos shared to the app, waiting to be opened

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(APP_CACHE).then((c) => c.addAll(PRECACHE)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith('otv-app-') && key !== APP_CACHE) await caches.delete(key);
      }
      // A new version may change the converter, so its files are fetched again.
      await caches.delete(RUNTIME_CACHE);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'skip-waiting') self.skipWaiting();
  if (event.data?.type === 'version') event.ports[0]?.postMessage(VERSION);
});

// "Share" a picture or video to the installed app on Android: keep the file and open the app.
async function receiveShare(request) {
  const form = await request.formData();
  const cache = await caches.open(SHARE_CACHE);
  let n = 0;
  for (const file of form.getAll('file')) {
    if (!(file instanceof File)) continue;
    await cache.put(`shared/${Date.now()}-${n++}`, new Response(file, { headers: { 'x-file-name': encodeURIComponent(file.name || 'Shared') } }));
  }
  return Response.redirect('./?share-target', 303);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== location.origin) return;

  if (request.method === 'POST' && url.pathname.endsWith('/share-target')) {
    event.respondWith(receiveShare(request));
    return;
  }
  if (request.method !== 'GET') return;

  // Pages: always the app shell, so the app opens offline.
  if (request.mode === 'navigate') {
    event.respondWith(
      caches.match('./index.html', { cacheName: APP_CACHE, ignoreVary: true }).then((cached) => cached || fetch(request)),
    );
    return;
  }

  event.respondWith(
    (async () => {
      // ignoreVary: servers often send "Vary: Origin", which would make module
      // scripts (requested with an Origin header) miss the cache when offline.
      const cached = await caches.match(request, { ignoreSearch: true, ignoreVary: true });
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok && ((url.pathname.includes('/ffmpeg/') || url.pathname.includes('/assets/')))) {
        const copy = response.clone();
        caches.open(RUNTIME_CACHE).then((c) => c.put(request, copy));
      }
      return response;
    })(),
  );
});
