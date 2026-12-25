/* Which pointer is what. Once a real pen was seen, fingers never draw: they scroll. A palm that rests on the
   screen while the pen is near, or just after, does nothing at all. */

import type { Point } from '../../shared/ink/points';

/** How long after the pen was last there a touch still counts as the palm. */
const AFTER = 500;
/** A pen that is near says so all the time. Silent for this long, its leaving was missed. */
const FORGOTTEN = 3000;

let seen = false;
let near = false;
let down = false;
let last = -Infinity;

function hear(e: PointerEvent): void {
  if (e.pointerType !== 'pen') return;
  seen = true;
  last = performance.now();
  if (e.type === 'pointerdown') down = true;
  else if (e.type === 'pointerup' || e.type === 'pointercancel') down = false;
  // "Out" to nowhere: the pen has left the screen's reach.
  near = !(e.type === 'pointerout' && e.relatedTarget === null);
}
const KINDS = ['pointerover', 'pointermove', 'pointerdown', 'pointerup', 'pointercancel', 'pointerout'] as const;

/** Listens to the whole window for the pen. The answer stops it. */
export function watchPen(): () => void {
  for (const kind of KINDS) window.addEventListener(kind, hear, true);
  return () => {
    for (const kind of KINDS) window.removeEventListener(kind, hear, true);
  };
}
export const penSeen = (): boolean => seen;
/** Whether a touch that begins now is a palm. */
export function palm(): boolean {
  const quiet = performance.now() - last;
  return down || (near && quiet < FORGOTTEN) || quiet < AFTER;
}

/** Shift held: a straight line from the first point to the last, level or upright when it nearly is. */
export function straight(points: Point[]): Point[] {
  const from = points[0]!;
  const to = points[points.length - 1]!;
  const dx = Math.abs(to.x - from.x);
  const dy = Math.abs(to.y - from.y);
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
  const end = { ...to };
  if (angle < 8) end.y = from.y;
  else if (angle > 82) end.x = from.x;
  return points.length < 2 ? points : [from, end];
}
