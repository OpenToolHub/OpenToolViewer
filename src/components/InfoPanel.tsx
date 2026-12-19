import { useEffect, useMemo, useState } from 'react';
import { Aperture, Calendar, Camera, FolderOpen, MapPin, X } from 'lucide-react';
import { formatOf, formatLabel } from '../media/formats';
import { formatBytes, formatTime, histogram, photoFacts, type PhotoFacts } from '../media/info';
import { platform, type MediaSource } from '../platform';

export interface MediaFacts {
  width?: number;
  height?: number;
  duration?: number;
  note?: string;
  img?: HTMLImageElement | null;
}

function Histogram({ img }: { img: HTMLImageElement }) {
  const data = useMemo(() => {
    try {
      return histogram(img);
    } catch {
      return null; // a picture from another origin can't be read
    }
  }, [img]);
  if (!data) return null;
  const path = (bins: Uint32Array) => {
    let max = 1;
    // Ignore the extremes when scaling, so clipped blacks/whites don't flatten the rest.
    for (let i = 1; i < 255; i++) max = Math.max(max, bins[i]);
    let d = 'M0,100';
    for (let i = 0; i < 256; i++) d += `L${(i / 255) * 256},${100 - Math.min(100, (bins[i] / max) * 100)}`;
    return `${d}L256,100Z`;
  };
  return (
    <svg className="histogram" viewBox="0 0 256 100" preserveAspectRatio="none" aria-label="Histogram">
      <path d={path(data.r)} fill="rgba(255,70,70,.45)" />
      <path d={path(data.g)} fill="rgba(60,200,90,.45)" />
      <path d={path(data.b)} fill="rgba(70,120,255,.45)" />
      <path d={path(data.l)} fill="none" stroke="currentColor" strokeOpacity=".6" strokeWidth="1" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

const Row = ({ k, v }: { k: string; v?: React.ReactNode }) =>
  v === undefined || v === '' ? null : (
    <div className="ip-row">
      <span>{k}</span>
      <b>{v}</b>
    </div>
  );

export function InfoPanel({ src, facts, onClose }: { src: MediaSource; facts: MediaFacts; onClose(): void }) {
  const [photo, setPhoto] = useState<PhotoFacts | null>(null);
  useEffect(() => {
    let alive = true;
    setPhoto(null);
    photoFacts(src).then((p) => alive && setPhoto(p));
    return () => {
      alive = false;
    };
  }, [src]);

  const kind = formatOf(src.name)?.kind ?? 'image';
  const mp = facts.width && facts.height ? (facts.width * facts.height) / 1e6 : 0;
  const date = (d: number | Date) =>
    new Date(d).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

  return (
    <aside className="panel info-panel" aria-label="Information">
      <header>
        <h2>Information</h2>
        <button className="icon-btn" onClick={onClose} aria-label="Close" title="Close (I)">
          <X size={18} />
        </button>
      </header>
      <div className="panel-body">
        <div className="ip-name">{src.name}</div>
        {kind === 'image' && facts.img && <Histogram img={facts.img} />}
        <section>
          <Row k="Type" v={`${formatLabel(src.name)} ${kind === 'image' ? 'picture' : kind === 'video' ? 'video' : 'audio'}`} />
          <Row
            k="Dimensions"
            v={facts.width && facts.height ? `${facts.width} × ${facts.height}${mp >= 0.1 ? ` (${mp.toFixed(1)} MP)` : ''}` : undefined}
          />
          <Row k="Length" v={facts.duration && Number.isFinite(facts.duration) ? formatTime(facts.duration) : undefined} />
          <Row k="Size" v={formatBytes(src.size)} />
          <Row k="Modified" v={src.modified ? date(src.modified) : undefined} />
          <Row k="Note" v={facts.note} />
          {src.path && <Row k="Location" v={<span className="ip-path">{src.path}</span>} />}
        </section>
        {photo && (
          <section>
            <h3>
              <Camera size={14} /> Camera
            </h3>
            <Row k="Camera" v={photo.camera} />
            <Row k="Lens" v={photo.lens} />
            {(photo.aperture || photo.exposure || photo.iso) && (
              <div className="ip-chips">
                {photo.aperture && (
                  <span>
                    <Aperture size={12} /> {photo.aperture}
                  </span>
                )}
                {photo.exposure && <span>{photo.exposure}</span>}
                {photo.iso && <span>ISO {photo.iso}</span>}
                {photo.focal && <span>{photo.focal.split(' (')[0]}</span>}
              </div>
            )}
            <Row k="Focal length" v={photo.focal} />
            <Row k="Flash" v={photo.flash} />
            {photo.taken && (
              <div className="ip-row">
                <span>
                  <Calendar size={13} /> Taken
                </span>
                <b>{date(photo.taken)}</b>
              </div>
            )}
            <Row k="Software" v={photo.software} />
            <Row k="Artist" v={photo.artist} />
            <Row k="Copyright" v={photo.copyright} />
            {photo.gps && (
              <a
                className="ip-map"
                href={`https://www.openstreetmap.org/?mlat=${photo.gps.lat}&mlon=${photo.gps.lon}#map=15/${photo.gps.lat}/${photo.gps.lon}`}
                target="_blank"
                rel="noreferrer"
              >
                <MapPin size={14} /> {photo.gps.lat.toFixed(5)}, {photo.gps.lon.toFixed(5)}
                <small>Open map</small>
              </a>
            )}
          </section>
        )}
        {platform.showInFolder && src.path && (
          <button className="btn ghost full" onClick={() => platform.showInFolder!(src)}>
            <FolderOpen size={16} /> Show in folder
          </button>
        )}
      </div>
    </aside>
  );
}
