/* Whether the old Aven is open, told from its lock files. Nothing of the old folder is ever written, and none of
   its data is opened in a way that could write it. */

import { statSync } from 'node:fs';
import { open } from 'node:fs/promises';
import path from 'node:path';
import { CannotRead } from './types';

export const codeOf = (e: unknown) => (e as NodeJS.ErrnoException).code ?? '';
export const DENIED = ['EACCES', 'EPERM'];

/** Only what is surely not there counts as not there. What may not be looked at is there, and is said to be. */
export function isThere(file: string): boolean {
  try {
    statSync(file);
    return true;
  } catch (e) {
    return !['ENOENT', 'ENOTDIR'].includes(codeOf(e));
  }
}

/** The empty file that Chromium makes anew at each start and removes at its end. While it runs, Windows lets others
    open it for reading, so only asking to write tells that it is held. Nothing is written, and it holds nothing. */
const SIGN = 'lockfile';

/** Whether a program holds this file. Opening it so changes nothing, not even its time. A `LOCK` beside a database
    is only asked for reading: Windows lets it be opened while it is locked, but not read. */
export async function held(file: string): Promise<boolean> {
  if (!isThere(file)) return false;
  // A file that is only protected against writing is held by nobody: then reading it is enough to know.
  for (const how of path.basename(file) === SIGN ? ['r+', 'r'] : ['r'])
    try {
      const f = await open(file, how);
      try {
        await f.read(Buffer.alloc(1), 0, 1, 0);
      } finally {
        await f.close();
      }
      return false;
    } catch (e) {
      if (!DENIED.includes(codeOf(e))) return true;
    }
  throw new CannotRead('barred');
}

/** Throws when the old Aven is open. `databases`: the folders, inside the old one, that are to be read. */
export async function mustBeClosed(folder: string, databases: string[]): Promise<void> {
  for (const lock of [SIGN, ...databases.map((d) => path.join(d, 'LOCK'))])
    if (await held(path.join(folder, lock))) throw new CannotRead('open');
}
