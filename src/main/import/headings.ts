/* Which heading a link in a file that comes in leads to, as "Rivers.md#the-delta" names one. The file it names is read
   for its headings, and each has the id that the editor will give it: a note that comes in keeps none of its own. Only
   read here; nothing is written. */

import { withIds } from '../../editor/openDoc';
import type { NoteDoc } from '../../shared/doc/types';
import { headingsBySlug } from '../../shared/markdown/anchors';

type Find = (after: string) => string | null;

/** `read` gives the note of a file as it is, or will be, in the library; null where there is none. */
export function headingsAt(
  read: (file: string) => Promise<{ title: string; doc: NoteDoc } | null>,
): (file: string, after: string) => Promise<string | null> {
  const files = new Map<string, Find>();
  return async (file, after) => {
    let find = files.get(file);
    if (!find) {
      const note = await read(file).catch(() => null);
      find = note ? headingsBySlug(note.title, withIds(note.doc)) : () => null;
      files.set(file, find);
    }
    return find(after);
  };
}
