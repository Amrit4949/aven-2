/* The library that Aven 1.0.0 made (fixtures/library-1.0.0.sql, from made-up notes) opens in this Aven with every row
   as it was. Where a later version has steps of its own, they are made after a safety copy, and only add to it. */
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, describe, expect, it } from 'vitest';
import { Library } from '../src/main/library/library';
import { MIGRATIONS } from '../src/main/library/schema';

/** The number of schema steps that 1.0.0 had. */
const THEN = 9;
const dir = mkdtempSync(path.join(process.env.SCRATCH ?? tmpdir(), 'first-'));
mkdirSync(dir, { recursive: true });
const made = new DatabaseSync(path.join(dir, 'library.db'));
made.exec(readFileSync('test/fixtures/library-1.0.0.sql', 'utf8'));
const tables = (made.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'find\\_%' ESCAPE '\\' ORDER BY name").all() as { name: string }[]).map((t) => t.name); // prettier-ignore
/** Every row of every table, each with the columns it had then. */
const columns = new Map(tables.map((t) => [t, (made.prepare(`SELECT name FROM pragma_table_info('${t}')`).all() as { name: string }[]).map((c) => c.name).join(', ')])); // prettier-ignore
const rows = (db: DatabaseSync) => tables.map((t) => db.prepare(`SELECT ${columns.get(t)} FROM ${t}`).all());
const before = rows(made);
made.close();

const library = new Library(dir);
afterAll(() => {
  library.close();
  rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
});

describe('the library of the first release', () => {
  it('opens with every row as it was', () => {
    expect(library.db.prepare('PRAGMA user_version').get()).toEqual({ user_version: MIGRATIONS.length });
    expect(rows(library.db)).toEqual(before);
    expect(library.sound()).toBe(true);
  });
  it('has a safety copy from before any step made since', () => {
    const copies = path.join(dir, 'backups');
    const found = MIGRATIONS.length > THEN ? readdirSync(copies).filter((n) => n.startsWith(`before-update-${THEN}-`)) : []; // prettier-ignore
    expect(found.length).toBe(MIGRATIONS.length > THEN ? 1 : 0);
  });
  it('reads every note and finds words in them', () => {
    const all = library.list({}, 'updated', 1000).notes;
    expect(all.length).toBeGreaterThan(10);
    for (const n of all) expect(library.readNote(n.id).doc.type).toBe('doc');
    expect(library.list({ query: 'Preamble' }).total).toBeGreaterThan(0);
    expect(library.list({ query: 'वित्त' }).total).toBe(1);
    expect(library.list({ trashed: true }).total).toBe(1);
    expect(library.list({ pinned: true }).notes.map((n) => n.title)).toContain('हिंदी का पाठ');
    expect(library.versions(all.find((n) => n.title === 'हिंदी का पाठ')!.id).length).toBeGreaterThan(0);
  });
});
