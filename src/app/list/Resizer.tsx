/* The right edge of the list: drag it, or give it the focus and press the arrows. Two presses set it back. */

import { useApp } from '../state/app';

export const WIDTH = { least: 280, usual: 320, most: 400 };
const within = (w: number) => Math.min(WIDTH.most, Math.max(WIDTH.least, Math.round(w)));

export function Resizer() {
  const width = useApp((s) => s.look.listWidth);
  const setLook = useApp((s) => s.setLook);
  const set = (w: number) => setLook({ listWidth: within(w) });
  const drag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const el = e.currentTarget;
    const from = e.clientX;
    let now = width;
    el.setPointerCapture(e.pointerId);
    // While it is dragged only the width changes; it is remembered once it is let go.
    const move = (to: PointerEvent) => {
      now = within(width + to.clientX - from);
      document.documentElement.style.setProperty('--list-width', `${now}px`);
    };
    const let_go = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('lostpointercapture', let_go);
      if (now !== width) set(now);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('lostpointercapture', let_go);
  };
  return (
    <div
      className="list-edge"
      role="separator"
      aria-orientation="vertical"
      aria-label="Width of the list"
      aria-valuemin={WIDTH.least}
      aria-valuemax={WIDTH.most}
      aria-valuenow={width}
      tabIndex={0}
      onPointerDown={drag}
      onDoubleClick={() => set(WIDTH.usual)}
      onKeyDown={(e) => {
        const to =
          e.key === 'ArrowLeft'
            ? width - 10
            : e.key === 'ArrowRight'
              ? width + 10
              : e.key === 'Home'
                ? WIDTH.least
                : e.key === 'End'
                  ? WIDTH.most
                  : null;
        if (to === null || e.altKey) return;
        e.preventDefault();
        set(to);
      }}
    />
  );
}
