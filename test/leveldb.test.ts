/* The reader of one value out of the old Aven's Local Storage, on files built here byte by byte. The app test
   `helperKey.mjs` reads files that Chromium wrote itself. */

import { describe, expect, it } from 'vitest';
import { newestValue, storageKey, storageWords, unsnappy } from '../src/main/old/leveldb';

const varint = (n: number): Buffer => {
  const out: number[] = [];
  do {
    out.push((n % 128) | (n >= 128 ? 128 : 0));
    n = Math.floor(n / 128);
  } while (n);
  return Buffer.from(out);
};
const sized = (b: Buffer) => Buffer.concat([varint(b.length), b]);
const le = (n: number, bytes: number) => {
  const b = Buffer.alloc(bytes);
  b.writeUIntLE(n, 0, Math.min(bytes, 6));
  return b;
};

type Write = [key: Buffer, value: Buffer | null];
const batch = (number: number, writes: Write[]) =>
  Buffer.concat([
    le(number, 8),
    le(writes.length, 4),
    ...writes.map(([k, v]) => Buffer.concat([Buffer.from([v ? 1 : 0]), sized(k), ...(v ? [sized(v)] : [])])),
  ]);

/** Batches as a log holds them, cut into blocks of 32 KB. The check sum is not looked at, and left empty. */
function log(...batches: Buffer[]): Buffer {
  const out: Buffer[] = [];
  let at = 0;
  const push = (b: Buffer) => {
    out.push(b);
    at += b.length;
  };
  for (const whole of batches) {
    let rest = whole;
    let first = true;
    do {
      let left = 32_768 - (at % 32_768);
      if (left < 7) {
        push(Buffer.alloc(left));
        left = 32_768;
      }
      const piece = rest.subarray(0, left - 7);
      rest = rest.subarray(piece.length);
      const type = first ? (rest.length ? 2 : 1) : rest.length ? 3 : 4;
      push(Buffer.concat([Buffer.alloc(4), le(piece.length, 2), Buffer.from([type]), piece]));
      first = false;
    } while (rest.length);
  }
  return Buffer.concat(out);
}

/** Snappy that only says its bytes as they are. */
const literals = (b: Buffer) =>
  Buffer.concat([
    varint(b.length),
    ...Array.from({ length: Math.ceil(b.length / 60) }, (_, i) => {
      const piece = b.subarray(i * 60, i * 60 + 60);
      return Buffer.concat([Buffer.from([(piece.length - 1) << 2]), piece]);
    }),
  ]);

const block = (entries: [Buffer, Buffer][]) =>
  Buffer.concat([
    ...entries.map(([k, v]) => Buffer.concat([varint(0), varint(k.length), varint(v.length), k, v])),
    le(0, 4),
    le(1, 4),
  ]);

/** A table with one block of data, packed or not. */
function table(number: number, writes: Write[], packed: boolean): Buffer {
  const data = block(
    writes.map(([k, v]) => [Buffer.concat([k, Buffer.from([v ? 1 : 0]), le(number, 7)]), v ?? Buffer.alloc(0)]),
  );
  const stored = packed ? literals(data) : data;
  const trailer = (how: number) => Buffer.from([how, 0, 0, 0, 0]);
  const handle = (offset: number, size: number) => Buffer.concat([varint(offset), varint(size)]);
  const index = block([[Buffer.from('z'), handle(0, stored.length)]]);
  const indexAt = stored.length + 5;
  const footer = Buffer.alloc(48);
  Buffer.concat([handle(0, 0), handle(indexAt, index.length)]).copy(footer);
  Buffer.from('57fb808b247547db', 'hex').copy(footer, 40);
  return Buffer.concat([stored, trailer(packed ? 1 : 0), index, trailer(0), footer]);
}

const KEY = storageKey('app://aven', 'aven_gemini_config');
const OTHER = storageKey('app://aven', 'aven.theme');
const value = (text: string) => Buffer.concat([Buffer.from([1]), Buffer.from(text, 'latin1')]);
const read = (...files: [string, Buffer][]) => {
  const found = newestValue(
    files.map(([name, bytes]) => ({ name, bytes })),
    KEY,
  );
  return found ? storageWords(found) : null;
};

