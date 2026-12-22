/* What the table menu does. Each of these is one press and one undo. */

import type { EditorView } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';
import { addColumn, addRow, isInTable, moveTableColumn, moveTableRow, selectedRect, TableMap } from '@tiptap/pm/tables';
import { percentsOf, setColumnWidths } from '../plugins/fitTable';

export type Side = 'above' | 'below' | 'left' | 'right';
const MIN = 48;

const tableDom = (view: EditorView, tablePos: number) =>
  (view.nodeDOM(tablePos) as HTMLElement).querySelector('table') as HTMLTableElement;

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
  else {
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

/** Each column as wide as its words need: short ones hug their words, long ones share the rest of the page. */
export function fitToWords(view: EditorView): boolean {
  if (!isInTable(view.state)) return false;
  const { map, tableStart } = selectedRect(view.state);
  const real = tableDom(view, tableStart - 1);
  const page = (real.parentElement as HTMLElement).clientWidth;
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
        want[col] = Math.max(want[col] as number, Math.ceil(cell.getBoundingClientRect().width) + 2);
      }
    }),
  );
  copy.remove();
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
    setColumnWidths(view.state.tr, tableStart - 1, widths, share > 97 ? null : Math.round(share * 10) / 10),
  );
  return true;
}
