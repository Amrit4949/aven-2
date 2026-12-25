/* The list of notes, the search behind it with why each note was found, and the searches that are kept.
   All of it only reads the notes: a search changes no note, its time, or any other. */

import { randomUUID } from 'node:crypto';
import type { SQLInputValue } from 'node:sqlite';
import { around, markWords, OPEN, wholeWords, type Found } from '../../shared/search/found';
import type { Row } from './base';
import { HEAD, Notes, type NoteHead } from './notes';
import { likeInside, question, type Question, type Sort, type Where } from './search';

export interface Listed {
  notes: NoteHead[];
  total: number;
  /** Words written like a special word that the search does not know. */
  unknown?: string[];
  /** Nothing was found with those words, so these notes are found without them. */
  leftOut?: boolean;
}
export interface SavedSearch {
  id: string;
  name: string;
  query: string;
}

/** The notes of a question, and how typed words are looked for in them: as the search index knows words, or
    inside words, or not at all. */
interface Asked {
  from: string;
  cond: string;
  values: SQLInputValue[];
  order: string;
  orderValues: SQLInputValue[];
  total: number;
  how: 'words' | 'inside' | null;
  q: Question;
  leftOut: boolean;
}

/** Title first, then the words of the note, then tags and pictures; within each by how well they match. A column
    that is weighed with nothing gives a note a mark of 0 unless the words are in that very column. */
const BEST = `(SELECT noteId, bm25(find, 0, 8, 1, 0.5) AS score, bm25(find, 0, 1, 0, 0) AS inTitle,
  bm25(find, 0, 0, 1, 0) AS inBody FROM find WHERE find MATCH ?) f JOIN notes n ON n.id = f.noteId`;
const BEST_FIRST = 'f.inTitle >= 0, f.inBody >= 0, f.score, n.updatedAt DESC';
const marks = (n: number) => Array.from({ length: n }, () => '?').join();

export class Lists extends Notes {
  list(where: Where = {}, sort: Sort = 'updated', limit = 200, offset = 0): Listed {
    const asked = this.asked(where, sort);
    const rows = this.all<Row>(
      `SELECT ${HEAD} FROM ${asked.from} WHERE ${asked.cond} ORDER BY ${asked.order} LIMIT ? OFFSET ?`,
      ...asked.values,
      ...asked.orderValues,
      limit,
      offset,
    );
    const notes = rows.map((r) => this.head(r));
    if (asked.how === 'words') this.why(notes, asked.q);
    if (asked.how === 'inside') this.whyInside(notes, asked.q);
    const { unknown } = asked.q;
    return { notes, total: asked.total, ...(unknown.length ? { unknown, leftOut: asked.leftOut } : {}) };
  }

  /** Every note of a list, also those not shown yet: what "choose all" chooses. */
  listIds(where: Where = {}, sort: Sort = 'updated'): string[] {
    const asked = this.asked(where, sort);
    return this.all<{ id: string }>(
      `SELECT n.id FROM ${asked.from} WHERE ${asked.cond} ORDER BY ${asked.order}`,
      ...asked.values,
      ...asked.orderValues,
    ).map((r) => r.id);
  }

  /** What a list asks. If a word it does not know leaves nothing to show, the rest of the search is asked, so
      that an old search says what it could not read instead of finding nothing. */
  private asked(where: Where, sort: Sort): Asked {
    const q = question(where, sort, this.now());
    const asked = this.ask(where, q);
    if (asked.total || !q.unknown.length) return asked;
    const rest = question(where, sort, this.now(), true);
    // With nothing left to go by, every note would come: that is not what was searched for.
    if (!rest.narrows) return asked;
    return { ...this.ask(where, rest), leftOut: true };
  }

  private ask(where: Where, q: Question): Asked {
    const listed = where.byTimeOnly || where.trashed ? q.order : `n.pinnedAt IS NULL, ${q.order}`;
    const count = (part: Omit<Asked, 'total' | 'q' | 'leftOut'>): Asked => {
      // Counted by itself: counted beside the rows, every row's words were read, only to be left out again.
      const sql = `SELECT count(*) AS n FROM ${part.from} WHERE ${part.cond}`;
      return { ...part, total: this.one<{ n: number }>(sql, ...part.values)?.n ?? 0, q, leftOut: false };
    };
    const plain = { orderValues: [] as SQLInputValue[] };
    if (!q.match) return count({ from: 'notes n', cond: q.and.join(' AND '), values: q.values, order: listed, ...plain, how: null }); // prettier-ignore
    const best = count({
      from: BEST,
      cond: q.and.join(' AND '),
      values: [q.match, ...q.values],
      order: where.keepOrder ? listed : BEST_FIRST,
      ...plain,
      how: 'words',
    });
    if (best.total) return best;
    // Nothing begins with these words: look inside words too ("stitution" finds "constitution"), in the title, the
    // words and the words of pictures, not in tags. The index holds every text in NFC, so a letter written in two
    // parts finds the same letter written in one.
    const holds = (columns: string[]) => {
      const one = columns.map((c) => `${c} LIKE ? ESCAPE '\\'`).join(' OR ');
      return {
        sql: q.insideWords.map(() => `n.id IN (SELECT noteId FROM find WHERE ${one})`).join(' AND '),
        values: q.insideWords.flatMap((w) => columns.map(() => likeInside(w))),
      };
    };
    // The first line of `extra` is the tags; what was read in pictures follows.
    const any = holds(['title', 'body', 'substr(extra, instr(extra, char(10)) + 1)']);
    const [title, body] = [holds(['title']), holds(['body'])];
    return count({
      from: 'notes n',
      cond: [...q.and, any.sql].join(' AND '),
      values: [...q.values, ...any.values],
      order: where.keepOrder ? listed : `NOT (${title.sql}), NOT (${body.sql}), ${q.order}`,
      orderValues: where.keepOrder ? [] : [...title.values, ...body.values],
      how: 'inside',
    });
  }

