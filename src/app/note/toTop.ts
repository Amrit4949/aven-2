/* Brings a place of the open note to the top of its pane, just under what stands over it there, and holds it there
   for a moment while what is above still takes its size (pictures that come in, a link that learns its heading).
   Where the note ends too soon for that, room is made under it. That room is only on the screen: an empty element
   below the page, never part of the note, its print, its copy or its Drive copy. */

/** Between the bars and the top of what was brought there. */
const GAP = 2;
/** So long the place is held while the page still changes; a move of the person ends it at once. */
const HOLD = 2500;
const TOUCHES = ['wheel', 'pointerdown', 'keydown', 'touchstart'] as const;

const roomOf = (pane: HTMLElement) => pane.querySelector<HTMLElement>(':scope > .arrive-room');
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** As much room as it takes to scroll to `top`, and no more. */
function makeRoom(pane: HTMLElement, top: number): void {
  const room = roomOf(pane);
  if (!room) return;
  const short = top + pane.clientHeight - (pane.scrollHeight - room.offsetHeight);
  room.style.height = short > 0 ? `${Math.ceil(short)}px` : '';
}

const watched = new WeakSet<HTMLElement>();
const holding = new WeakMap<HTMLElement, () => void>();

/** As the person scrolls back up, the room they have left behind goes. */
function watch(pane: HTMLElement): void {
  if (watched.has(pane)) return;
  watched.add(pane);
  pane.addEventListener('scroll', () => {
    const room = roomOf(pane);
    if (!room?.style.height || holding.has(pane)) return;
    const have = room.offsetHeight;
    const need = Math.max(0, Math.ceil(pane.scrollTop + pane.clientHeight - (pane.scrollHeight - have)));
    if (need < have) room.style.height = need ? `${need}px` : '';
  });
}

/** Another note, or this one anew: no room, and nothing held. */
export function noRoom(pane: HTMLElement): void {
  holding.get(pane)?.();
  const room = roomOf(pane);
  if (room) room.style.height = '';
}

/** Scrolls the pane to `where` (its scrollTop, read anew as the page changes; null: not there any more). */
export function bring(pane: HTMLElement, where: () => number | null, smooth: boolean): void {
  holding.get(pane)?.();
  watch(pane);
  let sought: number | null = null;
  let moving = false;
  const go = (how: ScrollBehavior) => {
    const top = where();
    if (top === null) return;
    const to = Math.max(0, Math.round(top));
    makeRoom(pane, to);
    if (to === sought && (moving || Math.abs(pane.scrollTop - to) < 1)) return;
    sought = to;
    moving = how === 'smooth' && Math.abs(pane.scrollTop - to) >= 1;
    pane.scrollTo({ top: to, behavior: how });
  };
  const again = () => go(moving ? 'smooth' : 'auto');
  const arrived = () => {
    moving = false;
    go('auto');
  };
  const sizes = new ResizeObserver(again);
  for (const child of pane.children) if (!child.classList.contains('arrive-room')) sizes.observe(child);
  const end = () => {
    holding.delete(pane);
    sizes.disconnect();
    clearTimeout(late);
    pane.removeEventListener('scrollend', arrived);
    for (const name of TOUCHES) window.removeEventListener(name, touched, true);
  };
  const touched = () => {
    // A move of one's own stops a scroll that is still under way.
    if (moving) pane.scrollTo({ top: pane.scrollTop, behavior: 'auto' });
    end();
  };
  const late = setTimeout(() => {
    moving = false;
    go('auto');
    end();
  }, HOLD);
  holding.set(pane, end);
  pane.addEventListener('scrollend', arrived);
  for (const name of TOUCHES) window.addEventListener(name, touched, true);
  go(smooth && !calm() ? 'smooth' : 'auto');
}

/** The top of `el` to the top of the pane, under a bar that stays there. */
export function toTop(pane: HTMLElement, el: () => Element | null): void {
  bring(
    pane,
    () => {
      const found = el();
      if (!found) return null;
      const bar = pane.querySelector<HTMLElement>(':scope > .web-bar')?.offsetHeight ?? 0;
      return found.getBoundingClientRect().top - pane.getBoundingClientRect().top + pane.scrollTop - bar - GAP;
    },
    true,
  );
}
