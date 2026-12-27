/* Words quoted from one block, changed where they stand: replaced, formatted or commented, with every mark around them
   kept. A quote is found as it reads (without Markdown's signs), never across two lines of a table or a list, and
   never cutting a letter in two, as a Hindi letter with its signs is one letter. */

import type { Schema } from '@tiptap/pm/model';
import type { DocMark, DocNode } from '../doc/types';
import { withoutJoiners } from '../text/joiners';

/** Why words cannot be changed as asked, said so that the app can ask otherwise. */
export class CannotChange extends Error {}

const TEXTBLOCKS = new Set(['paragraph', 'heading', 'codeBlock', 'detailsSummary']);
const graphemes = new Intl.Segmenter();

const compared = (s: string) => withoutJoiners(s.normalize('NFC'));
/** The words of one line of words, with one sign for each thing that is no words (a picture, a chip). */
const lineOf = (block: DocNode) =>
  (block.content ?? []).map((n) => (n.type === 'text' ? (n.text ?? '') : n.type === 'hardBreak' ? '\n' : '\uFFFC')).join(''); // prettier-ignore

/** The lines of words of a block, in order, each with the way to it. */
function lines(node: DocNode, way: number[] = []): { node: DocNode; way: number[] }[] {
  if (TEXTBLOCKS.has(node.type)) return [{ node, way }];
  return (node.content ?? []).flatMap((n, i) => lines(n, [...way, i]));
}

interface Found {
  way: number[];
  from: number;
  to: number;
}

/** Every place of `words` in the block, in the block's own offsets, whole letters only. */
function places(block: DocNode, words: string): Found[] {
  const sought = compared(words);
  if (!sought) return [];
  const out: Found[] = [];
  for (const { node, way } of lines(block)) {
    const own = lineOf(node);
    // Where each letter of the compared text begins in the block's own text.
    const at = new Map<number, number>();
    let shown = '';
    for (const { segment, index } of graphemes.segment(own)) {
      at.set(shown.length, index);
      shown += compared(segment);
    }
    at.set(shown.length, own.length);
    for (let i = shown.indexOf(sought); i >= 0; i = shown.indexOf(sought, i + 1)) {
      const from = at.get(i);
      const to = at.get(i + sought.length);
      if (from === undefined || to === undefined) continue;
      if (out.length && out.at(-1)!.way === way && from < out.at(-1)!.to) continue;
      out.push({ way, from, to });
    }
  }
  return out;
}

/** The one place meant: the only one, or the `nth` (from 1). */
function place(block: DocNode, words: string, nth: number | undefined): Found {
  const all = places(block, words);
  if (!all.length)
    throw new CannotChange('Those words are not in this block as quoted. Quote them as they read, from one line.');
  if (nth === undefined) {
    if (all.length > 1) throw new CannotChange(`Those words stand ${all.length} times in this block; say which with nth (1 to ${all.length}).`); // prettier-ignore
    return all[0]!;
  }
  if (nth < 1 || nth > all.length) throw new CannotChange(`Those words stand ${all.length} times in this block.`);
  return all[nth - 1]!;
}

const sameMarks = (a?: DocMark[], b?: DocMark[]) => JSON.stringify(a ?? []) === JSON.stringify(b ?? []);

/** The pieces of a line of words, its text cut at `from` and `to`. */
function cutAt(
  content: DocNode[],
  from: number,
  to: number,
): { before: DocNode[]; within: DocNode[]; after: DocNode[] } {
  const before: DocNode[] = [];
  const within: DocNode[] = [];
  const after: DocNode[] = [];
  let at = 0;
  for (const n of content) {
    const length = n.type === 'text' ? (n.text ?? '').length : 1;
    if (at + length <= from) before.push(n);
    else if (at >= to) after.push(n);
    else if (n.type !== 'text') within.push(n);
    else {
      const text = n.text ?? '';
      const [a, b] = [Math.max(0, from - at), Math.min(length, to - at)];
      if (a > 0) before.push({ ...n, text: text.slice(0, a) });
      within.push({ ...n, text: text.slice(a, b) });
      if (b < length) after.push({ ...n, text: text.slice(b) });
    }
    at += length;
  }
  return { before, within, after };
}

