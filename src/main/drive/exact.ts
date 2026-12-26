/* The exact note in the copy, read. The file may have been changed or cut off by others: whatever does not read as a
   whole note is none. */

import type { DocNode } from '../../shared/doc/types';
import { onlyKnown } from '../../shared/markdown/write';
import type { Row } from '../library/base';
import type { StoredNote } from '../library/notes';
import { hashOf } from './disk';

/** Ids are names here. One of the old app may be anything, or differ from another only in its capitals. */
export const idName = (id: string): string => (/^[0-9a-z-]{1,40}$/.test(id) ? id : hashOf(Buffer.from(id)));

export interface Exact {
  /** `doc` is the text as it stood in the library, to the letter. */
  note: StoredNote;
  /** The name of its notebook. */
  notebook: string | null;
  tags: string[];
  comments: Row[];
  files: Row[];
}

const isObject = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
export const rowsIn = (x: unknown): Row[] => (Array.isArray(x) ? (x.filter(isObject) as Row[]) : []);
/** What a JSON file of the copy holds; null if it is not one that this Aven can read. */
export function jsonOf(text: string | null): Record<string, unknown> | null {
  try {
    const all = JSON.parse(text ?? 'null') as unknown;
    return isObject(all) && all.app === 'Aven' && all.format === 1 ? all : null;
  } catch {
    return null;
  }
}

export function readExact(text: string | null): Exact | null {
  const all = jsonOf(text);
  if (!all || !isObject(all.note) || !isObject(all.doc)) return null;
  const { note, doc } = all;
  const every = (keys: string[], is: (x: unknown) => boolean) => keys.every((k) => is(note[k]));
  const time = (x: unknown) => Number.isSafeInteger(x);
  const good =
    every(['id', 'notebookId'], (x) => typeof x === 'string' && x !== '') &&
    every(['title', 'kind', 'page'], (x) => typeof x === 'string') &&
    every(['createdAt', 'updatedAt', 'rev'], time) &&
    every(['pinnedAt', 'trashedAt'], (x) => x === null || time(x)) &&
    (note.source === null || typeof note.source === 'string') &&
    doc.type === 'doc' &&
    Array.isArray(doc.content) &&
    onlyKnown(doc as unknown as DocNode);
  if (!good) return null;
  try {
    if (!isObject(JSON.parse(note.page as string))) return null;
  } catch {
    return null;
  }
  return {
    note: { ...(note as unknown as StoredNote), doc: JSON.stringify(doc) },
    notebook: typeof all.notebook === 'string' && all.notebook ? all.notebook : null,
    tags: Array.isArray(all.tags) ? all.tags.filter((t) => typeof t === 'string' && t.trim() !== '') : [],
    comments: rowsIn(all.comments),
    files: rowsIn(all.files),
  };
}
