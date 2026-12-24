/* Everything that opens above the page: menus, popovers, dialogs. Escape and a click
   outside close only the one on top. The words stay selected while a menu is open. */

import { computePosition, flip, offset, shift, size, type Placement } from '@floating-ui/dom';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

const open: (() => void)[] = [];
window.addEventListener(
  'keydown',
  (e) => {
    const top = open.at(-1);
    if (e.key !== 'Escape' || e.isComposing || !top) return;
    e.preventDefault();
    e.stopPropagation();
    top();
  },
  true,
);

/** While the component is on the screen, Escape calls `close`, unless something opened above it. */
export function useLayer(close: () => void): void {
  const latest = useRef(close);
  useEffect(() => {
    latest.current = close;
  });
  useEffect(() => {
    const mine = () => latest.current();
    open.push(mine);
    return () => {
      open.splice(open.indexOf(mine), 1);
    };
  }, []);
}

export type Anchor = Element | { getBoundingClientRect: () => DOMRect; contextElement?: Element };
export const pointAnchor = (x: number, y: number): Anchor => ({ getBoundingClientRect: () => new DOMRect(x, y, 0, 0) });
/** Where a menu opens: at the pointer for the right button, at the row itself for the menu key or Shift+F10,
    so that a menu opened by a key takes the keys. */
export function menuAt(e: React.MouseEvent): Anchor {
  e.preventDefault();
  e.stopPropagation();
  return e.button === 2 ? pointAnchor(e.clientX, e.clientY) : e.currentTarget;
}

interface PopoverProps {
  at: Anchor;
  onClose: () => void;
  children: ReactNode;
  placement?: Placement;
  keepSelection?: boolean;
  /** Where Escape means something else than a press outside. */
  onEscape?: () => void;
}

export function Popover({
  at,
  onClose,
  children,
  placement = 'bottom-start',
  keepSelection = true,
  onEscape,
}: PopoverProps) {
  const box = useRef<HTMLDivElement>(null);
  useLayer(onEscape ?? onClose);
  useLayoutEffect(() => {
    const el = box.current as HTMLDivElement;
    const limit = size({
      padding: 8,
      apply: ({ availableHeight }) => {
        el.style.setProperty('--room', `${availableHeight}px`);
      },
    });
    const place = () =>
      void computePosition(at, el, {
        placement,
        strategy: 'fixed',
        middleware: [offset(6), flip({ padding: 8 }), shift({ padding: 8 }), limit],
      }).then(({ x, y }) => Object.assign(el.style, { left: `${x}px`, top: `${y}px`, opacity: '1' }));
    place();
    const watch = new ResizeObserver(place);
    watch.observe(el);
    return () => watch.disconnect();
  }, [at, placement]);
  // Opened with the keyboard, the menu takes the focus, and gives it back when it goes.
  useEffect(() => {
    if (!(at instanceof HTMLElement) || !at.matches(':focus-visible')) return undefined;
    const el = box.current as HTMLDivElement;
    const first = ['input', '[role^="menuitem"]:not(:disabled)', 'button'];
    first
      .map((s) => el.querySelector<HTMLElement>(s))
      .find(Boolean)
      ?.focus();
    return () => {
      if (at.isConnected && (el.contains(document.activeElement) || document.activeElement === document.body))
        at.focus();
    };
  }, [at]);
  useEffect(() => {
    const outside = (e: PointerEvent) => {
      const target = e.target as Element;
      // A press on the button that opened this belongs to that button; a press in a layer above belongs to it.
      if (box.current?.contains(target) || (at instanceof Element && at.contains(target)) || target.closest('.layer'))
        return;
      onClose();
    };
    window.addEventListener('pointerdown', outside, true);
    return () => window.removeEventListener('pointerdown', outside, true);
  }, [at, onClose]);
  const arrows = (e: React.KeyboardEvent) => {
    // While a sign is composed the arrows belong to the input method.
    if (e.nativeEvent.isComposing || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return;
    const rows = [
      ...(box.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not(:disabled), [role="option"]') ?? []),
    ];
    const now = rows.indexOf(document.activeElement as HTMLElement);
    rows.at(e.key === 'ArrowDown' ? (now + 1) % rows.length : now <= 0 ? -1 : now - 1)?.focus();
    e.preventDefault();
  };
  return createPortal(
    <div
      ref={box}
      className="layer"
      style={{ position: 'fixed', left: 0, top: 0, opacity: 0 }} // not "hidden": a hidden field cannot take the caret
      onKeyDown={arrows}
      onMouseDown={(e) => {
        if (keepSelection && !(e.target as Element).closest('input, textarea')) e.preventDefault();
      }}
    >
      {children}
    </div>,
    document.body,
  );
}

/** For a button that opens a menu: `anchor` is the button while the menu is open. */
export function useMenu() {
  const [anchor, setAnchor] = useState<Element | null>(null);
  return {
    anchor,
    isOpen: anchor !== null,
    close: () => setAnchor(null),
    toggle: (e: { currentTarget: Element }) => {
      const { currentTarget } = e;
      setAnchor((now) => (now ? null : currentTarget));
    },
  };
}
