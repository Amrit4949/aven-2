/* Where the Hindi of a line stands. Letter spacing must pass over it: room between the letters of Devanagari breaks
   the line along their top, and a word falls into pieces. A run begins with a Devanagari sign and takes all that
   follows until a letter or a figure of another script: the spaces between Hindi words too, so that a line of Hindi
   is set exactly as without letter spacing. */

const SIGNS = '\\u0900-\\u097f\\ua8e0-\\ua8ff\\u1cd0-\\u1cff';
const RUN = new RegExp(`[${SIGNS}](?:[${SIGNS}]|[^\\p{L}\\p{N}])*`, 'gu');
const ANY = new RegExp(`[${SIGNS}]`, 'u');
const ALL = new RegExp(`[${SIGNS}]`, 'gu');

export function devanagariRuns(text: string): { from: number; to: number }[] {
  if (!ANY.test(text)) return [];
  return Array.from(text.matchAll(RUN), (m) => ({ from: m.index, to: m.index + m[0].length }));
}

/** Whether a line has Hindi and no letter of another script. */
export const onlyDevanagari = (text: string): boolean => ANY.test(text) && !/\p{L}/u.test(text.replace(ALL, ''));
