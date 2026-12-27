/* A recording while it is made. Each piece of sound is put at the end of `Recording/<id>.webm` as it comes, and
   onto the disk itself before the next one is taken, so that a crash or a power cut loses a second or two. Beside it
   `<id>.json` says which note it belongs to. The files go only when the recording stands in its note, or when the
   person threw it away. */

import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, link, mkdir, open, readdir, readFile, rename, rm, stat, type FileHandle } from 'node:fs/promises';
import path from 'node:path';
import {
  RECORDING_TYPE,
  type AddResult,
  type BeginResult,
  type KeepResult,
  type LeftRecording,
} from '../../shared/voice';
import { INBOX } from '../library/base';
import type { Library } from '../library/library';
import { why } from '../library/trouble';
import { writeWhole } from '../library/whole';

const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

interface Facts {
  noteId: string;
  notebookId: string;
  name: string;
  startedAt: number;
  seconds?: number;
}
interface Running {
  id: string;
  facts: Facts;
  file: FileHandle;
  /** Every write waits for the one before it. */
  last: Promise<unknown>;
  full: boolean;
}

export interface VoiceHost {
  library: () => Library;
  /** Whether Windows says that it does not let programs use the microphone. */
  shut: () => boolean;
  /** Keeps the computer and its screen from falling asleep until the answer is called. */
  stayAwake: () => () => void;
}

export class Voice {
  private readonly folder: string;
  private running: Running | null = null;
  private starting = false;
  private letSleep: (() => void) | null = null;

  constructor(
    userData: string,
    private readonly host: VoiceHost,
  ) {
    this.folder = path.join(userData, 'Recording');
  }

  /** The microphone is allowed only between `begin` and `end`. */
  get listening(): boolean {
    return this.running !== null;
  }

  private sound = (id: string) => path.join(this.folder, `${id}.webm`);
  private note = (id: string) => path.join(this.folder, `${id}.json`);
  private known(id: unknown): string {
    if (typeof id !== 'string' || !ID.test(id)) throw new Error('Not allowed');
    return id;
  }

  async begin(noteId: string, notebookId: string, name: string): Promise<BeginResult> {
    if (this.running || this.starting) return { ok: false, why: 'busy' };
    if (![noteId, notebookId, name].every((x) => typeof x === 'string' && x.length <= 200))
      throw new Error('Not allowed');
    this.starting = true;
    const id = randomUUID();
    try {
      const facts: Facts = { noteId, notebookId, name, startedAt: Date.now() };
      await mkdir(this.folder, { recursive: true });
      // What it belongs to is on the disk before the first sound of it is.
      writeWhole(this.note(id), JSON.stringify(facts));
      const file = await open(this.sound(id), 'a');
      this.running = { id, facts, file, last: Promise.resolve(), full: false };
      this.letSleep = this.host.stayAwake();
      return { ok: true, id, shut: this.host.shut() };
    } catch (e) {
      await this.remove(id);
      return { ok: false, why: why(e) === 'full' ? 'full' : 'other' };
    } finally {
      this.starting = false;
    }
  }

  add(id: string, bytes: Uint8Array): Promise<AddResult> {
    const now = this.running;
    if (!now || now.id !== id || !(bytes instanceof Uint8Array)) return Promise.resolve('failed');
    const done = now.last.then(async (): Promise<AddResult> => {
      if (now.full) return 'full';
      try {
        // Writes to the last byte, or says why not: `write` would call a part of it a success.
        await now.file.writeFile(bytes);
        await now.file.sync();
        return 'ok';
      } catch (e) {
        now.full = why(e) === 'full';
        return now.full ? 'full' : 'failed';
      }
    });
    now.last = done;
    return done;
  }

  /** The microphone is closed to Aven from here on. What came is on the disk. */
  async end(id?: string, seconds?: number): Promise<void> {
    const now = this.running;
    if (!now || (id !== undefined && now.id !== id)) return;
    this.running = null;
    this.letSleep?.();
    this.letSleep = null;
    await now.last.catch(() => undefined);
    await now.file.sync().catch(() => undefined);
    await now.file.close().catch(() => undefined);
    if (typeof seconds === 'number' && seconds > 0)
      try {
        writeWhole(this.note(now.id), JSON.stringify({ ...now.facts, seconds }));
      } catch {
        // On a full disk the length is not written down. The player finds it out from the sound.
      }
  }

