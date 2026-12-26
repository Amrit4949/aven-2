/* A folder this library wrote to before and does not know any more: another one was used in between, or the library was
   brought back on a new computer. And "Write everything again". All in scratch, all made up. */

import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RealDisk } from '../src/main/drive/disk';
import { makeFolder } from '../src/main/drive/folder';
import { doc, failing, filesIn, Kit, shakyDisk } from './fixtures/copyKit';
import { fill } from './fixtures/study';

let kit: Kit;
beforeEach(() => {
  kit = new Kit();
});
afterEach(() => {
  expect(kit.oldFolderIsSame()).toBe(true);
  kit.close();
});
const save = (note: { id: string }, change: object) => kit.lib.saveNote(note.id, change, kit.lib.readNote(note.id).rev);
/** Another folder is chosen, and then the first one again. */
const away = async () => {
  const stick = path.join(kit.dir, 'stick');
  mkdirSync(stick, { recursive: true });
  const taken = (folder: string) => kit.lib.saveSetting('drive', { on: true, folder });
  await makeFolder(kit.lib, new RealDisk(), stick, { computer: 'test', taken });
  return async () => {
    const made = await makeFolder(kit.lib, new RealDisk(), kit.parent, { computer: 'test', taken });
    expect(made.how).toBe('ours');
  };
};
const markers = () => kit.lib.allCopied('again', 'before', 'old', 'going');

describe('back in a folder that was used before', () => {
  it('nothing changed meanwhile: nothing is written but the word of when, nothing moved', async () => {
    fill(kit.lib);
    await kit.start();
    await kit.copy();
    const before = kit.files();
    const back = await away();
    await back();
    expect(await kit.copy()).toMatchObject({ doing: 'copied', wrote: 0 });
    expect(kit.files()).toEqual(before);
    expect(kit.trash()).toEqual([]);
    expect(markers()).toEqual([]);
    expect((await kit.copy()).wrote).toBe(0);
  });

  it('changed, renamed, moved, put into the trash meanwhile: one file for each note, the old ones in the trash there, and nobody is blamed', async () => {
    const book = kit.lib.saveNotebook({ name: 'Polity' }).id;
    const [a, b, c, d] = ['A', 'B', 'C', 'D'].map((title) => kit.lib.createNote({ title, notebookId: book, doc: doc(title) })); // prettier-ignore
    const twin = kit.lib.createNote({ title: 'A', notebookId: book, doc: doc('a second A') });
    await kit.start();
    await kit.copy();
    kit.write('Polity/Mine.md', '# A list\n\nnot one of Aven');
    const back = await away();
    save(a!, { doc: doc('new words') });
    save(b!, { title: 'A name of its own' });
    kit.lib.move([c!.id], 'inbox');
    kit.lib.trash([d!.id]);
    await back();
    expect(await kit.copy()).toMatchObject({ doing: 'copied' });
    expect(kit.failures).toEqual([]);
    expect(kit.readable().sort()).toEqual(['Inbox/C.md', 'Polity/A (2).md', 'Polity/A name of its own.md', 'Polity/A.md', 'Polity/Mine.md']); // prettier-ignore
    const both = kit.read('Polity/A.md') + kit.read('Polity/A (2).md');
    expect(both).toContain('new words');
    expect(both).toContain('a second A');
    expect(kit.lib.allCopied('theirs')).toEqual([]);
    expect(kit.trash()).toEqual(expect.arrayContaining(['B.md', 'C.md', 'D.md', `${a!.id}.json`]));
    expect(markers()).toEqual([]);
    expect(kit.lib.has(twin.id)).toBe(true);
    expect((await kit.copy()).wrote).toBe(0);
  });

  it('one from before that cannot be read now is not moved: it waits', async () => {
    const a = kit.lib.createNote({ title: 'A', doc: doc('x') });
    await kit.start();
    await kit.copy();
    const back = await away();
    save(a, { title: 'B' });
    await back();
    const disk = shakyDisk((call, [file]) => {
      if (call === 'hash' && String(file).endsWith('A.md')) throw failing('EIO');
    });
    expect(await kit.copy({ disk })).toMatchObject({ doing: 'held' });
    expect(kit.readable().sort()).toEqual(['Inbox/A.md', 'Inbox/B.md']);
    expect(await kit.copy()).toMatchObject({ doing: 'copied' });
    expect(kit.readable()).toEqual(['Inbox/B.md']);
    expect(kit.trash()).toContain('A.md');
    expect(markers()).toEqual([]);
  });

  it('a note there that is newer than here, or not here at all, is never written over', async () => {
    const a = kit.lib.createNote({ title: 'A', doc: doc('older') });
    await kit.start();
    await kit.copy();
    // An older library stands here now, as after a safety copy took its place.
    const older = kit.twin();
    save(a, { doc: doc('newer') });
    await kit.copy();
    const newer = kit.read(`_aven/notes/${a.id}.json`);
    rmSync(older.root, { recursive: true });
    const made = () => makeFolder(older.lib, new RealDisk(), kit.parent, { computer: 'test' });
    older.lib.saveSetting('drive', null);
    expect((await made()).how).toBe('ours');
    const at = Object.assign(Object.create(older) as Kit, { root: kit.root });
    const copy = () => Kit.prototype.copy.call(at);
    expect(await copy()).toMatchObject({ doing: 'newer' });
    expect(kit.read(`_aven/notes/${a.id}.json`)).toBe(newer);
    expect(kit.read('Inbox/A.md')).toContain('newer');

    const b = kit.lib.createNote({ title: 'B', doc: doc('only there') });
    await kit.copy();
    expect((await made()).how).toBe('ours');
    const before = filesIn(kit.root);
    expect(await copy()).toEqual({ doing: 'newer', wrote: 0, missing: 0 });
    expect(filesIn(kit.root)).toEqual(before);
    expect(kit.read(`_aven/notes/${b.id}.json`)).toContain('only there');
    older.close();
  });

  it('a file that cannot be read now ends it before anything is written; the next time it goes on', async () => {
    for (const title of ['A', 'B']) kit.lib.createNote({ title, doc: doc(title) });
    await kit.start();
    await kit.copy();
    const back = await away();
    save(kit.lib.list({ query: 'A' }).notes[0]!, { doc: doc('A new') });
    await back();
    const before = filesIn(kit.root);
    const cloud = shakyDisk((call, [file]) => {
      if (call === 'text' && String(file).endsWith('B.md')) throw failing('EIO');
    });
    expect(await kit.copy({ disk: cloud })).toMatchObject({ doing: 'held', wrote: 0 });
    expect(filesIn(kit.root)).toEqual(before);
    expect(await kit.copy()).toMatchObject({ doing: 'copied' });
    expect(kit.readable()).toEqual(['Inbox/A.md', 'Inbox/B.md']);
    expect(markers()).toEqual([]);
  });
});

