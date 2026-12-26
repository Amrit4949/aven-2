/* The library is damaged and mended from a safety copy that is older than the Drive copy. What it knows of the folder is
   from that day too. The newer notes there are not put away, no file is taken for someone else's, and bringing back
   gives the newer words. All made up. */

import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { BringBack } from '../src/main/drive/back';
import { Copy } from '../src/main/drive/copy';
import { RealDisk } from '../src/main/drive/disk';
import { openCopyOf } from '../src/main/drive/look';
import { Keeper } from '../src/main/keeper/keeper';
import { doc, Kit } from './fixtures/copyKit';

let kit: Kit;
let keeper: Keeper;
beforeEach(() => {
  kit = new Kit();
});
afterEach(() => {
  expect(kit.oldFolderIsSame()).toBe(true);
  kit.close();
});
const round = () =>
  new Copy(keeper.use(), kit.root, {
    disk: new RealDisk(),
    stopped: () => false,
    rest: () => Promise.resolve(),
    waits: [1],
    now: kit.now,
    computer: 'test',
    begun: () => undefined,
    failed: (e) => kit.failures.push(e),
  }).round();

/** A library with a safety copy, changed and copied after it, and then damaged from end to end. */
async function damaged(): Promise<{ id: string; after: string }> {
  const id = kit.lib.createNote({ title: 'Money Bill', doc: doc('as it was that day') }).id;
  kit.lib.createNote({ title: 'Untouched', doc: doc('x') });
  await kit.start();
  kit.lib.saveSetting('drive', { on: true, folder: kit.root });
  await kit.copy();
  await kit.lib.backupNow();
  kit.lib.saveNote(id, { doc: doc('the newer words') }, 1);
  const after = kit.lib.createNote({ title: 'Made after it', doc: doc('new') }).id;
  await kit.copy();
  kit.lib.close();
  const db = path.join(kit.dir, 'Library', 'library.db');
  writeFileSync(db, 'nothing of it can be read any more '.repeat(900));
  mkdirSync(path.join(kit.dir, 'aside'));
  for (const end of ['-wal', '-shm']) renameIfThere(db + end, path.join(kit.dir, 'aside', `x${end}`));
  keeper = new Keeper(kit.dir, kit.now);
  const state = keeper.state();
  if (state.ok) throw new Error('It is not damaged');
  keeper.recover(state.copies[0]!.name);
  kit.lib = keeper.use(); // and is closed with it
  return { id, after };
}
const renameIfThere = (from: string, to: string) => {
  try {
    renameSync(from, to);
  } catch {
    // SQLite took it away when it was closed.
  }
};

it('the newer notes in the copy stay there until they are brought back, and nobody is told of a stranger', async () => {
  const { id, after } = await damaged();
  const lib = keeper.use();
  expect(lib.readNote(id).doc).toEqual(doc('as it was that day'));
  const before = kit.files();
  // One goes on writing in the older note, and the copy is due.
  lib.saveSetting('folds', { x: { a: true } });
  expect(await round()).toMatchObject({ doing: 'newer' });
  expect(kit.files()).toEqual(before);
  expect(kit.trash()).toEqual([]);
  expect(lib.allCopied('theirs')).toEqual([]);

  const disk = new RealDisk();
  const { opened } = await openCopyOf(disk, lib, kit.root, path.join(kit.dir, 'BackWork'));
  await new BringBack(lib, opened!, { disk, history: true, stop: () => false, tell: () => undefined }).run();
  expect(lib.readNote(id).doc).toEqual(doc('the newer words'));
  expect(lib.readNote(after).title).toBe('Made after it');
  expect(await round()).toMatchObject({ doing: 'copied' });
  expect(kit.readable().sort()).toEqual(['Inbox/Made after it.md', 'Inbox/Money Bill.md', 'Inbox/Untouched.md']);
  expect(kit.read('Inbox/Money Bill.md')).toContain('the newer words');
  expect(lib.allCopied('theirs', 'again', 'before')).toEqual([]);
  expect(kit.failures).toEqual([]);
});
