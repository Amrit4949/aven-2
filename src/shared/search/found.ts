/* Why a note was found: its words with the found ones between two signs, which the window turns into <mark>.
   The text is only ever text. The two signs are taken out of everything the search keeps, so a note that holds
   them itself cannot set a mark of its own.

   A found word is marked whole, and text is cut only between whole letters: in Hindi a letter with its signs,
   or joined letters such as क्षे, is one letter. */

import { joined } from '../text/clusters';

export const OPEN = '\u0002';
export const CLOSE = '\u0003';

export interface Found {
  /** The title with its found words marked; null when none of them is in it. */
  title: string | null;
  /** The words round the first found one, marked; null when only the title has them. */
  text: string | null;
  /** Where the words of `text` stand. */
  in: 'words' | 'picture' | 'tags';
}

/** As the search keeps it: without the two signs. */
export const withoutSigns = (text: string): string => text.replaceAll(OPEN, ' ').replaceAll(CLOSE, ' ');

/** The marked string as its parts, in order. */
export function pieces(marked: string): { text: string; mark: boolean }[] {
  const [first = '', ...rest] = marked.split(OPEN);
  const out = [{ text: first, mark: false }];
  for (const part of rest) {
    const [word = '', ...after] = part.split(CLOSE);
    out.push({ text: word, mark: true }, { text: after.join(''), mark: false });
  }
  return out.filter((p) => p.text);
}

type Span = [from: number, to: number];

function read(marked: string): { text: string; spans: Span[] } {
  let text = '';
  const spans: Span[] = [];
  for (const p of pieces(marked)) {
    if (p.mark) spans.push([text.length, text.length + p.text.length]);
    text += p.text;
  }
  return { text, spans };
}

function write(text: string, spans: Span[], from = 0, to = text.length): string {
  let out = '';
  let at = from;
  for (const [a, b] of spans) {
    if (b <= at || a >= to) continue;
    out += text.slice(at, Math.max(at, a)) + OPEN + text.slice(Math.max(at, a), Math.min(b, to)) + CLOSE;
    at = Math.min(b, to);
  }
  return out + text.slice(at, to);
}

/** What a word is made of: letters, the signs that hang on them, figures, and the two signs without width. */
const OF_A_WORD = /[\p{L}\p{M}\p{N}\u200c\u200d]/u;
const ofWord = (text: string, i: number): boolean =>
  i >= 0 && i < text.length && OF_A_WORD.test(String.fromCodePoint(text.codePointAt(i)!));
const before = (text: string, i: number): number => (/[\udc00-\udfff]/.test(text[i - 1] ?? '') ? i - 2 : i - 1);

/** Each mark widened to the whole word it stands in, and those that then meet made one. */
function whole(text: string, spans: Span[]): Span[] {
  const out: Span[] = [];
  for (let [a, b] of spans) {
    if (ofWord(text, a)) while (a > 0 && ofWord(text, before(text, a))) a = before(text, a);
    if (ofWord(text, before(text, b))) while (ofWord(text, b)) b += text.codePointAt(b)! > 0xffff ? 2 : 1;
    const last = out.at(-1);
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

export const wholeWords = (marked: string): string => {
  const { text, spans } = read(marked);
  return write(text, whole(text, spans));
};

const letters = new Intl.Segmenter();
/** Whether the text can be cut at `i` without cutting a letter in two. */
function betweenLetters(text: string, i: number): boolean {
  if (i <= 0 || i >= text.length) return true;
  const from = Math.max(0, i - 40);
  const near = letters.segment(text.slice(from, i + 40)).containing(i - from);
  return near?.index === i - from && !joined(text.slice(0, i), text.slice(i));
}

/** How much stands before the first found word, and how much after it, in units of the text. */
const LEAD = 30;
const REST = 80;

/** The stretch round the first mark, cut at a space where there is one, else between two letters. */
export function around(marked: string): string {
  const { text, spans } = read(marked);
  const marks = whole(text, spans);
  const [first] = marks;
  if (!first) return marked.replace(/\s+/g, ' ').trim();
  let from = 0;
  if (first[0] > LEAD) {
    const space = text.slice(first[0] - LEAD, first[0]).search(/\s/);
    if (space >= 0) from = first[0] - LEAD + space + 1;
    else for (from = first[0] - LEAD; !betweenLetters(text, from);) from -= 1;
  }
  let to = text.length;
  const end = Math.max(first[1], first[0] + REST);
  if (end < text.length) {
    const space = text.slice(first[1], end + 1).search(/\s\S*$/);
    if (space >= 0) to = first[1] + space;
    else for (to = end; !betweenLetters(text, to);) to += 1;
  }
  const cut = write(text, marks, from, to).replace(/\s+/g, ' ').trim();
  return `${from > 0 && !cut.startsWith('…') ? '…' : ''}${cut}${to < text.length && !cut.endsWith('…') ? '…' : ''}`;
}

/** Small letters, each as long as the letter it stands for, so that a place in one is a place in the other. */
const small = (text: string): string =>
  Array.from(text, (c) => (c.toLowerCase().length === c.length ? c.toLowerCase() : c)).join('');

/** The text with every place of these words marked, also inside a word, which is then marked whole. Null when
    none of them is in it. Both sides are taken as they come: the caller gives them in NFC. */
export function markWords(text: string, words: string[]): string | null {
  const low = small(text);
  const spans: Span[] = [];
  for (const word of words) {
    const sought = small(word);
    if (!sought) continue;
    for (let i = low.indexOf(sought); i >= 0 && spans.length < 500; i = low.indexOf(sought, i + sought.length))
      spans.push([i, i + sought.length]);
  }
  if (!spans.length) return null;
  spans.sort((a, b) => a[0] - b[0]);
  return write(text, whole(text, spans));
}
