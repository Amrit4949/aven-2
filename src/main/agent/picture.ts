/* A picture for add_picture: from the web by the rules of bringing in a web page, from bytes the app sends, or from a
   file in the owner's own folders. A path that leads anywhere else is refused, by whatever name or link it goes. */

import { readFile, realpath, stat } from 'node:fs/promises';
import path from 'node:path';
import { liesIn } from '../import/walk';
import { Refusal, type Deps, type Input, type Who } from './types';

export const PICTURE_MOST = 20 * 1024 * 1024;
const NOT_THERE = 'That file cannot be read. It must be a picture in the Pictures, Downloads, Desktop or Documents folder.'; // prettier-ignore

/** The file the app means, if it truly lies in one of these folders; its bytes. Said without the path: what an app is
    told goes to its company. */
export async function ownFile(given: string, folders: string[]): Promise<Uint8Array> {
  const no = () => new Refusal(NOT_THERE);
  // A network or device path would talk to another computer, only by looking.
  if (/^[\\/]{2}/.test(given) || /(^|[\\/])\.\.([\\/]|$)/.test(given) || !path.isAbsolute(given)) throw no();
  // "file.png:stream" on Windows names something else than the file.
  if (process.platform === 'win32' && given.indexOf(':', 2) >= 0) throw no();
  const full = path.resolve(given);
  const roots = await Promise.all(folders.map(async (f) => ({ name: path.resolve(f), real: await realpath(f).catch(() => null) }))); // prettier-ignore
  // Looked at only where it is named under one of them: nothing else on the computer is touched.
  if (!roots.some((r) => liesIn(full, r.name) || (r.real !== null && liesIn(full, r.real)))) throw no();
  const real = await realpath(full).catch(() => null);
  // Its true place, after every link and junction, must lie in one of them too.
  if (!real || !roots.some((r) => r.real !== null && liesIn(real, r.real))) throw no();
  const facts = await stat(real).catch(() => null);
  if (!facts?.isFile()) throw no();
  if (facts.size > PICTURE_MOST) throw new Refusal('That picture is larger than 20 MB.');
  return readFile(real).catch(() => {
    throw no();
  });
}

const lastName = (address: string): string => {
  try {
    return decodeURIComponent(new URL(address).pathname.split('/').pop() ?? '');
  } catch {
    return '';
  }
};

export async function pictureBytes(
  deps: Deps,
  who: Who,
  input: Input,
): Promise<{ bytes: Uint8Array; name: string; from?: string }> {
  const given = (['url', 'data', 'file'] as const).filter((k) => input[k] !== undefined);
  if (given.length !== 1) throw new Refusal('Give exactly one of "url", "data" or "file".');
  if (input.url !== undefined) {
    const got = await deps.fetchPicture(String(input.url), who.door === 'online');
    return { bytes: got.bytes, name: lastName(got.url), from: got.url };
  }
  if (input.data !== undefined) {
    const data = String(input.data);
    const bytes = Buffer.from(data, 'base64');
    // What is not base64 is passed over in silence by the reading: then there are too few bytes.
    const pad = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0;
    if (!bytes.length || bytes.length !== Math.floor(((data.length - pad) * 3) / 4))
      throw new Refusal('"data" must be the picture in base64, without line breaks.');
    if (bytes.length > PICTURE_MOST) throw new Refusal('That picture is larger than 20 MB.');
    return { bytes, name: 'picture' };
  }
  const file = String(input.file);
  return { bytes: await ownFile(file, deps.folders()), name: path.basename(file) };
}
