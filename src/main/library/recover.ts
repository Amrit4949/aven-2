/* Mending: after a safety copy has taken the place of a damaged library, whatever the damaged
   file can still give is fetched back. That file is only ever read. */

import { existsSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { Recovered } from '../../shared/api';
import type { Row } from './base';
import { lend, listsItsTables } from './lend';
import type { Library, StoredNote } from './library';
import { ADOPTED, type Adopted } from './places';
import { why } from './trouble';

/** Every place where a note's id can be found: damage seldom takes all of them. */
const IDS = [
  'SELECT id FROM notes INDEXED BY sqlite_autoindex_notes_1 ORDER BY id',
  'SELECT id FROM notes INDEXED BY sqlite_autoindex_notes_1 ORDER BY id DESC',
  'SELECT id FROM notes NOT INDEXED ORDER BY rowid',
  'SELECT id FROM notes NOT INDEXED ORDER BY rowid DESC',
  'SELECT noteId FROM versions',
  'SELECT noteId FROM note_tags',
  'SELECT fromId FROM links',
  'SELECT noteId FROM note_files',
  'SELECT noteId FROM find',
];

/** `borrow`: the safety copies, the one that was put in place first, and a folder that may be filled and removed again. */
export function mend(
  library: Library,
  damaged: string,
  day: string | null,
  borrow?: { copies: string[]; folder: string },
): Recovered {
  const report: Recovered = { day, fromCopy: 0, newer: 0, lost: 0, asInCopy: 0, read: 'all' };
  report.fromCopy = library.list({}, 'updated', 1).total + library.list({ trashed: true }, 'updated', 1).total;
  if (!existsSync(damaged)) return { ...report, read: 'gone' };
  let from: DatabaseSync;
  try {
    from = new DatabaseSync(damaged, { readOnly: true });
  } catch {
    return { ...report, read: 'none' };
  }
  let lent = false;
  const giveBack = () => {
    if (borrow) rmSync(borrow.folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  };
  if (borrow && !listsItsTables(from)) {
    from.close();
    try {
      const duplicate = lend(damaged, borrow.copies, borrow.folder);
      from = new DatabaseSync(duplicate ?? damaged, { readOnly: true });
    } catch (e) {
      giveBack(); // on a full disk the duplicate must not keep the room
      throw e;
    }
    lent = true;
  }
  const reader = new Reader(from);
  reader.broke = lent; // something was damaged, even if all of it can be read this way

  /** One row taken in, or left out because it makes no sense. A write that fails for lack of room
      or because the file is held stops the mending, which starts again at the next start. */
  const take = <T>(work: () => T): T | null => {
    try {
      return work();
    } catch (e) {
      if (why(e) !== 'other') throw e;
      reader.broke = true;
      return null;
    }
  };
  const rows = (table: Adopted) => {
    for (const row of reader.table(table, ADOPTED[table].key)) take(() => library.adoptRow(table, row));
  };

  try {
    for (const table of ['spaces', 'notebooks', 'files', 'tags'] as const) rows(table);
    const tags = new Map<string, string[]>();
    for (const r of reader.table('note_tags', ['tag', 'noteId']))
      tags.set(String(r.noteId), [...(tags.get(String(r.noteId)) ?? []), String(r.tag)]);

    const { ids, notes } = reader.notes(report.fromCopy);
    for (const id of ids) {
      const note = notes.get(id);
      const came = note ? take(() => library.adopt(note, tags.get(id) ?? [])) : null;
      if (came === 'added' || came === 'newer') report.newer += 1;
      else if (came === null) {
        if (library.has(id)) report.asInCopy += 1;
        else report.lost += 1;
      }
    }
    for (const table of ['tasks', 'comments', 'settings', 'versions', 'legacy', 'searches'] as const) rows(table);
    // A library from before AI apps has no such table, and is not the worse for it.
    if (reader.knows('ai_changes')) rows('ai_changes');
  } finally {
    from.close();
    giveBack();
  }
  report.read = !reader.answered ? 'none' : reader.broke ? 'part' : 'all';
  return report;
}

/** Reads a damaged file as far as it goes, and remembers whether anything would not be read. */
class Reader {
  broke = false;
  answered = false;

  constructor(private db: DatabaseSync) {}

  private each(sql: string, take: (row: Row) => void): void {
    try {
      for (const row of this.db.prepare(sql).iterate()) take(row as Row);
      this.answered = true;
    } catch {
      this.broke = true;
    }
  }

  knows(name: string): boolean {
    try {
      return Boolean(this.db.prepare('SELECT 1 FROM sqlite_master WHERE name = ?').get(name));
    } catch {
      return false;
    }
  }

  /** All rows of a table, read from both ends, so that damage in the middle cuts off less. */
  table(name: string, key: readonly string[]): Row[] {
    const found = new Map<string, Row>();
    for (const order of ['', ` ORDER BY ${key.map((k) => `${k} DESC`).join(', ')}`])
      this.each(`SELECT * FROM ${name}${order}`, (r) => found.set(JSON.stringify(key.map((k) => r[k])), r));
    return [...found.values()];
  }

  /** The ids of all notes that are known of, and those notes that can be read, each by itself. */
  notes(inCopy: number): { ids: Set<string>; notes: Map<string, StoredNote> } {
    const ids = new Set<string>();
    const notes = new Map<string, StoredNote>();
    for (const sql of IDS)
      this.each(sql, (r) => {
        const id = Object.values(r)[0];
        if (typeof id === 'string') ids.add(id);
      });
    const one = (sql: string, value: string | number) => {
      try {
        const row = this.db.prepare(sql).get(value) as Row | undefined;
        if (!row) return;
        const note = asNote(row);
        if (typeof row.id === 'string') ids.add(row.id);
        if (note) notes.set(note.id, note);
        else this.broke = true;
      } catch {
        this.broke = true;
      }
    };
    for (const id of ids) one('SELECT * FROM notes WHERE id = ?', id);
    // By row number too, which reaches rows that no list of ids can.
    let last = 2 * inCopy + 1000;
    try {
      last = Number((this.db.prepare('SELECT max(rowid) AS n FROM notes').get() as { n: number }).n) || last;
    } catch {
      this.broke = true;
    }
    for (let row = 1; row <= Math.min(last, 1_000_000); row += 1) one('SELECT * FROM notes WHERE rowid = ?', row);
    return { ids, notes };
  }
}

/** A row that reads as a whole note: damage can give back half a text without saying so. */
function asNote(row: Row): StoredNote | null {
  const text = (k: string) => typeof row[k] === 'string';
  const time = (k: string) => typeof row[k] === 'number';
  if (!['id', 'notebookId', 'title', 'doc', 'page', 'kind'].every(text)) return null;
  if (!['createdAt', 'updatedAt', 'rev'].every(time)) return null;
  try {
    const doc = JSON.parse(row.doc as string) as { type?: unknown; content?: unknown };
    JSON.parse(row.page as string);
    return doc.type === 'doc' && Array.isArray(doc.content) ? (row as unknown as StoredNote) : null;
  } catch {
    return null;
  }
}
