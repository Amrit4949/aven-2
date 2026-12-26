/* What the Drive copy has to know and to write down. Rules of this part:
     - it changes no note, version, old record or file: it reads them, and writes only `copied` and `outbox`
     - a row of `outbox` goes only when all of it is written, and only if no newer change came meanwhile (`at`)
     - what is written here can be found out again by looking into the folder, so it does not wait for the disk */

import { randomUUID } from 'node:crypto';
import { open, type FileHandle } from 'node:fs/promises';
import path from 'node:path';
import type { Row } from './base';
import type { NoteComment } from './comments';
import type { StoredNote } from './notes';
import { NOT_COPIED } from './places';
import { ReadWords } from './readWords';

/** `note` the exact note, `md` the readable one, `drawing` a drawing box of it (`<note>/<number>`), `file` a picture,
    recording or document, `own` what Aven writes beside them (places, about, readme, library).
    `folder`: the folder of a notebook, with the notebook's name in place of a hash. `going`: a file that is being written, `<kind>/<id>`, so that one that was cut
    off is known again. `old`: written by Aven, not wanted any more, and still to be moved to the trash there, by its
    path; `old-folder` the same for a folder. `theirs`: a file someone else had changed, by where it lies now in the
    trash there, with `path` where it stood.
    `again`: every file there is to be held against what it should be, until a round came to its end; with the id
    `folder` it is also not known yet which files there are Aven's own, and with `known` it is. `before`: a readable
    file that Aven wrote there when this library did not know the folder. `late`: since when something could not be
    written. */
export type CopiedKind =
  | 'note'
  | 'md'
  | 'drawing'
  | 'file'
  | 'own'
  | 'folder'
  | 'going'
  | 'old'
  | 'old-folder'
  | 'theirs'
  | 'again'
  | 'before'
  | 'late';
export interface CopiedRow {
  kind: CopiedKind;
  id: string;
  /** From the folder of the copy on, with "/". */
  path: string;
  hash: string;
  at: number;
}
export interface OutRow {
  kind: 'note' | 'places' | 'tasks' | 'settings';
  id: string;
  at: number;
}
/** A note with all that belongs to it, read in one moment. `doc` is the text as it stands in the library. */
export interface ExactNote {
  note: StoredNote & { text: string; has: string; cover: string | null };
  notebook: string;
  tags: string[];
  comments: (NoteComment & { noteId: string })[];
  files: Row[];
}

export class Copied extends ReadWords {
  // ---- what is to be written ---------------------------------------------------------------------

  outbox(): OutRow[] {
    return this.all('SELECT kind, id, at FROM outbox ORDER BY at, kind, id');
  }
  outboxCount(): number {
    return this.one<{ n: number }>("SELECT count(*) AS n FROM outbox WHERE kind = 'note'")?.n ?? 0;
  }
  /** It is written. If it was changed again meanwhile, the row stays. */
  outboxDone(rows: OutRow[]): void {
    this.lightTx(() => {
      for (const r of rows) this.run('DELETE FROM outbox WHERE kind = ? AND id = ? AND at = ?', r.kind, r.id, r.at);
    });
  }

  exactNote(id: string): ExactNote | null {
    const note = this.one<ExactNote['note']>('SELECT * FROM notes WHERE id = ?', id);
    if (!note) return null;
    const home = this.one<{ id: string }>(
      'SELECT id FROM notebooks WHERE id = ? AND deletedAt IS NULL',
      note.notebookId,
    );
    return {
      note,
      notebook: home?.id ?? 'inbox',
      tags: this.tagsOf(id),
      comments: this.all('SELECT * FROM comments WHERE noteId = ? ORDER BY createdAt, rowid', id),
      files: this.all(
        'SELECT f.* FROM files f JOIN note_files u ON u.fileId = f.id WHERE u.noteId = ? ORDER BY f.id',
        id,
      ),
    };
  }
  /** Files whose bytes are not in the copy yet, in the trash or in an older text too; or `all` of them. */
  filesToCopy(all = false): { id: string; name: string; mime: string }[] {
    const missing = all ? '' : " WHERE id NOT IN (SELECT id FROM copied WHERE kind = 'file')";
    return this.all(`SELECT id, name, mime FROM files${missing} ORDER BY createdAt, id`);
  }
  /** The rows of files that stand in no note: those of the others are in the notes there. */
  looseFiles(): Row[] {
    return this.all('SELECT * FROM files WHERE id NOT IN (SELECT fileId FROM note_files) ORDER BY id');
  }
  /** All that stands beside the notes, every column, also what is marked as removed. */
  exactPlaces(): Record<string, unknown> {
    const every = (table: string, order: string) => this.all<Row>(`SELECT * FROM ${table} ORDER BY ${order}`);
    return {
      spaces: every('spaces', 'position, id'),
      notebooks: every('notebooks', 'position, id'),
      tags: every('tags', 'position, path'),
      tasks: every('tasks', 'position, id'),
      searches: every('searches', 'position, id'),
      settings: Object.fromEntries(Object.entries(this.settings()).filter(([key]) => !NOT_COPIED.includes(key))),
    };
  }
  /** Which library this is, wherever it is opened. */
  libraryId(): string {
    const there = this.setting('libraryId');
    if (typeof there === 'string' && there) return there;
    const id = randomUUID();
    this.saveSetting('libraryId', id);
    return id;
  }

