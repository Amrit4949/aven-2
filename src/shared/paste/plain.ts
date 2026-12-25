/* Pasted words without a shape of their own: Markdown if it is clearly that, else one paragraph for each line. */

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
  if (node.type === 'recording' || node.type === 'attachment' || (node.type === 'picture' && node.attrs?.id)) {
    const name = String(node.attrs?.name ?? node.attrs?.caption ?? '');
    return name ? { type: 'text', text: name } : [];
  }
  if (!node.content) return node;
  return { ...node, content: node.content.flatMap((n) => asWords(n)) };
}

export function markdownBlocks(text: string): DocNode[] {
  return (readBody(text).content as DocNode[]).flatMap((n) => asWords(n));
}

export const readPlain = (text: string): DocNode[] => (isMarkdown(text) ? markdownBlocks(text) : plainBlocks(text));
