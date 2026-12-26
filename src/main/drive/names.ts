/* The names of files and folders in the Drive copy. They come from titles and names of notebooks, so they can be
   anything, and have to be names that Windows takes, that a person knows again, and that stay under its limit for a
   whole path. Two names that look the same count as one. */

import { dayOf, longDay } from '../../shared/text/days';

/** What a file is called while it is being written. */
export const PART = '.part-aven';
/** Aven's own corner of the copy, and what else stands beside the notebooks. */
export const OWN = '_aven';
export const README = 'Read me first.txt';

/** A whole path stays under this, with room for the ending of a file that is being written. */
const PATH = 240;
const SIGNS = 80;
/** A name longer than 255 bytes cannot be on a USB stick or disk of Linux, and Hindi takes three for each sign. */
const BYTES = 228;
/** " (999)", ".md" and the ending above. */
const ENDS = 6 + 3 + PART.length;
const TRASH = `${OWN}/trash/2026-12-26/`.length;
/** The longest of Aven's own names, moved to the trash there. */
const LEAST_ROOM = TRASH + `drawing-${'0'.repeat(40)}-99.json`.length + ENDS;

const signs = new Intl.Segmenter();
/** Signs without width that turn a name round on screen or stand in it unseen. The two joiners belong to words. */
const UNSEEN = /[\u00ad\u061c\u180e\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g;
/** Names Windows keeps for itself, alone and before a dot, and files that Drive passes over. */
const KEPT = /^(con|prn|aux|nul|com[\d¹²³]|lpt[\d¹²³]|conin\$|conout\$|clock\$) *(\.|$)|^(desktop\.ini|thumbs\.db)$/i;

/** A name as it is compared: capitals, joiners and other signs without width do not make another name. */
export const nameKey = (name: string): string =>
  name
    .normalize('NFC')
    .replace(/\p{Cf}/gu, '')
    .normalize('NFC')
    .toUpperCase()
    .toLowerCase();

/** The words as a name; empty if nothing of them can be in one. */
export function cleanName(text: string, units = 255): string {
  const whole = text
    .slice(0, 4000)
    .toWellFormed()
    .replace(/\ufffd/g, '')
    .replace(UNSEEN, '')
    .normalize('NFC')
    .replace(/[<>:"/\\|?*\p{Cc}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  let out = '';
  let count = 0;
  let bytes = 0;
  for (const { segment } of signs.segment(whole)) {
    bytes += Buffer.byteLength(segment);
    if (count >= SIGNS || bytes > BYTES || out.length + segment.length > units) break;
    out += segment;
    count += 1;
  }
  // One sign may be longer than any name: a letter with hundreds of marks on it.
  if (!out)
    out = Array.from(whole.slice(0, Math.min(units, 60)))
      .join('')
      .toWellFormed()
      .replace(/\ufffd/g, '');
  // Drive takes "~$…" for a file that a program is working on, and leaves it here.
  out = out.replace(/^~+(?=\$)/, '').replace(/[. ]+$/, '');
  return KEPT.test(out) ? `_${out}` : out;
}

/** How much of a name there is room for in this folder of the computer. Null: its own path is too long already. */
export function roomIn(root: string): { folder: number; note: (folder: string) => number } | null {
  const room = PATH - 1 - root.length - 1;
  if (room < LEAST_ROOM) return null;
  return {
    folder: Math.min(60, Math.floor((room - ENDS) / 2) - 1),
    note: (folder) => Math.min(room - folder.length - 1, room - TRASH) - ENDS - 1,
  };
}

/** What the file of a note is called, without number and ending: its title, else its first line, else its day. */
export const noteName = (note: { title: string; firstLine: string; createdAt: number }, units?: number): string =>
  cleanName(note.title, units) || cleanName(note.firstLine, units) || `Untitled ${longDay(dayOf(note.createdAt))}`;
export const folderName = (notebook: string, units?: number): string =>
  cleanName(notebook, units) || 'Untitled notebook';

/** Whether a file that was called so once may keep its name: it is this name, or this name with a number. */
export const keepsName = (now: string, wanted: string): boolean =>
  now === wanted || (now.startsWith(wanted) && /^ \(\d{1,3}\)$/.test(now.slice(wanted.length)));

/** The name, or the name with the first number that is free: "Money Bill (2)". `taken` is asked with `nameKey`
    and with the name. */
export function freeName(wanted: string, taken: (key: string, name: string) => boolean): string {
  for (let n = 1; n < 1000; n += 1) {
    const name = n === 1 ? wanted : `${wanted} (${n})`;
    if (!taken(nameKey(name), name)) return name;
  }
  throw new Error('No name is free');
}
