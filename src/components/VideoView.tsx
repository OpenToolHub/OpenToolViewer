import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react';
import {
  Camera, Captions, ChevronsLeft, ChevronsRight, Gauge, Loader2, Maximize, Minimize, Music, Pause, PictureInPicture2, Play,
  Repeat, Repeat1, SkipBack, SkipForward, TriangleAlert, Volume1, Volume2, VolumeX,
} from 'lucide-react';
import type { MediaSource } from '../platform';
import { platform } from '../platform';
import { formatOf } from '../media/formats';
import { formatTime } from '../media/info';
import { cancelConversion, convertForPlayback, MAX_CONVERT_BYTES, type Progress } from '../media/convert';
import { matchesVideo, subtitleLabel, subtitleUrl } from '../media/subtitles';
import { readPref, usePref, writePref } from '../lib/prefs';

export interface VideoViewHandle {
  /** Handles a key press. Returns true when it used it. */
  key(e: KeyboardEvent): boolean;
  togglePlay(): void;
  rotate(deg: number): void;
  flip(axis: 'h' | 'v'): void;
  video(): HTMLVideoElement | null;
}

interface Props {
  src: MediaSource;
  /** Subtitle files from the same folder. */
  subtitles: MediaSource[];
  autoPlay: boolean;
  fullscreen: boolean;
  hasPrev: boolean;
  hasNext: boolean;
  onPrev(): void;
  onNext(): void;
  onEnded(): void;
  onMeta(info: { width: number; height: number; duration: number; converted?: string }): void;
  onToast(text: string): void;
}

interface Track {
  label: string;
  url: string;
}

const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 3, 4];
const resumeKey = (s: MediaSource) => `resume:${s.name}:${s.size}`;

