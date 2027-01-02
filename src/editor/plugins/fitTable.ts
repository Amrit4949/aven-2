/* A table fits the page, unless its owner made it wider (wideTable.ts).

   Column widths are kept as weights and drawn as percentages of the table, and the
   table's own width as a percentage of the page. So the words wrap inside their cells
   and the table never runs off the page, whatever the window size, the page width or
   the text size. Dragging a border gives width to one column and takes it from its
   neighbour; dragging the right edge narrows the table, and dragging it past the page's
   edge makes it wider than the page.

   The "+" buttons and grips live beside the table, outside the editable text, so the
   caret, the search and a copy never see them. */

import { Table } from '@tiptap/extension-table';
import type { Node as PMNode } from '@tiptap/pm/model';
import type { EditorView, NodeView, ViewMutationRecord } from '@tiptap/pm/view';
import { CellSelection, TableMap } from '@tiptap/pm/tables';
import { closeHistory } from '@tiptap/pm/history';
import { TextSelection, type Transaction } from '@tiptap/pm/state';
import { insertAt } from '../commands/table';
import { caretInFrame, isWide, MOST_SHARE, TableFrame } from './wideTable';

const MIN = 48;
const NEAR = 6;

/** The weight of each column; null where none was ever set. */
export function columnWeights(table: PMNode): (number | null)[] {
  const map = TableMap.get(table);
  return Array.from({ length: map.width }, (_, col) => {
    for (let row = 0; row < map.height; row += 1) {
      const pos = map.map[row * map.width + col] as number;
      const cell = table.nodeAt(pos);
      const widths = cell?.attrs.colwidth as number[] | null;
      const w = widths?.[col - map.colCount(pos)];
      if (w) return w;
    }
    return null;
  });
}

/** Percentages that add up to 100. A column with no weight yet gets the average of the others. */
export function percentsOf(table: PMNode): number[] {
  const weights = columnWeights(table);
  const known = weights.filter((w): w is number => w !== null);
  const average = known.length ? known.reduce((a, b) => a + b, 0) / known.length : 1;
  const all = weights.map((w) => w ?? average);
  const total = all.reduce((a, b) => a + b, 0);
  return all.map((w) => (w / total) * 100);
}

/** The share of the page a table of these px takes: null for the whole page; above 100 for a wider one. */
export function shareOf(total: number, page: number): number | null {
  const share = (total / page) * 100;
  // A little past the edge, by a hand that is not quite still, is the whole page.
  if (share >= 99.5 && share < 102) return null;
  return Math.round(Math.min(share, MOST_SHARE) * 10) / 10;
}

/** Writes the column weights into the cells and the table's share of the page, as one step for undo. `wide`: whether
    it may be wider than the page; left out, that stays as it is. */
export function setColumnWidths(
  tr: Transaction,
  tablePos: number,
  widths: number[],
  share: number | null,
  wide?: boolean,
): Transaction {
  const table = tr.doc.nodeAt(tablePos);
  if (!table) return tr;
  const now = wide ?? table.attrs.wide === true;
  if (share !== table.attrs.width || now !== (table.attrs.wide === true))
    tr.setNodeMarkup(tablePos, null, { ...table.attrs, width: share, wide: now || undefined });
  const map = TableMap.get(table);
  for (const pos of new Set(map.map)) {
    const cell = table.nodeAt(pos) as PMNode;
    const first = map.colCount(pos);
    const colwidth = Array.from({ length: cell.attrs.colspan as number }, (_, k) =>
      Math.round(widths[first + k] ?? MIN),
    );
    if (JSON.stringify(colwidth) !== JSON.stringify(cell.attrs.colwidth)) {
      tr.setNodeMarkup(tablePos + 1 + pos, null, { ...cell.attrs, colwidth });
    }
  }
  return tr;
}

export interface TableMenuRequest {
  /** The menu of a row or a column, as the grips open it, or only the colours, for the chosen cells. */
  kind: 'row' | 'column' | 'cell';
  x: number;
  y: number;
  /** Asked for with the keys: the first row takes them, and they go back to the words. */
  byKey?: boolean;
}

export class FitTableView implements NodeView {
  dom: HTMLElement;
  contentDOM: HTMLElement;
  private table: HTMLTableElement;
  private frame: TableFrame;
  private cols: HTMLElement;
  private tools: HTMLElement;
  private line: HTMLElement;
  private plusCol: HTMLButtonElement;
  private plusRow: HTMLButtonElement;
  private gripCol: HTMLButtonElement;
  private gripRow: HTMLButtonElement;
  private hover = { col: 0, row: 0, edgeCol: 0, edgeRow: 0 };
  private drag: { index: number; startX: number; widths: number[]; now: number[] } | null = null;

