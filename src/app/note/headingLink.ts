/* "Copy link to this heading": for the heading at a place of the open note. */

import type { Editor } from '@tiptap/core';
import { wordsOfHeading } from '../../editor/plugins/headings';
import type { Note } from '../../main/library/library';
import { readFacts } from '../../shared/doc/read';
import type { NoteDoc } from '../../shared/doc/types';
import { copyHeadingLink } from './copyLink';

/** What a link to the note calls it: its title, else its first line. */
export const linkName = (editor: Editor, note: Note): string =>
  note.title.trim() || readFacts(editor.getJSON() as NoteDoc).firstLine.trim() || 'Untitled';

/** `write` puts a new note into the library before a link to it is made. */
export function copyLinkAt(editor: Editor, note: Note, pos: number, write: () => Promise<void>): void {
  const node = editor.state.doc.nodeAt(pos);
  if (node?.type.name !== 'heading') return;
  const words = wordsOfHeading(node);
  const bid = String(node.attrs.bid ?? '');
  const name = linkName(editor, note);
  if (words && bid) void write().then(() => copyHeadingLink(note.id, name, bid, words));
}
