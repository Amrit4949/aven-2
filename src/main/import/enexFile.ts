/* One file of exported notes, read a piece at a time. Each note comes as soon as it is whole, its files already
   written beside the library (or only measured, when nothing is to be written). Memory holds one note's text and one
   piece of the file, however large the file is. */

import { createHash, type Hash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { open, rm, type FileHandle } from 'node:fs/promises';
import { EnexReader, type EnexEvent, type EnexNote } from '../../shared/import/enex';
import { MAX_FILE } from '../../shared/files';

export interface Resource {
  /** By which the note's text names it: the MD5 of its bytes. */
  md5: string;
  /** Its id in the library. */
  id: string;
  size: number;
  mime: string;
  name: string;
  /** Where its bytes lie until they take their place; null when only looked at. */
  part: string | null;
}
export interface EnexItem {
  note: EnexNote;
  resources: Resource[];
  /** Files of the note that are damaged, cut off or too large. */
  damaged: number;
  /** Some letters of it could not be read. */
  letters: boolean;
}

/** Base64 that comes in pieces, strictly: what is no base64 spoils the whole file it belongs to. */
export class Base64 {
  private rest = '';
  private pads = 0;
  bad = false;

  add(piece: string): Buffer {
    const clean = piece.replace(/\s+/g, '');
    if (this.bad || !clean) return Buffer.alloc(0);
    const m = /^([A-Za-z0-9+/]*)(=*)$/.exec(clean);
    if (!m || (this.pads && m[1])) {
      this.bad = true;
      return Buffer.alloc(0);
    }
    this.pads += m[2]!.length;
    const all = this.rest + m[1]!;
    const whole = all.length - (all.length % 4);
    this.rest = all.slice(whole);
    return Buffer.from(all.slice(0, whole), 'base64');
  }

  end(): Buffer {
    const left = this.rest.length;
    if (left === 1 || this.pads > 2 || (this.pads && left + this.pads !== 4)) this.bad = true;
    return this.bad ? Buffer.alloc(0) : Buffer.from(this.rest, 'base64');
  }
}

/** The letters the file is written in, by its first bytes. */
function lettersOf(head: Buffer): string {
  if ((head[0] === 0xff && head[1] === 0xfe) || (head[0] === 0x3c && head[1] === 0)) return 'utf-16le';
  if ((head[0] === 0xfe && head[1] === 0xff) || (head[0] === 0 && head[1] === 0x3c)) return 'utf-16be';
  const said = /<\?xml[^>]*encoding\s*=\s*["']([\w-]+)["']/i.exec(head.toString('latin1', 0, 200))?.[1];
  try {
    const named = said ? new TextDecoder(said).encoding : 'utf-8';
    // A file whose first line could be read as single letters is not written in UTF-16, whatever it says.
    return named.startsWith('utf-16') ? 'utf-8' : named;
  } catch {
    return 'utf-8';
  }
}

interface Writing {
  decode: Base64;
  md5: Hash;
  sha: Hash;
  size: number;
  part: string | null;
  handle: FileHandle | null;
  large: boolean;
}

const rest = () => new Promise<void>((done) => void setImmediate(done));

export interface EnexOptions {
  /** A name for the bytes of a file; null: nothing is written. */
  part: (() => Promise<string>) | null;
  stop: () => boolean;
  /** How many bytes of the file have been read. */
  read: (bytes: number) => void;
}

/** `seen` of the answer is false when nothing in the file is a file of exported notes. */
export async function readEnex(
  file: string,
  options: EnexOptions,
  each: (item: EnexItem) => Promise<void>,
): Promise<{ seen: boolean; stopped: boolean }> {
  const reader = new EnexReader();
  let decoder: InstanceType<typeof TextDecoder> | null = null;
  let resources: Resource[] = [];
  let damaged = 0;
  let writing: Writing | null = null;
  let done = 0;

  const drop = async () => {
    await writing?.handle?.close().catch(() => undefined);
    if (writing?.part) await rm(writing.part, { force: true }).catch(() => undefined);
    writing = null;
  };
  const put = async (w: Writing, bytes: Buffer) => {
    if (!bytes.length || w.large) return;
    w.size += bytes.length;
    if (w.size > MAX_FILE) {
      w.large = true;
      return;
    }
    w.md5.update(bytes);
    w.sha.update(bytes);
    await w.handle?.writeFile(bytes);
  };

  const take = async (e: EnexEvent) => {
    if (e.type === 'data-start') {
      await drop();
      const part = options.part ? await options.part() : null;
      writing = {
        decode: new Base64(),
        md5: createHash('md5'),
        sha: createHash('sha256'),
        size: 0,
        part,
        handle: part ? await open(part, 'w') : null,
        large: false,
      };
    } else if (e.type === 'data') {
      if (writing) await put(writing, writing.decode.add(e.text));
    } else if (e.type === 'resource') {
      const w = writing;
      if (!e.data || !w) {
        damaged += 1;
        return;
      }
      await put(w, w.decode.end());
      if (e.cut || w.decode.bad || w.large || !w.size) {
        damaged += 1;
        await drop();
        return;
      }
      // On the disk before the note that names it is written.
      await w.handle?.sync();
      await w.handle?.close();
      writing = null;
      resources.push({
        md5: w.md5.digest('hex'),
        id: w.sha.digest('hex').slice(0, 32),
        size: w.size,
        mime: e.mime,
        name: e.name,
        part: w.part,
      });
    } else {
      const item = { note: e.note, resources, damaged, letters: `${e.note.title}${e.note.content}`.includes('�') };
      resources = [];
      damaged = 0;
      await each(item);
    }
  };

  const stream = createReadStream(file, { highWaterMark: 256 * 1024 });
  try {
    for await (const chunk of stream) {
      const bytes = chunk as Buffer;
      decoder ??= new TextDecoder(lettersOf(bytes));
      for (const event of reader.push(decoder.decode(bytes, { stream: true }))) {
        if (options.stop()) return { seen: reader.seen, stopped: true };
        await take(event);
      }
      done += bytes.length;
      options.read(done);
      if (options.stop()) return { seen: reader.seen, stopped: true };
      await rest();
    }
    for (const event of [...reader.push(decoder?.decode() ?? ''), ...reader.end()]) await take(event);
    return { seen: reader.seen, stopped: false };
  } finally {
    stream.destroy();
    await drop();
    // Files of a note that never came to be written.
    for (const r of resources) if (r.part) await rm(r.part, { force: true }).catch(() => undefined);
  }
}