  /** Waits until all that was written into the library until now lies on the disk, without holding up the app: the
      journal is asked for beside it, by another handle that writes nothing. What was written with `lightTx` is safe
      from a power cut then. The next save has less to wait for too. */
  async onDisk(): Promise<void> {
    let journal: FileHandle;
    try {
      journal = await open(path.join(this.folder, 'library.db-wal'), 'r+');
    } catch (e) {
      if ((e as { code?: unknown }).code === 'ENOENT') return; // all of it is in the library itself
      throw e;
    }
    try {
      await journal.sync();
    } finally {
      await journal.close();
    }
  }

  private long = false;
  private grown = false;
  /** While thousands of files or notes are written one by one, SQLite's journal may grow to 256 MB in place of 4. Each
      time it is full it is put into the library, and the app stands still for that: on GitHub's Windows 0.1 s for
      4 MB, 0.3 to 1 s for 32 and more. So it is left to grow, and goes in while nobody is at the computer
      (`journalIn`). Nothing is less safe by it: typed words wait until they lie on the disk, as ever. */
  longJournal(on: boolean): void {
    this.long = on;
    if (!on) return;
    this.grown = true;
    this.db.exec(`PRAGMA wal_autocheckpoint = 64000; PRAGMA journal_size_limit = ${4 << 20}`);
  }
  /** Nobody has touched the computer for a moment: a journal that was left to grow goes into the library now. It is
      done here and not in another thread: that would be a second hand on the only good copy of the notes. */
  journalIn(): void {
    if (!this.grown) return;
    this.db.exec('PRAGMA wal_checkpoint(PASSIVE)');
    if (this.long) return;
    this.grown = false;
    this.db.exec('PRAGMA wal_autocheckpoint = 1000');
  }

  // ---- what was written --------------------------------------------------------------------------

  copied(kind: CopiedKind, id: string): CopiedRow | null {
    return this.one<CopiedRow>('SELECT * FROM copied WHERE kind = ? AND id = ?', kind, id) ?? null;
  }
  allCopied(...kinds: CopiedKind[]): CopiedRow[] {
    return kinds.flatMap((kind) => this.all<CopiedRow>('SELECT * FROM copied WHERE kind = ? ORDER BY at, id', kind));
  }
  copiedCounts(): { notes: number; pictures: number; lastAt: number | null } {
    const row = this.one<{ notes: number; pictures: number; lastAt: number | null }>(
      `SELECT count(*) FILTER (WHERE kind = 'md') AS notes, count(*) FILTER (WHERE kind = 'file') AS pictures,
         max(at) FILTER (WHERE kind IN ('md', 'note', 'file', 'own')) AS lastAt FROM copied`,
    );
    return row ?? { notes: 0, pictures: 0, lastAt: null };
  }
  private keep(kind: CopiedKind, id: string, path: string, hash: string): void {
    this.run('INSERT OR REPLACE INTO copied VALUES (?, ?, ?, ?, ?)', kind, id, path, hash, this.now());
  }
  private forget(kind: CopiedKind, id: string): void {
    this.run('DELETE FROM copied WHERE kind = ? AND id = ?', kind, id);
  }

