import { useEffect, useRef } from 'react';
import type { MediaSource } from '../platform';
import { Thumb } from './Thumb';

export function Filmstrip({ items, index, onPick }: { items: MediaSource[]; index: number; onPick(i: number): void }) {
  const strip = useRef<HTMLDivElement>(null);
  // Keep the current file in view.
  useEffect(() => {
    const el = strip.current?.children[index] as HTMLElement | undefined;
    el?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [index]);

  // A mouse wheel scrolls the strip sideways.
  useEffect(() => {
    const el = strip.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
        e.preventDefault();
        el.scrollLeft += e.deltaY;
      }
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);

  return (
    <div className="filmstrip" ref={strip} role="listbox" aria-label="Files in this folder">
      {items.map((it, i) => (
        <button
          key={it.url}
          role="option"
          aria-selected={i === index}
          className={`fs-item ${i === index ? 'current' : ''}`}
          onClick={() => onPick(i)}
          title={it.name}
        >
          <Thumb src={it} />
        </button>
      ))}
    </div>
  );
}
