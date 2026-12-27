/* What the main process asks of the hidden reading page (src/read-page). It has no bridge: the words to read it
   fetches from the main process by a name, and it answers what it made of them. */

import type { DocNode } from '../doc/types';
import type { Incoming, Ref } from './types';

export type WordsKind = 'markdown' | 'text' | 'html';

/** The text of one note of an exported-notes file. */
export interface NoteText {
  blocks: DocNode[];
  refs: Ref[];
  /** Pictures that could not come. */
  lost: number;
  locked: number;
  plain: boolean;
}

export interface PageRead {
  title: string;
  blocks: DocNode[];
  /** How many letters its words have. */
  letters: number;
  /** It may only show its words once its scripts have run, which are not run here. */
  scripted: boolean;
}

export interface ReadPageCalls {
  /** `words`: in the page, the address they are fetched from. */
  file: (words: string, kind: WordsKind, name: string) => Promise<Incoming & { plain: boolean }>;
  note: (words: string) => Promise<NoteText>;
  web: (words: string, url: string) => Promise<PageRead>;
}
