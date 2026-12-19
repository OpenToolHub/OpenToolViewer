import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft, ChevronRight, Copy, Film, FlipVertical2 as FlipLR, FolderOpen, Image as ImageIcon, Info, Keyboard, LayoutGrid,
  Maximize, Minimize, Minus, MoreHorizontal, Pause, Play, Plus, RotateCcw, RotateCw, Shuffle, SlidersHorizontal, Trash2,
  Upload, X,
} from 'lucide-react';
import { platform, type MediaSource, type OpenResult } from './platform';
import { formatOf, isSubtitle, COUNTS } from './media/formats';
import { forget } from './media/decode';
import { thumbnail } from './media/thumbs';
import { usePref } from './lib/prefs';
import { Logo } from './components/Logo';
import { ImageView, type ImageViewHandle } from './components/ImageView';
import { VideoView, type VideoViewHandle } from './components/VideoView';
import { Filmstrip } from './components/Filmstrip';
import { Grid, type Filter, type SortKey } from './components/Grid';
import { InfoPanel, type MediaFacts } from './components/InfoPanel';
import { EditPanel, EditStage, NO_EDITS, render, type Edits, type SaveFormat } from './components/Editor';
import { AboutDialog, DeleteDialog, ShortcutsDialog } from './components/Dialogs';
import { UpdateBanner, useUpdates } from './components/UpdateBanner';

type Theme = 'system' | 'light' | 'dark';

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function sortItems(items: MediaSource[], key: SortKey, desc: boolean) {
  const ext = (n: string) => n.split('.').pop() ?? '';
  const cmp: Record<SortKey, (a: MediaSource, b: MediaSource) => number> = {
    name: (a, b) => collator.compare(a.name, b.name),
    date: (a, b) => a.modified - b.modified || collator.compare(a.name, b.name),
    size: (a, b) => a.size - b.size || collator.compare(a.name, b.name),
    type: (a, b) => collator.compare(ext(a.name), ext(b.name)) || collator.compare(a.name, b.name),
  };
  const out = [...items].sort(cmp[key]);
  return desc ? out.reverse() : out;
}

const editable = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

