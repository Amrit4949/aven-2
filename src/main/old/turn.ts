/* One old note, turned into a new document. Nothing is read or written here. */

import { NOTE_SIZES } from '../../shared/doc/look';
import { emptyDoc, type DocMark, type DocNode, type NoteDoc, textDoc } from '../../shared/doc/types';
import { rawWords } from '../../shared/legacy/check';
import { readBody } from '../../shared/legacy/markdown';
import type { PageLook } from '../library/notes';
import { list, text, time, type OldNote, type OldRecord } from './types';

export interface TurnHelp {
  resolveNote: (title: string) => string | null;
  /** The new id of a picture, recording or document, or null if it is not there. */
  file: (oldId: string) => string | null;
  /** Pen marks that lay over this picture. */
  ink: (oldId: string) => unknown[] | null;
}
export interface TurnedComment {
  id: string;
  quote: string;
  text: string;
  createdAt: number;
}
export interface Turned {
  doc: NoteDoc;
  /** Every word that must stand in it, taken from the old record without the reader that made the document. */
  words: string;
  /** Old ids of pictures, recordings and documents that are mentioned and not there. */
  missing: string[];
  /** All old ids that are mentioned. */
  mentioned: string[];
  comments: TurnedComment[];
  /** Comments whose words stand nowhere any more. They are kept, but hang on nothing. */
  unplaced: number;
  /** The reader failed, and the text came as it was written. */
  plain: boolean;
}

const FILE_NODES = new Set(['picture', 'recording', 'attachment']);
const uuidLike = (id: string) => /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(id);

/** Finds a note by its title: in the same notebook first, then the one changed last. */
export function titles(notes: OldNote[]): (notebookId: string) => (title: string) => string | null {
  const key = (s: string) => s.normalize('NFC').trim().toLowerCase();
  const all = new Map<string, OldNote[]>();
  for (const n of notes) {
    const k = key(text(n.title));
    if (k) all.set(k, [...(all.get(k) ?? []), n]);
  }
  for (const same of all.values())
    same.sort(
      (a, b) =>
        Number(Boolean(a.deleted)) - Number(Boolean(b.deleted)) || (time(b.updatedAt) ?? 0) - (time(a.updatedAt) ?? 0),
    );
  return (notebookId) => (title) => {
    const same = all.get(key(title)) ?? [];
    return (same.find((n) => !n.deleted && n.notebookId === notebookId) ?? same[0])?.id ?? null;
  };
}

/** A text of the old app as a document, with the new ids of its pictures. */
export function turnBody(body: string, help: TurnHelp): Pick<Turned, 'doc' | 'missing' | 'mentioned' | 'plain'> {
  const missing = new Set<string>();
  const mentioned = new Set<string>();
  const visit = (n: DocNode): DocNode => {
    if (FILE_NODES.has(n.type) && n.attrs?.id) {
      const old = String(n.attrs.id);
      const id = help.file(old);
      const ink = n.type === 'picture' ? help.ink(old) : null;
      mentioned.add(old);
      if (!id) missing.add(old);
      return { ...n, attrs: { ...n.attrs, id: id ?? old, ...(ink?.length ? { ink } : {}) } };
    }
    return n.content ? { ...n, content: n.content.map(visit) } : n;
  };
  let doc: NoteDoc;
  let plain = false;
  try {
    doc = visit(readBody(body, { resolveNote: help.resolveNote })) as NoteDoc;
  } catch {
    // Better every sign as it was typed than no note.
    doc = textDoc(body);
    plain = true;
  }
  return { doc, missing: [...missing], mentioned: [...mentioned], plain };
}

export function turnNote(note: OldNote, help: TurnHelp): Turned {
  const body = text(note.body);
  const main = turnBody(body, help);
  const missing = new Set(main.missing);
  const mentioned = new Set(main.mentioned);
  let { plain } = main;
  const content = [...main.doc.content];
  const words = [plain ? body : rawWords(body)];
  const add = (block: DocNode) => {
    const [first] = content;
    if (content.length === 1 && first?.type === 'paragraph' && !first.content) content.pop();
    content.push(block);
  };

  for (const box of list(note.boxes)) {
    const title = text(box.title).trim();
    const inner = turnBody(text(box.body), help);
    for (const id of inner.missing) missing.add(id);
    for (const id of inner.mentioned) mentioned.add(id);
    plain ||= inner.plain;
    if (!title && !text(box.body).trim()) continue;
    const head: DocNode = { type: 'paragraph', content: [{ type: 'text', text: title, marks: [{ type: 'bold' }] }] };
    const rest = text(box.body).trim() ? inner.doc.content : [];
    add({ type: 'callout', attrs: { kind: 'note' }, content: [...(title ? [head] : []), ...rest] });
    words.push(title, inner.plain ? text(box.body) : rawWords(text(box.body)));
  }

  const chips: DocNode[] = [];
  for (const r of list(note.recordings)) {
    const old = text(r.id).toLowerCase();
    if (!old || mentioned.has(old)) continue; // it stands in the text already
    const id = help.file(old);
    const name = text(r.name) || 'Recording';
    mentioned.add(old);
    if (!id) missing.add(old);
    if (chips.length) chips.push({ type: 'text', text: ' ' });
    chips.push({ type: 'recording', attrs: { id: id ?? old, name } });
    words.push(name);
  }
  if (chips.length) add({ type: 'paragraph', content: chips });

  const comments = list(note.comments).map((c, i): TurnedComment => {
    const id = text(c.id);
    // Short ids of the old app may be the same in two notes.
    const own = uuidLike(id) ? id : `${note.id}:${id || i}`;
    return {
      id: own,
      quote: text(c.quote),
      text: text(c.text),
      createdAt: time(c.createdAt) ?? time(note.createdAt) ?? 0,
    };
  });
  const doc: NoteDoc = { type: 'doc', content: content.length ? content : emptyDoc().content };
  const placed = placeComments(doc, comments);
  return {
    doc: placed.doc,
    words: words.join('\n'),
    missing: [...missing],
    mentioned: [...mentioned],
    comments,
    unplaced: placed.unplaced,
    plain,
  };
}

