import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { displayUrl } from '../media/decode';
import type { MediaSource } from '../platform';

export interface ImageViewHandle {
  zoomBy(factor: number): void;
  fit(): void;
  actual(): void;
  rotate(deg: number): void;
  flip(axis: 'h' | 'v'): void;
  image(): HTMLImageElement | null;
  /** Rotation and flips the user applied, for "Save a copy". */
  orientation(): { rot: number; flipH: boolean; flipV: boolean };
}

interface Props {
  src: MediaSource;
  checker: boolean;
  onScale(scale: number, fitted: boolean): void;
  onLoad(img: HTMLImageElement, note?: string): void;
  onSwipe(dir: 1 | -1): void;
}

interface View {
  s: number;
  tx: number;
  ty: number;
  rot: number;
  flipH: boolean;
  flipV: boolean;
  fitted: boolean;
}

const MIN = 0.02;
const MAX = 64;

export const ImageView = forwardRef<ImageViewHandle, Props>(function ImageView({ src, checker, onScale, onLoad, onSwipe }, ref) {
  const stage = useRef<HTMLDivElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [view, setView] = useState<View>({ s: 1, tx: 0, ty: 0, rot: 0, flipH: false, flipV: false, fitted: true });
  const viewRef = useRef(view);
  viewRef.current = view;
  const noteRef = useRef<string | undefined>(undefined);

  // Load (and decode, for HEIC, TIFF, raw...) the picture.
  useEffect(() => {
    let alive = true;
    setError(null);
    setNatural(null);
    setUrl(null);
    displayUrl(src)
      .then((d) => {
        if (!alive) return;
        noteRef.current = d.note;
        setUrl(d.url);
      })
      .catch((e: Error) => alive && setError(e.message || 'This picture could not be opened'));
    return () => {
      alive = false;
    };
  }, [src]);

  const fitScale = useCallback((rot: number, nat = natural) => {
    const el = stage.current;
    if (!el || !nat) return 1;
    const swap = rot % 180 !== 0;
    const w = swap ? nat.h : nat.w;
    const h = swap ? nat.w : nat.h;
    const pad = 0;
    return Math.min(1, (el.clientWidth - pad) / w, (el.clientHeight - pad) / h);
  }, [natural]);

  const apply = useCallback(
    (next: View) => {
      setView(next);
      onScale(next.s, next.fitted);
    },
    [onScale],
  );

  // Keep a fitted picture fitted when the window or panels change size.
  useLayoutEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const v = viewRef.current;
      if (v.fitted && natural) apply({ ...v, s: fitScale(v.rot), tx: 0, ty: 0 });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [natural, fitScale, apply]);

  const zoomAt = useCallback(
    (factor: number, cx = 0, cy = 0) => {
      const v = viewRef.current;
      const s = Math.min(MAX, Math.max(MIN, v.s * factor));
      const f = s / v.s;
      apply({ ...v, s, tx: cx - (cx - v.tx) * f, ty: cy - (cy - v.ty) * f, fitted: false });
    },
    [apply],
  );

  useImperativeHandle(
    ref,
    () => ({
      zoomBy: (f) => zoomAt(f),
      fit: () => apply({ ...viewRef.current, s: fitScale(viewRef.current.rot), tx: 0, ty: 0, fitted: true }),
      actual: () => apply({ ...viewRef.current, s: 1, tx: 0, ty: 0, fitted: false }),
      rotate: (deg) => {
        const v = viewRef.current;
        const rot = (((v.rot + deg) % 360) + 360) % 360;
        apply({ ...v, rot, ...(v.fitted ? { s: fitScale(rot), tx: 0, ty: 0 } : {}) });
      },
      flip: (axis) => {
        const v = viewRef.current;
        // Flips are in screen space: on a turned picture, swap the axis.
        const turned = v.rot % 180 !== 0;
        const h = (axis === 'h') !== turned;
        apply({ ...v, flipH: h ? !v.flipH : v.flipH, flipV: h ? v.flipV : !v.flipV });
      },
      image: () => img.current,
      orientation: () => ({ rot: viewRef.current.rot, flipH: viewRef.current.flipH, flipV: viewRef.current.flipV }),
    }),
    [apply, fitScale, zoomAt],
  );

  const loaded = () => {
    const el = img.current;
    if (!el) return;
    // SVGs without a size: give them a sensible one.
    const nat = { w: el.naturalWidth || 800, h: el.naturalHeight || 800 };
    setNatural(nat);
    const s = fitScale(0, nat);
    apply({ s, tx: 0, ty: 0, rot: 0, flipH: false, flipV: false, fitted: true });
    onLoad(el, noteRef.current);
  };

  // Wheel: zoom around the pointer. Ctrl+wheel (trackpad pinch) zooms faster.
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const cx = e.clientX - r.left - r.width / 2;
      const cy = e.clientY - r.top - r.height / 2;
      const delta = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
      zoomAt(Math.exp(-delta * (e.ctrlKey ? 0.01 : 0.0018)), cx, cy);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [zoomAt]);

  // Drag to pan, two fingers to pinch, swipe a fitted picture to move on.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ x: number; y: number; tx: number; ty: number; dist?: number; s?: number; moved: boolean } | null>(null);

  const down = (e: React.PointerEvent) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const v = viewRef.current;
    const pts = [...pointers.current.values()];
    if (pts.length === 2) {
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      gesture.current = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2, tx: v.tx, ty: v.ty, dist, s: v.s, moved: true };
    } else {
      gesture.current = { x: e.clientX, y: e.clientY, tx: v.tx, ty: v.ty, moved: false };
    }
  };
  const move = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId) || !gesture.current) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    const v = viewRef.current;
    const pts = [...pointers.current.values()];
    if (pts.length === 2 && g.dist && g.s) {
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      const r = stage.current!.getBoundingClientRect();
      const cx = g.x - r.left - r.width / 2;
      const cy = g.y - r.top - r.height / 2;
      const s = Math.min(MAX, Math.max(MIN, (g.s * dist) / g.dist));
      const f = s / g.s;
      apply({ ...v, s, tx: cx - (cx - g.tx) * f, ty: cy - (cy - g.ty) * f, fitted: false });
      return;
    }
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) g.moved = true;
    if (!v.fitted) setView({ ...v, tx: g.tx + dx, ty: g.ty + dy });
  };
  const up = (e: React.PointerEvent) => {
    const g = gesture.current;
    pointers.current.delete(e.pointerId);
    if (pointers.current.size) return;
    gesture.current = null;
    if (g && viewRef.current.fitted && !g.dist) {
      const dx = e.clientX - g.x;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(e.clientY - g.y) * 1.5) onSwipe(dx < 0 ? 1 : -1);
    }
  };

  const dbl = (e: React.MouseEvent) => {
    const v = viewRef.current;
    if (!v.fitted) return apply({ ...v, s: fitScale(v.rot), tx: 0, ty: 0, fitted: true });
    const r = stage.current!.getBoundingClientRect();
    const target = v.s < 0.999 ? 1 : 2;
    zoomAt(target / v.s, e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2);
  };

  const transform = `translate(calc(-50% + ${view.tx}px), calc(-50% + ${view.ty}px)) rotate(${view.rot}deg) scale(${view.s * (view.flipH ? -1 : 1)}, ${view.s * (view.flipV ? -1 : 1)})`;

  return (
    <div
      ref={stage}
      className={`image-stage ${view.fitted ? 'fitted' : 'zoomed'}`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onDoubleClick={dbl}
    >
      {error ? (
        <div className="media-error">
          <TriangleAlert size={28} />
          <b>Can't show this picture</b>
          <span>{error}</span>
        </div>
      ) : (
        url && (
          <img
            key={url}
            ref={img}
            src={url}
            crossOrigin="anonymous"
            alt={src.name}
            draggable={false}
            onLoad={loaded}
            onError={() => setError('The file is damaged or uses a format this device cannot show.')}
            className={`${checker ? 'checker' : ''} ${natural ? 'ready' : ''}`}
            style={{
              width: natural?.w,
              height: natural?.h,
              transform,
              imageRendering: view.s >= 3 ? 'pixelated' : 'auto',
            }}
          />
        )
      )}
      {!url && !error && <div className="spinner" />}
    </div>
  );
});
