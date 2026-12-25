/* A drawing box as it is shown: one SVG, with the paper's lines and a path for each stroke. A new stroke adds one
   path; the others are not drawn again. Its lower edge can be dragged, never above the lowest stroke. */

import type { NodeViewRendererProps } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import type { EditorView } from '@tiptap/pm/view';
import {
  heightOf,
  leastHeight,
  paperPath,
  STEP,
  strokesOf,
  UNIT,
  WIDE,
  type BoxStroke,
  type Paper,
} from '../../shared/ink/box';
import { pathElements } from '../../shared/ink/draw';

const SVG = 'http://www.w3.org/2000/svg';
export const inkColour = (stroke: BoxStroke): string =>
  `var(--${stroke.tool === 'pen' ? 'pen' : 'hl'}-${/^[a-z]+$/.test(stroke.color) ? stroke.color : 'red'})`;

/** The box with this id, and where it stands. */
export function findBox(doc: PMNode, bid: string): { node: PMNode; pos: number } | null {
  let found: { node: PMNode; pos: number } | null = null;
  doc.descendants((node, pos) => {
    if (node.type.name === 'drawing' && node.attrs.bid === bid) found = { node, pos };
    return !found && !node.isTextblock;
  });
  return found;
}

function size(svg: SVGSVGElement, paper: Paper, height: number): void {
  svg.setAttribute('viewBox', `0 0 ${WIDE} ${height}`);
  const lines = svg.querySelector('.drawing-paper') as SVGPathElement;
  const d = paperPath(paper, height);
  if (lines.getAttribute('d') !== d) lines.setAttribute('d', d);
}

/** Drags the lower edge of a box, from a press on its handle. Nothing is written until the pointer is let go,
    and Escape leaves the box as it was. `hold` is what has the pointer: the handle, or the pen's sheet. */
export function dragEdge(view: EditorView, bid: string, down: PointerEvent, hold: Element): void {
  const box = findBox(view.state.doc, bid);
  const dom = box && (view.nodeDOM(box.pos) as HTMLElement | null);
  const svg = dom?.querySelector<SVGSVGElement>('svg.drawing-ink');
  if (!box || !svg) return;
  const { paper, ink } = box.node.attrs as { paper: Paper; ink: BoxStroke[] };
  const height = heightOf(box.node.attrs.height);
  const scale = WIDE / (svg.getBoundingClientRect().width || 1);
  const least = leastHeight(ink);
  let next = height;
  try {
    hold.setPointerCapture(down.pointerId);
  } catch {
    // A pointer that has gone already.
  }
  const move = (e: Event) => {
    const at = e as PointerEvent;
    if (at.pointerId !== down.pointerId) return;
    next = Math.max(least, Math.round(height + (at.clientY - down.clientY) * scale));
    size(svg, paper, next);
  };
  const end = (save: boolean) => {
    hold.removeEventListener('pointermove', move);
    hold.removeEventListener('pointerup', up);
    hold.removeEventListener('pointercancel', cancel);
    window.removeEventListener('keydown', key, true);
    // Looked for again: the note may have changed meanwhile.
    const now = findBox(view.state.doc, bid);
    if (save && now && next !== now.node.attrs.height)
      view.dispatch(view.state.tr.setNodeMarkup(now.pos, null, { ...now.node.attrs, height: next }));
    else if (svg.isConnected) size(svg, paper, height);
  };
  const up = (e: Event) => (e as PointerEvent).pointerId === down.pointerId && end(true);
  const cancel = (e: Event) => (e as PointerEvent).pointerId === down.pointerId && end(false);
  const key = (k: KeyboardEvent) => {
    if (k.key !== 'Escape') return;
    k.preventDefault();
    k.stopPropagation();
    end(false);
  };
  hold.addEventListener('pointermove', move);
  hold.addEventListener('pointerup', up);
  hold.addEventListener('pointercancel', cancel);
  window.addEventListener('keydown', key, true);
}

export function drawingView({ node: start, editor, view, getPos }: NodeViewRendererProps) {
  let node = start;
  const dom = document.createElement('div');
  dom.className = 'drawing';
  dom.contentEditable = 'false';
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'drawing-ink');
  svg.setAttribute('fill', 'none');
  const lines = svg.appendChild(document.createElementNS(SVG, 'path'));
  lines.setAttribute('class', 'drawing-paper');
  const strokes = svg.appendChild(document.createElementNS(SVG, 'g'));
  const grab = document.createElement('span');
  grab.className = 'drawing-grab';
  dom.append(svg, grab);
  const made = new Map<BoxStroke, SVGPathElement>();

  const draw = () => {
    const { paper, bid } = node.attrs as { paper: Paper; bid: string };
    const [height, ink] = [heightOf(node.attrs.height), strokesOf(node.attrs.ink)];
    dom.dataset.bid = bid;
    dom.toggleAttribute('data-empty', !ink.length);
    size(svg, paper, height);
    const kept = new Set<SVGPathElement>();
    let at = strokes.firstChild;
    for (const stroke of ink) {
      let path = made.get(stroke);
      if (!path || kept.has(path)) {
        [path] = pathElements([stroke], UNIT, STEP) as [SVGPathElement];
        path.style.stroke = inkColour(stroke);
        if (stroke.tool !== 'pen') path.style.opacity = '.55';
        made.set(stroke, path);
      }
      kept.add(path);
      // Only what is not in its place already is touched.
      if (path === at) at = path.nextSibling;
      else strokes.insertBefore(path, at);
    }
    while (strokes.lastChild && !kept.has(strokes.lastChild as SVGPathElement)) strokes.lastChild.remove();
    for (const [stroke, path] of made) if (!path.isConnected && !kept.has(path)) made.delete(stroke);
  };
  draw();

  // Two presses: the pen is on, in this box.
  dom.addEventListener('dblclick', () => {
    if (!editor.options.editable) return;
    view.dom.blur();
    editor.commands.setPen({ on: true });
  });
  grab.addEventListener('pointerdown', (e) => {
    const pos = getPos();
    if (!editor.isEditable || e.button || pos === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    dragEdge(view, String(node.attrs.bid), e, grab);
  });
  return {
    dom,
    update: (next: PMNode) => {
      if (next.type !== node.type) return false;
      node = next;
      draw();
      return true;
    },
    stopEvent: (e: Event) => e.target === grab,
    ignoreMutation: () => true,
  };
}
