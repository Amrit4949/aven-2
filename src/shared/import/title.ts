/* The title of a note that comes in. A title holds one line: of a longer one the first part is the title, and all of
   it stands at the head of the note, so that no word is lost. */

import type { DocNode } from '../doc/types';

/** So many signs of a title are kept. */
export const LONGEST_TITLE = 300;

export function titled(title: string, blocks: DocNode[]): { title: string; blocks: DocNode[] } {
  if (title.length <= LONGEST_TITLE) return { title, blocks };
  const cut = title
    .slice(0, LONGEST_TITLE - 1)
    .toWellFormed()
    .replace(/\ufffd$/, '');
  const word = cut.lastIndexOf(' ');
  const first = (word > LONGEST_TITLE / 2 ? cut.slice(0, word) : cut).trimEnd();
  return { title: `${first}…`, blocks: [{ type: 'paragraph', content: [{ type: 'text', text: title }] }, ...blocks] };
}
