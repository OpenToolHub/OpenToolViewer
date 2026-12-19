import { useCallback, useEffect, useRef, useState } from 'react';
import { CircleCheck, Download, RefreshCw, Sparkles, TriangleAlert, X } from 'lucide-react';
import { platform, type UpdateStatus } from '../platform';

/** Tracks the desktop app's self-update state. On the web it does nothing. */
export function useUpdates() {
  const updates = platform.updates;
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [manual, setManual] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const manualRef = useRef(false);

  useEffect(() => {
    if (!updates) return;
    return updates.onStatus((s) => {
      // Background checks stay silent unless there is something new.
      if (s.state === 'ready' || s.state === 'available' || manualRef.current) {
        setStatus(s);
        setDismissed(false);
      }
      if (s.state === 'latest' || s.state === 'error' || s.state === 'unsupported' || s.state === 'ready' || s.state === 'available') {
        manualRef.current = false;
        setManual(false);
      }
    });
  }, [updates]);

  const check = useCallback(() => {
    if (!updates) return;
    manualRef.current = true;
    setManual(true);
    setDismissed(false);
    setStatus({ state: 'checking' });
    updates.check();
  }, [updates]);

  return {
    supported: !!updates,
    status: dismissed ? null : status,
    busy: manual,
    check,
    install: () => updates?.install(),
    dismiss: () => setDismissed(true),
  };
}

export function UpdateBanner({ u }: { u: ReturnType<typeof useUpdates> }) {
  const s = u.status;
  // Auto-hide "you're up to date" after a few seconds.
  useEffect(() => {
    if (s?.state !== 'latest' && s?.state !== 'unsupported') return;
    const t = setTimeout(u.dismiss, 5000);
    return () => clearTimeout(t);
  }, [s, u]);
  if (!s) return null;

  let icon = <RefreshCw size={18} className="spin" />;
  let title = 'Checking for updates…';
  let text = '';
  let actions = null;

  if (s.state === 'downloading') {
    icon = <Download size={18} />;
    title = s.version ? `Downloading version ${s.version}` : 'Downloading update';
    text = s.percent === undefined ? 'You can keep using the app' : `${s.percent}% · you can keep using the app`;
  } else if (s.state === 'ready') {
    icon = <Sparkles size={18} />;
    title = s.version ? `Version ${s.version} is ready` : 'A new version is ready';
    text = 'Restart OpenToolViewer to finish updating. Otherwise it updates the next time you close it.';
    actions = (
      <>
        <button className="btn ghost sm" onClick={u.dismiss}>
          Later
        </button>
        <button className="btn primary sm" onClick={u.install}>
          Restart now
        </button>
      </>
    );
  } else if (s.state === 'available') {
    icon = <Sparkles size={18} />;
    title = `Version ${s.version} is available`;
    text = 'Download it from the releases page and install it over this version.';
    actions = (
      <>
        <button className="btn ghost sm" onClick={u.dismiss}>
          Later
        </button>
        <button className="btn primary sm" onClick={u.install}>
          Download
        </button>
      </>
    );
  } else if (s.state === 'latest') {
    icon = <CircleCheck size={18} />;
    title = "You're up to date";
    text = `OpenToolViewer ${s.version} is the latest version.`;
  } else if (s.state === 'unsupported') {
    icon = <CircleCheck size={18} />;
    title = 'Updates are off in development';
    text = 'Install the app from GitHub Releases to get automatic updates.';
  } else if (s.state === 'error') {
    icon = <TriangleAlert size={18} />;
    title = "Couldn't check for updates";
    text = 'Check your internet connection and try again.';
  }

  return (
    <div className={`update-card ${s.state}`} role="status">
      <div className="uc-icon">{icon}</div>
      <div className="uc-body">
        <b>{title}</b>
        {text && <span>{text}</span>}
        {s.state === 'downloading' && s.percent !== undefined && (
          <div className="uc-bar">
            <span style={{ width: `${s.percent ?? 0}%` }} />
          </div>
        )}
        {actions && <div className="uc-actions">{actions}</div>}
      </div>
      {s.state !== 'checking' && (
        <button className="icon-btn sm" onClick={u.dismiss} aria-label="Dismiss">
          <X size={14} />
        </button>
      )}
    </div>
  );
}
