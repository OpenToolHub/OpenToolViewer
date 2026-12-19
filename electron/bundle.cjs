const { protocol } = require('electron');
const path = require('node:path');
const fs = require('node:fs/promises');
const { registerMediaScheme } = require('./media.cjs');

// The built UI is served from app://bundle/ instead of file:// so that fetch,
// module workers and WebAssembly behave exactly like on the web.
const DIST = path.join(__dirname, '..', 'dist');
function registerScheme() {
  protocol.registerSchemesAsPrivileged([
    { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
    registerMediaScheme(),
  ]);
}
const MIME = {
  '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.wasm': 'application/wasm',
  '.webmanifest': 'application/manifest+json', '.ttf': 'font/ttf', '.woff2': 'font/woff2',
};
async function bundleResponse(url) {
  const file = path.normalize(path.join(DIST, decodeURIComponent(new URL(url).pathname)));
  if (!file.startsWith(DIST)) return new Response('Not found', { status: 404 });
  try {
    const body = await fs.readFile(file);
    const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
    return new Response(body, { headers: { 'content-type': type } });
  } catch {
    return new Response('Not found', { status: 404 });
  }
}
function serveBundle() {
  protocol.handle('app', (req) => bundleResponse(req.url));
}

module.exports = { registerScheme, serveBundle };
