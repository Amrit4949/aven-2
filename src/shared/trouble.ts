/* The words for each reason, used by the window and by the main process. */

import type { Why } from './api';

/** To stand inside a sentence: "The daily safety copy failed: the disk is full." */
export const PLAIN: Record<Why, string> = {
  full: 'the disk is full',
  damaged: 'the library file is damaged',
  locked: 'the file is held by another program, or may not be written to',
  missing: 'the file cannot be reached',
  other: 'something went wrong',
};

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
