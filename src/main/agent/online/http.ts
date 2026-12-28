/* The online door's own small web server, on this computer only (127.0.0.1): Tailscale's Funnel brings the owner's
   address to it. Each request is held, before anything of it is parsed, against: the one Host it may have, its Origin,
   its size and how long it takes to arrive. What needs a token is answered with 401 and nothing more without one.
   Nothing of a request is written down.

   Strangers can knock as often as they like, so nothing the owner's own apps need is shared out among all who come:
   what costs no more than a refusal (the metadata, a 401, a bad token) is simply answered, and what is kept or shown to
   the owner (registering, the page, its form) is counted for each address. Funnel names that address: Tailscale itself
   writes "X-Forwarded-For" anew for every request (ipn/ipnlocal/serve.go, version 1.106.8). It is used for sharing out,
   never for letting in: where it is missing, all count as one. */

import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import { isIP, type AddressInfo } from 'node:net';
import { refusalPage } from './page';
import type { SignInDoor, Reply } from './signIn';

export const PROTOCOL_MOST = 1024 * 1024;
const FORM_MOST = 4096;
const SIGN_IN_MOST = 16 * 1024;
const ADDRESS_MOST = 4096;
/** A request must be here whole within so long, its head within less. */
export const HEAD_TIME = 10_000;
export const WHOLE_TIME = 30_000;
/** A sender that was refused may still be sending: what comes is thrown away for this long, then it is cut off. Closed
    at once, Windows resets the connection and the sender never reads why. */
export const REFUSED_TIME = 2000;
/** What a stranger sends must be here whole within so long. */
export const STRANGER_TIME = 10_000;
/** So many connections at once. And so many of them, in all and for each address, may be waiting for more from
    somebody who has shown no token: the rest stay free for the owner's apps. */
export const SOCKETS_MOST = 500;
export const UNFINISHED_MOST = { all: 400, each: 10 };

/** In a minute, from one address; from all together ten times as much. */
export const PER_MINUTE = {
  register: 10,
  page: 20,
  form: 30,
  /** And of each app that was let in, by its sign-in. */
  app: 60,
};

export class Limits {
  private times = new Map<string, number[]>();
  private sweepAt = 200;
  constructor(private readonly now: () => number = Date.now) {}

  private had(key: string): number[] {
    const from = this.now() - 60_000;
    const all = this.times.get(key);
    if (!all) return [];
    while (all.length && all[0]! <= from) all.shift();
    if (!all.length) this.times.delete(key);
    return all;
  }

  /** False: that is too many within this minute, by one of these counts. Only what was let through is counted, and the
      one for all is looked at first: so a flood from any number of addresses leaves nothing behind here. */
  take(...counts: [key: string, most: number][]): boolean {
    if (counts.some(([key, most]) => this.had(key).length >= most)) return false;
    for (const [key] of counts) {
      const had = this.times.get(key);
      if (had) had.push(this.now());
      else this.times.set(key, [this.now()]);
    }
    if (this.times.size > this.sweepAt) {
      for (const key of this.times.keys()) this.had(key);
      this.sweepAt = Math.max(200, this.times.size * 2);
    }
    return true;
  }
  /** How many counts are held, for a test. */
  get size(): number {
    return this.times.size;
  }
}

/** The address a request came from, as Funnel names it: a home's whole network for IPv6. Empty: not known. */
export function cameFrom(header: string | string[] | undefined): string {
  if (typeof header !== 'string') return '';
  const kind = isIP(header);
  if (kind === 4) return header;
  // IPv4 written as IPv6: it is that one address, not one network with all others written so.
  const inner = /^::ffff:([\d.]+)$/i.exec(header)?.[1];
  if (inner && isIP(inner) === 4) return inner;
  if (kind !== 6 || header.includes('%')) return '';
  const [before = '', after] = new URL(`http://[${header}]/`).hostname.slice(1, -1).split('::');
  const had = before ? before.split(':') : [];
  const rest = after ? after.split(':') : [];
  const all = after === undefined ? had : [...had, ...Array<string>(8 - had.length - rest.length).fill('0'), ...rest];
  return `${all.slice(0, 4).join(':')}::`;
}

