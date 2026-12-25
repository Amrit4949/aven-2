/* Which picture is read, and when. One at a time: first one that "Copy text" asked for, then one that was just
   put into a note, then, while nobody is at the computer and it is not on battery, the newest of those that wait.
   The process that reads is started when there is work and ended after two minutes without any, which gives its
   memory back. */

import { closeSync, existsSync, openSync, readSync } from 'node:fs';
import type { PictureWords } from '../../shared/ocr/words';
import { cleanWords } from '../../shared/ocr/clean';
import { imageOf } from '../files/sniff';
import type { Library } from '../library/library';
import type { Answer, Ask } from './talk';

/** A picture with more dots than this is made smaller before it is read. */
export const MOST_DOTS = 25_000_000;

/** The process that reads, as this file sees it. */
export interface Reader {
  send: (ask: Ask) => void;
  hear: (answer: (a: Answer) => void, gone: () => void) => void;
  end: () => void;
}
/** What is asked of the computer. */
export interface Computer {
  start: () => Reader;
  /** For how many seconds nobody has touched it. */
  idle: () => number;
  onBattery: () => boolean;
  /** The picture with no more than `dots` dots, as PNG; null where it cannot be made smaller. */
  smaller: (id: string, dots: number) => Promise<Uint8Array | null>;
}
export interface Times {
  /** How often it is looked whether there is something to read. */
  look: number;
  /** After so long without work the reading process is ended. */
  rest: number;
  /** A reader that has not started, or not answered, in this long is given up. */
  start: number;
  answer: number;
  /** After the reader could not be started, or a word not be kept, nothing is tried for this long. */
  again: number;
  /** For so long nobody must have touched the computer. */
  idle: number;
}
const TIMES: Times = { look: 5000, rest: 120_000, start: 60_000, answer: 180_000, again: 600_000, idle: 20 };

export class Reading {
  private reader: Reader | null = null;
  private ready = false;
  /** `ready`: the picture is as it is to be read, and may be handed over. */
  private job: { ask: Ask; late: NodeJS.Timeout; ready: boolean } | null = null;
  private readonly asked = new Map<string, ((words: PictureWords) => void)[]>();
  private readonly fresh = new Set<string>();
  private brokenUntil = 0;
  private resting: NodeJS.Timeout | null = null;
  private readonly looking: NodeJS.Timeout;
  private readonly times: Times;
  private stopped = false;

  constructor(
    private readonly library: () => Library | null,
    private readonly computer: Computer,
    private readonly failed: (error: unknown) => void,
    times: Partial<Times> = {},
  ) {
    this.times = { ...TIMES, ...times };
    this.looking = setInterval(() => this.step(), this.times.look);
  }

  /** A picture that just came in: it does not wait for the computer to be left alone. */
  added(id: string): void {
    this.fresh.add(id);
  }

  /** Something was written: a new picture may be in its note now. */
  poke(): void {
    if (this.fresh.size) setImmediate(() => this.step());
  }

  /** The words of one picture, read now if it was not read yet. */
  read(id: string): Promise<PictureWords> {
    const facts = this.library()?.pictureFacts(id);
    if (!facts) return Promise.resolve({ words: '', failed: true });
    if (facts.readAt !== null || !facts.readable) return Promise.resolve({ words: facts.words });
    return new Promise((done) => {
      this.asked.set(id, [...(this.asked.get(id) ?? []), done]);
      // A press is a reason to try again at once.
      this.brokenUntil = 0;
      this.step();
    });
  }

  stop(): void {
    this.stopped = true;
    clearInterval(this.looking);
    if (this.resting) clearTimeout(this.resting);
    if (this.job) clearTimeout(this.job.late);
    this.job = null;
    this.drop();
  }

  private step(): void {
    if (this.stopped || this.job) return;
    try {
      const library = this.library();
      if (!library) return;
      if (Date.now() < this.brokenUntil) return this.answerAll();
      const id = this.next(library);
      if (id) this.begin(library, id);
      else this.rest();
    } catch (e) {
      this.brokenUntil = Date.now() + this.times.again;
      this.failed(e);
      this.answerAll();
    }
  }

  private next(library: Library): string | null {
    const [pressed] = this.asked.keys();
    if (pressed) return pressed;
    const set = library.settings().pictures as { read?: boolean } | undefined;
    if (set?.read === false) return null;
    if (this.fresh.size) {
      const id = library.pictureToRead([...this.fresh]);
      if (id) return id;
    }
    if (this.computer.idle() < this.times.idle || this.computer.onBattery()) return null;
    return library.pictureToRead();
  }

