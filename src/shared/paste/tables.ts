/* A pasted table as a note's table: each row as wide as the widest, merged cells and coloured cells kept. */

import type { DocNode } from '../doc/types';
import { fillOf } from './colour';
import { isEl, styleOf, type El, type Html } from './tree';

/** The blocks of some words of a cell or a caption, with the looks of `of`. Heads of a table are bold by themselves. */
export type Read = (kids: Html[], of: El, head: boolean) => DocNode[];

interface Cell {
  el: El;
  head: boolean;
  colspan: number;
  rowspan: number;
}

function rowsOfTable(el: El, hidden: (el: El) => boolean): { cells: Cell[] }[] {
  const rows: { cells: Cell[] }[] = [];
  const visit = (n: El, head: boolean) => {
    for (const kid of n.kids) {
      if (!isEl(kid) || hidden(kid)) continue;
      const tag = kid.tag.toLowerCase();
      if (tag === 'tr') {
        const cells: Cell[] = [];
        for (const c of kid.kids) {
          if (!isEl(c) || hidden(c)) continue;
          const t = c.tag.toLowerCase();
          if (t !== 'td' && t !== 'th') continue;
          const span = (name: string) => Math.min(40, Math.max(1, Math.floor(Number(c.attrs[name] ?? 1)) || 1));
          cells.push({ el: c, head: head || t === 'th', colspan: span('colspan'), rowspan: span('rowspan') });
        }
        if (cells.length) rows.push({ cells });
      } else if (tag === 'thead' || tag === 'tbody' || tag === 'tfoot') visit(kid, tag === 'thead');
    }
  };
  visit(el, false);
  return rows;
}

export function tableOf(el: El, read: Read, hidden: (el: El) => boolean): DocNode[] {
  const rows = rowsOfTable(el, hidden);
  const caption = el.kids.find((k) => isEl(k) && k.tag === 'caption') as El | undefined;
  const above: DocNode[] = [];
  if (caption) above.push(...read(caption.kids, caption, false));
  const content = (c: Cell): DocNode[] => read(c.el.kids, c.el, c.head);
  // A frame round a whole page or letter, with one cell, is not a table anyone made.
  if (rows.length === 1 && rows[0]!.cells.length === 1) {
    const only = content(rows[0]!.cells[0]!);
    if (only.length > 1 || only.some((n) => n.type === 'table')) return [...above, ...only];
  }
  // How wide each row is, counting the cells that reach down into it.
  const taken: number[] = [];
  const widths = rows.map((row, r) => {
    let width = taken[r] ?? 0;
    for (const c of row.cells) {
      width += c.colspan;
      for (let k = 1; k < c.rowspan; k += 1) taken[r + k] = (taken[r + k] ?? 0) + c.colspan;
    }
    return width;
  });
  const columns = Math.max(0, ...widths);
  if (!columns) return above;
  const table: DocNode[] = rows.map((row, r) => {
    const cells: DocNode[] = row.cells.map((c) => {
      const s = styleOf(c.el);
      const fill = fillOf(s['background-color'] ?? s.background ?? c.el.attrs.bgcolor);
      const inner = content(c);
      return {
        type: c.head ? 'tableHeader' : 'tableCell',
        attrs: {
          colspan: c.colspan,
          rowspan: Math.min(c.rowspan, rows.length - r),
          ...(fill ? { fill } : {}),
        },
        content: inner.length ? inner : [{ type: 'paragraph' }],
      };
    });
    for (let k = widths[r] as number; k < columns; k += 1)
      cells.push({ type: 'tableCell', content: [{ type: 'paragraph' }] });
    return { type: 'tableRow', content: cells };
  });
  return [...above, { type: 'table', content: table }];
}
