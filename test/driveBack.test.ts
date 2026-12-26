/* Bringing back from the Drive copy: there and back gives the same library, a second time adds nothing, and nothing
   that is here is lost. All in scratch, all made up. */

import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type BackOptions } from '../src/main/drive/back';
import { type Disk } from '../src/main/drive/disk';
import { copyIsSound } from '../src/main/library/safety';
import { cameIn, unreadIn } from '../src/shared/back';
import * as backKit from './fixtures/backKit';
import { all, full, save, whole } from './fixtures/backKit';
import { doc, filesIn, Kit } from './fixtures/copyKit';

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
const look = (to = other, disk?: Disk, from = kit.parent) => backKit.look(to, from, disk);
const bring = (to = other, on: Partial<BackOptions> = {}) => backKit.bring(to, kit.parent, on);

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

  it('an older copy of the library with newer notes beside it: every note has its newest words in itself', async () => {
    const ids = [...new Set([...full(kit.lib), ...kit.lib.noteIds()])];
    await kit.lib.backupNow();
    // After it every single note is changed, and in every way.
    const old = new Map(ids.map((id) => [id, kit.lib.readNote(id)]));
    const book = kit.lib.saveNotebook({ name: 'Made after it' }).id;
    for (const [i, id] of ids.entries()) {
      if (old.get(id)!.trashedAt !== null) kit.lib.restore([id]);
      save(kit.lib, id, { doc: doc(`the newest words ${i}`, 'नए शब्द'), title: `New title ${i}` });
      if (i % 3 === 0) kit.lib.move([id], book);
      if (i % 4 === 0) kit.lib.pin([id], i % 8 === 0);
      for (const tag of old.get(id)!.tags) if (i % 2) kit.lib.removeTag(id, tag);
      if (i % 5 === 0) kit.lib.trash([id]);
    }
    await kit.start();
    // The safety copy of that day goes along, as it does in the days after it.
    await kit.copy();
    there = filesIn(kit.root);
    const { opened } = await look();
    const db = new DatabaseSync(opened!.db!, { readOnly: true });
    expect(db.prepare("SELECT count(*) AS n FROM notes WHERE title LIKE 'New title %'").get()).toEqual({ n: 0 });
    db.close();
    const report = await bring();
    expect(report).toMatchObject({ history: 'taken', look: [], notes: { checked: ids.length, damaged: 0 } });
    expect(all(other.lib, ['versions'])).toEqual(all(kit.lib, ['versions']));
    for (const [i, id] of ids.entries()) {
      expect(other.lib.readNote(id)).toMatchObject({ title: `New title ${i}`, doc: doc(`the newest words ${i}`, 'नए शब्द') }); // prettier-ignore
      // And the words of that day are in its history.
      const texts = other.lib.versions(id).map((v) => `${v.title} ${JSON.stringify(other.lib.readVersion(id, v.at))}`);
      expect(texts).toContain(`${old.get(id)!.title} ${JSON.stringify(old.get(id)!.doc)}`);
    }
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

it('an older library meets its own copy: the copy waits, bringing back takes the newer notes, and then it goes on', async () => {
  const id = kit.lib.createNote({ title: 'A', doc: doc('older') }).id;
  const twin = kit.twin();
  kit.time += 1000;
  save(kit.lib, id, { doc: doc('newer') });
  kit.lib.createNote({ title: 'B', doc: doc('only there') });
  await kit.start();
  await kit.copy();
  const at = Object.assign(Object.create(twin) as Kit, { root: kit.root, parent: kit.parent });
  twin.time = kit.time + 5000;
  twin.lib.saveSetting('libraryId', kit.lib.libraryId());
  expect(await Kit.prototype.start.call(at)).toBe('ours');
  expect(await Kit.prototype.copy.call(at)).toMatchObject({ doing: 'newer', wrote: 0 });
  expect((await bring(twin)).notes).toMatchObject({ added: 1, newer: 1 });
  expect(await Kit.prototype.copy.call(at)).toMatchObject({ doing: 'copied' });
  expect(kit.readable().sort()).toEqual(['Inbox/A.md', 'Inbox/B.md']);
  expect(kit.read('Inbox/A.md')).toContain('newer');
  expect(twin.lib.allCopied('theirs', 'again', 'before')).toEqual([]);
  twin.close();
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

  it('nor when it was packed by another version of the packing', async () => {
    const id = kit.lib.createNote({ title: 'A', doc: doc('first '.repeat(400)) }).id;
    await kit.start();
    await kit.copy();
    const twin = kit.twin();
    twin.time += 20 * 60_000;
    save(twin.lib, id, { doc: doc('second') });
    const row = twin.lib.db.prepare('SELECT doc FROM versions WHERE noteId = ?').get(id) as { doc: Uint8Array };
    const other = deflateRawSync(inflateRawSync(row.doc), { level: 1 });
    expect(Buffer.compare(other, Buffer.from(row.doc))).not.toBe(0);
    twin.lib.db.prepare('UPDATE versions SET doc = ? WHERE noteId = ?').run(other, id);
    expect((await bring(twin)).notes).toMatchObject({ same: 1, older: 0 });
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
