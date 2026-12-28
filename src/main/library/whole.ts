/* Writing a file so that it is there whole, or not there at all. */

import { closeSync, fsyncSync, mkdirSync, openSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** Written beside its place first, and moved there only when every byte is on the disk. Never use
    `writeSync` for this: on a disk that is nearly full it writes a part and calls that a success. `mode` counts where a
    file has one; on Windows it has the rights of its folder. */
export function writeWhole(target: string, data: string | Uint8Array, mode = 0o666): void {
  mkdirSync(path.dirname(target), { recursive: true });
  const part = `${target}.part`;
  try {
    const fd = openSync(part, 'w', mode);
    try {
      writeFileSync(fd, data);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    renameSync(part, target);
  } catch (e) {
    dropPart(part);
    throw e;
  }
}

/** Takes away what is left of a file that could not be finished: on a full disk it would keep the
    room that the next save needs. */
export function dropPart(part: string): void {
  try {
    rmSync(part, { force: true });
  } catch {
    // It is written over the next time. The error that came first is the one to tell.
  }
}
