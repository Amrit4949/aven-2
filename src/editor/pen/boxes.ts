/* The pen and the drawing boxes: which box is under the pointer, a stroke put into one or rubbed out of one,
   and where a new one goes. */

import type { Node as PMNode } from '@tiptap/pm/model';
import { TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { shortId } from '../../shared/doc/ids';
import { grown, heightOf, NEW_HEIGHT, readable, STEP, WIDE, type BoxStroke } from '../../shared/ink/box';
import { packPoints, unpackPoints, type Point } from '../../shared/ink/points';
import { findBox } from '../plugins/drawingView';
import { showHere } from '../plugins/folding';
import { cutOff } from '../plugins/wideTable';

/** The box drawn under a point of the window, if one is. */
export function boxAt(view: EditorView, x: number, y: number): { bid: string; rect: DOMRect } | null {
  for (const el of view.dom.querySelectorAll<HTMLElement>('.drawing')) {
    const at = el.getBoundingClientRect();
    if (at.height && x >= at.left && x <= at.right && y >= at.top && y <= at.bottom && !cutOff(el, x))
      return { bid: el.dataset.bid!, rect: el.querySelector('svg')!.getBoundingClientRect() };
  }
  return null;
}

/** The box whose lower edge is under a point, a little room round its handle included. */
export function grabAt(view: EditorView, x: number, y: number): string | null {
  for (const el of view.dom.querySelectorAll<HTMLElement>('.drawing-grab')) {
    const at = el.getBoundingClientRect();
    if (at.width && x >= at.left - 6 && x <= at.right + 6 && y >= at.top - 6 && y <= at.bottom + 6 && !cutOff(el, x))
      return el.closest<HTMLElement>('.drawing')!.dataset.bid!;
  }
  return null;
}

/** Points of the window as a box keeps them. Nothing leaves it at the sides or the top; below, it grows. */
function into(points: Point[], rect: DOMRect, down = 0): Point[] {
  const k = WIDE / rect.width;
  return points.map((p) => ({
    x: Math.min(WIDE, Math.max(0, (p.x - rect.left) * k)),
    y: Math.max(0, (p.y - rect.top) * k + down),
    p: p.p,
  }));
}

type Look = Pick<BoxStroke, 'tool' | 'size' | 'color'>;
const strokeOf = (look: Look, points: Point[]): BoxStroke => ({ ...look, pts: packPoints(points, STEP) });

/** One more stroke in a box. A stroke near its lower edge makes it grow, in the same step of undo. */
export function addToBox(state: EditorState, bid: string, look: Look, points: Point[], rect: DOMRect) {
  const box = findBox(state.doc, bid);
  if (!box) return null;
  const stroke = strokeOf(look, into(points, rect));
  const ink = [...(box.node.attrs.ink as BoxStroke[]), stroke];
  const height = grown(heightOf(box.node.attrs.height), stroke);
  return { tr: state.tr.setNodeMarkup(box.pos, null, { ...box.node.attrs, ink, height }), strokes: ink.length };
}

const unpacked = new WeakMap<BoxStroke, Point[]>();
/** Rubs out the strokes of a box that lie under a point of the window. */
export function eraseInBox(
  state: EditorState,
  bid: string,
  rect: DOMRect,
  hits: (points: Point[]) => boolean,
): Transaction | null {
  const box = findBox(state.doc, bid);
  if (!box) return null;
  const k = rect.width / WIDE;
  const ink = box.node.attrs.ink as BoxStroke[];
  const keep = ink.filter((s) => {
    if (!readable(s)) return true;
    let points = unpacked.get(s);
    if (!points) unpacked.set(s, (points = unpackPoints(s.pts, STEP)));
    return !hits(points.map((p) => ({ x: rect.left + p.x * k, y: rect.top + p.y * k, p: p.p })));
  });
  return keep.length === ink.length ? null : state.tr.setNodeMarkup(box.pos, null, { ...box.node.attrs, ink: keep });
}

/** After which block of the page a box drawn at this height goes: the last that begins above it. */
export function placeAt(view: EditorView, y: number): number {
  const { doc } = view.state;
  let last: { node: PMNode; pos: number } | null = null;
  doc.forEach((node, pos) => {
    const box = (view.nodeDOM(pos) as HTMLElement | null)?.getBoundingClientRect?.();
    if (box?.height && box.top <= y) last = { node, pos };
  });
  if (!last) return 0;
  const { node, pos } = last as { node: PMNode; pos: number };
  // The empty line at the foot of a note stays below the box.
  const foot = pos + node.nodeSize === doc.content.size && node.type.name === 'paragraph' && !node.content.size;
  return foot ? pos : pos + node.nodeSize;
}

/** An empty box put in at `pos`. */
export function insertBox(state: EditorState, pos: number, bid = shortId()): Transaction {
  return state.tr.insert(pos, state.schema.nodes.drawing!.create({ bid }));
}

/** A stroke drawn where there are no words: a box for it, below the block above. One step of undo, and the
    stroke stays where it was drawn, as far as the box lets it. */
export function newBox(view: EditorView, look: Look, points: Point[]): void {
  const pos = placeAt(view, points[0]!.y);
  const bid = shortId();
  const insert = insertBox(view.state, pos, bid);
  view.dispatch(insert);
  const box = findBox(view.state.doc, bid);
  if (!box) return;
  // Under a folded heading it would not be seen.
  showHere(view, box.pos);
  const svg = (view.nodeDOM(box.pos) as HTMLElement).querySelector('svg')!;
  const rect = svg.getBoundingClientRect();
  const k = WIDE / rect.width;
  const top = Math.min(...points.map((p) => (p.y - rect.top) * k));
  // Drawn beside a block, the stroke would lie above the box: it is moved down into it.
  const stroke = strokeOf(look, into(points, rect, Math.max(0, 30 - top)));
  const height = grown(NEW_HEIGHT, stroke);
  const tr = view.state.tr.setNodeMarkup(box.pos, null, { ...box.node.attrs, ink: [stroke], height });
  view.dispatch(tr.setMeta('appendedTransaction', insert).setMeta('joined', true));
}

/** Where Insert, Drawing puts a box: after the line the caret is in, or before it if it is empty. */
export function placeForBox(state: EditorState): number {
  const { selection, doc, schema } = state;
  const drawing = schema.nodes.drawing!;
  const fits = (pos: number) => {
    const $pos = doc.resolve(pos);
    return $pos.parent.canReplaceWith($pos.index(), $pos.index(), drawing);
  };
  const { $from } = selection;
  let pos = selection.to;
  if ($from.parent.isTextblock) {
    // Never into the visible line of a hidden answer, nor under it: after the whole answer.
    const depth = $from.parent.type.name === 'detailsSummary' ? $from.depth - 1 : $from.depth;
    pos = $from.after(depth);
    if (!$from.parent.content.size && $from.parent.type.name === 'paragraph' && fits($from.before()))
      return $from.before();
  }
  while (pos < doc.content.size && !fits(pos)) pos = doc.resolve(pos).after();
  return Math.min(pos, doc.content.size);
}

/** A block that is taken as a whole, and that no key writes over: a drawing box or a contents list. */
export const isBox = (node: PMNode): boolean => node.type.name === 'drawing' || node.type.name === 'contents';

/** With a box chosen, what comes next goes after it, never over it: the change that puts the caret there,
    or null if no box is chosen. */
export function stepPastBox(state: EditorState): Transaction | null {
  const node = (state.selection as { node?: PMNode }).node;
  if (!node || !isBox(node)) return null;
  const after = state.selection.to;
  const next = state.doc.nodeAt(after);
  const tr = state.tr;
  if (next?.type.name !== 'paragraph' || next.content.size) tr.insert(after, state.schema.nodes.paragraph!.create());
  return tr.setSelection(TextSelection.create(tr.doc, after + 1));
}
