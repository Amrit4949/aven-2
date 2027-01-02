/* A recording is given to the player in the parts it asks for, so that it can jump. */

import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Readable } from 'node:stream';

/** A file of the library opened as a page, not shown in one, could run what is written in it (an SVG may hold a
    script): nothing in it runs, asks for anything, or counts as Aven's own page. Every file of the library is given
    with this rule, whole or in parts. */
export const FILE_CSP = "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:";

export async function serveInParts(file: string, mime: string, range: string | null): Promise<Response> {
  const size = (await stat(file).catch(() => null))?.size;
  if (size === undefined) return new Response('Not found', { status: 404 });
  // One stretch, with a beginning or an end. Several at once, or what is no stretch at all, get the whole file.
  const asked = /^bytes=(?!-$)(\d*)-(\d*)$/.exec(range ?? '');
  let from = 0;
  let to = size - 1;
  if (asked) {
    if (asked[1]) {
      from = Number(asked[1]);
      if (asked[2]) to = Math.min(to, Number(asked[2]));
    } else from = Math.max(0, size - Number(asked[2]));
    if (from > to) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  }
  const headers: Record<string, string> = {
    'Content-Type': mime,
    'Content-Length': String(size ? to - from + 1 : 0),
    'Accept-Ranges': 'bytes',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': FILE_CSP,
  };
  if (asked) headers['Content-Range'] = `bytes ${from}-${to}/${size}`;
  const body = size ? (Readable.toWeb(createReadStream(file, { start: from, end: to })) as ReadableStream) : null;
  return new Response(body, { status: asked ? 206 : 200, headers });
}
