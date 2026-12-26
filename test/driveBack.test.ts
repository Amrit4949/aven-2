/* Bringing back from the Drive copy: there and back gives the same library, a second time adds nothing, and nothing
   that is here is lost. All in scratch, all made up. */

import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BringBack, type BackOptions } from '../src/main/drive/back';
import { RealDisk, type Disk } from '../src/main/drive/disk';
import { openCopyOf } from '../src/main/drive/look';
import { copyIsSound } from '../src/main/library/safety';
import type { Library } from '../src/main/library/library';
import { cameIn, unreadIn, type BroughtBack } from '../src/shared/back';
import { doc, failing, filesIn, Kit, para, shakyDisk } from './fixtures/copyKit';
import { randomNote } from './fixtures/randomNote';
import { fill } from './fixtures/study';

let kit: Kit;
/** A new computer. Its own "My Drive" stays empty. */
let other: Kit;
let there: Map<string, string>;
beforeEach(() => {
  kit = new Kit();
  other = new Kit();
});
afterEach(() => {
  // Whatever was done, the folder was only read.
  if (there) expect(filesIn(kit.root)).toEqual(there);
  there = undefined as never;
  kit.close();
  other.close();
});
const PNG = (n: number) => Uint8Array.from([0x89, 0x50, 0x4e, 0x47, n, n >> 8, 7]);
const picture = (id: string) => ({ type: 'picture', attrs: { id, caption: 'x' } });
const save = (lib: Library, id: string, change: object) => lib.saveNote(id, change, lib.readNote(id).rev);

/** Every row that is to be the same, table by table. */
function all(lib: Library, without: string[] = []): Record<string, unknown[]> {
  const of = (sql: string) => lib.db.prepare(sql).all();
  const tables: Record<string, string> = {
    notes: 'SELECT * FROM notes ORDER BY id',
    tags: 'SELECT * FROM note_tags ORDER BY noteId, tag',
    comments: 'SELECT * FROM comments ORDER BY noteId, createdAt, rowid',
    versions: 'SELECT * FROM versions ORDER BY noteId, at',
    legacy: 'SELECT * FROM legacy ORDER BY kind, oldId',
    files: 'SELECT * FROM files ORDER BY id',
    inNotes: 'SELECT * FROM note_files ORDER BY noteId, fileId',
    links: 'SELECT * FROM links ORDER BY fromId, toId',
    find: 'SELECT * FROM find ORDER BY noteId',
    spaces: 'SELECT * FROM spaces ORDER BY id',
    notebooks: 'SELECT * FROM notebooks ORDER BY id',
    tagList: 'SELECT * FROM tags ORDER BY path',
    tasks: 'SELECT * FROM tasks ORDER BY id',
    searches: 'SELECT * FROM searches ORDER BY id',
    settings:
      "SELECT * FROM settings WHERE key NOT IN ('drive', 'ai', 'backAsked', 'backRun', 'broughtBack') ORDER BY key",
  };
  return Object.fromEntries(Object.entries(tables).filter(([k]) => !without.includes(k)).map(([k, sql]) => [k, of(sql)])); // prettier-ignore
}
const whole = (lib: Library) =>
  (lib.db.prepare('SELECT id FROM files').all() as { id: string }[]).every(
    ({ id }) => existsSync(lib.fileOf(id)!.path) && lib.fileSize(id) === readFileSync(lib.fileOf(id)!.path).length,
  );

async function look(to: Kit = other, disk: Disk = new RealDisk(), from = kit.parent) {
  return openCopyOf(disk, to.lib, from, path.join(to.dir, 'BackWork', String(to.now())));
}
async function bring(to: Kit = other, on: Partial<BackOptions> & { from?: string } = {}): Promise<BroughtBack> {
  const disk = on.disk ?? new RealDisk();
  const { look: seen, opened } = await look(to, disk, on.from);
  if (!opened) throw new Error(JSON.stringify(seen));
  const report = await new BringBack(to.lib, opened, { disk, history: true, stop: () => false, tell: () => undefined, ...on }).run(); // prettier-ignore
  if (!report) throw new Error('nothing');
  return report;
}

