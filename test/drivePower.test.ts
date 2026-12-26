/* The power goes while the Drive copy is written. What the library wrote down since its journal last lay on the disk is
   gone then, but the files in the folder are there. Afterwards Aven still knows them as its own: nothing is told as
   changed by someone else, nothing comes twice, and nothing is lost. All made up. */

import { copyFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { RealDisk } from '../src/main/drive/disk';
import { failing, doc, Kit, para, rowsOf, shakyDisk, Killed } from './fixtures/copyKit';

let kit: Kit;
beforeEach(() => {
  kit = new Kit();
});
afterEach(() => {
  expect(kit.oldFolderIsSame()).toBe(true);
  kit.close();
});
const change = (id: string, to: object) => kit.lib.saveNote(id, to, kit.lib.readNote(id).rev);

/** What of the library would be there after a power cut: the file and its journal as they lay on the disk last. */
class Power {
  private readonly safe = path.join(kit.dir, 'safe');
  private readonly live = path.join(kit.dir, 'Library', 'library.db');
  constructor() {
    mkdirSync(this.safe, { recursive: true });
    this.lies();
    const { lib } = kit;
    const real = lib.onDisk.bind(lib);
    lib.onDisk = async () => {
      await real();
      this.lies();
    };
  }
  private lies(): void {
    for (const end of ['', '-wal']) {
      rmSync(path.join(this.safe, `library.db${end}`), { force: true });
      if (existsSync(this.live + end)) copyFileSync(this.live + end, path.join(this.safe, `library.db${end}`));
    }
  }
  /** The power goes, and Aven is started again. */
  goes(): void {
    kit.restart(() => {
      for (const end of ['', '-wal', '-shm']) rmSync(this.live + end, { force: true });
      for (const end of ['', '-wal'])
        if (existsSync(path.join(this.safe, `library.db${end}`)))
          copyFileSync(path.join(this.safe, `library.db${end}`), this.live + end);
    });
  }
}

/** A disk on which the power goes right after the n-th file got its name; from then on nothing works. */
function cutAfter(n: number) {
  let count = 0;
  let dead = false;
  const disk = shakyDisk(async (call, args, real) => {
    if (dead) throw new Killed();
    if (call !== 'rename') return;
    count += 1;
    if (count !== n) return;
    dead = true;
    await real.rename(args[0] as string, args[1] as string);
    throw new Killed();
  });
  return { disk, count: () => count, stopped: () => dead };
}

async function library(): Promise<void> {
  const book = kit.lib.saveNotebook({ id: 'polity', name: 'Polity' }).id;
  const file = kit.lib.addFile(Uint8Array.of(1, 2, 3), { kind: 'picture', mime: 'image/png' }).id;
  const add = (id: string, title: string, ...content: Parameters<typeof doc>) =>
    kit.lib.createNote({ id, title, notebookId: book, doc: doc(...content) });
  add('a', 'राष्ट्रपति', para('first', { type: 'picture', attrs: { id: file } }), {
    type: 'drawing',
    attrs: { height: 300, ink: [] },
  });
  add('b', 'B', 'first');
  add('c', 'C', 'first');
  await kit.start();
}
const later: [string, () => Promise<void>][] = [
  ['a first copy', () => Promise.resolve()],
  [
    'a later one, with a new title, a note in the trash and a notebook of another name',
    async () => {
      await kit.copy();
      change('a', { doc: doc('second') });
      change('b', { title: 'Bill', doc: doc('second') });
      kit.lib.trash(['c']);
      kit.lib.createNote({ id: 'd', title: 'B', notebookId: 'polity', doc: doc('takes the name that went') });
      kit.lib.saveNotebook({ id: 'polity', name: 'Constitution' });
    },
  ],
];

describe('the power goes after any file', () => {
  // In two parts each, so that they do not take long one by one.
  for (const [name, prepare] of later)
    for (const part of [0, 1])
      it(`${name}, ${part + 1} of 2`, async () => {
        await library();
        await prepare();
        const whole = kit.twin();
        const { disk, count } = cutAfter(Infinity);
        await whole.copy({ disk });
        const renames = count();
        whole.close();
        expect(renames).toBeGreaterThan(8);
        const base = kit;
        for (let n = 1 + part; n <= renames; n += 2) {
          kit = base.twin();
          const power = new Power();
          await kit.copy(cutAfter(n));
          power.goes();
          const told = `after file ${n} of ${renames}`;
          // Then one goes on writing before the copy does, so no file there is what is to be written now.
          for (const id of kit.lib.noteIds()) change(id, { doc: doc('written after it') });
          kit.lib.saveSetting('folds', { a: { x: true } });
          const rows = rowsOf(kit.lib);
          kit.failures = [];
          expect(await kit.copy(), told).toMatchObject({ doing: 'copied' });
          expect(kit.lib.allCopied('theirs', 'going', 'old', 'old-folder'), told).toEqual([]);
          const live = kit.lib.list({}, 'title').notes;
          expect(kit.readable().sort(), told).toEqual(live.map((x) => `${kit.lib.notebooks()[1]!.name}/${x.title}.md`).sort()); // prettier-ignore
          for (const p of kit.readable()) expect(kit.read(p), told).toContain('written after it');
          // Only what a renamed or trashed note leaves behind is in the trash there, never a file of `_aven`.
          expect(
            kit.trash().filter((p) => !p.endsWith('.md') && !p.endsWith('.svg') && p !== 'Polity'),
            told,
          ).toEqual([]);
          expect(rowsOf(kit.lib), told).toBe(rows);
          expect(kit.failures, told).toEqual([]);
          kit.close();
        }
        kit = base;
      }, 60_000);
});

it('no file gets its name before the library has it on the disk that it is coming', async () => {
  await library();
  const seen: string[] = [];
  const { lib } = kit;
  const real = lib.onDisk.bind(lib);
  let safe = '';
  lib.onDisk = async () => {
    const coming = lib.allCopied('going').map((r) => r.path).join(); // prettier-ignore
    await real();
    safe = coming;
  };
  const disk = shakyDisk((call, [, to]) => {
    if (call === 'rename' && !String(to).includes('trash') && !String(to).replaceAll('\\', '/').endsWith(safe)) seen.push(String(to)); // prettier-ignore
  });
  await kit.copy({ disk });
  expect(safe).not.toBe('');
  expect(seen).toEqual([]);
});

describe('what a fault leaves behind', () => {
  it('half a file that nobody knows any more is put aside, and nobody is told of a stranger', async () => {
    await library();
    kit.write('Read me first.txt.part-aven', 'half of it');
    expect(await kit.copy()).toMatchObject({ doing: 'copied' });
    expect(kit.trash()).toEqual(['Read me first.txt.part-aven']);
    expect(kit.lib.allCopied('theirs')).toEqual([]);
    expect(kit.read('Read me first.txt')).toContain('This folder is a copy');
  });

  it('a file that fails while it is written leaves nothing', async () => {
    const real = new RealDisk();
    const file = path.join(kit.dir, 'x');
    await expect(real.write(file, { from: path.join(kit.dir, 'not there') })).rejects.toThrow('ENOENT');
    expect(existsSync(file)).toBe(false);
    // One that lay there already is someone's, and stays.
    kit.write('../x', 'theirs');
    await expect(real.write(path.join(kit.parent, 'x'), Uint8Array.of(1))).rejects.toThrow('EEXIST');
    expect(existsSync(path.join(kit.parent, 'x'))).toBe(true);
  });

  it('the word of whose folder it is follows again, but not over one that was changed', async () => {
    await library();
    await kit.copy();
    const about = () => JSON.parse(kit.read('_aven/about.json')) as { writtenAt: string };
    // What was written down of it last is lost.
    kit.lib.db.exec("UPDATE copied SET hash = 'before' WHERE id = 'about'");
    const { writtenAt } = about();
    change('a', { doc: doc('more') });
    await kit.copy();
    expect(Date.parse(about().writtenAt)).toBeGreaterThan(Date.parse(writtenAt));
    const theirs = kit.read('_aven/about.json').replace('"format"', '"note":"mine","format"');
    kit.write('_aven/about.json', theirs);
    change('a', { doc: doc('and more') });
    await kit.copy();
    expect(kit.read('_aven/about.json')).toBe(theirs);
  });

  it('a journal that cannot be reached keeps the file waiting, and it comes the next time', async () => {
    await library();
    const real = kit.lib.onDisk.bind(kit.lib);
    kit.lib.onDisk = () => Promise.reject(failing('EPERM'));
    expect(await kit.copy()).toMatchObject({ doing: 'held', wrote: 0 });
    expect(kit.readable()).toEqual([]);
    kit.lib.onDisk = real;
    expect(await kit.copy()).toMatchObject({ doing: 'copied' });
    expect(kit.readable()).toHaveLength(3);
  });
});