describe('write everything again', () => {
  it('writes only what differs, and keeps what someone else had made of it', async () => {
    fill(kit.lib);
    const file = kit.lib.addFile(Uint8Array.of(1, 2, 3), { kind: 'picture', mime: 'image/png' }).id;
    await kit.start();
    await kit.copy();
    const whole = kit.files();
    const [one, two] = kit.readable();
    kit.write(one!, 'changed by someone');
    rmSync(path.join(kit.root, two!));
    kit.write(`_aven/files/${file}.png`, 'not a picture any more');
    // By itself nothing is looked at.
    expect((await kit.copy()).wrote).toBe(0);
    kit.lib.copyAgain();
    expect(await kit.copy()).toMatchObject({ doing: 'copied', wrote: 4 }); // and about.json
    expect(kit.files()).toEqual(whole);
    expect(kit.lib.allCopied('theirs').map((r) => r.path).sort()).toEqual([one!, `_aven/files/${file}.png`].sort()); // prettier-ignore
    kit.lib.theirsSeen();
    expect(kit.lib.allCopied('theirs')).toEqual([]);
    expect(kit.trash()).toHaveLength(2);
    expect(markers()).toEqual([]);
    kit.lib.copyAgain();
    expect((await kit.copy()).wrote).toBe(0);
  });

  it('broken off, it begins again', async () => {
    for (const title of ['A', 'B', 'C']) kit.lib.createNote({ title, doc: doc(title) });
    await kit.start();
    await kit.copy();
    kit.write('Inbox/C.md', 'x');
    kit.lib.copyAgain();
    let n = 0;
    await kit.copy({ stopped: () => (n += 1) > 6 });
    expect(markers()).toHaveLength(1);
    expect(await kit.copy()).toMatchObject({ doing: 'copied' });
    expect(kit.read('Inbox/C.md')).toContain('# C');
    expect(markers()).toEqual([]);
  });

  it('while one file cannot be read, the others are not read again in every round', async () => {
    for (const title of ['A', 'B', 'C']) kit.lib.createNote({ title, doc: doc(title) });
    for (const n of [1, 2]) kit.lib.addFile(Uint8Array.of(n), { kind: 'picture', mime: 'image/png' });
    await kit.start();
    await kit.copy();
    kit.lib.copyAgain();
    const read: string[] = [];
    const cloud = shakyDisk((call, [file]) => {
      if (call !== 'hash' || !String(file).startsWith(kit.root)) return;
      read.push(path.basename(String(file)));
      if (String(file).endsWith('B.md')) throw failing('EIO');
    });
    expect(await kit.copy({ disk: cloud })).toMatchObject({ doing: 'held' });
    expect(read.length).toBeGreaterThan(8);
    read.length = 0;
    expect(await kit.copy({ disk: cloud })).toMatchObject({ doing: 'held' });
    expect(new Set(read)).toEqual(new Set(['B.md']));
    // Asked for once more, all of it is compared once more.
    kit.lib.copyAgain();
    read.length = 0;
    await kit.copy({ disk: cloud });
    expect(read.length).toBeGreaterThan(8);
    expect(await kit.copy()).toMatchObject({ doing: 'copied' });
    expect(markers()).toEqual([]);
  });

  it('the rows of files that stand in no note are in the copy too', async () => {
    const { id } = kit.lib.addFile(Uint8Array.of(9), { kind: 'document', name: 'Syllabus.pdf', mime: 'application/pdf' }); // prettier-ignore
    await kit.start();
    await kit.copy();
    const { files } = JSON.parse(kit.read('_aven/files.json')) as { files: { id: string; name: string }[] };
    expect(files).toMatchObject([{ id, name: 'Syllabus.pdf' }]);
  });
});
