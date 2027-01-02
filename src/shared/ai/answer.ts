/* An answer of the helper as a note's blocks: its Markdown read by `readBody`, so that it gets Aven's own
   headings, lists, tables and highlights. Anything odd stays plain text: nothing in an answer makes a picture,
   a file or a link to a note, and nothing is loaded. */

import type { DocNode, NoteDoc } from '../doc/types';
import { readInline } from '../legacy/inline';
import { readBody } from '../legacy/markdown';

/** A fence round the whole answer is not part of it. */
const unfenced = (text: string) => /^\s*```(?:markdown|md|json)?[ \t]*\n([\s\S]*?)\n?```\s*$/i.exec(text)?.[1] ?? text;

/** A picture, a file or a link to a note that the answer names, as the words they are. */
function asWords(n: DocNode): DocNode[] {
  const words =
    n.type === 'picture'
      ? [n.attrs?.caption, n.attrs?.src].filter(Boolean).join(' ')
      : n.type === 'noteLink'
        ? String(n.attrs?.label ?? n.attrs?.title ?? '')
        : n.type === 'recording' || n.type === 'video' || n.type === 'attachment'
          ? String(n.attrs?.name ?? '')
          : null;
  if (words === null) return [n.content ? { ...n, content: n.content.flatMap(asWords) } : n];
  return words ? [{ type: 'text', text: words, ...(n.marks ? { marks: n.marks } : {}) }] : [];
}

export function readAnswer(markdown: string): NoteDoc {
  const doc = readBody(unfenced(markdown));
  return { ...doc, content: doc.content.flatMap(asWords) };
}

/** The words of one line, without the signs of Markdown. */
const line = (text: string): DocNode[] => readInline(text).flatMap(asWords);
const paragraph = (content: DocNode[]): DocNode => ({ type: 'paragraph', ...(content.length ? { content } : {}) });
const bold = (text: string): DocNode => ({ type: 'text', text, marks: [{ type: 'bold' }] });
/** The visible line of a hidden answer takes words only: a break in it is a space. */
const inOneLine = (content: DocNode[]) =>
  content.map((n) => (n.type === 'hardBreak' ? { type: 'text', text: ' ' } : n));

const hidden = (top: DocNode[], below: DocNode[]): DocNode => ({
  type: 'details',
  content: [
    { type: 'detailsSummary', content: inOneLine(top) },
    { type: 'detailsContent', content: below.length ? below : [{ type: 'paragraph' }] },
  ],
});

interface Asked {
  question?: unknown;
  options?: unknown;
  right?: unknown;
  answer?: unknown;
  reason?: unknown;
}
const string = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');

/** The questions, which came as JSON, as hidden answers: a Prelims question with its four options in sight and the
    right one with its reason hidden; a Mains question as the visible line, its answer hidden. Null: it is not such
    a list, and the answer stays as it came. */
export function questionsDoc(json: string): NoteDoc | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(unfenced(json));
  } catch {
    return null;
  }
  const list = Array.isArray(parsed) ? parsed : (parsed as { questions?: unknown })?.questions;
  if (!Array.isArray(list)) return null;
  const content: DocNode[] = [];
  let n = 0;
  for (const q of list as Asked[]) {
    const question = string(q?.question);
    if (!question) continue;
    n += 1;
    const number = bold(`Q${n}. `);
    const reason = string(q.reason);
    const why = reason ? readAnswer(reason).content : [];
    const options = Array.isArray(q.options) ? q.options.map(string).filter(Boolean) : [];
    if (options.length) {
      const lettered = options.map((o, i) => `(${'abcdefgh'[i] ?? i + 1}) ${o.replace(/\s+/g, ' ')}`);
      const right = lettered[Number(q.right) - 1];
      content.push(
        paragraph([number, ...line(question)]),
        paragraph(lettered.flatMap((o, i) => [...(i ? [{ type: 'hardBreak' }] : []), ...line(o)])),
        hidden([{ type: 'text', text: 'Answer' }], [...(right ? [paragraph(line(right))] : []), ...why]),
      );
    } else {
      const answer = string(q.answer);
      content.push(hidden([number, ...line(question)], [...(answer ? readAnswer(answer).content : []), ...why]));
    }
  }
  return content.length ? { type: 'doc', content } : null;
}

/** How many questions have begun to come. */
export const questionsBegun = (partial: string): number => partial.match(/"question"\s*:/g)?.length ?? 0;
