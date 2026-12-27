/* A Markdown file as a note. The blocks and the words are read by `readBody`, as old notes are; what a file from
   elsewhere may also hold is added here: a head of facts between "---", the head Aven's own export writes, and blocks
   of HTML (tables with merged cells, hidden answers). */

import type { DocNode } from '../doc/types';
import { readBody, type BodyContext } from '../legacy/markdown';
import { readNoteFile } from '../legacy/noteFile';
import { htmlBlocks, type Parse } from './html';
import { stemOf, type Incoming, type Ref } from './types';

const FRONT = /^---\n([\s\S]*?)\n---[ \t]*(?:\n|$)/;
/** Whether the lines between "---" are facts about the file, and no words of it between two rules. */
const isFacts = (block: string): boolean => {
  const lines = block.split('\n').filter((l) => l.trim());
  return (
    lines.some((l) => /^[A-Za-z_][\w -]*:/.test(l)) && lines.every((l) => /^([A-Za-z_][\w -]*:|\s+\S|-\s|#)/.test(l))
  );
};
/** Facts that say nothing about the words: they are read, or they are how another program or the old Aven set them. */
const KNOWN = new Set(
  'aven title tags tag created date updated modified lastmodified changed notebook kind source url id bodylength pinned deleted pagesize pagestyle fontstyle textsize'.split(
    ' ',
  ),
);

/** A day or a time as a file writes it. */
export function whenOf(value: unknown): number | null {
  if (typeof value === 'number') return value > 1e11 ? value : value > 1e8 ? value * 1000 : null;
  if (typeof value !== 'string' || !value.trim()) return null;
  const t = Date.parse(value.trim());
  return Number.isFinite(t) && t > 0 ? t : null;
}

const unquote = (s: string): string => s.trim().replace(/^["'](.*)["']$/, '$1');
const tagsOf = (value: unknown): string[] =>
  (Array.isArray(value) ? value.map(String) : typeof value === 'string' ? value.replace(/^\[|\]$/g, '').split(',') : [])
    .map((t) => unquote(t).replace(/^#/, '').trim())
    .filter(Boolean);
const plain = (s: string): string => s.replace(/\\([!-/:-@[-`{-~])/g, '$1').replace(/&lt;/g, '<').replace(/&amp;/g, '&'); // prettier-ignore

interface Head {
  title: string;
  tags: string[];
  createdAt: number | null;
  updatedAt: number | null;
  body: string;
}
/** The head Aven's own export puts over a note: its title, notebook, tags and days, and a rule. */
export function avenHead(text: string): Head | null {
  const m =
    /^# (.*)\n\nNotebook: [^\n]*?(?: {2})?\n(?:Tags: ([^\n]*?)(?: {2})?\n)?Written: ([^\n]*?)(?: {2})?\nChanged: ([^\n]*)\n\n---\n?/.exec(
      text,
    );
  if (!m) return null;
  return {
    title: plain(m[1]!).trim(),
    tags: m[2] ? m[2].split(',').map((t) => plain(t).trim()).filter(Boolean) : [], // prettier-ignore
    createdAt: whenOf(m[3]),
    updatedAt: whenOf(m[4]),
    body: text.slice(m[0].length),
  };
}

/** Aven writes its headings one deeper than the note has them, under the title. */
function shallower(body: string): string {
  let fence: string | null = null;
  return body
    .split('\n')
    .map((line) => {
      const mark = /^ *(?:(?:[-*+]|\d+\.) +|> ?)*(`{3,}|~{3,})/.exec(line)?.[1];
      if (mark && fence === null) fence = mark;
      else if (mark && fence !== null && mark.startsWith(fence)) fence = null;
      else if (fence === null) return line.replace(/^((?: *(?:(?:[-*+]|\d+\.) +|> ?))*)#(#{1,5})(?=[ \t]|$)/, '$1$2');
      return line;
    })
    .join('\n');
}

const BLOCK = /^\s{0,3}<(!--|details|table|p|div|ul|ol|dl|blockquote|pre|h[1-6]|figure|section|article|center|hr|img)(?=[\s/>]|$|-)/i; // prettier-ignore
/** These go on over empty lines until they are closed. */
const HOLDS = new Set(['table', 'ul', 'ol', 'dl', 'blockquote', 'pre']);

/** The line on which the tag opened at `from` is closed, or -1. */
export function closing(lines: string[], from: number, name: string): number {
  const tags = new RegExp(`<(/?)${name}(?=[\\s/>])`, 'gi');
  let deep = 0;
  for (let i = from; i < lines.length; i += 1)
    for (const m of lines[i]!.matchAll(tags)) {
      deep += m[1] ? -1 : 1;
      if (deep === 0) return i;
    }
  return -1;
}

function blockReader(
  parse: Parse,
  refs: Ref[],
  lost: { n: number },
  ctx: BodyContext,
): NonNullable<BodyContext['block']> {
  // prettier-ignore
  const html = (chunk: string): DocNode[] => {
    const got = htmlBlocks(parse(chunk), refs);
    lost.n += got.lost;
    return got.blocks;
  };
  return {
    starts: (line) => BLOCK.test(line),
    read(lines, i, inner) {
      const name = BLOCK.exec(lines[i]!)![1]!.toLowerCase();
      if (name === '!--') {
        for (let k = i; k < lines.length; k += 1) {
          const at = lines[k]!.indexOf('-->');
          // A comment is no words; what stands after it on its line is.
          if (at >= 0) return lines[k]!.slice(at + 3).trim() ? null : { nodes: [], end: k + 1 };
        }
        return null;
      }
      if (name === 'details') {
        const end = closing(lines, i, 'details');
        if (end < 0) return null;
        const last = lines[end]!;
        const cut = last.toLowerCase().lastIndexOf('</details>');
        const whole = [...lines.slice(i, end), last.slice(0, cut)].join('\n');
        let body = whole.replace(/^\s*<details(\s[^>]*)?>[ \t]*\n?/i, '');
        const summary = /^\s*<summary(?:\s[^>]*)?>([\s\S]*?)<\/summary>[ \t]*\n?/i.exec(body);
        body = summary ? body.slice(summary[0].length) : body;
        const words = summary ? (html(`<p>${summary[1]!}</p>`)[0]?.content ?? []) : [];
        const rest = inner(body.split('\n'));
        const node: DocNode = {
          type: 'details',
          content: [
            { type: 'detailsSummary', ...(words.length ? { content: words } : {}) },
            { type: 'detailsContent', content: rest.length ? rest : [{ type: 'paragraph' }] },
          ],
        };
        const after = last.slice(cut + '</details>'.length).trim();
        return { nodes: after ? [node, ...readBody(after, ctx).content] : [node], end: end + 1 };
      }
      let end = HOLDS.has(name) ? closing(lines, i, name) : -1;
      if (end < 0) {
        end = i;
        while (end + 1 < lines.length && lines[end + 1]!.trim()) end += 1;
      }
      return { nodes: html(lines.slice(i, end + 1).join('\n')), end: end + 1 };
    },
  };
}

/** `name`: of the file. */
export function readMarkdown(source: string, name: string, parse: Parse): Incoming {
  const text = source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const front = FRONT.exec(text);
  const facts = front && isFacts(front[1]!) ? front[1]! : null;
  // A rule at the top with words under it is no head: an empty line before it keeps it out of `readNoteFile`'s hands.
  const file = readNoteFile(facts === null ? `\n${text}` : text);
  const meta: Record<string, unknown> = {};
  const extra: string[] = [];
  if (facts !== null) {
    let open = '';
    for (const line of facts.split('\n')) {
      const key = /^([A-Za-z_][\w -]*):[ \t]*(.*)$/.exec(line);
      const item = /^\s*-[ \t]+(.*)$/.exec(line);
      if (key) {
        open = key[1]!.toLowerCase().replace(/[ _-]/g, '');
        meta[open] = file.meta[key[1]!] ?? unquote(key[2]!);
        if (!KNOWN.has(open) && key[2]!.trim()) extra.push(line);
        else if (!KNOWN.has(open)) extra.push(line);
      } else if (item && KNOWN.has(open)) {
        const list = Array.isArray(meta[open]) ? (meta[open] as unknown[]) : [];
        meta[open] = [...list, unquote(item[1]!)];
      } else if (line.trim() && !KNOWN.has(open)) extra.push(line);
    }
  }

  const head = facts === null ? avenHead(text.replace(/^\n+/, '')) : null;
  let body = head ? shallower(head.body) : file.body.replace(/^\n+/, '');

  const refs: Ref[] = [];
  const lost = { n: 0 };
  // A file of the old Aven's Drive folder is read as the old Aven wrote it: it had no HTML, so a "<b>" in it is
  // words, as when the whole folder is brought in.
  const old = meta.aven !== undefined;
  const ctx: BodyContext = {
    html: !old,
    local: (target, label, image) => {
      // An address of another kind ("javascript:", "file:") leads to nothing beside the file: it stays as written.
      if (/^(?!data:)[a-z][a-z0-9+.-]+:/i.test(target)) return null;
      refs.push({ target, label, image });
      return { type: 'picture', attrs: { id: null, src: `aven-ref:${refs.length - 1}`, caption: image ? label : '' } };
    },
  };
  if (!old) ctx.block = blockReader(parse, refs, lost, ctx);
  const read = (md: string): DocNode[] => {
    const blocks = readBody(md, ctx).content as DocNode[];
    const [only] = blocks;
    return blocks.length === 1 && only?.type === 'paragraph' && !only.content ? [] : blocks;
  };
  let blocks = read(body);

  // The side notes of the old Aven come after the note, as they do when its whole folder is brought in.
  for (const box of file.sideNotes) {
    const title = box.title.trim();
    const inner = read(box.body);
    if (!title && !inner.length) continue;
    const top: DocNode = { type: 'paragraph', content: [{ type: 'text', text: title, marks: [{ type: 'bold' }] }] };
    blocks.push({ type: 'callout', attrs: { kind: 'note' }, content: [...(title ? [top] : []), ...inner] });
  }
  if (extra.length)
    blocks.push({
      type: 'codeBlock',
      attrs: { language: null },
      content: [{ type: 'text', text: extra.join('\n') }],
    });

  let title = String(meta.title ?? head?.title ?? '').trim();
  if (!title && !head && facts === null) {
    // A file that begins with its title as a heading.
    const [first] = blocks;
    if (first?.type === 'heading' && first.attrs?.level === 1) {
      const words = (first.content ?? []).map((n) => n.text ?? '').join('');
      if (words.trim() && (first.content ?? []).every((n) => n.type === 'text')) {
        title = words.trim();
        blocks = blocks.slice(1);
      }
    }
  }
  const createdSaid = meta.created ?? meta.date;
  const updatedSaid = meta.updated ?? meta.modified ?? meta.lastmodified ?? meta.changed;
  const createdAt = head?.createdAt ?? whenOf(createdSaid);
  const updatedAt = head?.updatedAt ?? whenOf(updatedSaid);
  const troubles: Incoming['troubles'] = [];
  if ((createdSaid && createdAt === null) || (updatedSaid && updatedAt === null)) troubles.push('date');
  if (lost.n) troubles.push('no-picture');
  const url = [meta.source, meta.url].map(String).find((u) => /^https?:\/\/\S+$/i.test(u)) ?? null;
  return {
    title: title || (file.meta.title === '' ? '' : stemOf(name)),
    blocks,
    refs,
    tags: head?.tags ?? tagsOf(meta.tags ?? meta.tag),
    createdAt,
    updatedAt,
    url,
    clip: meta.kind === 'clip',
    pinned: meta.pinned === true || meta.pinned === 'true',
    trashed: meta.deleted === true || meta.deleted === 'true',
    troubles,
  };
}
