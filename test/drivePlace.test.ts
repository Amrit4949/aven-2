/* Choosing the folder of the Drive copy: which are refused, what is offered in their place, and that nothing is made
   or written before a choice. All in scratch, all made up; no real Drive and no real profile is looked for. */

import { existsSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RealDisk } from '../src/main/drive/disk';
import { DriveDoor, type DoorNeeds } from '../src/main/drive/door';
import { Drive } from '../src/main/drive/drive';
import { driveRoots, findDrive, inDrive, refused, type KeepOut } from '../src/main/drive/place';
import { Library } from '../src/main/library/library';
import { migrate } from '../src/main/library/schema';
import { doc, filesIn, Kit } from './fixtures/copyKit';

let kit: Kit;
let drive: Drive | null = null;
let keepOut: KeepOut;
const disk = new RealDisk();
beforeEach(() => {
  kit = new Kit();
  keepOut = { own: [path.join(kit.dir, 'Aven 2')], data: [path.join(kit.dir, 'Aven')] };
});
afterEach(async () => {
  drive?.stop();
  drive = null;
  await new Promise((done) => {
    setTimeout(done, 20);
  });
  expect(kit.oldFolderIsSame()).toBe(true);
  kit.close();
});
const make = (...parts: string[]) => {
  const folder = path.join(kit.dir, ...parts);
  mkdirSync(folder, { recursive: true });
  return folder;
};
const why = (folder: string) => refused(disk, folder, keepOut);

/** The door, with a system dialog that answers these one after another. */
function door(answers: (string | null)[] = [], more: Partial<DoorNeeds> = {}) {
  const asked: (string | null)[] = [];
  drive = new Drive(
    () => kit.lib,
    (e) => kit.failures.push(e),
    { quiet: 60_000, waits: [], rest: 0 },
  );
  const made = new DriveDoor({
    library: () => kit.lib,
    drive,
    keepOut: () => keepOut,
    roots: () => [kit.dir],
    ask: (_title, at) => {
      asked.push(at);
      return Promise.resolve(answers.shift() ?? null);
    },
    show: () => Promise.resolve(),
    computer: 'test',
    ...more,
  });
  return { door: made, asked };
}

describe('refused', () => {
  it('the folder of the old Aven, by its name, and all that is in it', async () => {
    expect(await why(path.join(kit.parent, 'Aven Notes'))).toBe('old');
    expect(await why(path.join(kit.parent, 'Aven Notes', 'notes'))).toBe('old');
    for (const name of ['AVEN NOTES', 'Aven Notes (1)', 'aven notes(2)']) expect(await why(make('d', name, 'x'))).toBe('old'); // prettier-ignore
    for (const name of ['Aven Notes and more', 'My Aven Notes']) expect(await why(make('d', name))).toBeNull();
  });

  it('and by what it holds, whatever it is called', async () => {
    for (const sign of ['manifest.json', 'sync-manifest.json', 'aven-structure.json']) {
      const folder = make('renamed', sign.slice(0, 4));
      writeFileSync(path.join(folder, sign), '{}');
      expect(await why(folder)).toBeNull(); // many programs have a file of that name
      mkdirSync(path.join(folder, 'notes', 'deep'), { recursive: true });
      for (const inside of ['', 'notes', 'notes/deep']) expect(await why(path.join(folder, inside))).toBe('old');
    }
    const bare = make('renamed', 'bare');
    mkdirSync(path.join(bare, 'notes'));
    writeFileSync(path.join(bare, 'notes', 'shopping.md'), 'x');
    expect(await why(bare)).toBeNull();
    writeFileSync(path.join(bare, 'notes', 'Money Bill--1a2b3c4d.md'), 'x');
    expect(await why(bare)).toBe('old');
  });

  it('a copy itself and all in it, also one with another name', async () => {
    await kit.start();
    kit.lib.createNote({ title: 'A', doc: doc('x') });
    await kit.copy();
    for (const inside of ['', 'Inbox', '_aven', '_aven/notes']) expect(await why(path.join(kit.root, inside))).toBe('inside'); // prettier-ignore
    const other = make('stick', 'Copy of notes', 'Inbox');
    mkdirSync(path.join(other, '..', '_aven'));
    writeFileSync(path.join(other, '..', '_aven', 'about.json'), '{}');
    expect(await why(other)).toBe('inside');
  });

  it("Aven's own folder and that of the old Aven's library", async () => {
    expect(await why(make('Aven 2', 'Library', 'files'))).toBe('own');
    expect(await why(make('Aven 2'))).toBe('own');
    expect(await why(make('Aven', 'IndexedDB'))).toBe('data');
    expect(await why(kit.dir)).toBeNull();
  });

  // On Windows a link needs rights that a person seldom has.
  it.runIf(process.platform !== 'win32')('by its true place, when a link leads there', async () => {
    const link = path.join(kit.dir, 'a link');
    symlinkSync(path.join(kit.parent, 'Aven Notes', 'notes'), link);
    expect(await why(link)).toBe('old');
  });
});