export default function App() {
  const [items, setItems] = useState<MediaSource[]>([]);
  const [subs, setSubs] = useState<MediaSource[]>([]);
  const [current, setCurrent] = useState<string | null>(null);
  const [mode, setMode] = useState<'view' | 'grid'>('view');
  const [panel, setPanel] = useState<null | 'info' | 'edit'>(null);
  const [strip, setStrip] = usePref('filmstrip', true);
  const [theme, setTheme] = usePref<Theme>('theme', 'system');
  const [checker, setChecker] = usePref('checker', true);
  const [sort, setSort] = usePref<{ key: SortKey; desc: boolean }>('sort', { key: 'name', desc: false });
  const [filter, setFilter] = useState<Filter>('all');
  const [autoNext, setAutoNext] = usePref('autoNext', true);
  const [gridSize, setGridSize] = usePref('gridSize', 170);
  const [slideshow, setSlideshow] = useState(false);
  const [slideSec, setSlideSec] = usePref('slideSeconds', 4);
  const [shuffle, setShuffle] = usePref('shuffle', false);
  const [fullscreen, setFullscreen] = useState(false);
  const [scale, setScale] = useState({ s: 1, fitted: true });
  const [facts, setFacts] = useState<MediaFacts>({});
  const [toast, setToast] = useState<string | null>(null);
  const [edits, setEdits] = useState<Edits>(NO_EDITS);
  const [cropping, setCropping] = useState(false);
  const [menu, setMenu] = useState(false);
  const [dialog, setDialog] = useState<null | 'shortcuts' | 'delete' | 'about'>(null);
  const [dragOver, setDragOver] = useState(false);
  const [idle, setIdle] = useState(false);
  const [editThumb, setEditThumb] = useState<string | null>(null);

  const imageRef = useRef<ImageViewHandle>(null);
  const videoRef = useRef<VideoViewHandle>(null);
  const updates = useUpdates();

  // Theme
  const [systemDark, setSystemDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const h = () => setSystemDark(mq.matches);
    mq.addEventListener('change', h);
    return () => mq.removeEventListener('change', h);
  }, []);
  const dark = theme === 'dark' || (theme === 'system' && systemDark);
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#111216' : '#ffffff');
  }, [dark]);

  const visible = useMemo(() => {
    const f = filter === 'all' ? items : items.filter((i) => formatOf(i.name)?.kind === filter);
    return sortItems(f, sort.key, sort.desc);
  }, [items, filter, sort]);
  const index = Math.max(0, visible.findIndex((i) => i.url === current));
  const item: MediaSource | undefined = visible[index];
  const kind = item ? formatOf(item.name)?.kind : undefined;

  const flash = useCallback((text: string) => setToast(text), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3200);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    document.title = item ? `${item.name} – OpenToolViewer` : 'OpenToolViewer';
  }, [item]);

  // A new file: forget the old facts and edits.
  useEffect(() => {
    setFacts({});
    setEdits(NO_EDITS);
    setCropping(false);
    if (panel === 'edit' && kind !== 'image') setPanel(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current]);

  // Opening files ------------------------------------------------------------
  const open = useCallback(
    async (r: OpenResult | null) => {
      if (!r) return;
      const media = r.files.filter((f) => formatOf(f.name));
      const subtitles = r.files.filter((f) => isSubtitle(f.name));
      if (!media.length) {
        if (subtitles.length && item && formatOf(item.name)?.kind === 'video') {
          // Subtitles dropped on a playing video.
          setSubs((s) => [...s, ...subtitles.map((x) => ({ ...x, name: item.name.replace(/\.[^.]+$/, '') + '.' + x.name }))]);
          flash('Subtitles added');
        } else {
          flash("There are no pictures or videos there that OpenToolViewer can open.");
        }
        return;
      }
      const first = media[Math.min(r.start ?? 0, media.length - 1)];
      // Release the old files (web) and their decoded copies.
      setItems((old) => {
        const keep = new Set(media.map((m) => m.url));
        for (const o of old) {
          if (keep.has(o.url)) continue;
          forget(o);
          if (o.url.startsWith('blob:')) URL.revokeObjectURL(o.url);
        }
        return media;
      });
      setSubs(subtitles);
      setCurrent(first.url);
      setFilter('all');
      setMode(media.length > 1 && r.files.length > 1 && r.start === undefined && media.length > 12 ? 'grid' : 'view');
      if (media.length === 1) setMode('view');

      // One file opened on desktop: step through the rest of its folder.
      if (media.length === 1 && platform.siblings && first.path) {
        const all = await platform.siblings(first);
        const sibMedia = all.filter((f) => formatOf(f.name));
        if (sibMedia.some((f) => f.url === first.url)) {
          setItems(sibMedia);
          setSubs(all.filter((f) => isSubtitle(f.name)));
        }
      }
    },
    [item, flash],
  );

  const pickFiles = useCallback(() => platform.pickFiles().then(open), [open]);
  const pickFolder = useCallback(() => platform.pickFolder().then(open), [open]);

  useEffect(() => platform.onExternalFiles((r) => open(r)), [open]);
  useEffect(() => platform.onFullscreen(setFullscreen), []);

  // Drag and drop, and pasting a picture.
  useEffect(() => {
    let depth = 0;
    const enter = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      depth++;
      setDragOver(true);
    };
    const over = (e: DragEvent) => e.dataTransfer?.types.includes('Files') && e.preventDefault();
    const leave = () => {
      depth = Math.max(0, depth - 1);
      if (!depth) setDragOver(false);
    };
    const drop = async (e: DragEvent) => {
      e.preventDefault();
      depth = 0;
      setDragOver(false);
      open(await platform.fromDrop(e));
    };
    const paste = (e: ClipboardEvent) => {
      if (editable(e.target)) return;
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
      if (!file) return;
      const ext = file.type.split('/')[1]?.replace('jpeg', 'jpg') || 'png';
      const named = new File([file], file.name && file.name !== 'image.png' ? file.name : `Pasted picture.${ext}`, { type: file.type, lastModified: Date.now() });
      open({ files: [{ name: named.name, url: URL.createObjectURL(named), size: named.size, modified: named.lastModified, file: named }] });
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    window.addEventListener('paste', paste);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
      window.removeEventListener('paste', paste);
    };
  }, [open]);

  // Moving between files ---------------------------------------------------------
  const go = useCallback(
    (delta: number, random = false) => {
      if (!visible.length) return;
      let next = (index + delta + visible.length) % visible.length;
      if (random && visible.length > 1) {
        do next = Math.floor(Math.random() * visible.length);
        while (next === index);
      }
      setCurrent(visible[next].url);
    },
    [visible, index],
  );
  const goTo = useCallback((i: number) => visible[i] && setCurrent(visible[i].url), [visible]);

  // Preload the next and previous pictures so stepping is instant.
  useEffect(() => {
    if (visible.length < 2) return;
    for (const d of [1, -1]) {
      const n = visible[(index + d + visible.length) % visible.length];
      if (formatOf(n.name)?.decoder === 'native' && formatOf(n.name)?.kind === 'image') {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.src = n.url;
      }
    }
  }, [index, visible]);

  // Slideshow
  useEffect(() => {
    if (!slideshow || !item) return;
    if (kind !== 'image') return; // videos move on when they end
    const t = setTimeout(() => go(1, shuffle), slideSec * 1000);
    return () => clearTimeout(t);
  }, [slideshow, item, kind, slideSec, shuffle, go]);

  const startSlideshow = useCallback(() => {
    if (!visible.length) return;
    setSlideshow(true);
    setMode('view');
    setPanel(null);
    if (!fullscreen) platform.toggleFullscreen();
  }, [visible.length, fullscreen]);
  const stopSlideshow = useCallback(() => {
    setSlideshow(false);
    if (fullscreen) platform.toggleFullscreen();
  }, [fullscreen]);

  // Hide the toolbar in full screen when the mouse rests.
  const idleTimer = useRef(0);
  useEffect(() => {
    if (!fullscreen) return setIdle(false);
    const wake = () => {
      setIdle(false);
      clearTimeout(idleTimer.current);
      idleTimer.current = window.setTimeout(() => setIdle(true), 2400);
    };
    wake();
    window.addEventListener('pointermove', wake);
    return () => {
      window.removeEventListener('pointermove', wake);
      clearTimeout(idleTimer.current);
    };
  }, [fullscreen]);

  // Actions -------------------------------------------------------------------
  const copyPicture = useCallback(async () => {
    const img = imageRef.current?.image();
    if (!img) return;
    try {
      const c = document.createElement('canvas');
      c.width = img.naturalWidth || 800;
      c.height = img.naturalHeight || 800;
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
      if (!blob) throw new Error();
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      flash('Picture copied');
    } catch {
      flash("Couldn't copy the picture");
    }
  }, [flash]);

  const remove = useCallback(async () => {
    setDialog(null);
    if (!item || !platform.trash) return;
    try {
      if (!(await platform.trash(item))) throw new Error();
      const next = visible[index + 1] ?? visible[index - 1];
      forget(item);
      setItems((all) => all.filter((x) => x.url !== item.url));
      setCurrent(next ? next.url : null);
      flash(`Moved ${item.name} to the ${navigator.platform.startsWith('Mac') ? 'Trash' : 'Recycle Bin'}`);
    } catch {
      flash("Couldn't delete the file");
    }
  }, [item, visible, index, flash]);

  const saveEdited = useCallback(
    async (format: SaveFormat, quality: number, scaleBy: number) => {
      const img = imageRef.current?.image();
      if (!img || !item) return;
      const canvas = render(img, edits, scaleBy);
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, format, quality));
      if (!blob) return flash("Couldn't save: the picture is too large");
      const ext = format === 'image/jpeg' ? 'jpg' : format.split('/')[1];
      const name = `${item.name.replace(/\.[^.]+$/, '')} (edited).${ext}`;
      const where = await platform.saveFile(name, new Uint8Array(await blob.arrayBuffer()));
      if (where) flash(platform.kind === 'desktop' ? `Saved ${where.split(/[\\/]/).pop()}` : 'Saved to your downloads');
    },
    [item, edits, flash],
  );

  const toggleEdit = useCallback(() => {
    if (kind !== 'image') return;
    setPanel((p) => (p === 'edit' ? null : 'edit'));
    setMode('view');
  }, [kind]);

  useEffect(() => {
    if (panel !== 'edit' || !item) return;
    let alive = true;
    thumbnail(item).then((u) => alive && setEditThumb(u));
    return () => {
      alive = false;
    };
  }, [panel, item]);

  const rotate = (deg: number) => (kind === 'image' ? imageRef.current?.rotate(deg) : videoRef.current?.rotate(deg));
  const flip = (axis: 'h' | 'v') => (kind === 'image' ? imageRef.current?.flip(axis) : videoRef.current?.flip(axis));

  // Keyboard ----------------------------------------------------------------------
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (editable(e.target) || e.defaultPrevented) return;
      const ctrl = e.ctrlKey || e.metaKey;
      const k = e.key;
      if (dialog) {
        if (k === 'Escape') setDialog(null);
        return;
      }
      if (ctrl && (k === 'o' || k === 'O')) {
        e.preventDefault();
        return void (e.shiftKey ? pickFolder() : pickFiles());
      }
      if (k === 'Escape') {
        if (menu) return setMenu(false);
        if (slideshow) return stopSlideshow();
        if (fullscreen) return void platform.toggleFullscreen();
        if (cropping) return setCropping(false);
        if (panel) return setPanel(null);
        if (mode === 'grid' && item) return setMode('view');
        return;
      }
      if (k === '?') return setDialog('shortcuts');
      if (!item) return;
      if (mode === 'grid') {
        if (k === 'g' || k === 'G' || k === 'Enter') setMode('view');
        return;
      }
      // The video player handles its own keys first.
      if ((kind === 'video' || kind === 'audio') && panel !== 'edit' && videoRef.current?.key(e)) {
        e.preventDefault();
        return;
      }
      const image = kind === 'image';
      const handled = (() => {
        if (k === 'ArrowRight' || k === 'PageDown' || (image && k === ' ')) go(1);
        else if (k === 'ArrowLeft' || k === 'PageUp' || (image && k === 'Backspace')) go(-1);
        else if (k === 'Home' && image) goTo(0);
        else if (k === 'End' && image) goTo(visible.length - 1);
        else if (ctrl && (k === 'c' || k === 'C') && image) copyPicture();
        else if (ctrl) return false;
        else if ((k === '+' || k === '=') && image) imageRef.current?.zoomBy(1.25);
        else if ((k === '-' || k === '_') && image) imageRef.current?.zoomBy(0.8);
        else if (k === '0' && image) imageRef.current?.fit();
        else if (k === '1' && image) imageRef.current?.actual();
        else if (k === 'r') rotate(90);
        else if (k === 'R') rotate(-90);
        else if (k === 'h' || k === 'H') flip('h');
        else if (k === 'v' || k === 'V') flip('v');
        else if (k === 'f' || k === 'F' || k === 'F11') platform.toggleFullscreen();
        else if (k === 'F5') (slideshow ? stopSlideshow() : startSlideshow());
        else if (k === 'g' || k === 'G') setMode('grid');
        else if (k === 't' || k === 'T') setStrip((s) => !s);
        else if (k === 'i' || k === 'I') setPanel((p) => (p === 'info' ? null : 'info'));
        else if ((k === 'e' || k === 'E') && image) toggleEdit();
        else if (k === 'Delete' && platform.trash && item.path) setDialog('delete');
        else return false;
        return true;
      })();
      if (handled) e.preventDefault();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  // Rendering ---------------------------------------------------------------------
  const zoomPct = Math.round(scale.s * 100);
  const hidden = fullscreen && idle && !menu;
  const editing = panel === 'edit' && kind === 'image';
  const editImg = editing ? imageRef.current?.image() : null;
  const counts = useMemo(() => {
    const c = { image: 0, video: 0, audio: 0 };
    for (const i of items) c[formatOf(i.name)!.kind]++;
    return c;
  }, [items]);

  return (
    <div className={`app ${fullscreen ? 'fullscreen' : ''} ${hidden ? 'chrome-hidden' : ''} ${slideshow ? 'slideshow' : ''}`}>
      <header className="toolbar">
        <div className="tb-left">
          {item ? (
            <>
              <button className="brand-btn" onClick={() => setMode(mode === 'grid' ? 'view' : 'grid')} title="Gallery (G)">
                <Logo size={24} />
              </button>
              <div className="tb-title">
                <b title={item.name}>{item.name}</b>
                <span>
                  {index + 1} of {visible.length}
                </span>
              </div>
            </>
          ) : (
            <div className="brand">
              <Logo size={26} />
              <b>OpenToolViewer</b>
            </div>
          )}
        </div>

        <div className="tb-center">
          {item && mode === 'view' && kind === 'image' && !editing && (
            <div className="tb-group">
              <button className="icon-btn" onClick={() => imageRef.current?.zoomBy(0.8)} title="Zoom out (−)">
                <Minus size={18} />
              </button>
              <button className="zoom-pct" onClick={() => (scale.fitted ? imageRef.current?.actual() : imageRef.current?.fit())} title="Fit or 100% (0 / 1)">
                {scale.fitted ? 'Fit' : `${zoomPct}%`}
              </button>
              <button className="icon-btn" onClick={() => imageRef.current?.zoomBy(1.25)} title="Zoom in (+)">
                <Plus size={18} />
              </button>
              <span className="tb-sep" />
              <button className="icon-btn" onClick={() => rotate(-90)} title="Rotate left (Shift+R)">
                <RotateCcw size={18} />
              </button>
              <button className="icon-btn" onClick={() => rotate(90)} title="Rotate right (R)">
                <RotateCw size={18} />
              </button>
              <button className="icon-btn" onClick={() => flip('h')} title="Flip (H)">
                <FlipLR size={18} />
              </button>
            </div>
          )}
          {item && mode === 'grid' && (
            <div className="tb-group">
              {(['all', 'image', 'video', 'audio'] as Filter[])
                .filter((f) => f === 'all' || counts[f as 'image'] > 0)
                .map((f) => (
                  <button key={f} className={`seg ${filter === f ? 'on' : ''}`} onClick={() => setFilter(f)}>
                    {f === 'all' ? `All ${items.length}` : f === 'image' ? `Pictures ${counts.image}` : f === 'video' ? `Videos ${counts.video}` : `Music ${counts.audio}`}
                  </button>
                ))}
            </div>
          )}
        </div>

        <div className="tb-right">
          {item && (
            <>
              {mode === 'grid' && (
                <input
                  type="range"
                  className="grid-size"
                  min={110}
                  max={320}
                  value={gridSize}
                  onChange={(e) => setGridSize(Number(e.target.value))}
                  aria-label="Tile size"
                  title="Tile size"
                />
              )}
              <button className={`icon-btn ${mode === 'grid' ? 'on' : ''}`} onClick={() => setMode(mode === 'grid' ? 'view' : 'grid')} title="Gallery (G)">
                <LayoutGrid size={18} />
              </button>
              <button className={`icon-btn ${slideshow ? 'on' : ''}`} onClick={() => (slideshow ? stopSlideshow() : startSlideshow())} title="Slideshow (F5)">
                {slideshow ? <Pause size={18} /> : <Play size={18} />}
              </button>
              {kind === 'image' && (
                <button className={`icon-btn ${editing ? 'on' : ''}`} onClick={toggleEdit} title="Edit (E)">
                  <SlidersHorizontal size={18} />
                </button>
              )}
              <button className={`icon-btn ${panel === 'info' ? 'on' : ''}`} onClick={() => setPanel(panel === 'info' ? null : 'info')} title="Information (I)">
                <Info size={18} />
              </button>
              <button className="icon-btn" onClick={() => platform.toggleFullscreen()} title="Full screen (F)">
                {fullscreen ? <Minimize size={18} /> : <Maximize size={18} />}
              </button>
            </>
          )}
          <div className="menu-wrap">
            <button className={`icon-btn ${menu ? 'on' : ''}`} onClick={() => setMenu(!menu)} title="More" aria-haspopup="menu" aria-expanded={menu}>
              <MoreHorizontal size={18} />
            </button>
            {menu && (
              <>
                <div className="menu-scrim" onClick={() => setMenu(false)} />
                <div className="menu" role="menu" onClick={(e) => (e.target as HTMLElement).closest('button.mi') && setMenu(false)}>
                  <button className="mi" onClick={pickFiles}>
                    <ImageIcon size={16} /> Open files… <kbd>Ctrl+O</kbd>
                  </button>
                  <button className="mi" onClick={pickFolder}>
                    <FolderOpen size={16} /> Open a folder… <kbd>Ctrl+Shift+O</kbd>
                  </button>
                  {item && kind === 'image' && (
                    <button className="mi" onClick={copyPicture}>
                      <Copy size={16} /> Copy picture <kbd>Ctrl+C</kbd>
                    </button>
                  )}
                  {item && platform.showInFolder && item.path && (
                    <button className="mi" onClick={() => platform.showInFolder!(item)}>
                      <FolderOpen size={16} /> Show in folder
                    </button>
                  )}
                  {item && platform.trash && item.path && (
                    <button className="mi danger" onClick={() => setDialog('delete')}>
                      <Trash2 size={16} /> Move to {navigator.platform.startsWith('Mac') ? 'Trash' : 'Recycle Bin'} <kbd>Del</kbd>
                    </button>
                  )}
                  <div className="menu-sep" />
                  <div className="menu-label">Sort by</div>
                  <div className="menu-seg">
                    {(['name', 'date', 'size', 'type'] as SortKey[]).map((k) => (
                      <button key={k} className={sort.key === k ? 'on' : ''} onClick={() => setSort({ key: k, desc: sort.key === k ? !sort.desc : false })}>
                        {k[0].toUpperCase() + k.slice(1)}
                        {sort.key === k ? (sort.desc ? ' ↓' : ' ↑') : ''}
                      </button>
                    ))}
                  </div>
                  <div className="menu-label">Slideshow</div>
                  <div className="menu-seg">
                    {[2, 4, 7, 12].map((s) => (
                      <button key={s} className={slideSec === s ? 'on' : ''} onClick={() => setSlideSec(s)}>
                        {s} s
                      </button>
                    ))}
                    <button className={shuffle ? 'on' : ''} onClick={() => setShuffle(!shuffle)} title="Shuffle">
                      <Shuffle size={14} />
                    </button>
                  </div>
                  <div className="menu-label">Theme</div>
                  <div className="menu-seg">
                    {(['system', 'light', 'dark'] as Theme[]).map((t) => (
                      <button key={t} className={theme === t ? 'on' : ''} onClick={() => setTheme(t)}>
                        {t[0].toUpperCase() + t.slice(1)}
                      </button>
                    ))}
                  </div>
                  <label className="mi check">
                    <input type="checkbox" checked={strip} onChange={(e) => setStrip(e.target.checked)} /> Film strip <kbd>T</kbd>
                  </label>
                  <label className="mi check">
                    <input type="checkbox" checked={checker} onChange={(e) => setChecker(e.target.checked)} /> Checkerboard behind see-through pictures
                  </label>
                  <label className="mi check">
                    <input type="checkbox" checked={autoNext} onChange={(e) => setAutoNext(e.target.checked)} /> Play the next video when one ends
                  </label>
                  <div className="menu-sep" />
                  <button className="mi" onClick={() => setDialog('shortcuts')}>
                    <Keyboard size={16} /> Keyboard shortcuts <kbd>?</kbd>
                  </button>
                  {updates.supported && (
                    <button className="mi" onClick={updates.check}>
                      <Upload size={16} style={{ transform: 'rotate(180deg)' }} /> Check for updates
                    </button>
                  )}
                  <button className="mi" onClick={() => setDialog('about')}>
                    <Info size={16} /> About OpenToolViewer
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      <div className="body">
        <main className="stage">
          {!item ? (
            <Welcome onFiles={pickFiles} onFolder={pickFolder} />
          ) : mode === 'grid' ? (
            <Grid items={visible} index={index} size={gridSize} onOpen={(i) => (goTo(i), setMode('view'))} />
          ) : (
            <>
              {kind === 'image' && (
                <div className={`image-layer ${editing ? 'under-edit' : ''}`}>
                  <ImageView
                    ref={imageRef}
                    src={item}
                    checker={checker}
                    onScale={(s, fitted) => setScale({ s, fitted })}
                    onLoad={(img, note) => setFacts({ width: img.naturalWidth, height: img.naturalHeight, note, img })}
                    onSwipe={(d) => go(d)}
                  />
                </div>
              )}
              {editing && editImg && facts.img && (
                <EditStage img={editImg} edits={edits} cropping={cropping} onCrop={(crop) => setEdits({ ...edits, crop })} />
              )}
              {(kind === 'video' || kind === 'audio') && (
                <VideoView
                  ref={videoRef}
                  src={item}
                  subtitles={subs}
                  autoPlay
                  fullscreen={fullscreen}
                  hasPrev={visible.length > 1}
                  hasNext={visible.length > 1}
                  onPrev={() => go(-1)}
                  onNext={() => go(1)}
                  onEnded={() => (slideshow || autoNext) && visible.length > 1 && go(1, slideshow && shuffle)}
                  onMeta={(m) => setFacts({ width: m.width || undefined, height: m.height || undefined, duration: m.duration, note: m.converted })}
                  onToast={flash}
                />
              )}
              {visible.length > 1 && !editing && (
                <>
                  <button className="nav prev" onClick={() => go(-1)} aria-label="Previous" title="Previous (←)">
                    <ChevronLeft size={28} />
                  </button>
                  <button className="nav next" onClick={() => go(1)} aria-label="Next" title="Next (→)">
                    <ChevronRight size={28} />
                  </button>
                </>
              )}
              {slideshow && (
                <button className="slideshow-exit" onClick={stopSlideshow}>
                  <X size={16} /> End slideshow
                </button>
              )}
            </>
          )}
          {dragOver && (
            <div className="drop-zone">
              <div>
                <Upload size={34} />
                <b>Drop to open</b>
                <span>Pictures, videos, music, folders or subtitles</span>
              </div>
            </div>
          )}
        </main>
        {item && panel === 'info' && mode === 'view' && <InfoPanel src={item} facts={facts} onClose={() => setPanel(null)} />}
        {editing && editImg && (
          <EditPanel
            img={editImg}
            thumb={editThumb}
            edits={edits}
            setEdits={setEdits}
            cropping={cropping}
            setCropping={setCropping}
            onSave={saveEdited}
            onClose={() => setPanel(null)}
          />
        )}
      </div>

      {item && strip && mode === 'view' && visible.length > 1 && !editing && <Filmstrip items={visible} index={index} onPick={goTo} />}

      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      {dialog === 'shortcuts' && <ShortcutsDialog onClose={() => setDialog(null)} />}
      {dialog === 'delete' && item && <DeleteDialog name={item.name} onConfirm={remove} onClose={() => setDialog(null)} />}
      {dialog === 'about' && <AboutDialog onClose={() => setDialog(null)} onCheck={updates.supported ? () => (setDialog(null), updates.check()) : undefined} />}
      <UpdateBanner u={updates} />
    </div>
  );
}

function Welcome({ onFiles, onFolder }: { onFiles(): void; onFolder(): void }) {
  return (
    <div className="welcome">
      <div className="welcome-card">
        <div className="welcome-logo">
          <Logo size={72} />
        </div>
        <h1>OpenToolViewer</h1>
        <p>Pictures, videos and music in almost any format. Fast, private and free: your files never leave your device.</p>
        <div className="welcome-actions">
          <button className="btn primary lg" onClick={onFiles}>
            <ImageIcon size={18} /> Open files
          </button>
          <button className="btn ghost lg" onClick={onFolder}>
            <FolderOpen size={18} /> Open a folder
          </button>
        </div>
        <div className="welcome-hint">or drop files and folders anywhere, or paste a picture</div>
        <div className="welcome-formats">
          <span>
            <ImageIcon size={14} /> {COUNTS.images} picture formats: JPEG, PNG, HEIC, WebP, AVIF, GIF, TIFF, RAW, PSD, SVG…
          </span>
          <span>
            <Film size={14} /> {COUNTS.videos} video formats: MP4, MKV, WebM, MOV, AVI, WMV, FLV, MPEG…
          </span>
        </div>
      </div>
    </div>
  );
}
