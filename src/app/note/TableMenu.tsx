/* What a table's grips open: everything one can do with a row or a column. And the colours for the chosen cells, which
   the right press and the menu key lead to. */

import type { Editor } from '@tiptap/core';
import { useEffect, useRef, useState } from 'react';
import * as table from '../../editor/commands/table';
import type { TableMenuRequest } from '../../editor/plugins/fitTable';
import { CELL_COLOURS } from '../../editor/schema/nodes';
import { Menu, type MenuRow } from '../ui/Menu';
import { pointAnchor, Popover } from '../ui/layers';

const NAMES: Record<string, string> = {
  grey: 'Grey',
  red: 'Red',
  orange: 'Orange',
  yellow: 'Yellow',
  green: 'Green',
  blue: 'Blue',
  purple: 'Purple',
};

export function TableMenu({ editor }: { editor: Editor }) {
  const [at, setAt] = useState<(TableMenuRequest & { anchor: ReturnType<typeof pointAnchor> }) | null>(null);
  const [colours, setColours] = useState(false);
  useEffect(() => {
    const el = editor.view.dom;
    const show = (e: Event) => {
      const { detail } = e as CustomEvent<TableMenuRequest>;
      setColours(detail.kind === 'cell');
      setAt({ ...detail, anchor: pointAnchor(detail.x, detail.y) });
    };
    el.addEventListener('table-menu', show);
    return () => el.removeEventListener('table-menu', show);
  }, [editor]);
  // Asked for with the keys, its first row takes them, also in the list of colours.
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (at?.byKey) menu.current?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')?.focus();
  }, [at, colours]);
  if (!at) return null;
  const close = () => {
    setAt(null);
    if (at.byKey) editor.view.focus();
  };
  const row = (label: string, icon: MenuRow['icon'], run: () => void, more: Partial<MenuRow> = {}): MenuRow => ({
    label,
    ...(icon ? { icon } : {}),
    ...more,
    onPick: () => {
      editor.view.focus();
      run();
      close();
    },
  });
  const { view, commands } = editor;
  const fill = (c: string | null) => table.fillCells(view, c);
  const sections = colours
    ? [
        {
          title: at.kind === 'cell' ? 'Cell colour' : 'Colour',
          rows: [
            ...CELL_COLOURS.map((c) =>
              row(NAMES[c] as string, undefined, () => fill(c), { swatch: `var(--fill-${c})` }),
            ),
            row('No colour', 'close', () => fill(null)),
          ],
        },
      ]
    : at.kind === 'column'
      ? [
          {
            rows: [
              row('Insert column left', 'colLeft', () => table.insertBeside(view, 'left')),
              row('Insert column right', 'colRight', () => table.insertBeside(view, 'right')),
            ],
          },
          {
            rows: [
              row('Move left', 'back', () => table.move(view, 'left')),
              row('Move right', 'forward', () => table.move(view, 'right')),
            ],
          },
          {
            rows: [
              { label: 'Colour', icon: 'fill' as const, sub: true, onPick: () => setColours(true) },
              row('Fit columns to words', 'fitCols', () => table.fitToWords(view)),
              row('Same width for all', 'evenCols', () => table.sameWidths(view)),
              row('Header column', 'table', () => commands.toggleHeaderColumn()),
            ],
          },
          { rows: [row('Delete column', 'trash', () => commands.deleteColumn(), { danger: true })] },
        ]
      : [
          {
            rows: [
              row('Insert row above', 'rowAbove', () => table.insertBeside(view, 'above')),
              row('Insert row below', 'rowBelow', () => table.insertBeside(view, 'below')),
            ],
          },
          {
            rows: [
              row('Move up', 'up', () => table.move(view, 'up')),
              row('Move down', 'down', () => table.move(view, 'down')),
            ],
          },
          {
            rows: [
              { label: 'Colour', icon: 'fill' as const, sub: true, onPick: () => setColours(true) },
              row('Merge cells', 'merge', () => commands.mergeCells()),
              row('Header row', 'table', () => commands.toggleHeaderRow()),
            ],
          },
          {
            rows: [
              row('Delete row', 'trash', () => commands.deleteRow(), { danger: true }),
              row('Delete table', 'trash', () => commands.deleteTable(), { danger: true }),
            ],
          },
        ];
  return (
    <Popover at={at.anchor} onClose={close}>
      <div ref={menu}>
        <Menu label={{ row: 'Row', column: 'Column', cell: 'Cell colour' }[at.kind]} sections={sections} />
      </div>
    </Popover>
  );
}
