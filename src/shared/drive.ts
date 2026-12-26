/* The Drive copy, as both sides of the door know it: how it stands, and the words for that. */

/** `waiting`: the folder is not there, as when Drive is not running. `other`: the folder holds the copy of another
    library, or none. `long`: its path is too long for the files in it. `held`: another program holds a file, or a
    file cannot be read now. */
export type CopyDoing = 'off' | 'copied' | 'writing' | 'waiting' | 'full' | 'other' | 'long' | 'held' | 'trouble';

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
