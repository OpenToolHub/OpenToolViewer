/**
 * Plays videos the browser can't: older formats such as AVI, WMV, FLV, MPEG
 * or RealMedia, and codecs like DivX/Xvid or MPEG-2.
 *
 * FFmpeg (compiled to WebAssembly, loaded only when needed) first tries to
 * repackage the streams into MP4 without touching them, which takes seconds.
 * Only streams the browser can't decode are converted (H.264 video, AAC audio).
 * Everything happens on this device.
 */
import type { FFmpeg } from '@ffmpeg/ffmpeg';
import type { MediaSource } from '../platform';
import { extOf, formatOf } from './formats';

export interface Progress {
  stage: 'loading' | 'reading' | 'remux' | 'convert';
  /** 0..1 when known */
  ratio?: number;
}

let engine: Promise<FFmpeg> | null = null;
let logs: string[] = [];

async function load(): Promise<FFmpeg> {
  const { FFmpeg } = await import('@ffmpeg/ffmpeg');
  const ff = new FFmpeg();
  ff.on('log', ({ message }) => {
    logs.push(message);
    if (logs.length > 400) logs = logs.slice(-200);
  });
  const base = new URL('ffmpeg/', document.baseURI).href;
  await ff.load({ coreURL: `${base}ffmpeg-core.js`, wasmURL: `${base}ffmpeg-core.wasm` });
  return ff;
}

function getEngine() {
  if (!engine) {
    engine = load();
    engine.catch(() => (engine = null));
  }
  return engine;
}

/** The largest file the converter can hold in memory. */
export const MAX_CONVERT_BYTES = 1.8 * 1024 ** 3;

const VIDEO_OK = /Video: (h264|vp9|av1)\b/;
const AUDIO_OK = /Audio: (aac|mp3)\b/;

/** Whether the browser can play a converted file. */
function playable(url: string, audioOnly: boolean): Promise<boolean> {
  return new Promise((resolve) => {
    const el = document.createElement(audioOnly ? 'audio' : 'video');
    el.muted = true;
    el.preload = 'auto';
    const done = (ok: boolean) => {
      clearTimeout(t);
      el.removeAttribute('src');
      el.load();
      resolve(ok);
    };
    const t = setTimeout(() => done(false), 6000);
    el.oncanplay = () => done(audioOnly || (el as HTMLVideoElement).videoWidth > 0);
    el.onerror = () => done(false);
    el.src = url;
  });
}

let active: { cancel(): void } | null = null;

export function cancelConversion() {
  active?.cancel();
}

export async function convertForPlayback(src: MediaSource, onProgress: (p: Progress) => void): Promise<string> {
  if (src.size > MAX_CONVERT_BYTES) {
    throw new Error('This file is too large to convert in the app (the limit is 1.8 GB).');
  }
  let cancelled = false;
  active = {
    cancel() {
      cancelled = true;
      engine?.then((ff) => ff.terminate());
      engine = null;
    },
  };
  const check = () => {
    if (cancelled) throw new Error('cancelled');
  };

  onProgress({ stage: 'loading' });
  const ff = await getEngine();
  check();

  onProgress({ stage: 'reading' });
  const data = new Uint8Array(src.file ? await src.file.arrayBuffer() : await (await fetch(src.url)).arrayBuffer());
  check();
  const input = `input.${extOf(src.name) || 'bin'}`;
  await ff.writeFile(input, data);

  // Read the streams: ffmpeg prints them when given only an input.
  logs = [];
  await ff.exec(['-hide_banner', '-i', input]).catch(() => {});
  const info = logs.join('\n');
  const hasVideo = /Stream #.*Video:/.test(info) && !/Video: (mjpeg|png).*attached pic/.test(info);
  const hasAudio = /Stream #.*Audio:/.test(info);
  const audioOnly = !hasVideo || formatOf(src.name)?.kind === 'audio';
  const dur = /Duration: (\d+):(\d+):(\d+\.?\d*)/.exec(info);
  const seconds = dur ? +dur[1] * 3600 + +dur[2] * 60 + +dur[3] : 0;

  const onFfProgress = ({ time }: { time: number }) => {
    // time is in microseconds
    if (seconds > 0) onProgress({ stage: stageNow, ratio: Math.min(1, time / 1e6 / seconds) });
  };
  let stageNow: Progress['stage'] = 'remux';
  ff.on('progress', onFfProgress);

  const out = audioOnly ? 'output.m4a' : 'output.mp4';
  const run = async (copyVideo: boolean, copyAudio: boolean) => {
    const args = ['-hide_banner', '-y', '-i', input];
    if (!audioOnly) args.push('-map', '0:v:0');
    if (hasAudio) args.push('-map', '0:a:0?');
    if (!audioOnly) args.push(...(copyVideo ? ['-c:v', 'copy'] : ['-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '22', '-pix_fmt', 'yuv420p']));
    else args.push('-vn');
    if (hasAudio) args.push(...(copyAudio ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '192k']));
    args.push('-sn', '-movflags', '+faststart', out);
    const code = await ff.exec(args);
    check();
    if (code !== 0) return null;
    const result = await ff.readFile(out);
    const blob = new Blob([result as BlobPart], { type: audioOnly ? 'audio/mp4' : 'video/mp4' });
    return URL.createObjectURL(blob);
  };

  try {
    const copyVideo = VIDEO_OK.test(info);
    const copyAudio = AUDIO_OK.test(info);
    if (copyVideo || copyAudio) {
      stageNow = copyVideo && (copyAudio || !hasAudio) ? 'remux' : 'convert';
      onProgress({ stage: stageNow, ratio: 0 });
      const url = await run(copyVideo, copyAudio);
      if (url && (await playable(url, audioOnly))) return url;
      if (url) URL.revokeObjectURL(url);
    }
    stageNow = 'convert';
    onProgress({ stage: 'convert', ratio: 0 });
    const url = await run(false, false);
    if (!url) throw new Error('This video could not be converted.');
    return url;
  } finally {
    ff.off('progress', onFfProgress);
    await ff.deleteFile(input).catch(() => {});
    await ff.deleteFile(out).catch(() => {});
    active = null;
  }
}
