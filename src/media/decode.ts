/**
 * Turns any supported picture into a URL an <img> can show.
 *
 * Formats the browser understands (JPEG, PNG, WebP, AVIF, GIF, SVG...) are
 * shown as they are. Others are decoded here, each decoder loaded only when a
 * file needs it: HEIC/HEIF (iPhone photos), TIFF, Photoshop, Targa, PNM and
 * camera raw files (their built-in full size preview).
 */
import { formatOf } from './formats';
import type { MediaSource } from '../platform';

export interface Decoded {
  url: string;
  /** True when url was made here and must be released. */
  owned: boolean;
  /** Extra facts the decoder learned, shown in the info panel. */
  note?: string;
}

async function bytes(src: MediaSource): Promise<ArrayBuffer> {
  if (src.file) return src.file.arrayBuffer();
  const res = await fetch(src.url);
  if (!res.ok) throw new Error(`Could not read the file (${res.status})`);
  return res.arrayBuffer();
}

async function canvasUrl(rgba: Uint8ClampedArray, width: number, height: number, type = 'image/png'): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d')!.putImageData(new ImageData(rgba as Uint8ClampedArray<ArrayBuffer>, width, height), 0, 0);
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, type, 0.95));
  if (!blob) throw new Error('This picture is too large to show');
  return URL.createObjectURL(blob);
}

async function decodeHeic(src: MediaSource): Promise<Decoded> {
  const { heicTo } = await import('heic-to');
  const blob = await heicTo({ blob: new Blob([await bytes(src)]), type: 'image/jpeg', quality: 0.95 });
  return { url: URL.createObjectURL(blob), owned: true };
}

async function decodeTiff(buf: ArrayBuffer): Promise<Decoded> {
  const UTIF = (await import('utif2')).default;
  const ifds = UTIF.decode(buf);
  if (!ifds.length) throw new Error('No picture found in this TIFF file');
  // The largest page that decodes (some files also carry small thumbnails).
  const pages = ifds.filter((f) => f.t256 && f.t257);
  const order = [...(pages.length ? pages : ifds)].sort((a, b) => Number(b.t256) * Number(b.t257) - Number(a.t256) * Number(a.t257));
  for (const ifd of order) {
    try {
      UTIF.decodeImage(buf, ifd);
      if (!ifd.width || !ifd.height) continue;
      const rgba = UTIF.toRGBA8(ifd);
      const url = await canvasUrl(new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.length), ifd.width, ifd.height);
      return { url, owned: true, note: pages.length > 1 ? `${pages.length} pages, showing the largest` : undefined };
    } catch {
      /* try the next page */
    }
  }
  throw new Error('This TIFF file uses a compression that is not supported');
}

async function decodePsd(buf: ArrayBuffer): Promise<Decoded> {
  const { readPsd } = await import('ag-psd');
  const psd = readPsd(buf, { skipLayerImageData: true, skipThumbnail: true, useImageData: true });
  const img = psd.imageData;
  if (!img) throw new Error('This Photoshop file was saved without a preview ("Maximize compatibility" off)');
  const data = new Uint8ClampedArray(img.data.buffer, img.data.byteOffset, img.data.length);
  return { url: await canvasUrl(data, img.width, img.height), owned: true, note: `${psd.children?.length ?? 0} layers (shown flattened)` };
}

