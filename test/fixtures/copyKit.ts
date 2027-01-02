/* A library, a folder for its copy and a made-up "Aven Notes" beside it, all in scratch. A clock that never says the
   same moment twice, and a disk that can fail or stop at any write. Nothing here is anyone's. */

import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Copy } from '../../src/main/drive/copy';
import { hashOf, RealDisk, type Disk } from '../../src/main/drive/disk';
import { makeFolder } from '../../src/main/drive/folder';
import type { CopyOptions, Round } from '../../src/main/drive/put';
import { Library } from '../../src/main/library/library';
import type { DocNode, NoteDoc } from '../../src/shared/doc/types';

export const para = (text: string, ...more: DocNode[]): DocNode => ({
  type: 'paragraph',
  content: [...(text ? [{ type: 'text', text }] : []), ...more],
});
export const doc = (...content: (string | DocNode)[]): NoteDoc => ({
  type: 'doc',
  content: content.map((c) => (typeof c === 'string' ? para(c) : c)),
});

/** Every file under a folder, by its place, with the hash of its bytes. */
export function filesIn(folder: string, from = ''): Map<string, string> {
  const out = new Map<string, string>();
  if (!existsSync(folder)) return out;
  for (const e of readdirSync(path.join(folder, from), { withFileTypes: true })) {
    const rel = from ? `${from}/${e.name}` : e.name;
    if (e.isDirectory()) for (const [k, v] of filesIn(folder, rel)) out.set(k, v);
    else out.set(rel, hashOf(readFileSync(path.join(folder, rel))));
  }
  return out;
}

export type Call = 'mkdir' | 'write' | 'rename' | 'drop';
const WRITES = ['mkdir', 'write', 'rename', 'drop'];

/** A disk under test. `before` is asked before each call and may throw. */
export function shakyDisk(before: (call: string, args: unknown[], real: Disk) => unknown): Disk {
  const real = new RealDisk();
  return new Proxy(real, {
    get:
      (of, name: keyof Disk) =>
      async (...args: unknown[]) => {
        await before(name, args, real);
        return (of[name] as (...a: unknown[]) => unknown).apply(of, args);
      },
  });
}
export class Killed extends Error {}
/** Aven is killed at the n-th write: just before it, in the middle of it, or just after. From then on nothing works. */
export function killedAt(
  n: number,
  when: 'before' | 'after',
): { disk: Disk; count: () => number; hashes: Set<string> } {
  const hashes = new Set<string>();
  let count = 0;
  let dead = false;
  const disk = shakyDisk(async (call, args, real) => {
    if (dead) throw new Killed();
    if (!WRITES.includes(call)) return;
    if (call === 'write') hashes.add(hashOf(args[1] instanceof Uint8Array ? args[1] : readFileSync((args[1] as { from: string }).from))); // prettier-ignore
    count += 1;
    if (count !== n) return;
    dead = true;
    if (call === 'write') {
      const [file, source] = args as [string, Uint8Array | { from: string }];
      const bytes = source instanceof Uint8Array ? source : readFileSync(source.from);
      // Half of it, or all of it.
      writeFileSync(file, bytes.subarray(0, when === 'before' ? bytes.length >> 1 : bytes.length));
    } else if (when === 'after') await (real[call as Call] as (...a: unknown[]) => Promise<unknown>)(...args);
    throw new Killed();
  });
  return { disk, count: () => count, hashes };
}
export const failing = (code: string) => Object.assign(new Error(code), { code });

/** Where the time of a test goes, by name: how often, and how many ms in all. The Drive copy's own work is under
    "copy"; of that, what it asks of the disk is under "disk: …". */
export const spent = new Map<string, { times: number; ms: number }>();
function took(name: string, began: number): void {
  const now = spent.get(name) ?? { times: 0, ms: 0 };
  spent.set(name, { times: now.times + 1, ms: now.ms + performance.now() - began });
}
function timed<T>(name: string, work: () => T): T {
  const began = performance.now();
  const done = work();
  if (done instanceof Promise)
    void done.then(() => took(name, began), () => took(name, began)); // prettier-ignore
  else took(name, began);
  return done;
}
const timedDisk = (disk: Disk): Disk =>
  new Proxy(disk, {
    get:
      (of, name: keyof Disk) =>
      (...args: unknown[]) =>
        timed(`disk: ${name}`, () => (of[name] as (...a: unknown[]) => Promise<unknown>).apply(of, args)),
  });

