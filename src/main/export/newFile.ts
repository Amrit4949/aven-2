/* A new file beside those that are there, never over one: if the name is taken it is "name (2)". And which folders
   may be written into at all. */

import { open, rm } from 'node:fs/promises';
import path from 'node:path';
import type { Refused } from '../../shared/drive';
import type { Disk } from '../drive/disk';
import { cleanName } from '../drive/names';
import { refused, type KeepOut } from '../drive/place';

/** What a whole path of an exported file stays under, so that Windows can open it. */
const PATH = 240;

/** A name that Windows takes, from the words of a title, short enough for a file in this folder. */
export function nameFor(folder: string, words: string, fallback: string): string {
  const room = Math.max(8, Math.min(80, PATH - folder.length - 12));
  return cleanName(words, room) || cleanName(fallback, room) || 'Note';
}

const taken = (e: unknown) => (e as { code?: unknown }).code === 'EEXIST';
const numbered = (stem: string, n: number, ext: string) => (n === 1 ? `${stem}${ext}` : `${stem} (${n})${ext}`);

/** Writes a new file. A file that is there stays as it is, whatever it is called. Answers the name it got. */
export async function writeNew(folder: string, stem: string, ext: string, bytes: Uint8Array | string): Promise<string> {
  for (let n = 1; n < 1000; n += 1) {
    const name = numbered(stem, n, ext);
    const file = path.join(folder, name);
    let handle;
    try {
      handle = await open(file, 'wx');
    } catch (e) {
      if (taken(e)) continue;
      throw e;
    }
    try {
      await handle.writeFile(bytes);
      await handle.sync();
      await handle.close();
    } catch (e) {
      // Begun here a moment ago, so it is Aven's own: half a file under a real name would look whole.
      await handle.close().catch(() => undefined);
      await rm(file, { force: true }).catch(() => undefined);
      throw e;
    }
    return name;
  }
  throw new Error('No name is free');
}

/** Why nothing may be written into this folder: the Drive copy, the old Aven's, or Aven's own. Null: it may. */
export async function noPlace(disk: Disk, folder: string, keepOut: KeepOut): Promise<Refused | null> {
  return refused(disk, folder, keepOut);
}