/** A library with something of everything in it. */
function full(lib: Library): string[] {
  fill(lib);
  const files = [1, 2, 3].map(
    (n) => lib.addFile(PNG(n), { kind: 'picture', mime: 'image/png', words: `राज्य ${n}` }).id,
  );
  const book = lib.saveNotebook({ name: 'Polity again', spaceId: lib.saveSpace({ name: 'Mains again' }).id }).id;
  for (let i = 0; i < 40; i += 1) {
    const made = randomNote(i + 1, files);
    const note = lib.createNote({ title: i % 9 ? `Random ${i}` : '', notebookId: i % 2 ? book : 'inbox', doc: made.doc, tags: i % 3 ? ['polity/x', 'क'] : [], page: { width: 'wide' } }); // prettier-ignore
    for (const id of made.comments) lib.saveComment(note.id, { id, quote: 'q', text: `about ${id}` });
  }
  const some = lib.list({ query: 'Random' }).notes.map((n) => n.id);
  save(lib, some[0]!, { doc: doc('a later text') });
  lib.trash([some[1]!, some[2]!]);
  lib.pin([some[3]!], true);
  lib.saveSetting('folds', { [some[4]!]: { b: true } });
  lib.saveSetting('scratchPads', [{ id: 'p', title: 'Pad', text: 'typed on Home' }]);
  lib.saveSetting('ai', { on: true });
  lib.removeTask(lib.addTask('gone').id);
  lib.removeNotebook(lib.saveNotebook({ name: 'Gone' }).id);
  lib.addFile(Uint8Array.of(9, 9), { kind: 'document', name: 'Loose.pdf', mime: 'application/pdf' });
  lib.keepOld('note', 'old-1', '{"title":"as it was"}', some[0]!, 1);
  return some;
}

describe('there and back', () => {
  it('with the copy of the library: every row of every table', async () => {
    full(kit.lib);
    kit.lib.saveSetting('drive', { on: true, folder: kit.root });
    await kit.lib.backupNow();
    await kit.start();
    await kit.copy();
    there = filesIn(kit.root);
    const seen = (await look()).look;
    expect(seen).toMatchObject({ ok: true, fresh: true, history: 'offered', notes: kit.lib.noteIds().length });
    const report = await bring();
    expect(all(other.lib)).toEqual(all(kit.lib));
    expect(whole(other.lib)).toBe(true);
    expect(report).toMatchObject({
      stopped: false,
      history: 'taken',
      places: 'read',
      notes: { unread: 0, damaged: 0 },
    });
    expect(report.notes.checked).toBe(report.there.notes);
    expect(report.look).toEqual([]);
    expect(unreadIn(report)).toBe(0);
    // The copy is off on the new computer until the owner turns it on.
    expect(other.lib.setting('drive')).toBeUndefined();
    expect(other.lib.setting('ai')).toBeUndefined();
    expect(other.lib.setting('backRun') ?? null).toBeNull();
    const made = readdirSync(other.lib.backups);
    expect(made).toEqual([expect.stringMatching(/^before-bringing-back-\d+\.db$/)]);
    expect(copyIsSound(path.join(other.lib.backups, made[0]!))).toBe(true);
  });

  it('without it: all but the older texts and the old records', async () => {
    full(kit.lib);
    await kit.start();
    await kit.copy();
    there = filesIn(kit.root);
    const report = await bring();
    expect(report).toMatchObject({ history: 'none', versions: 0, records: 0 });
    const less = ['versions', 'legacy'];
    expect(all(other.lib, less)).toEqual(all(kit.lib, less));
    expect(whole(other.lib)).toBe(true);
  });

  it('what was written after the copy of the library is the later one, and its text of that day is in the history', async () => {
    const [a] = full(kit.lib);
    await kit.lib.backupNow();
    save(kit.lib, a!, { doc: doc('the last words') });
    const added = kit.lib.createNote({ title: 'After it', doc: doc('new') });
    kit.lib.removeTag(kit.lib.list({ tag: 'polity/x' }).notes[0]!.id, 'polity/x');
    await kit.start();
    await kit.copy();
    there = filesIn(kit.root);
    await bring();
    expect(all(other.lib, ['versions'])).toEqual(all(kit.lib, ['versions']));
    expect(other.lib.readNote(added.id).title).toBe('After it');
    const texts = other.lib.versions(a!).map((v) => JSON.stringify(other.lib.readVersion(a!, v.at)));
    expect(texts).toContain(JSON.stringify(doc('a later text')));
  });

  it('a second time adds nothing: no row, no version, no file, no safety copy', async () => {
    full(kit.lib);
    await kit.lib.backupNow();
    await kit.start();
    await kit.copy();
    there = filesIn(kit.root);
    await bring();
    const rows = all(other.lib);
    const files = filesIn(path.join(other.dir, 'Library', 'files'));
    const copies = readdirSync(other.lib.backups);
    const waits = other.lib.outbox();
    expect((await look()).look).toMatchObject({ fresh: false, history: 'used' });
    const again = await bring();
    expect(cameIn(again)).toBe(0);
    expect(again.notes.same).toBe(again.there.notes);
    expect(all(other.lib)).toEqual(rows);
    expect(filesIn(path.join(other.dir, 'Library', 'files'))).toEqual(files);
    expect(readdirSync(other.lib.backups)).toEqual(copies);
    expect(other.lib.outbox()).toEqual(waits);
  });

  it('then the copy goes on in the same folder, and nothing goes to the trash there', async () => {
    full(kit.lib);
    await kit.lib.backupNow();
    await kit.start();
    await kit.copy();
    await bring();
    const at = Object.assign(Object.create(other) as Kit, { root: kit.root, parent: kit.parent });
    expect(await Kit.prototype.start.call(at)).toBe('ours');
    const before = kit.files();
    before.delete('_aven/library-copy.db');
    expect(await Kit.prototype.copy.call(at)).toMatchObject({ doing: 'copied' });
    const now = kit.files();
    now.delete('_aven/library-copy.db');
    expect(now).toEqual(before);
    expect(kit.trash()).toEqual([]);
  });
});

