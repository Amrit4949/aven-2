/* The right-press menu of the words: Cut, Copy, Paste, Paste as plain text. Electron shows none of its own.
   Pictures and file chips have menus of their own. In a table it leads to "Cell colour" and to the menus of the row
   and the column, which the grips open for the mouse: so the menu key reaches all they offer. */

import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { useEffect, useRef, useState } from 'react';
import { pastePlain } from '../../editor/plugins/paste';
import { wordsOfHeading } from '../../editor/plugins/headings';
import { addressAt, openWeb, webLinkAt } from '../../editor/plugins/webLinks';
import type { TableMenuRequest } from '../../editor/plugins/fitTable';
import { penKey } from '../../editor/pen/penLayer';
import { bringCaret } from '../../editor/plugins/wideTable';
import { couldNot } from '../../shared/trouble';
import { opens } from '../../shared/text/webTip';
import { ask } from '../state/ask';
import { asTrouble } from '../state/trouble';
import { Menu, type MenuRow } from '../ui/Menu';
import { pointAnchor, Popover, type Anchor } from '../ui/layers';
import { menuByKey } from './menuKey';
import { say } from './pasteHost';
import { makeTask } from './SelectionBar';

/** The menu goes by what is pressed: whether it is in a table, and in which cell. The browser tells the editor of
    the caret it has moved only after this event, so it is moved here; what is chosen stays where the press is on it. */
function caretTo(editor: Editor, left: number, top: number): void {
  const pos = editor.view.posAtCoords({ left, top })?.pos;
  if (pos === undefined) return;
  const { selection, doc, tr } = editor.state;
  if (selection.ranges.some((r) => pos >= r.$from.pos && pos <= r.$to.pos)) return;
  editor.view.dispatch(tr.setSelection(TextSelection.near(doc.resolve(pos))));
}

interface Props {
  editor: Editor;
  readOnly: boolean;
  /** "Copy link to this heading"; left out where a note only is read. */
  copyHeading?: (pos: number) => void;
}

/** The heading the caret stands in: its place and whether it has words. */
function headingAtCaret(editor: Editor): { pos: number; words: boolean } | null {
  const { $from } = editor.state.selection;
  if ($from.parent.type.name !== 'heading') return null;
  return { pos: $from.before(), words: Boolean(wordsOfHeading($from.parent)) };
}

interface Open {
  at: Anchor;
  chosen: boolean;
  byKey: boolean;
  link: string;
  heading: ReturnType<typeof headingAtCaret>;
}

export function EditMenu({ editor, readOnly, copyHeading }: Props) {
  const [open, setOpen] = useState<Open | null>(null);
  useEffect(() => menuByKey(editor), [editor]);
  useEffect(() => {
    const el = editor.view.dom;
    const context = (e: MouseEvent) => {
      const target = e.target as Element;
      if (
        e.defaultPrevented ||
        penKey.getState(editor.state)?.on ||
        target.closest('.pic, .file-chip, .drawing, .contents, .video')
      )
        return;
      e.preventDefault();
      if (e.button === 2) caretTo(editor, e.clientX, e.clientY);
      // The menu key has no pointer: the menu stands at the caret.
      let { clientX: x, clientY: y } = e;
      const byKey = e.button !== 2;
      if (byKey) {
        bringCaret(editor.view);
        const caret = editor.view.coordsAtPos(editor.state.selection.head);
        [x, y] = [caret.left, caret.bottom];
      }
      // The link under the pointer, or for the menu key the one the caret stands in.
      const pressed = byKey ? null : webLinkAt(el, target);
      const link = pressed ? addressAt(editor.view, pressed) : byKey ? editor.getAttributes('link').href : '';
      setOpen({
        at: pointAnchor(x, y),
        chosen: !editor.state.selection.empty,
        byKey,
        link: String(link ?? ''),
        heading: headingAtCaret(editor),
      });
    };
    el.addEventListener('contextmenu', context);
    return () => el.removeEventListener('contextmenu', context);
  }, [editor]);
  // Opened with the menu key: the arrows go through the menu, and the chosen words are not written over by Enter.
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open?.byKey) menu.current?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')?.focus();
  }, [open]);
  if (!open) return null;
  const close = () => {
    setOpen(null);
    if (open.byKey) editor.view.focus();
  };
  const command = (name: 'cut' | 'copy') => () => {
    close();
    editor.view.focus();
    document.execCommand(name);
  };
  const paste = (plain: boolean) => () => {
    close();
    editor.view.focus();
    pastePlain(plain);
    ask('clip.paste').catch((e: unknown) => say(couldNot(asTrouble(e).why)));
  };
  const trashed = 'A note in the trash is only read';
  const nothing = 'Choose some words first';
  const table = (kind: TableMenuRequest['kind']) => () => {
    setOpen(null);
    editor.view.focus();
    const at = editor.view.coordsAtPos(editor.state.selection.head);
    const detail: TableMenuRequest = { kind, x: at.left, y: at.bottom, byKey: open.byKey };
    editor.view.dom.dispatchEvent(new CustomEvent('table-menu', { detail }));
  };
  const inTable: MenuRow[] =
    !readOnly && editor.isActive('table')
      ? [
          { label: 'Cell colour', icon: 'fill', sub: true, onPick: table('cell') },
          { label: 'Row of the table', icon: 'rowBelow', sub: true, onPick: table('row') },
          { label: 'Column of the table', icon: 'colRight', sub: true, onPick: table('column') },
        ]
      : [];
  // The bar over chosen words offers it to the mouse; here it is for the keys too.
  const task: MenuRow[] =
    open.chosen && !readOnly
      ? [
          {
            label: 'Make a task',
            icon: 'task',
            onPick: () => {
              close();
              const { from, to } = editor.state.selection;
              void makeTask(editor, from, to);
            },
          },
        ]
      : [];
  const { heading } = open;
  const headingRows: MenuRow[] =
    heading && copyHeading
      ? [
          {
            label: 'Copy link to this heading',
            icon: 'link',
            off: !heading.words,
            why: 'Write words in the heading first',
            onPick: () => {
              close();
              copyHeading(heading.pos);
            },
          },
        ]
      : [];
  // Above the rest, and only on a web address.
  const web: MenuRow[] = open.link
    ? [
        {
          label: 'Open link',
          off: !opens(open.link),
          why: 'This address cannot be opened',
          onPick: () => {
            close();
            openWeb(open.link);
          },
        },
        {
          label: 'Copy address',
          onPick: () => {
            const { link } = open;
            close();
            navigator.clipboard.writeText(link).then(
              () => say('Address copied'),
              () => say('The address could not be copied'),
            );
          },
        },
      ]
    : [];
  const rows: MenuRow[] = [
    {
      label: 'Cut',
      keys: 'Ctrl+X',
      off: readOnly || !open.chosen,
      why: readOnly ? trashed : nothing,
      onPick: command('cut'),
    },
    { label: 'Copy', keys: 'Ctrl+C', off: !open.chosen, why: nothing, onPick: command('copy') },
    { label: 'Paste', keys: 'Ctrl+V', off: readOnly, why: trashed, onPick: paste(false) },
    { label: 'Paste as plain text', keys: 'Ctrl+Shift+V', off: readOnly, why: trashed, onPick: paste(true) },
  ];
  return (
    <Popover at={open.at} onClose={close}>
      <div ref={menu}>
        <Menu
          label="Words"
          sections={[{ rows: web }, { rows }, { rows: headingRows }, { rows: task }, { rows: inTable }].filter(
            (s) => s.rows.length,
          )}
        />
      </div>
    </Popover>
  );
}
