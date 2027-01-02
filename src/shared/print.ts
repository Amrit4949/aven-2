/* What the window, the main process and the print page tell each other. A note goes onto paper as it stands in the
   library: nothing here is ever written back. */

import type { Why } from './api';
import type { NoteDoc } from './doc/types';
import type { Refused } from './drive';

/** Hidden answers on paper: in their place, left out, or all of them after the last note. */
export type AnswersHow = 'shown' | 'hidden' | 'end';
export interface PrintOptions {
  /** Letters, in points. */
  size: number;
  answers: AnswersHow;
  /** What the pen put on words and pictures. */
  marks: boolean;
  black: boolean;
  /** A list of the notes in front, when there are several. */
  list: boolean;
}
export const PRINT_SIZES = [10, 11, 12, 13, 14];
export const PRINT_START: PrintOptions = { size: 11, answers: 'shown', marks: true, black: false, list: true };

/** What was kept or sent, as far as it can be believed. */
export function printOptions(value: unknown): PrintOptions {
  const v = (typeof value === 'object' && value !== null ? value : {}) as Partial<PrintOptions>;
  return {
    size: PRINT_SIZES.includes(v.size!) ? v.size! : PRINT_START.size,
    answers: v.answers === 'hidden' || v.answers === 'end' ? v.answers : 'shown',
    marks: v.marks !== false,
    black: v.black === true,
    list: v.list !== false,
  };
}

export interface PrintComment {
  id: string;
  quote: string;
  text: string;
  done: boolean;
}
export interface PrintNote {
  /** Empty: the note has no title, and none is printed over it. */
  title: string;
  /** What the list in front and the answers at the end call it. */
  name: string;
  font: 'sans' | 'serif' | 'mono';
  /** Letter spacing in hundredths of an em; 0: the usual. */
  spacing: number;
  /** More room between blocks. */
  room: boolean;
  doc: NoteDoc;
  comments: PrintComment[];
  /** What the notes it links to are called today, by their id. */
  links: Record<string, string>;
  /** By `headingKey`: the words today of the headings that links name. */
  headings: Record<string, string>;
}
export interface PrintHead {
  /** The name of the whole: of the note, or of the notebook. */
  title: string;
  /** The names of all notes, for the list in front; null for none. */
  front: string[] | null;
  /** Several notes: the answers at the end say which note they belong to. */
  several: boolean;
}

/** What the window draws as the preview: the first notes, and how many there are. */
export interface PrintPreview {
  head: PrintHead;
  notes: PrintNote[];
  total: number;
}

/** How long a picture may be on a page, in mm: A4 less its margins, with room for a caption. */
export const TALLEST_MM = 245;

/** What the hidden page answers to. */
export interface PrintPageCalls {
  start: (head: PrintHead, options: PrintOptions) => void;
  add: (note: PrintNote) => void;
  /** Puts in the answers of the end, and waits for every letter shape and picture. */
  finish: () => Promise<void>;
}

export type PrintDone =
  | { how: 'saved'; name: string }
  | { how: 'printed' }
  | { how: 'cancelled' }
  | { how: 'stopped' }
  /** Nothing is written into this folder. */
  | { how: 'refused'; why: Refused }
  | { how: 'wrong'; why: Why };

/** Why nothing was written into a folder that was chosen, and what to do. */
export const NO_FOLDER: Record<Refused, string> = {
  old: 'Nothing was written: that folder is the old Aven’s. Choose another folder.',
  inside: 'Nothing was written: that folder holds a copy of your notes. Choose another folder.',
  own: 'Nothing was written: that is Aven’s own folder. Choose another folder.',
  data: 'Nothing was written: that folder holds the library of the old Aven. Choose another folder.',
};