describe('into a library that is in use', () => {
  it('adds what is not here, keeps the later text and the other in the history, and removes nothing', async () => {
    const note = (title: string, text: string, more: object = {}) => kit.lib.createNote({ title, doc: doc(text), ...more }).id; // prettier-ignore
    const [same, newer, older, binned] = [note('Same', 'x'), note('Newer there', 'x'), note('Older there', 'x'), note('Binned', 'x')]; // prettier-ignore
    const polity = kit.lib.saveNotebook({ name: 'Polity' }).id;
    const twin = kit.twin();
    // Here meanwhile.
    save(twin.lib, older, { doc: doc('my later words') });
    twin.lib.addTag(same, 'mine');
    twin.lib.trash([binned]);
    const mine = twin.lib.createNote({ title: 'Only here', doc: doc('mine') }).id;
    twin.lib.removeNotebook(polity);
    twin.lib.saveNotebook({ name: 'ethics ' });
    const task = twin.lib.addTask('my task').id;
    twin.lib.saveSetting('scratchPads', [{ id: 'first', title: 'Scratch pad', text: 'here' }]);
    twin.lib.saveSetting('home', { order: [], hidden: ['x'] });
    // And there.
    kit.time += 1000;
    save(kit.lib, older, { doc: doc('their earlier words') });
    save(kit.lib, newer, { doc: doc('newer words'), title: 'Renamed there' });
    save(kit.lib, binned, { doc: doc('binned, but written in there') });
    twin.lib.db.prepare('UPDATE notes SET updatedAt = ? WHERE id = ?').run(kit.time + 9999, older);
    const book = kit.lib.saveNotebook({ name: 'Ethics' }).id;
    const only = kit.lib.createNote({ title: 'Only there', notebookId: book, doc: doc('theirs'), tags: ['new'] }).id;
    kit.lib.saveSetting('scratchPads', [{ id: 'first', title: 'Scratch pad', text: 'there' }]);
    kit.lib.saveSetting('home', { order: [], hidden: ['y'] });
    kit.lib.saveSetting('quickNote', 'a quick one');
    kit.lib.addTask('their task');
    await kit.lib.backupNow();
    await kit.start();
    await kit.copy();
    there = filesIn(kit.root);

    const before = all(twin.lib);
    const report = await bring(twin);
    expect(report).toMatchObject({ history: 'used', notes: { added: 1, newer: 2, older: 1, same: 1 }, notebooks: 0, tasks: 1, pads: 2 }); // prettier-ignore
    const lib = twin.lib;
    expect(lib.readNote(same)).toMatchObject({ tags: ['mine'], rev: 1 });
    expect(lib.readNote(newer)).toMatchObject({ title: 'Renamed there', doc: doc('newer words') });
    expect(lib.versions(newer)).toMatchObject([{ title: 'Newer there', why: 'before the one from the Drive copy' }]);
    expect(lib.readNote(older).doc).toEqual(doc('my later words'));
    const [old] = lib.versions(older).filter((v) => v.why === 'from the Drive copy');
    expect(lib.readVersion(older, old!.at)).toEqual(doc('their earlier words'));
    expect(lib.readNote(binned)).toMatchObject({ doc: doc('binned, but written in there') });
    expect(lib.readNote(binned).trashedAt).not.toBeNull();
    expect(lib.readNote(mine).title).toBe('Only here');
    // By its name, though the ids differ; and one that was removed here does not come back.
    expect(lib.notebooks().map((b) => b.name)).toEqual(['Inbox', 'ethics']);
    expect(lib.readNote(only)).toMatchObject({ notebookId: lib.notebooks()[1]!.id, tags: ['new'] });
    expect(
      lib
        .tasks()
        .map((t) => t.text)
        .sort(),
    ).toEqual(['my task', 'their task']);
    expect(lib.tasks().some((t) => t.id === task)).toBe(true);
    expect((lib.setting('scratchPads') as { text: string }[]).map((p) => p.text)).toEqual(['here', 'there', 'a quick one']); // prettier-ignore
    expect(lib.setting('home')).toEqual({ order: [], hidden: ['x'] });
    // Every note, version and comment that was here is here.
    for (const table of ['versions', 'comments', 'legacy'])
      expect(all(lib)[table]).toEqual(expect.arrayContaining(before[table]!));
    expect(lib.noteIds()).toEqual(expect.arrayContaining((before.notes as { id: string }[]).map((n) => n.id)));
    expect(readdirSync(lib.backups).filter((n) => n.startsWith('before-bringing-back'))).toHaveLength(1);

    const after = all(lib);
    expect(cameIn(await bring(twin))).toBe(0);
    expect(all(lib)).toEqual(after);
    twin.close();
  });

  it('a text that is in the history here already is not kept twice', async () => {
    const id = kit.lib.createNote({ title: 'A', doc: doc('first') }).id;
    await kit.start();
    await kit.copy();
    const twin = kit.twin();
    twin.time += 20 * 60_000;
    save(twin.lib, id, { doc: doc('second') });
    expect(twin.lib.versions(id)).toHaveLength(1);
    const report = await bring(twin);
    expect(report.notes).toMatchObject({ same: 1, older: 0 });
    expect(twin.lib.versions(id)).toHaveLength(1);
    twin.close();
  });

  it('two different texts of the same moment: the one here stays, and none is lost', async () => {
    const id = kit.lib.createNote({ title: 'A', doc: doc('there') }).id;
    const at = kit.lib.readNote(id).updatedAt;
    other.lib.createNote({ id, title: 'A', doc: doc('here'), updatedAt: at });
    await kit.start();
    await kit.copy();
    for (let i = 0; i < 2; i += 1) {
      await bring();
      expect(other.lib.readNote(id).doc).toEqual(doc('here'));
      expect(other.lib.versions(id).map((v) => other.lib.readVersion(id, v.at))).toEqual([doc('there')]);
    }
  });

  it('the copy of the library is never put over notes, though it is there', async () => {
    full(kit.lib);
    await kit.lib.backupNow();
    await kit.start();
    await kit.copy();
    const mine = other.lib.createNote({ title: 'Mine', doc: doc('one line') }).id;
    const { look: seen, opened } = await look();
    expect(seen).toMatchObject({ history: 'used', day: null, fresh: false });
    expect(opened!.db).toBeNull();
    expect(existsSync(path.join(other.dir, 'BackWork'))).toBe(false);
    const report = await bring();
    expect(report).toMatchObject({ versions: 0, records: 0 });
    expect(other.lib.readNote(mine).doc).toEqual(doc('one line'));
    expect(other.lib.libraryId()).not.toBe(kit.lib.libraryId());
  });
});

