/* A damaged library whose list of tables is gone, and a safety copy that was made by another version of
   Aven, or in another way. */
import { randomBytes } from 'node:crypto';
import {
  closeSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Keeper } from '../src/main/keeper/keeper';
import { schemaPages } from '../src/main/library/lend';
import { Library } from '../src/main/library/library';
import { MIGRATIONS } from '../src/main/library/schema';
import { textDoc } from '../src/shared/doc/types';

let dir: string;
let t: number;
const now = () => t;
const open: { close: () => void }[] = [];
const inLibrary = (...parts: string[]) => path.join(dir, 'p', 'Library', ...parts);
const file = () => inLibrary('library.db');
beforeEach(() => {
  dir = mkdtempSync(path.join(process.env.SCRATCH ?? tmpdir(), 'lend-'));
  t = Date.parse('2026-12-21T09:00:00');
});
afterEach(() => {
  for (const o of open.splice(0)) {
    try {
      o.close();
    } catch {
      /* closed already */
    }
  }
  rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
});

/** What Aven was before a migration, while `work` runs. */
async function asVersion<T>(version: number, work: () => T | Promise<T>): Promise<T> {
  const later = MIGRATIONS.splice(version);
  try {
    return await work();
  } finally {
    MIGRATIONS.push(...later);
  }
}
const bring = (lib: Library, n: number) =>
  lib.db
    .prepare("INSERT INTO legacy (kind, oldId, newId, record, broughtAt, rev) VALUES ('note', ?, ?, '{}', ?, ?)")
    .run(`n${n}`, `n${n}`, t, n + 1);

/** 300 notes and a safety copy at `version`. Then the newest Aven opens the library, and two notes and
    300 records of the old app come in. The library is closed, unless `during` wants it open. */
async function updated(version: number, copy = true, during?: () => void): Promise<void> {
  await asVersion(version, async () => {
    const lib = new Library(inLibrary(), { now });
    lib.tx(() => {
      for (let n = 0; n < 300; n += 1)
        lib.createNote({ id: `n${n}`, title: `T${n}`, doc: textDoc(`words ${n} `.repeat(60)) });
    });
    lib.addTag('n1', 'polity');
    if (copy) await lib.backupNow();
    lib.close();
  });
  t += 86_400_000;
  const lib = new Library(inLibrary(), { now });
  open.push(lib);
  lib.tx(() => {
    for (let n = 0; n < 300; n += 1) bring(lib, n);
  });
  for (const id of ['new1', 'new2']) lib.createNote({ id, title: id, doc: textDoc(`written later ${id}`) });
  lib.addTask('Revise federalism');
  during?.();
  lib.close();
}
/** Rubbish over every page that lists the tables, the very first one with them. */
function wipeList(target = file()): void {
  const pages = schemaPages(readFileSync(target));
  const fd = openSync(target, 'r+');
  for (const page of pages) writeSync(fd, randomBytes(4096), 0, 4096, (page - 1) * 4096);
  closeSync(fd);
}
function mended(copy?: string) {
  const k = new Keeper(path.join(dir, 'p'), now);
  open.push(k);
  const state = k.state();
  expect(state).toMatchObject({ ok: false, why: 'damaged' });
  const report = k.recover(copy ?? (state.ok ? '' : (state.copies[0]?.name ?? '')));
  return { report, lib: k.use() };
}
const revs = (lib: Library) =>
  (
    lib.db.prepare('SELECT count(*) AS n FROM legacy WHERE rev = CAST(substr(oldId, 2) AS INTEGER) + 1').get() as {
      n: number;
    }
  ).n;
const tags = (lib: Library) => lib.tags().map((x) => x.path);

