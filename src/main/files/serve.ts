/* A recording is given to the player in the parts it asks for, so that it can jump. */

import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Readable } from 'node:stream';

export async function serveInParts(file: string, mime: string, range: string | null): Promise<Response> {
  const size = (await stat(file).catch(() => null))?.size;
  if (size === undefined) return new Response('Not found', { status: 404 });
  const asked = /^bytes=(\d*)-(\d*)$/.exec(range ?? '');
  let from = 0;
  let to = size - 1;
  if (asked && (asked[1] || asked[2])) {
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
  };
  if (asked) headers['Content-Range'] = `bytes ${from}-${to}/${size}`;
  const body = size ? (Readable.toWeb(createReadStream(file, { start: from, end: to })) as ReadableStream) : null;
  return new Response(body, { status: asked ? 206 : 200, headers });
}