/** Targa: uncompressed and RLE, colour-mapped, true colour and greyscale. */
export function decodeTga(buf: ArrayBuffer) {
  const d = new Uint8Array(buf);
  const idLen = d[0];
  const cmType = d[1];
  const type = d[2];
  const cmFirst = d[3] | (d[4] << 8);
  const cmLen = d[5] | (d[6] << 8);
  const cmBits = d[7];
  const w = d[12] | (d[13] << 8);
  const h = d[14] | (d[15] << 8);
  const bpp = d[16];
  const desc = d[17];
  if (!w || !h || ![1, 2, 3, 9, 10, 11].includes(type)) throw new Error('Not a Targa picture');
  let p = 18 + idLen;
  const cmBytes = Math.ceil(cmBits / 8);
  const palette = cmType ? d.subarray(p, p + cmLen * cmBytes) : null;
  p += cmType ? cmLen * cmBytes : 0;
  const px = Math.ceil(bpp / 8);
  const out = new Uint8ClampedArray(w * h * 4);
  const hasAlpha = (desc & 0x0f) > 0 || bpp === 32;

  const put = (i: number, s: Uint8Array, o: number, bytesPer: number, isGrey: boolean) => {
    const q = i * 4;
    if (isGrey) {
      out[q] = out[q + 1] = out[q + 2] = s[o];
      out[q + 3] = bytesPer === 2 ? s[o + 1] : 255;
    } else if (bytesPer === 2) {
      const v = s[o] | (s[o + 1] << 8);
      out[q] = ((v >> 10) & 31) * 8.226;
      out[q + 1] = ((v >> 5) & 31) * 8.226;
      out[q + 2] = (v & 31) * 8.226;
      out[q + 3] = 255;
    } else {
      out[q] = s[o + 2];
      out[q + 1] = s[o + 1];
      out[q + 2] = s[o];
      out[q + 3] = bytesPer === 4 && hasAlpha ? s[o + 3] : 255;
    }
  };
  const pixel = (i: number, o: number) => {
    if (type === 1 || type === 9) {
      const idx = (d[o] | (px === 2 ? d[o + 1] << 8 : 0)) - cmFirst;
      put(i, palette!, idx * cmBytes, cmBytes, false);
    } else {
      put(i, d, o, px, type === 3 || type === 11);
    }
  };

  const n = w * h;
  if (type < 9) {
    for (let i = 0; i < n; i++, p += px) pixel(i, p);
  } else {
    for (let i = 0; i < n && p < d.length; ) {
      const head = d[p++];
      const count = (head & 0x7f) + 1;
      if (head & 0x80) {
        for (let k = 0; k < count && i < n; k++) pixel(i++, p);
        p += px;
      } else {
        for (let k = 0; k < count && i < n; k++, p += px) pixel(i++, p);
      }
    }
  }
  // Rows are stored bottom-up unless bit 5 is set; bit 4 flips left-right.
  const flipY = !(desc & 0x20);
  const flipX = !!(desc & 0x10);
  if (flipY || flipX) {
    const copy = out.slice();
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const sy = flipY ? h - 1 - y : y;
        const sx = flipX ? w - 1 - x : x;
        out.set(copy.subarray((sy * w + sx) * 4, (sy * w + sx) * 4 + 4), (y * w + x) * 4);
      }
    }
  }
  return { data: out, width: w, height: h };
}

/** Netpbm: PBM, PGM, PPM in text (P1-P3) and binary (P4-P6), and PAM (P7). */
export function decodePnm(buf: ArrayBuffer) {
  const d = new Uint8Array(buf);
  let p = 0;
  const token = () => {
    for (;;) {
      while (p < d.length && /\s/.test(String.fromCharCode(d[p]))) p++;
      if (d[p] === 35) while (p < d.length && d[p] !== 10) p++;
      else break;
    }
    let s = '';
    while (p < d.length && !/\s/.test(String.fromCharCode(d[p]))) s += String.fromCharCode(d[p++]);
    return s;
  };
  const magic = token();
  let w = 0, h = 0, max = 1, depth = 3;
  if (magic === 'P7') {
    for (let t = token(); t && t !== 'ENDHDR'; t = token()) {
      if (t === 'WIDTH') w = +token();
      else if (t === 'HEIGHT') h = +token();
      else if (t === 'DEPTH') depth = +token();
      else if (t === 'MAXVAL') max = +token();
    }
  } else {
    w = +token();
    h = +token();
    if (magic !== 'P1' && magic !== 'P4') max = +token();
    depth = magic === 'P3' || magic === 'P6' ? 3 : 1;
  }
  if (!/^P[1-7]$/.test(magic) || !w || !h) throw new Error('Not a Netpbm picture');
  p++; // the single whitespace before binary data
  const out = new Uint8ClampedArray(w * h * 4);
  const wide = max > 255;
  const scale = 255 / max;
  const read = magic <= 'P3' ? () => +token() : () => (wide ? (d[p++] << 8) | d[p++] : d[p++]);
  for (let i = 0; i < w * h; i++) {
    const q = i * 4;
    if (magic === 'P1') out[q] = out[q + 1] = out[q + 2] = token() === '1' ? 0 : 255;
    else if (magic === 'P4') {
      const x = i % w;
      const y = Math.floor(i / w);
      const rowBytes = Math.ceil(w / 8);
      const bit = (d[p + y * rowBytes + (x >> 3)] >> (7 - (x & 7))) & 1;
      out[q] = out[q + 1] = out[q + 2] = bit ? 0 : 255;
    } else if (depth >= 3) {
      out[q] = read() * scale;
      out[q + 1] = read() * scale;
      out[q + 2] = read() * scale;
      if (depth === 4) out[q + 3] = read() * scale;
    } else {
      out[q] = out[q + 1] = out[q + 2] = read() * scale;
      if (depth === 2) out[q + 3] = read() * scale;
    }
    if (!(depth === 4 || depth === 2)) out[q + 3] = 255;
  }
  return { data: out, width: w, height: h };
}

