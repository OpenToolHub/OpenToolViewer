import { Trash2, X } from 'lucide-react';
import { useDialog } from '../lib/useDialog';
import { platform } from '../platform';

const SHORTCUTS: [string, [string, string][]][] = [
  [
    'Everywhere',
    [
      ['Ctrl + O', 'Open files'],
      ['Ctrl + Shift + O', 'Open a folder'],
      ['→  ←  or  Page Down / Up', 'Next / previous file'],
      ['Home  /  End', 'First / last file'],
      ['F  or  F11', 'Full screen'],
      ['F5', 'Slideshow'],
      ['G', 'Gallery'],
      ['T', 'Film strip'],
      ['I', 'Information'],
      ['R  /  Shift + R', 'Rotate right / left'],
      ['H  /  V', 'Flip horizontally / vertically'],
      ['Delete', 'Move to Recycle Bin (app)'],
      ['Esc', 'Leave full screen, slideshow or panel'],
      ['?', 'This list'],
    ],
  ],
  [
    'Pictures',
    [
      ['Mouse wheel  or  pinch', 'Zoom around the pointer'],
      ['+  /  −', 'Zoom in / out'],
      ['0', 'Fit to window'],
      ['1', 'Actual size (100%)'],
      ['Double-click', 'Toggle fit / 100%'],
      ['Drag', 'Move around a zoomed picture'],
      ['E', 'Edit: crop, rotate, filters, adjust'],
      ['Ctrl + C', 'Copy the picture'],
    ],
  ],
  [
    'Videos and music',
    [
      ['Space  or  K', 'Play / pause'],
      ['←  /  →', 'Back / forward 5 s (Shift: 30 s)'],
      ['J  /  L', 'Back / forward 10 s'],
      ['↑  /  ↓', 'Volume'],
      ['M', 'Mute'],
      [',  /  .', 'Previous / next frame'],
      ['[  /  ]  /  =', 'Slower / faster / normal speed'],
      ['0 … 9', 'Jump to 0% … 90%'],
      ['B', 'A-B repeat'],
      ['C', 'Subtitles on / off'],
      ['S', 'Save the frame as a picture'],
      ['P', 'Picture in picture'],
      ['Page Down / Up', 'Next / previous file'],
    ],
  ],
];

export function ShortcutsDialog({ onClose }: { onClose(): void }) {
  const ref = useDialog<HTMLDivElement>();
  return (
    <div className="scrim" onClick={onClose}>
      <div className="dialog shortcuts" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" ref={ref} onClick={(e) => e.stopPropagation()} tabIndex={-1}>
        <header>
          <h2>Keyboard shortcuts</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </header>
        <div className="sc-cols">
          {SHORTCUTS.map(([title, rows]) => (
            <section key={title}>
              <h3>{title}</h3>
              {rows.map(([k, v]) => (
                <div className="sc-row" key={k + v}>
                  <span>{v}</span>
                  <kbd>{k}</kbd>
                </div>
              ))}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

export function DeleteDialog({ name, onConfirm, onClose }: { name: string; onConfirm(): void; onClose(): void }) {
  const ref = useDialog<HTMLDivElement>();
  return (
    <div className="scrim" onClick={onClose}>
      <div className="dialog small" role="alertdialog" aria-modal="true" aria-label="Delete file" ref={ref} onClick={(e) => e.stopPropagation()} tabIndex={-1}>
        <div className="dlg-icon danger">
          <Trash2 size={22} />
        </div>
        <h2>Move to the {navigator.platform.startsWith('Mac') ? 'Trash' : 'Recycle Bin'}?</h2>
        <p className="dlg-text">
          <b>{name}</b> will be moved out of this folder. You can restore it from there.
        </p>
        <div className="dlg-actions">
          <button className="btn ghost" onClick={onClose}>
            Cancel
          </button>
          <button className="btn danger" onClick={onConfirm} autoFocus>
            Delete
          </button>
        </div>
      </div>
    </div>
  );
}

export function AboutDialog({ onClose, onCheck }: { onClose(): void; onCheck?(): void }) {
  const ref = useDialog<HTMLDivElement>();
  return (
    <div className="scrim" onClick={onClose}>
      <div className="dialog small about" role="dialog" aria-modal="true" aria-label="About" ref={ref} onClick={(e) => e.stopPropagation()} tabIndex={-1}>
        <img src="./icon.svg" width={64} height={64} alt="" />
        <h2>OpenToolViewer</h2>
        <p className="dlg-text">
          Version {__APP_VERSION__} · {platform.kind === 'desktop' ? 'Desktop app' : 'Web app'}
          <br />
          A fast, private viewer for pictures, videos and music. Free and open source (MIT). Your files never leave your device.
        </p>
        <div className="dlg-actions">
          <a className="btn ghost" href="https://github.com/OpenToolHub/OpenToolViewer" target="_blank" rel="noreferrer">
            GitHub
          </a>
          <a className="btn ghost" href="https://github.com/OpenToolHub/OpenToolViewer/issues" target="_blank" rel="noreferrer">
            Report a problem
          </a>
          {onCheck && (
            <button className="btn ghost" onClick={onCheck}>
              Check for updates
            </button>
          )}
          <button className="btn primary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
