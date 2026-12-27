/* What the library keeps about its Drive copy (migration 6). A library of the version before is brought up to date with
   every row as it was, behind a safety copy that opens; and the rows of `copied` and `outbox` do as they say. */

import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { Library } from '../src/main/library/library';
import { copyIsSound, openCopy } from '../src/main/library/safety';
import { migrate, MIGRATIONS } from '../src/main/library/schema';
import { doc, para } from './fixtures/copyKit';

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(process.env.SCRATCH ?? tmpdir(), 'copied-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));

/** Every table but the parts of the search index, which SQLite names itself. */
const tables = (db: DatabaseSync) =>
  (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'find_%' ORDER BY name").all() as { name: string }[]).map((t) => t.name); // prettier-ignore
const rows = (db: DatabaseSync, names: string[]) =>
  Object.fromEntries(names.map((t) => [t, JSON.stringify(db.prepare(`SELECT * FROM ${t}`).all(), (_k, v: unknown) => (v instanceof Uint8Array ? Buffer.from(v).toString('hex') : v))])); // prettier-ignore

it('a library of the version before: every row of every table as it was, and the safety copy made first', () => {
  mkdirSync(path.join(dir, 'old'));
  const old = new DatabaseSync(path.join(dir, 'old', 'library.db'));
  migrate(old, undefined, 5);
  const text = JSON.stringify(doc('अनुच्छेद 110', 'words'));
  old.exec(`INSERT INTO spaces VALUES ('s', 'Prelims', 1, 1, NULL);
    INSERT INTO notebooks VALUES ('inbox', 'Inbox', NULL, 0, 1, 1, NULL), ('b', 'Polity', 's', 1, 1, 1, NULL);
    INSERT INTO notes (id, notebookId, title, doc, text, createdAt, updatedAt, trashedAt, rev)
      VALUES ('n1', 'b', 'Money Bill', '${text}', 'words', 1, 2, NULL, 5), ('n2', 'inbox', '', '${text}', 'words', 1, 2, 9, 1);
    INSERT INTO versions VALUES ('n1', 1, 'Bill', x'010203', 'edit');
    INSERT INTO legacy VALUES ('note', 'o1', 'n1', '{"a":1}', 3, 5);
    INSERT INTO tags VALUES ('polity', 1);
    INSERT INTO note_tags VALUES ('n1', 'polity');
    INSERT INTO links VALUES ('n1', 'n2');
    INSERT INTO comments VALUES ('c', 'n1', 'q', 't', 1, NULL);
    INSERT INTO tasks VALUES ('t', NULL, 'read', '2026-12-31', NULL, 1, 1, 1, NULL);
    INSERT INTO files (id, kind, mime, size, words, createdAt, readAt) VALUES ('f', 'picture', 'image/png', 3, 'w', 7, 8);
    INSERT INTO note_files VALUES ('n1', 'f');
    INSERT INTO settings VALUES ('folds', '{}');
    INSERT INTO outbox VALUES ('note', 'n1', 4), ('places', '', 5);
    INSERT INTO find VALUES ('n1', 'Money Bill', 'words', 'polity');`);
  const names = tables(old);
  const before = rows(old, names);
  old.close();

  const lib = new Library(path.join(dir, 'old'));
  expect(rows(lib.db, names)).toEqual(before);
  // The tables that came since: of migration 6 and of migration 7 (AI apps). Every row that was there is as it was.
  expect(tables(lib.db)).toEqual([...names, 'copied', 'ai_changes'].sort());
  expect(lib.db.prepare('PRAGMA user_version').get()).toEqual({ user_version: MIGRATIONS.length });
  expect(lib.list({ query: 'Money' }).total).toBe(1);
  lib.close();
  const [name, ...more] = readdirSync(path.join(dir, 'old', 'backups'));
  expect(name).toMatch(/^before-update-5-\d+\.db$/);
  expect(more).toEqual([]);
  const file = path.join(dir, 'old', 'backups', name!);
  expect(copyIsSound(file)).toBe(true);
  const copy = openCopy(file);
  expect(rows(copy, names)).toEqual(before);
  copy.close();
});

it('a row of the outbox goes only if nothing newer came', () => {
  let t = 1000;
  const lib = new Library(dir, { now: () => t });
  const { id } = lib.createNote({ title: 'A' });
  const [row] = lib.outbox();
  t = 2000;
  lib.saveNote(id, { title: 'B' }, 1);
  lib.outboxDone([row!]);
  expect(lib.outbox()).toEqual([{ kind: 'note', id, at: 2000 }]);
  lib.outboxDone(lib.outbox());
  expect(lib.outbox()).toEqual([]);
  lib.close();
});

it('a new name leaves the old file to be put away, and wakes the notes that link there', () => {
  const lib = new Library(dir);
  const a = lib.createNote({ title: 'A' }).id;
  const link = { type: 'noteLink', attrs: { id: a, title: 'A' } };
  const b = lib.createNote({ title: 'B', doc: doc(para('', link)) }).id;
  lib.createNote({ title: 'never written yet', doc: doc(para('', link)) });
  lib.written('md', b, 'Inbox/B.md', 'h');
  expect(lib.written('md', a, 'Inbox/A.md', 'h')).toEqual([b]);
  lib.outboxDone(lib.outbox());
  expect(lib.written('md', a, 'Inbox/A.md', 'other')).toEqual([]);
  expect(lib.outbox()).toEqual([]);
  expect(lib.written('md', a, 'Inbox/A2.md', 'third')).toEqual([b]);
  expect(lib.outbox().map((r) => r.id)).toEqual([b]);
  expect(lib.allCopied('old')).toMatchObject([{ path: 'Inbox/A.md', hash: 'other' }]);
  expect(lib.readNote(b).rev).toBe(1);
  lib.close();
});
