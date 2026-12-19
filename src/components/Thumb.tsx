import { useEffect, useRef, useState } from 'react';
import { Film, Image as ImageIcon, Music } from 'lucide-react';
import { thumbnail } from '../media/thumbs';
import { formatOf } from '../media/formats';
import type { MediaSource } from '../platform';

/** A thumbnail made once it scrolls into view. */
export function Thumb({ src }: { src: MediaSource }) {
  const el = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const kind = formatOf(src.name)?.kind;

  useEffect(() => {
    const node = el.current;
    if (!node) return;
    let alive = true;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        io.disconnect();
        thumbnail(src).then((u) => {
          if (!alive) return;
          if (u) setUrl(u);
          else setFailed(true);
        });
      },
      { rootMargin: '200px' },
    );
    io.observe(node);
    return () => {
      alive = false;
      io.disconnect();
    };
  }, [src]);

  const Icon = kind === 'video' ? Film : kind === 'audio' ? Music : ImageIcon;
  return (
    <div ref={el} className={`thumb ${url ? 'has' : ''}`}>
      {url ? <img src={url} alt="" draggable={false} /> : <Icon size={20} className={failed || kind === 'audio' ? '' : 'pulse'} />}
      {kind === 'video' && url && (
        <span className="thumb-badge">
          <Film size={11} />
        </span>
      )}
    </div>
  );
}
