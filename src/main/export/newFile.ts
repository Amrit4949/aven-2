/* A new file beside those that are there, never over one: if the name is taken it is "name (2)". And which folders
   may be written into at all. */

import { open, rename, rm, type FileHandle } from 'node:fs/promises';
import path from 'node:path';
import type { Refused } from '../../shared/drive';
import type { Disk } from '../drive/disk';
import { cleanName, PART } from '../drive/names';
import { refused, type KeepOut } from '../drive/place';

/** What a whole path of an exported file stays under, so that Windows can open it. */
const PATH = 240;

/** A name that Windows takes, from the words of a title, short enough for a file in this folder. */
export function nameFor(folder: string, words: string, fallback: string): string {
  const room = Math.max(8, Math.min(80, PATH - folder.length - 12));
  return cleanName(words, room) || cleanName(fallback, room) || 'Note';
}

/** What a folder is called until all of it is written. */
export const NOT_FINISHED = ' (not finished)';

const taken = (e: unknown) => (e as { code?: unknown }).code === 'EEXIST';
const numbered = (stem: string, n: number, ext: string) => (n === 1 ? `${stem}${ext}` : `${stem} (${n})${ext}`);

/** Begins a file that was not there, under the first of these names that is free. */
async function begin(folder: string, name: (n: number) => string): Promise<{ handle: FileHandle; name: string }> {
  for (let n = 1; n < 1000; n += 1)
    try {
      return { handle: await open(path.join(folder, name(n)), 'wx'), name: name(n) };
    } catch (e) {
      if (!taken(e)) throw e;
    }
  throw new Error('No name is free');
}

/** Gives a file or folder its name. On Windows a virus scanner may hold a new one for a moment. */
export async function called(from: string, to: string): Promise<void> {
  for (const wait of [100, 300, 1000, 3000, 0])
    try {
      return await rename(from, to);
    } catch (e) {
      if (!wait || !['EPERM', 'EACCES', 'EBUSY'].includes(String((e as { code?: unknown }).code))) throw e;
      await new Promise((done) => {
        setTimeout(done, wait);
      });
    }
}

/** Writes a new file. A file that is there stays as it is, whatever it is called. It gets its name only when all of it
    lies on the disk: half a file, after a power cut, would look like a whole one. Answers the name it got. */
export async function writeNew(folder: string, stem: string, ext: string, bytes: Uint8Array | string): Promise<string> {
  const part = await begin(folder, (n) => `${numbered(stem, n, ext)}${PART}`);
  const written = path.join(folder, part.name);
  let own: string | null = null;
  try {
    try {
      await part.handle.writeFile(bytes);
      await part.handle.sync();
    } finally {
      await part.handle.close();
    }
    // The name is taken with an empty file, which fails if any is there, and the whole one takes its place.
    const name = await begin(folder, (n) => numbered(stem, n, ext));
    own = path.join(folder, name.name);
    await name.handle.close();
    await called(written, own);
    return name.name;
  } catch (e) {
    // Both were begun here a moment ago, so they are Aven's own.
    for (const file of [written, own]) if (file) await rm(file, { force: true }).catch(() => undefined);
    throw e;
  }
}

/** Why nothing may be written into this folder: the Drive copy, the old Aven's, or Aven's own. Null: it may. */
export async function noPlace(disk: Disk, folder: string, keepOut: KeepOut): Promise<Refused | null> {
  return refused(disk, folder, keepOut);
}
