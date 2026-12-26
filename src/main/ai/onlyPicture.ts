/* A picture without what a camera or a program wrote beside it: the place and time it was taken, the name of the
   camera, titles, a small picture of an earlier state. The box says "this picture", so nothing else may go. What
   is seen is not touched: no pixel is made anew. Kept are the colours it was made for and how far it is turned. */

import { crc32 } from 'node:zlib';

const TURNED = 0x0112;

/** How far the picture is turned (1 to 8), out of its Exif part; 1: not at all, or it does not say. */
function turnOf(tiff: Buffer): number {
  try {
    const little = tiff.toString('latin1', 0, 2) === 'II';
    const n16 = (at: number) => (little ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at));
    const first = little ? tiff.readUInt32LE(4) : tiff.readUInt32BE(4);
    for (let i = 0; i < n16(first); i += 1) {
      const at = first + 2 + i * 12;
      const turn = n16(at + 8);
      if (n16(at) === TURNED) return turn >= 1 && turn <= 8 ? turn : 1;
    }
  } catch {
    // Cut off: it says nothing.
  }
  return 1;
}

/** An Exif part that says only this. */
function onlyTurn(turn: number): Buffer {
  const tiff = Buffer.alloc(26);
  tiff.write('MM', 0, 'latin1');
  tiff.writeUInt16BE(42, 2);
  tiff.writeUInt32BE(8, 4);
  tiff.writeUInt16BE(1, 8);
  tiff.writeUInt16BE(TURNED, 10);
  tiff.writeUInt16BE(3, 12); // a short number
  tiff.writeUInt32BE(1, 14); // one of them
  tiff.writeUInt16BE(turn, 18);
  return tiff;
}

const EXIF = 'Exif\0\0';

function jpeg(b: Buffer): Buffer | null {
  const out: Buffer[] = [b.subarray(0, 2)];
  let turn = 1;
  let at = 2;
  for (;;) {
    if (b[at] !== 0xff) return null;
    while (b[at + 1] === 0xff) at += 1; // filling
    const marker = b[at + 1];
    if (marker === undefined) return null;
    if (marker === 0xd9) {
      out.push(b.subarray(at, at + 2)); // the end: what a telephone hangs on after it stays here
      break;
    }
    if (at + 4 > b.length) return null;
    let end = at + 2 + b.readUInt16BE(at + 2);
    if (end > b.length) return null;
    const name = b.toString('latin1', at + 4, Math.min(end, at + 16));
    if (marker === 0xda) {
      // The picture itself: up to the next marker that is not part of it. One cut off at the end is shown too.
      while (end < b.length && !(b[end] === 0xff && b[end + 1] !== 0 && !(b[end + 1]! >= 0xd0 && b[end + 1]! <= 0xd7)))
        end += 1;
      out.push(b.subarray(at, end));
      if (end + 1 >= b.length) break;
    } else if (marker === 0xe0 && name.startsWith('JFIF\0') && end >= at + 18) {
      const part = Buffer.from(b.subarray(at, at + 18));
      part.writeUInt16BE(16, 2);
      part.fill(0, 16); // without the small picture it may hold
      out.push(part);
    } else if (marker === 0xe1 && name.startsWith(EXIF)) turn = turnOf(b.subarray(at + 10, end));
    else {
      const beside = (marker >= 0xe0 && marker <= 0xef) || marker === 0xfe;
      const needed = marker === 0xee || (marker === 0xe2 && name.startsWith('ICC_PROFILE')); // both are about colour
      if (!beside || needed) out.push(b.subarray(at, end));
    }
    at = end;
  }
  if (turn !== 1) {
    const body = Buffer.concat([Buffer.from(EXIF, 'latin1'), onlyTurn(turn)]);
    const head = Buffer.from([0xff, 0xe1, 0, body.length + 2]);
    out.splice(1, 0, head, body);
  }
  return Buffer.concat(out);
}

const PNG = ['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'cICP', 'sBIT', 'bKGD', 'pHYs'];

function chunk(name: string, body: Buffer): Buffer {
  const named = Buffer.concat([Buffer.from(name, 'latin1'), body]);
  const ends = Buffer.alloc(8);
  ends.writeUInt32BE(body.length, 0);
  ends.writeUInt32BE(crc32(named), 4);
  return Buffer.concat([ends.subarray(0, 4), named, ends.subarray(4)]);
}

function png(b: Buffer): Buffer | null {
  const out: Buffer[] = [b.subarray(0, 8)];
  for (let at = 8; at + 12 <= b.length;) {
    const end = at + 12 + b.readUInt32BE(at);
    if (end > b.length) return null;
    const name = b.toString('latin1', at + 4, at + 8);
    if (name === 'eXIf') {
      const turn = turnOf(b.subarray(at + 8, end - 4));
      if (turn !== 1) out.push(chunk('eXIf', onlyTurn(turn)));
    } else if (PNG.includes(name)) out.push(b.subarray(at, end));
    if (name === 'IEND') return Buffer.concat(out);
    at = end;
  }
  return null;
}

const WEBP = ['VP8 ', 'VP8L', 'VP8X', 'ALPH', 'ICCP', 'ANIM', 'ANMF'];

function webp(b: Buffer): Buffer | null {
  const out: Buffer[] = [];
  let turn = 1;
  let facts: Buffer | null = null;
  const stop = Math.min(b.length, 8 + b.readUInt32LE(4));
  for (let at = 12; at + 8 <= stop;) {
    const size = b.readUInt32LE(at + 4);
    const end = at + 8 + size + (size % 2);
    if (at + 8 + size > b.length) return null;
    const name = b.toString('latin1', at, at + 4);
    if (name === 'EXIF') {
      const body = b.subarray(at + 8, at + 8 + size);
      turn = turnOf(body.toString('latin1', 0, 6) === EXIF ? body.subarray(6) : body);
    } else if (WEBP.includes(name)) {
      const part = Buffer.from(b.subarray(at, end));
      if (name === 'VP8X') facts = part;
      out.push(part);
    }
    at = end;
  }
  if (!out.length) return null;
  if (facts) {
    facts[8]! &= ~0x0c; // it says no more that Exif and XMP are there
    if (turn !== 1) {
      facts[8]! |= 0x08;
      const body = onlyTurn(turn);
      const head = Buffer.from('EXIF\0\0\0\0', 'latin1');
      head.writeUInt32LE(body.length, 4);
      out.push(head, body);
    }
  }
  const body = Buffer.concat([Buffer.from('WEBP', 'latin1'), ...out]);
  const head = Buffer.from('RIFF\0\0\0\0', 'latin1');
  head.writeUInt32LE(body.length, 4);
  return Buffer.concat([head, body]);
}

/** Null: it is not built as such a picture is, and what is in it cannot be told. It is not sent then. */
export function onlyPicture(b: Buffer): Buffer | null {
  try {
    if (b[0] === 0xff && b[1] === 0xd8) return jpeg(b);
    if (b.toString('latin1', 1, 4) === 'PNG') return png(b);
    if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return webp(b);
  } catch {
    // Cut off in the middle.
  }
  return null;
}
