/* The newest value of one key in a LevelDB folder, the form in which Chromium keeps `Local Storage`, worked out from
   the bytes of its files. Nothing is opened as a database and nothing is written, so no copy is ever made of what
   is read: it holds a key of an outside service.

   A database is its `.log` files (writes not yet sorted) and its tables (`.ldb`, `.sst`). Every write has a number;
   the highest number of a key says what it is now, also that it was removed. A part that is cut off or damaged is
   passed over. The forms are those of LevelDB's own `doc/log_format.md` and `table_format.md`, and of Snappy. */

export interface LevelFile {
  name: string;
  bytes: Buffer;
}

interface Found {
  /** The number of the newest write of the key that was seen; -1: none. */
  at: number;
  /** Null: it was removed. */
  value: Buffer | null;
}

const LOG_BLOCK = 32_768;
const MAGIC = Buffer.from('57fb808b247547db', 'hex');
const FOOTER = 48;
/** No value that is looked for is nearly this long; a length beyond it says the bytes are not what they seem. */
const MOST = 1 << 26;

/** A number written seven bits to a byte. */
function varint(b: Buffer, at: number): [number, number] {
  let value = 0;
  for (let shift = 0; shift <= 63; shift += 7) {
    const byte = b[at];
    if (byte === undefined) break;
    at += 1;
    value += (byte & 0x7f) * 2 ** shift;
    if (byte < 0x80) return [value, at];
  }
  throw new Error('cut off');
}

const slice = (b: Buffer, at: number, length: number): Buffer => {
  if (length > MOST || at + length > b.length) throw new Error('cut off');
  return b.subarray(at, at + length);
};

export function unsnappy(packed: Buffer): Buffer {
  let [length, at] = varint(packed, 0);
  if (length > MOST) throw new Error('too long');
  const out = Buffer.alloc(length);
  let filled = 0;
  while (at < packed.length) {
    const tag = packed[at]!;
    at += 1;
    const kind = tag & 3;
    if (kind === 0) {
      let n = tag >> 2;
      if (n >= 60) {
        const bytes = n - 59;
        n = slice(packed, at, bytes).readUIntLE(0, bytes);
        at += bytes;
      }
      const literal = slice(packed, at, n + 1);
      if (filled + literal.length > length) throw new Error('too much');
      literal.copy(out, filled);
      at += n + 1;
      filled += n + 1;
      continue;
    }
    const size = kind === 1 ? 1 : kind === 2 ? 2 : 4;
    const n = kind === 1 ? ((tag >> 2) & 7) + 4 : (tag >> 2) + 1;
    const offset = slice(packed, at, size).readUIntLE(0, size) + (kind === 1 ? (tag >> 5) << 8 : 0);
    at += size;
    if (!offset || offset > filled || filled + n > length) throw new Error('out of place');
    // Byte by byte: the copy may run into what it is writing.
    for (let i = 0; i < n; i += 1, filled += 1) out[filled] = out[filled - offset]!;
  }
  if (filled !== length) throw new Error('cut off');
  return out;
}

const take = (found: Found, at: number, value: Buffer | null) => {
  if (at > found.at) Object.assign(found, { at, value });
};

/** One batch of writes, as it stands in a log. */
function batch(b: Buffer, key: Buffer, found: Found): void {
  let number = b.readUIntLE(0, 6);
  const count = b.readUInt32LE(8);
  let at = 12;
  for (let i = 0; i < count; i += 1, number += 1) {
    const kind = b[at];
    const [keyLength, keyAt] = varint(b, at + 1);
    const name = slice(b, keyAt, keyLength);
    at = keyAt + keyLength;
    let value: Buffer | null = null;
    if (kind === 1) {
      const [valueLength, valueAt] = varint(b, at);
      value = slice(b, valueAt, valueLength);
      at = valueAt + valueLength;
    }
    if (name.equals(key)) take(found, number, value === null ? null : Buffer.from(value));
  }
}

function log(bytes: Buffer, key: Buffer, found: Found): void {
  let parts: Buffer[] = [];
  let at = 0;
  while (at + 7 <= bytes.length) {
    const left = LOG_BLOCK - (at % LOG_BLOCK);
    // What is left of a block that holds no header is filled with nothing.
    if (left < 7) {
      at += left;
      continue;
    }
    const length = bytes.readUInt16LE(at + 4);
    const type = bytes[at + 6]!;
    if (!type || at + 7 + length > bytes.length) return;
    const piece = bytes.subarray(at + 7, at + 7 + length);
    at += 7 + length;
    // 1: the whole of one batch, 2: its first part, 3: a middle one, 4: its last.
    parts = type === 1 || type === 2 ? [piece] : [...parts, piece];
    if (type === 1 || type === 4) {
      try {
        batch(Buffer.concat(parts), key, found);
      } catch {
        // Damaged. What follows may still be whole.
      }
      parts = [];
    }
  }
}

/** The entries of one block of a table: whole keys, each with its value. */
function entries(bytes: Buffer, offset: number, size: number): [Buffer, Buffer][] {
  const packed = slice(bytes, offset, size);
  const how = bytes[offset + size];
  if (how !== 0 && how !== 1) throw new Error('packed in a way that is not known');
  const block = how ? unsnappy(packed) : packed;
  const end = block.length - 4 - 4 * block.readUInt32LE(block.length - 4);
  const out: [Buffer, Buffer][] = [];
  let name = Buffer.alloc(0);
  for (let at = 0; at < end;) {
    const [shared, a] = varint(block, at);
    const [own, b] = varint(block, a);
    const [valueLength, c] = varint(block, b);
    name = Buffer.concat([name.subarray(0, shared), slice(block, c, own)]);
    out.push([name, slice(block, c + own, valueLength)]);
    at = c + own + valueLength;
  }
  return out;
}

function table(bytes: Buffer, key: Buffer, found: Found): void {
  if (bytes.length < FOOTER || !bytes.subarray(-8).equals(MAGIC)) return;
  const footer = bytes.subarray(-FOOTER);
  const [, a] = varint(footer, 0);
  const [, b] = varint(footer, a);
  const [offset, c] = varint(footer, b);
  const [size] = varint(footer, c);
  for (const [, handle] of entries(bytes, offset, size)) {
    try {
      const [from, next] = varint(handle, 0);
      const [length] = varint(handle, next);
      for (const [name, value] of entries(bytes, from, length)) {
        // A key in a table ends with eight bytes: what was done, and the number of the write.
        if (name.length !== key.length + 8 || !name.subarray(0, key.length).equals(key)) continue;
        const tail = name.subarray(key.length);
        take(found, tail.readUIntLE(1, 6), tail[0] === 1 ? Buffer.from(value) : null);
      }
    } catch {
      // One damaged block does not hide the others.
    }
  }
}

export function newestValue(files: LevelFile[], key: Buffer): Buffer | null {
  const found: Found = { at: -1, value: null };
  for (const { name, bytes } of files) {
    try {
      if (/\.log$/i.test(name)) log(bytes, key, found);
      else if (/\.(ldb|sst)$/i.test(name)) table(bytes, key, found);
    } catch {
      // A file that cannot be read says nothing.
    }
  }
  return found.value;
}

/** A word of Local Storage: one byte that says how it is written, then the letters. */
export function storageWords(value: Buffer): string {
  return value.subarray(1).toString(value[0] === 0 ? 'utf16le' : 'latin1');
}

/** The key under which Chromium keeps what a page of `origin` stored as `name`. */
export const storageKey = (origin: string, name: string): Buffer => Buffer.from(`_${origin}\0\u0001${name}`, 'latin1');
