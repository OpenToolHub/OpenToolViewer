// Copies the FFmpeg video converter into public/ffmpeg so it is served from
// the app itself (offline, no CDN). It is only loaded when a video needs it.
import { cpSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const core = join('node_modules', '@ffmpeg', 'core', 'dist', 'esm');
mkdirSync('public/ffmpeg', { recursive: true });
for (const f of ['ffmpeg-core.js', 'ffmpeg-core.wasm']) cpSync(join(core, f), join('public/ffmpeg', f));
console.log('Copied the FFmpeg converter to public/ffmpeg');
