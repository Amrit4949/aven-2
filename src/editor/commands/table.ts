/* What the table menu does. Each of these is one press and one undo. */

import type { EditorView } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';
import { closeHistory } from '@tiptap/pm/history';
import { TextSelection, type Transaction } from '@tiptap/pm/state';
import {
  addColumn,
  addRow,
  cellAround,
  CellSelection,
  deleteColumn,
  isInTable,
  moveTableColumn,
  moveTableRow,
  selectedRect,
  TableMap,
} from '@tiptap/pm/tables';
import { percentsOf, setColumnWidths, shareOf } from '../plugins/fitTable';
import { isWide, MOST_SHARE } from '../plugins/wideTable';

export type Side = 'above' | 'below' | 'left' | 'right';
const MIN = 48;
/** A column made as wide as its words want is this wide at the most, in ems of the note. */
const WIDEST_EM = 40;

const tableDom = (view: EditorView, tablePos: number) =>
  (view.nodeDOM(tablePos) as HTMLElement).querySelector('table') as HTMLTableElement;
/** The width of the page the table stands in, whatever the table itself is. */
const pageOf = (table: HTMLTableElement) => (table.closest('.table-box') as HTMLElement).clientWidth;

/** One drag or one command is one step of undo. */
function asStep(view: EditorView, tr: Transaction): void {
  view.dispatch(closeHistory(tr));
  view.dispatch(closeHistory(view.state.tr));
}

/** The new column's width comes out of the wide columns; a narrow one is left alone, so its words do not break. */
export function makeRoom(widths: number[], at: number): number[] {
  const total = widths.reduce((a, b) => a + b, 0);
  const spare = widths.map((w) => Math.max(0, w - 110));
  const all = spare.reduce((a, b) => a + b, 0);
  const want = total / (widths.length + 1);
  const next =
    all >= want
      ? widths.map((w, i) => w - (want * (spare[i] as number)) / all)
      : widths.map((w) => (w * widths.length) / (widths.length + 1));
  next.splice(at, 0, want);
  return next;
}

/** Adds a row or a column at an exact border: 0 is before the first, 1 after it, and so on. */
export function insertAt(view: EditorView, tablePos: number, what: 'row' | 'column', edge: number): void {
  const table = view.state.doc.nodeAt(tablePos) as PMNode;
  const map = TableMap.get(table);
  const rect = { map, table, tableStart: tablePos + 1, left: 0, top: 0, right: map.width, bottom: map.height };
  let { tr } = view.state;
  if (what === 'row') tr = addRow(tr, rect, edge);
  else if (isWide(table)) {
    // Of a table that is wider than the page, a new column makes it wider: the others keep their widths.
    const real = tableDom(view, tablePos);
    const widths = percentsOf(table).map((p) => (p / 100) * real.offsetWidth);
    widths.splice(edge, 0, real.offsetWidth / widths.length);
    const total = widths.reduce((a, b) => a + b, 0);
    tr = setColumnWidths(addColumn(tr, rect, edge), tablePos, widths, shareOf(total, pageOf(real)), true);
  } else {
    const width = tableDom(view, tablePos).clientWidth;
    const even = percentsOf(table).every((p, _i, a) => Math.abs(p - (a[0] as number)) < 0.5);
    tr = addColumn(tr, rect, edge);
    if (!even)
      tr = setColumnWidths(
        tr,
        tablePos,
        makeRoom(
          percentsOf(table).map((p) => (p / 100) * width),
          edge,
        ),
        table.attrs.width as number | null,
      );
  }
  // The caret goes into the new cell, so the next key press types there.
  const after = TableMap.get(tr.doc.nodeAt(tablePos) as PMNode);
  tr.setSelection(
    TextSelection.near(
      tr.doc.resolve(tablePos + 2 + (after.map[what === 'column' ? edge : edge * after.width] as number)),
    ),
  );
  view.focus();
  view.dispatch(tr);
}

export function insertBeside(view: EditorView, side: Side): boolean {
  if (!isInTable(view.state)) return false;
  const r = selectedRect(view.state);
  const row = side === 'above' || side === 'below';
  insertAt(
    view,
    r.tableStart - 1,
    row ? 'row' : 'column',
    side === 'above' ? r.top : side === 'below' ? r.bottom : side === 'left' ? r.left : r.right,
  );
  return true;
}

export function move(view: EditorView, to: 'up' | 'down' | 'left' | 'right'): boolean {
  if (!isInTable(view.state)) return false;
  const r = selectedRect(view.state);
  const row = to === 'up' || to === 'down';
  const from = row ? r.top : r.left;
  const next = from + (to === 'up' || to === 'left' ? -1 : 1);
  if (next < 0 || next >= (row ? r.map.height : r.map.width)) return false;
  return row
    ? moveTableRow({ from, to: next })(view.state, view.dispatch)
    : moveTableColumn({ from, to: next })(view.state, view.dispatch);
}

/** A colour for all the chosen cells, or for the one the caret is in; null takes it away. One step of undo.
    (The ready-made command does nothing at all where the last cell chosen has the colour already.) */
export function fillCells(view: EditorView, fill: string | null): boolean {
  const { state } = view;
  if (!isInTable(state)) return false;
  const tr = closeHistory(state.tr);
  const set = (node: PMNode, pos: number) => {
    if (node.attrs.fill !== fill) tr.setNodeMarkup(pos, null, { ...node.attrs, fill });
  };
  if (state.selection instanceof CellSelection) state.selection.forEachCell(set);
  else {
    const cell = cellAround(state.selection.$head);
    if (cell) set(cell.nodeAfter!, cell.pos);
  }
  if (!tr.docChanged) return false;
  view.dispatch(tr);
  view.dispatch(closeHistory(view.state.tr));
  return true;
}