describe('what cannot be read', () => {
  it('now, as while the computer is offline: it is counted, and comes the next time', async () => {
    const some = full(kit.lib);
    await kit.start();
    await kit.copy();
    there = filesIn(kit.root);
    const inCloud = (file: unknown) => /notes[\\/][0-7]|files[\\/][0-7]/.test(String(file).replace(kit.root, ''));
    const disk = shakyDisk((call, args) => {
      const from = call === 'write' ? (args[1] as { from?: string }).from : args[0];
      if (['text', 'write'].includes(call) && from && inCloud(from)) throw failing('EIO');
    });
    const first = await bring(other, { disk });
    expect(first.notes.unread).toBeGreaterThan(3);
    expect(first.files.unread).toBeGreaterThan(0);
    expect(first.notes.added + first.notes.unread).toBe(first.there.notes);
    expect(first.look.some((l) => l.why === 'missing')).toBe(true);
    const second = await bring();
    expect(second.notes.added).toBe(first.notes.unread);
    expect(second.files.added).toBe(first.files.unread);
    expect(unreadIn(second)).toBe(0);
    const less = ['versions', 'legacy'];
    expect(all(other.lib, less)).toEqual(all(kit.lib, less));
    expect(whole(other.lib)).toBe(true);
    expect(some.every((id) => other.lib.has(id))).toBe(true);
  });

  it('the list of notebooks, into a new library: nothing is written, and it can be tried again', async () => {
    full(kit.lib);
    await kit.start();
    await kit.copy();
    const disk = shakyDisk((call, [file]) => {
      if (call === 'text' && String(file).endsWith('places.json')) throw failing('EIO');
    });
    const { opened } = await look();
    const run = new BringBack(other.lib, opened!, { disk, history: true, stop: () => false, tell: () => undefined });
    expect(await run.run()).toBeNull();
    expect(other.lib.isNew()).toBe(true);
    expect(readdirSync(other.lib.backups)).toEqual([]);
    await bring();
    expect(all(other.lib, ['versions', 'legacy'])).toEqual(all(kit.lib, ['versions', 'legacy']));
  });

  it('the copy of the library not now: the notes come, and the older texts the next time', async () => {
    full(kit.lib);
    await kit.lib.backupNow();
    await kit.start();
    await kit.copy();
    const disk = shakyDisk((call, args) => {
      if (call === 'write' && String((args[1] as { from?: string }).from).endsWith('library-copy.db')) throw failing('EIO'); // prettier-ignore
    });
    const first = await bring(other, { disk });
    expect(first).toMatchObject({ history: 'unread', versions: 0 });
    expect(unreadIn(first)).toBe(1);
    const mine = other.lib.createNote({ title: 'Written meanwhile', doc: doc('mine') }).id;
    expect((await look()).look).toMatchObject({ fresh: false, history: 'offered' });
    const second = await bring();
    expect(second.history).toBe('taken');
    expect(second.versions).toBeGreaterThan(0);
    expect(all(other.lib).versions).toEqual(all(kit.lib).versions);
    expect(all(other.lib).legacy).toEqual(all(kit.lib).legacy);
    expect(other.lib.readNote(mine).doc).toEqual(doc('mine'));
    expect((await look()).look).toMatchObject({ history: 'used' });
  });

  it('never: damaged files are counted, all else comes, and the copy of the library fills in', async () => {
    const some = full(kit.lib);
    await kit.lib.backupNow();
    await kit.start();
    await kit.copy();
    const exact = (id: string) => `_aven/notes/${id}.json`;
    const change = (id: string, to: (note: Record<string, never>) => unknown) =>
      kit.write(exact(id), JSON.stringify(to(JSON.parse(kit.read(exact(id))) as Record<string, never>)));
    kit.write(exact(some[5]!), kit.read(exact(some[5]!)).slice(0, 99));
    change(some[6]!, (n) => ({ ...n, doc: { type: 'doc', content: [{ type: 'script' }] } }));
    change(some[7]!, (n) => ({ ...n, note: { ...(n.note as unknown as object), id: some[8] } }));
    const [file] = readdirSync(path.join(kit.root, '_aven', 'files')).filter((n) => n.endsWith('.png'));
    kit.write(`_aven/files/${file}`, 'cut');
    there = filesIn(kit.root);
    const report = await bring();
    expect(report).toMatchObject({ notes: { damaged: 3 }, files: { damaged: 1 }, history: 'taken' });
    expect(all(other.lib).notes).toEqual(all(kit.lib).notes);
    expect(all(other.lib).versions).toEqual(all(kit.lib).versions);
    expect(existsSync(other.lib.filePath(file!.split('.')[0]!, 'image/png'))).toBe(false);
    expect(report.look.filter((l) => l.why === 'missing').length).toBeGreaterThan(0);
  });

  it('a damaged copy of the library, or one of a later Aven, is not taken', async () => {
    kit.lib.createNote({ title: 'A', doc: doc('x') });
    await kit.lib.backupNow();
    await kit.start();
    await kit.copy();
    const file = path.join(kit.root, '_aven', 'library-copy.db');
    const db = new DatabaseSync(file);
    db.exec('PRAGMA journal_mode = DELETE; PRAGMA user_version = 999');
    db.close();
    expect((await look()).look).toMatchObject({ ok: true, history: 'later' });
    const bytes = readFileSync(file);
    writeFileSync(file, bytes.subarray(0, 9000));
    expect((await look()).look).toMatchObject({ ok: true, history: 'damaged' });
    expect(await bring()).toMatchObject({ history: 'damaged', notes: { added: 1 } });
  });

  it('a folder with no copy in it, the old Aven, a later Aven', async () => {
    const why = async (from: string) => {
      const { look: l } = await look(other, new RealDisk(), from);
      return l.ok ? 'ok' : l.why;
    };
    expect(await why(path.join(kit.parent, 'Aven Notes'))).toBe('old');
    expect(await why(kit.parent)).toBe('none');
    kit.lib.createNote({ title: 'A' });
    await kit.start();
    expect(await why(kit.parent)).toBe('empty');
    await kit.copy();
    for (const inside of ['', 'Inbox', '_aven']) expect(await why(path.join(kit.root, inside))).toBe('ok');
    const about = kit.read('_aven/about.json');
    kit.write('_aven/about.json', about.replace('"format":1', '"format":2'));
    expect(await why(kit.root)).toBe('later');
    renameSync(kit.root, path.join(kit.dir, 'x'));
    mkdirSync(kit.root);
    expect(await why(kit.root)).toBe('none');
    expect(other.lib.isNew()).toBe(true);
  });
});

