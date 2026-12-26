/* Taking in what the Drive copy holds. Rules of this part:
     - it only adds. Nothing here is removed, put into the trash, moved, or written over without its words going into
       the history of its note
     - of two different texts of one note the one changed last stays, the other goes into the history
     - what is here already is not written again, so that a second time nothing is written at all
     - only into a library that is new and empty things come exactly as they were, with all settings */

import { inflateRawSync } from 'node:zlib';
import type { NoteDoc } from '../../shared/doc/types';
import { PAD, type Pad } from '../../shared/pads';
import { INBOX, type Row } from './base';
import { Copied } from './copied';
import { bareTag, type StoredNote } from './notes';
import { NOT_COPIED } from './places';
import { why } from './trouble';

/** `_aven/places.json`: rows as they stood in the tables. */
export interface BackPlaces {
  spaces: Row[];
  notebooks: Row[];
  tags: Row[];
  searches: Row[];
  tasks: Row[];
  settings: Record<string, unknown>;
}
export interface BackNote {
  note: StoredNote;
  /** The name of its notebook. */
  notebook: string | null;
  tags: string[];
  comments: Row[];
}
/** `newer`: the text there took the place of the one here. `older`: it went into the history here. */
export interface CameBack {
  how: 'added' | 'newer' | 'older' | 'same';
  /** The note is in the trash here. */
  trashed: boolean;
}
/** Setting: a bringing back into a new library that has not come to its end. */
export const BACK_RUN = 'backRun';
export const THERE = 'from the Drive copy';
export const REPLACED = 'before the one from the Drive copy';
const FROM = '(from the Drive copy)';

type Table = 'spaces' | 'notebooks' | 'tags' | 'searches' | 'tasks' | 'files' | 'versions' | 'legacy' | 'comments';
class TakeBack extends Error {}

export class Back extends Copied {
  /** Nobody has written, made or brought anything here yet. */
  isNew(): boolean {
    const none = (from: string) => !this.one(`SELECT 1 FROM ${from} LIMIT 1`);
    const { scratchPads, scratchPad, quickNote, newTask } = this.settings();
    const pads = Array.isArray(scratchPads) ? (scratchPads as Pad[]).map((p) => p.text) : [];
    const typed = [scratchPad, quickNote, newTask, ...pads].some((t) => typeof t === 'string' && t.trim());
    return (
      !typed &&
      ['notes', 'versions', 'legacy', 'tasks', 'spaces', 'searches', 'tags', 'files'].every(none) &&
      none(`notebooks WHERE id <> '${INBOX}'`)
    );
  }

  /** Whether this would write anything, and what it answers. It is done, and taken back. */
  tryOut<T>(work: () => T): { wrote: boolean; out: T } {
    const count = () => this.one<{ n: number }>('SELECT total_changes() AS n')!.n;
    let got: { wrote: boolean; out: T } | null = null;
    try {
      this.lightTx(() => {
        const before = count();
        const out = work();
        got = { out, wrote: count() !== before };
        throw new TakeBack();
      });
    } catch (e) {
      if (!(e instanceof TakeBack)) throw e;
    }
    return got!;
  }
  /** One step of bringing back. It is not waited for until it lies on the disk: all of it is still in the copy, and
      the report at the end is written only once everything before it is safe. */
  oneStep<T>(work: () => T): T {
    return this.lightTx(work);
  }