  constructor(
    private node: PMNode,
    private view: EditorView,
    private getPos: () => number | undefined,
  ) {
    const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, label = '') => {
      const e = document.createElement(tag);
      e.className = cls;
      if (label) {
        e.setAttribute('aria-label', label);
        e.title = label;
      }
      if (e instanceof HTMLButtonElement) {
        e.type = 'button';
        e.tabIndex = -1;
      }
      return e;
    };
    this.dom = el('div', 'table-box');
    this.table = el('table', '');
    this.frame = new TableFrame(this.dom, this.table, () => this.onLeave());
    this.dom.appendChild(this.frame.el);
    this.dom.addEventListener('press-past', (e) => this.pressPast((e as CustomEvent<MouseEvent>).detail));
    this.cols = this.table.appendChild(document.createElement('colgroup'));
    this.contentDOM = this.table.appendChild(document.createElement('tbody'));
    this.tools = this.dom.appendChild(el('div', 'table-tools'));
    this.tools.contentEditable = 'false';
    this.line = this.tools.appendChild(el('div', 'table-line'));
    this.plusCol = this.tools.appendChild(el('button', 'table-plus table-plus-col', 'Insert column here'));
    this.plusRow = this.tools.appendChild(el('button', 'table-plus table-plus-row', 'Insert row here'));
    this.gripCol = this.tools.appendChild(el('button', 'table-grip table-grip-col', 'Column options'));
    this.gripRow = this.tools.appendChild(el('button', 'table-grip table-grip-row', 'Row options'));
    this.draw();

