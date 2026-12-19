import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Crop, FlipVertical2 as FlipLR, FlipHorizontal2 as FlipTB, RotateCcw, RotateCw, Save, Undo2, X } from 'lucide-react';

/** Picture edits. Nothing changes the original file: "Save a copy" writes a new one. */
export interface Adjust {
  brightness: number; // %
  contrast: number; // %
  saturation: number; // %
  hue: number; // degrees
  grayscale: number; // %
  sepia: number; // %
  blur: number; // % of the picture's long edge × 10
}
export interface CropRect {
  x: number;
  y: number;
  w: number;
  h: number;
} // 0..1 of the turned picture
export interface Edits {
  rot: number;
  flipH: boolean;
  flipV: boolean;
  crop: CropRect | null;
  aspect: number | null; // width / height, null = free
  adj: Adjust;
}

export const NO_ADJUST: Adjust = { brightness: 100, contrast: 100, saturation: 100, hue: 0, grayscale: 0, sepia: 0, blur: 0 };
export const NO_EDITS: Edits = { rot: 0, flipH: false, flipV: false, crop: null, aspect: null, adj: NO_ADJUST };

const PRESETS: { name: string; adj: Partial<Adjust> }[] = [
  { name: 'Original', adj: {} },
  { name: 'Vivid', adj: { saturation: 145, contrast: 112 } },
  { name: 'Warm', adj: { sepia: 28, saturation: 118, hue: -6 } },
  { name: 'Cool', adj: { hue: 12, saturation: 92, brightness: 104 } },
  { name: 'Fade', adj: { contrast: 82, saturation: 80, brightness: 110 } },
  { name: 'Dramatic', adj: { contrast: 140, saturation: 88, brightness: 92 } },
  { name: 'Mono', adj: { grayscale: 100, contrast: 110 } },
  { name: 'Noir', adj: { grayscale: 100, contrast: 155, brightness: 90 } },
  { name: 'Vintage', adj: { sepia: 60, contrast: 92, brightness: 106, saturation: 85 } },
];

export function cssFilter(a: Adjust, blurPx = 0) {
  const parts = [
    a.brightness !== 100 && `brightness(${a.brightness}%)`,
    a.contrast !== 100 && `contrast(${a.contrast}%)`,
    a.saturation !== 100 && `saturate(${a.saturation}%)`,
    a.hue !== 0 && `hue-rotate(${a.hue}deg)`,
    a.grayscale !== 0 && `grayscale(${a.grayscale}%)`,
    a.sepia !== 0 && `sepia(${a.sepia}%)`,
    blurPx > 0 && `blur(${blurPx}px)`,
  ].filter(Boolean);
  return parts.length ? parts.join(' ') : 'none';
}

const isEdited = (e: Edits) =>
  e.rot !== 0 || e.flipH || e.flipV || e.crop !== null || (Object.keys(NO_ADJUST) as (keyof Adjust)[]).some((k) => e.adj[k] !== NO_ADJUST[k]);

/** Draws the picture with every edit applied, at full size or scaled. */
export function render(img: HTMLImageElement, e: Edits, scale = 1): HTMLCanvasElement {
  const iw = img.naturalWidth || 800;
  const ih = img.naturalHeight || 800;
  const swap = e.rot % 180 !== 0;
  const ow = swap ? ih : iw;
  const oh = swap ? iw : ih;
  const c = e.crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(c.w * ow * scale));
  out.height = Math.max(1, Math.round(c.h * oh * scale));
  const g = out.getContext('2d')!;
  g.imageSmoothingQuality = 'high';
  g.filter = cssFilter(e.adj, (e.adj.blur / 1000) * Math.max(ow, oh) * scale);
  g.scale(scale, scale);
  g.translate(-c.x * ow, -c.y * oh);
  g.translate(ow / 2, oh / 2);
  g.rotate((e.rot * Math.PI) / 180);
  g.scale(e.flipH ? -1 : 1, e.flipV ? -1 : 1);
  g.drawImage(img, -iw / 2, -ih / 2, iw, ih);
  return out;
}

