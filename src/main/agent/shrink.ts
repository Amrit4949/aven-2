/* A picture of a note as an AI app is shown it: at most 1600 px on its long side. One that is small enough goes as it
   is. A PNG or JPEG of up to a million dots is made smaller by Electron's `nativeImage` in the main process; a larger one,
   one that a camera turned, or a kind `nativeImage` cannot read, in a window that is on no screen, as `nativeImage`
   would hold the app for long over it. What goes is under 900,000 letters: Claude's app takes no larger answer
   (about 1 MB, as its users report it). */

import { BrowserWindow, nativeImage } from 'electron';
import { readFile, stat } from 'node:fs/promises';
import type { Answer } from './types';

export const SIDE = 1600;
/** Larger files are made smaller, whatever their size in px. */
const PLAIN_BYTES = 600_000;
/** The longest a picture may be in base64. */
export const SENT_MOST = 900_000;
/** Tried in turn until a picture is small enough: a large one of much detail is made rougher, then smaller. */
const TRIES = [[SIDE, 0.85], [SIDE, 0.6], [1200, 0.6], [900, 0.5], [600, 0.5]] as const; // prettier-ignore
/** Up to so many dots the main process does it itself; above, it would hold the app for more than a moment. At 1.8
    million it held GitHub's Windows machine for 44 to 56 ms, and 50 is the most. */
const OWN_DOTS = 1_000_000;
const SENDABLE = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'] as const;

/** A camera says in its JPEG which way up it was held; the window reads that, `nativeImage` does not. */
function turned(b: Uint8Array): boolean {
  let i = 2;
  while (i + 4 < b.length && b[i] === 0xff) {
    const size = (b[i + 2]! << 8) | b[i + 3]!;
    if (b[i + 1] === 0xe1) {
      const tiff = Buffer.from(b.subarray(i + 10, i + 2 + size));
      const little = tiff.toString('latin1', 0, 2) === 'II';
      const u16 = (at: number) => (little ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at));
      const u32 = (at: number) => (little ? tiff.readUInt32LE(at) : tiff.readUInt32BE(at));
      try {
        const dir = u32(4);
        for (let k = 0; k < u16(dir); k += 1)
          if (u16(dir + 2 + k * 12) === 0x0112) return u16(dir + 2 + k * 12 + 8) > 1;
      } catch {
        return true;
      }
      return false;
    }
    if (b[i + 1] === 0xda) break;
    i += 2 + size;
  }
  return false;
}

const picture = (bytes: Uint8Array, mime: (typeof SENDABLE)[number]): Answer['picture'] => ({
  mime,
  data: Buffer.from(bytes).toString('base64'),
});

/** Runs in the hidden window, on an empty page (`aven://look/`): the picture is shown there as a picture, never opened as
    a page, so nothing written in it can run. Answers JPEG in base64, on white where it was see-through. */
const DRAW = `async (id, side, quality) => {
  const picture = (globalThis.picture ??= Object.assign(new Image(), { src: '/file/' + id }));
  await picture.decode();
  const part = Math.min(1, side / Math.max(picture.naturalWidth, picture.naturalHeight));
  const width = Math.max(1, Math.round(picture.naturalWidth * part));
  const height = Math.max(1, Math.round(picture.naturalHeight * part));
  const canvas = new OffscreenCanvas(width, height);
  const draw = canvas.getContext('2d');
  draw.fillStyle = '#ffffff';
  draw.fillRect(0, 0, width, height);
  draw.imageSmoothingQuality = 'high';
  draw.drawImage(picture, 0, 0, width, height);
  const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/jpeg', quality })).arrayBuffer());
  let text = '';
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(text);
}`;

async function inWindow(id: string): Promise<Answer['picture'] | null> {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
  try {
    await win.loadURL('aven://look/');
    for (const [side, quality] of TRIES) {
      const data = (await win.webContents.executeJavaScript(
        `(${DRAW})(${JSON.stringify(id)}, ${side}, ${quality})`,
      )) as string;
      if (data.length <= SENT_MOST) return { mime: 'image/jpeg', data };
    }
    return null;
  } catch {
    return null;
  } finally {
    win.destroy();
  }
}

export async function shrink(id: string, mime: string, file: string, width: number | null, height: number | null): Promise<Answer['picture'] | null> {
  const size = (await stat(file)).size;
  const long = Math.max(width ?? Infinity, height ?? Infinity);
  const plain = SENDABLE.find((m) => m === mime);
  if (plain && long <= SIDE && size <= PLAIN_BYTES) return picture(await readFile(file), plain);
  const dots = width && height ? width * height : Infinity;
  // A PNG that is large as a file would come out too long again, after the main process had worked on it for nothing.
  if ((mime === 'image/jpeg' || (mime === 'image/png' && size <= PLAIN_BYTES)) && dots <= OWN_DOTS) {
    const bytes = await readFile(file);
    if (mime === 'image/png' || !turned(bytes)) {
      const read = nativeImage.createFromBuffer(bytes);
      if (!read.isEmpty()) {
        const part = Math.min(1, SIDE / Math.max(width!, height!));
        const small = part < 1 ? read.resize({ width: Math.round(width! * part), height: Math.round(height! * part), quality: 'good' }) : read; // prettier-ignore
        // A see-through PNG stays PNG, so that nothing turns black.
        const made = mime === 'image/png' ? picture(small.toPNG(), 'image/png') : picture(small.toJPEG(85), 'image/jpeg'); // prettier-ignore
        if (made && made.data.length <= SENT_MOST) return made;
      }
    }
  }
  return inWindow(id);
} // prettier-ignore
