/* An app that is named by the web address of its own description (a "client ID metadata document"). The description is
   fetched only once the owner asks for that app's code, never because a stranger asked: by the rules of bringing in a web
   page, and more strictly. https only, after every redirect too; only addresses of the public web, never one of this
   computer or its network; 64 KB and 8 seconds at the most. */

import { get, WebError, webAddress } from '../../import/web';
import { redirectOf } from './redirect';

export const DOCUMENT_MOST = 64 * 1024;
export const DOCUMENT_TIME = 8000;

export interface Described {
  name: string;
  redirects: string[];
}

/** The address as a description may be named by: https (or a test's own server), with a path, plain. */
export function clientAddress(given: string, test: string | null): URL | null {
  if (given.length > 500 || !/^[\x21-\x7e]+$/.test(given)) return null;
  let url: URL;
  try {
    url = webAddress(given, test);
  } catch {
    return null;
  }
  if (url.href !== given || url.pathname === '/' || url.hash) return null;
  return url.protocol === 'https:' || url.origin === test ? url : null;
}

export async function describedClient(
  address: string,
  test: string | null,
  fetch: typeof get = get,
): Promise<Described> {
  if (!clientAddress(address, test)) throw new WebError('address');
  const got = await fetch(address, { test, accept: 'application/json', most: DOCUMENT_MOST, time: DOCUMENT_TIME, httpsOnly: true }); // prettier-ignore
  let d: unknown;
  try {
    d = JSON.parse(got.bytes.toString('utf8'));
  } catch {
    throw new WebError('refused');
  }
  const { client_id, client_name, redirect_uris, token_endpoint_auth_method } = (d ?? {}) as Record<string, unknown>;
  // Its own name must be the address it was fetched from, or one app could speak for another.
  if (client_id !== address) throw new WebError('refused');
  if (token_endpoint_auth_method !== undefined && token_endpoint_auth_method !== 'none') throw new WebError('refused');
  if (!Array.isArray(redirect_uris) || redirect_uris.length === 0 || redirect_uris.length > 20) throw new WebError('refused'); // prettier-ignore
  const redirects = redirect_uris.filter((u): u is string => redirectOf(u) !== null);
  if (!redirects.length) throw new WebError('refused');
  return { name: typeof client_name === 'string' ? client_name : '', redirects };
}
