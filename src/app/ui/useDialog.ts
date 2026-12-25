/* What every dialog does for the keyboard: it takes the focus when it opens, keeps Tab inside,
   and gives the focus back to what had it before. `gone` says that one went somewhere else from the dialog:
   then the focus does not go back. */

import { useEffect, useRef } from 'react';

const REACHABLE = 'button, input, textarea, select, a[href], [tabindex]';

export function useDialog<T extends HTMLElement = HTMLElement>(gone?: () => boolean) {
  const box = useRef<T>(null);
  const left = useRef(gone);
  useEffect(() => {
    left.current = gone;
  });
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const el = box.current as T;
    const items = () =>
      [...el.querySelectorAll<HTMLElement>(REACHABLE)].filter(
        (e) => !e.matches(':disabled') && e.tabIndex >= 0 && e.getClientRects().length > 0,
      );
    (el.querySelector<HTMLElement>('[data-first]') ?? items()[0])?.focus();
    const tab = (e: KeyboardEvent) => {
      // While a sign is composed Tab belongs to the input method.
      if (e.key !== 'Tab' || e.isComposing) return;
      const all = items();
      const at = all.indexOf(document.activeElement as HTMLElement);
      const next = e.shiftKey ? (at <= 0 ? all.length - 1 : at - 1) : at < 0 || at === all.length - 1 ? 0 : at + 1;
      e.preventDefault();
      all[next]?.focus();
    };
    el.addEventListener('keydown', tab);
    return () => {
      el.removeEventListener('keydown', tab);
      if (before?.isConnected && !left.current?.()) before.focus();
    };
  }, []);
  return box;
}
