import { useEffect, useRef } from 'react';

/** Open dialogs, innermost last: only the top one keeps the focus. */
const open: HTMLElement[] = [];

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

/**
 * Makes an element behave as a modal dialog for keyboard and screen reader
 * users: focus moves into it when it opens, Tab and Shift+Tab stay inside it,
 * and focus goes back where it was when it closes. Put the returned ref on
 * the element with role="dialog".
 */
export function useDialog<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    open.push(el);
    const focusable = () =>
      Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((f) => !f.hasAttribute('disabled') && f.getClientRects().length > 0);
    // An autoFocus field inside has already taken the focus.
    if (!el.contains(document.activeElement)) (focusable()[0] ?? el).focus({ preventScroll: true });

    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Tab' || open[open.length - 1] !== el) return;
      const items = focusable();
      if (!items.length) return e.preventDefault();
      const first = items[0];
      const last = items[items.length - 1];
      const inside = el.contains(document.activeElement);
      if (e.shiftKey && (!inside || document.activeElement === first)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (!inside || document.activeElement === last)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('keydown', key, true);
      open.splice(open.indexOf(el), 1);
      if (before?.isConnected) before.focus({ preventScroll: true });
    };
  }, []);
  return ref;
}
