/* The words for each reason, used by the window and by the main process. */

import type { Recovered, Why } from './api';

/** How the library says that there is no such note, as against one that could not be read. */
export const NO_NOTE = 'No note';

/** To stand inside a sentence: "The daily safety copy failed: the disk is full." */
export const PLAIN: Record<Why, string> = {
  full: 'the disk is full',
  damaged: 'the library file is damaged',
  locked: 'the file is held by another program, or may not be written to',
  missing: 'the file cannot be reached',
  other: 'something went wrong',
};

/** For something asked of the library that did not happen. */
export const couldNot = (why: Why): string =>
  `That could not be done: ${PLAIN[why]}.` +
  (why === 'damaged' ? ' Close Aven and open it again: it will offer to mend the library.' : '');

/** For the bar that stands while words cannot be saved: what happened, then what to do. */
export const UNSAVED: Record<Why, { what: string; todo: string }> = {
  full: {
    what: 'The disk is full. Your last words are only in this window until there is room.',
    todo: 'Free some space on this computer. Aven keeps trying.',
  },
  damaged: {
    what: 'The library file is damaged. Your last words are only in this window.',
    todo: 'Copy them to another place, then close Aven and open it again: it will offer to mend the library.',
  },
  locked: {
    what: 'Aven cannot write to its library. Your last words are only in this window until it can.',
    todo: 'Another program may be holding the file, or it may not be written to. Close that program. Aven keeps trying.',
  },
  missing: {
    what: 'Aven cannot reach its library file. Your last words are only in this window.',
    todo: 'If it is on a drive that was taken out, put it back. Aven keeps trying.',
  },
  other: {
    what: 'Aven could not save. Your last words are only in this window.',
    todo: 'Aven keeps trying. If this stays, copy the words to another place.',
  },
};

/** "21 December", and the year when it is not this one. */
export function dayName(day: string, now = new Date()): string {
  const date = new Date(`${day}T12:00`);
  const year = date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' as const };
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', ...year });
}

const count = (n: number, one: string, many: string) => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;

/** What came of a mending, in sentences. Nothing is called "0 lost" unless that can be known. */
export function mendedLines(r: Recovered): string[] {
  const from = r.day ? `${count(r.fromCopy, 'note', 'notes')} from the copy of ${dayName(r.day)}` : null;
  if (r.read === 'none' || r.read === 'gone') {
    const kept =
      r.read === 'gone'
        ? 'There was no damaged file to fetch from, so anything written after the copy is not here.'
        : 'Nothing could be read from the damaged file. What was written after the copy is only in that file, which is kept.';
    return [`${from ?? 'No notes'}.`, kept];
  }
  const fetched = r.day
    ? `${count(r.newer, 'newer one', 'newer ones')} saved from the damaged library`
    : `${count(r.newer, 'note', 'notes')} fetched from the damaged library`;
  const lines = [`${[from, fetched, `${r.lost.toLocaleString('en-IN')} lost`].filter(Boolean).join(', ')}.`];
  if (r.asInCopy)
    lines.push(
      `${count(r.asInCopy, 'note', 'notes')} could not be read there and ${r.asInCopy === 1 ? 'is' : 'are'} as in the copy.`,
    );
  if (r.read === 'part')
    lines.push('Parts of the damaged file could not be read, so something newer may be missing. The file is kept.');
  else lines.push('The damaged file is kept beside the library.');
  return lines;
}

/** Said in place of a note that holds a kind of thing which only a newer Aven knows. */
export const UNKNOWN =
  'This note holds something that this Aven does not know. A newer Aven can open it. Nothing in it was changed.';