describe('stopped, or cut off', () => {
  it('after any step: what came is whole, and the next time it goes on to the same library', async () => {
    full(kit.lib);
    await kit.lib.backupNow();
    await kit.start();
    await kit.copy();
    there = filesIn(kit.root);
    const right = all(kit.lib);
    for (const [n, how] of [
      [1, 'stop'],
      [2, 'stop'],
      [9, 'stop'],
      [30, 'stop'],
      [70, 'stop'],
      [3, 'kill'],
      [12, 'kill'],
      [40, 'kill'],
      [90, 'kill'],
    ] as const) {
      const to = new Kit();
      let steps = 0;
      const stop = () => {
        steps += 1;
        if (steps >= n && how === 'kill') throw Object.assign(new Error('killed'), { code: 'EBUSY' });
        return steps >= n;
      };
      const cut = await bring(to, { stop }).catch(() => null);
      if (how === 'stop') expect(cut).toMatchObject({ stopped: true });
      to.restart();
      for (const note of all(to.lib).notes as { id: string }[]) expect(right.notes).toContainEqual(note);
      const report = await bring(to);
      expect(report.stopped, `${how} ${n}`).toBe(false);
      expect(all(to.lib), `${how} ${n}`).toEqual(right);
      expect(whole(to.lib)).toBe(true);
      expect(readdirSync(path.join(to.lib.files, 'parts'))).toEqual([]);
      to.close();
    }
  }, 60_000);

  it('words typed while it goes on are not lost', async () => {
    const id = kit.lib.createNote({ title: 'A', doc: doc('x') }).id;
    await kit.lib.backupNow();
    const twin = kit.twin();
    kit.time += 1000;
    save(kit.lib, id, { doc: doc('newer there') });
    await kit.start();
    await kit.copy();
    // The window has the note open and saves on the text it began with.
    const { rev } = twin.lib.readNote(id);
    await bring(twin);
    expect(twin.lib.saveNote(id, { doc: doc('typed here') }, rev)).toMatchObject({ ok: false });
    expect(twin.lib.readNote(id).doc).toEqual(doc('newer there'));
    twin.close();
  });
});

it('a note of another shape: the pictures come before it, so that it never shows a gap', async () => {
  const file = kit.lib.addFile(PNG(5), { kind: 'picture', mime: 'image/png' }).id;
  kit.lib.createNote({ title: 'A', doc: doc(para('x', picture(file))) });
  await kit.start();
  await kit.copy();
  const order: string[] = [];
  const lib = other.lib;
  const backNote = lib.backNote.bind(lib);
  lib.backNote = (...args) => {
    order.push(existsSync(lib.fileOf(file)?.path ?? '') ? 'picture is here' : 'no picture');
    return backNote(...args);
  };
  await bring();
  expect(order).toEqual(['picture is here']);
  rmSync(lib.fileOf(file)!.path);
  // One that went missing here comes again.
  expect((await bring()).files.added).toBe(1);
  expect(whole(lib)).toBe(true);
});
