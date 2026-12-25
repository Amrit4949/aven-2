/* The list of notes, the search behind it with why each note was found, and the searches that are kept.
   All of it only reads the notes: a search changes no note, its time, or any other. */

import { randomUUID } from 'node:crypto';
import type { SQLInputValue } from 'node:sqlite';
import { around, excerpt, finder, markAll, OPEN, wholeWords, type Found } from '../../shared/search/found';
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

/** The notes of a question in their order. With typed words every one of them is named at once: ranking them is
    the work, and counting them by themselves would do it again. */
interface Asked {
  total: number;
  /** Typed words are looked for as the index knows words, or inside words; null where none are typed. */
  how: 'words' | 'inside' | null;
  q: Question;
  leftOut: boolean;
  /** The part of them asked for. */
  page: (limit: number, offset: number) => string[];
}

/** Title first, then the words of the note, then tags and pictures; within each by how well they match. A column
    that is weighed with nothing gives a note a mark of 0 unless the words are in that very column. */
const BEST = `(SELECT noteId, bm25(find, 0, 8, 1, 0.5) AS score, bm25(find, 0, 1, 0, 0) AS inTitle,
  bm25(find, 0, 0, 1, 0) AS inBody FROM find WHERE find MATCH ?) f JOIN notes n ON n.id = f.noteId`;
const BEST_FIRST = 'f.inTitle >= 0, f.inBody >= 0, f.score, n.updatedAt DESC';
/** "One of these", however many they are: a list loaded to its end names every note. */
const ONE_OF = '(SELECT value FROM json_each(?))';
/** So much of each note's words is read at first. */
const START = 3000;

export class Lists extends Notes {
  list(where: Where = {}, sort: Sort = 'updated', limit = 200, offset = 0): Listed {
    const asked = this.asked(where, sort);
    const ids = asked.page(limit, offset);
    const heads = this.all<Row>(`SELECT ${HEAD} FROM notes n WHERE n.id IN ${ONE_OF}`, JSON.stringify(ids));
    const of = new Map(heads.map((r) => [String(r.id), r]));
    const notes = ids.flatMap((id) => (of.has(id) ? [this.head(of.get(id)!)] : []));
    if (asked.how) this.why(notes, asked.q, asked.how === 'inside');
    const { unknown } = asked.q;
    return { notes, total: asked.total, ...(unknown.length ? { unknown, leftOut: asked.leftOut } : {}) };
  }

  /** Every note of a list, also those not shown yet: what "choose all" chooses. */
  listIds(where: Where = {}, sort: Sort = 'updated'): string[] {
    const asked = this.asked(where, sort);
    return asked.page(asked.total, 0);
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
    const cond = q.and.join(' AND ');
    if (!q.match) {
      // Counted by itself: counted beside the rows, every row's words were read, only to be left out again.
      const total = this.one<{ n: number }>(`SELECT count(*) AS n FROM notes n WHERE ${cond}`, ...q.values)?.n ?? 0;
      const sql = `SELECT n.id FROM notes n WHERE ${cond} ORDER BY ${listed} LIMIT ? OFFSET ?`;
      const page = (limit: number, offset: number) =>
        this.all<{ id: string }>(sql, ...q.values, limit, offset).map((r) => r.id);
      return { total, how: null, q, leftOut: false, page };
    }
    const named = (how: 'words' | 'inside', sql: string, values: SQLInputValue[]): Asked => {
      const ids = this.all<{ id: string }>(sql, ...values).map((r) => r.id);
      const page = (limit: number, offset: number) => ids.slice(offset, offset + limit);
      return { total: ids.length, how, q, leftOut: false, page };
    };
    const best = named('words', `SELECT n.id FROM ${BEST} WHERE ${cond} ORDER BY ${where.keepOrder ? listed : BEST_FIRST}`, [q.match, ...q.values]); // prettier-ignore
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
    const order = where.keepOrder ? listed : `NOT (${title.sql}), NOT (${body.sql}), ${q.order}`;
    const ordered = where.keepOrder ? [] : [...title.values, ...body.values];
    return named('inside', `SELECT n.id FROM notes n WHERE ${cond} AND ${any.sql} ORDER BY ${order}`, [
      ...q.values,
      ...any.values,
      ...ordered,
    ]);
  }