export interface HttpOptions {
  signIn: SignInDoor;
  /** Which sign-in an access token for this door belongs to; null: none. */
  signinOf: (token: string) => string | null;
  /** Answers one message of the protocol of an app that was let in. */
  message: (signin: string, headers: Record<string, string>, message: unknown) => Promise<Reply>;
  /** The sign-in is still let in, whether or not the token it came with has run out since. */
  stillIn: (signin: string) => boolean;
  /** The Host values that are answered just now. */
  hosts: () => string[];
  /** Whether this Origin is answered where only apps come, not the owner's browser; the door's own always is. */
  appOrigin: (origin: string) => boolean;
  /** A request was refused for the Origin it named. */
  turnedAway: (origin: string) => void;
  base: () => string;
  /** The address a request came from may be believed: it came through Funnel. */
  isPublic: () => boolean;
  /** How many requests of one app a minute; a test may say more. */
  perApp?: number;
  /** How long a request's head and the whole of it may take to arrive; a test may say less. */
  times?: { head: number; whole: number };
  now?: () => number;
  failed: (error: unknown) => void;
}

const JSON_TYPE = /^application\/json(\s*;.*)?$/i;
const FORM_TYPE = /^application\/x-www-form-urlencoded(\s*;.*)?$/i;

/** The body, never more than `most` bytes of it; null: it is larger. */
function bodyOf(request: IncomingMessage, most: number, time?: number): Promise<string | null> {
  return new Promise((done, fail) => {
    if (Number(request.headers['content-length'] ?? 0) > most) return done(null);
    if (time !== undefined) {
      const late = setTimeout(() => request.socket.destroy(), time);
      request.once('close', () => clearTimeout(late));
      request.once('end', () => clearTimeout(late));
    }
    const parts: Buffer[] = [];
    let size = 0;
    request.on('data', (piece: Buffer) => {
      size += piece.length;
      if (size > most) {
        parts.length = 0;
        done(null);
      } else parts.push(piece);
    });
    request.on('end', () => done(size > most ? null : Buffer.concat(parts).toString('utf8')));
    request.on('error', fail);
    // Cut off before its end.
    request.on('close', () => fail(new Error('cut off')));
  });
}

export class DoorServer {
  private server: http.Server | null = null;
  private limits: Limits;
  /** How many requests of strangers wait for more of them, by address, and in all. */
  private unfinished = new Map<string, number>();
  private unfinishedAll = 0;

  constructor(private readonly options: HttpOptions) {
    this.limits = new Limits(options.now);
  }

  /** Counts a stranger's request that is not here whole, until it is or its connection ends. False: too many are. */
  private mayWait(request: IncomingMessage, from: string): boolean {
    if (request.complete) return true;
    const had = this.unfinished.get(from) ?? 0;
    // Where no address is known, all are one, and only the limit for all together holds.
    if (this.unfinishedAll >= UNFINISHED_MOST.all || (from && had >= UNFINISHED_MOST.each)) return false;
    this.unfinished.set(from, had + 1);
    this.unfinishedAll += 1;
    let over = false;
    const end = () => {
      if (over) return;
      over = true;
      this.unfinishedAll -= 1;
      const left = (this.unfinished.get(from) ?? 1) - 1;
      if (left > 0) this.unfinished.set(from, left);
      else this.unfinished.delete(from);
    };
    request.once('end', end);
    request.once('close', end);
    return true;
  }

  get port(): number | null {
    const address = this.server?.address() as AddressInfo | null | undefined;
    return address?.port ?? null;
  }

