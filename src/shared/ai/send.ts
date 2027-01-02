/* The words of a note, or of a part of it, as they are sent to the helper: only what one reads there, as the
   Markdown that `readBody` reads. Comments, pen marks, colours of letters, web addresses, the names of files,
   drawings, pictures (but for the words under them) and hidden parts of answers never go.

   The same writer answers whether an answer in Markdown could take the place of the part without losing anything:
   read back, the part must be what it was (`carries`). */

import type { DocMark, DocNode, NoteDoc } from '../doc/types';
import { readBody } from '../legacy/markdown';
import { sameShape } from './shape';

export interface Readable {
  /** The part with nothing in it that is not sent. */
  doc: NoteDoc;
  /** How many hidden answers had their hidden part left out. */
  hidden: number;
}

const KEPT = ['bold', 'italic', 'strike', 'highlight', 'superscript', 'subscript', 'code'];
// A contents list too: the headings it shows are sent where they stand.
const GONE = ['drawing', 'recording', 'video', 'attachment', 'contents'];
/** Stands where something was that is seen apart from the words: what is on its two sides must not become one. */
const APART: DocNode = { type: 'apart' };

/** A space where one is needed, and only there. */
function spaced(content: DocNode[]): DocNode[] {
  const out: DocNode[] = [];
  let apart = false;
  for (const node of content) {
    if (node === APART) {
      apart = true;
      continue;
    }
    const before = out.at(-1);
    if (
      apart &&
      before?.type === 'text' &&
      node.type === 'text' &&
      !/\s$/.test(before.text!) &&
      !/^\s/.test(node.text!)
    )
      out.push({ type: 'text', text: ' ' });
    apart = false;
    out.push(node);
  }
  return out;
}

/** `closed`: whether the hidden part of the answer with this id is not to be seen, and so is not sent. */
export function readable(part: DocNode, closed: (bid: string) => boolean): Readable {
  let hidden = 0;
  const words = (text: string, marks?: DocMark[]): DocNode => {
    const kept = (marks ?? []).filter((m) => KEPT.includes(m.type));
    return { type: 'text', text, ...(kept.length ? { marks: kept } : {}) };
  };
  const visit = (n: DocNode): DocNode[] => {
    if (GONE.includes(n.type)) return [APART];
    if (n.type === 'text') return n.text ? [words(n.text, n.marks)] : [];
    if (n.type === 'noteLink') {
      const name = String(n.attrs?.label ?? n.attrs?.title ?? '');
      return name ? [words(name, n.marks)] : [];
    }
    if (n.type === 'picture') {
      // Its caption is seen under it, apart from the words of the line.
      const caption = String(n.attrs?.caption ?? '').trim();
      return caption ? [APART, words(caption), APART] : [APART];
    }
    if (n.type === 'details') {
      // A part cut out of a note may hold only one of the two.
      const line = n.content?.find((c) => c.type === 'detailsSummary');
      const box = n.content?.find((c) => c.type === 'detailsContent');
      const top = visit({ type: 'paragraph', content: line?.content ?? [] });
      if (closed(String(n.attrs?.bid ?? ''))) {
        hidden += 1;
        return top;
      }
      return [...top, ...(box?.content ?? []).flatMap(visit)];
    }
    const content = n.content && spaced(n.content.flatMap(visit));
    // A block of words that has none left says nothing.
    if ((n.type === 'paragraph' || n.type === 'heading') && !content?.length) return [];
    return [{ ...n, ...(content ? { content } : {}) }];
  };
  const content = spaced((part.content ?? []).flatMap(visit));
  return { doc: { type: 'doc', content }, hidden };
}

const SIGNS: Partial<Record<string, (m: DocMark) => [string, string]>> = {
  bold: () => ['**', '**'],
  italic: () => ['*', '*'],
  strike: () => ['~~', '~~'],
  highlight: (m) => {
    const colour = m.attrs?.color;
    return [colour === 'green' || colour === 'blue' ? `=={${colour}}` : '==', '=='];
  },
  superscript: () => ['^^', '^^'],
  subscript: () => ['^^{sub}', '^^'],
};
const ORDER = ['highlight', 'bold', 'italic', 'strike', 'superscript', 'subscript', 'code'];

