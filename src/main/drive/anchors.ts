/* What stands after "#" in a link to a heading, for the Drive copy and for export: the note the link names is read,
   and its headings are counted as its file has them. Nothing of it is written. */

import { withIds } from '../../editor/openDoc';
import type { NoteDoc } from '../../shared/doc/types';
import { anchorsOf } from '../../shared/markdown/anchors';
import type { ExactNote } from '../library/library';

/** `find` gives a note that a link may name, with the title its file begins with; null: it has no file. */
export function headingsBehind(
  find: (noteId: string) => { exact: ExactNote; title: string } | null,
): (noteId: string, anchor: string) => string | null {
  const notes = new Map<string, (anchor: string) => string | null>();
  return (noteId, anchor) => {
    let of = notes.get(noteId);
    if (!of) {
      const note = find(noteId);
      // A note of before may hold a heading without an id: it gets the one the editor gives it.
      const doc = note ? withIds(JSON.parse(note.exact.note.doc) as NoteDoc) : null;
      const made = note && doc ? anchorsOf(note.title, doc, note.exact.comments as { id: string }[]) : () => null;
      notes.set(noteId, (of = made));
    }
    return of(anchor);
  };
}