export const VideoView = forwardRef<VideoViewHandle, Props>(function VideoView(props, ref) {
  const { src, subtitles, autoPlay, fullscreen, onEnded, onMeta, onToast } = props;
  const video = useRef<HTMLVideoElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const isAudio = formatOf(src.name)?.kind === 'audio';

  const [url, setUrl] = useState(src.url);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = usePref('volume', 1);
  const [muted, setMuted] = usePref('muted', false);
  const [rate, setRate] = useState(1);
  const [loop, setLoop] = usePref<'off' | 'one'>('loop', 'off');
  const [ab, setAb] = useState<{ a?: number; b?: number }>({});
  const [tracks, setTracks] = useState<Track[]>([]);
  const [track, setTrack] = useState(-1);
  const [subSize, setSubSize] = usePref('subSize', 100);
  const [menu, setMenu] = useState<null | 'speed' | 'subs'>(null);
  const [error, setError] = useState<string | null>(null);
  const [converting, setConverting] = useState<Progress | null>(null);
  const [convertedFrom, setConvertedFrom] = useState<string | undefined>();
  const [idle, setIdle] = useState(false);
  const [rot, setRot] = useState(0);
  const [flip, setFlip] = useState({ h: false, v: false });
  const [hover, setHover] = useState<{ x: number; t: number } | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const previewVideo = useRef<HTMLVideoElement>(null);
  const previewCanvas = useRef<HTMLCanvasElement>(null);

  // A new file: start fresh.
  useEffect(() => {
    setUrl(src.url);
    setError(null);
    setConverting(null);
    setConvertedFrom(undefined);
    setAb({});
    setTime(0);
    setDuration(0);
    setBuffered(0);
    setRot(0);
    setFlip({ h: false, v: false });
    setRate((r) => r); // keep the chosen speed across files
    return () => cancelConversion();
  }, [src]);

  // Subtitles next to the video ("Movie.srt", "Movie.en.srt").
  useEffect(() => {
    let alive = true;
    const own: Track[] = [];
    (async () => {
      for (const s of subtitles.filter((x) => matchesVideo(x.name, src.name))) {
        try {
          const text = s.file ? await s.file.text() : await (await fetch(s.url)).text();
          own.push({ label: subtitleLabel(s.name, src.name), url: await subtitleUrl(text, s.name) });
        } catch {
          /* unreadable subtitle */
        }
      }
      if (!alive) return own.forEach((t) => URL.revokeObjectURL(t.url));
      setTracks(own);
      setTrack(own.length ? 0 : -1);
    })();
    return () => {
      alive = false;
      setTracks((t) => {
        t.forEach((x) => URL.revokeObjectURL(x.url));
        return [];
      });
    };
  }, [src, subtitles]);

  // Show the chosen subtitle track.
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    [...v.textTracks].forEach((t, i) => (t.mode = i === track ? 'showing' : 'hidden'));
  }, [track, tracks, url]);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    v.volume = volume;
    v.muted = muted;
  }, [volume, muted, url]);

  useEffect(() => {
    if (video.current) video.current.playbackRate = rate;
  }, [rate, url]);

  // Remember where you stopped, and pick up from there next time.
  useEffect(() => {
    const v = video.current;
    return () => {
      if (!v || isAudio) return;
      const t = v.currentTime;
      const d = v.duration;
      if (Number.isFinite(d) && d > 60 && t > 10 && t < d - 10) writePref(resumeKey(src), t);
      else writePref(resumeKey(src), null);
    };
  }, [src, isAudio]);

  const convert = useCallback(async () => {
    if (src.size > MAX_CONVERT_BYTES) {
      setError('This format can only be played after converting, and the file is too large to convert in the app (limit 1.8 GB).');
      return;
    }
    setError(null);
    setConverting({ stage: 'loading' });
    try {
      const out = await convertForPlayback(src, setConverting);
      setConverting(null);
      setConvertedFrom(src.name);
      setUrl(out);
    } catch (e) {
      setConverting(null);
      if ((e as Error).message !== 'cancelled') setError((e as Error).message || 'This file could not be converted.');
      else setError('Conversion stopped.');
    }
  }, [src]);

  // Release converted copies.
  useEffect(() => () => void (url !== src.url && URL.revokeObjectURL(url)), [url, src.url]);

  const failed = () => {
    if (url !== src.url) return setError('This file could not be played, even after converting it.');
    // The browser can't play it: convert it with FFmpeg, on this device.
    convert();
  };

  const loadedMeta = () => {
    const v = video.current!;
    // A picture track the browser can't decode (e.g. HEVC on some PCs) plays
    // sound only: convert it so there is a picture too.
    if (!isAudio && v.videoWidth === 0 && url === src.url && formatOf(src.name)?.kind === 'video') {
      const probablyAudioOnly = /\.(m4a|weba|oga)$/i.test(src.name);
      if (!probablyAudioOnly) return convert();
    }
    setDuration(v.duration);
    onMeta({ width: v.videoWidth, height: v.videoHeight, duration: v.duration, converted: url !== src.url ? 'Converted on this device to play' : undefined });
    const saved = readPref<number | null>(resumeKey(src), null);
    if (saved && saved < v.duration - 10) {
      v.currentTime = saved;
      onToast(`Resumed at ${formatTime(saved)}. Press Home to start over.`);
    }
    if (autoPlay) v.play().catch(() => {});
  };

  const togglePlay = useCallback(() => {
    const v = video.current;
    if (!v || error || converting) return;
    if (v.paused || v.ended) v.play().catch(() => {});
    else v.pause();
  }, [error, converting]);

  const seek = useCallback((t: number) => {
    const v = video.current;
    if (!v || !Number.isFinite(v.duration)) return;
    v.currentTime = Math.max(0, Math.min(v.duration, t));
    setTime(v.currentTime);
  }, []);

  const step = useCallback((frames: number) => {
    const v = video.current;
    if (!v) return;
    v.pause();
    seek(v.currentTime + frames / 30);
  }, [seek]);

  const changeVolume = useCallback(
    (d: number) => {
      const next = Math.max(0, Math.min(1, Math.round((volume + d) * 100) / 100));
      setVolume(next);
      setMuted(false);
      setFlash(`Volume ${Math.round(next * 100)}%`);
    },
    [volume, setVolume, setMuted],
  );

  const changeRate = useCallback((r: number) => {
    setRate(r);
    setFlash(`Speed ${r}×`);
  }, []);

  const snapshot = useCallback(async () => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement('canvas');
    const swap = rot % 180 !== 0;
    c.width = swap ? v.videoHeight : v.videoWidth;
    c.height = swap ? v.videoWidth : v.videoHeight;
    const g = c.getContext('2d')!;
    g.translate(c.width / 2, c.height / 2);
    g.rotate((rot * Math.PI) / 180);
    g.scale(flip.h ? -1 : 1, flip.v ? -1 : 1);
    g.drawImage(v, -v.videoWidth / 2, -v.videoHeight / 2);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
    if (!blob) return;
    const name = `${src.name.replace(/\.[^.]+$/, '')} ${formatTime(v.currentTime).replace(/:/g, '-')}.png`;
    const saved = await platform.saveFile(name, new Uint8Array(await blob.arrayBuffer()));
    if (saved) onToast('Frame saved');
  }, [rot, flip, src.name, onToast]);

  const pip = useCallback(async () => {
    const v = video.current;
    if (!v) return;
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await v.requestPictureInPicture();
    } catch {
      onToast('Picture in picture is not available here');
    }
  }, [onToast]);

  const markAB = useCallback(() => {
    const v = video.current;
    if (!v) return;
    if (ab.a === undefined) {
      setAb({ a: v.currentTime });
      onToast('A-B repeat: start marked. Press B again to mark the end.');
    } else if (ab.b === undefined && v.currentTime > ab.a + 0.2) {
      setAb({ a: ab.a, b: v.currentTime });
      onToast('A-B repeat on');
    } else {
      setAb({});
      onToast('A-B repeat off');
    }
  }, [ab, onToast]);

  const loadSubtitles = useCallback(() => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.srt,.vtt';
    input.onchange = async () => {
      const f = input.files?.[0];
      if (!f) return;
      const t = { label: f.name.replace(/\.[^.]+$/, ''), url: await subtitleUrl(await f.text(), f.name) };
      setTracks((old) => {
        setTrack(old.length);
        return [...old, t];
      });
      onToast('Subtitles added');
    };
    input.click();
  }, [onToast]);

  useImperativeHandle(
    ref,
    () => ({
      togglePlay,
      rotate: (d) => setRot((r) => (((r + d) % 360) + 360) % 360),
      flip: (axis) => setFlip((f) => (axis === 'h' ? { ...f, h: !f.h } : { ...f, v: !f.v })),
      video: () => video.current,
      key(e) {
        const v = video.current;
        if (!v) return false;
        const k = e.key;
        if (e.ctrlKey || e.metaKey || e.altKey) return false;
        if (k === ' ' || k === 'k' || k === 'K') togglePlay();
        else if (k === 'ArrowLeft') seek(v.currentTime - (e.shiftKey ? 30 : 5));
        else if (k === 'ArrowRight') seek(v.currentTime + (e.shiftKey ? 30 : 5));
        else if (k === 'j' || k === 'J') seek(v.currentTime - 10);
        else if (k === 'l' || k === 'L') seek(v.currentTime + 10);
        else if (k === 'ArrowUp') changeVolume(0.05);
        else if (k === 'ArrowDown') changeVolume(-0.05);
        else if (k === 'm' || k === 'M') setMuted((m) => !m);
        else if (k === ',') step(-1);
        else if (k === '.') step(1);
        else if (k === '[' || k === '<') changeRate(SPEEDS[Math.max(0, SPEEDS.indexOf(rate) - 1)] ?? 1);
        else if (k === ']' || k === '>') changeRate(SPEEDS[Math.min(SPEEDS.length - 1, SPEEDS.indexOf(rate) + 1)] ?? 1);
        else if (k === '=') changeRate(1);
        else if (k === 'Home') seek(0);
        else if (k === 'End') seek(v.duration - 0.1);
        else if (k === 'b' || k === 'B') markAB();
        else if (k === 'c' || k === 'C') setTrack((t) => (tracks.length ? (t + 2) % (tracks.length + 1) - 1 : -1));
        else if (k === 's' || k === 'S') snapshot();
        else if (k === 'p' || k === 'P') pip();
        else if (/^[0-9]$/.test(k) && Number.isFinite(v.duration)) seek((v.duration * Number(k)) / 10);
        else return false;
        return true;
      },
    }),
    [togglePlay, seek, changeVolume, step, changeRate, rate, markAB, tracks.length, snapshot, pip, setMuted],
  );

  // Hide the controls while playing and the mouse is still.
  const idleTimer = useRef<number>(0);
  const wake = useCallback(() => {
    setIdle(false);
    clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(() => setIdle(true), 2600);
  }, []);
  useEffect(() => () => clearTimeout(idleTimer.current), []);

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 900);
    return () => clearTimeout(t);
  }, [flash]);

  const timeUpdate = () => {
    const v = video.current!;
    setTime(v.currentTime);
    if (ab.a !== undefined && ab.b !== undefined && v.currentTime >= ab.b) v.currentTime = ab.a;
    if (v.buffered.length) setBuffered(v.buffered.end(v.buffered.length - 1));
  };

  // Timeline preview: a second, hidden player seeks to where the mouse is.
  const bar = useRef<HTMLDivElement>(null);
  const previewBusy = useRef(false);
  const timeAt = (clientX: number) => {
    const r = bar.current!.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * (duration || 0);
  };
  const hoverBar = (e: React.PointerEvent) => {
    const r = bar.current!.getBoundingClientRect();
    const t = timeAt(e.clientX);
    setHover({ x: e.clientX - r.left, t });
    const pv = previewVideo.current;
    if (pv && !isAudio && !previewBusy.current && pv.readyState >= 1) {
      previewBusy.current = true;
      pv.currentTime = t;
    }
    if (dragging.current) seek(t);
  };
  const previewSeeked = () => {
    const pv = previewVideo.current;
    const c = previewCanvas.current;
    previewBusy.current = false;
    if (!pv || !c || !pv.videoWidth) return;
    c.width = 176;
    c.height = Math.round((176 * pv.videoHeight) / pv.videoWidth);
    c.getContext('2d')!.drawImage(pv, 0, 0, c.width, c.height);
  };
  const dragging = useRef(false);

  const VolIcon = muted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2;
  const pct = (t: number) => `${duration ? (t / duration) * 100 : 0}%`;
  const showControls = !playing || !idle || menu !== null || hover !== null;
  const transform = `rotate(${rot}deg) scale(${flip.h ? -1 : 1}, ${flip.v ? -1 : 1})`;

  return (
    <div
      ref={wrap}
      className={`video-stage ${showControls ? '' : 'idle'} ${isAudio ? 'audio' : ''}`}
      onPointerMove={wake}
      onPointerDown={wake}
      style={{ ['--sub-size' as string]: `${subSize}%` }}
    >
      <video
        ref={video}
        key={url}
        src={url}
        crossOrigin="anonymous"
        className={rot % 180 !== 0 ? 'turned' : ''}
        style={{ transform }}
        loop={loop === 'one'}
        playsInline
        preload="auto"
        onClick={togglePlay}
        onDoubleClick={() => platform.toggleFullscreen()}
        onLoadedMetadata={loadedMeta}
        onDurationChange={(e) => setDuration(e.currentTarget.duration)}
        onTimeUpdate={timeUpdate}
        onProgress={(e) => {
          const b = e.currentTarget.buffered;
          if (b.length) setBuffered(b.end(b.length - 1));
        }}
        onPlay={() => {
          setPlaying(true);
          wake();
        }}
        onPause={() => setPlaying(false)}
        onWaiting={() => setWaiting(true)}
        onPlaying={() => setWaiting(false)}
        onCanPlay={() => setWaiting(false)}
        onEnded={() => {
          setPlaying(false);
          if (loop !== 'one') onEnded();
        }}
        onError={failed}
      >
        {tracks.map((t, i) => (
          <track
            key={t.url}
            kind="subtitles"
            src={t.url}
            label={t.label}
            default={i === track}
            // Lift the lines above the player controls.
            onLoad={(e) => [...(e.currentTarget.track.cues ?? [])].forEach((c) => ((c as VTTCue).line = -4))}
          />
        ))}
      </video>
      {!isAudio && <video ref={previewVideo} src={url} crossOrigin="anonymous" muted preload="metadata" className="preview-source" onSeeked={previewSeeked} />}

      {isAudio && (
        <div className="audio-card" onClick={togglePlay}>
          <div className={`audio-disc ${playing ? 'spin-slow' : ''}`}>
            <Music size={42} />
          </div>
          <b>{src.name.replace(/\.[^.]+$/, '')}</b>
          <span>{formatOf(src.name)?.kind === 'audio' ? src.name.split('.').pop()!.toUpperCase() : ''}</span>
        </div>
      )}

      {(waiting && playing) || converting ? null : !playing && !error && duration > 0 && !isAudio ? (
        <button className="big-play" onClick={togglePlay} aria-label="Play">
          <Play size={34} fill="currentColor" />
        </button>
      ) : null}
      {waiting && playing && <div className="spinner" />}
      {flash && <div className="flash">{flash}</div>}

      {converting && (
        <div className="convert-card" role="status">
          <Loader2 size={22} className="spin" />
          <b>
            {converting.stage === 'loading'
              ? 'Loading the video converter…'
              : converting.stage === 'reading'
                ? 'Reading the file…'
                : converting.stage === 'remux'
                  ? 'Preparing the video…'
                  : 'Converting the video so it can play…'}
          </b>
          <span>This format isn't supported by the player directly. It's converted on your device; nothing is uploaded.</span>
          {converting.ratio !== undefined && (
            <div className="uc-bar">
              <span style={{ width: `${Math.round(converting.ratio * 100)}%` }} />
            </div>
          )}
          <button className="btn ghost sm" onClick={cancelConversion}>
            Cancel
          </button>
        </div>
      )}

      {error && (
        <div className="media-error">
          <TriangleAlert size={28} />
          <b>Can't play this file</b>
          <span>{error}</span>
          {url === src.url && src.size <= MAX_CONVERT_BYTES && !converting && (
            <button className="btn primary sm" onClick={convert}>
              Try converting it
            </button>
          )}
        </div>
      )}

      <div className={`vc ${fullscreen ? 'fs' : ''}`} onPointerDown={(e) => e.stopPropagation()}>
        <div
          className="vc-bar"
          ref={bar}
          onPointerMove={hoverBar}
          onPointerLeave={() => !dragging.current && setHover(null)}
          onPointerDown={(e) => {
            dragging.current = true;
            (e.target as Element).setPointerCapture(e.pointerId);
            seek(timeAt(e.clientX));
          }}
          onPointerUp={(e) => {
            dragging.current = false;
            const r = bar.current!.getBoundingClientRect();
            if (e.clientY < r.top - 20 || e.clientY > r.bottom + 20) setHover(null);
          }}
          role="slider"
          aria-label="Position"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(time)}
          aria-valuetext={formatTime(time)}
          tabIndex={-1}
        >
          <div className="vc-track">
            <div className="vc-buffered" style={{ width: pct(buffered) }} />
            <div className="vc-played" style={{ width: pct(time) }} />
            {ab.a !== undefined && (
              <div className="vc-ab" style={{ left: pct(ab.a), width: ab.b !== undefined ? `calc(${pct(ab.b)} - ${pct(ab.a)})` : 2 }} />
            )}
          </div>
          <div className="vc-knob" style={{ left: pct(time) }} />
          {hover && duration > 0 && (
            <div className="vc-preview" style={{ left: Math.max(60, Math.min(hover.x, (bar.current?.clientWidth ?? 0) - 60)) }}>
              {!isAudio && <canvas ref={previewCanvas} width={176} height={99} />}
              <span>{formatTime(hover.t)}</span>
            </div>
          )}
        </div>
        <div className="vc-row">
          <div className="vc-group">
            <button className="vc-btn" onClick={props.onPrev} disabled={!props.hasPrev} title="Previous file (Page Up)">
              <SkipBack size={18} />
            </button>
            <button className="vc-btn play" onClick={togglePlay} title={playing ? 'Pause (Space)' : 'Play (Space)'} aria-label={playing ? 'Pause' : 'Play'}>
              {playing ? <Pause size={22} fill="currentColor" /> : <Play size={22} fill="currentColor" />}
            </button>
            <button className="vc-btn" onClick={props.onNext} disabled={!props.hasNext} title="Next file (Page Down)">
              <SkipForward size={18} />
            </button>
            <button className="vc-btn" onClick={() => seek(time - 10)} title="Back 10 seconds (J)">
              <ChevronsLeft size={18} />
            </button>
            <button className="vc-btn" onClick={() => seek(time + 10)} title="Forward 10 seconds (L)">
              <ChevronsRight size={18} />
            </button>
            <div className="vc-volume">
              <button className="vc-btn" onClick={() => setMuted(!muted)} title={muted ? 'Unmute (M)' : 'Mute (M)'}>
                <VolIcon size={18} />
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={muted ? 0 : volume}
                aria-label="Volume"
                onChange={(e) => {
                  setVolume(Number(e.target.value));
                  setMuted(false);
                }}
                style={{ ['--v' as string]: `${(muted ? 0 : volume) * 100}%` }}
              />
            </div>
            <span className="vc-time">
              {formatTime(time)} <i>/</i> {formatTime(duration)}
            </span>
          </div>
          <div className="vc-group">
            <button className={`vc-btn ${ab.a !== undefined ? 'on' : ''}`} onClick={markAB} title="A-B repeat (B)">
              <span className="vc-text">A-B</span>
            </button>
            <button className={`vc-btn ${loop === 'one' ? 'on' : ''}`} onClick={() => setLoop(loop === 'one' ? 'off' : 'one')} title="Repeat this file">
              {loop === 'one' ? <Repeat1 size={18} /> : <Repeat size={18} />}
            </button>
            <div className="vc-menu-wrap">
              <button className={`vc-btn ${rate !== 1 ? 'on' : ''}`} onClick={() => setMenu(menu === 'speed' ? null : 'speed')} title="Speed ([ and ])">
                {rate === 1 ? <Gauge size={18} /> : <span className="vc-text">{rate}×</span>}
              </button>
              {menu === 'speed' && (
                <div className="vc-menu" role="menu" onMouseLeave={() => setMenu(null)}>
                  <div className="vc-menu-title">Speed</div>
                  {SPEEDS.map((s) => (
                    <button key={s} role="menuitemradio" aria-checked={s === rate} className={s === rate ? 'on' : ''} onClick={() => (changeRate(s), setMenu(null))}>
                      {s === 1 ? 'Normal' : `${s}×`}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {!isAudio && (
              <div className="vc-menu-wrap">
                <button className={`vc-btn ${track >= 0 ? 'on' : ''}`} onClick={() => setMenu(menu === 'subs' ? null : 'subs')} title="Subtitles (C)">
                  <Captions size={18} />
                </button>
                {menu === 'subs' && (
                  <div className="vc-menu" role="menu" onMouseLeave={() => setMenu(null)}>
                    <div className="vc-menu-title">Subtitles</div>
                    <button className={track === -1 ? 'on' : ''} onClick={() => (setTrack(-1), setMenu(null))}>
                      Off
                    </button>
                    {tracks.map((t, i) => (
                      <button key={t.url} className={track === i ? 'on' : ''} onClick={() => (setTrack(i), setMenu(null))}>
                        {t.label}
                      </button>
                    ))}
                    <button onClick={() => (loadSubtitles(), setMenu(null))}>Load a subtitle file…</button>
                    <div className="vc-menu-title">Text size</div>
                    <div className="vc-seg">
                      {[75, 100, 130, 160].map((s) => (
                        <button key={s} className={subSize === s ? 'on' : ''} onClick={() => setSubSize(s)}>
                          {s}%
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
            {!isAudio && (
              <>
                <button className="vc-btn" onClick={snapshot} title="Save this frame as a picture (S)">
                  <Camera size={18} />
                </button>
                {'pictureInPictureEnabled' in document && document.pictureInPictureEnabled && (
                  <button className="vc-btn" onClick={pip} title="Picture in picture (P)">
                    <PictureInPicture2 size={18} />
                  </button>
                )}
              </>
            )}
            <button className="vc-btn" onClick={() => platform.toggleFullscreen()} title="Full screen (F)">
              {fullscreen ? <Minimize size={18} /> : <Maximize size={18} />}
            </button>
          </div>
        </div>
      </div>
      {convertedFrom && <span className="sr-only">Converted for playback</span>}
    </div>
  );
});
