/** Subtitles: SubRip (.srt) is converted to WebVTT, which browsers show natively. */
export function srtToVtt(srt: string) {
  const body = srt
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    // 00:01:02,345 --> 00:01:04,000  becomes  00:01:02.345 --> 00:01:04.000
    .replace(/(\d{1,2}:\d{2}:\d{2}),(\d{1,3})/g, '$1.$2')
    // Drop the cue numbers on their own line before a timing line.
    .replace(/^\d+\n(?=\d{1,2}:\d{2}:\d{2}\.\d+ -->)/gm, '');
  return `WEBVTT\n\n${body.trim()}\n`;
}

export async function subtitleUrl(text: string, name: string) {
  const vtt = /\.vtt$/i.test(name) && text.trimStart().startsWith('WEBVTT') ? text : srtToVtt(text);
  return URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }));
}

/** "Movie.en.srt" belongs to "Movie.mkv"; the language part becomes the label. */
export function matchesVideo(subName: string, videoName: string) {
  const base = videoName.replace(/\.[^.]+$/, '').toLowerCase();
  const sub = subName.replace(/\.[^.]+$/, '').toLowerCase();
  return sub === base || sub.startsWith(`${base}.`);
}

export function subtitleLabel(subName: string, videoName: string) {
  const base = videoName.replace(/\.[^.]+$/, '');
  const rest = subName.replace(/\.[^.]+$/, '').slice(base.length).replace(/^\./, '');
  return rest || 'Subtitles';
}