describe('a folder "Aven Library" that is there already', () => {
  it('is not used when it is the old folder under a new name: not one byte is made in it', async () => {
    const root = make('My Drive 2', 'Aven Library');
    mkdirSync(path.join(root, 'notes'));
    writeFileSync(path.join(root, 'manifest.json'), '{"notes":[]}');
    writeFileSync(path.join(root, 'notes', 'Money Bill--1a2b3c4d.md'), 'old words');
    const before = filesIn(root);
    const { door: d } = door([path.dirname(root)]);
    expect(await d.choose('ask')).toMatchObject({ how: 'old' });
    expect(filesIn(root)).toEqual(before);
    expect(existsSync(path.join(root, '_aven'))).toBe(false);
    expect(d.state().doing).toBe('off');
  });
  it.runIf(process.platform !== 'win32')('nor when it is a link that leads into the old folder', async () => {
    const parent = make('My Drive 3');
    symlinkSync(path.join(kit.parent, 'Aven Notes', 'notes'), path.join(parent, 'Aven Library'));
    const { door: d } = door([parent]);
    expect(await d.choose('ask')).toMatchObject({ how: 'old' });
  });
});

describe('finding Google Drive', () => {
  it('a drive that hangs is asked once: looking again and again holds no more threads', async () => {
    const asked = vi.spyOn(RealDisk.prototype, 'facts');
    const { door: d } = door();
    for (let i = 0; i < 5; i += 1) await d.find();
    // One disk for all of them, and a disk begins nothing new while something hangs (`drive.test.ts`).
    expect(new Set(asked.mock.contexts).size).toBe(1);
    asked.mockRestore();
  });
  it('only looks', async () => {
    const before = filesIn(kit.dir);
    expect(await findDrive(disk, [path.join(kit.dir, 'none'), kit.dir])).toBe(kit.parent);
    expect(await findDrive(disk, [path.join(kit.dir, 'none')])).toBeNull();
    const { door: d } = door();
    expect(await d.find()).toBe(kit.parent);
    expect(filesIn(kit.dir)).toEqual(before);
    expect(kit.lib.setting('drive')).toBeUndefined();
    expect(d.state()).toMatchObject({ doing: 'off', folder: null });
  });
  it('looks at every letter of Windows but the first three', () => {
    const roots = driveRoots('C:\\Users\\x', true);
    expect(roots[0]).toBe('G:\\');
    expect(roots).toHaveLength(24);
    expect(roots.some((r) => /^[ABC]:\\$/.test(r))).toBe(false);
    expect(driveRoots('/home/x', false)).toEqual(['/home/x']);
  });
  it('knows whether a folder goes to the internet', async () => {
    expect(await inDrive(disk, make('My Drive', 'UPSC'), null)).toBe(true);
    expect(await inDrive(disk, make('मेरी ड्राइव', 'x'), path.join(kit.dir, 'मेरी ड्राइव'))).toBe(true);
    expect(await inDrive(disk, make('stick'), kit.parent)).toBe(false);
  });
});

