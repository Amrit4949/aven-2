/* Schema step 9: the pinned notes and the clipped pages have indexes of their own. A library made by the version before
   (steps 1 to 8, which are never edited) gets them with every row as it was, after a safety copy. */
import { mkdirSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, describe, expect, it } from 'vitest';
import { Library } from '../src/main/library/library';
import { migrate, MIGRATIONS } from '../src/main/library/schema';

const root = mkdtempSync(path.join(process.env.SCRATCH ?? tmpdir(), 'idx-'));
afterAll(() => rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));

/** A library as version 0.1.0 left it, with pinned notes, clipped pages and a note in the trash. */
function before(dir: string) {
  mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(path.join(dir, 'library.db'));
  migrate(db, undefined, 8);
  db.exec("INSERT INTO notebooks (id, name, position, createdAt, updatedAt) VALUES ('inbox', 'Inbox', 0, 1, 1)");
  const add = db.prepare(
    "INSERT INTO notes (id, notebookId, title, doc, text, kind, pinnedAt, createdAt, updatedAt, trashedAt) VALUES (?, 'inbox', ?, ?, ?, ?, ?, ?, ?, ?)",
  );
  const doc = (text: string) => JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] }); // prettier-ignore
  for (let i = 0; i < 60; i += 1) {
    const words = `Made-up words of note ${i} `.repeat(200);
    add.run(`n${i}`, `Note ${i}`, doc(words), words, i % 5 ? 'note' : 'clip', i % 7 ? null : 1000 + i, i, 5000 + i, i === 7 ? 9000 : null); // prettier-ignore
  }
  const rows = db.prepare('SELECT * FROM notes ORDER BY id').all();
  db.close();
  return rows;
}

describe('a library of the version before', () => {
  const dir = path.join(root, 'old');
  const rows = before(dir);
  const library = new Library(dir);
  afterAll(() => library.close());

  it('gets the new step with every note as it was', () => {
    expect(library.db.prepare('PRAGMA user_version').get()).toEqual({ user_version: MIGRATIONS.length });
    expect(library.db.prepare('SELECT * FROM notes ORDER BY id').all()).toEqual(rows);
  });
  it('had a safety copy made first', () => {
    expect(readdirSync(path.join(dir, 'backups')).some((n) => /^before-update-8-\d+\.db$/.test(n))).toBe(true);
  });
  it('finds the pinned notes and the clipped pages by their indexes, and the same ones', () => {
    const plan = (sql: string) =>
      (library.db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all() as { detail: string }[]).map((r) => r.detail).join(' ');
    const where = 'FROM notes n WHERE n.trashedAt IS NULL AND';
    expect(plan(`SELECT count(*) ${where} n.pinnedAt IS NOT NULL`)).toContain('COVERING INDEX notes_pinned');
    expect(plan(`SELECT count(*) ${where} n.kind = 'clip'`)).toContain('COVERING INDEX notes_clipped');
    const pinned = library.list({ pinned: true }, 'updated', 100_000);
    const want = Array.from({ length: 60 }, (_, i) => i).filter((i) => !(i % 7) && i !== 7);
    expect(pinned.notes.map((n) => n.id)).toEqual(want.reverse().map((i) => `n${i}`));
    expect(library.list({ clips: true }, 'updated', 0).total).toBe(12);
  });
});
