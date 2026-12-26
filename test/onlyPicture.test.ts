/* A picture goes to the helper without what a camera wrote beside it. Built here part by part; `helperRun.mjs`
   shows that the browser still draws what is sent, turned as before. */

import { describe, expect, it } from 'vitest';
import { onlyPicture } from '../src/main/ai/onlyPicture';

const bytes = (...parts: (string | number[] | Buffer)[]) =>
  Buffer.concat(parts.map((p) => (typeof p === 'string' ? Buffer.from(p, 'latin1') : Buffer.from(p))));
const PLACE = 'the place it was taken';

/** An Exif part that names a place, with how far the picture is turned. */
function exif(turn: number, little: boolean): Buffer {
  const n16 = (n: number) => (little ? [n & 255, n >> 8] : [n >> 8, n & 255]);
  const n32 = (n: number) => (little ? [...n16(n), 0, 0] : [0, 0, ...n16(n)]);
  return bytes(little ? 'II' : 'MM', n16(42), n32(8), n16(2), n16(0x010e), n16(2), n32(PLACE.length), n32(38), n16(0x0112), n16(3), n32(1), n16(turn), n16(0), n32(0), PLACE); // prettier-ignore
}

const part = (marker: number, body: Buffer) => bytes([0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 255], body); // prettier-ignore
const START = Buffer.from([0xff, 0xd8]);
const END = Buffer.from([0xff, 0xd9]);
const TABLE = part(0xdb, bytes([0, 1, 2, 0xff, 0xd9, 3]));
const FRAME = part(0xc2, bytes([8, 0, 1, 0, 1, 1]));
/** Two rounds, as a picture that grows clear in steps has, with bytes in them that look like marks. */
const SCANS = bytes(part(0xda, bytes([1, 1])), [5, 0xff, 0, 6, 0xff, 0xd3, 7], TABLE, part(0xda, bytes([1, 2])), [9, 0xff, 0, 1]); // prettier-ignore
const JFIF = part(0xe0, bytes('JFIF\0', [1, 1, 0, 0, 1, 0, 1, 0, 0]));
const COLOURS = part(0xe2, bytes('ICC_PROFILE\0', [1, 1, 9]));

describe('a photo', () => {
  const beside = [part(0xe1, bytes('http://ns.adobe.com/xap/1.0/\0', PLACE)), part(0xed, bytes(PLACE)), part(0xfe, bytes(PLACE)), part(0xe2, bytes('MPF\0', PLACE))]; // prettier-ignore

  it('loses all that was written beside it, and nothing of itself', () => {
    const clean = bytes(START, JFIF, COLOURS, TABLE, FRAME, SCANS, END);
    expect(onlyPicture(clean)).toEqual(clean);
    const full = bytes(START, JFIF, part(0xe1, bytes('Exif\0\0', exif(1, true))), ...beside, COLOURS, TABLE, FRAME, SCANS, END, PLACE); // prettier-ignore
    expect(onlyPicture(full)).toEqual(clean);
    // The small picture that the first part may hold goes too.
    const small = part(0xe0, bytes('JFIF\0', [1, 1, 0, 0, 1, 0, 1, 1, 2], [1, 2, 3, 4, 5, 6]));
    expect(onlyPicture(bytes(START, small, COLOURS, TABLE, FRAME, SCANS, END))).toEqual(clean);
  });

  it('stays turned as it was', () => {
    for (const little of [true, false]) {
      const sent = onlyPicture(bytes(START, part(0xe1, bytes('Exif\0\0', exif(6, little))), FRAME, SCANS, END))!;
      expect(sent.includes(PLACE)).toBe(false);
      // Read again it says the same, and is not changed any more.
      expect(onlyPicture(sent)).toEqual(sent);
      expect(sent.includes(bytes([0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6]))).toBe(true);
    }
  });

  it('is not sent when it cannot be told what is in it; one cut off at its end is', () => {
    const whole = bytes(START, part(0xe1, bytes(PLACE)), FRAME, SCANS, END);
    for (const at of [2, 4, 10, 30]) expect(onlyPicture(whole.subarray(0, at))).toBeNull();
    expect(onlyPicture(bytes(START, [1, 2, 3], PLACE))).toBeNull();
    expect(onlyPicture(whole.subarray(0, whole.length - 4))?.includes(PLACE)).toBe(false);
    expect(onlyPicture(Buffer.alloc(0))).toBeNull();
    expect(onlyPicture(Buffer.from(PLACE))).toBeNull();
  });
});

describe('a picture of the other two kinds', () => {
  const chunk = (name: string, body: Buffer) => bytes([0, 0, 0, body.length], name, body, [1, 2, 3, 4]);
  const HEAD = bytes([0x89], 'PNG\r\n', [0x1a, 0x0a]);
  const riff = (...parts: Buffer[]) => {
    const body = bytes('WEBP', ...parts);
    return bytes('RIFF', [body.length, 0, 0, 0], body);
  };
  const piece = (name: string, body: Buffer) => bytes(name, [body.length, 0, 0, 0], body, body.length % 2 ? [0] : []);

  it('PNG: only what draws it', () => {
    const own = [chunk('IHDR', Buffer.alloc(13)), chunk('sRGB', bytes([0])), chunk('IDAT', bytes([1, 2]))];
    const clean = bytes(HEAD, ...own, chunk('IEND', bytes()));
    const full = bytes(HEAD, own[0]!, chunk('tEXt', bytes(PLACE)), chunk('eXIf', exif(1, false)), own[1]!, chunk('iTXt', bytes(PLACE)), chunk('tIME', bytes([1])), own[2]!, chunk('IEND', bytes()), PLACE); // prettier-ignore
    expect(onlyPicture(full)).toEqual(clean);
    expect(onlyPicture(clean)).toEqual(clean);
    expect(onlyPicture(full.subarray(0, 60))).toBeNull();
    const turned = onlyPicture(bytes(HEAD, own[0]!, chunk('eXIf', exif(6, true)), own[2]!, chunk('IEND', bytes())))!;
    expect(turned.includes(PLACE)).toBe(false);
    expect(turned.includes('eXIf')).toBe(true);
    expect(onlyPicture(turned)).toEqual(turned);
  });

  it('WebP: the same, and it no longer says that more is there', () => {
    const facts = (flags: number) => piece('VP8X', bytes([flags, 0, 0, 0, 1, 0, 0, 1, 0, 0]));
    const seen = piece('VP8 ', bytes([1, 2, 3]));
    const full = riff(facts(0x1c), seen, piece('EXIF', exif(1, true)), piece('XMP ', bytes(PLACE)));
    expect(onlyPicture(full)).toEqual(riff(facts(0x10), seen));
    const turned = onlyPicture(riff(facts(0x08), seen, piece('EXIF', exif(8, true))))!;
    expect(turned.includes(PLACE)).toBe(false);
    expect(onlyPicture(turned)).toEqual(turned);
    expect(onlyPicture(riff())).toBeNull();
  });
});
