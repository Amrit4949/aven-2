/* Links between notes: which notes can be linked to, what the linked notes are called today, and which notes
   point at one. All of it only reads. A link holds the id of its note, so a new name breaks nothing. */

import { findHeading, headingsOf, isHeadingLink, SEPARATOR, type Heading } from '../../shared/doc/headings';
import type { DocNode, NoteDoc } from '../../shared/doc/types';
import { withIds } from '../../editor/openDoc';
import { withoutJoiners } from '../../shared/text/joiners';
import type { Row } from './base';
import { HEAD, type NoteHead } from './notes';
import { Order } from './order';

export interface LinkChoice {
  id: string;
  /** The title, or the first line of a note without one. */
  name: string;
  notebookId: string;
}
export interface LinkName {
  id: string;
  name: string;
  trashed: boolean;
}
export interface LinkFrom {
  id: string;
  name: string;
  /** The words round the link. */
  line: string;
}

const CHOICES = 8;
/** How many signs stand on each side of the link in the line that is shown. */
const ROUND = 70;
const letters = new Intl.Segmenter();
const plain = (s: string): string => withoutJoiners(s).toLowerCase().replace(/\s+/g, ' ').trim();
const nameOf = (title: string, text: string | null): string =>
  title.trim() || (text?.split('\n')[0] ?? '').trim() || 'Untitled';
/* The words stand behind the whole note in the file, so they are read only for a note without a title:
   read for every row, a list of choices took 45 ms with 2,000 long notes. */
const FIRST = "CASE WHEN trim(title) = '' THEN substr(text, 1, 200) END AS text";

/** The last `n` signs of `s`, or with `fromStart` the first ones, never half a letter. */
function cut(s: string, n: number, fromStart: boolean): string {
  const all = Array.from(letters.segment(s), (x) => x.segment);
  if (all.length <= n) return s;
  return fromStart ? `${all.slice(0, n).join('')}…` : `…${all.slice(-n).join('')}`;
}

/** The words of the block that holds the first link to `to`, cut to what stands near the link. `called` says what
    such a link is shown as. */
function lineWith(doc: DocNode, to: string, called: (link: DocNode) => string): string | null {
  const words = (n: DocNode): string => {
    if (n.type === 'text') return n.text ?? '';
    if (n.type === 'noteLink')
      return String(n.attrs?.label ?? (n.attrs?.id === to ? called(n) : (n.attrs?.title ?? '')));
    if (n.type === 'hardBreak') return ' ';
    return (n.content ?? []).map(words).join('');
  };
  const content = doc.content ?? [];
  const at = content.findIndex((n) => n.type === 'noteLink' && n.attrs?.id === to);
  if (at >= 0) {
    const link = words(content[at]!);
    const before = content.slice(0, at).map(words).join('');
    const after = content
      .slice(at + 1)
      .map(words)
      .join('');
    return `${cut(before, ROUND, false)}${link}${cut(after, ROUND, true)}`.trim();
  }
  for (const child of content) {
    const found = lineWith(child, to, called);
    if (found !== null) return found;
  }
  return null;
}

export class Links extends Order {
  /** The notes a link could point at, the best for `typed` first: named just so, beginning so, holding it.
      With nothing typed, those written in last. `open` is the note the link is put into: it is left out. */
  linkChoices(typed: string, open: string): LinkChoice[] {
    const sought = plain(typed);
    const found: { rank: number; choice: LinkChoice }[] = [];
    const rows = this.all<{ id: string; title: string; text: string | null; notebookId: string }>(
      `SELECT id, title, ${FIRST}, notebookId FROM notes
       WHERE trashedAt IS NULL AND id <> ? ORDER BY updatedAt DESC`,
      open,
    );
    for (const row of rows) {
      const name = nameOf(row.title, row.text);
      const has = plain(name);
      const rank = !sought || has === sought ? 0 : has.startsWith(sought) ? 1 : has.includes(sought) ? 2 : -1;
      if (rank >= 0) found.push({ rank, choice: { id: row.id, name, notebookId: row.notebookId } });
    }
    // Sorting keeps the order by time within each rank.
    return found
      .sort((a, b) => a.rank - b.rank)
      .slice(0, CHOICES)
      .map((f) => f.choice);
  }

  /** What the notes with these ids are called now. One that is not in the library has no answer. */
  titles(ids: string[]): LinkName[] {
    return ids.flatMap((id) => {
      const row = this.one<{ title: string; text: string | null; trashedAt: number | null }>(
        `SELECT title, ${FIRST}, trashedAt FROM notes WHERE id = ?`,
        id,
      );
      return row ? [{ id, name: nameOf(row.title, row.text), trashed: row.trashedAt !== null }] : [];
    });
  }

  /** The headings of a note as it is kept; one of before may lack an id, and gets the one the editor gives it. */
  private headingsIn(noteId: string): Heading[] {
    const row = this.one<{ doc: string }>('SELECT doc FROM notes WHERE id = ?', noteId);
    return row ? headingsOf(withIds(JSON.parse(row.doc) as NoteDoc)) : [];
  }

  /** The words today of the heading each pair of note and anchor names; null where there is none. */
  headingNames(links: [string, string][]): (string | null)[] {
    const read = new Map<string, Heading[]>();
    return links.map(([id, anchor]) => {
      let all = read.get(id);
      if (!all) read.set(id, (all = this.headingsIn(id)));
      return findHeading(all, anchor)?.words ?? null;
    });
  }

  /** The rows of these notes, in this order. One that is in the trash, or was never written, is left out. */
  heads(ids: string[]): NoteHead[] {
    return ids.flatMap((id) =>
      this.all<Row>(`SELECT ${HEAD} FROM notes n WHERE n.id = ? AND n.trashedAt IS NULL`, id).map((r) => this.head(r)),
    );
  }

  /** The notes that point at this one, the last written first. Those in the trash are left out. */
  linksTo(id: string): LinkFrom[] {
    const [target] = this.titles([id]);
    const name = target?.name ?? '';
    let headings: Heading[] | null = null;
    /** As the link is shown: the note's name, and the heading where it was made to one. */
    const called = (link: DocNode): string => {
      if (!isHeadingLink(link.attrs ?? {})) return name;
      const heading = findHeading((headings ??= this.headingsIn(id)), String(link.attrs!.anchor));
      return heading ? `${name}${SEPARATOR}${heading.words}` : String(link.attrs!.title);
    };
    return this.all<{ id: string; title: string; text: string; doc: string }>(
      `SELECT n.id, n.title, substr(n.text, 1, 200) AS text, n.doc FROM links l JOIN notes n ON n.id = l.fromId
       WHERE l.toId = ? AND n.trashedAt IS NULL ORDER BY n.updatedAt DESC`,
      id,
    ).map((row) => ({
      id: row.id,
      name: nameOf(row.title, row.text),
      line: lineWith(JSON.parse(row.doc) as DocNode, id, called) ?? '',
    }));
  }
}
