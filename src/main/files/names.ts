/* A file's own name, as it may be written to the disk: the name comes from a note, so it could be anything. */

import path from 'node:path';

/** Signs that turn a name round on screen, so that "gpj.exe" looks like "exe.jpg". */
const TURNING = /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g;
const DEVICES = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;

export function safeName(name: string, fallback = 'file'): string {
  let out = name
    .normalize('NFC')
    .replace(TURNING, '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f<>:"/\\|?*]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[. ]+|[. ]+$/g, '');
  if (!out) return fallback;
  if (DEVICES.test(out)) out = `_${out}`;
  const dot = out.lastIndexOf('.');
  const ext = dot > 0 ? out.slice(dot, dot + 20) : '';
  const stem = ext ? out.slice(0, dot) : out;
  // A name of 200 letters of Hindi is 600 bytes, and too long for a disk.
  const short = [...stem].slice(0, 60).join('');
  return `${short}${ext}`;
}

/** Whether `file` lies in `folder`. Windows takes "library" and "Library" for the same. */
export function within(file: string, folder: string, windows = process.platform === 'win32'): boolean {
  const as = (p: string) => (windows ? path.resolve(p).toLowerCase() : path.resolve(p));
  return as(file).startsWith(as(folder) + path.sep);
}
