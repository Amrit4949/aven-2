/* The folder of the Drive copy: whose it is, when it is gone, the longest paths in it, and a file in it that another
   program holds. All in scratch, all made up. */

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RealDisk } from '../src/main/drive/disk';
import { makeFolder } from '../src/main/drive/folder';
import { doc, Kit, shakyDisk } from './fixtures/copyKit';

let kit: Kit;
beforeEach(() => {
  kit = new Kit();
});
afterEach(() => {
  expect(kit.oldFolderIsSame()).toBe(true);
  kit.close();
});
const save = (note: { id: string }, change: object) => kit.lib.saveNote(note.id, change, kit.lib.readNote(note.id).rev);
const md = () => kit.readable();

describe('on this computer', () => {
  it('the longest path there can be, in English and in Hindi, into the trash too', async () => {
    const parent = path.join(kit.dir, 'p'.repeat(Math.max(1, 118 - kit.dir.length)));
    mkdirSync(parent);
    const { how, root } = await makeFolder(kit.lib, new RealDisk(), parent, { computer: 'test', now: kit.now() });
    expect(how).toBe('new');
    const book = kit.lib.saveNotebook({ name: 'Indian Polity and Governance '.repeat(9) }).id;
    const notes = ['Consider the following statements ', 'राष्ट्रपति और मंत्रिपरिषद '].map((t) => kit.lib.createNote({ title: t.repeat(9), notebookId: book, doc: doc(t) })); // prettier-ignore
    const at = { ...kit, root } as unknown as Kit;
    expect(await Kit.prototype.copy.call(at)).toMatchObject({ doing: 'copied' });
    const paths = kit.lib.allCopied('md').map((r) => path.join(root, r.path));
    expect(paths).toHaveLength(2);
    for (const p of paths) {
      expect(p.length).toBeLessThan(230);
      expect(existsSync(p)).toBe(true);
    }
    kit.lib.trash(notes.map((n) => n.id));
    expect(await Kit.prototype.copy.call(at)).toMatchObject({ doing: 'copied' });
    expect(kit.lib.allCopied('md', 'old')).toEqual([]);
    expect(kit.failures).toEqual([]);
  });

  // Only Windows lets a program keep a file from all others.
  it.runIf(process.platform === 'win32')('a file held open by another program waits, and is not hurt', async () => {
    const a = kit.lib.createNote({ title: 'A', doc: doc('one') });
    const b = kit.lib.createNote({ title: 'B', doc: doc('one') });
    await kit.start();
    await kit.copy();
    for (const share of ['None', 'Read']) {
      const words = `held with ${share}`;
      save(a, { doc: doc(words) });
      save(b, { doc: doc(words) });
      const before = kit.read('Inbox/A.md');
      const file = path.join(kit.root, 'Inbox', 'A.md');
      const holder = spawn('powershell', ['-NoProfile', '-Command', `$f = [IO.File]::Open('${file}', 'Open', 'Read', '${share}'); 'held'; [Console]::In.ReadLine() | Out-Null; $f.Close()`]); // prettier-ignore
      await new Promise((done) => holder.stdout.once('data', done));
      expect(await kit.copy()).toMatchObject({ doing: 'held' });
      expect(kit.read('Inbox/B.md')).toContain(words);
      expect(kit.lib.outbox().map((r) => r.id)).toEqual([a.id]);
      const gone = new Promise((done) => holder.once('exit', done));
      holder.stdin.end('\n');
      await gone;
      expect(kit.read('Inbox/A.md')).toBe(before);
      expect(await kit.copy()).toMatchObject({ doing: 'copied' });
      expect(kit.read('Inbox/A.md')).toContain(words);
      expect([...kit.files().keys()].filter((p) => p.includes('.part'))).toEqual([]);
      expect(kit.trash()).toEqual([]);
    }
  });
});

describe('the folder', () => {
  const gone = () => path.join(kit.dir, 'taken out');

  it('is not there: nothing is written and nothing made; back again, all goes on', async () => {
    const a = kit.lib.createNote({ title: 'A', doc: doc('x') });
    await kit.start();
    await kit.copy();
    renameSync(kit.parent, gone());
    save(a, { doc: doc('y') });
    expect(await kit.copy()).toEqual({ doing: 'waiting', wrote: 0, missing: 0 });
    expect(existsSync(kit.parent)).toBe(false);
    mkdirSync(kit.parent);
    expect(await kit.copy()).toMatchObject({ doing: 'waiting' });
    expect(existsSync(kit.root)).toBe(false);
    rmSync(kit.parent, { recursive: true });
    renameSync(gone(), kit.parent);
    expect(await kit.copy()).toMatchObject({ doing: 'copied' });
    expect(kit.read('Inbox/A.md')).toContain('y');
  });

  it('goes in the middle of a round: it is never made anew in the wrong place', async () => {
    for (let i = 0; i < 4; i += 1) kit.lib.createNote({ title: `N${i}`, doc: doc('x') });
    await kit.start();
    let writes = 0;
    const disk = shakyDisk((call) => {
      writes += Number(call === 'write');
      if (writes === 5 && existsSync(kit.parent)) renameSync(kit.parent, gone());
    });
    expect(await kit.copy({ disk })).toMatchObject({ doing: 'waiting' });
    expect(existsSync(kit.parent)).toBe(false);
    renameSync(gone(), kit.parent);
    expect(await kit.copy()).toMatchObject({ doing: 'copied' });
    expect(md()).toHaveLength(4);
    expect([...kit.files().keys()].filter((p) => p.includes('.part'))).toEqual([]);
  });

  it('of another library, or with no word of whose it is: not one byte', async () => {
    kit.lib.createNote({ title: 'A', doc: doc('x') });
    await kit.start();
    const about = kit.read('_aven/about.json');
    for (const text of [about.replace(kit.lib.libraryId(), 'another'), '{', null]) {
      if (text === null) rmSync(path.join(kit.root, '_aven/about.json'));
      else kit.write('_aven/about.json', text);
      const before = kit.files();
      expect(await kit.copy()).toEqual({ doing: 'other', wrote: 0, missing: 0 });
      expect(kit.files()).toEqual(before);
    }
  });

  it('is made only where one asks for it, and never in the folder of the old Aven', async () => {
    const make = (parent: string) =>
      makeFolder(kit.lib, new RealDisk(), parent, { computer: 'test' }).then((m) => m.how);
    await expect(make(path.join(kit.dir, 'not there'))).rejects.toThrow('ENOENT');
    expect(await make(path.join(kit.parent, 'Aven Notes'))).toBe('old');
    expect(await make(path.join(kit.parent, 'Aven Notes', 'notes'))).toBe('old');
    expect(await make(path.join(kit.parent, 'x'.repeat(200)))).toBe('long');
    expect(await make(kit.parent)).toBe('new');
    expect(await make(kit.parent)).toBe('ours');
    const other = new Kit();
    expect((await makeFolder(other.lib, new RealDisk(), kit.parent, { computer: 'test' })).how).toBe('other');
    other.close();
  });
});
