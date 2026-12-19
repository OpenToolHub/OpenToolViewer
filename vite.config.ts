import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative, sep } from 'node:path';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

// The video converter (FFmpeg, about 31 MB) is only needed for old formats such
// as AVI or WMV: it is cached when first used instead of downloaded by every visitor.
const ON_DEMAND = /^(ffmpeg\/|assets\/(heic-to|UTIF|dist|full\.esm)-)/;

function listFiles(dir: string, root = dir): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? listFiles(full, root) : [relative(root, full).split(sep).join('/')];
  });
}

/** Writes dist/sw.js (from pwa/sw.js) with the list of files to keep offline. */
function serviceWorker(): Plugin {
  let outDir = 'dist';
  return {
    name: 'opentoolviewer-service-worker',
    apply: 'build',
    configResolved(c) {
      outDir = c.build.outDir;
    },
    closeBundle() {
      const files = listFiles(outDir).filter((f) => f !== 'sw.js' && !f.endsWith('.map') && !ON_DEMAND.test(f));
      const template = readFileSync('pwa/sw.js', 'utf8');
      // The version changes whenever any file changes, so browsers pick up the update.
      const hash = createHash('sha256').update(template);
      for (const f of files.sort()) hash.update(f).update(readFileSync(join(outDir, f)));
      const version = `${pkg.version}-${hash.digest('hex').slice(0, 8)}`;
      const sw = template
        .replace('__VERSION__', version)
        .replace('__PRECACHE__', JSON.stringify(files, null, 2));
      writeFileSync(join(outDir, 'sw.js'), sw);
    },
  };
}

// `base: './'` keeps asset paths relative so the same build runs on the web,
// and inside Electron.
export default defineConfig({
  base: './',
  plugins: [react(), serviceWorker()],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  optimizeDeps: { exclude: ['@ffmpeg/ffmpeg', '@ffmpeg/util'] },
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 4000,
  },
  server: { port: 5173 },
});
