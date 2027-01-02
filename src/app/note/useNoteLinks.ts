/* The links of the open note: their names of today, and their headings' words, are asked when the note opens; a
   press opens the note, at the heading where the link names one. */

import type { Editor } from '@tiptap/core';
import { useEffect } from 'react';
import { headingsIn } from '../../editor/plugins/headings';
import {
  headingLinks,
  linkedIds,
  namesKey,
  onLinkPress,
  type Known,
  type NowNamed,
  type Pressed,
} from '../../editor/plugins/noteLinks';
import type { Note } from '../../main/library/library';
import { findHeading, headingKey } from '../../shared/doc/headings';
import { useApp } from '../state/app';
import { library } from '../state/library';

/** Asks the library for the names of these notes and headings and shows them. Nothing in the note changes. */
async function ask(editor: Editor, ids: string[], headings: [string, string][]): Promise<void> {
  if (!ids.length && !headings.length) return;
  const [found, words] = await Promise.all([
    ids.length ? library.titles(ids) : [],
    headings.length ? library.headingNames(headings) : [],
  ]);
  if (editor.isDestroyed) return;
  const byId = new Map(found.map((n) => [n.id, n]));
  const known: Known = {
    names: ids.map((id): [string, NowNamed] => [id, byId.get(id) ?? null]),
    headings: headings.map(([id, anchor], i): [string, string | null] => [headingKey(id, anchor), words[i] ?? null]),
  };
  editor.view.dispatch(editor.state.tr.setMeta(namesKey, known));
}

/** A link to a heading of the open note itself is said from the note as it stands, not as it was saved. */
function ownHeadings(editor: Editor, own: string | undefined): void {
  const links = headingLinks(editor.state.doc).filter(([id]) => id === own);
  if (!links.length || editor.view.composing) return;
  const all = headingsIn(editor.state.doc);
  const now = namesKey.getState(editor.state)?.headings;
  const changed = links
    .map(([id, anchor]): [string, string | null] => [headingKey(id, anchor), findHeading(all, anchor)?.words ?? null])
    .filter(([key, words]) => !now?.has(key) || now.get(key) !== words);
  if (changed.length) editor.view.dispatch(editor.state.tr.setMeta(namesKey, { headings: changed } satisfies Known));
}

async function open({ id, title, anchor }: Pressed): Promise<void> {
  const app = useApp.getState();
  let target = id;
  if (!target) {
    // A link that came from the old app without its note: the note of this name, if there is one.
    const same = (name: string) => name.normalize('NFC').toLowerCase() === title.normalize('NFC').toLowerCase();
    target = (await library.linkChoices(title, '')).find((n) => same(n.name))?.id ?? null;
  } else if (!(await library.titles([target])).length) target = null;
  if (!target) app.set({ toast: { text: `There is no note “${title}” in this library` } });
  else if (anchor) app.openHeading(target, anchor);
  else app.openNote(target);
}

export function useNoteLinks(editor: Editor, note: Note | null): void {
  const touched = useApp((s) => s.touched);
  const own = note?.id;
  useEffect(() => onLinkPress(editor, (link) => void open(link)), [editor]);
  // All of them when a note opens, and again when something was done to notes from a list or a menu.
  const doc = note?.doc;
  useEffect(() => {
    if (!doc) return;
    const others = headingLinks(editor.state.doc).filter(([id]) => id !== own);
    void ask(editor, linkedIds(editor.state.doc), others).then(() => ownHeadings(editor, own));
  }, [editor, doc, own, touched]);
  // A link that comes in later, by pasting: only what is not known yet. And a heading of this note renamed.
  useEffect(() => {
    const came = () => {
      const known = namesKey.getState(editor.state);
      void ask(
        editor,
        linkedIds(editor.state.doc).filter((id) => !known?.names.has(id)),
        headingLinks(editor.state.doc).filter(
          ([id, anchor]) => id !== own && !known?.headings.has(headingKey(id, anchor)),
        ),
      );
      ownHeadings(editor, own);
    };
    editor.on('update', came);
    return () => {
      editor.off('update', came);
    };
  }, [editor, own]);
}
