/* The open database and four small helpers. Everything else in this folder builds on it. */

import { headingsOf } from '../../shared/doc/headings';
import type { NoteDoc } from '../../shared/doc/types';
import { mkdirSync, renameSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { withoutJoiners } from '../../shared/text/joiners';
import { migrate } from './schema';
import { dropPart } from './whole';

export type Row = Record<string, SQLInputValue>;
export const INBOX = 'inbox';

export class Base {
  readonly db: DatabaseSync;
  readonly files: string;
  readonly backups: string;
  protected now: () => number;
  private inTx = false;

  constructor(
    readonly folder: string,
    /** `files`: where the pictures and files lie, when not beside the database, as for a snapshot of it (export). */
    options: { now?: () => number; files?: string } = {},
  ) {
    this.now = options.now ?? Date.now;
    this.files = options.files ?? path.join(folder, 'files');
    this.backups = path.join(folder, 'backups');
    mkdirSync(this.files, { recursive: true });
    mkdirSync(this.backups, { recursive: true });
    // Opening may wait a little longer for a held file than saving does: nobody is typing yet.
    this.db = new DatabaseSync(path.join(folder, 'library.db'), { timeout: 3000 });
    try {
      this.prepare();
    } catch (e) {
      this.db.close(); // a file that would not open is let go of, so that it can be moved aside
      throw e;
    }
  }

  private prepare(): void {
    this.db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON;');
    // For names the search compares: SQLite's own `lower` knows only English, and nothing of NFC
    // or of the joiners in Hindi words.
    this.db.function('fold', { deterministic: true }, (text) => withoutJoiners(String(text ?? '')).toLowerCase());
    migrate(this.db, (from) => {
      const target = path.join(this.backups, `before-update-${from}-${this.now()}.db`);
      const part = `${target}.part`;
      try {
        this.db.exec(`VACUUM INTO '${part.replace(/'/g, "''")}'`);
        renameSync(part, target);
      } catch (e) {
        dropPart(part);
        throw e;
      }
    });
    const t = this.now();
    this.run(
      'INSERT OR IGNORE INTO notebooks (id, name, position, createdAt, updatedAt) VALUES (?, ?, 0, ?, ?)',
      INBOX,
      'Inbox',
      t,
      t,
    );
    // Saving stops the whole app while it waits for a held file, so it waits one second. It is tried again anyway.
    this.db.exec('PRAGMA busy_timeout = 1000;');
  }

  protected run(sql: string, ...values: SQLInputValue[]) {
    return this.db.prepare(sql).run(...values);
  }
  protected all<T>(sql: string, ...values: SQLInputValue[]) {
    return this.db.prepare(sql).all(...values) as T[];
  }
  protected one<T>(sql: string, ...values: SQLInputValue[]) {
    return this.db.prepare(sql).get(...values) as T | undefined;
  }

  /** All of it, or nothing. Called inside another one, it is a part of that. */
  tx<T>(work: () => T): T {
    if (this.inTx) return work();
    // One that could not be ended would swallow this one: it would look saved and never be written.
    if (this.db.isTransaction) this.db.exec('ROLLBACK');
    this.db.exec('BEGIN IMMEDIATE');
    this.inTx = true;
    try {
      const out = work();
      this.db.exec('COMMIT');
      return out;
    } catch (e) {
      try {
        // On a full disk SQLite has taken the change back by itself.
        if (this.db.isTransaction) this.db.exec('ROLLBACK');
      } catch {
        // The first error is the one to tell. The next tx takes the change back.
      }
      throw e;
    } finally {
      this.inTx = false;
    }
  }

  /** Like `tx`, for what can be worked out again: it is not waited for until it lies on the disk. On a slow disk that
      wait held the whole app for up to 0.2 s, typed letters with it. It is whole or not there at all, as ever, but a
      power cut in the next moment may take it back. Never for a word that someone wrote. */
  protected lightTx<T>(work: () => T): T {
    if (this.inTx) return work();
    this.db.exec('PRAGMA synchronous = NORMAL');
    try {
      return this.tx(work);
    } finally {
      this.db.exec('PRAGMA synchronous = FULL');
    }
  }

  /** Many writes that can all be made again, as the mending of a damaged library, which starts anew at the next start if
      it was cut off: each is whole or not there at all, but the disk is waited for only once, when the last is
      written. On a slow disk each wait takes up to 60 ms, and a mending may write thousands of rows. When this comes
      back, all of it lies on the disk. */
  waitOnce<T>(work: () => T): T {
    this.db.exec('PRAGMA synchronous = NORMAL');
    let out: T;
    try {
      out = work();
    } finally {
      this.db.exec('PRAGMA synchronous = FULL');
    }
    const { busy } = this.one<{ busy: number }>('PRAGMA wal_checkpoint(TRUNCATE)')!;
    if (busy) throw new Error('The library is held by another program');
    return out;
  }

  /** Whether the database file is whole, as far as a quick look can tell. */
  sound(): boolean {
    try {
      return this.one<{ quick_check: string }>('PRAGMA quick_check(1)')?.quick_check === 'ok';
    } catch {
      return false;
    }
  }

  /** Marks something as "still to be copied to the Drive folder". */
  /** A link in the Drive copy names a heading by its words: when a note's headings change, the files of the notes
      that link to it are written again. No row of those notes changes. */
  protected tellHeadings(id: string, was: string, now: string): void {
    const from = this.all<{ id: string }>(
      "SELECT l.fromId AS id FROM links l JOIN copied c ON c.kind = 'md' AND c.id = l.fromId WHERE l.toId = ?",
      id,
    );
    const said = (doc: string) => JSON.stringify(headingsOf(JSON.parse(doc) as NoteDoc));
    if (from.length && said(was) !== said(now)) for (const note of from) this.changed('note', note.id);
  }

  protected changed(kind: 'note' | 'places' | 'tasks' | 'settings', id = ''): void {
    this.run('INSERT OR REPLACE INTO outbox VALUES (?, ?, ?)', kind, id, this.now());
  }

  close(): void {
    this.db.close();
  }
}