export class Kit {
  readonly dir = mkdtempSync(path.join(process.env.SCRATCH ?? tmpdir(), 'drive-'));
  readonly parent = path.join(this.dir, 'My Drive');
  readonly root = path.join(this.parent, 'Aven Library');
  time = new Date(2026, 11, 22, 14).getTime();
  lib: Library;
  failures: unknown[] = [];
  private readonly old: Map<string, string>;

  constructor() {
    mkdirSync(path.join(this.parent, 'Aven Notes', 'notes'), { recursive: true });
    for (const name of ['a.md', 'संविधान.md']) writeFileSync(path.join(this.parent, 'Aven Notes', 'notes', name), name);
    this.old = filesIn(path.join(this.parent, 'Aven Notes'));
    this.lib = this.open();
  }
  now = (): number => (this.time += 1);
  private open(): Library {
    return new Library(path.join(this.dir, 'Library'), { now: this.now });
  }
  /** Aven is started again. `meanwhile`: what happens to its files while it is closed. */
  restart(meanwhile?: () => void): void {
    timed('starting Aven again', () => {
      this.lib.close();
      meanwhile?.();
      this.lib = this.open();
    });
  }
  async start(): Promise<string> {
    return (await makeFolder(this.lib, new RealDisk(), this.parent, { computer: 'test', now: this.now() })).how;
  }
  copy(options: Partial<CopyOptions> = {}): Promise<Round> {
    const copy = new Copy(this.lib, this.root, {
      stopped: () => false,
      rest: () => Promise.resolve(),
      waits: [1, 1, 1],
      now: this.now,
      computer: 'test',
      begun: () => undefined,
      failed: (e) => this.failures.push(e),
      ...options,
      disk: timedDisk(options.disk ?? new RealDisk()),
    });
    return timed('copy', () => copy.round());
  }
  /** What is in the copy, without the trash there and without the one file that holds a time. */
  files(): Map<string, string> {
    return new Map(
      [...filesIn(this.root)].filter(([p]) => !p.startsWith('_aven/trash/') && p !== '_aven/about.json').sort(),
    );
  }
  trash(): string[] {
    return [...filesIn(path.join(this.root, '_aven', 'trash')).keys()]
      .map((p) => p.split('/').slice(1).join('/'))
      .sort();
  }
  readable(): string[] {
    return [...this.files().keys()].filter((p) => p.endsWith('.md'));
  }
  read(rel: string): string {
    return readFileSync(path.join(this.root, rel), 'utf8');
  }
  write(rel: string, text: string): void {
    writeFileSync(path.join(this.root, rel), text);
  }
  oldFolderIsSame(): boolean {
    return JSON.stringify([...filesIn(path.join(this.parent, 'Aven Notes'))]) === JSON.stringify([...this.old]);
  }
  /** A second kit that stands where this one does. */
  twin(): Kit {
    return timed('a second kit', () => this.twinned());
  }
  private twinned(): Kit {
    const other = new Kit();
    other.lib.close();
    this.lib.db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    rmSync(path.join(other.dir, 'Library'), { recursive: true });
    cpSync(path.join(this.dir, 'Library'), path.join(other.dir, 'Library'), { recursive: true });
    cpSync(this.parent, other.parent, { recursive: true, preserveTimestamps: true });
    other.time = this.time;
    other.lib = other.open();
    return other;
  }
  close(): void {
    this.lib.close();
    timed('clearing up', () => rmSync(this.dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));
  }
}
/** All rows that hold what the owner made. Copying may change none of them. */
export const rowsOf = (lib: Library): string =>
  JSON.stringify(
    [
      'notes ORDER BY id',
      'versions ORDER BY noteId, at',
      'legacy ORDER BY kind, oldId',
      'files ORDER BY id',
      'comments ORDER BY id',
    ].map((t) => lib.db.prepare(`SELECT * FROM ${t}`).all()),
  );
