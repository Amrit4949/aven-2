/* Bringing back from the Drive copy when not all of it can be read, or when it is stopped or cut off. All in scratch, all
   made up. */

import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { BringBack, type BackOptions } from '../src/main/drive/back';
import { RealDisk, type Disk } from '../src/main/drive/disk';
import { unreadIn } from '../src/shared/back';
import * as backKit from './fixtures/backKit';
import { all, full, picture, PNG, save, whole } from './fixtures/backKit';
import { doc, failing, filesIn, Kit, para, shakyDisk } from './fixtures/copyKit';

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
    // Also those of notes that could not be read either.
    expect(second.files.added).toBeGreaterThanOrEqual(first.files.unread);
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

  it('the list of notebooks, into a library in use: they come with their names, and where they stand the next time', async () => {
    const space = kit.lib.saveSpace({ name: 'Prelims' }).id;
    const book = kit.lib.saveNotebook({ name: 'Polity', spaceId: space }).id;
    const id = kit.lib.createNote({ title: 'A', notebookId: book, doc: doc('x') }).id;
    kit.lib.addTask('read');
    await kit.start();
    await kit.copy();
    other.lib.createNote({ title: 'Mine', doc: doc('x') });
    const disk = shakyDisk((call, [file]) => {
      if (call === 'text' && String(file).endsWith('places.json')) throw failing('EIO');
    });
    const first = await bring(other, { disk });
    expect(first).toMatchObject({ places: 'unread', tasks: 0, notes: { added: 1 } });
    expect(unreadIn(first)).toBe(1);
    expect(other.lib.notebooks()).toMatchObject([{}, { id: book, name: 'Polity', spaceId: null }]);
    expect(await bring()).toMatchObject({ places: 'read', tasks: 1, spaces: 1, notebooks: 0 });
    expect(other.lib.notebooks()).toMatchObject([{}, { id: book, name: 'Polity', spaceId: space }]);
    expect(other.lib.readNote(id).notebookId).toBe(book);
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