    if (view.editable) {
      this.dom.addEventListener('pointermove', this.onMove);
      this.dom.addEventListener('pointerleave', this.onLeave);
      this.line.addEventListener('pointerdown', this.onGrab);
      this.plusCol.addEventListener('click', () => this.insert('column'));
      this.plusRow.addEventListener('click', () => this.insert('row'));
      this.gripCol.addEventListener('click', () => this.select('column'));
      this.gripRow.addEventListener('click', () => this.select('row'));
    }
  }

  private get pos(): number {
    return this.getPos() ?? 0;
  }

  /** The words that lie under a press on the frame's margin get the caret. */
  private pressPast({ clientX: left, clientY: top }: MouseEvent): void {
    this.dom.style.visibility = 'hidden';
    const pos = this.view.posAtCoords({ left, top })?.pos;
    this.dom.style.visibility = '';
    if (pos === undefined) return;
    this.view.focus();
    this.view.dispatch(this.view.state.tr.setSelection(TextSelection.near(this.view.state.doc.resolve(pos))));
  }

  /** Draws the saved widths, or the ones being dragged. */
  private draw(widths?: number[], page = 0): void {
    const total = widths?.reduce((a, b) => a + b, 0) ?? 0;
    const percents = widths ? widths.map((w) => (w / total) * 100) : percentsOf(this.node);
    const share = widths ? (total / page) * 100 : (this.node.attrs.width as number | null);
    while (this.cols.childElementCount > percents.length) this.cols.lastElementChild!.remove();
    while (this.cols.childElementCount < percents.length) this.cols.appendChild(document.createElement('col'));
    percents.forEach((p, i) => {
      (this.cols.children[i] as HTMLElement).style.width = `${p.toFixed(3)}%`;
    });
    const wide = widths ? share !== null && share > 100 : isWide(this.node);
    const least = `${percents.length * MIN * 1.5}px`;
    // In a very narrow pane a narrow table may use the whole pane, so its words stay readable.
    this.table.style.width = wide
      ? `max(${share!.toFixed(2)}%, ${least})`
      : share === null || share >= 99.5
        ? '100%'
        : `max(${share.toFixed(2)}%, min(100%, ${least}))`;
    this.frame.set(wide);
  }

  /** The left edge of every column and the right edge of the last, from the page itself. */
  private edges(): { xs: number[]; ys: number[] } {
    const box = this.table.getBoundingClientRect();
    const map = TableMap.get(this.node);
    const total = [...this.cols.children].map((c) => parseFloat((c as HTMLElement).style.width));
    const xs = [box.left];
    for (const p of total) xs.push((xs[xs.length - 1] as number) + (box.width * p) / 100);
    const rows = [...this.contentDOM.children].slice(0, map.height).map((r) => r.getBoundingClientRect());
    return { xs, ys: [...rows.map((r) => r.top), rows[rows.length - 1]?.bottom ?? box.bottom] };
  }

  private onMove = (e: PointerEvent): void => {
    if (this.drag || (e.target as HTMLElement).closest?.('.table-tools button')) return;
    const { xs, ys } = this.edges();
    const home = this.dom.getBoundingClientRect();
    const near = (all: number[], v: number) =>
      all.reduce((best, x, i) => (Math.abs(x - v) < Math.abs((all[best] as number) - v) ? i : best), 0);
    const inside = (all: number[], v: number) =>
      Math.max(0, Math.min(all.length - 2, all.findIndex((x, i) => i > 0 && v < x) - 1));
    const at = {
      edgeCol: near(xs, e.clientX),
      edgeRow: near(ys, e.clientY),
      col: inside(xs, e.clientX),
      row: inside(ys, e.clientY),
    };
    this.hover = at;
    const x = (n: number) => `${n - home.left}px`;
    const y = (n: number) => `${n - home.top}px`;
    const top = ys[0] as number;
    const bottom = ys[ys.length - 1] as number;
    // Of a table scrolled in its frame, what is in sight: the grips and "+" stand there, wherever it is scrolled to.
    const wide = this.dom.classList.contains('wide');
    const seen = wide ? this.frame.el.getBoundingClientRect() : null;
    const from = seen ? Math.max(xs[0] as number, seen.left) : (xs[0] as number);
    const to = seen ? seen.right : Infinity;
    const edgeX = xs[at.edgeCol] as number;
    const edgeY = ys[at.edgeRow] as number;
    const inSight = !seen || (edgeX >= seen.left - 1 && edgeX <= seen.right + 1);
    Object.assign(this.line.style, { left: x(edgeX), top: y(top), height: `${bottom - top}px` });
    this.line.classList.toggle(
      'on',
      inSight && at.edgeCol > 0 && Math.abs(e.clientX - edgeX) <= NEAR && e.clientY >= top && e.clientY <= bottom,
    );
    Object.assign(this.plusCol.style, { left: x(edgeX), top: y(top) });
    this.plusCol.classList.toggle('on', inSight && Math.abs(e.clientX - edgeX) <= 14 && e.clientY < top + 18);
    Object.assign(this.plusRow.style, { left: x(from), top: y(edgeY) });
    this.plusRow.classList.toggle('on', Math.abs(e.clientY - edgeY) <= 10 && e.clientX < from + 18);
    // The middle of the part of the column that is in sight.
    const midX = (Math.max(xs[at.col] as number, from) + Math.min(xs[at.col + 1] as number, to)) / 2;
    const midY = ((ys[at.row] as number) + (ys[at.row + 1] as number)) / 2;
    Object.assign(this.gripCol.style, { left: x(midX), top: y(top) });
    Object.assign(this.gripRow.style, { left: x(from), top: y(midY) });
    this.gripCol.classList.toggle('on', !this.plusCol.classList.contains('on'));
    this.gripRow.classList.toggle('on', !this.plusRow.classList.contains('on'));
  };

  private onLeave = (): void => {
    if (!this.drag) this.tools.querySelectorAll('.on').forEach((n) => n.classList.remove('on'));
  };

  private onGrab = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const { xs } = this.edges();
    const widths = xs.slice(1).map((x, i) => x - (xs[i] as number));
    this.drag = { index: this.hover.edgeCol - 1, startX: e.clientX, widths, now: widths };
    this.line.setPointerCapture(e.pointerId);
    this.line.addEventListener('pointermove', this.onDrag);
    this.line.addEventListener('pointerup', this.onDrop, { once: true });
    window.addEventListener('keydown', this.onKey, true);
  };

  private onDrag = (e: PointerEvent): void => {
    const d = this.drag;
    if (!d) return;
    const page = this.dom.clientWidth;
    const next = [...d.widths];
    const by = e.clientX - d.startX;
    const own = d.widths[d.index] as number;
    const beside = d.widths[d.index + 1];
    if (beside === undefined) {
      const others = d.widths.reduce((a, b) => a + b, 0) - own;
      next[d.index] = Math.max(MIN, Math.min(own + by, (page * MOST_SHARE) / 100 - others));
    } else {
      const moved = Math.max(MIN - own, Math.min(by, beside - MIN));
      next[d.index] = own + moved;
      next[d.index + 1] = beside - moved;
    }
    d.now = next;
    this.draw(next, page);
    const home = this.dom.getBoundingClientRect();
    const upTo = next.slice(0, d.index + 1).reduce((a, b) => a + b, 0);
    // The edge that is dragged stays in sight while the table grows past the page.
    const edge = this.table.getBoundingClientRect().left + upTo;
    const seen = this.frame.el.getBoundingClientRect();
    if (beside === undefined && edge > seen.right - NEAR) this.frame.el.scrollLeft += edge - seen.right + NEAR;
    this.line.style.left = `${this.table.getBoundingClientRect().left - home.left + upTo}px`;
  };

  private stop(): void {
    this.line.removeEventListener('pointermove', this.onDrag);
    window.removeEventListener('keydown', this.onKey, true);
    this.drag = null;
    this.onLeave();
  }

  private onDrop = (): void => {
    const d = this.drag;
    if (!d) return;
    const changed = d.now.some((w, i) => Math.round(w) !== Math.round(d.widths[i] as number));
    this.stop();
    if (!changed) return;
    const share = shareOf(
      d.now.reduce((a, b) => a + b, 0),
      this.dom.clientWidth,
    );
    const tr = setColumnWidths(closeHistory(this.view.state.tr), this.pos, d.now, share, (share ?? 0) > 100);
    this.view.dispatch(tr);
    this.view.dispatch(closeHistory(this.view.state.tr));
    // Where nothing came of it, the drawing goes back to what is kept.
    if (!tr.docChanged) this.draw();
  };

  private onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    this.line.removeEventListener('pointerup', this.onDrop);
    this.stop();
    this.draw();
  };

  private insert(what: 'row' | 'column'): void {
    const edge = what === 'column' ? this.hover.edgeCol : this.hover.edgeRow;
    this.onLeave();
    insertAt(this.view, this.pos, what, edge);
  }

  private select(kind: 'row' | 'column'): void {
    const map = TableMap.get(this.node);
    const start = this.pos + 1;
    const index = kind === 'column' ? this.hover.col : map.width * this.hover.row;
    const cell = this.view.state.doc.resolve(start + (map.map[index] as number));
    const selection = kind === 'column' ? CellSelection.colSelection(cell) : CellSelection.rowSelection(cell);
    this.view.dispatch(this.view.state.tr.setSelection(selection as never));
    this.view.focus();
    const grip = (kind === 'column' ? this.gripCol : this.gripRow).getBoundingClientRect();
    this.dom.dispatchEvent(
      new CustomEvent<TableMenuRequest>('table-menu', {
        bubbles: true,
        detail: { kind, x: grip.left, y: grip.bottom },
      }),
    );
  }

  update(node: PMNode): boolean {
    if (node.type !== this.node.type) return false;
    this.node = node;
    this.draw();
    return true;
  }

  stopEvent(e: Event): boolean {
    // The frame is pressed on its scroll bar: the editor must not take that for a press on words.
    return this.tools.contains(e.target as Node) || e.target === this.frame.el;
  }

  ignoreMutation(m: ViewMutationRecord): boolean {
    return m.type !== 'selection' && !this.contentDOM.contains(m.target);
  }

  destroy(): void {
    window.removeEventListener('keydown', this.onKey, true);
    this.frame.destroy();
  }
}

export const NoteTable = Table.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      /** The table's share of the page, in per cent; null = the whole page. */
      width: {
        default: null,
        parseHTML: (el) => Number(el.getAttribute('data-width')) || null,
        renderHTML: (a) => (a.width ? { 'data-width': a.width } : {}),
      },
      /** Made wider than the page: `width` may then be above 100. Not there at all in a table that never was, so
          nothing is written into the notes of before. */
      wide: {
        default: undefined,
        parseHTML: (el) => (el.hasAttribute('data-wide') ? true : undefined),
        renderHTML: (a) => (a.wide ? { 'data-wide': '' } : {}),
      },
    };
  },
  addProseMirrorPlugins() {
    return [...(this.parent?.() ?? []), caretInFrame()];
  },
  renderHTML: ({ HTMLAttributes }) => ['table', HTMLAttributes, ['tbody', 0]],
  addNodeView() {
    return ({ node, view, getPos }) => new FitTableView(node, view, getPos);
  },
}).configure({ resizable: false, cellMinWidth: MIN });
