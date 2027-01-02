/* Made-up notes with every kind of block and mark in them, and with all the signs that Markdown and HTML read as
   something else. The same `seed` gives the same note. */

import type { DocMark, DocNode, NoteDoc } from '../../src/shared/doc/types';
import { packPoints } from '../../src/shared/ink/points';

export function dice(seed: number) {
  let s = seed || 1;
  const rnd = (n: number): number => {
    s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
    return Math.floor((s / 0x80000000) * n);
  };
  return { rnd, pick: <T>(from: readonly T[]): T => from[rnd(from.length)]! };
}

const WORDS = [
  'Money', 'Bill', 'Article', '110', 'the', 'संविधान', 'क्\u200dषेत्र', 'राष्ट्रपति', 'é', 'लोक सभा', '०७', 'snake_case', 'a_', '_b', '*', '**', '__',
  '`', '``', '```', '~', '~~', '~10%', '==', '===', '#', '##', '# x', '-', '- y', '+', '1.', '2)', '12. z', '>', '> q', '|', '\\|', '\\', '\\\\', '<', '< 5',
  '<b>', '</details>', '<!-- c', '-->', '&', '&amp;', '&lt;', '&#65;', '[', ']', '[a]', '[a](b)', '[ ]', '[x]', '[^1]', '[a]: b', '![a](b)', '(', ')', '!', '---',
  '***', ':---:', '"quoted"', "it's", '👨\u200d👩\u200d👧', '👍🏽', 'https://example.org/a_b?c=d&e=f_', 'C#', '$x$', '^^', '=', '.', ',', '…', '₹ 500', '|---|', '\t',
]; // prettier-ignore
const SPACE = [' ', ' ', ' ', '', '  '];