/** The picture being edited, with the crop frame on top. */
export function EditStage({ img, edits, cropping, onCrop }: { img: HTMLImageElement; edits: Edits; cropping: boolean; onCrop(c: CropRect | null): void }) {
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });

  const iw = img.naturalWidth || 800;
  const ih = img.naturalHeight || 800;
  const swap = edits.rot % 180 !== 0;
  const ow = swap ? ih : iw;
  const oh = swap ? iw : ih;

  useLayoutEffect(() => {
    const el = stage.current!;
    const ro = new ResizeObserver(() => {
      const pad = 48;
      const s = Math.min((el.clientWidth - pad) / ow, (el.clientHeight - pad) / oh, 1);
      setBox({ w: Math.max(1, Math.round(ow * s)), h: Math.max(1, Math.round(oh * s)) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ow, oh]);

  // Turned and flipped preview; colour changes are a live CSS filter on top.
  useEffect(() => {
    const c = canvas.current;
    if (!c || !box.w) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.round(box.w * dpr);
    c.height = Math.round(box.h * dpr);
    const g = c.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    const s = c.width / ow;
    g.translate(c.width / 2, c.height / 2);
    g.rotate((edits.rot * Math.PI) / 180);
    g.scale(edits.flipH ? -s : s, edits.flipV ? -s : s);
    g.drawImage(img, -iw / 2, -ih / 2, iw, ih);
  }, [img, box, edits.rot, edits.flipH, edits.flipV, ow, iw, ih]);

  const crop = edits.crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const drag = useRef<{ mode: string; x: number; y: number; start: CropRect } | null>(null);

  const startDrag = (mode: string) => (e: React.PointerEvent) => {
    e.stopPropagation();
    (e.target as Element).setPointerCapture(e.pointerId);
    drag.current = { mode, x: e.clientX, y: e.clientY, start: { ...crop } };
  };
  const moveDrag = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = (e.clientX - d.x) / box.w;
    const dy = (e.clientY - d.y) / box.h;
    let { x, y, w, h } = d.start;
    const min = 0.03;
    if (d.mode === 'move') {
      x = Math.max(0, Math.min(1 - w, x + dx));
      y = Math.max(0, Math.min(1 - h, y + dy));
    } else {
      if (d.mode.includes('w')) {
        const nx = Math.max(0, Math.min(x + w - min, x + dx));
        w += x - nx;
        x = nx;
      }
      if (d.mode.includes('e')) w = Math.max(min, Math.min(1 - x, w + dx));
      if (d.mode.includes('n')) {
        const ny = Math.max(0, Math.min(y + h - min, y + dy));
        h += y - ny;
        y = ny;
      }
      if (d.mode.includes('s')) h = Math.max(min, Math.min(1 - y, h + dy));
      if (edits.aspect) {
        // Keep the chosen shape: adjust the height to the width.
        const ratio = (edits.aspect * oh) / ow; // in normalised units
        h = w / ratio;
        if (y + h > 1) {
          h = 1 - y;
          w = h * ratio;
        }
        if (d.mode.includes('n')) y = d.start.y + d.start.h - h;
        if (d.mode.includes('w')) x = d.start.x + d.start.w - w;
        x = Math.max(0, x);
        y = Math.max(0, y);
      }
    }
    onCrop({ x, y, w, h });
  };
  const endDrag = () => (drag.current = null);

  return (
    <div className="edit-stage" ref={stage}>
      <div className="edit-canvas" style={{ width: box.w, height: box.h }}>
        <canvas ref={canvas} style={{ width: box.w, height: box.h, filter: cssFilter(edits.adj, (edits.adj.blur / 1000) * Math.max(box.w, box.h)) }} />
        {(cropping || edits.crop) && (
          <div
            className={`crop ${cropping ? 'active' : ''}`}
            style={{ left: crop.x * box.w, top: crop.y * box.h, width: crop.w * box.w, height: crop.h * box.h }}
            onPointerDown={cropping ? startDrag('move') : undefined}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
          >
            {cropping && (
              <>
                <i className="third v1" />
                <i className="third v2" />
                <i className="third h1" />
                <i className="third h2" />
                {['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].map((m) => (
                  <span key={m} className={`handle ${m}`} onPointerDown={startDrag(m)} onPointerMove={moveDrag} onPointerUp={endDrag} />
                ))}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const ASPECTS: { label: string; value: number | null | 'original' }[] = [
  { label: 'Free', value: null },
  { label: 'Original', value: 'original' },
  { label: '1:1', value: 1 },
  { label: '4:3', value: 4 / 3 },
  { label: '3:2', value: 3 / 2 },
  { label: '16:9', value: 16 / 9 },
  { label: '9:16', value: 9 / 16 },
];

const SLIDERS: { key: keyof Adjust; label: string; min: number; max: number }[] = [
  { key: 'brightness', label: 'Brightness', min: 20, max: 200 },
  { key: 'contrast', label: 'Contrast', min: 20, max: 200 },
  { key: 'saturation', label: 'Saturation', min: 0, max: 250 },
  { key: 'hue', label: 'Hue', min: -180, max: 180 },
  { key: 'sepia', label: 'Warmth (sepia)', min: 0, max: 100 },
  { key: 'grayscale', label: 'Black & white', min: 0, max: 100 },
  { key: 'blur', label: 'Blur', min: 0, max: 30 },
];

export type SaveFormat = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/avif';

function supported(type: SaveFormat) {
  const c = document.createElement('canvas');
  c.width = c.height = 1;
  return c.toDataURL(type).startsWith(`data:${type}`);
}

interface PanelProps {
  img: HTMLImageElement;
  thumb: string | null;
  edits: Edits;
  setEdits(e: Edits): void;
  cropping: boolean;
  setCropping(on: boolean): void;
  onSave(format: SaveFormat, quality: number, scale: number): Promise<void>;
  onClose(): void;
}

export function EditPanel({ img, thumb, edits, setEdits, cropping, setCropping, onSave, onClose }: PanelProps) {
  const [format, setFormat] = useState<SaveFormat>('image/jpeg');
  const [quality, setQuality] = useState(92);
  const [scale, setScale] = useState(100);
  const [saving, setSaving] = useState(false);
  const formats = useMemo(
    () => (['image/jpeg', 'image/png', 'image/webp', 'image/avif'] as SaveFormat[]).filter((f) => f === 'image/png' || supported(f)),
    [],
  );
  const swap = edits.rot % 180 !== 0;
  const ow = swap ? img.naturalHeight : img.naturalWidth;
  const oh = swap ? img.naturalWidth : img.naturalHeight;
  const c = edits.crop ?? { x: 0, y: 0, w: 1, h: 1 };
  const outW = Math.round(c.w * ow * (scale / 100));
  const outH = Math.round(c.h * oh * (scale / 100));

  const turn = (deg: number) => setEdits({ ...edits, rot: (((edits.rot + deg) % 360) + 360) % 360, crop: null });
  const setAspect = (v: number | null | 'original') => {
    const aspect = v === 'original' ? img.naturalWidth / img.naturalHeight : v;
    let crop: CropRect | null = null;
    if (aspect) {
      // The largest centred frame with that shape.
      const ratio = (aspect * oh) / ow;
      let w = 1;
      let h = w / ratio;
      if (h > 1) {
        h = 1;
        w = ratio;
      }
      crop = { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
    }
    setCropping(true);
    setEdits({ ...edits, aspect, crop });
  };

  const save = async () => {
    setSaving(true);
    try {
      await onSave(format, quality / 100, scale / 100);
    } finally {
      setSaving(false);
    }
  };

  return (
    <aside className="panel edit-panel" aria-label="Edit">
      <header>
        <h2>Edit</h2>
        <button className="icon-btn" onClick={onClose} aria-label="Close" title="Close (E)">
          <X size={18} />
        </button>
      </header>
      <div className="panel-body">
        <section>
          <h3>Crop and rotate</h3>
          <div className="ed-row">
            <button className="icon-btn" onClick={() => turn(-90)} title="Rotate left">
              <RotateCcw size={18} />
            </button>
            <button className="icon-btn" onClick={() => turn(90)} title="Rotate right">
              <RotateCw size={18} />
            </button>
            <button className="icon-btn" onClick={() => setEdits({ ...edits, flipH: !edits.flipH })} title="Flip left to right">
              <FlipLR size={18} />
            </button>
            <button className="icon-btn" onClick={() => setEdits({ ...edits, flipV: !edits.flipV })} title="Flip upside down">
              <FlipTB size={18} />
            </button>
            <button className={`icon-btn ${cropping ? 'on' : ''}`} onClick={() => setCropping(!cropping)} title="Crop">
              <Crop size={18} />
            </button>
          </div>
          <div className="chips">
            {ASPECTS.map((a) => {
              const val = a.value === 'original' ? img.naturalWidth / img.naturalHeight : a.value;
              const on = cropping && (edits.aspect === val || (a.value === null && edits.aspect === null));
              return (
                <button key={a.label} className={`chip ${on ? 'on' : ''}`} onClick={() => setAspect(a.value)}>
                  {a.label}
                </button>
              );
            })}
          </div>
          {edits.crop && (
            <button className="link-btn" onClick={() => setEdits({ ...edits, crop: null, aspect: null })}>
              Remove crop
            </button>
          )}
        </section>

        <section>
          <h3>Filters</h3>
          <div className="presets">
            {PRESETS.map((p) => {
              const adj = { ...NO_ADJUST, ...p.adj };
              const on = (Object.keys(NO_ADJUST) as (keyof Adjust)[]).every((k) => edits.adj[k] === adj[k]);
              return (
                <button key={p.name} className={`preset ${on ? 'on' : ''}`} onClick={() => setEdits({ ...edits, adj })}>
                  <span className="preset-img" style={{ backgroundImage: thumb ? `url(${thumb})` : undefined, filter: cssFilter(adj) }} />
                  {p.name}
                </button>
              );
            })}
          </div>
        </section>

        <section>
          <h3>Adjust</h3>
          {SLIDERS.map((s) => (
            <label key={s.key} className="slider">
              <span>
                {s.label}
                <b>{s.key === 'hue' ? `${edits.adj.hue}°` : s.key === 'blur' ? edits.adj.blur : `${edits.adj[s.key] - (s.key === 'grayscale' || s.key === 'sepia' ? 0 : 100)}`}</b>
              </span>
              <input
                type="range"
                min={s.min}
                max={s.max}
                value={edits.adj[s.key]}
                onChange={(e) => setEdits({ ...edits, adj: { ...edits.adj, [s.key]: Number(e.target.value) } })}
                onDoubleClick={() => setEdits({ ...edits, adj: { ...edits.adj, [s.key]: NO_ADJUST[s.key] } })}
              />
            </label>
          ))}
        </section>

        <section>
          <h3>Save a copy</h3>
          <div className="chips">
            {formats.map((f) => (
              <button key={f} className={`chip ${format === f ? 'on' : ''}`} onClick={() => setFormat(f)}>
                {f.split('/')[1].replace('jpeg', 'JPEG').toUpperCase()}
              </button>
            ))}
          </div>
          {format !== 'image/png' && (
            <label className="slider">
              <span>
                Quality <b>{quality}</b>
              </span>
              <input type="range" min={40} max={100} value={quality} onChange={(e) => setQuality(Number(e.target.value))} />
            </label>
          )}
          <label className="slider">
            <span>
              Size <b>{scale}%</b>
            </span>
            <input type="range" min={10} max={100} step={5} value={scale} onChange={(e) => setScale(Number(e.target.value))} />
          </label>
          <div className="ed-size">
            {outW} × {outH} pixels
          </div>
        </section>
      </div>
      <footer>
        <button className="btn ghost" onClick={() => (setEdits(NO_EDITS), setCropping(false))} disabled={!isEdited(edits)}>
          <Undo2 size={16} /> Reset
        </button>
        <button className="btn primary" onClick={save} disabled={saving}>
          <Save size={16} /> {saving ? 'Saving…' : 'Save a copy'}
        </button>
      </footer>
    </aside>
  );
}
