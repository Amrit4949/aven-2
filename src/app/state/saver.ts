/* Saving what is typed. There is one Saver for each opened note. Rules it keeps:
     - words are on disk 400 ms after the last key, and never later than 2 s after the first unsaved one
     - saves never overlap; the newest text always wins
     - flush() reads the words AT ONCE, so opening another note right after it can never mix the two
     - a save that fails is tried again until it works, and the window says so; nothing is thrown away */

import type { NoteChange, SaveResult } from '../../main/library/library';
import type { NoteDoc } from '../../shared/doc/types';

export type SaveState = 'saved' | 'saving' | 'trouble';
/** `doc` is a function: the note is only read when a save begins, so typing never waits for it. */
export interface Pending {
  doc?: () => NoteDoc;
  title?: string;
  page?: NoteChange['page'];
}
export interface SaverParts {
  rev: number;
  save: (change: NoteChange, rev: number) => Promise<SaveResult>;
  /** The library holds a newer copy: keep these words elsewhere, and answer with the revision to go on from. */
  refused: (change: NoteChange) => Promise<number>;
  onState: (state: SaveState) => void;
}

const QUIET = 400;
const LONGEST = 2000;
const RETRY = 3000;

export class Saver {
  private pending: Pending | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private since = 0;
  private running: Promise<void> = Promise.resolve();

  constructor(private parts: SaverParts) {}

  get rev(): number {
    return this.parts.rev;
  }

  change(part: Pending): void {
    this.since ||= Date.now();
    this.pending = { ...this.pending, ...part };
    this.parts.onState('saving');
    this.wait(Math.min(QUIET, Math.max(0, this.since + LONGEST - Date.now())));
  }

  /** Saves now. The promise ends when everything typed so far is on disk (or has failed and will be tried again). */
  flush(): Promise<void> {
    clearTimeout(this.timer);
    const p = this.pending;
    this.pending = null;
    this.since = 0;
    if (p) {
      const { doc, ...rest } = p;
      const change: NoteChange = doc ? { ...rest, doc: doc() } : rest;
      this.running = this.running.then(() => this.write(change));
    }
    return this.running;
  }

  private wait(ms: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), ms);
  }

  private async write(change: NoteChange): Promise<void> {
    try {
      const r = await this.parts.save(change, this.parts.rev);
      this.parts.rev = r.ok ? r.rev : await this.parts.refused(change);
      if (!this.pending) this.parts.onState('saved');
    } catch {
      const { doc, ...rest } = change;
      this.pending = { ...rest, ...(doc ? { doc: () => doc } : {}), ...this.pending };
      this.parts.onState('trouble');
      this.wait(RETRY);
    }
  }
}
