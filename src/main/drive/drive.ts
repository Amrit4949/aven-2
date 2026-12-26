/* When the Drive copy is written: 20 s after the last change, at the latest 5 minutes after the first, and every 5
   minutes while something waits. If the folder is not there it is looked for every minute, and a full disk is tried
   again every hour. */

import { hostname } from 'node:os';
import type { CopyDoing, CopyState } from '../../shared/drive';
import type { Library } from '../library/library';
import { Copy, copyIsDue, type Round } from './copy';
import { RealDisk, type Disk } from './disk';

export interface DriveTimes {
  /** After the last change, and at the latest after the first. */
  quiet: number;
  most: number;
  /** Looking again for a folder that is not there, and trying again on a full disk. */
  folder: number;
  full: number;
  /** A held file is tried again after these. */
  waits: number[];
  /** Room for the window between two files. */
  rest: number;
}
const TIMES: DriveTimes = {
  quiet: 20_000,
  most: 300_000,
  folder: 60_000,
  full: 3_600_000,
  waits: [1000, 5000, 30_000],
  rest: 4,
};

/** The setting `drive`, as far as it can be believed: the window may write any setting. The writer goes only into a
    folder that says of itself that it is the copy of this library. */
function folderOf(library: Library | null): string | null {
  const set = library?.setting('drive') as { on?: unknown; folder?: unknown } | null | undefined;
  return set?.on === true && typeof set.folder === 'string' && set.folder ? set.folder : null;
}

export class Drive {
  private timer: NodeJS.Timeout | null = null;
  private due = Infinity;
  /** The first change that was not written yet. */
  private first: number | null = null;
  private running: Promise<void> | null = null;
  private stopped = false;
  private doing: CopyDoing = 'copied';
  private since = Date.now();
  private readonly times: DriveTimes;
  private readonly looking: NodeJS.Timeout;

  constructor(
    private readonly library: () => Library | null,
    private readonly failed: (error: unknown) => void,
    times: Partial<DriveTimes> = {},
    private readonly disk: Disk = new RealDisk(),
  ) {
    this.times = { ...TIMES, ...times };
    // What waited when Aven was closed, and what the program changed by itself.
    this.looking = setInterval(() => this.look(), this.times.most);
    this.plan(this.times.quiet);
  }

  /** Something was written in the library. */
  poke(): void {
    const now = Date.now();
    this.first ??= now;
    // A folder that is gone and a full disk are looked at in their own time.
    if (this.doing === 'waiting' || this.doing === 'full') return;
    this.plan(Math.max(0, Math.min(this.times.quiet, this.first + this.times.most - now)), true);
  }

  state(): CopyState {
    const library = this.library();
    const on = folderOf(library) !== null;
    const { notes, pictures, lastAt } = library?.copiedCounts() ?? { notes: 0, pictures: 0, lastAt: null };
    return {
      doing: on ? this.doing : 'off',
      since: this.since,
      notes,
      pictures,
      toGo: on ? (library?.outboxCount() ?? 0) : 0,
      lastAt,
      theirs: library?.allCopied('theirs').map((r) => ({ path: r.path, now: r.id, at: r.at })) ?? [],
    };
  }

  /** Writes what waits now. */
  now(): Promise<void> {
    this.running ??= this.round().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  /** Aven is closing. What was begun is finished or taken back at the next start. */
  stop(): void {
    this.stopped = true;
    clearInterval(this.looking);
    if (this.timer) clearTimeout(this.timer);
  }

  private look(): void {
    try {
      const library = this.library();
      if (!library || folderOf(library) === null || this.due < Infinity || this.running) return;
      if (library.outbox().length || copyIsDue(library, Date.now())) this.plan(0);
    } catch (e) {
      this.failed(e);
    }
  }

  private plan(ms: number, put = false): void {
    if (this.stopped) return;
    const due = Date.now() + ms;
    if (!put && due >= this.due) return;
    this.due = due;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.due = Infinity;
      if (this.running) this.plan(1000);
      else void this.now();
    }, ms);
  }

  private is(doing: CopyDoing): void {
    if (doing !== this.doing) this.since = Date.now();
    this.doing = doing;
  }

  private async round(): Promise<void> {
    let done: Round | null = null;
    try {
      const library = this.library();
      const root = folderOf(library);
      if (!library || root === null) return;
      this.first = null;
      done = await new Copy(library, root, {
        disk: this.disk,
        // Switched off, another folder chosen, or the library closed: this round is not to go on.
        stopped: () => this.stopped || this.library() !== library || folderOf(library) !== root,
        rest: () =>
          new Promise((go) => {
            setTimeout(go, this.times.rest);
          }),
        waits: this.times.waits,
        now: Date.now,
        computer: hostname(),
        // Looking each minute for a folder that is gone is still waiting for it.
        begun: () => this.is('writing'),
        failed: this.failed,
      }).round();
    } catch (e) {
      if (!this.stopped) this.failed(e);
      done = { doing: 'trouble', wrote: 0, missing: 0 };
    }
    if (!done || this.stopped) return;
    this.is(done.doing);
    const again = { waiting: this.times.folder, full: this.times.full, held: this.times.most, trouble: this.times.most, other: this.times.most }; // prettier-ignore
    const wait = again[done.doing as keyof typeof again];
    if (wait !== undefined) this.plan(wait, done.doing === 'waiting' || done.doing === 'full');
  }
}
