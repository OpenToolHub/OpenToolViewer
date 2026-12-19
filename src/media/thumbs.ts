/**
 * Small preview pictures for the film strip and the gallery. Made a few at a
 * time in the background, newest request first, and kept while the app runs.
 */
import { displayUrl } from './decode';
import { formatOf } from './formats';
import type { MediaSource } from '../platform';

const SIZE = 320;
const made = new Map<string, Promise<string | null>>();
const queue: { src: MediaSource; resolve: (u: string | null) => void }[] = [];
let running = 0;
const PARALLEL = 3;

async function draw(source: CanvasImageSource, w: number, h: number): Promise<string | null> {
  if (!w || !h) return null;
  const scale = Math.min(1, SIZE / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const g = canvas.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(source, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/webp', 0.8));
  return blob ? URL.createObjectURL(blob) : null;
}

async function imageThumb(src: MediaSource) {
  const { url } = await displayUrl(src);
  const img = new Image();
  img.decoding = 'async';
  img.crossOrigin = 'anonymous';
  img.src = url;
  await img.decode();
  // SVGs without a size report 0: give them one.
  return draw(img, img.naturalWidth || 300, img.naturalHeight || 300);
}

function videoThumb(src: MediaSource): Promise<string | null> {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    v.muted = true;
    v.crossOrigin = 'anonymous';
    v.preload = 'metadata';
    v.playsInline = true;
    const done = (r: string | null) => {
      clearTimeout(timer);
      v.removeAttribute('src');
      v.load();
      resolve(r);
    };
    const timer = setTimeout(() => done(null), 8000);
    v.onloadedmetadata = () => {
      v.currentTime = Number.isFinite(v.duration) ? Math.min(v.duration * 0.1, 8) : 1;
    };
    v.onseeked = async () => done(await draw(v, v.videoWidth, v.videoHeight).catch(() => null));
    v.onerror = () => done(null);
    v.src = src.url;
  });
}

function pump() {
  while (running < PARALLEL && queue.length) {
    const job = queue.pop()!; // newest first: what the user is looking at now
    running++;
    const kind = formatOf(job.src.name)?.kind;
    const work = kind === 'image' ? imageThumb(job.src) : kind === 'video' ? videoThumb(job.src) : Promise.resolve(null);
    work
      .catch(() => null)
      .then((u) => job.resolve(u))
      .finally(() => {
        running--;
        pump();
      });
  }
}

export function thumbnail(src: MediaSource): Promise<string | null> {
  let p = made.get(src.url);
  if (!p) {
    p = new Promise((resolve) => queue.push({ src, resolve }));
    made.set(src.url, p);
    queueMicrotask(pump);
  }
  return p;
}

export function hasThumbnail(src: MediaSource) {
  return made.has(src.url);
}