describe('Local Storage', () => {
  it('names a value as Chromium does', () => {
    expect(KEY.toString('latin1')).toBe('_app://aven\u0000\u0001aven_gemini_config');
    expect(storageWords(value('{"a":1}'))).toBe('{"a":1}');
    expect(storageWords(Buffer.concat([Buffer.from([0]), Buffer.from('कुंजी', 'utf16le')]))).toBe('कुंजी');
  });

  it('gives the newest value, from a log or a table', () => {
    expect(read()).toBeNull();
    expect(read(['000003.log', log(batch(1, [[OTHER, value('x')]]))])).toBeNull();
    expect(read(['000003.log', log(batch(1, [[KEY, value('one')]]), batch(2, [[KEY, value('two')]]))])).toBe('two');
    for (const packed of [false, true]) {
      const old: [string, Buffer] = ['000005.ldb', table(7, [[KEY, value('in a table')]], packed)];
      expect(read(old)).toBe('in a table');
      expect(read(old, ['000006.log', log(batch(8, [[KEY, value('written since')]]))])).toBe('written since');
      // A log that was sorted into the table may lie there still: the table's number is higher.
      expect(read(['000003.log', log(batch(6, [[KEY, value('before')]]))], old)).toBe('in a table');
    }
  });

  it('knows that a value was removed', () => {
    const old: [string, Buffer] = ['000005.ldb', table(7, [[KEY, value('gone soon')]], false)];
    expect(read(old, ['000006.log', log(batch(8, [[KEY, null]]))])).toBeNull();
    expect(read(['000005.ldb', table(9, [[KEY, null]], false)], ['000003.log', log(batch(8, [[KEY, value('x')]]))])).toBeNull(); // prettier-ignore
  });

  it('puts together what runs over blocks', () => {
    const long = 'k'.repeat(70_000);
    const writes = log(batch(1, [[OTHER, value('a'.repeat(32_740))]]), batch(2, [[KEY, value(long)]]));
    expect(read(['000003.log', writes])).toBe(long);
  });

  it('passes over what is cut off or damaged, and keeps what is whole', () => {
    const whole = log(batch(1, [[KEY, value('whole')]]), batch(2, [[KEY, value('the next')]]));
    expect(read(['000003.log', whole.subarray(0, whole.length - 3)])).toBe('whole');
    expect(read(['000004.log', Buffer.from('not a log at all, only words')], ['000003.log', whole])).toBe('the next');
    const bad = table(7, [[KEY, value('x')]], true);
    bad.fill(0xff, 0, 6);
    expect(read(['000005.ldb', bad], ['000003.log', whole])).toBe('the next');
    for (const size of [0, 3, 47, 48, 60]) expect(read(['000005.ldb', bad.subarray(bad.length - size)])).toBeNull();
    for (let i = 0; i < 400; i += 1) {
      const noise = Buffer.from(
        Array.from({ length: 200 }, (_, k) => (Math.imul(i * 257 + k, 2654435761) >>> 24) & 255),
      );
      expect(() => read(['a.log', noise], ['b.ldb', Buffer.concat([noise, bad.subarray(-48)])])).not.toThrow();
    }
  });

  it('unpacks Snappy, copies too', () => {
    // "abcd" said once, then copied: from four back eight long (it runs into itself), and again with two bytes of place.
    const packed = Buffer.from([16, 3 << 2, 97, 98, 99, 100, ((8 - 4) << 2) | 1, 4, ((4 - 1) << 2) | 2, 8, 0]);
    expect(unsnappy(packed).toString()).toBe('abcdabcdabcdabcd');
    expect(() => unsnappy(Buffer.from([4, ((4 - 4) << 2) | 1, 9]))).toThrow();
    expect(() => unsnappy(Buffer.from([200, 1, 0]))).toThrow();
  });
});