/** Every column the same width. */
export function sameWidths(view: EditorView): boolean {
  if (!isInTable(view.state)) return false;
  const { map, table, tableStart } = selectedRect(view.state);
  view.dispatch(
    setColumnWidths(
      view.state.tr,
      tableStart - 1,
      Array<number>(map.width).fill(100),
      table.attrs.width as number | null,
    ),
  );
  return true;
}

/** How wide each column would be to hold its words on one line, `most` px at the most. */
function wants(view: EditorView, tablePos: number, most = Infinity): number[] {
  const map = TableMap.get(view.state.doc.nodeAt(tablePos) as PMNode);
  const real = tableDom(view, tablePos);
  const copy = real.cloneNode(true) as HTMLTableElement;
  copy.querySelector('colgroup')?.remove();
  copy.style.cssText =
    'position:absolute;visibility:hidden;left:0;top:0;width:max-content;table-layout:auto;white-space:nowrap';
  (real.parentElement as HTMLElement).appendChild(copy);
  const want = Array<number>(map.width).fill(MIN);
  [...copy.rows].forEach((row, r) =>
    [...row.cells].forEach((cell, c) => {
      if (cell.colSpan === 1) {
        const col = map.colCount(
          map.map.filter((p, i) => Math.floor(i / map.width) === r && map.map.indexOf(p) === i)[c] ?? 0,
        );
        want[col] = Math.max(want[col] as number, Math.min(most, Math.ceil(cell.getBoundingClientRect().width) + 2));
      }
    }),
  );
  copy.remove();
  return want;
}

/** Each column as wide as its words need: short ones hug their words, long ones share the rest of the page. */
export function fitToWords(view: EditorView): boolean {
  if (!isInTable(view.state)) return false;
  const { tableStart } = selectedRect(view.state);
  const page = pageOf(tableDom(view, tableStart - 1));
  const want = wants(view, tableStart - 1);
  const total = want.reduce((a, b) => a + b, 0);
  let widths = want;
  if (total > page) {
    // Short columns keep what they need; the long ones divide what is left, by the root of their length.
    const fair = page / want.length;
    const short = want.map((w) => w <= fair);
    const left = page - want.reduce((a, w, i) => a + (short[i] ? w : 0), 0);
    const roots = want.reduce((a, w, i) => a + (short[i] ? 0 : Math.sqrt(w)), 0);
    widths = want.map((w, i) => (short[i] ? w : (left * Math.sqrt(w)) / roots));
  }
  const share = (widths.reduce((a, b) => a + b, 0) / page) * 100;
  view.dispatch(
    setColumnWidths(view.state.tr, tableStart - 1, widths, share > 97 ? null : Math.round(share * 10) / 10, false),
  );
  return true;
}

/** What "Let it be wider than the page" would make of the table the caret is in: its columns and its share of the
    page. Null where there is no table, or its words have room on the page as it is. */
export function widerFor(view: EditorView): { pos: number; widths: number[]; share: number } | null {
  if (!isInTable(view.state)) return null;
  const pos = selectedRect(view.state).tableStart - 1;
  const real = tableDom(view, pos);
  const page = pageOf(real);
  let widths = wants(view, pos, WIDEST_EM * parseFloat(getComputedStyle(real).fontSize));
  const total = widths.reduce((a, b) => a + b, 0);
  const share = shareOf(total, page);
  if (share === null || share <= 100) return null;
  const most = (page * MOST_SHARE) / 100;
  if (total > most) widths = widths.map((w) => (w * most) / total);
  return { pos, widths, share };
}

/** Each column as wide as its words want, and the table as wide as they come to. */
export function widen(view: EditorView): boolean {
  const to = widerFor(view);
  if (!to) return false;
  asStep(view, setColumnWidths(view.state.tr, to.pos, to.widths, to.share, true));
  return true;
}

/** A wider table goes back to the page; its columns keep their shares of it. */
export function fitPage(view: EditorView): boolean {
  if (!isInTable(view.state)) return false;
  const { table, tableStart } = selectedRect(view.state);
  if (!isWide(table)) return false;
  const attrs = { ...table.attrs, width: null, wide: undefined };
  asStep(view, view.state.tr.setNodeMarkup(tableStart - 1, null, attrs));
  return true;
}

/** Takes the chosen columns out. A wider table gets narrower by what they took, and the rest keep their widths. */
export function deleteColumns(view: EditorView): boolean {
  if (!isInTable(view.state)) return false;
  const { table, tableStart, left, right } = selectedRect(view.state);
  return deleteColumn(view.state, (tr) => {
    if (isWide(table)) {
      const gone = percentsOf(table)
        .slice(left, right)
        .reduce((a, b) => a + b, 0);
      const share = Math.round((table.attrs.width as number) * (1 - gone / 100) * 10) / 10;
      const now = tr.doc.nodeAt(tableStart - 1) as PMNode;
      tr.setNodeMarkup(tableStart - 1, null, {
        ...now.attrs,
        ...(share > 100 ? { width: share } : { width: null, wide: undefined }),
      });
    }
    view.dispatch(tr);
  });
}
