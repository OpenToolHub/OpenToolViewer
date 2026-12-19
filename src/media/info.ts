/** Camera details (EXIF) and other facts for the info panel. */
import type { MediaSource } from '../platform';
import { formatOf } from './formats';

export interface PhotoFacts {
  camera?: string;
  lens?: string;
  taken?: Date;
  exposure?: string;
  aperture?: string;
  iso?: number;
  focal?: string;
  flash?: string;
  software?: string;
  artist?: string;
  copyright?: string;
  gps?: { lat: number; lon: number; alt?: number };
}

const EXIF_FORMATS = new Set(['jpg', 'jpeg', 'jpe', 'jfif', 'tif', 'tiff', 'heic', 'heif', 'hif', 'png', 'webp', 'avif', 'raw']);

export async function photoFacts(src: MediaSource): Promise<PhotoFacts | null> {
  const fmt = formatOf(src.name);
  if (fmt?.kind !== 'image') return null;
  const ext = src.name.split('.').pop()!.toLowerCase();
  if (!EXIF_FORMATS.has(ext) && fmt.decoder !== 'raw') return null;
  try {
    const exifr = (await import('exifr')).default;
    const t = await exifr.parse(src.file ?? src.url, { tiff: true, exif: true, gps: true, xmp: false, icc: false, iptc: false });
    if (!t) return null;
    const make = String(t.Make ?? '').trim();
    const model = String(t.Model ?? '').trim();
    const f: PhotoFacts = {};
    if (make || model) f.camera = model.toLowerCase().startsWith(make.toLowerCase()) ? model : `${make} ${model}`.trim();
    if (t.LensModel) f.lens = String(t.LensModel);
    const taken = t.DateTimeOriginal ?? t.CreateDate ?? t.ModifyDate;
    if (taken instanceof Date && !Number.isNaN(taken.getTime())) f.taken = taken;
    if (t.ExposureTime) f.exposure = t.ExposureTime >= 1 ? `${t.ExposureTime}s` : `1/${Math.round(1 / t.ExposureTime)}s`;
    if (t.FNumber) f.aperture = `f/${Number(t.FNumber).toFixed(1).replace(/\.0$/, '')}`;
    if (t.ISO) f.iso = Number(t.ISO);
    if (t.FocalLength) f.focal = `${Math.round(t.FocalLength)} mm${t.FocalLengthIn35mmFormat ? ` (${t.FocalLengthIn35mmFormat} mm equiv.)` : ''}`;
    if (typeof t.Flash === 'string') f.flash = t.Flash;
    if (t.Software) f.software = String(t.Software);
    if (t.Artist) f.artist = String(t.Artist);
    if (t.Copyright) f.copyright = String(t.Copyright);
    if (typeof t.latitude === 'number' && typeof t.longitude === 'number') {
      f.gps = { lat: t.latitude, lon: t.longitude, alt: typeof t.GPSAltitude === 'number' ? t.GPSAltitude : undefined };
    }
    return Object.keys(f).length ? f : null;
  } catch {
    return null;
  }
}

/** Brightness histogram (red, green, blue, luminance), 256 bins each. */
export function histogram(img: HTMLImageElement) {
  const max = 400;
  const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * s));
  const h = Math.max(1, Math.round(img.naturalHeight * s));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data;
  const r = new Uint32Array(256), gr = new Uint32Array(256), b = new Uint32Array(256), l = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 8) continue;
    r[d[i]]++;
    gr[d[i + 1]]++;
    b[d[i + 2]]++;
    l[Math.round(0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2])]++;
  }
  return { r, g: gr, b, l };
}

export function formatBytes(n: number) {
  if (n < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v.toFixed(v < 10 ? 1 : 0)} ${units[i]}`;
}

export function formatTime(s: number) {
  if (!Number.isFinite(s) || s < 0) s = 0;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  const mm = h ? String(m).padStart(2, '0') : String(m);
  return `${h ? `${h}:` : ''}${mm}:${String(sec).padStart(2, '0')}`;
}
