/* Pasted words without a shape of their own: Markdown if it is clearly that, or holds the signs of a look as the
   old Aven writes them, else one paragraph for each line. */

import type { DocNode } from '../doc/types';
import { readBody } from '../legacy/markdown';

const SIGNS = [
  /^ {0,3}#{1,6}[ \t]+\S/m, // a heading line
  /\*\*[^*\n]{1,300}\*\*/, // words in two stars
  /^ {0,3}(?:[-*+]|\d{1,3}\.)[ \t]+\S/m, // a list
  /^ {0,3}\|[^\n]*\|[ \t]*$/m, // a row of a table
  /^ {0,3}(?:```|~~~)/m, // a fence of code
];
/** The line of dashes under the head of a table. With the row above it, nothing else looks so. */
const TABLE_LINE = /^ {0,3}\|[ \t]*:?-{3,}:?[ \t]*(?:\|[ \t]*:?-{3,}:?[ \t]*)*\|[ \t]*$/m;

/* A sign of a look stands round words: the words begin right after it and end right before it, on one line. Before
   the first sign stands nothing, a space, a bracket, a quote, a dash or another sign, and after the second no letter
   or figure: "a==b", "2**3", "…/_next_/…" and a PDF's "` 500" for ₹ are no looks. Only the raised and lowered ones
   stand against a letter ("x^^2^^"). */
const BEFORE = `\\s(\\[{"'“‘:—–=*_~\\-`;
const around = (sign: string, open = sign, glued = false): RegExp => {
  const s = sign.replace(/[*^]/g, '\\$&');
  const o = open === sign ? s : open;
  const first = sign[0]!.replace(/[*^]/g, '\\$&');
  const before = glued ? '' : `(?<![^${BEFORE.replace(sign[0]!, '')}])`;
  const after = glued ? '' : `(?![\\p{L}\\p{N}${first}])`;
  const words = glued ? `[^\\s${first}]{1,60}` : `(?![\\s${first}])[^\n]{0,600}?(?<![\\s\\\\])`;
  return new RegExp(`${before}${o}${words}${s}${after}`, 'u');
};
const LOOKS = [
  around('**'),
  around('~~'),
  around('==', '==(?:\\{(?:green|blue)\\})?'),
  around('^^', '\\^\\^(?:\\{sub\\})?', true),
  around('*'),
  around('_'),
  around('`'),
];

/** Whether the words carry a look in the old Aven's way, also a single line with a single one. */
export const hasOldSigns = (text: string): boolean => LOOKS.some((look) => look.test(text));

export function isMarkdown(text: string): boolean {
  if (TABLE_LINE.test(text)) return true;
  let seen = 0;
  for (const sign of SIGNS) if (sign.test(text)) seen += 1;
  return seen >= 2;
}

/** A line each, as typed. A run of empty lines is one, and the empty lines at the ends are dropped. */
export function plainBlocks(text: string): DocNode[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  while (lines.length && !lines[0]!.trim()) lines.shift();
  while (lines.length && !lines[lines.length - 1]!.trim()) lines.pop();
  const out: DocNode[] = [];
  for (const line of lines) {
    if (line.trim()) out.push({ type: 'paragraph', content: [{ type: 'text', text: line }] });
    else if (out.at(-1)?.content) out.push({ type: 'paragraph' });
  }
  return out;
}

/** What a pasted page cannot keep: links to notes and files of the old app, which are words here. */
function asWords(node: DocNode): DocNode | DocNode[] {
  if (node.type === 'noteLink') {
    const { title, anchor, label } = node.attrs ?? {};
    const inner = `${String(title ?? '')}${anchor ? `#${String(anchor)}` : ''}${label ? `|${String(label)}` : ''}`;
    return { type: 'text', text: `[[${inner}]]` };
  }
  const named = node.type === 'recording' || node.type === 'video' || node.type === 'attachment';
  if (named || (node.type === 'picture' && node.attrs?.id)) {
    const name = String(node.attrs?.name ?? node.attrs?.caption ?? '');
    return name ? { type: 'text', text: name } : [];
  }
  if (!node.content) return node;
  return { ...node, content: node.content.flatMap((n) => asWords(n)) };
}

/** One line goes in among words, so the spaces at its ends stay. */
function asTyped(blocks: DocNode[], line: string): DocNode[] {
  const [only] = blocks;
  if (blocks.length !== 1 || only?.type !== 'paragraph' || !only.content) return blocks;
  const space = (found: RegExpExecArray | null): DocNode[] => (found?.[0] ? [{ type: 'text', text: found[0] }] : []);
  const content = [...space(/^[ \t]+/.exec(line)), ...only.content, ...space(/[ \t]+$/.exec(line))];
  return [{ ...only, content }];
}

export function markdownBlocks(text: string): DocNode[] {
  const blocks = (readBody(text).content as DocNode[]).flatMap((n) => asWords(n));
  const line = text.replace(/[\r\n]+$/, '');
  return /[\r\n]/.test(line) ? blocks : asTyped(blocks, line);
}

/** What is to be read as Markdown, by the reader of the old notes. */
export const isMarked = (text: string): boolean => isMarkdown(text) || hasOldSigns(text);

export const readPlain = (text: string): DocNode[] => (isMarked(text) ? markdownBlocks(text) : plainBlocks(text));
