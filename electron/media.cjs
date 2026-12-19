// Local files for the viewer. Pictures and videos are streamed to the page
// from media://local/<path> instead of being copied over IPC, so a 4 GB video
// opens instantly and seeking reads only the bytes it needs (HTTP Range).
//
// Only files the user opened, or files in a folder they opened, can be read.
const { protocol } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const { Readable } = require('node:stream');

const allowedFiles = new Set();
const allowedDirs = new Set();
const norm = (p) => path.resolve(p).toLowerCase();

function allowFile(p) {
  allowedFiles.add(norm(p));
}
function allowDir(d) {
  allowedDirs.add(norm(d));
}
function isAllowed(p) {
  const n = norm(p);
  return allowedFiles.has(n) || allowedDirs.has(path.dirname(n));
}

const MIME = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', jpe: 'image/jpeg', jfif: 'image/jpeg', png: 'image/png', apng: 'image/apng',
  gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp', ico: 'image/x-icon', svg: 'image/svg+xml',
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska', ogv: 'video/ogg',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', flac: 'audio/flac', ogg: 'audio/ogg', oga: 'audio/ogg',
  opus: 'audio/ogg', weba: 'audio/webm', vtt: 'text/vtt', srt: 'text/plain',
};

const toUrl = (p) => `media://local/${encodeURIComponent(p)}`;

async function respond(req) {
  const p = decodeURIComponent(new URL(req.url).pathname.slice(1));
  if (!path.isAbsolute(p) || !isAllowed(p)) return new Response('Not allowed', { status: 403 });
  let stat;
  try {
    stat = await fsp.stat(p);
  } catch {
    return new Response('Not found', { status: 404 });
  }
  const type = MIME[path.extname(p).slice(1).toLowerCase()] || 'application/octet-stream';
  // The page (app://bundle) draws these files on canvases (thumbnails, edits),
  // so they are shared with it like any cross-origin resource.
  const headers = { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': 'no-cache', 'access-control-allow-origin': '*' };
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.get('range') || '');
  if (range && stat.size > 0) {
    let start = range[1] ? Number(range[1]) : NaN;
    let end = range[2] ? Number(range[2]) : stat.size - 1;
    if (Number.isNaN(start)) {
      // "bytes=-500": the last 500 bytes
      start = Math.max(0, stat.size - end);
      end = stat.size - 1;
    }
    end = Math.min(end, stat.size - 1);
    if (start > end || start >= stat.size) {
      return new Response(null, { status: 416, headers: { 'content-range': `bytes */${stat.size}` } });
    }
    const body = Readable.toWeb(fs.createReadStream(p, { start, end }));
    return new Response(body, {
      status: 206,
      headers: { ...headers, 'content-length': String(end - start + 1), 'content-range': `bytes ${start}-${end}/${stat.size}` },
    });
  }
  return new Response(Readable.toWeb(fs.createReadStream(p)), { status: 200, headers: { ...headers, 'content-length': String(stat.size) } });
}

function registerMediaScheme() {
  return { scheme: 'media', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } };
}
function serveMedia() {
  protocol.handle('media', respond);
}

module.exports = { allowFile, allowDir, isAllowed, toUrl, registerMediaScheme, serveMedia };
