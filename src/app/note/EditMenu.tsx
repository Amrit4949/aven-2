/* The right-press menu of the words: Cut, Copy, Paste, Paste as plain text. Electron shows none of its own.
   Pictures and file chips have menus of their own. */

import type { Editor } from '@tiptap/core';
import { useEffect, useState } from 'react';
import { pastePlain } from '../../editor/plugins/paste';
import { penKey } from '../../editor/pen/penLayer';
import { couldNot } from '../../shared/trouble';
import { ask } from '../state/ask';
import { asTrouble } from '../state/trouble';
import { Menu, type MenuRow } from '../ui/Menu';
import { pointAnchor, Popover, type Anchor } from '../ui/layers';
import { say } from './pasteHost';

export function EditMenu({ editor, readOnly }: { editor: Editor; readOnly: boolean }) {
  const [open, setOpen] = useState<{ at: Anchor; chosen: boolean } | null>(null);
  useEffect(() => {
    const el = editor.view.dom;
    const context = (e: MouseEvent) => {
      const target = e.target as Element;
      if (e.defaultPrevented || penKey.getState(editor.state)?.on || target.closest('.pic, .file-chip')) return;
      e.preventDefault();
      // The menu key has no pointer: the menu stands at the caret.
      let { clientX: x, clientY: y } = e;
      if (e.button !== 2) {
        const caret = editor.view.coordsAtPos(editor.state.selection.head);
        [x, y] = [caret.left, caret.bottom];
      }
      setOpen({ at: pointAnchor(x, y), chosen: !editor.state.selection.empty });
    };
    el.addEventListener('contextmenu', context);
    return () => el.removeEventListener('contextmenu', context);
  }, [editor]);
  if (!open) return null;
  const close = () => setOpen(null);
  const command = (name: 'cut' | 'copy') => () => {
    close();
    editor.view.focus();
    document.execCommand(name);
  };
  const paste = (plain: boolean) => () => {
    close();
    editor.view.focus();
    if (plain) pastePlain();
    ask('clip.paste').catch((e: unknown) => say(couldNot(asTrouble(e).why)));
  };
  const trashed = 'A note in the trash is only read';
  const nothing = 'Choose some words first';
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
      <Menu label="Words" sections={[{ rows }]} />
    </Popover>
  );
}
