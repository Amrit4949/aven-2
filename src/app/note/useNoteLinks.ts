/* The links of the open note: their names of today are asked when the note opens, and a press opens the note. */

import type { Editor } from '@tiptap/core';
import { useEffect } from 'react';
import { linkedIds, namesKey, onLinkPress, type NowNamed, type Pressed } from '../../editor/plugins/noteLinks';
import type { Note } from '../../main/library/library';
import { useApp } from '../state/app';
import { library } from '../state/library';

/** Asks the library for the names of these notes and shows them. Nothing in the note changes. */
async function ask(editor: Editor, ids: string[]): Promise<void> {
  if (!ids.length) return;
  const found = new Map((await library.titles(ids)).map((n) => [n.id, n]));
  if (editor.isDestroyed) return;
  const names: [string, NowNamed][] = ids.map((id) => [id, found.get(id) ?? null]);
  editor.view.dispatch(editor.state.tr.setMeta(namesKey, names));
}

async function open({ id, title, anchor }: Pressed): Promise<void> {
  const app = useApp.getState();
  let target = id;
  if (!target) {
    // A link that came from the old app without its note: the note of this name, if there is one.
    const same = (name: string) => name.normalize('NFC').toLowerCase() === title.normalize('NFC').toLowerCase();
    target = (await library.linkChoices(title, '')).find((n) => same(n.name))?.id ?? null;
  } else if (!(await library.titles([target])).length) target = null;
  if (target) app.openNote(target, anchor ? { anchor } : undefined);
  else app.set({ toast: { text: `There is no note “${title}” in this library` } });
}

export function useNoteLinks(editor: Editor, note: Note | null): void {
  const touched = useApp((s) => s.touched);
  useEffect(() => onLinkPress(editor, (link) => void open(link)), [editor]);
  // All of them when a note opens, and again when something was done to notes from a list or a menu.
  const doc = note?.doc;
  useEffect(() => {
    if (doc) void ask(editor, linkedIds(editor.state.doc));
  }, [editor, doc, touched]);
  // A link that comes in later, by pasting: only the names that are not known yet.
  useEffect(() => {
    const came = () => {
      const known = namesKey.getState(editor.state)?.names;
      void ask(
        editor,
        linkedIds(editor.state.doc).filter((id) => !known?.has(id)),
      );
    };
    editor.on('update', came);
    return () => {
      editor.off('update', came);
    };
  }, [editor]);
}