/** Hangs each comment on the first place where its words stand. Spaces do not count, for they changed on
    the way, and the words may run over several marks, lines and blocks. */
export function placeComments(
  doc: NoteDoc,
  comments: { id: string; quote: string }[],
): { doc: NoteDoc; unplaced: number } {
  const wanted = comments.map((c) => ({ id: c.id, quote: c.quote.replace(/\s+/g, '') }));
  if (!wanted.length) return { doc, unplaced: 0 };
  // Every sign that is no space, with the piece of text it comes from.
  let signs = '';
  const from: { node: DocNode; at: number }[] = [];
  const gather = (n: DocNode) => {
    if (n.type === 'text') {
      const s = n.text ?? '';
      for (let at = 0; at < s.length; at += 1) {
        if (/\s/.test(s[at] as string)) continue;
        signs += s[at];
        from.push({ node: n, at });
      }
    } else if (n.type !== 'codeBlock') (n.content ?? []).forEach(gather); // code cannot carry a comment
  };
  gather(doc);
  const marks = new Map<DocNode, { id: string; from: number; to: number }[]>();
  let unplaced = 0;
  for (const { id, quote } of wanted) {
    const start = quote ? signs.indexOf(quote) : -1;
    let hung = false;
    for (let i = start; start >= 0 && i < start + quote.length; i += 1) {
      const { node, at } = from[i] as { node: DocNode; at: number };
      if (node.marks?.some((m) => m.type === 'code')) continue;
      hung = true;
      const own = marks.get(node) ?? [];
      marks.set(node, own);
      const last = own.at(-1);
      if (last?.id === id) last.to = at + 1;
      else own.push({ id, from: at, to: at + 1 });
      // The spaces at the edge of a piece belong to it too, unless the words begin or end there.
      const mine = own.at(-1) as { from: number; to: number };
      if (node !== from[start]?.node) mine.from = 0;
      if (node !== from[start + quote.length - 1]?.node) mine.to = (node.text ?? '').length;
    }
    if (!hung) unplaced += 1;
  }
  const cut = (n: DocNode): DocNode[] => {
    const own = marks.get(n);
    if (!own) return [n.content ? { ...n, content: n.content.flatMap(cut) } : n];
    const s = n.text ?? '';
    const edges = [...new Set([0, s.length, ...own.flatMap((m) => [m.from, m.to])])].sort((a, b) => a - b);
    return edges.slice(1).map((to, i): DocNode => {
      const start = edges[i] as number;
      const here = own
        .filter((m) => m.from <= start && m.to >= to)
        .map((m): DocMark => ({ type: 'comment', attrs: { id: m.id } }));
      const old = n.marks ?? [];
      const links = old.filter((m) => m.type === 'link').length;
      const all = [...old.slice(0, links), ...here, ...old.slice(links)]; // the editor's own order
      return { type: 'text', text: s.slice(start, to), ...(all.length ? { marks: all } : {}) };
    });
  };
  return { doc: marks.size ? { ...doc, content: doc.content.flatMap(cut) } : doc, unplaced };
}

/** How the old page looked, in the choices this app has. */
export function turnLook(n: OldNote): PageLook {
  const look: PageLook = {};
  if (['wide', 'extrawide', 'canvas', 'full'].includes(text(n.pageSize))) look.width = 'wide';
  if (n.pageStyle === 'ruled' || n.pageStyle === 'grid') look.paper = n.pageStyle;
  if (n.fontStyle === 'serif' || n.fontStyle === 'slab') look.font = 'serif';
  if (n.fontStyle === 'mono') look.font = 'mono';
  const size = Number(n.textSize);
  if (size > 0) {
    const near = NOTE_SIZES.reduce((a, b) => (Math.abs(b - size) < Math.abs(a - size) ? b : a));
    if (near !== 16) look.size = near; // 16 is the usual size, and a note without one of its own follows it
  }
  return look;
}

/** The address a captured page came from. */
export function sourceOf(n: OldNote): string | null {
  const meta = n.captureMeta as OldRecord | string | null | undefined;
  const found =
    typeof meta === 'string' ? [meta] : meta ? [meta.url, meta.address, meta.href, meta.source, meta.sourceUrl] : [];
  return found.find((u): u is string => typeof u === 'string' && /^https?:\/\/\S+$/i.test(u)) ?? null;
}
