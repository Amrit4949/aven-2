/* Letters that the browser takes for one. After a halant the next letter belongs to the one before it: ज्सं is one
   sign to the browser, written by two presses or two words that meet. It does not let a caret stand inside such a
   sign: what is written there goes behind the sign, or over it, and letters are lost. */

const signs = new Intl.Segmenter();
/** A sign is never longer than this. */
const REACH = 40;
/** Nor a word than this. */
const LONGEST = 400;

/** The halants of the scripts of India, one a joiner may follow. */
const HALANT = /[\u094d\u09cd\u0a4d\u0acd\u0b4d\u0bcd\u0c4d\u0ccd\u0d4d]\u200d?$/;
export const endsInHalant = (text: string): boolean => HALANT.test(text.slice(-2));

/** Whether the browser sees one sign where `before` ends and `after` begins. */
export function joined(before: string, after: string): boolean {
  // Only what stands near counts: a line may be very long, and this is asked at every key.
  const [near, next] = [before.slice(-REACH), after.slice(0, REACH)];
  if (!/^[\p{L}\p{M}\u200c\u200d]/u.test(next) || !/[\p{L}\p{M}\u200c\u200d]$/u.test(near)) return false;
  // Any letter after a halant, a vowel too: the browser goes further here than the rules of Unicode.
  if (endsInHalant(near) && /^\p{Lo}/u.test(next)) return true;
  return signs.segment(near + next).containing(near.length)?.index !== near.length;
}

/** How long the first sign of `text` is. */
export function firstSign(text: string): number {
  const [first] = signs.segment(text.slice(0, REACH));
  return first?.segment.length ?? 0;
}

/** How much one Backspace takes away at the end of `text`: an emoji as a whole, of a letter of Hindi the last sign,
    as everywhere else in a note. Never half a sign. */
export function lastSign(text: string): number {
  const last = Array.from(signs.segment(text)).at(-1)?.segment ?? '';
  if (/[\p{Extended_Pictographic}\p{Regional_Indicator}\u20e3]/u.test(last)) return last.length;
  return Array.from(last).at(-1)?.length ?? 0;
}

/** What a key does at a caret: it writes `text`, or rubs out a sign or a whole word before or after it. */
export type Press = { text: string } | { back: boolean; word: boolean };

const word = { before: /[\p{L}\p{M}\p{N}\u200c\u200d]+\s*$/u, after: /^\s*[\p{L}\p{M}\p{N}\u200c\u200d]+/u };

/** What Aven has to do itself for a key, because the browser would do it at another place: how much goes before
    the caret and after it. Null if the browser can be left to it. */
export function byHand(before: string, after: string, press: Press): { back: number; ahead: number } | null {
  let back = 0;
  let ahead = 0;
  if ('text' in press) before += press.text;
  else if (press.back) {
    back = press.word ? (word.before.exec(before.slice(-LONGEST))?.[0].length ?? 0) : lastSign(before.slice(-REACH));
  } else {
    ahead = press.word ? (word.after.exec(after.slice(0, LONGEST))?.[0].length ?? 0) : firstSign(after);
  }
  const now = 'text' in press ? before.slice(0, before.length - press.text.length) : before;
  // The caret stands inside a sign, or would stand in one afterwards.
  if (!joined(now, after) && !joined(before.slice(0, before.length - back), after.slice(ahead))) return null;
  return { back, ahead };
}