  /** Why each of these notes was found. The index's own `snippet` is not used: on long notes it takes many times
      as long as the whole search may (measured), and it can cut a joined letter in two. */
  private why(notes: NoteHead[], q: Question, inside: boolean): void {
    const sought = inside ? finder(q.insideWords, [], true) : finder(q.words, q.phrases);
    if (!sought || !notes.length) return;
    const ids = notes.map((n) => n.id);
    // Most words are found near the top, and copying every note whole would take most of the search's time.
    const rows = this.all<Indexed & { more: number }>(
      `SELECT noteId, title, substr(body, 1, ${START}) AS body, length(body) > ${START} AS more, extra
       FROM find WHERE noteId IN ${ONE_OF}`,
      JSON.stringify(ids),
    );
    const of = new Map(rows.map((r) => [r.noteId, r]));
    const deeper = rows.filter((r) => r.more && excerpt(r.body, sought, true) === null).map((r) => r.noteId);
    if (deeper.length)
      for (const { noteId, body } of this.all<Indexed>(
        `SELECT noteId, body FROM find WHERE noteId IN ${ONE_OF}`,
        JSON.stringify(deeper),
      ))
        of.get(noteId)!.body = body;
    const unseen: NoteHead[] = [];
    for (const note of notes) {
      const row = of.get(note.id);
      if (!row) continue;
      note.found = found(note, row, sought);
      if (!note.found) unseen.push(note);
    }
    // The index knows "resume" for "résumé", which the search above does not: for those few it marks them itself.
    if (inside || !unseen.length) return;
    const marked = this.all<Indexed>(
      `SELECT noteId, highlight(find, 1, char(2), char(3)) AS title, highlight(find, 2, char(2), char(3)) AS body,
         highlight(find, 3, char(2), char(3)) AS extra
       FROM find WHERE find MATCH ? AND noteId IN ${ONE_OF}`,
      q.match,
      JSON.stringify(unseen.map((n) => n.id)),
    );
    const theirs = new Map(marked.map((r) => [r.noteId, r]));
    for (const note of unseen) {
      const row = theirs.get(note.id);
      if (row) note.found = foundMarked(note, row);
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

interface Indexed {
  noteId: string;
  title: string;
  body: string;
  extra: string;
}
/** The first line of `extra` is the note's tags; what was read in its pictures follows. */
function parts(extra: string): { tags: string; pictures: string } {
  const at = extra.indexOf('\n');
  return at < 0 ? { tags: extra, pictures: '' } : { tags: extra.slice(0, at), pictures: extra.slice(at + 1) };
}

/** What one note was found by; nothing when none of its texts holds a word as `sought` reads them. */
function found(note: NoteHead, row: Indexed, sought: RegExp): Found | undefined {
  const { tags, pictures } = parts(row.extra);
  const title = note.title ? markAll(row.title, sought) : null;
  const body = excerpt(row.body, sought);
  if (body) return { title, text: body, in: 'words' };
  const read = excerpt(pictures.replaceAll('\n', ' '), sought);
  if (read) return { title, text: read, in: 'picture' };
  // Each tag by itself, with its "#".
  const named = tags ? note.tags.flatMap((t) => markAll(t.normalize('NFC'), sought) ?? []) : [];
  if (named.length) return { title, text: named.map((t) => `#${t}`).join(' '), in: 'tags' };
  return title ? { title, text: null, in: 'words' } : undefined;
}

/** The same out of texts that the index marked itself. */
function foundMarked(note: NoteHead, row: Indexed): Found {
  const marked = (text: string) => text.includes(OPEN);
  const { tags, pictures } = parts(row.extra);
  const title = note.title && marked(row.title) ? wholeWords(row.title) : null;
  if (marked(row.body)) return { title, text: around(row.body), in: 'words' };
  if (marked(pictures)) return { title, text: around(pictures.replaceAll('\n', ' ')), in: 'picture' };
  return { title, text: marked(tags) ? `#${wholeWords(tags)}` : null, in: marked(tags) ? 'tags' : 'words' };
}