  private async facts(id: string): Promise<Facts> {
    try {
      const f = JSON.parse(await readFile(this.note(id), 'utf8')) as Facts;
      if (typeof f.noteId === 'string' && typeof f.name === 'string') return f;
    } catch {
      // Below: the sound is kept all the same, in a note of its own.
    }
    const at = (await stat(this.sound(id))).mtimeMs;
    // Always the same note, however often this is asked: a second one would hold the recording twice.
    return { noteId: id, notebookId: INBOX, name: 'Recording', startedAt: at };
  }

  /** The recording goes into the library like a picture. The part files stay until it stands in its note. */
  async keep(id: string): Promise<KeepResult> {
    this.known(id);
    if (this.running?.id === id) return { ok: false, why: 'other' };
    try {
      const part = this.sound(id);
      const size = (await stat(part)).size;
      if (!size) {
        await this.remove(id);
        return { ok: false, why: 'empty' };
      }
      const facts = await this.facts(id);
      const hash = createHash('sha256');
      for await (const chunk of createReadStream(part)) hash.update(chunk as Buffer);
      const fileId = hash.digest('hex').slice(0, 32);
      const library = this.host.library();
      const target = library.fileOf(fileId)?.path ?? library.filePath(fileId, RECORDING_TYPE);
      if ((await stat(target).catch(() => null))?.size !== size) await this.place(part, target);
      const seconds = facts.seconds;
      library.keepFile(fileId, size, { kind: 'recording', name: facts.name, mime: RECORDING_TYPE, seconds });
      const { noteId, notebookId, name } = facts;
      return { ok: true, recording: { fileId, name, noteId, notebookId } };
    } catch (e) {
      return { ok: false, why: why(e) === 'full' ? 'full' : 'other' };
    }
  }

  /** Puts the sound at its place in the library. A second name for the same bytes needs no room on the disk;
      where that cannot be, they are copied and renamed, so that the place never holds half of them. */
  private async place(part: string, target: string): Promise<void> {
    await mkdir(path.dirname(target), { recursive: true });
    await rm(target, { force: true }); // only ever one of another size: a file that was cut off
    try {
      await link(part, target);
      return;
    } catch {
      // Not on this kind of disk.
    }
    const half = `${target}.part`;
    try {
      await copyFile(part, half);
      const handle = await open(half, 'r+');
      try {
        await handle.sync();
      } finally {
        await handle.close();
      }
      await rename(half, target);
    } catch (e) {
      await rm(half, { force: true }).catch(() => undefined);
      throw e;
    }
  }

  /** Windows may hold a file for a moment after it was closed, so it is tried again. A sound that will not go keeps
      the note of where it belongs: without that it would come back in a note of its own. */
  private async remove(id: string): Promise<void> {
    const gone = (file: string) => rm(file, { force: true, recursive: true, maxRetries: 5, retryDelay: 100 });
    await gone(this.sound(id))
      .then(() => gone(this.note(id)))
      .catch(() => undefined);
  }

  /** The recording stands in its note, or the person threw it away: the part files go. Never a file of the
      library. */
  async done(id: string): Promise<void> {
    this.known(id);
    if (this.running?.id === id) await this.end(id);
    await this.remove(id);
  }

  /** How much sound came: none too where the file was never made. Any other trouble is an error, not "none". */
  private async bytesOf(id: string): Promise<number> {
    try {
      return (await stat(this.sound(id))).size;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return 0;
      throw e;
    }
  }

  /** Recordings that are still lying here and are not being made now. */
  async left(): Promise<LeftRecording[]> {
    const names = await readdir(this.folder).catch(() => []);
    // Facts that were being written when Aven was killed. Those written before stand whole beside them.
    for (const name of names)
      if (/^(.*)\.json\.part$/.exec(name)?.[1]?.match(ID))
        await rm(path.join(this.folder, name), { force: true }).catch(() => undefined);
    const ids = new Set(names.map((n) => n.replace(/\.(webm|json)$/, '')).filter((n) => ID.test(n)));
    const out: LeftRecording[] = [];
    for (const id of ids) {
      if (id === this.running?.id) continue;
      try {
        // Stopped before the first sound came: there is nothing to keep. One that only cannot be looked at now is
        // left where it is, for the next start.
        if (!(await this.bytesOf(id))) {
          await this.remove(id);
          continue;
        }
        const { noteId, notebookId, name, startedAt } = await this.facts(id);
        out.push({ id, noteId, notebookId, name, startedAt });
      } catch {
        // The others are told all the same.
      }
    }
    return out.sort((a, b) => a.startedAt - b.startedAt);
  }
}
