import { useEffect, useRef } from 'react';
import type { MediaSource } from '../platform';
import { formatBytes } from '../media/info';
import { Thumb } from './Thumb';

export type SortKey = 'name' | 'date' | 'size' | 'type';
export type Filter = 'all' | 'image' | 'video' | 'audio';

interface Props {
  items: MediaSource[];
  index: number;
  size: number;
  onOpen(i: number): void;
}

/** All files of the folder as a gallery. */
export function Grid({ items, index, size, onOpen }: Props) {
  const grid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = grid.current?.querySelector<HTMLElement>('.gi.current');
    el?.scrollIntoView({ block: 'center' });
    el?.focus({ preventScroll: true });
  }, []);

  // Arrow keys move between tiles, Enter opens.
  const key = (e: React.KeyboardEvent) => {
    const tiles = [...(grid.current?.querySelectorAll<HTMLElement>('.gi') ?? [])];
    const at = tiles.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    const cols = Math.max(1, Math.round(grid.current!.clientWidth / (tiles[0]?.offsetWidth || 1)));
    const go = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: cols, ArrowUp: -cols } as Record<string, number>;
    if (go[e.key] !== undefined) {
      e.preventDefault();
      e.stopPropagation();
      tiles[Math.max(0, Math.min(tiles.length - 1, at + go[e.key]))]?.focus();
    }
  };

  return (
    <div className="grid" ref={grid} onKeyDown={key} style={{ ['--tile' as string]: `${size}px` }}>
      {items.map((it, i) => (
        <button key={it.url} className={`gi ${i === index ? 'current' : ''}`} onClick={() => onOpen(i)} title={it.name}>
          <Thumb src={it} />
          <span className="gi-name">{it.name}</span>
          <span className="gi-meta">{formatBytes(it.size)}</span>
        </button>
      ))}
    </div>
  );
}