  /** Puts a row in as it is. False: it is there, or makes no sense. */
  private insert(table: Table, row: Row): boolean {
    const own = this.all<{ name: string }>(`PRAGMA table_info(${table})`).map((c) => c.name);
    const columns = own.filter((c) => c in row && row[c] !== undefined);
    if (!columns.length) return false;
    try {
      return Boolean(
        this.run(
          `INSERT OR IGNORE INTO ${table} (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
          ...columns.map((c) => row[c]!),
        ).changes,
      );
    } catch (e) {
      if (why(e) !== 'other') throw e; // no room, or held: nothing further can work now
      return false;
    }
  }

  // ---- places ------------------------------------------------------------------------------------

  /** Into a new library: everything as it was. */
  backAll(from: BackPlaces, run: { libraryId: string } | null): { notebooks: number; spaces: number } {
    return this.tx(() => {
      const inbox = from.notebooks.find((b) => b.id === INBOX);
      if (inbox && typeof inbox.name === 'string')
        this.run(
          'UPDATE notebooks SET name = ?, position = ?, createdAt = ?, updatedAt = ? WHERE id = ?',
          inbox.name,
          Number(inbox.position) || 0,
          Number(inbox.createdAt) || this.now(),
          Number(inbox.updatedAt) || this.now(),
          INBOX,
        );
      const spaces = from.spaces.filter((r) => this.insert('spaces', r) && r.deletedAt === null).length;
      const notebooks = from.notebooks.filter((r) => this.insert('notebooks', r) && r.deletedAt === null).length;
      for (const row of from.tags) this.insert('tags', row);
      for (const row of from.searches) this.insert('searches', row);
      for (const [key, value] of Object.entries(from.settings))
        if (!NOT_COPIED.includes(key))
          this.run('INSERT OR REPLACE INTO settings VALUES (?, ?)', key, JSON.stringify(value ?? null));
      if (run) this.run('INSERT OR REPLACE INTO settings VALUES (?, ?)', BACK_RUN, JSON.stringify(run));
      this.changed('places');
      this.changed('settings');
      return { notebooks, spaces };
    });
  }

  /** Into a library that is in use: what is not here is added, by id and by name. A place that is here keeps what it
      is, unless it was changed there later; one that was removed here stays removed, unless it was. Answers which
      notebook here each one there is. */
  backPlaces(from: BackPlaces): { homes: Map<string, string>; notebooks: number; spaces: number } {
    return this.tx(() => {
      const spaceOf = new Map<string, string>();
      const spaces = this.bringNamed('spaces', from.spaces, spaceOf, (r) => r);
      const homes = new Map<string, string>();
      const notebooks = this.bringNamed('notebooks', from.notebooks, homes, (r) => ({
        ...r,
        spaceId: spaceOf.get(String(r.spaceId)) ?? null,
      }));
      let more = false;
      for (const row of from.tags) {
        const path = typeof row.path === 'string' ? this.tagNow(row.path) : null;
        if (path !== null && this.insert('tags', { ...row, path })) more = true;
      }
      for (const row of from.searches)
        if (!this.one('SELECT 1 FROM searches WHERE query = ?', String(row.query)) && this.insert('searches', row))
          more = true;
      if (more || spaces || notebooks) this.changed('places');
      return { homes, notebooks, spaces };
    });
  }
  private bringNamed(
    table: 'spaces' | 'notebooks',
    rows: Row[],
    ids: Map<string, string>,
    turn: (row: Row) => Row,
  ): number {
    let added = 0;
    for (const row of rows) {
      const { id, name } = row;
      if (typeof id !== 'string' || !id || typeof name !== 'string') continue;
      const here = this.one<{ updatedAt: number }>(`SELECT updatedAt FROM ${table} WHERE id = ?`, id);
      ids.set(id, id);
      if (here) {
        if (id === INBOX || row.deletedAt !== null || !(Number(row.updatedAt) > here.updatedAt)) continue;
        const next = turn(row);
        this.run(
          `UPDATE ${table} SET name = ?, position = ?, ${table === 'notebooks' ? 'spaceId = ?, ' : ''}deletedAt = NULL, updatedAt = ? WHERE id = ?`,
          name,
          Number(row.position) || 0,
          ...(table === 'notebooks' ? [next.spaceId ?? null] : []),
          Number(row.updatedAt),
          id,
        );
        this.changed('places');
        continue;
      }
      if (row.deletedAt !== null) continue;
      const same = this.named(table, name);
      if (same) ids.set(id, same);
      else if (this.insert(table, turn(row))) added += 1;
    }
    return added;
  }
  private named(table: 'spaces' | 'notebooks', name: string): string | undefined {
    const row = this.one<{ id: string }>(
      `SELECT id FROM ${table} WHERE deletedAt IS NULL AND fold(trim(name)) = fold(?) ORDER BY position LIMIT 1`,
      name.trim(),
    );
    return row?.id;
  }

  /** Where a note from there stands here. A notebook that nobody has told of yet is made with its name. */
  private homeOf(from: BackNote, homes: Map<string, string>): string {
    const id = homes.get(from.note.notebookId) ?? from.note.notebookId;
    if (this.isHome(id)) return id;
    if (!from.notebook || this.one('SELECT 1 FROM notebooks WHERE id = ?', id)) return INBOX; // removed here
    const same = this.named('notebooks', from.notebook);
    if (same) return same;
    // Changed never, so that the list of notebooks can still say more of it when it can be read.
    this.run(
      'INSERT INTO notebooks (id, name, position, createdAt, updatedAt) VALUES (?, ?, (SELECT coalesce(max(position), 0) + 1 FROM notebooks), ?, 0)',
      id,
      from.notebook,
      this.now(),
    );
    this.changed('places');
    return id;
  }

  // ---- one note ----------------------------------------------------------------------------------

  /** `exact`: into a library that was new, with the tags it had there. */
  backNote(from: BackNote, homes: Map<string, string>, exact = false): CameBack {
    const { note } = from;
    return this.tx((): CameBack => {
      const here = this.one<StoredNote>('SELECT * FROM notes WHERE id = ?', note.id);
      const tags = [...new Set(from.tags.map(bareTag).filter(Boolean))];
      if (!here) {
        this.run(
          `INSERT INTO notes (id, notebookId, title, doc, kind, source, page, pinnedAt, createdAt, updatedAt, trashedAt, rev)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          note.id,
          this.homeOf(from, homes),
          note.title,
          note.doc,
          note.kind,
          note.source,
          note.page,
          note.pinnedAt,
          note.createdAt,
          note.updatedAt,
          note.trashedAt,
          note.rev,
        );
        this.putTags(note.id, exact ? tags : tags.flatMap((t) => this.tagNow(t) ?? []));
        this.putComments(note.id, from.comments);
        this.index(note.id, JSON.parse(note.doc) as NoteDoc, note.title, true);
        return { how: 'added', trashed: note.trashedAt !== null };
      }
      const trashed = here.trashedAt !== null;
      if (here.doc === note.doc && here.title === note.title) {
        if (this.putComments(note.id, from.comments)) this.changed('note', note.id);
        return { how: 'same', trashed };
      }
      if (note.updatedAt > here.updatedAt) {
        this.keepAt(note.id, here.updatedAt, here.title, here.doc, REPLACED);
        this.run(
          'UPDATE notes SET title = ?, doc = ?, page = ?, updatedAt = ?, rev = ? WHERE id = ?',
          note.title,
          note.doc,
          note.page,
          note.updatedAt,
          // Never the number it had: words typed on the old text must not be taken for words typed on this one.
          Math.max(note.rev, here.rev + 1),
          note.id,
        );
        this.putTags(note.id, tags.flatMap((t) => this.tagNow(t) ?? [])); // prettier-ignore
        this.putComments(note.id, from.comments);
        this.index(note.id, JSON.parse(note.doc) as NoteDoc, note.title);
        return { how: 'newer', trashed };
      }
      const comments = this.putComments(note.id, from.comments);
      if (comments) this.changed('note', note.id);
      const known = this.knows(note);
      if (!known) this.keepAt(note.id, note.updatedAt, note.title, note.doc, THERE);
      return { how: known ? 'same' : 'older', trashed };
    });
  }
  /** Whether this text is in the history here. Another version of the packing may make other bytes of the same words,
      so the words are compared. */
  private knows(note: StoredNote): boolean {
    const texts = this.all<{ doc: Uint8Array }>(
      'SELECT doc FROM versions WHERE noteId = ? AND title = ? ORDER BY at = ? DESC, at DESC',
      note.id,
      note.title,
      note.updatedAt,
    );
    return texts.some((v) => inflateRawSync(v.doc).toString() === note.doc);
  }
  private putTags(noteId: string, tags: string[]): void {
    for (const tag of tags) {
      this.run('INSERT OR IGNORE INTO tags (path) VALUES (?)', tag);
      this.run('INSERT OR IGNORE INTO note_tags (noteId, tag) VALUES (?, ?)', noteId, tag);
    }
  }
  /** Comments that are not here. What is written in one that is here stays. */
  private putComments(noteId: string, rows: Row[]): number {
    return rows.filter((r) => r.noteId === noteId && r.text && this.insert('comments', r)).length;
  }
  /** Whether the note is here just as it stands there: title and text, letter by letter. */
  holds(note: StoredNote): boolean {
    return Boolean(
      this.one('SELECT 1 FROM notes WHERE id = ? AND title = ? AND doc = ?', note.id, note.title, note.doc),
    );
  }

  // ---- what stands beside the notes --------------------------------------------------------------

  /** The row of a file whose bytes are here. Words typed for a picture there later than here come along. */
  backFile(row: Row): boolean {
    const here = this.one<{ words: string; fixedAt: number | null }>(
      'SELECT words, fixedAt FROM files WHERE id = ?',
      String(row.id),
    );
    const fixed = typeof row.fixedAt === 'number' ? row.fixedAt : null;
    const better =
      here &&
      Boolean(row.words) &&
      row.words !== here.words &&
      (fixed === null ? here.fixedAt === null && !here.words : (here.fixedAt ?? 0) < fixed);
    if (here && !better) return false;
    try {
      this.adoptRow('files', row);
    } catch (e) {
      if (why(e) !== 'other') throw e;
    }
    return !here && Boolean(this.fileOf(String(row.id)));
  }

  /** Tasks that are not here are added; one changed there later is taken. None is removed. */
  backTasks(rows: Row[]): number {
    return this.tx(() => {
      let added = 0;
      let more = false;
      for (const row of rows) {
        if (typeof row.id !== 'string' || typeof row.text !== 'string') continue;
        const here = this.one<{ updatedAt: number }>('SELECT updatedAt FROM tasks WHERE id = ?', row.id);
        if (!here) {
          if (!this.insert('tasks', row)) continue;
          more = true;
          added += Number(row.deletedAt === null);
        } else if (row.deletedAt === null && Number(row.updatedAt) > here.updatedAt && row.text.trim()) {
          more = true;
          this.run(
            'UPDATE tasks SET noteId = ?, text = ?, dueOn = ?, doneAt = ?, position = ?, deletedAt = NULL, updatedAt = ? WHERE id = ?',
            row.noteId ?? null,
            row.text,
            row.dueOn ?? null,
            row.doneAt ?? null,
            Number(row.position) || 0,
            Number(row.updatedAt),
            row.id,
          );
        }
      }
      if (more) this.changed('tasks');
      return added;
    });
  }

  /** What was typed on Home there, and which headings were folded: added beside what is here. All other settings here
      stay as they are. */
  backTyped(from: Record<string, unknown>): number {
    return this.tx(() => {
      const now = this.settings();
      const text = (x: unknown) => (typeof x === 'string' ? x : '');
      const isPad = (p: unknown): p is Pad =>
        typeof p === 'object' && p !== null && typeof (p as Pad).id === 'string' && typeof (p as Pad).text === 'string';
      const padsIn = (s: Record<string, unknown>): Pad[] =>
        Array.isArray(s.scratchPads)
          ? s.scratchPads.filter(isPad)
          : text(s.scratchPad).trim()
            ? [{ id: 'first', title: PAD, text: text(s.scratchPad) }]
            : [];
      const pads = padsIn(now);
      const held = new Set([...pads.map((p) => p.text), text(now.quickNote), text(now.newTask)].map((t) => t.trim()));
      const typed = [
        ...padsIn(from),
        { id: 'quick-note', title: 'Quick note', text: text(from.quickNote) },
        { id: 'new-task', title: 'Task', text: text(from.newTask) },
      ];
      let added = 0;
      for (const p of typed) {
        if (!p.text.trim() || held.has(p.text.trim())) continue;
        held.add(p.text.trim());
        const taken = pads.some((x) => x.id === p.id);
        let id = p.id;
        for (let n = 2; pads.some((x) => x.id === id); n += 1) id = `${p.id}-${n}`;
        pads.push({ id, title: `${text(p.title) || PAD}${taken ? ` ${FROM}` : ''}`, text: p.text });
        added += 1;
      }
      if (added) this.saveSetting('scratchPads', pads);
      const folds = (now.folds ?? {}) as Record<string, unknown>;
      const theirs = (from.folds ?? {}) as Record<string, unknown>;
      const fresh = Object.entries(theirs).filter(([id]) => !Object.hasOwn(folds, id) && this.has(id));
      if (fresh.length) this.saveSetting('folds', { ...folds, ...Object.fromEntries(fresh) });
      return added;
    });
  }

  /** Older texts and old records out of a safety copy of this library. */
  backRows(table: 'versions' | 'legacy', rows: Row[]): number {
    return this.tx(() => {
      let added = 0;
      for (const row of rows) {
        if (table === 'versions') {
          // Two texts of one moment are both kept, a millisecond apart.
          const same = () =>
            this.one<{ same: number }>(
              'SELECT title = ? AND doc = ? AS same FROM versions WHERE noteId = ? AND at = ?',
              row.title!,
              row.doc!,
              row.noteId!,
              row.at!,
            );
          let there = this.has(String(row.noteId)) ? same() : { same: 1 };
          while (there && !there.same) {
            row.at = Number(row.at) + 1;
            there = same();
          }
          if (there) continue;
        }
        added += Number(this.insert(table, row));
      }
      return added;
    });
  }
}
