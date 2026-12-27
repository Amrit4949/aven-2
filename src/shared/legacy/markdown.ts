/* An old Aven note body -> the new document.

   Blocks only; the words inside them are read by inline.ts. The rules are the
   old app's own: a single newline in a paragraph is a line break, headings stop
   at level 3, a callout is a quote whose first line is "[!note] Title". */

import type { CalloutKind, DocNode, NoteDoc } from '../doc/types';
import { readInline, type InlineContext } from './inline';

const HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})[ \t]*([^`]*)$/;
const RULE = /^ {0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/;
const ITEM = /^( *)([-*]|\d{1,9}\.)(?:[ \t]+(.*)|)$/;
const TASK = /^\[([ xX])\](?:[ \t]+(.*)|)$/;
const QUOTE = /^ {0,3}>[ \t]?(.*)$/;
const CALLOUT = /^\[!(note|tip|warning|question)\][ \t]*(.*)$/i;
const SEPARATOR_CELL = /^:?-+:?$/;

/* A linked picture was written back with one stray backslash: [![alt\\](picture)](address). */
const mend = (body: string) => body.replace(/(\[!\[[^\]\n\\]{0,300})\\(\]\([^()\s]*\)\]\()/g, '$1$2');

/** How a file from elsewhere reads what an old note never holds: blocks of HTML. */
export interface BodyContext extends InlineContext {
  block?: {
    /** Whether a block of its own may begin with this line. */
    starts: (line: string) => boolean;
    /** The block that begins at `lines[i]`, and the line after it; null: it is words after all. */
    read: (
      lines: string[],
      i: number,
      inner: (lines: string[]) => DocNode[],
    ) => { nodes: DocNode[]; end: number } | null;
  };
}

export function readBody(body: string, ctx: BodyContext = {}): NoteDoc {
  const lines = mend(body).replace(/\r\n?/g, '\n').replace(/\t/g, '    ').split('\n');
  const content = readBlocks(lines, ctx);
  return { type: 'doc', content: content.length ? content : [{ type: 'paragraph' }] };
}

const blank = (l: string | undefined) => l === undefined || !l.trim();

const paragraph = (text: string, ctx: BodyContext): DocNode => withWords({ type: 'paragraph' }, text, ctx);

function withWords(node: DocNode, text: string, ctx: InlineContext): DocNode {
  const content = readInline(text, ctx);
  return content.length ? { ...node, content } : node;
}

/** Does this line start something other than an ordinary paragraph? */
function startsBlock(lines: string[], i: number, ctx: BodyContext): boolean {
  const l = lines[i] as string;
  if (ctx.block?.starts(l)) return true;
  return HEADING.test(l) || FENCE.test(l) || RULE.test(l) || QUOTE.test(l) || ITEM.test(l) || !!tableAt(lines, i);
}

/* Quotes and lists can sit inside one another. Past this depth a marker is just a
   character: no real note goes there, and a paste of thousands of ">" must not either. */
const MAX_DEPTH = 20;

function readBlocks(lines: string[], ctx: BodyContext, depth = 0): DocNode[] {
  if (depth > MAX_DEPTH) return [paragraph(lines.join('\n').trim(), ctx)];
  const out: DocNode[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] as string;
    if (blank(line)) {
      i += 1;
      continue;
    }

    const own = ctx.block?.starts(line) ? ctx.block.read(lines, i, (inner) => readBlocks(inner, ctx, depth + 1)) : null;
    if (own) {
      out.push(...own.nodes);
      i = own.end;
      continue;
    }

    const fence = FENCE.exec(line);
    if (fence) {
      const mark = fence[1] as string;
      const code: string[] = [];
      let k = i + 1;
      const close = new RegExp(`^ {0,3}\\${mark[0]}{${mark.length},}[ \\t]*$`);
      while (k < lines.length && !close.test(lines[k] as string)) {
        code.push(lines[k] as string);
        k += 1;
      }
      const text = code.join('\n');
      const language = (fence[2] ?? '').trim() || null;
      out.push({ type: 'codeBlock', attrs: { language }, ...(text ? { content: [{ type: 'text', text }] } : {}) });
      i = k + 1;
      continue;
    }

    const h = HEADING.exec(line);
    if (h) {
      out.push(withWords({ type: 'heading', attrs: { level: Math.min((h[1] as string).length, 3) } }, h[2] ?? '', ctx));
      i += 1;
      continue;
    }

    if (RULE.test(line)) {
      out.push({ type: 'horizontalRule' });
      i += 1;
      continue;
    }

    const table = tableAt(lines, i);
    if (table) {
      out.push(buildTable(table, ctx));
      i = table.end;
      continue;
    }

    if (QUOTE.test(line)) {
      const inner: string[] = [];
      while (i < lines.length && QUOTE.test(lines[i] as string)) {
        inner.push(QUOTE.exec(lines[i] as string)![1] ?? '');
        i += 1;
      }
      const c = CALLOUT.exec(inner[0] ?? '');
      if (c) {
        const title = (c[2] ?? '').trim();
        const content = [
          ...(title ? [paragraph(`**${title}**`, ctx)] : []),
          ...readBlocks(inner.slice(1), ctx, depth + 1),
        ];
        out.push({
          type: 'callout',
          attrs: { kind: (c[1] as string).toLowerCase() as CalloutKind },
          content: content.length ? content : [{ type: 'paragraph' }],
        });
      } else {
        const content = readBlocks(inner, ctx, depth + 1);
        out.push({ type: 'blockquote', content: content.length ? content : [{ type: 'paragraph' }] });
      }
      continue;
    }

    if (ITEM.test(line)) {
      const end = listEnd(lines, i);
      out.push(...buildList(lines.slice(i, end), ctx, depth));
      i = end;
      continue;
    }

    const text: string[] = [line.trim()];
    i += 1;
    while (i < lines.length && !blank(lines[i]) && !startsBlock(lines, i, ctx)) {
      text.push((lines[i] as string).trim());
      i += 1;
    }
    out.push(paragraph(text.join('\n'), ctx));
  }
  return out;
}

/* ── lists ─────────────────────────────────────────────────────────── */

const indentOf = (l: string) => (/^ */.exec(l) as RegExpExecArray)[0].length;

/** Where the list starting at `from` stops: at the first line that is neither an item nor inside one. */
function listEnd(lines: string[], from: number): number {
  const base = indentOf(lines[from] as string);
  let i = from + 1;
  while (i < lines.length) {
    const l = lines[i] as string;
    if (blank(l)) {
      let k = i;
      while (k < lines.length && blank(lines[k])) k += 1;
      if (k >= lines.length) return i;
      const next = lines[k] as string;
      if (indentOf(next) > base || (ITEM.test(next) && indentOf(next) >= base && !RULE.test(next))) {
        i = k;
        continue;
      }
      return i;
    }
    if (indentOf(l) <= base && !ITEM.test(l)) return i;
    if (indentOf(l) <= base && RULE.test(l)) return i;
    i += 1;
  }
  return i;
}

type Kind = 'bulletList' | 'orderedList' | 'taskList';

function buildList(lines: string[], ctx: BodyContext, depth: number): DocNode[] {
  const base = indentOf(lines[0] as string);
  const items: { kind: Kind; start: number; checked: boolean; first: string; rest: string[] }[] = [];
  let width = 0;
  for (const l of lines) {
    const m = indentOf(l) <= base + 1 ? ITEM.exec(l) : null;
    if (m) {
      const marker = m[2] as string;
      const words = m[3] ?? '';
      const ordered = /\d/.test(marker);
      const task = ordered ? null : TASK.exec(words);
      width = (m[1] as string).length + marker.length + 1;
      items.push({
        kind: task ? 'taskList' : ordered ? 'orderedList' : 'bulletList',
        start: ordered ? parseInt(marker, 10) : 1,
        checked: !!task && task[1] !== ' ',
        first: task ? (task[2] ?? '') : words,
        rest: [],
      });
    } else {
      // A line inside the item: without the indent that put it there.
      items[items.length - 1]!.rest.push(l.slice(Math.min(indentOf(l), width)));
    }
  }
  const out: DocNode[] = [];
  for (const it of items) {
    // Lines straight under the item's first line go on with it; the rest are its own blocks.
    // A point that begins with a block of HTML: the line of the point stays empty, the block stands under it.
    const block = ctx.block?.starts(it.first);
    const head = block ? [] : [it.first];
    let k = 0;
    while (!block && k < it.rest.length && !blank(it.rest[k]) && !startsBlock(it.rest, k, ctx)) {
      head.push((it.rest[k] as string).trim());
      k += 1;
    }
    const under = block ? [it.first, ...it.rest] : it.rest.slice(k);
    const content = [paragraph(head.join('\n').trim(), ctx), ...readBlocks(under, ctx, depth + 1)];
    const node: DocNode =
      it.kind === 'taskList'
        ? { type: 'taskItem', attrs: { checked: it.checked }, content }
        : { type: 'listItem', content };
    const last = out[out.length - 1];
    if (last && last.type === it.kind) (last.content as DocNode[]).push(node);
    else
      out.push({
        type: it.kind,
        ...(it.kind === 'orderedList' && it.start !== 1 ? { attrs: { start: it.start } } : {}),
        content: [node],
      });
  }
  return out;
}

/* ── tables ────────────────────────────────────────────────────────── */

interface Table {
  head: string[];
  align: (string | null)[];
  rows: string[][];
  end: number;
}

/** The cells of one row. A "|" inside an escape, code, a picture or a link does not split. */
export function splitRow(line: string): string[] {
  let s = line.trim();
  if (s.startsWith('|')) s = s.slice(1);
  const cells: string[] = [];
  let cell = '';
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i] as string;
    if (c === '\\' && i + 1 < s.length) {
      cell += c + s[i + 1];
      i += 1;
      continue;
    }
    if (c === '`') {
      const run = /^`+/.exec(s.slice(i))![0];
      const end = s.indexOf(run, i + run.length);
      if (end > 0) {
        cell += s.slice(i, end + run.length);
        i = end + run.length - 1;
        continue;
      }
    }
    if (c === '[' && s[i + 1] === '[') {
      const end = s.indexOf(']]', i + 2);
      if (end > 0) {
        cell += s.slice(i, end + 2);
        i = end + 1;
        continue;
      }
    }
    if (c === '!' && s[i + 1] === '[') {
      const m = /^!\[(?:\\.|[^\]\\])*\]\([^()\s]*\)/.exec(s.slice(i));
      if (m) {
        cell += m[0];
        i += m[0].length - 1;
        continue;
      }
    }
    if (c === '|') {
      cells.push(cell.trim());
      cell = '';
      continue;
    }
    cell += c;
  }
  if (cell.trim() || !line.trim().endsWith('|')) cells.push(cell.trim());
  return cells;
}

function tableAt(lines: string[], i: number): Table | null {
  const head = lines[i];
  const sep = lines[i + 1];
  if (!head || !sep || !head.includes('|') || !/^[\s|:-]+$/.test(sep) || !sep.includes('-')) return null;
  const marks = sep
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
  if (!marks.every((c) => SEPARATOR_CELL.test(c))) return null;
  const cells = splitRow(head);
  if (cells.length !== marks.length) return null;
  const rows: string[][] = [];
  let k = i + 2;
  while (k < lines.length && !blank(lines[k]) && (lines[k] as string).includes('|')) {
    rows.push(splitRow(lines[k] as string));
    k += 1;
  }
  return {
    head: cells,
    align: marks.map((c) => (c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : null)),
    rows,
    end: k,
  };
}

function buildTable(t: Table, ctx: BodyContext): DocNode {
  const width = Math.max(t.head.length, ...t.rows.map((r) => r.length));
  const cell = (type: 'tableHeader' | 'tableCell', text: string, col: number): DocNode => {
    const align = t.align[col] ?? null;
    // The old app wrote no <br>, but a pasted table may hold one: it is a line break.
    return {
      type,
      ...(align ? { attrs: { align } } : {}),
      content: [paragraph(text.replace(/<br\s*\/?>/gi, '\n'), ctx)],
    };
  };
  const row = (type: 'tableHeader' | 'tableCell', cells: string[]): DocNode => ({
    type: 'tableRow',
    content: Array.from({ length: width }, (_, c) => cell(type, cells[c] ?? '', c)),
  });
  return { type: 'table', content: [row('tableHeader', t.head), ...t.rows.map((r) => row('tableCell', r))] };
}