describe('choosing', () => {
  it('off until it is switched on, also in a library made by the version before', async () => {
    const folder = make('older');
    const db = new DatabaseSync(path.join(folder, 'library.db'));
    migrate(db, undefined, 5);
    db.close();
    const lib = new Library(folder);
    const old = new Drive(
      () => lib,
      (e) => kit.failures.push(e),
      { quiet: 0 },
    );
    await old.now();
    expect(old.state()).toMatchObject({ doing: 'off', folder: null, notes: 0 });
    old.stop();
    lib.close();
    expect(kit.failures).toEqual([]);
  });

  it('opens the dialog at Google Drive; cancelled, nothing is there and nothing is on', async () => {
    const before = filesIn(kit.dir);
    const { door: d, asked } = door([null]);
    expect(await d.choose('ask')).toEqual({ how: 'cancelled' });
    expect(asked).toEqual([kit.parent]);
    expect(filesIn(kit.parent)).toEqual(new Map([...before].filter(([p]) => p.startsWith('My Drive/')).map(([p, h]) => [p.slice(9), h]))); // prettier-ignore
    expect(d.state().doing).toBe('off');
  });

  it('the old folder is refused, and the one above it is offered and works', async () => {
    const { door: d } = door([path.join(kit.parent, 'Aven Notes', 'notes')]);
    expect(await d.choose('ask')).toEqual({ how: 'old', above: kit.parent });
    expect(d.state().doing).toBe('off');
    expect(filesIn(kit.root).size).toBe(0);
    expect(await d.choose('above')).toEqual({ how: 'on', inDrive: true });
    expect(d.state().folder).toBe(kit.root);
    await drive!.now();
    expect(filesIn(kit.root).size).toBeGreaterThan(0);
  });

  it('a stick is fine, and it is said that it stays here', async () => {
    const { door: d } = door([make('stick')]);
    expect(await d.choose('ask')).toEqual({ how: 'on', inDrive: false });
    expect(d.state()).toMatchObject({ folder: path.join(kit.dir, 'stick', 'Aven Library'), inDrive: false });
  });

  it('"Aven Library" itself is refused, and the folder it lies in goes on with it', async () => {
    await kit.start();
    const { door: d } = door([kit.root]);
    expect(await d.choose('ask')).toEqual({ how: 'inside', above: kit.parent });
    expect(await d.choose('above')).toMatchObject({ how: 'on' });
  });

  it('the library of another computer is not touched', async () => {
    const other = new Kit();
    other.lib.createNote({ title: 'Theirs', doc: doc('x') });
    await other.start();
    await other.copy();
    const before = filesIn(other.root);
    const { door: d } = door([other.parent]);
    expect(await d.choose('ask')).toEqual({ how: 'other', computer: 'test' });
    expect(d.library).toBe(other.root);
    expect(d.state()).toMatchObject({ doing: 'off', folder: null });
    expect(await d.choose('sure')).toMatchObject({ how: 'other' });
    expect(filesIn(other.root)).toEqual(before);
    other.close();
  });

  it('notes with no word of whose they are are not written over', async () => {
    mkdirSync(path.join(kit.root, '_aven', 'notes'), { recursive: true });
    writeFileSync(path.join(kit.root, '_aven', 'notes', 'x.json'), 'x');
    const { door: d } = door([kit.parent]);
    expect(await d.choose('ask')).toEqual({ how: 'other', computer: null });
    expect([...filesIn(kit.root).keys()]).toEqual(['_aven/notes/x.json']);
  });

  it('its own copy, written last by another computer, only when one is sure', async () => {
    await kit.start();
    await kit.copy();
    const before = filesIn(kit.root);
    const { door: d } = door([kit.parent], { computer: 'the new one' });
    expect(await d.choose('ask')).toEqual({ how: 'moved', computer: 'test' });
    expect(d.state().doing).toBe('off');
    expect(filesIn(kit.root)).toEqual(before);
    expect(await d.choose('sure')).toMatchObject({ how: 'on' });
  });

  it('off and on again: the same folder, and nothing is written twice', async () => {
    kit.lib.createNote({ title: 'A', doc: doc('x') });
    const { door: d } = door([kit.parent]);
    await d.choose('ask');
    await drive!.now();
    const before = filesIn(kit.root);
    await d.turn(false);
    expect(d.state()).toMatchObject({ doing: 'off', folder: kit.root });
    kit.lib.createNote({ title: 'B', doc: doc('y') });
    await drive!.now();
    expect(filesIn(kit.root)).toEqual(before);
    expect(await d.turn(true)).toMatchObject({ how: 'on' });
    await drive!.now();
    expect(kit.readable().sort()).toEqual(['Inbox/A.md', 'Inbox/B.md']);
    expect(kit.trash()).toEqual([]);
  });

  it('a place that cannot be written to is told, and the copy stays off', async () => {
    const { door: d } = door([path.join(kit.dir, 'not there')]);
    expect(await d.choose('ask')).toEqual({ how: 'wrong', why: 'missing' });
    expect(d.state().doing).toBe('off');
  });

  it('a file that only says "Aven Library" cannot be opened as the copy', async () => {
    const shown: string[] = [];
    const { door: d } = door([kit.parent], { show: (f) => Promise.resolve(void shown.push(f)) });
    kit.lib.saveSetting('drive', { on: true, folder: path.join(kit.dir, 'evil.exe') });
    await expect(d.open()).rejects.toThrow('missing');
    await d.choose('ask');
    await d.open();
    expect(shown).toEqual([kit.root]);
  });
});