  /** Listens on this computer only; `port` 0: any that is free. */
  listen(port: number): Promise<number> {
    const server = http.createServer(
      {
        headersTimeout: this.options.times?.head ?? HEAD_TIME,
        requestTimeout: this.options.times?.whole ?? WHOLE_TIME,
        keepAliveTimeout: 5000,
        connectionsCheckingInterval: Math.min(1000, this.options.times?.head ?? HEAD_TIME),
        maxHeaderSize: 16 * 1024,
      },
      (request, response) => void this.serve(request, response),
    );
    server.maxConnections = SOCKETS_MOST;
    server.maxHeadersCount = 64;
    server.on('upgrade', (_request, socket) => socket.destroy());
    server.on('connect', (_request, socket) => socket.destroy());
    return new Promise((done, fail) => {
      server.once('error', fail);
      server.listen({ port, host: '127.0.0.1', exclusive: true }, () => {
        server.removeListener('error', fail);
        server.on('error', (e) => this.options.failed(e));
        this.server = server;
        done((server.address() as AddressInfo).port);
      });
    });
  }

  close(): void {
    this.server?.close();
    this.server?.closeAllConnections();
    this.server = null;
  }

  private send(response: ServerResponse, reply: Reply): void {
    if (response.headersSent || response.destroyed) return;
    response.writeHead(reply.status, {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...reply.headers,
      'Content-Length': Buffer.byteLength(reply.body),
    });
    response.end(reply.body);
  }

  private async serve(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const from = this.options.isPublic() ? cameFrom(request.headers['x-forwarded-for']) : '';
    let counted = false;
    /** Whether more of this request may be waited for; counted once. */
    const wait = () => counted || (counted = this.mayWait(request, from));
    /** A status and nothing more. */
    const no = (status: number, headers: Record<string, string> = {}) => {
      this.send(response, { status, headers, body: '' });
      if (request.complete) return;
      if (!wait()) return void request.socket.destroySoon();
      request.resume();
      const cut = setTimeout(() => request.socket.destroy(), REFUSED_TIME);
      cut.unref();
      request.once('end', () => clearTimeout(cut));
    };
    try {
      await this.route(request, response, no, from, wait);
    } catch {
      // Never the error itself: it may quote what was sent.
      if (!request.destroyed) this.options.failed(new Error('The online door could not answer a request.'));
      no(500);
    }
  }

  private async route(
    request: IncomingMessage,
    response: ServerResponse,
    no: (status: number, headers?: Record<string, string>) => void,
    from: string,
    wait: () => boolean,
  ): Promise<void> {
    const target = request.url ?? '';
    if (!target.startsWith('/') || target.length > ADDRESS_MOST) return no(414);
    const hosts = request.rawHeaders.filter((h, i) => i % 2 === 0 && h.toLowerCase() === 'host');
    if (hosts.length !== 1) return no(400);
    if (!this.options.hosts().includes(String(request.headers.host).toLowerCase())) return no(421);
    // "//" begins an address of its own, which this door has none of; what is no address is none either.
    if (target.startsWith('//') || !URL.canParse(target, 'http://door.invalid')) return no(400);
    const url = new URL(target, 'http://door.invalid');
    const method = request.method ?? '';
    const origin = request.headers.origin;
    const own = origin === this.options.base();
    // The page is for the owner's browser, which names the door itself. Everything else is for the apps' servers: they
    // may name their own site.
    if (origin !== undefined && !own && (url.pathname === '/authorize' || !this.options.appOrigin(origin))) {
      this.options.turnedAway(origin);
      return no(403);
    }
    const type = request.headers['content-type'] ?? '';
    const slow = (kind: 'register' | 'page' | 'form') =>
      !this.limits.take([kind, PER_MINUTE[kind] * 10], [`${kind}:${from}`, PER_MINUTE[kind]]);
    const stranger = (most: number) => bodyOf(request, most, Math.min(STRANGER_TIME, this.options.times?.whole ?? STRANGER_TIME)); // prettier-ignore
    const tooMany = () => no(429, { 'Retry-After': '60' });
    const signIn = this.options.signIn;
    const page = (reply: Reply) => this.send(response, reply);

    if (url.pathname === '/mcp') return this.protocol(request, response, no);

    if (url.pathname === '/.well-known/oauth-protected-resource/mcp' || url.pathname === '/.well-known/oauth-protected-resource') {
      if (method !== 'GET') return no(405, { Allow: 'GET' });
      return page(signIn.resourceAbout());
    } // prettier-ignore
    if (url.pathname === '/.well-known/oauth-authorization-server') {
      if (method !== 'GET') return no(405, { Allow: 'GET' });
      return page(signIn.serverAbout());
    }
    if (url.pathname === '/register') {
      if (method !== 'POST') return no(405, { Allow: 'POST' });
      if (slow('register')) return tooMany();
      if (!JSON_TYPE.test(type)) return no(415);
      if (!wait()) return no(503);
      const body = await stranger(SIGN_IN_MOST);
      return body === null ? no(413) : page(signIn.register(body, from));
    }
    if (url.pathname === '/authorize') {
      if (method === 'GET')
        return page(slow('page') ? refusalPage(429, 'Too many ask just now. Wait a minute, then start again in the app.') : signIn.ask(url.searchParams, from)); // prettier-ignore
      if (method !== 'POST') return no(405, { Allow: 'GET, POST' });
      // A browser always names where a form comes from: one that does not, is not the owner's page.
      if (!own) return no(403);
      if (slow('form')) return tooMany();
      if (!FORM_TYPE.test(type)) return no(415);
      if (!wait()) return no(503);
      const body = await stranger(FORM_MOST);
      return body === null ? no(413) : page(signIn.answer(new URLSearchParams(body)));
    }
    if (url.pathname === '/token') {
      if (method !== 'POST') return no(405, { Allow: 'POST' });
      if (!FORM_TYPE.test(type)) return no(415);
      if (!wait()) return no(503);
      const body = await stranger(SIGN_IN_MOST);
      // Never "too many": what is not good costs a look, and the owner's apps renew here.
      return body === null ? no(413) : page(signIn.token(new URLSearchParams(body), request.headers.authorization));
    }
    return no(404);
  }