describe('a list of tables that is lent', () => {
  it('by a copy made before migration 2, to a library made after it, loses no column', async () => {
    await updated(1);
    wipeList();
    const { report, lib } = mended();
    expect(report).toMatchObject({ fromCopy: 300, newer: 2, lost: 0, asInCopy: 0, read: 'part' });
    // The old list knows no `rev`: each of these would come back as if it had never been written.
    expect(revs(lib)).toBe(300);
    expect(lib.readNote('new1').firstLine).toBe('written later new1');
    expect(lib.tasks().map((x) => x.text)).toEqual(['Revise federalism']);
    expect(lib.sound()).toBe(true);
  });

  it('is never one whose tables lie elsewhere: the copy made just before an update', async () => {
    await updated(1, false);
    wipeList();
    expect(readdirSync(inLibrary('backups'))).toEqual([expect.stringMatching(/^before-update-1-/)]);
    const { report, lib } = mended();
    expect(report).toMatchObject({ fromCopy: 300, newer: 2, lost: 0 });
    expect(revs(lib)).toBe(300);
    expect(tags(lib)).toEqual(['polity']);
    expect(lib.tasks()).toHaveLength(1);
  });

  it('comes from a new library when there is no safety copy at all', async () => {
    await updated(1);
    rmSync(inLibrary('backups'), { recursive: true });
    wipeList();
    const { report, lib } = mended('');
    expect(report).toMatchObject({ newer: 302, lost: 0 });
    expect(revs(lib)).toBe(300);
    expect(tags(lib)).toEqual(['polity']);
  });

  it('leaves out a table that came later, and lies where nobody knows', async () => {
    MIGRATIONS.push("CREATE TABLE later (x TEXT) STRICT; INSERT INTO later VALUES ('here');");
    try {
      await updated(1);
      wipeList();
      const { report, lib } = mended();
      expect(report).toMatchObject({ newer: 2, lost: 0 });
      expect(revs(lib)).toBe(300);
    } finally {
      MIGRATIONS.pop();
    }
  });

  it('fits a file that has part of its newest writing still in the -wal', async () => {
    const saved = path.join(dir, 'saved');
    await updated(1, true, () => {
      // The power goes: both files as they are while Aven is open.
      mkdirSync(saved);
      for (const end of ['', '-wal']) copyFileSync(file() + end, path.join(saved, `library.db${end}`));
    });
    rmSync(file());
    for (const end of ['', '-wal']) copyFileSync(path.join(saved, `library.db${end}`), file() + end);
    const whole = readFileSync(file());
    // The first page and its list are wiped in the main file, whatever the -wal holds.
    whole.set(randomBytes(4096), 0);
    writeFileSync(file(), whole);
    writeFileSync(inLibrary('open'), '');
    const k = new Keeper(path.join(dir, 'p'), now);
    open.push(k);
    const state = k.state();
    if (!state.ok) {
      const report = k.recover(state.copies[0]!.name);
      expect(report).toMatchObject({ fromCopy: 300, newer: 2, lost: 0 });
    }
    expect(revs(k.use())).toBe(300);
    expect(k.use().has('new2')).toBe(true);
  });
});

describe('migration 2', () => {
  it('opens a library made before it, keeps what is there, and makes a copy first', async () => {
    await asVersion(1, () => {
      const db = new Library(inLibrary(), { now });
      db.createNote({ id: 'a', title: 'A', doc: textDoc('one') });
      db.db.exec("INSERT INTO legacy VALUES ('note', 'a', 'a', '{\"id\":\"a\"}', 5)");
      db.close();
    });
    const lib = new Library(inLibrary(), { now });
    open.push(lib);
    expect({ ...(lib.db.prepare('SELECT * FROM legacy').get() as object) }).toEqual({
      kind: 'note',
      oldId: 'a',
      newId: 'a',
      record: '{"id":"a"}',
      broughtAt: 5,
      rev: null,
    });
    expect(lib.readNote('a').firstLine).toBe('one');
    const [name] = readdirSync(inLibrary('backups'));
    const copy = new DatabaseSync(inLibrary('backups', name!), { readOnly: true });
    open.push(copy);
    expect(copy.prepare('PRAGMA user_version').get()).toMatchObject({ user_version: 1 });
  });
});