/** Text pieces with the same marks, side by side, are one. */
function joined(content: DocNode[]): DocNode[] {
  const out: DocNode[] = [];
  for (const n of content) {
    const last = out.at(-1);
    if (n.type === 'text' && !n.text) continue;
    if (n.type === 'text' && last?.type === 'text' && sameMarks(last.marks, n.marks))
      out[out.length - 1] = { ...last, text: `${last.text}${n.text}` };
    else out.push(n);
  }
  return out;
}

/** The block with the line at `way` given anew. */
function withLine(block: DocNode, way: number[], line: (n: DocNode) => DocNode): DocNode {
  if (!way.length) return line(block);
  const [i, ...rest] = way;
  const content = (block.content ?? []).map((n, k) => (k === i ? withLine(n, rest, line) : n));
  return { ...block, content };
}
const lineAt = (block: DocNode, way: number[]): DocNode => way.reduce((n, i) => n.content![i]!, block);

function withContent(node: DocNode, content: DocNode[]): DocNode {
  const { content: _old, ...rest } = node;
  return content.length ? { ...rest, content } : rest;
}

/** The longest run of whole letters that both begin with, and both end with. */
function common(a: string, b: string): { start: number; end: number } {
  const cuts = (s: string) => [...graphemes.segment(s)].map((x) => x.segment);
  const [x, y] = [cuts(a), cuts(b)];
  let start = 0;
  let i = 0;
  while (i < x.length && i < y.length && x[i] === y[i]) start += x[i++]!.length;
  let end = 0;
  let k = 0;
  while (k < x.length - i && k < y.length - i && x[x.length - 1 - k] === y[y.length - 1 - k]) end += x[x.length - 1 - k++]!.length; // prettier-ignore
  return { start, end };
}

/** What would be lost if words that carry it went: the pen's marks, and the words of a comment. */
const KEPT: Record<string, string> = { ink: 'pen marks', comment: 'a comment', ring: 'a ring' };

export function replaceWords(block: DocNode, words: string, next: string, nth?: number): DocNode {
  if (/[\n\r]/.test(next)) throw new CannotChange('Words stay in one line here. For new lines, write the block anew with edit_note.'); // prettier-ignore
  const found = place(block, words, nth);
  const line = lineAt(block, found.way);
  const own = lineOf(line).slice(found.from, found.to);
  if (own.includes('\uFFFC') || own.includes('\n')) throw new CannotChange('Quote words without a picture, a file, a link to a note or a line break among them.'); // prettier-ignore
  // Only what differs is changed, so that every letter that stays keeps what is on it.
  const { start, end } = common(own, next);
  const [a, b] = [found.from + start, found.to - end];
  const middle = next.slice(start, next.length - end);
  if (a === b && !middle) throw new CannotChange('The words are so already.');
  const { before, within, after } = cutAt(line.content ?? [], a, b);
  let marks: DocMark[];
  if (within.length) {
    marks = within[0]!.marks ?? [];
    if (!within.every((n) => sameMarks(n.marks, marks)))
      throw new CannotChange('Those words are formatted in more than one way. Change one part at a time.');
    const left = [...before, ...after].flatMap((n) => n.marks ?? []).map((m) => JSON.stringify(m));
    const gone = middle ? undefined : marks.find((m) => KEPT[m.type] && !left.includes(JSON.stringify(m)));
    if (gone) throw new CannotChange(`Those words carry ${KEPT[gone.type]}, which would go with them. Change the words instead of taking them out.`); // prettier-ignore
  } else {
    // Put in between two letters: it takes what both have, as words typed there would.
    const [left, right] = [before.at(-1)?.marks ?? [], after[0]?.marks ?? []];
    marks = left.filter((m) => right.some((r) => JSON.stringify(r) === JSON.stringify(m)));
    if (!after.length) marks = left.filter((m) => !['comment', 'ink', 'ring', 'link', 'code'].includes(m.type));
  }
  const put: DocNode[] = middle ? [{ type: 'text', text: middle, ...(marks.length ? { marks } : {}) }] : [];
  const content = joined([...before, ...put, ...after]);
  return withLine(block, found.way, (n) => withContent(n, content));
}

