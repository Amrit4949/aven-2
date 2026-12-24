import { createHash, randomBytes } from 'node:crypto';
import {
  closeSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Keeper } from '../src/main/keeper/keeper';
import { Library } from '../src/main/library/library';
import { schemaPages } from '../src/main/library/recover';
import { MIGRATIONS } from '../src/main/library/schema';
import { tagged, why } from '../src/main/library/trouble';
import { textDoc } from '../src/shared/doc/types';
import { mendedLines } from '../src/shared/trouble';

let dir: string;
let t: number;
const now = () => t;
const open: { close: () => void }[] = [];
beforeEach(() => {
  dir = mkdtempSync(path.join(process.env.SCRATCH ?? tmpdir(), 'safe-'));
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

const profile = () => path.join(dir, 'p');
const inLibrary = (...parts: string[]) => path.join(profile(), 'Library', ...parts);
const library = () => {
  const lib = new Library(inLibrary(), { now });
  open.push(lib);
  return lib;
};
const keeper = () => {
  const k = new Keeper(profile(), now);
  open.push(k);
  return k;
};
const hash = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex');
const words = (n: number) => `note number ${n} संविधान ${'long study words '.repeat(100)}`;
const textOf = (lib: Library, id: string) => (lib.has(id) ? lib.readNote(id).firstLine : null);
/** The power went while Aven was open. */
const powerWent = () => writeFileSync(inLibrary('open'), '');

/** 300 notes, a safety copy of them, then three changed and two new ones. The library is closed. */
async function studied(): Promise<void> {
  const lib = library();
  lib.tx(() => {
    for (let n = 0; n < 300; n += 1) lib.createNote({ id: `n${n}`, title: `T${n}`, doc: textDoc(words(n)) });
  });
  lib.addTag('n1', 'polity');
  lib.addTask('Revise federalism');
  await lib.backupNow();
  t += 86_400_000;
  for (const n of [0, 150, 299]) lib.saveNote(`n${n}`, { doc: textDoc(`changed ${n}`) }, 1);
  for (const id of ['new1', 'new2']) lib.createNote({ id, title: id, doc: textDoc(`written later ${id}`) });
  lib.saveSetting('scratchPad', 'typed after the copy');
  lib.close();
}

/** Writes rubbish over the middle of the library file. */
function wipeMiddle(length = 60_000): void {
  const file = inLibrary('library.db');
  const fd = openSync(file, 'r+');
  writeSync(fd, randomBytes(length), 0, length, Math.floor(statSync(file).size / 2));
  closeSync(fd);
}

describe('why something failed', () => {
  const caught = (work: () => unknown): unknown => {
    try {
      work();
    } catch (e) {
      return e;
    }
    throw new Error('nothing failed');
  };

  it('knows the errors SQLite itself gives', () => {
    const lib = library();
    const file = inLibrary('library.db');
    const other = new DatabaseSync(file);
    open.push(other);
    other.exec('BEGIN EXCLUSIVE');
    expect(why(caught(() => lib.createNote()))).toBe('locked');
    other.exec('ROLLBACK');

    const readOnly = new DatabaseSync(file, { readOnly: true });
    open.push(readOnly);
    expect(why(caught(() => readOnly.exec('DELETE FROM outbox')))).toBe('locked');
    writeFileSync(path.join(dir, 'not.db'), 'not a database '.repeat(200));
    const not = new DatabaseSync(path.join(dir, 'not.db'));
    open.push(not);
    expect(why(caught(() => not.prepare('SELECT * FROM sqlite_master').all()))).toBe('damaged');
    expect(why(caught(() => new DatabaseSync(path.join(dir, 'no', 'where.db'))))).toBe('missing');
    expect(why(caught(() => readFileSync(path.join(dir, 'nothing'))))).toBe('missing');
  });

  it('a full disk is called full, and leaves the note as it was', () => {
    const lib = library();
    const note = lib.createNote({ title: 'A', doc: textDoc('one') });
    const pages = (lib.db.prepare('PRAGMA page_count').get() as { page_count: number }).page_count;
    lib.db.exec(`PRAGMA max_page_count = ${pages}`);
    const big = textDoc(randomBytes(200_000).toString('base64'));
    const error = caught(() => lib.saveNote(note.id, { doc: big }, note.rev));
    expect(why(error)).toBe('full');
    expect(tagged(error).message).toMatch(/^\[full\] /);
    expect(lib.readNote(note.id).doc).toEqual(textDoc('one'));
  });

  it('knows each code', () => {
    const sql = (errcode: number) => why({ errcode });
    expect([13, 11, 26, 5, 6, 8, 267, 517, 8202, 14, 19].map(sql)).toEqual([
      'full',
      'damaged',
      'damaged',
      'locked',
      'locked',
      'locked',
      'damaged',
      'locked',
      'damaged',
      'missing',
      'other',
    ]);
    const file = (code: string) => why({ code });
    expect(['ENOSPC', 'EBUSY', 'EPERM', 'EACCES', 'ENOENT', 'EPIPE'].map(file)).toEqual([
      'full',
      'locked',
      'locked',
      'locked',
      'missing',
      'other',
    ]);
    expect(why(undefined)).toBe('other');
  });
});

describe('a library that is damaged', () => {
  it('with its middle wiped out gives back every note, from the file or the copy', async () => {
    await studied();
    wipeMiddle();
    powerWent();
    const before = hash(inLibrary('library.db'));
    const k = keeper();
    const state = k.state();
    expect(state).toMatchObject({ ok: false, why: 'damaged' });
    if (state.ok) return;
    expect(state.copies[0]).toMatchObject({ day: '2026-12-21', notes: 300 });

    const report = k.recover(state.copies[0]!.name);
    const lib = k.use();
    for (let n = 0; n < 300; n += 1) expect(textOf(lib, `n${n}`), `note ${n}`).not.toBeNull();
    const changed = [0, 150, 299].filter((n) => textOf(lib, `n${n}`) === `changed ${n}`);
    const added = ['new1', 'new2'].filter((id) => lib.has(id));
    expect(report.fromCopy).toBe(300);
    expect(report.newer).toBe(changed.length + added.length);
    expect(report.lost).toBe(2 - added.length);
    expect(report.asInCopy).toBeGreaterThanOrEqual(3 - changed.length);
    expect(report.newer).toBeGreaterThan(0);
    expect(report.read).toBe('part');
    expect(lib.sound()).toBe(true);
    expect(lib.list({ tag: 'polity' }).total).toBe(1);
    expect(lib.list({ query: 'संविधान' }).total).toBeGreaterThan(290);
    // The older text of a note that came back newer is still to be had.
    if (changed.includes(0)) expect(lib.versions('n0').some((v) => v.why === 'before mending')).toBe(true);

    // Nothing was deleted or changed: the damaged file is there under its new name, byte for byte.
    const aside = readdirSync(inLibrary()).find((n) => /^damaged-\d+\.db$/.test(n))!;
    expect(hash(inLibrary(aside))).toBe(before);
    expect(readdirSync(inLibrary('backups'))).toHaveLength(1);
    expect(existsSync(inLibrary('recovering'))).toBe(false);
    k.close();
    expect(existsSync(inLibrary('open'))).toBe(false);
    expect(keeper().state()).toMatchObject({ ok: true });
  });

  it('whose list of tables is wiped out still gives back what was written after the copy', async () => {
    await studied();
    // Every page that lists the tables, the very first one with them: nothing can be read as it is.
    const file = readFileSync(inLibrary('library.db'));
    const fd = openSync(inLibrary('library.db'), 'r+');
    for (const page of schemaPages(file)) writeSync(fd, randomBytes(4096), 0, 4096, (page - 1) * 4096);
    closeSync(fd);
    const k = keeper();
    const state = k.state();
    expect(state).toMatchObject({ ok: false, why: 'damaged' });
    const report = k.recover(state.ok ? '' : state.copies[0]!.name);
    expect(report).toMatchObject({ fromCopy: 300, newer: 5, lost: 0, asInCopy: 0, read: 'part' });
    expect([textOf(k.use(), 'n299'), textOf(k.use(), 'new1')]).toEqual(['changed 299', 'written later new1']);
    expect(existsSync(path.join(profile(), 'Mend'))).toBe(false);
  });

  it('counts right when the damaged file can still be read whole', async () => {
    await studied();
    const k = keeper();
    // Call it damaged, as if the look through it had failed, and mend: everything can be read.
    renameSync(inLibrary('library.db'), path.join(dir, 'kept.db'));
    expect(k.state()).toMatchObject({ ok: false, why: 'damaged' });
    writeFileSync(inLibrary('recovering'), JSON.stringify({ damaged: 'damaged-1.db', day: '2026-12-21' }));
    renameSync(path.join(dir, 'kept.db'), inLibrary('damaged-1.db'));
    const copy = readdirSync(inLibrary('backups'))[0]!;
    copyFileSync(inLibrary('backups', copy), inLibrary('library.db'));
    // A mending that was cut off after the copy was put in place is finished at this start.
    const state = k.state();
    expect(state).toMatchObject({ ok: true, mended: { fromCopy: 300, newer: 5, lost: 0, asInCopy: 0, read: 'all' } });
    const lib = k.use();
    expect([textOf(lib, 'n150'), textOf(lib, 'new2')]).toEqual(['changed 150', 'written later new2']);
    expect(lib.settings().scratchPad).toBe('typed after the copy');
    expect(lib.tasks().map((x) => x.text)).toEqual(['Revise federalism']);
    expect(mendedLines(state.ok ? state.mended! : (null as never))[0]).toBe(
      '300 notes from the copy of 21 December, 5 newer ones saved from the damaged library, 0 lost.',
    );
  });

  it('that is no database at all is mended from the copy, and says what could not be had', async () => {
    await studied();
    writeFileSync(inLibrary('library.db'), 'this is not a database '.repeat(1000));
    const k = keeper();
    const state = k.state();
    expect(state).toMatchObject({ ok: false, why: 'damaged' });
    const report = k.recover(state.ok ? '' : state.copies[0]!.name);
    expect(report).toMatchObject({ fromCopy: 300, newer: 0, read: 'none' });
    expect(mendedLines(report).join(' ')).not.toContain('0 lost');
    expect(textOf(k.use(), 'n150')).toContain('note number 150');
    expect(readdirSync(inLibrary()).some((n) => n.startsWith('damaged-'))).toBe(true);
  });

  it('whose -wal file is lost does not come up as an empty library', async () => {
    const lib = library();
    lib.createNote({ id: 'a', title: 'A', doc: textDoc('only in the -wal file') });
    await lib.backupNow();
    // The main file as it is while Aven is open, without the file that holds the newest writing.
    const lost = path.join(dir, 'lost');
    mkdirSync(path.join(lost, 'Library', 'backups'), { recursive: true });
    copyFileSync(inLibrary('library.db'), path.join(lost, 'Library', 'library.db'));
    for (const n of readdirSync(inLibrary('backups')))
      copyFileSync(inLibrary('backups', n), path.join(lost, 'Library', 'backups', n));
    const k = new Keeper(lost, now);
    open.push(k);
    const state = k.state();
    expect(state).toMatchObject({ ok: false, why: 'damaged' });
    k.recover(state.ok ? '' : state.copies[0]!.name);
    expect(textOf(k.use(), 'a')).toBe('only in the -wal file');
  });

  it('that is gone or emptied is never answered with a new, empty one', async () => {
    await studied();
    writeFileSync(inLibrary('library.db'), '');
    expect(keeper().state()).toMatchObject({ ok: false, why: 'damaged' });
    rmSync(inLibrary('library.db'));
    const k = keeper();
    const state = k.state();
    expect(state).toMatchObject({ ok: false, why: 'damaged' });
    expect(existsSync(inLibrary('library.db'))).toBe(false);
    const report = k.recover(state.ok ? '' : state.copies[0]!.name);
    expect(report).toMatchObject({ fromCopy: 300, read: 'gone' });
  });

  it('with no safety copy gives back what can still be read', async () => {
    await studied();
    rmSync(inLibrary('backups'), { recursive: true });
    wipeMiddle(20_000);
    powerWent();
    const k = keeper();
    expect(k.state()).toMatchObject({ ok: false, why: 'damaged', copies: [] });
    const report = k.recover('');
    expect(report.day).toBeNull();
    expect(report.newer).toBeGreaterThan(200);
    expect(k.use().list({}, 'updated', 1).total).toBe(report.newer);
  });
});

describe('a library that cannot be opened for another reason', () => {
  it('from a newer Aven is left exactly as it was', async () => {
    await studied();
    const db = new DatabaseSync(inLibrary('library.db'));
    db.exec(`PRAGMA user_version = ${MIGRATIONS.length + 1}`);
    db.close();
    const before = hash(inLibrary('library.db'));
    const k = keeper();
    expect(k.state()).toEqual({ ok: false, why: 'newer', copies: [] });
    expect(() => k.recover('')).toThrow();
    k.close();
    expect(hash(inLibrary('library.db'))).toBe(before);
  });

  it('held by another program is not called damaged, and cannot be "mended"', async () => {
    await studied();
    const other = new DatabaseSync(inLibrary('library.db'));
    open.push(other);
    other.exec('BEGIN EXCLUSIVE');
    const k = keeper();
    expect(k.state()).toEqual({ ok: false, why: 'locked', copies: [] });
    expect(() => k.recover('')).toThrow('Not allowed');
    other.exec('ROLLBACK');
    expect(k.state()).toMatchObject({ ok: true });
  });

  it('is looked through after a stop, and not after a clean close', async () => {
    await studied();
    wipeMiddle();
    // A clean close leaves no mark, so the damage is met only when those pages are read.
    expect(existsSync(inLibrary('open'))).toBe(false);
    powerWent();
    expect(keeper().state()).toMatchObject({ ok: false, why: 'damaged' });
  });
});

describe('safety copies', () => {
  it('a copy made by an older version opens, and mends', async () => {
    await studied();
    MIGRATIONS.push('CREATE TABLE later (x TEXT) STRICT;');
    try {
      writeFileSync(inLibrary('library.db'), 'broken '.repeat(1000));
      const k = keeper();
      const state = k.state();
      expect(state).toMatchObject({ ok: false, why: 'damaged', copies: [{ notes: 300 }] });
      expect(k.recover(state.ok ? '' : state.copies[0]!.name)).toMatchObject({ fromCopy: 300 });
      expect(textOf(k.use(), 'n7')).toContain('note number 7');
    } finally {
      MIGRATIONS.pop();
    }
  });

  it('a damaged copy is not offered, and is shown as one that cannot be opened', async () => {
    await studied();
    writeFileSync(inLibrary('backups', 'library-2026-12-23.db'), 'rubbish '.repeat(100));
    writeFileSync(inLibrary('library.db'), 'broken '.repeat(1000));
    const k = keeper();
    expect(k.copies().map((c) => c.notes)).toEqual([null, 300]);
    const state = k.state();
    expect(state.ok ? [] : state.copies.map((c) => c.day)).toEqual(['2026-12-21']);
    expect(() => k.recover('library-2026-12-23.db')).toThrow('damaged too');
    expect(() => k.recover('../../library.db')).toThrow('not there');
  });

  it('can be looked into without being changed, and gives a note back', async () => {
    await studied();
    const k = keeper();
    k.state();
    const [copy] = k.copies();
    const before = hash(inLibrary('backups', copy!.name));
    expect(k.copyList(copy!.name, '"number 150"').map((n) => n.id)).toEqual(['n150']);
    expect(k.copyRead(copy!.name, 'n150').firstLine).toContain('note number 150');
    const id = k.copyTake(copy!.name, 'n150');
    const lib = k.use();
    expect(id).not.toBe('n150');
    expect(lib.readNote(id).title).toBe('T150 (copy of 21 December)');
    expect(textOf(lib, 'n150')).toBe('changed 150');
    expect(existsSync(path.join(profile(), 'Look'))).toBe(true);
    k.closeLook();
    expect(existsSync(path.join(profile(), 'Look'))).toBe(false);
    expect(hash(inLibrary('backups', copy!.name))).toBe(before);
    expect(readdirSync(inLibrary('backups'))).toEqual([copy!.name]);
  });

  it("is not replaced by a copy of the same day that has fewer notes: today's is kept too", async () => {
    await studied();
    const day = '2026-12-22';
    const k = keeper();
    k.state();
    await k.copyNow();
    // As after going back to an older copy: fewer notes than today's copy holds.
    k.use().db.exec("PRAGMA foreign_keys = OFF; DELETE FROM notes WHERE id LIKE 'new%'");
    await k.copyNow();
    const found = k.copies().filter((c) => c.day === day);
    expect(found.map((c) => c.notes).sort()).toEqual([300, 302]);
  });

  it('gives a note back under its own id when that note is gone', async () => {
    const other = new Library(path.join(dir, 'other'), { now });
    other.createNote({ id: 'gone', title: 'Lost one', doc: textDoc('kept in a copy'), tags: ['history'] });
    const file = await other.backupNow();
    other.close();
    const k = keeper();
    k.state();
    copyFileSync(file, inLibrary('backups', path.basename(file)));
    expect(k.copyTake(path.basename(file), 'gone')).toBe('gone');
    expect(k.use().readNote('gone')).toMatchObject({ title: 'Lost one', tags: ['history'] });
  });
});

describe('words kept aside', () => {
  it('come back as a new note beside the old one, once', () => {
    const k = keeper();
    k.state();
    const lib = k.use();
    lib.createNote({ id: 'a', title: 'Monsoon', doc: textDoc('as saved') });
    k.rescue.keep('a', 'inbox', { doc: textDoc('as saved, and more') });
    k.rescue.keep('b', 'no-such-notebook', { doc: textDoc('a new note never written') });
    k.close();
    const next = keeper();
    expect(next.state()).toMatchObject({ ok: true, back: 2, waiting: 0 });
    const titles = next
      .use()
      .list()
      .notes.map((n) => n.title)
      .sort();
    expect(titles).toEqual(['Monsoon', 'Monsoon (rescued)', 'a new note never written (rescued)']);
    expect(textOf(next.use(), 'a')).toBe('as saved');
    expect(readdirSync(inLibrary('rescue', 'done'))).toHaveLength(2);
    next.close();
    expect(keeper().state()).toMatchObject({ ok: true, back: 0 });
  });

  it('that cannot be put away never make a save look failed', () => {
    const k = keeper();
    k.state();
    k.use().createNote({ id: 'a', title: 'A' });
    k.rescue.keep('a', 'inbox', { title: 'A' });
    writeFileSync(inLibrary('rescue', 'done'), 'a file where the folder should be');
    expect(() => k.rescue.wrote('saveNote', ['a'], { ok: true })).not.toThrow();
  });

  it('do not come back when they were saved after all', () => {
    const k = keeper();
    k.state();
    k.use().createNote({ id: 'a', title: 'A', doc: textDoc('saved in the end') });
    k.rescue.keep('a', 'inbox', { doc: textDoc('saved in the end') });
    k.close();
    expect(keeper().state()).toMatchObject({ ok: true, back: 0 });
  });

  it('are never written under a name that is not an id', () => {
    const k = keeper();
    k.state();
    expect(() => k.rescue.keep('../x', 'inbox', {})).toThrow('Not allowed');
  });
});
