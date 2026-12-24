/* The open database and four small helpers. Everything else in this folder builds on it. */

import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { migrate } from './schema';

export type Row = Record<string, SQLInputValue>;
export const INBOX = 'inbox';

export class Base {
  readonly db: DatabaseSync;
  readonly files: string;
  readonly backups: string;
  protected now: () => number;

  constructor(
    readonly folder: string,
    options: { now?: () => number } = {},
  ) {
    this.now = options.now ?? Date.now;
    this.files = path.join(folder, 'files');
    this.backups = path.join(folder, 'backups');
    mkdirSync(this.files, { recursive: true });
    mkdirSync(this.backups, { recursive: true });
    this.db = new DatabaseSync(path.join(folder, 'library.db'));
    try {
      this.prepare();
    } catch (e) {
      this.db.close(); // a file that would not open is let go of, so that it can be moved aside
      throw e;
    }
  }

  private prepare(): void {
    // Saving stops the whole app while it waits for a held file, so it waits one second. It is tried again anyway.
    this.db.exec(
      'PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 1000;',
    );
    migrate(this.db, (from) => {
      const target = path.join(this.backups, `before-update-${from}-${this.now()}.db`);
      this.db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
    });
    const t = this.now();
    this.run(
      'INSERT OR IGNORE INTO notebooks (id, name, position, createdAt, updatedAt) VALUES (?, ?, 0, ?, ?)',
      INBOX,
      'Inbox',
      t,
      t,
    );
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

  /** All of it, or nothing. */
  tx<T>(work: () => T): T {
    if (this.db.isTransaction) return work();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const out = work();
      this.db.exec('COMMIT');
      return out;
    } catch (e) {
      // On a full disk SQLite has taken the change back by itself; asking again would hide the real error.
      if (this.db.isTransaction) this.db.exec('ROLLBACK');
      throw e;
    }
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
  protected changed(kind: 'note' | 'places' | 'tasks' | 'settings', id = ''): void {
    this.run('INSERT OR REPLACE INTO outbox VALUES (?, ?, ?)', kind, id, this.now());
  }

  close(): void {
    this.db.close();
  }
}