  /** Why each of these notes was found, when its words begin as the typed ones do. */
  private why(notes: NoteHead[], q: Question): void {
    if (!notes.length) return;
    // The engine's own short cut, but for a note with a joiner in it: there it can cut a joined letter in two.
    const rows = this.all<{ noteId: string; title: string; body: string; extra: string }>(
      `SELECT noteId, highlight(find, 1, char(2), char(3)) AS title,
         CASE WHEN instr(body, char(8204)) OR instr(body, char(8205)) THEN highlight(find, 2, char(2), char(3))
           ELSE snippet(find, 2, char(2), char(3), '…', 14) END AS body,
         highlight(find, 3, char(2), char(3)) AS extra
       FROM find WHERE find MATCH ? AND noteId IN (${marks(notes.length)})`,
      q.match,
      ...notes.map((n) => n.id),
    );
    const of = new Map(rows.map((r) => [r.noteId, r]));
    for (const note of notes) {
      const row = of.get(note.id);
      if (!row) continue;
      const [tags = '', ...pictures] = row.extra.split('\n');
      note.found = found(note, row.title, row.body, pictures.join(' '), tags, q.insideWords);
    }
  }

  /** The same for words that only stand inside other words. */
  private whyInside(notes: NoteHead[], q: Question): void {
    const rows = this.all<{ noteId: string; title: string; body: string; extra: string }>(
      `SELECT noteId, title, body, extra FROM find WHERE noteId IN (${marks(notes.length)})`,
      ...notes.map((n) => n.id),
    );
    const of = new Map(rows.map((r) => [r.noteId, r]));
    for (const note of notes) {
      const row = of.get(note.id);
      if (!row) continue;
      const [tags = '', ...pictures] = row.extra.split('\n');
      const mark = (text: string) => markWords(text, q.insideWords) ?? '';
      note.found = found(note, mark(row.title), mark(row.body), mark(pictures.join(' ')), mark(tags), q.insideWords);
    }
  }

  // ---- saved searches ------------------------------------------------------------------------

  searches(): SavedSearch[] {
    return this.all('SELECT id, name, query FROM searches WHERE deletedAt IS NULL ORDER BY position, name');
  }

  /** Keeps a search, or renames one. With the id of a removed one, that one comes back. */
  saveSearch(from: { id?: string; name?: string; query: string }): SavedSearch {
    const query = from.query.trim().slice(0, 500);
    if (!query) throw new Error('A search needs words');
    const name = from.name?.trim().slice(0, 200) || query;
    return this.tx(() => {
      if (!from.id) {
        const there = this.one<SavedSearch>(
          'SELECT id, name, query FROM searches WHERE query = ? AND deletedAt IS NULL',
          query,
        );
        if (there) return there;
      }
      const id = from.id ?? randomUUID();
      this.run(
        `INSERT INTO searches (id, name, query, position) VALUES (?, ?, ?, (SELECT coalesce(max(position), 0) + 1 FROM searches))
         ON CONFLICT (id) DO UPDATE SET name = excluded.name, query = excluded.query, deletedAt = NULL`,
        id,
        name,
        query,
      );
      this.changed('places');
      return { id, name, query };
    });
  }

  /** A removed search keeps its row, marked, so that it can come back. */
  removeSearch(id: string): void {
    this.tx(() => {
      const done = this.run('UPDATE searches SET deletedAt = ? WHERE id = ? AND deletedAt IS NULL', this.now(), id);
      if (done.changes) this.changed('places');
    });
  }
}

/** Puts together what one note was found by, out of its marked texts. */
function found(note: NoteHead, title: string, body: string, pictures: string, tags: string, words: string[]): Found {
  const marked = (text: string) => text.includes(OPEN);
  const inTitle = note.title && marked(title) ? wholeWords(title) : null;
  if (marked(body)) return { title: inTitle, text: around(body), in: 'words' };
  if (marked(pictures)) return { title: inTitle, text: around(pictures), in: 'picture' };
  if (!marked(tags)) return { title: inTitle, text: null, in: 'words' };
  // Each tag by itself, with its "#". One the engine knew by other letters ("resume" for "résumé") is as it is.
  const named = note.tags.flatMap((t) => markWords(t.normalize('NFC'), words) ?? []);
  return { title: inTitle, text: (named.length ? named : [tags]).map((t) => `#${t}`).join(' '), in: 'tags' };
}