/** Camera raw files carry a full size JPEG preview; show the largest one. */
export function largestJpeg(buf: ArrayBuffer): Uint8Array | null {
  const d = new Uint8Array(buf);
  let best: [number, number] | null = null;
  for (let i = 0; i < d.length - 3; i++) {
    // Start of image followed by a marker segment.
    if (d[i] !== 0xff || d[i + 1] !== 0xd8 || d[i + 2] !== 0xff) continue;
    // Walk the JPEG segments to its end, so embedded thumbnails are skipped over.
    let j = i + 2;
    let end = -1;
    while (j < d.length - 4) {
      if (d[j] !== 0xff) break;
      const marker = d[j + 1];
      if (marker === 0xd9) {
        end = j + 2;
        break;
      }
      if (marker === 0xda) {
        // Scan data: find the end of image marker.
        let k = j + 2 + ((d[j + 2] << 8) | d[j + 3]);
        while (k < d.length - 1 && !(d[k] === 0xff && d[k + 1] === 0xd9)) k++;
        end = k + 2;
        break;
      }
      if (marker === 0xff) {
        j++;
        continue;
      }
      j += 2 + ((d[j + 2] << 8) | d[j + 3]);
    }
    if (end > i && (!best || end - i > best[1] - best[0])) best = [i, end];
    if (end > i) i = end - 1;
  }
  // Ignore tiny thumbnails: they would look blurry.
  if (!best || best[1] - best[0] < 40_000) return null;
  return d.subarray(best[0], best[1]);
}

async function decodeRaw(src: MediaSource, buf: ArrayBuffer): Promise<Decoded> {
  const jpeg = largestJpeg(buf);
  if (!jpeg) {
    // DNG files without a preview are TIFF inside.
    try {
      return { ...(await decodeTiff(buf)), note: 'Raw data shown without colour processing' };
    } catch {
      throw new Error('This raw file has no preview picture that can be shown');
    }
  }
  // The preview has no rotation of its own; apply the camera's.
  let orientation = 1;
  try {
    const exifr = (await import('exifr')).default;
    orientation = (await exifr.orientation(src.file ?? new Uint8Array(buf))) ?? 1;
  } catch {
    /* no orientation */
  }
  const blob = new Blob([jpeg as BlobPart], { type: 'image/jpeg' });
  if (orientation === 1) return { url: URL.createObjectURL(blob), owned: true, note: 'Showing the camera preview' };
  const bmp = await createImageBitmap(blob, { imageOrientation: 'none' });
  const swap = orientation >= 5;
  const canvas = document.createElement('canvas');
  canvas.width = swap ? bmp.height : bmp.width;
  canvas.height = swap ? bmp.width : bmp.height;
  const g = canvas.getContext('2d')!;
  const t: Record<number, [number, number, number, number, number, number]> = {
    2: [-1, 0, 0, 1, bmp.width, 0],
    3: [-1, 0, 0, -1, bmp.width, bmp.height],
    4: [1, 0, 0, -1, 0, bmp.height],
    5: [0, 1, 1, 0, 0, 0],
    6: [0, 1, -1, 0, bmp.height, 0],
    7: [0, -1, -1, 0, bmp.height, bmp.width],
    8: [0, -1, 1, 0, 0, bmp.width],
  };
  if (t[orientation]) g.setTransform(...t[orientation]);
  g.drawImage(bmp, 0, 0);
  const out = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.95));
  return { url: URL.createObjectURL(out!), owned: true, note: 'Showing the camera preview' };
}

async function decode(src: MediaSource): Promise<Decoded> {
  const fmt = formatOf(src.name);
  switch (fmt?.decoder) {
    case 'heic':
      return decodeHeic(src);
    case 'tiff':
      return decodeTiff(await bytes(src));
    case 'psd':
      return decodePsd(await bytes(src));
    case 'tga': {
      const r = decodeTga(await bytes(src));
      return { url: await canvasUrl(r.data, r.width, r.height), owned: true };
    }
    case 'pnm': {
      const r = decodePnm(await bytes(src));
      return { url: await canvasUrl(r.data, r.width, r.height), owned: true };
    }
    case 'raw':
      return decodeRaw(src, await bytes(src));
    default:
      return { url: src.url, owned: false };
  }
}

/** Recently decoded pictures, so stepping back and forth is instant. */
const cache = new Map<string, Promise<Decoded>>();
const KEEP = 16;

export function needsDecoding(name: string) {
  const d = formatOf(name)?.decoder;
  return !!d && d !== 'native';
}

export function displayUrl(src: MediaSource): Promise<Decoded> {
  if (!needsDecoding(src.name)) return Promise.resolve({ url: src.url, owned: false });
  const key = src.url;
  let hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  hit = decode(src);
  hit.catch(() => cache.delete(key));
  cache.set(key, hit);
  while (cache.size > KEEP) {
    const [oldKey, old] = cache.entries().next().value!;
    cache.delete(oldKey);
    old.then((d) => d.owned && URL.revokeObjectURL(d.url)).catch(() => {});
  }
  return hit;
}

/** Forget a file (it was deleted or closed). */
export function forget(src: MediaSource) {
  const hit = cache.get(src.url);
  if (!hit) return;
  cache.delete(src.url);
  hit.then((d) => d.owned && URL.revokeObjectURL(d.url)).catch(() => {});
}