export const FORMATS = ['bold', 'italic', 'underline', 'strike', 'highlight', 'superscript', 'subscript', 'code', 'link'] as const; // prettier-ignore
export type Format = (typeof FORMATS)[number];
const WORDS: Record<string, string> = {
  bold: 'bold', italic: 'italic', underline: 'underlined', strike: 'struck through', highlight: 'highlighted',
  superscript: 'small letters above', subscript: 'small letters below', code: 'code', link: 'a link', comment: 'a comment',
  ring: 'ringed', ink: 'pen marks', textStyle: 'a colour or size',
}; // prettier-ignore

/** The mark put on top of what a piece of text has. Refused where the editor would take another off for it. */
function marked(schema: Schema, marks: DocMark[], add: DocMark): DocMark[] {
  const made = marks.map((m) => schema.mark(m.type, m.attrs ?? null));
  const set = schema.mark(add.type, add.attrs ?? null).addToSet(made);
  const lost = marks.find((m) => m.type !== add.type && !set.some((s) => s.type.name === m.type));
  const inSet = set.some((s) => s.type.name === add.type);
  if (lost || !inSet) throw new CannotChange(`Those words are ${WORDS[lost?.type ?? 'code']}, which cannot go together with ${WORDS[add.type]}.`); // prettier-ignore
  // Clashes that the schema allows but the editor does not make: letters both raised and lowered.
  const other = { superscript: 'subscript', subscript: 'superscript' }[add.type as 'superscript'];
  if (other && marks.some((m) => m.type === other)) throw new CannotChange(`Those words are ${WORDS[other]} already.`);
  return set.map((m) => (m.type.name === add.type ? add : marks.find((x) => x.type === m.type.name && JSON.stringify(schema.mark(x.type, x.attrs ?? null).attrs) === JSON.stringify(m.attrs))!)); // prettier-ignore
}

export interface FormatAsk {
  words: string;
  nth?: number;
  mark: DocMark;
  /** Takes the format off instead. */
  off?: boolean;
}

/** Puts a mark on quoted words, or takes it off. Code lines take no marks. */
export function markWords(block: DocNode, ask: FormatAsk, schema: Schema): DocNode {
  const found = place(block, ask.words, ask.nth);
  const line = lineAt(block, found.way);
  if (line.type === 'codeBlock') throw new CannotChange('A block of code takes no formatting.');
  const { before, within, after } = cutAt(line.content ?? [], found.from, found.to);
  const texts = within.filter((n) => n.type === 'text');
  if (!texts.length) throw new CannotChange('Quote words, not only a picture or a chip.');
  const type = ask.mark.type;
  const has = (n: DocNode) =>
    (n.marks ?? []).some(
      (m) => m.type === type && (ask.off || type === 'underline' || JSON.stringify(m.attrs) === JSON.stringify(ask.mark.attrs)), // prettier-ignore
    );
  if (ask.off && !texts.some(has)) throw new CannotChange(`Those words are not ${WORDS[type]}.`);
  if (!ask.off && texts.every(has)) throw new CannotChange(`Those words are ${WORDS[type]} already.`);
  const changed = within.map((n): DocNode => {
    if (n.type !== 'text') return n;
    let marks = n.marks ?? [];
    if (ask.off) marks = marks.filter((m) => m.type !== type);
    else if (!has(n)) marks = marked(schema, marks, ask.mark);
    const { marks: _old, ...rest } = n;
    return marks.length ? { ...rest, marks } : rest;
  });
  return withLine(block, found.way, (n) => withContent(n, joined([...before, ...changed, ...after])));
}
