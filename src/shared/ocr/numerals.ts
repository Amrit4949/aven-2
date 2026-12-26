/* Hindi numerals. Reading both languages at once, the reader takes one Hindi number in fourteen for something else, and
   is as sure of it as of any word: "०७" for "oly", "३" for "3", "५३" for "43". Reading in Hindi alone it knows them, but
   turns English into nonsense. So a picture with Hindi on it is read a second time in Hindi alone, and what that says
   counts at one kind of place only: a short word in a line of Hindi, where it sees nothing but Hindi figures. Measured
   on made-up slides, with the English numbers and short English words in such lines: see docs/progress.md, phase 09. */

/** A word as the reader gives it, and where it stands in the picture. */
export interface ReadWord {
  text: string;
  confidence: number;
  bbox: { x0: number; y0: number; x1: number; y1: number };
}
export interface ReadLine {
  words: ReadWord[];
}

/** No number on a slide is longer than this, nor what one is taken for. */
const LONGEST = 6;
/** Less sure than this, the second reading says nothing. */
const SURE = 60;
const HINDI = /[\u0904-\u0963\u0971-\u097f]/;
const LATIN = /\p{Script=Latin}/u;
const FIGURES = /^[०-९]+$/;
/** What ००, ०४, ०६, ०७, ०८ and ७० turn into. In small letters, as they come, none of these is a word, and no other
    letters are ever taken away: "go" may be ६० and "vs" may be ४५, but they may also be what they are. */
const NO_WORD = /^(?:o(?:o|g|[yY]|ly?|c)|wo)$/;

/** The letters and figures of a word, without the signs before and after them. */
function apart(text: string): [before: string, core: string, after: string] {
  const [, before = '', core = '', after = ''] = /^([^\p{L}\p{N}]*)(.*?)([^\p{L}\p{M}\p{N}]*)$/su.exec(text) ?? [];
  return [before, core, after];
}

/** Whether this word of a line may be a Hindi number that was taken for something else. */
function doubtful(line: ReadLine, word: ReadWord): boolean {
  const [before, core] = apart(word.text);
  if (HINDI.test(word.text) || FIGURES.test(core) || (core || before).length > LONGEST) return false;
  if (LATIN.test(core) && !NO_WORD.test(core)) return false;
  // In a line of Hindi, or by itself, as in the column of a table. In a line of English nothing is doubted.
  const others = line.words.filter((w) => w !== word);
  return others.some((w) => HINDI.test(w.text)) || !others.some((w) => LATIN.test(w.text));
}

/** Whether a second reading, in Hindi alone, could tell anything. */
export const askAgain = (lines: ReadLine[]): boolean =>
  lines.some((l) => l.words.some((w) => HINDI.test(w.text))) && lines.some((l) => l.words.some((w) => doubtful(l, w)));

/** Whether two words stand at the same place, for the most part. */
function samePlace({ bbox: a }: ReadWord, { bbox: b }: ReadWord): boolean {
  const wide = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
  const high = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
  return high > 0 && wide > Math.min(a.x1 - a.x0, b.x1 - b.x0) / 2;
}

function corrected(line: ReadLine, word: ReadWord, inHindi: ReadWord[]): string {
  if (!doubtful(line, word)) return word.text;
  const [before, core, after] = apart(word.text);
  let there = inHindi.filter((w) => samePlace(word, w));
  // A bullet that was read together with its number is a nought of its own in Hindi.
  if (there.length === 2 && before && there[0]!.text === '०') there = there.slice(1);
  const [other] = there;
  if (there.length !== 1 || !other || other.confidence < SURE) return word.text;
  const [, number] = apart(other.text);
  if (!FIGURES.test(number)) return word.text;
  // A sign by itself is a bullet, unless it is seen to be a figure other than nought.
  if (!core) return number === '०' ? word.text : number;
  return before + number + after;
}

/** The text of a picture out of both readings, line by line. */
export const withNumerals = (lines: ReadLine[], inHindi: ReadLine[]): string => {
  const words = inHindi.flatMap((l) => l.words);
  return lines.map((l) => l.words.map((w) => corrected(l, w, words)).join(' ')).join('\n');
};
