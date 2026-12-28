/* The list of notes, the search behind it with why each note was found, and the searches that are kept.
   All of it only reads the notes: a search changes no note, its time, or any other. */

import { randomUUID } from 'node:crypto';
import type { SQLInputValue } from 'node:sqlite';
import { around, excerpt, finder, markAll, OPEN, toMark, wholeWords, type Found } from '../../shared/search/found';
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
  /** With typed words, where each note stands in the search index: read by that, it is not searched for again. */
  rowOf?: Map<string, number>;
}

/** Title first, then the words of the note, then tags and pictures; within each by how well they match. A column
    that is weighed with nothing gives a note a mark of 0 unless the words are in that very column. */
const BEST = `(SELECT rowid AS r, noteId, bm25(find, 0, 8, 1, 0.5) AS score, bm25(find, 0, 1, 0, 0) AS inTitle,
  bm25(find, 0, 0, 1, 0) AS inBody FROM find WHERE find MATCH ?) f JOIN notes n ON n.id = f.noteId`;
const BEST_FIRST = 'f.inTitle >= 0, f.inBody >= 0, f.score, n.updatedAt DESC';
/** "One of these", however many they are: a list loaded to its end names every note. */
const ONE_OF = '(SELECT value FROM json_each(?))';
/** So much of each note's words is read at first. */
const START = 3000;

export class Lists extends Notes {
  list(where: Where = {}, sort: Sort = 'updated', limit = 200, offset = 0): Listed {
    const asked = this.asked(where, sort);
    // Asked for no rows, or with none there, only the number is told: the rows would go through every note once more.
    const ids = limit > 0 && asked.total > 0 ? asked.page(limit, offset) : [];
    const heads = this.all<Row>(`SELECT ${HEAD} FROM notes n WHERE n.id IN ${ONE_OF}`, JSON.stringify(ids));
    const of = new Map(heads.map((r) => [String(r.id), r]));
    const notes = ids.flatMap((id) => (of.has(id) ? [this.head(of.get(id)!)] : []));
    if (asked.how) this.why(notes, asked, asked.how === 'inside');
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
      const all = this.all<{ id: string; r: number }>(sql, ...values);
      const ids = all.map((x) => x.id);
      const page = (limit: number, offset: number) => ids.slice(offset, offset + limit);
      return { total: ids.length, how, q, leftOut: false, page, rowOf: new Map(all.map((x) => [x.id, x.r])) };
    };
    const best = named('words', `SELECT n.id, f.r FROM ${BEST} WHERE ${cond} ORDER BY ${where.keepOrder ? listed : BEST_FIRST}`, [q.match, ...q.values]); // prettier-ignore
    if (best.total) return best;
    // Nothing begins with these words: look inside words too ("stitution" finds "constitution"), in the title, the
    // words and the words of pictures, not in tags. The index holds every text in NFC, so a letter written in two
    // parts finds the same letter written in one. One pass over the index answers all of it.
    const like = q.insideWords.map(likeInside);
    // Every word in one of these columns.
    const holds = (...columns: string[]) => {
      const one = columns.map((c) => `${c} LIKE ? ESCAPE '\\'`).join(' OR ');
      return {
        sql: like.map(() => `(${one})`).join(' AND '),
        values: like.flatMap((w) => columns.map(() => w)),
      };
    };
    // The first line of `extra` is the tags; what was read in pictures follows.
    const any = holds('title', 'body', 'substr(extra, instr(extra, char(10)) + 1)');
    const [title, body] = [holds('title'), holds('body')];
    const inside = `(SELECT rowid AS r, noteId, ${title.sql} AS inTitle, ${body.sql} AS inBody FROM find
      WHERE ${any.sql}) f JOIN notes n ON n.id = f.noteId`;
    const order = where.keepOrder ? listed : `f.inTitle DESC, f.inBody DESC, ${q.order}`;
    return named('inside', `SELECT n.id, f.r FROM ${inside} WHERE ${cond} ORDER BY ${order}`, [
      ...title.values,
      ...body.values,
      ...any.values,
      ...q.values,
    ]);
  }

  /** Why each of these notes was found, out of the notes' own words: the index holds them without joiners. Its own
      `snippet` is not used: on long notes it takes many times as long as the whole search may (measured), and it can
      cut a joined letter in two. */
  private why(notes: NoteHead[], { q, rowOf }: Asked, inside: boolean): void {
    const sought = inside ? finder(q.insideWords, [], true) : finder(q.words, q.phrases);
    if (!sought || !notes.length) return;
    // Most words are found near the top, and copying every note whole would take most of the search's time.
    const near = new Map<string, string | null>();
    const deeper: string[] = [];
    const ids = JSON.stringify(notes.map((n) => n.id));
    for (const { id, text } of this.all<{ id: string; text: string }>(
      `SELECT id, substr(text, 1, ${START}) AS text FROM notes WHERE id IN ${ONE_OF}`,
      ids,
    )) {
      // A text this long may be only the start of its note.
      const cut = text.length >= START;
      const body = excerpt(toMark(text), sought, cut);
      if (body === null && cut) deeper.push(id);
      else near.set(id, body);
    }
    if (deeper.length)
      for (const { id, text } of this.all<{ id: string; text: string }>(
        `SELECT id, text FROM notes WHERE id IN ${ONE_OF}`,
        JSON.stringify(deeper),
      ))
        near.set(id, excerpt(toMark(text), sought));
    // Only where the note's own words do not have it, those of its pictures are looked through.
    const pictures = new Map<string, string>();
    const without = notes.filter((n) => !near.get(n.id)).map((n) => n.id);
    if (without.length)
      for (const { noteId, words } of this.all<{ noteId: string; words: string }>(
        `SELECT noteId, words FROM note_files JOIN files ON files.id = fileId WHERE noteId IN ${ONE_OF} AND words <> ''`,
        JSON.stringify(without),
      ))
        pictures.set(noteId, `${pictures.get(noteId) ?? ''}${words} `);
    const unseen: NoteHead[] = [];
    for (const note of notes) {
      note.found = found(note, near.get(note.id) ?? null, toMark(pictures.get(note.id) ?? ''), sought);
      if (!note.found) unseen.push(note);
    }
    // The index knows "resume" for "résumé", which the search above does not: for those few it marks them itself.
    if (inside || !unseen.length) return;
    const marked = this.all<Indexed>(
      `SELECT noteId, highlight(find, 1, char(2), char(3)) AS title, highlight(find, 2, char(2), char(3)) AS body,
         highlight(find, 3, char(2), char(3)) AS extra
       FROM find WHERE find MATCH ? AND rowid IN ${ONE_OF}`,
      q.match,
      JSON.stringify(unseen.map((n) => rowOf?.get(n.id))),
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

/** What one note was found by, `body` being the stretch of its words round the first one, and `pictures` what was
    read in its pictures; nothing when none of its texts holds a word as `sought` reads them. */
function found(note: NoteHead, body: string | null, pictures: string, sought: RegExp): Found | undefined {
  const title = markAll(toMark(note.title), sought);
  if (body) return { title, text: body, in: 'words' };
  const read = excerpt(pictures.replaceAll('\n', ' '), sought);
  if (read) return { title, text: read, in: 'picture' };
  // Each tag by itself, with its "#".
  const named = note.tags.flatMap((t) => markAll(toMark(t), sought) ?? []);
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
