/* Getting a web page, and its pictures, for "Bring in a web page". Only a press of the person calls this.

   http and https only, no cookies sent or kept, no name of who asks. Never an address of this computer or of the
   network it stands in: not the one typed, not one a redirect leads to, and not the address the connection really
   goes to (a name on the web may point at this computer). This goes by Node, not by Chromium, so that the address
   checked is the very one connected to; a computer that reaches the web only through a proxy cannot use it. */

import dns from 'node:dns';
import http, { type IncomingMessage } from 'node:http';
import https from 'node:https';
import { BlockList, isIP, type LookupFunction } from 'node:net';
import type { Readable } from 'node:stream';
import tls from 'node:tls';
import zlib from 'node:zlib';
import type { WebTrouble } from '../../shared/import/web';

export const PAGE_TIME = 20_000;
export const PAGE_MOST = 10 * 1024 * 1024;
const REDIRECTS = 5;

/** This computer, the network it stands in, and every other address that is not a public one of the web. */
const AWAY = new BlockList();
for (const [net, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const)
  AWAY.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [
  ['2001::', 32],
  ['2001:db8::', 32],
  ['2002::', 16],
  ['3fff::', 20],
] as const)
  AWAY.addSubnet(net, bits, 'ipv6');
/** The part of IPv6 that the web's public addresses are given from, and IPv4 written as IPv6. */
const PUBLIC6 = new BlockList();
PUBLIC6.addSubnet('2000::', 3, 'ipv6');
const MAPPED = new BlockList();
MAPPED.addSubnet('::ffff:0:0', 96, 'ipv6');
const SHARED = new BlockList();
SHARED.addSubnet('64:ff9b::', 96, 'ipv6');

/** The IPv4 address inside one of `64:ff9b::/96`: how a network that speaks only IPv6, as many phones' do, writes the
    address of a site that has only IPv4. Null: it is no such address. */
function inside(address: string): string | null {
  if (!SHARED.check(address, 'ipv6')) return null;
  // As the web writes it: the last 32 bits in one or two parts, nothing for zeros.
  const [, after = ''] = new URL(`http://[${address}]/`).hostname.slice(1, -1).split('::');
  const parts = after.split(':').map((p) => parseInt(p || '0', 16));
  const low = parts.at(-1)!;
  const high = parts.length > 1 ? parts.at(-2)! : 0;
  return [high >> 8, high & 255, low >> 8, low & 255].join('.');
}

export function isPublic(address: string): boolean {
  const kind = isIP(address);
  if (kind === 4) return !AWAY.check(address, 'ipv4');
  if (kind !== 6 || address.includes('%')) return false;
  // "::ffff:127.0.0.1" is this computer: BlockList holds it against the IPv4 rules.
  if (MAPPED.check(address, 'ipv6')) return !AWAY.check(address, 'ipv6');
  const old = inside(address);
  if (old) return isPublic(old);
  return PUBLIC6.check(address, 'ipv6') && !AWAY.check(address, 'ipv6');
}

/** A test's small server on this computer: counted only together with `AVEN_PROFILE`, as `AVEN_AI_URL` is. */
export function testOrigin(env: NodeJS.ProcessEnv): string | null {
  if (!env.AVEN_PROFILE || !env.AVEN_WEB_URL) return null;
  try {
    return new URL(env.AVEN_WEB_URL).origin;
  } catch {
    return null;
  }
}

export class WebError extends Error {
  constructor(readonly why: WebTrouble) {
    super(why);
  }
}

/** The address as it may be asked for, or a refusal. */
export function webAddress(text: string, test: string | null): URL {
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new WebError('address');
  }
  if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.username || url.password) throw new WebError('address'); // prettier-ignore
  if (url.origin === test) return url;
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (isIP(host) && !isPublic(host)) throw new WebError('private');
  if (/(^|\.)(localhost|local|internal|home\.arpa)\.?$/i.test(host)) throw new WebError('private');
  return url;
}

export type Resolve = (host: string) => Promise<{ address: string; family: number }[]>;
const system: Resolve = (host) => dns.promises.lookup(host, { all: true, verbatim: true });

/** Looks a name up, and gives the connection only addresses of the public web: if any one of them is not, none. */
export function guardedLookup(resolve: Resolve, allowed: boolean): LookupFunction {
  return (host, options, callback) => {
    resolve(host).then(
      (all) => {
        if (!all.length) return callback(Object.assign(new Error('unreachable'), { code: 'ENOTFOUND' }), '', 4);
        if (!allowed && !all.every((a) => isPublic(a.address)))
          return callback(Object.assign(new WebError('private'), { code: 'EPRIVATE' }), '', 4);
        const first = all[0]!;
        if ((options as { all?: boolean }).all) (callback as unknown as (e: null, a: typeof all) => void)(null, all);
        else callback(null, first.address, first.family);
      },
      (e: NodeJS.ErrnoException) => callback(e, '', 4),
    );
  };
}

