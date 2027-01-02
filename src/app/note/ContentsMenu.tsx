/* What a contents list offers: by its ⋯ or a right press, how it looks; by the menu key, its lines too, so that the
   keys reach them. Each change is one step of undo. */

import type { Editor } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import { useEffect, useRef, useState } from 'react';
import { listedHeadings, type ContentsMenuRequest } from '../../editor/plugins/contentsView';
import { CELL_COLOURS, LETTER_COLOURS } from '../../editor/schema/colours';
import { CONTENTS_LOOKS, contentsLines, LEVELS } from '../../shared/doc/contents';
import { Menu, type MenuRow, type MenuSection } from '../ui/Menu';
import { pointAnchor, Popover } from '../ui/layers';

const LOOKS: Record<(typeof CONTENTS_LOOKS)[number], string> = {
  numbers: 'Numbers',
  bullets: 'Bullets',
  folds: 'Folds',
};
const title = (s: string) => s[0]!.toUpperCase() + s.slice(1);

type Open = ContentsMenuRequest & { anchor: ReturnType<typeof pointAnchor> };

export function ContentsMenu({ editor, go }: { editor: Editor; go: (bid: string) => void }) {
  const [open, setOpen] = useState<Open | null>(null);
  const [page, setPage] = useState<'all' | 'fill' | 'ink'>('all');
  useEffect(() => {
    const el = editor.view.dom;
    const show = (e: Event) => {
      const { detail } = e as CustomEvent<ContentsMenuRequest>;
      setPage('all');
      setOpen({ ...detail, anchor: pointAnchor(detail.x, detail.y) });
    };
    el.addEventListener('contents-menu', show);
    return () => el.removeEventListener('contents-menu', show);
  }, [editor]);
  // Asked for with the keys, its first row takes them (menuKey.ts); in a list of colours that follows, here.
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open?.byKey && page !== 'all') menu.current?.querySelector<HTMLElement>('[role^="menuitem"]')?.focus();
  }, [open, page]);
  const node = open && editor.state.doc.nodeAt(open.pos);
  if (!open || node?.type.name !== 'contents') return null;
  const close = () => {
    setOpen(null);
    if (open.byKey) editor.view.focus();
  };
  const attrs = node.attrs as { look: string; depth: number; fill: string | null; ink: string | null };
  /** Whether the list still stands where its menu was opened: an AI app may have put words in above it. */
  const still = () => open.pos < editor.state.doc.content.size && editor.state.doc.nodeAt(open.pos) === node;
  const set = (part: Partial<typeof attrs>) => {
    close();
    editor.view.focus();
    if (!still()) return;
    const tr = closeHistory(editor.state.tr).setNodeMarkup(open.pos, null, { ...node.attrs, ...part });
    editor.view.dispatch(tr);
  };
  const choose = (label: string, on: boolean, part: Partial<typeof attrs>): MenuRow => ({
    label,
    on,
    onPick: () => set(part),
  });
  const colours = (kind: 'fill' | 'ink'): MenuSection => ({
    title: kind === 'fill' ? 'Ground colour' : 'Letter colour',
    rows: [
      ...(kind === 'fill' ? CELL_COLOURS : LETTER_COLOURS).map((c) => ({
        label: title(c),
        swatch: kind === 'fill' ? `var(--fill-${c})` : c === 'red' || c === 'blue' || c === 'green' ? `var(--pen-${c})` : `var(--ink-${c})`, // prettier-ignore
        on: attrs[kind] === c,
        onPick: () => set({ [kind]: c }),
      })),
      { label: kind === 'fill' ? 'No colour' : 'Usual colour', on: !attrs[kind], onPick: () => set({ [kind]: null }) },
    ],
  });

  const lines: MenuRow[] = open.byKey
    ? contentsLines(listedHeadings(editor), attrs.depth).map((l) => ({
        id: l.bid,
        label: `${attrs.look === 'numbers' ? `${l.number}  ` : ''}${l.words}`,
        onPick: () => {
          setOpen(null);
          go(l.bid);
        },
      }))
    : [];
  const look: MenuSection[] = editor.isEditable
    ? [
        { title: 'Shown as', rows: CONTENTS_LOOKS.map((l) => choose(LOOKS[l], attrs.look === l, { look: l })) },
        {
          title: 'Down to',
          rows: LEVELS.map((name, i) => choose(`${name} headings`, attrs.depth === i + 1, { depth: i + 1 })),
        },
        {
          rows: [
            { label: 'Ground colour', icon: 'fill', sub: true, onPick: () => setPage('fill') },
            { label: 'Letter colour', icon: 'textColour', sub: true, onPick: () => setPage('ink') },
          ],
        },
        {
          rows: [
            {
              label: 'Delete contents list',
              icon: 'trash',
              danger: true,
              onPick: () => {
                close();
                editor.view.focus();
                if (still())
                  editor.view.dispatch(closeHistory(editor.state.tr).delete(open.pos, open.pos + node.nodeSize));
              },
            },
          ],
        },
      ]
    : [];
  const sections =
    page === 'all' ? [...(lines.length ? [{ title: 'Go to', rows: lines }] : []), ...look] : [colours(page)];
  if (!sections.length) return null;
  return (
    <Popover at={open.anchor} onClose={close}>
      <div ref={menu}>
        <Menu label="Contents options" sections={sections} />
      </div>
    </Popover>
  );
}
