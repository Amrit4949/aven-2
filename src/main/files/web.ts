/* Getting one picture from the web. This runs only when the person pressed "Get it" or "Get all": nothing in
   Aven asks the internet for anything by itself. http and https only, 20 MB and 15 seconds at most. */

import { MAX_WEB, WEB_TIME, type WebWhy } from '../../shared/files';
import { imageOf, type ImageFacts } from './sniff';

export type Fetched = { ok: true; bytes: Uint8Array; facts: ImageFacts } | { ok: false; why: WebWhy };

/** As much of `fetch` as is used. */
export type Fetch = (url: string, init: { signal: AbortSignal }) => Promise<Response>;

const webAddress = (url: string): boolean => {
  try {
    const { protocol } = new URL(url);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
};

async function read(response: Response): Promise<Uint8Array | 'large'> {
  if (Number(response.headers.get('content-length') ?? 0) > MAX_WEB) return 'large';
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > MAX_WEB) {
      void reader.cancel().catch(() => undefined);
      return 'large';
    }
    parts.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const part of parts) {
    all.set(part, at);
    at += part.length;
  }
  return all;
}

export async function getPicture(url: string, fetch: Fetch, time = WEB_TIME): Promise<Fetched> {
  if (!webAddress(url)) return { ok: false, why: 'address' };
  const stop = new AbortController();
  let late: NodeJS.Timeout | undefined;
  const slow = new Promise<Fetched>((done) => {
    late = setTimeout(() => {
      stop.abort();
      done({ ok: false, why: 'slow' });
    }, time);
  });
  const get = async (): Promise<Fetched> => {
    const response = await fetch(url, { signal: stop.signal });
    if (response.url && !webAddress(response.url)) return { ok: false, why: 'address' };
    if (!response.ok) {
      void response.body?.cancel().catch(() => undefined);
      return { ok: false, why: response.status === 404 || response.status === 410 ? 'gone' : 'refused' };
    }
    const bytes = await read(response);
    if (bytes === 'large') return { ok: false, why: 'large' };
    const facts = imageOf(bytes);
    return facts ? { ok: true, bytes, facts } : { ok: false, why: 'not-picture' };
  };
  try {
    return await Promise.race([get(), slow]);
  } catch {
    return { ok: false, why: stop.signal.aborted ? 'slow' : 'unreachable' };
  } finally {
    clearTimeout(late);
  }
}