export function randomNote(
  seed: number,
  files: string[] = [],
  notes: string[] = [],
): { doc: NoteDoc; comments: string[] } {
  const { rnd, pick } = dice(seed);
  const comments: string[] = [];
  const say = (most = 6): string => {
    let out = '';
    for (let i = 0, n = 1 + rnd(most); i < n; i += 1) out += pick(WORDS) + pick(SPACE);
    return out || 'x';
  };
  const mark = (): DocMark =>
    pick<() => DocMark>([
      () => ({ type: 'bold' }),
      () => ({ type: 'bold' }),
      () => ({ type: 'italic' }),
      () => ({ type: 'strike' }),
      () => ({ type: 'underline', attrs: { color: pick([null, 'red']) } }),
      () => ({ type: 'code' }),
      () => ({ type: 'highlight', attrs: { color: pick(['yellow', 'green']) } }),
      () => ({ type: 'superscript' }),
      () => ({ type: 'subscript' }),
      () => ({ type: 'textStyle', attrs: { size: pick([null, 20]), color: pick([null, 'red', 'grey']) } }),
      () => ({ type: 'link', attrs: { href: pick(['https://example.org/a(b)', 'mailto:a@example.org']) } }),
      () => ({ type: 'ring', attrs: { color: 'red' } }),
      () => ({ type: 'ink', attrs: { id: 'i', color: 'red', strokes: [] } }),
      () => {
        const id = `c${comments.length}-${seed}`;
        comments.push(id);
        return { type: 'comment', attrs: { id } };
      },
    ])();
  const marks = (): { marks?: DocMark[] } => {
    const all = Array.from({ length: pick([0, 0, 1, 1, 2, 3]) }, mark);
    const own = all.filter((m, i) => all.findIndex((x) => x.type === m.type) === i);
    return own.length ? { marks: own } : {};
  };
  const inline = (): DocNode[] =>
    Array.from({ length: rnd(6) }, () =>
      pick<() => DocNode>([
        () => ({ type: 'text', text: say(), ...marks() }),
        () => ({ type: 'text', text: say(), ...marks() }),
        () => ({ type: 'text', text: say(), ...marks() }),
        () => ({ type: 'hardBreak' }),
        () => ({ type: 'picture', attrs: { id: pick([null, 'gone', ...files]), src: pick([null, 'https://example.org/x.png']), caption: pick(['', say()]), ink: null } }),
        () => ({ type: 'attachment', attrs: { id: pick(['gone', ...files]), name: `${pick(['notes', 'सूची', 'a|b'])}.pdf` } }),
        () => ({ type: 'recording', attrs: { id: pick(['gone', ...files]), name: 'lecture 3' } }),
        () => ({ type: 'noteLink', attrs: { id: pick(['gone', ...notes]), title: say(3), anchor: null, label: pick([null, say(2)]) } }),
      ])(),
    ); // prettier-ignore
  const paragraph = (): DocNode => ({ type: 'paragraph', attrs: { bid: `b${rnd(1e6)}` }, content: inline() });
  const several = (deep: number, most = 3): DocNode[] => Array.from({ length: 1 + rnd(most) }, () => block(deep + 1));
  const text = (): DocNode[] => [{ type: 'text', text: say() }];
  const block = (deep: number): DocNode => {
    const flat: (() => DocNode)[] = [
      paragraph,
      paragraph,
      paragraph,
      () => ({ type: 'heading', attrs: { level: 1 + rnd(3) }, content: inline() }),
      () => ({ type: 'codeBlock', attrs: { language: pick([null, 'ts']) }, content: [{ type: 'text', text: `${say()}\n\n${say()}` }] }),
      () => ({ type: 'horizontalRule' }),
      () => ({ type: 'contents', attrs: { look: pick(['numbers', 'bullets', 'folds']), depth: pick([1, 2, 3]), fill: pick([null, 'green']), ink: pick([null, 'blue']) } }),
      () => ({ type: 'drawing', attrs: { height: 360, paper: pick(['blank', 'ruled', 'grid']), ink: [{ tool: 'pen', size: 2, color: 'red', pts: packPoints([{ x: 10, y: 10, p: 0.5 }, { x: 500, y: 200, p: 0.6 }], 10) }] } }),
    ]; // prettier-ignore
    const item = (type: string): DocNode => ({
      type,
      ...(type === 'taskItem' ? { attrs: { checked: rnd(2) === 1 } } : {}),
      content: [paragraph(), ...(rnd(3) ? [] : several(deep, 2))],
    });
    const list = (type: string, of: string) => (): DocNode => ({
      type,
      ...(type === 'orderedList' ? { attrs: { start: pick([1, 1, 7]) } } : {}),
      content: Array.from({ length: 1 + rnd(3) }, () => item(of)),
    });
    const nested: (() => DocNode)[] = [
      list('bulletList', 'listItem'),
      list('orderedList', 'listItem'),
      list('taskList', 'taskItem'),
      () => ({ type: 'blockquote', content: several(deep) }),
      () => ({ type: 'callout', attrs: { kind: pick(['note', 'tip', 'warning', 'question']) }, content: several(deep) }),
      () => ({ type: 'details', content: [{ type: 'detailsSummary', content: text() }, { type: 'detailsContent', content: several(deep) }] }),
      () => {
        const width = 1 + rnd(3);
        const merged = rnd(3) === 0;
        const row = (type: string): DocNode => ({
          type: 'tableRow',
          content: Array.from({ length: width }, (_, i) => ({
            type,
            attrs: merged && i === 0 ? { rowspan: 2 } : {},
            content: rnd(6) ? [paragraph()] : several(deep, 2),
          })),
        });
        return { type: 'table', content: [row(pick(['tableHeader', 'tableCell'])), ...Array.from({ length: rnd(3) }, () => row('tableCell'))] };
      },
    ]; // prettier-ignore
    return pick(deep > 2 ? flat : [...flat, ...nested])();
  };
  return { doc: { type: 'doc', content: Array.from({ length: 1 + rnd(6) }, () => block(0)) }, comments };
}