  /** The folder is new, or not the one that was written to until now: nothing in it is known, and all has to be
      written. `used`: it holds an earlier copy of this library. */
  startCopy(used = false): void {
    this.tx(() => {
      this.run('DELETE FROM copied');
      if (used) this.keep('again', 'folder', '', '');
      this.allAgain();
    });
  }
  /** This library was mended from a safety copy. What it knows of the Drive copy is from that day too, and the notes
      there may be newer than those here: it is looked through as a folder that was used before, so that no newer
      note there is put away, and no file of Aven's is taken for someone else's. */
  mendedWithCopy(): void {
    const { folder } = (this.setting('drive') ?? {}) as { folder?: unknown };
    if (!folder && !this.one('SELECT 1 FROM copied')) return;
    this.tx(() => {
      this.run("DELETE FROM copied WHERE kind <> 'theirs'");
      this.keep('again', 'folder', '', '');
      this.allAgain();
    });
  }
  private allAgain(): void {
    this.run("INSERT OR IGNORE INTO outbox SELECT 'note', id, ? FROM notes", this.now());
    this.changed('places');
  }
  /** Every file there is held against what it should be, and written where it differs. */
  copyAgain(): void {
    this.tx(() => {
      this.keep('again', this.allCopied('again')[0]?.id ?? 'all', '', '');
      this.allAgain();
    });
  }
  /** What Aven had written there before is known now, and each of these goes when it is not wanted any more. */
  foundBefore(paths: string[]): void {
    this.lightTx(() => {
      for (const path of paths) this.keep('before', path, path, '');
      this.forget('again', 'folder');
      this.keep('again', 'known', '', '');
    });
  }
  againDone(): void {
    this.lightTx(() => this.run("DELETE FROM copied WHERE kind IN ('again', 'before')"));
  }

  /** Notes down that something could not be written, or that all is written. */
  copyIsLate(late: boolean): void {
    const row = this.copied('late', '');
    if (late === Boolean(row)) return;
    this.lightTx(() => (late ? this.keep('late', '', '', '') : this.forget('late', '')));
  }
  /** The person has read which files were changed by someone else. The files stay where they lie. */
  theirsSeen(): void {
    this.lightTx(() => this.run("DELETE FROM copied WHERE kind = 'theirs'"));
  }

  /** A file is about to be written. `hash` is empty until all of it is known. */
  going(kind: CopiedKind, id: string, path: string, hash: string): void {
    this.lightTx(() => this.keep('going', `${kind}/${id}`, path, hash));
  }
  notGoing(kind: CopiedKind, id: string): void {
    this.lightTx(() => this.forget('going', `${kind}/${id}`));
  }
  /** It is there. One that had another name until now leaves an old file behind, and other notes that link to this
      one have to be written with its new place: answers which. */
  written(kind: CopiedKind, id: string, path: string, hash: string): string[] {
    return this.lightTx(() => {
      const before = this.copied(kind, id);
      if (before && before.path !== path) this.keep('old', before.path, before.path, before.hash);
      this.keep(kind, id, path, hash);
      this.forget('going', `${kind}/${id}`);
      return kind === 'md' && before?.path !== path ? this.tellLinked(id) : [];
    });
  }
  /** Not wanted in its place any more: a note in the trash, a drawing that is gone. */
  leave(kind: CopiedKind, id: string): string[] {
    const before = this.copied(kind, id);
    if (!before) return [];
    return this.lightTx(() => {
      this.keep('old', before.path, before.path, before.hash);
      this.forget(kind, id);
      return kind === 'md' ? this.tellLinked(id) : [];
    });
  }
  private tellLinked(noteId: string): string[] {
    const rows = this.all<{ id: string }>(
      "SELECT l.fromId AS id FROM links l JOIN copied c ON c.kind = 'md' AND c.id = l.fromId WHERE l.toId = ?",
      noteId,
    );
    return this.markAll(rows);
  }
  private markAll(rows: { id: string }[]): string[] {
    return rows.map(({ id }) => {
      this.changed('note', id);
      return id;
    });
  }

  /** The old file lies in the trash there, or was gone already. */
  putAway(kind: 'old' | 'old-folder' | 'before', path: string): void {
    this.lightTx(() => this.forget(kind, path));
  }
  /** A file someone else had changed lies in the trash there now. */
  keepTheirs(path: string, now: string): void {
    this.lightTx(() => this.keep('theirs', now, path, ''));
  }

  /** The folder a notebook has in the copy from now on; null when the notebook is gone. Its name stands in each of
      its files too, so they are written again: answers which. */
  setFolder(notebookId: string, path: string | null, name = ''): string[] {
    return this.lightTx(() => {
      const before = this.copied('folder', notebookId);
      if (before && before.path !== path) this.keep('old-folder', before.path, before.path, '');
      if (path === null) {
        this.forget('folder', notebookId);
        return [];
      }
      this.keep('folder', notebookId, path, name);
      return before
        ? this.markAll(this.all('SELECT id FROM notes WHERE notebookId = ? AND trashedAt IS NULL', notebookId))
        : [];
    });
  }
}
