/* What the actions share about a note's content: the schema, how a block is named to an app, and the words said
   about a note. */

import { getSchema } from '@tiptap/core';
import type { Schema } from '@tiptap/pm/model';
import { withIds } from '../../editor/openDoc';
import { noteSchema } from '../../editor/schema';
import { keyOf } from '../../shared/agent/norm';
import { shortId, WITH_ID } from '../../shared/doc/ids';
import type { DocNode, NoteDoc } from '../../shared/doc/types';
import { dayOf } from '../../shared/text/days';
import type { Library, Note } from '../library/library';
import { Refusal } from './types';

let made: Schema | null = null;
export const theSchema = (): Schema => (made ??= getSchema(noteSchema()));
export const blockKey = (block: DocNode): string => keyOf(block, theSchema());

const isBlank = (n: DocNode) => n.type === 'paragraph' && !n.content?.length;
/** Whether two notes say the same, but for the empty lines the editor keeps at their end. A block that is the same to
    the letter is not read through the schema: in a long note that would take longer than all else. */
export function sameDoc(a: NoteDoc, b: NoteDoc): boolean {
  const ending = (doc: NoteDoc) => {
    let end = doc.content.length;
    while (end && isBlank(doc.content[end - 1]!)) end -= 1;
    return end;
  };
  const end = ending(a);
  if (end !== ending(b)) return false;
  for (let i = 0; i < end; i += 1) {
    const [x, y] = [a.content[i]!, b.content[i]!];
    if (x !== y && JSON.stringify(x) !== JSON.stringify(y) && blockKey(x) !== blockKey(y)) return false;
  }
  return true;
}

/** What a change left by itself, where the window wrote more with it: words the owner typed in the same moment. They
    are not the app's, and "Undo" must not take them. */
export const beside = (written: NoteDoc, planned: NoteDoc): NoteDoc | undefined =>
  sameDoc(written, planned) ? undefined : planned;

/** The names of a note's top blocks: a block's own id, or for one without, where it stands ("~3"), which holds for
    this `rev` only. A heading without an id has the one the editor gives it, which links to it use. */
export function blockIds(doc: NoteDoc): string[] {
  const editors = withIds(doc).content;
  const seen = new Set<string>();
  return doc.content.map((block, i) => {
    const own = typeof block.attrs?.bid === 'string' ? block.attrs.bid : null;
    const id = own ?? (block.type === 'heading' ? String(editors[i]!.attrs?.bid) : null);
    if (!id || seen.has(id)) return `~${i + 1}`;
    seen.add(id);
    return id;
  });
}

/** New blocks, each with an id of its own, as the editor would give one. */
export function freshIds(blocks: DocNode[]): DocNode[] {
  const visit = (n: DocNode): DocNode => {
    const next = n.content ? { ...n, content: n.content.map(visit) } : n;
    return WITH_ID.includes(n.type) ? { ...next, attrs: { ...next.attrs, bid: shortId() } } : next;
  };
  return blocks.map(visit);
}

/** A block written anew keeps its id, and so do blocks inside it that are still there, by kind and words: links into
    them go on leading there. */
export function keepIds(old: DocNode, next: DocNode): DocNode {
  const words = (n: DocNode): string => n.text ?? (n.content ?? []).map(words).join('');
  const had: DocNode[] = [];
  const collect = (n: DocNode) => {
    if (n !== old && WITH_ID.includes(n.type) && typeof n.attrs?.bid === 'string') had.push(n);
    n.content?.forEach(collect);
  };
  collect(old);
  const visit = (n: DocNode): DocNode => {
    const at = had.findIndex((h) => h.type === n.type && words(h) === words(n));
    const bid = at >= 0 ? had.splice(at, 1)[0]!.attrs!.bid : n.attrs?.bid;
    const kept = n.content ? { ...n, content: n.content.map(visit) } : n;
    return WITH_ID.includes(n.type) && bid ? { ...kept, attrs: { ...kept.attrs, bid } } : kept;
  };
  return { ...next, ...(next.content ? { content: next.content.map(visit) } : {}) };
}

/** "2026-12-27 14:05", by this computer's clock. */
export function moment(at: number): string {
  const d = new Date(at);
  return `${dayOf(at)} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** A text no longer than `most`, cut between letters and marked so. For what an app is shown, never for what it
    sends. */
export function short(text: string, most: number): string {
  if (text.length <= most) return text;
  const near = new Intl.Segmenter().segment(text.slice(0, most + 20)).containing(most);
  return `${text.slice(0, near?.index ?? most)}…`;
}

export function noteOf(library: Library, id: unknown): Note {
  try {
    return library.readNote(String(id));
  } catch (e) {
    if (e instanceof Error && e.message.startsWith('No note')) throw new Refusal('There is no note with that id.');
    throw e;
  }
}

export function nameOf(note: { title: string; firstLine: string }): string {
  return short(note.title.trim() || note.firstLine.trim() || 'Untitled', 300);
}

/** A notebook named by its id or its name. */
export function notebookOf(library: Library, asked: string): { id: string; name: string } {
  const all = library.notebooks();
  const byId = all.find((b) => b.id === asked);
  if (byId) return byId;
  const same = all.filter((b) => b.name.trim().toLowerCase() === asked.trim().toLowerCase());
  if (same.length === 1) return same[0]!;
  if (same.length > 1) throw new Refusal('Several notebooks have that name; give its id, from list_notebooks.');
  throw new Refusal('There is no notebook of that name. list_notebooks gives them; make_notebook makes one.');
}

/** One line of words from outside: no line breaks, no control characters. */
export function oneLine(text: string, what: string): string {
  const clean = text.toWellFormed().trim();
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(clean)) throw new Refusal(`${what} is one line.`);
  return clean;
}

/** The web addresses of pictures that `after` holds and `before` did not: each a chip with "Get it", which asks that address
    once it is pressed, with whatever words the address carries. */
export function newWebAddresses(before: NoteDoc, after: NoteDoc): string[] {
  const of = (doc: NoteDoc) => {
    const found = new Set<string>();
    const walk = (node: DocNode) => {
      if (node.type === 'picture' && !node.attrs?.id && node.attrs?.src) found.add(String(node.attrs.src));
      node.content?.forEach(walk);
    };
    doc.content.forEach(walk);
    return found;
  };
  const had = of(before);
  return [...of(after)].filter((address) => !had.has(address));
}