  /** The protocol: only with a good token, and nothing is read of the request without one. */
  private async protocol(
    request: IncomingMessage,
    response: ServerResponse,
    no: (status: number, headers?: Record<string, string>) => void,
  ): Promise<void> {
    if (Number(request.headers['content-length'] ?? 0) > PROTOCOL_MOST) return no(413);
    const given = /^Bearer ([A-Za-z0-9_-]{20,200})$/.exec(request.headers.authorization ?? '')?.[1];
    const signin = given ? this.options.signinOf(given) : null;
    if (!signin) {
      // Always 401, never "too many": an app whose token ran out must hear that, or it does not renew it.
      const about = `${this.options.base()}/.well-known/oauth-protected-resource/mcp`;
      const error = request.headers.authorization ? ', error="invalid_token"' : '';
      return no(401, { 'WWW-Authenticate': `Bearer resource_metadata="${about}"${error}` });
    }
    if (!this.limits.take([`app:${signin}`, this.options.perApp ?? PER_MINUTE.app])) return no(429, { 'Retry-After': '30' }); // prettier-ignore
    // No stream of its own is offered, and there are no sessions to end.
    if (request.method !== 'POST') return no(405, { Allow: 'POST' });
    const body = await bodyOf(request, PROTOCOL_MOST);
    if (body === null) return no(413);
    let message: unknown;
    try {
      message = JSON.parse(body);
    } catch {
      return no(400);
    }
    // One message a request (the protocol has no lists of them any more): a list would do many calls for the price of
    // one, past what an app may send in a minute.
    if (Array.isArray(message)) return no(400);
    const headers: Record<string, string> = {};
    for (const name of ['accept', 'content-type', 'mcp-protocol-version']) {
      const value = request.headers[name];
      if (typeof value === 'string') headers[name] = value;
    }
    const reply = await this.options.message(signin, headers, message);
    // Disconnected, or gone offline, while it ran. A token that only ran out meanwhile was good when the call began: told
    // 401 now, the app would renew it and make the same change a second time.
    if (!this.options.stillIn(signin)) return no(401);
    this.send(response, reply);
  }
}