/** Signs that would be read as a mark or a link are written so that they stay letters. */
const escape = (text: string) =>
  text
    .replace(/[\\`*]/g, '\\$&')
    .replace(/~{2,}|={2,}|\^{2,}/g, (run) => run.replace(/./g, '\\$&'))
    .replace(/\[(?=\[|[^\]\n]*\]\()/g, '\\[')
    .replace(/(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}])/gu, '\\_');

/** What would make a line a heading, a list, a quote, a rule or a table. */
const lineStart = (line: string) =>
  line
    .replace(/^(\s*)(?=#{1,6}(\s|$)|>|[-+](\s|$)|\|)/, '$1\\')
    .replace(/^(\s*\d{1,9})(?=\.(\s|$))/, '$1\\')
    .replace(/^(\s*)(?=(?:-[ \t]*){3,}$|(?:_[ \t]*){3,}$)/, '$1\\');

function inline(nodes: DocNode[]): string {
  let out = '';
  for (let i = 0; i < nodes.length;) {
    const node = nodes[i]!;
    const marks = [...(node.marks ?? [])].sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type));
    const [mark] = marks;
    if (!mark) {
      out += node.type === 'hardBreak' ? '\n' : escape(node.text ?? '');
      i += 1;
      continue;
    }
    const own = JSON.stringify(mark);
    const has = (n: DocNode) => (n.marks ?? []).some((m) => JSON.stringify(m) === own);
    let end = i + 1;
    while (end < nodes.length && has(nodes[end]!)) end += 1;
    if (mark.type === 'code') {
      const text = nodes.slice(i, end).map((n) => n.text ?? '').join(''); // prettier-ignore
      const fence = '`'.repeat(longest(text) + 1);
      const pad = text.startsWith('`') || text.endsWith('`') ? ' ' : '';
      out += fence + pad + text + pad + fence;
    } else {
      const within = inline(nodes.slice(i, end).map((n) => ({ ...n, marks: (n.marks ?? []).filter((m) => JSON.stringify(m) !== own) }))); // prettier-ignore
      // A sign counts only beside a letter: the spaces at the ends stand outside.
      const [, lead, words, tail] = /^(\s*)([\s\S]*?)(\s*)$/.exec(within)!;
      const [open, close] = SIGNS[mark.type]?.(mark) ?? ['', ''];
      out += words ? `${lead}${open}${words}${close}${tail}` : within;
    }
    i = end;
  }
  return out;
}

const longest = (text: string) => Math.max(0, ...(text.match(/`+/g) ?? []).map((run) => run.length));
const indented = (text: string, first: string, rest: string) =>
  text
    .split('\n')
    .map((line, i) => (line ? (i ? rest : first) + line : (i ? rest : first).trimEnd()))
    .join('\n');
const linesOf = (content: DocNode[] | undefined) =>
  inline(content ?? [])
    .split('\n')
    .map(lineStart)
    .join('\n');
const plain = (n: DocNode): string => n.text ?? (n.type === 'hardBreak' ? '\n' : (n.content ?? []).map(plain).join(''));

function cell(n: DocNode): string {
  return (n.content ?? [])
    .map((block) => (block.type === 'paragraph' ? inline(block.content ?? []) : blockOf(block)))
    .join('<br>')
    .replace(/\n/g, '<br>')
    .replace(/(?<!\\)\|/g, '\\|');
}

function item(node: DocNode, lead: string): string {
  const parts = node.content ?? [];
  const body = parts.map((p, i) => (i ? (p.type.endsWith('List') ? '\n' : '\n\n') : '') + blockOf(p)).join('');
  return indented(body, lead, ' '.repeat(lead.startsWith('- [') ? 2 : lead.length));
}

function blockOf(n: DocNode): string {
  switch (n.type) {
    case 'paragraph':
    case 'detailsSummary':
      return linesOf(n.content);
    case 'heading':
      return `${'#'.repeat(Math.min(3, Math.max(1, Number(n.attrs?.level) || 1)))} ${inline(n.content ?? []).replace(/\n/g, ' ')}`;
    case 'bulletList':
      return (n.content ?? []).map((i) => item(i, '- ')).join('\n');
    case 'orderedList':
      return (n.content ?? []).map((i, k) => item(i, `${Number(n.attrs?.start ?? 1) + k}. `)).join('\n');
    case 'taskList':
      return (n.content ?? []).map((i) => item(i, `- [${i.attrs?.checked ? 'x' : ' '}] `)).join('\n');
    case 'blockquote':
      return indented(blocks(n.content), '> ', '> ');
    case 'callout':
      return indented(`[!${String(n.attrs?.kind ?? 'note')}]\n${blocks(n.content)}`, '> ', '> ');
    case 'codeBlock': {
      const text = plain(n);
      const fence = '`'.repeat(Math.max(3, longest(text) + 1));
      return `${fence}${String(n.attrs?.language ?? '')}\n${text}\n${fence}`;
    }
    case 'horizontalRule':
      return '***';
    case 'table': {
      const rows = (n.content ?? []).map((row) => (row.content ?? []).map(cell));
      const width = Math.max(1, ...rows.map((r) => r.length));
      const line = (cells: string[]) => `| ${Array.from({ length: width }, (_, i) => cells[i] ?? '').join(' | ')} |`;
      return [line(rows[0] ?? []), line(Array.from({ length: width }, () => '---')), ...rows.slice(1).map(line)].join('\n'); // prettier-ignore
    }
    // Words on their own, as a picture's caption becomes, and any kind of a later Aven.
    default:
      return n.text ? escape(n.text) : blocks(n.content);
  }
}

const blocks = (content: DocNode[] | undefined): string => (content ?? []).map(blockOf).filter(Boolean).join('\n\n');

export const toMarkdown = (doc: DocNode): string => blocks(doc.content);

/** Whether Markdown can carry this part whole: written and read back it is what it was, so that an answer may
    take its place. */
export function carries(part: DocNode): boolean {
  return sameShape(readBody(toMarkdown(readable(part, () => false).doc)), part);
}
