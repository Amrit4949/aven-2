/* Drawing on the page. While the pen is on, a clear sheet lies over the note and
   takes the pointer. When a stroke ends it is read (see match.ts):
     a line under words -> underline, through them -> strike, highlighter -> highlight,
     a loop -> ring, anything on a picture -> kept on that picture,
     all else -> kept as drawn, on the nearest word.
   One stroke is one undo step. */

import { Extension, getMarkRange } from '@tiptap/core';
import type { Mark, Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, type Transaction } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { anchorFor, meaningOf, type WordBox } from '../../shared/ink/match';
import { packPoints, unpackPoints, type Point } from '../../shared/ink/points';
import type { Stroke } from '../../shared/ink/draw';
import { shortId } from '../../shared/doc/ids';
import { wordBoxes } from './words';
import { cutOff } from '../plugins/wideTable';
import { penSheet } from './sheet';

export interface PenState {
  on: boolean;
  tool: 'pen' | 'highlighter' | 'eraser';
  color: string;
  mark: string;
  size: 1 | 2 | 3;
  smart: boolean;
  /** "Hide pen marks", for this visit of the note: nothing of it is kept, and nothing is changed. */
  hide: boolean;
}
export const penKey = new PluginKey<PenState>('pen');
const START: PenState = { on: false, tool: 'pen', color: 'red', mark: 'yellow', size: 1, smart: true, hide: false };
const ERASER = 7;

const sizeOf = (view: EditorView, w: WordBox) =>
  parseFloat(getComputedStyle(view.domAtPos(w.from + 1).node.parentElement ?? view.dom).fontSize);

/** Adds one stroke (window px) to the note. Returns null when there is nothing to hold it. */
export function addStroke(
  view: EditorView,
  pen: PenState,
  points: Point[],
  pic: { pos: number; box: DOMRect } | null,
): Transaction | null {
  const { state } = view;
  const { schema, tr } = state;
  const tool = pen.tool === 'highlighter' ? 'highlighter' : 'pen';
  if (pic) {
    const node = state.doc.nodeAt(pic.pos);
    if (!node) return null;
    const k = 1000 / pic.box.width;
    const stroke = {
      tool,
      size: pen.size,
      color: tool === 'pen' ? pen.color : pen.mark,
      pts: packPoints(
        points.map((p) => ({ x: (p.x - pic.box.left) * k, y: (p.y - pic.box.top) * k, p: p.p })),
        10,
      ),
    };
    return tr.setNodeMarkup(
      pic.pos,
      null,
      { ...node.attrs, ink: [...((node.attrs.ink as unknown[]) ?? []), stroke] },
      node.marks,
    );
  }
  const ys = points.map((p) => p.y);
  let words = wordBoxes(view, Math.min(...ys) - 400, Math.max(...ys) + 400);
  if (!words.length) words = wordBoxes(view);
  const anchor = anchorFor(points, words);
  if (!anchor) return null;
  const em = sizeOf(view, anchor);
  const meaning = pen.smart ? meaningOf(tool, points, words, em) : null;
  if (meaning) {
    const color = meaning.kind === 'highlight' ? pen.mark : pen.color;
    return tr.addMark(
      meaning.from,
      meaning.to,
      schema.marks[meaning.kind]!.create(meaning.kind === 'strike' ? {} : { color }),
    );
  }
  const color = tool === 'pen' ? pen.color : pen.mark;
  const stroke: Stroke = {
    tool,
    size: pen.size,
    pts: packPoints(
      points.map((p) => ({ x: (p.x - anchor.left) / em, y: (p.y - anchor.top) / em, p: p.p })),
      100,
    ),
  };
  // A second stroke at the same word, in the same colour, joins the first (a tick, then a dot).
  const same = state.doc
    .resolve(anchor.from + 1)
    .marks()
    .find((m) => m.type.name === 'ink' && m.attrs.color === color && (m.attrs.strokes as Stroke[])[0]?.tool === tool);
  if (same) tr.removeMark(anchor.from, anchor.to, same);
  return tr.addMark(
    anchor.from,
    anchor.to,
    schema.marks.ink!.create({
      id: (same?.attrs.id as string) ?? shortId(),
      color,
      strokes: [...((same?.attrs.strokes as Stroke[]) ?? []), stroke],
    }),
  );
}

