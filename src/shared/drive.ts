/* The Drive copy, as both sides of the door know it: how it stands, and the words for that. */

import type { Why } from './api';

/** `waiting`: the folder is not there, as when Drive is not running. `other`: the folder holds the copy of another
    library, or none. `long`: its path is too long for the files in it. `held`: another program holds a file, or a
    file cannot be read now. `newer`: the folder holds an earlier copy of this library, with notes that are not here
    or are newer than here. */
export type CopyDoing =
  'off' | 'copied' | 'writing' | 'waiting' | 'full' | 'other' | 'long' | 'held' | 'newer' | 'trouble';

/** Why "Aven Library" may not lie in a folder. `old`: it is the folder the old Aven writes to, or inside it. `inside`:
    it is a copy already, or inside one. `own`: Aven's own folder. `data`: that of the old Aven's library. */
export type Refused = 'old' | 'inside' | 'own' | 'data';

/** `ask`: the system's dialog. `found`: Google Drive on this computer. `above`: the folder over the one that was
    refused. `sure`: the same once more, though another computer wrote it last. */
export type ChooseHow = 'ask' | 'found' | 'above' | 'sure';

/** What came of choosing a folder. Nothing was written, but for `on`. */
export type Chosen =
  | { how: 'on'; inDrive: boolean }
  | { how: 'cancelled' }
  | { how: 'long' }
  /** `above`: the nearest folder above it that can be used. */
  | { how: Refused; above: string | null }
  /** The folder holds the library of another computer, or one that cannot be told whose it is. */
  | { how: 'other'; computer: string | null }
  /** It is the copy of this library, and another computer wrote it last. */
  | { how: 'moved'; computer: string }
  | { how: 'wrong'; why: Why };

/** A file in the copy that someone else had changed, and where in the trash there it lies now. */
export interface Theirs {
  path: string;
  now: string;
  at: number;
}
export interface CopyState {
  doing: CopyDoing;
  /** Since when it has been so. */
  since: number;
  /** Notes and files that are in the copy, and notes that still have to be written. */
  notes: number;
  pictures: number;
  toGo: number;
  lastAt: number | null;
  theirs: Theirs[];
  /** Where "Aven Library" lies, also while the copy is off; null if none was chosen yet. */
  folder: string | null;
  inDrive: boolean;
  /** Something has waited for more than a day. */
  behind: boolean;
  /** Pictures and files that are missing or damaged in the library, so that they cannot be copied. */
  missing: number;
}

const count = (n: number, one: string, many: string) => `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;
const clock = (at: number) => {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** What stands in Settings: how it is, and what can be done about it. */
export function copyWords(s: CopyState): { what: string; todo: string } {
  const togo = `${count(s.toGo, 'note', 'notes')} to go`;
  switch (s.doing) {
    case 'off':
      return { what: 'No copy is kept.', todo: '' };
    case 'waiting':
      return {
        what: `Waiting for the folder since ${clock(s.since)}.`,
        todo: 'If Google Drive is not running, start it. Aven looks again every minute.',
      };
    case 'full':
      return {
        what: `There is no room for the copy. ${togo}.`,
        todo: 'Free some space there. Aven tries again every hour. Your notes here are safe.',
      };
    case 'other':
      return {
        what: 'The folder does not hold the copy of this library, so nothing is written to it.',
        todo: 'Choose the folder again.',
      };
    case 'newer':
      return {
        what: 'The folder holds notes that are not here, or are newer than here. They are not written over.',
        todo: 'Bring them back first, with "Bring back" below. Then the copy goes on by itself.',
      };
    case 'long':
      return { what: 'The folder lies too deep inside other folders.', todo: 'Choose one with a shorter path.' };
    case 'held':
      return {
        what: `Some files cannot be written now. ${togo}.`,
        todo: 'Another program may be using them, or the computer is offline. Aven tries again every five minutes.',
      };
    case 'trouble':
      return { what: `The copy could not be written. ${togo}.`, todo: 'Aven tries again every five minutes.' };
    case 'writing':
      return { what: `${togo}.`, todo: '' };
    case 'copied': {
      if (s.toGo) return { what: `${togo}.`, todo: '' };
      const last = s.lastAt === null ? '' : `, last at ${clock(s.lastAt)}`;
      return {
        what: `Everything is copied. ${count(s.notes, 'note', 'notes')}, ${count(s.pictures, 'picture', 'pictures')}${last}.`,
        todo: '',
      };
    }
  }
}
