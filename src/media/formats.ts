import FORMATS from '../../formats.json';

export type Kind = 'image' | 'video' | 'audio';
/** How a picture is turned into something the browser can show. */
export type Decoder = 'native' | keyof typeof FORMATS.imageDecoded;

const byExt = new Map<string, { kind: Kind; decoder: Decoder }>();
for (const e of FORMATS.image) byExt.set(e, { kind: 'image', decoder: 'native' });
for (const [decoder, exts] of Object.entries(FORMATS.imageDecoded)) {
  for (const e of exts) byExt.set(e, { kind: 'image', decoder: decoder as Decoder });
}
for (const e of FORMATS.video) byExt.set(e, { kind: 'video', decoder: 'native' });
for (const e of FORMATS.audio) byExt.set(e, { kind: 'audio', decoder: 'native' });

export const extOf = (name: string) => (/\.([^./\\]+)$/.exec(name)?.[1] ?? '').toLowerCase();

export function formatOf(name: string) {
  return byExt.get(extOf(name));
}

export const isSubtitle = (name: string) => FORMATS.subtitle.includes(extOf(name));

/** Accept list for file inputs and the web app manifest. */
export const ACCEPT = [...byExt.keys(), ...FORMATS.subtitle].map((e) => `.${e}`).join(',');

/** Human readable format name. */
export function formatLabel(name: string) {
  const ext = extOf(name);
  const labels: Record<string, string> = {
    jpg: 'JPEG', jpeg: 'JPEG', jpe: 'JPEG', jfif: 'JPEG', heic: 'HEIC', heif: 'HEIF', hif: 'HEIF', tif: 'TIFF', tiff: 'TIFF',
    psd: 'Photoshop', psb: 'Photoshop', svg: 'SVG', ico: 'Icon', cur: 'Cursor', dng: 'Raw (DNG)', cr2: 'Canon Raw', cr3: 'Canon Raw',
    nef: 'Nikon Raw', arw: 'Sony Raw', orf: 'Olympus Raw', rw2: 'Panasonic Raw', raf: 'Fujifilm Raw', pef: 'Pentax Raw',
    mkv: 'Matroska', mov: 'QuickTime', wmv: 'Windows Media', avi: 'AVI', ts: 'MPEG-TS', mts: 'AVCHD', m2ts: 'AVCHD',
  };
  return labels[ext] ?? ext.toUpperCase();
}

export const COUNTS = {
  images: FORMATS.image.length + Object.values(FORMATS.imageDecoded).flat().length,
  videos: FORMATS.video.length,
  audio: FORMATS.audio.length,
};
