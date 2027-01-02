/* The clear sheet that lies over the note while the pen is on, and takes the pointer. */

import type { Node as PMNode } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { meaningOf } from '../../shared/ink/match';
import { MOST_STROKES, UNIT, WIDE } from '../../shared/ink/box';
import { pathOf, WIDTH } from '../../shared/ink/draw';
import type { Point } from '../../shared/ink/points';
import { dragEdge, findBox } from '../plugins/drawingView';
import { addToBox, boxAt, eraseInBox, grabAt, insertBox, newBox } from './boxes';
import { addStroke, eraseAt, hits, penKey, pictureAt, type PenState, type Say } from './penLayer';
import { palm, penSeen, straight, watchPen } from './pointers';
import { wordBoxes } from './words';
import { frameAt } from '../plugins/wideTable';

/** A stroke that begins farther than this many ems from every word gets a box of its own. */
const FAR = 3;

interface Stroke {
  id: number;
  touch: boolean;
  /** Rubbing out: the eraser, or the pen turned round. */
  rub: boolean;
  /** The first change it made as it rubbed, and the note after the last one. */
  rubbed?: { first: Transaction; doc: PMNode };
  /** The box it began in; it stays in it. */
  box: string | null;
  points: Point[];
}

const emOf = (view: EditorView) => parseFloat(getComputedStyle(view.dom).fontSize);
const lookOf = (s: PenState) => {
  const tool = s.tool === 'highlighter' ? ('highlighter' as const) : ('pen' as const);
  return { tool, size: s.size, color: tool === 'pen' ? s.color : s.mark };
};

/** Whether a stroke is to make a box: it began far from every word, and says nothing about any of them. */
function onBlank(view: EditorView, pen: PenState, points: Point[]): boolean {
  const em = emOf(view);
  const ys = points.map((p) => p.y);
  const words = wordBoxes(view, Math.min(...ys) - em * (FAR + 2), Math.max(...ys) + em * (FAR + 2));
  const from = points[0]!;
  const near = words.some(
    (w) => Math.hypot(Math.max(w.left - from.x, 0, from.x - w.right), Math.max(w.top - from.y, 0, from.y - w.bottom)) <= em * FAR, // prettier-ignore
  );
  return !near && !(pen.smart && meaningOf(lookOf(pen).tool, points, words, em));
}

const onContents = (view: EditorView, { x, y }: Point) =>
  [...view.dom.querySelectorAll('.contents')].some((el) => {
    const at = el.getBoundingClientRect();
    return x >= at.left && x <= at.right && y >= at.top && y <= at.bottom;
  });