let roots: string[] | null = null;
/** The certificates Node brings and those the computer trusts, as a browser does. */
function certificates(): string[] {
  roots ??= [...tls.rootCertificates, ...tls.getCACertificates('system')];
  return roots;
}

export interface Got {
  url: string;
  type: string;
  bytes: Buffer;
}

export interface GetOptions {
  test: string | null;
  /** What is asked for: a page, or a picture. */
  accept: string;
  signal?: AbortSignal;
  time?: number;
  most?: number;
  resolve?: Resolve;
  /** No address without https, also after a redirect. */
  httpsOnly?: boolean;
}

function ask(url: URL, options: GetOptions, signal: AbortSignal): Promise<IncomingMessage> {
  const allowed = url.origin === options.test;
  return new Promise((done, fail) => {
    const via = url.protocol === 'https:' ? https : http;
    const request = via.request(
      url,
      {
        agent: false,
        signal,
        lookup: guardedLookup(options.resolve ?? system, allowed),
        ...(url.protocol === 'https:' ? { ca: certificates() } : {}),
        headers: {
          accept: options.accept,
          'accept-encoding': 'gzip, deflate, br',
          // A browser's words with no name in them: some sites refuse who says nothing.
          'user-agent': 'Mozilla/5.0 (compatible)',
        },
      },
      done,
    );
    // Whatever the lookup said: the address the connection is really on is looked at before anything is sent.
    request.on('socket', (socket) => {
      socket.once('connect', () => {
        if (!allowed && !isPublic(socket.remoteAddress ?? '')) request.destroy(new WebError('private'));
      });
    });
    request.on('error', fail);
    request.end();
  });
}

async function body(response: IncomingMessage, most: number): Promise<Buffer> {
  if (Number(response.headers['content-length'] ?? 0) > most) throw new WebError('large');
  const packed = String(response.headers['content-encoding'] ?? '').toLowerCase();
  let stream: Readable = response;
  if (packed === 'gzip' || packed === 'x-gzip') stream = response.pipe(zlib.createGunzip());
  else if (packed === 'deflate') stream = response.pipe(zlib.createInflate());
  else if (packed === 'br') stream = response.pipe(zlib.createBrotliDecompress());
  else if (packed && packed !== 'identity') throw new WebError('refused');
  if (stream !== response) response.on('error', (e) => stream.destroy(e));
  const parts: Buffer[] = [];
  let size = 0;
  let sent = 0;
  response.on('data', (piece: Buffer) => {
    sent += piece.length;
    if (sent > most) stream.destroy(new WebError('large'));
  });
  for await (const piece of stream) {
    size += (piece as Buffer).length;
    if (size > most) throw new WebError('large');
    parts.push(piece as Buffer);
  }
  return Buffer.concat(parts);
}

/** One address, its redirects followed and each held to the same rules. */
export async function get(address: string, options: GetOptions): Promise<Got> {
  const late = AbortSignal.timeout(options.time ?? PAGE_TIME);
  const signal = options.signal ? AbortSignal.any([options.signal, late]) : late;
  const checked = (url: URL) => {
    if (options.httpsOnly && url.protocol !== 'https:' && url.origin !== options.test) throw new WebError('address');
    return url;
  };
  let url = checked(webAddress(address, options.test));
  try {
    for (let hop = 0; ; hop += 1) {
      const response = await ask(url, options, signal);
      const status = response.statusCode ?? 0;
      if ([301, 302, 303, 307, 308].includes(status)) {
        response.destroy();
        const to = response.headers.location;
        if (!to || hop >= REDIRECTS) throw new WebError('refused');
        url = checked(webAddress(new URL(to, url).href, options.test));
        continue;
      }
      if (status < 200 || status >= 300) {
        response.destroy();
        throw new WebError(status === 404 || status === 410 ? 'gone' : 'refused');
      }
      try {
        return { url: url.href, type: String(response.headers['content-type'] ?? ''), bytes: await body(response, options.most ?? PAGE_MOST) }; // prettier-ignore
      } finally {
        response.destroy();
      }
    }
  } catch (e) {
    if (e instanceof WebError) throw e;
    if ((e as NodeJS.ErrnoException).code === 'EPRIVATE') throw new WebError('private');
    if (late.aborted) throw new WebError('slow');
    if (options.signal?.aborted) throw new WebError('stopped');
    throw new WebError('unreachable');
  }
}
