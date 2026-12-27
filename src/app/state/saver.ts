/* Saving what is typed. There is one Saver for each opened note. Rules it keeps:
     - words are on disk 400 ms after the last key, and never later than 2 s after the first unsaved one
     - saves never overlap; the newest text always wins
     - flush() reads the words AT ONCE, so opening another note right after it can never mix the two
     - a save that fails is tried again until it works, and the window says why; nothing is thrown away */

import type { NoteChange, SaveResult } from '../../main/library/library';
import type { NoteDoc } from '../../shared/doc/types';
import type { Why } from '../../shared/api';
import { asTrouble } from './trouble';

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
  /** `why` comes with 'trouble'. */
  onState: (state: SaveState, why?: Why) => void;
}

const QUIET = 400;
const LONGEST = 2000;
const RETRY = 3000;

export class Saver {
  /* Words move one way: pending (not read yet), held (read, waiting), writing (on the way to disk).
     Whatever fails goes back into held, under anything newer that is there, so that one write after
     another can never put an older text on top of a newer one. */
  private pending: Pending | null = null;
  private held: NoteChange | null = null;
  private writing: NoteChange | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private since = 0;
  private running: Promise<void> = Promise.resolve();
  private why: Why | null = null;
  /** How the words that are held now are to be written, where not as typed words are. */
  private via: ((change: NoteChange, rev: number) => Promise<SaveResult | null>) | null = null;

  constructor(private parts: SaverParts) {}

  get rev(): number {
    return this.parts.rev;
  }
  /** Why the last save failed, while it has not worked since. */
  get trouble(): Why | null {
    return this.why;
  }
  /** Nothing typed is waiting to be saved. */
  get clean(): boolean {
    return !this.pending && !this.held && !this.writing;
  }
  /** Everything that is not on disk yet. */
  unsaved(): NoteChange {
    this.read();
    return { ...this.writing, ...this.held };
  }

  change(part: Pending): void {
    this.since ||= Date.now();
    this.pending = { ...this.pending, ...part };
    // While saving fails, typing must not hurry the next try: the try that is due takes these words too.
    if (this.why) return;
    this.parts.onState('saving');
    this.soon();
  }

  /** A change made past the typed words (by an AI app, in the editor): written through `write`, in its turn. What is
      typed meanwhile waits for it, and goes on from the revision it makes. `write` answers null when it may not write
      it so; then the words are saved as typed ones. One that fails is tried again, as a save is. */
  through(
    change: NoteChange,
    write: (change: NoteChange, rev: number) => Promise<SaveResult | null>,
  ): Promise<boolean> {
    this.read();
    this.held = { ...this.held, ...change };
    this.via = write;
    this.parts.onState('saving');
    return this.flush();
  }

  /** Saves now. Answers whether nothing is left to save: false means a save failed and will be tried again. */
  async flush(): Promise<boolean> {
    this.read(); // done at once, before this function gives its first answer
    if (this.held) {
      clearTimeout(this.timer);
      this.running = this.running.then(() => this.write());
    }
    await this.running;
    return this.clean;
  }

  private read(): void {
    const p = this.pending;
    if (!p) return;
    const { doc, ...rest } = p;
    const change: NoteChange = doc ? { ...rest, doc: doc() } : rest;
    this.pending = null;
    this.since = 0;
    this.held = { ...this.held, ...change };
  }

  private soon(): void {
    this.wait(Math.min(QUIET, Math.max(0, this.since + LONGEST - Date.now())));
  }
  private wait(ms: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), ms);
  }

  private async write(): Promise<void> {
    const change = this.held;
    if (!change) return;
    this.held = null;
    this.writing = change;
    try {
      const past = this.via ? await this.via(change, this.parts.rev) : null;
      this.via = null;
      const r = past ?? (await this.parts.save(change, this.parts.rev));
      this.parts.rev = r.ok ? r.rev : await this.parts.refused(change);
      this.writing = null;
      this.why = null;
      if (this.clean) this.parts.onState('saved');
      else {
        // Words typed while a second try was on its way counted on that try. It did not have them.
        this.parts.onState('saving');
        this.soon();
      }
    } catch (e) {
      this.writing = null;
      this.held = { ...change, ...(this.held as NoteChange | null) };
      this.why = asTrouble(e).why;
      this.parts.onState('trouble', this.why);
      this.wait(RETRY);
    }
  }
}