export function penSheet(view: EditorView, say: Say) {
  const sheet = document.createElement('div');
  sheet.className = 'pen-layer';
  sheet.hidden = true;
  const live = sheet.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'svg'));
  live.setAttribute('fill', 'none');
  live.setAttribute('stroke-linecap', 'round');
  live.setAttribute('stroke-linejoin', 'round');
  const line = live.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'path'));
  view.dom.parentElement!.appendChild(sheet);
  const stopWatching = watchPen();
  let now: Stroke | null = null;
  /** A finger that scrolls: the page up and down, and the frame of a wide table it began on, sideways. */
  let scroll: { id: number; x: number; y: number; frame: HTMLElement | null } | null = null;
  let shift = false;
  const pen = () => penKey.getState(view.state)!;
  const shown = () => (now ? (shift ? straight(now.points) : now.points) : []);

  const paint = () => {
    const points = shown();
    const s = pen();
    const { tool, size } = lookOf(s);
    const at = sheet.getBoundingClientRect();
    const box = now?.box ? view.dom.querySelector(`.drawing[data-bid="${now.box}"] svg`) : null;
    // In a box the line is as thick as it will stay.
    const em = box ? (UNIT * box.getBoundingClientRect().width) / WIDE : emOf(view);
    const mean = points.reduce((sum, p) => sum + p.p, 0) / (points.length || 1);
    line.setAttribute('d', pathOf(points.map((p) => ({ x: p.x - at.left, y: p.y - at.top, p: p.p }))));
    line.setAttribute(
      'stroke-width',
      String(WIDTH[tool][size] * em * (tool === 'highlighter' ? 1 : 0.55 + 0.75 * mean)),
    );
    live.style.stroke = tool === 'pen' ? `var(--pen-${s.color})` : `var(--hl-${s.mark})`;
    live.style.opacity = tool === 'pen' ? '1' : '.6';
  };
  const drop = () => {
    now = null;
    line.setAttribute('d', '');
  };

  const erase = (x: number, y: number) => {
    const box = boxAt(view, x, y);
    const tr = box
      ? eraseInBox(view.state, box.bid, box.rect, (points) => hits(points, x, y))
      : pen().hide
        ? null
        : eraseAt(view, x, y);
    if (!tr) return;
    // All that goes in one press comes back with one undo.
    const before = now?.rubbed?.doc === view.state.doc ? now.rubbed.first : null;
    if (before) tr.setMeta('appendedTransaction', before).setMeta('joined', true);
    view.dispatch(tr);
    if (now) now.rubbed = { first: before ?? tr, doc: view.state.doc };
  };

  /** A box that holds very many strokes: said, with a new one below it. */
  const full = (bid: string) =>
    say(`This drawing box holds ${MOST_STROKES.toLocaleString('en-IN')} strokes`, {
      label: 'New box',
      run: () => {
        const box = findBox(view.state.doc, bid);
        if (box) view.dispatch(insertBox(view.state, box.pos + box.node.nodeSize).scrollIntoView());
      },
    });

  const finish = (stroke: Stroke, points: Point[]) => {
    const s = pen();
    if (stroke.box) {
      const rect = view.dom.querySelector(`.drawing[data-bid="${stroke.box}"] svg`)?.getBoundingClientRect();
      const added = rect && addToBox(view.state, stroke.box, lookOf(s), points, rect);
      if (!added) return;
      view.dispatch(added.tr);
      if (added.strokes >= MOST_STROKES && added.strokes % 50 === 0) full(stroke.box);
      return;
    }
    const picture = pictureAt(view, points[0]!.x, points[0]!.y);
    // Over a contents list a stroke belongs to the nearest word outside it, as over a divider: never a box.
    if (!picture && !onContents(view, points[0]!) && onBlank(view, s, points)) return newBox(view, lookOf(s), points);
    const tr = addStroke(view, s, points, picture);
    if (tr) view.dispatch(tr);
    else newBox(view, lookOf(s), points);
  };

  const down = (e: PointerEvent) => {
    e.preventDefault();
    if (e.pointerType === 'touch' && penSeen()) {
      // A finger scrolls; a palm does nothing.
      if (!palm() && !now && !scroll) {
        scroll = { id: e.pointerId, x: e.clientX, y: e.clientY, frame: frameAt(view, e.clientX, e.clientY) };
        capture(e.pointerId);
      }
      return;
    }
    // The pen comes while something is drawn by touch: that was the palm.
    if (e.pointerType === 'pen' && now?.touch) drop();
    if (e.pointerType === 'pen') scroll = null;
    const turned = e.pointerType === 'pen' && (e.button === 5 || (e.buttons & 32) !== 0);
    if ((e.button !== 0 && !turned) || now) return;
    const s = pen();
    const rub = turned || s.tool === 'eraser';
    const grab = rub ? null : grabAt(view, e.clientX, e.clientY);
    if (grab) return dragEdge(view, grab, e, sheet);
    const box = boxAt(view, e.clientX, e.clientY);
    if (s.hide && !box) {
      // Nothing that cannot be seen is changed, and nothing is drawn that would not be seen.
      say('Pen marks are hidden', { label: 'Show them', run: () => view.dispatch(view.state.tr.setMeta(penKey, { ...pen(), hide: false })) }); // prettier-ignore
      return;
    }
    capture(e.pointerId);
    now = { id: e.pointerId, touch: e.pointerType === 'touch', rub, box: box?.bid ?? null, points: [{ x: e.clientX, y: e.clientY, p: e.pressure || 0.5 }] }; // prettier-ignore
    shift = e.shiftKey;
    if (rub) erase(e.clientX, e.clientY);
    else paint();
  };
  const capture = (id: number) => {
    try {
      sheet.setPointerCapture(id);
    } catch {
      // A pointer that has gone already.
    }
  };
  const move = (e: PointerEvent) => {
    if (scroll?.id === e.pointerId) {
      // A pen that has come meanwhile: the finger was the palm, and the page stands still.
      if (palm()) return void (scroll = null);
      view.dom.closest('.note-scroll')?.scrollBy(0, scroll.y - e.clientY);
      scroll.frame?.scrollBy(scroll.x - e.clientX, 0);
      [scroll.x, scroll.y] = [e.clientX, e.clientY];
      return;
    }
    if (!now) {
      sheet.style.cursor = grabAt(view, e.clientX, e.clientY) ? 'ns-resize' : '';
      return;
    }
    if (e.pointerId !== now.id) return;
    for (const c of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) {
      const last = now.points[now.points.length - 1]!;
      if (Math.hypot(c.clientX - last.x, c.clientY - last.y) >= 1)
        now.points.push({ x: c.clientX, y: c.clientY, p: c.pressure || 0.5 });
    }
    shift = e.shiftKey;
    if (now.rub) erase(e.clientX, e.clientY);
    else paint();
  };
  const up = (e: PointerEvent) => {
    if (scroll?.id === e.pointerId) scroll = null;
    if (e.pointerId !== now?.id) return;
    const stroke = now;
    shift = e.shiftKey;
    const points = shown();
    drop();
    if (stroke.rub || !points.length || e.type === 'pointercancel') return;
    finish(stroke, points);
  };
  /** The sheet lies over the frames of wide tables: a sideways swipe, or Shift and the wheel, is theirs still. */
  const wheel = (e: WheelEvent) => {
    const by = e.shiftKey && !e.deltaX ? e.deltaY : e.deltaX;
    if (!by || (!e.shiftKey && Math.abs(e.deltaY) > Math.abs(by))) return;
    const frame = frameAt(view, e.clientX, e.clientY);
    if (!frame) return;
    e.preventDefault();
    frame.scrollLeft += by;
  };
  sheet.addEventListener('wheel', wheel, { passive: false });
  sheet.addEventListener('pointerdown', down);
  sheet.addEventListener('pointermove', move);
  sheet.addEventListener('pointerup', up);
  sheet.addEventListener('pointercancel', up);
  return {
    update: () => {
      sheet.hidden = !pen().on;
      if (sheet.hidden) {
        drop();
        scroll = null;
      }
    },
    destroy: () => {
      stopWatching();
      sheet.remove();
    },
  };
}