/** Rubs out what lies under one point: a drawn stroke, or an underline, highlight, ring or strike as a whole. */
export function eraseAt(view: EditorView, x: number, y: number): Transaction | null {
  const { state } = view;
  const { tr, schema } = state;
  for (const el of view.dom.querySelectorAll<HTMLElement>('.ink')) {
    const r = el.getClientRects()[0];
    // Nothing is rubbed out where a table's frame hides it.
    if (!r || cutOff(el, x)) continue;
    const em = parseFloat(getComputedStyle(el).fontSize);
    const pos = view.posAtDOM(el, 0);
    const mark = state.doc
      .resolve(pos + 1)
      .marks()
      .find((m) => m.type.name === 'ink' && m.attrs.id === el.dataset.pen);
    if (!mark) continue;
    const strokes = mark.attrs.strokes as Stroke[];
    const keep = strokes.filter(
      (s) =>
        !hits(
          unpackPoints(s.pts, 100).map((p) => ({ ...p, x: r.left + p.x * em, y: r.top + p.y * em })),
          x,
          y,
        ),
    );
    if (keep.length === strokes.length) continue;
    const range = getMarkRange(state.doc.resolve(pos + 1), schema.marks.ink!, { id: mark.attrs.id }) ?? {
      from: pos,
      to: pos + 1,
    };
    tr.removeMark(range.from, range.to, mark);
    return keep.length ? tr.addMark(range.from, range.to, mark.type.create({ ...mark.attrs, strokes: keep })) : tr;
  }
  const pic = pictureAt(view, x, y);
  if (pic) {
    const node = state.doc.nodeAt(pic.pos) as PMNode;
    const k = pic.box.width / 1000;
    const all = (node.attrs.ink as Stroke[] | null) ?? [];
    const keep = all.filter(
      (s) =>
        !hits(
          unpackPoints(s.pts, 10).map((p) => ({ ...p, x: pic.box.left + p.x * k, y: pic.box.top + p.y * k })),
          x,
          y,
        ),
    );
    return keep.length === all.length
      ? null
      : tr.setNodeMarkup(pic.pos, null, { ...node.attrs, ink: keep.length ? keep : null }, node.marks);
  }
  const word = wordBoxes(view, y - 40, y + 40).find(
    (w) => x > w.left - 3 && x < w.right + 3 && y > w.top - 4 && y < w.bottom + 6,
  );
  if (!word) return null;
  const $p = state.doc.resolve(word.from + 1);
  const mark: Mark | undefined = $p
    .marks()
    .find(
      (m) => ['ring', 'highlight', 'strike'].includes(m.type.name) || (m.type.name === 'underline' && m.attrs.color),
    );
  const range = mark && getMarkRange($p, mark.type, mark.attrs);
  return range ? tr.removeMark(range.from, range.to, mark) : null;
}

export function hits(pts: Point[], x: number, y: number): boolean {
  return pts.some((p, i) => {
    const q = pts[i + 1] ?? p;
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, ((x - p.x) * dx + (y - p.y) * dy) / len)) : 0;
    return Math.hypot(p.x + t * dx - x, p.y + t * dy - y) <= ERASER;
  });
}

export function pictureAt(view: EditorView, x: number, y: number): { pos: number; box: DOMRect } | null {
  for (const el of view.dom.querySelectorAll<HTMLElement>('.pic:not(.is-missing)')) {
    // The picture itself, not the caption under it.
    const box = (el.querySelector('.pic-frame') ?? el).getBoundingClientRect();
    if (x >= box.left && x <= box.right && y >= box.top && y <= box.bottom && !cutOff(el, x))
      return { pos: view.posAtDOM(el, 0), box };
  }
  return null;
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    pen: { setPen: (next: Partial<PenState>) => ReturnType };
  }
}

export type Say = (text: string, action?: { label: string; run: () => void }) => void;

export const Pen = Extension.create<{ say: Say | null }>({
  name: 'pen',
  addOptions: () => ({ say: null }),
  addCommands() {
    return {
      setPen:
        (next) =>
        ({ tr, dispatch, state }) => {
          if (dispatch) tr.setMeta(penKey, { ...penKey.getState(state)!, ...next });
          return true;
        },
    };
  },
  addProseMirrorPlugins() {
    const { options } = this;
    return [
      new Plugin<PenState>({
        key: penKey,
        state: { init: () => START, apply: (tr, old) => (tr.getMeta(penKey) as PenState | undefined) ?? old },
        props: {
          editable: (s) => (penKey.getState(s)?.on ? false : undefined) as boolean,
          attributes: (s): Record<string, string> => {
            const pen = penKey.getState(s)!;
            return { class: [pen.on && 'pen-on', pen.hide && 'marks-hidden'].filter(Boolean).join(' ') };
          },
        },
        view: (view) => penSheet(view, (text, action) => options.say?.(text, action)),
      }),
    ];
  },
});