  private begin(library: Library, id: string): void {
    const facts = library.pictureFacts(id);
    if (!facts || !existsSync(facts.path)) {
      library.readFailed(id);
      return this.finish(id, { words: '', failed: true });
    }
    if (this.resting) clearTimeout(this.resting);
    this.resting = null;
    const { width, height } = facts.width && facts.height ? facts : (imageOf(head(facts.path)) ?? {});
    const huge = (width ?? 0) * (height ?? 0) > MOST_DOTS;
    if (!this.reader) this.start();
    // Too long: the reader is ended, and hearing that it has gone does the rest.
    const late = setTimeout(() => this.gone(), this.ready ? this.times.answer : this.times.start + this.times.answer);
    const job = { ask: { id, file: facts.path } as Ask, late, ready: !huge };
    this.job = job;
    if (!huge) return this.hand();
    void this.computer
      .smaller(id, MOST_DOTS)
      .catch(() => null)
      .then((bytes) => {
        // Given up in the meantime.
        if (this.job !== job) return;
        if (bytes) job.ask.bytes = bytes;
        job.ready = true;
        this.hand();
      });
  }

  /** Gives the reader its picture, once it has started and the picture is ready. */
  private hand(): void {
    if (this.ready && this.job?.ready) this.reader?.send(this.job.ask);
  }

  private start(): void {
    const reader = this.computer.start();
    this.reader = reader;
    this.ready = false;
    const late = setTimeout(() => {
      if (this.reader === reader && !this.ready) this.gone();
    }, this.times.start);
    reader.hear(
      (answer) => {
        if (this.reader !== reader) return;
        if ('ready' in answer) {
          clearTimeout(late);
          this.ready = true;
          this.hand();
        } else if (this.job && answer.id === this.job.ask.id) {
          this.keep(answer);
        }
      },
      () => {
        clearTimeout(late);
        if (this.reader === reader) this.gone();
      },
    );
  }

  private keep(answer: Extract<Answer, { id: string }>): void {
    const { id } = answer;
    try {
      const library = this.library();
      if (!library) return this.finish(id, { words: '', failed: true });
      if ('failed' in answer) {
        library.readFailed(id);
        return this.finish(id, { words: '', failed: true });
      }
      library.keepRead(id, cleanWords(answer.text, answer.sure));
      // What is kept may be other words: some typed while this was being read.
      this.finish(id, { words: library.pictureFacts(id)?.words ?? '' });
    } catch (e) {
      // Words that could not be written are read again later.
      this.brokenUntil = Date.now() + this.times.again;
      this.failed(e);
      this.finish(id, { words: '', failed: true });
    }
  }

  /** The reader went by itself, or is given up. One that had started counts against its picture; one that never
      did says nothing about any picture, and none of them may lose its turn for it. */
  private gone(): void {
    const started = this.ready;
    this.drop();
    const id = this.job?.ask.id;
    if (!started) this.brokenUntil = Date.now() + this.times.again;
    if (!id) return;
    try {
      if (started) this.library()?.readFailed(id);
    } catch (e) {
      this.failed(e);
    }
    this.finish(id, { words: '', failed: true });
  }

  private drop(): void {
    const reader = this.reader;
    this.reader = null;
    this.ready = false;
    reader?.end();
  }

  private finish(id: string, words: PictureWords): void {
    if (this.job?.ask.id === id) {
      clearTimeout(this.job.late);
      this.job = null;
    }
    // One that failed stays with the new ones until it has had its three tries.
    if (!words.failed) this.fresh.delete(id);
    const waiting = this.asked.get(id) ?? [];
    this.asked.delete(id);
    for (const done of waiting) done(words);
    setImmediate(() => this.step());
  }

  private answerAll(): void {
    for (const waiting of this.asked.values()) for (const done of waiting) done({ words: '', failed: true });
    this.asked.clear();
  }

  private rest(): void {
    if (!this.reader || this.resting) return;
    this.resting = setTimeout(() => {
      this.resting = null;
      if (!this.job) this.drop();
    }, this.times.rest);
  }
}

/** The start of a file, enough to know the size of a picture. */
function head(file: string): Uint8Array {
  const bytes = Buffer.alloc(512 * 1024);
  const handle = openSync(file, 'r');
  try {
    return bytes.subarray(0, readSync(handle, bytes, 0, bytes.length, 0));
  } finally {
    closeSync(handle);
  }
}
