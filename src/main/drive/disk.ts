/* What the writer asks of the disk. The folder belongs to Drive for Desktop: a file in it may be only in the cloud,
   and reading it then takes long, or fails while the computer is offline. So everything answers later, and a file that
   does not answer is given up. Nothing here removes a file but one that Aven was in the middle of writing. */

import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, open, readdir, readFile, realpath, rename, rm, stat } from 'node:fs/promises';

export interface Facts {
  size: number;
  mtimeMs: number;
  folder: boolean;
}
export type Source = Uint8Array | { from: string };

export interface Disk {
  /** Null: nothing is there. */
  facts: (path: string) => Promise<Facts | null>;
  /** The names in a folder; empty if there is no such folder. */
  list: (folder: string) => Promise<{ name: string; folder: boolean }[]>;
  /** The hash of a file as Aven's files are named by it; null if there is none. */
  hash: (file: string) => Promise<string | null>;
  text: (file: string) => Promise<string | null>;
  /** The true place of a folder, behind links and letters that stand for another one. */
  real: (folder: string) => Promise<string>;
  /** One folder in a folder that is there. Never the ones above it. */
  mkdir: (folder: string) => Promise<void>;
  /** A new file, on the disk to the last byte. Answers its hash. */
  write: (file: string, source: Source) => Promise<string>;
  rename: (from: string, to: string) => Promise<void>;
  /** Takes away what Aven had begun to write. */
  drop: (part: string) => Promise<void>;
}

/** A file, or the end of it, that did not come in time. */
export class Slow extends Error {}

const codeOf = (e: unknown) => (e as { code?: unknown } | null)?.code;
const none = (e: unknown) => {
  if (codeOf(e) === 'ENOENT' || codeOf(e) === 'ENOTDIR') return null;
  throw e;
};
export const hashOf = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex').slice(0, 32);

export class RealDisk implements Disk {
  /** Reads that never came back. Each holds one of the four threads that all files of the app share, so while one
      hangs no other is begun. */
  private hanging = 0;

  constructor(private readonly patience = 60_000) {}

  /** Ends the wait after a while without a sign of life. */
  private async inTime<T>(work: (alive: () => void) => Promise<T>): Promise<T> {
    if (this.hanging) throw new Slow('another file still does not answer');
    let late: NodeJS.Timeout | undefined;
    let given = false;
    let giveUp: (e: Error) => void = () => undefined;
    const tooLong = new Promise<never>((_done, no) => {
      giveUp = no;
    });
    const alive = () => {
      clearTimeout(late);
      if (given) return;
      late = setTimeout(() => {
        given = true;
        this.hanging += 1;
        giveUp(new Slow('the file does not answer'));
      }, this.patience);
    };
    alive();
    const job = work(alive).finally(() => {
      clearTimeout(late);
      if (given) this.hanging -= 1;
    });
    job.catch(() => undefined); // told below, unless it was given up
    return Promise.race([job, tooLong]);
  }

  facts(path: string): Promise<Facts | null> {
    return this.inTime(() =>
      stat(path).then((s) => ({ size: s.size, mtimeMs: s.mtimeMs, folder: s.isDirectory() }), none),
    );
  }
  async list(folder: string): Promise<{ name: string; folder: boolean }[]> {
    const all = await this.inTime(() => readdir(folder, { withFileTypes: true }).catch(none));
    return (all ?? []).map((e) => ({ name: e.name, folder: e.isDirectory() }));
  }
  hash(file: string): Promise<string | null> {
    return this.inTime(async (alive) => {
      const sum = createHash('sha256');
      try {
        for await (const chunk of createReadStream(file)) {
          sum.update(chunk as Buffer);
          alive();
        }
      } catch (e) {
        return none(e);
      }
      return sum.digest('hex').slice(0, 32);
    });
  }
  text(file: string): Promise<string | null> {
    return this.inTime(() => readFile(file, 'utf8').catch(none));
  }
  real(folder: string): Promise<string> {
    return this.inTime(() => realpath(folder));
  }
  async mkdir(folder: string): Promise<void> {
    await this.inTime(() =>
      mkdir(folder).catch((e: unknown) => {
        if (codeOf(e) !== 'EEXIST') throw e;
      }),
    );
  }
  write(file: string, source: Source): Promise<string> {
    return this.inTime(async (alive) => {
      const sum = createHash('sha256');
      const handle = await open(file, 'wx');
      try {
        const parts =
          source instanceof Uint8Array ? [source] : createReadStream(source.from, { highWaterMark: 1 << 20 });
        for await (const part of parts) {
          sum.update(part as Uint8Array);
          await handle.writeFile(part as Uint8Array);
          alive();
        }
        await handle.sync();
      } catch (e) {
        // Begun here a moment ago, so it is Aven's own. Left lying, the next try would take it for someone else's.
        await handle.close().catch(() => undefined);
        await rm(file, { force: true }).catch(() => undefined);
        throw e;
      }
      await handle.close();
      return sum.digest('hex').slice(0, 32);
    });
  }
  rename(from: string, to: string): Promise<void> {
    return this.inTime(() => rename(from, to));
  }
  drop(part: string): Promise<void> {
    return this.inTime(() => rm(part, { force: true }));
  }
}
