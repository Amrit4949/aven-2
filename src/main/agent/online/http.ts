/* The online door's own small web server, on this computer only (127.0.0.1): Tailscale's Funnel brings the owner's
   address to it. Each request is held, before anything of it is parsed, against: the one Host and Origin it may have,
   its size, how long it takes to arrive, and how many came within a minute. What needs a token is answered with 401 and
   nothing more without one. Nothing of a request is written down. */

import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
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

/** A minute's worth of each kind of request from strangers, in all: behind Funnel they all come from one place. */
export const PER_MINUTE = {
  about: 120,
  register: 10,
  page: 20,
  form: 30,
  token: 20,
  noToken: 60,
  /** And of each app that was let in, by its sign-in. */
  app: 60,
};

export class Limits {
  private times = new Map<string, number[]>();
  constructor(private readonly now: () => number = Date.now) {}

  /** False: that is too many within this minute. */
  take(key: string, most: number): boolean {
    const t = this.now();
    const had = (this.times.get(key) ?? []).filter((at) => at > t - 60_000);
    const ok = had.length < most;
    if (ok) had.push(t);
    this.times.set(key, had);
    if (this.times.size > 200)
      for (const [k, v] of this.times) if (!v.some((at) => at > t - 60_000)) this.times.delete(k);
    return ok;
  }
}

export interface HttpOptions {
  signIn: SignInDoor;
  /** Which sign-in an access token for this door belongs to; null: none. */
  signinOf: (token: string) => string | null;
  /** Answers one message of the protocol of an app that was let in. */
  message: (signin: string, headers: Record<string, string>, message: unknown) => Promise<Reply>;
  /** The Host and Origin values that are answered just now. */
  hosts: () => string[];
  origins: () => string[];
  base: () => string;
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
function bodyOf(request: IncomingMessage, most: number): Promise<string | null> {
  return new Promise((done, fail) => {
    if (Number(request.headers['content-length'] ?? 0) > most) return done(null);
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

  constructor(private readonly options: HttpOptions) {
    this.limits = new Limits(options.now);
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
    server.maxConnections = 100;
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
    /** A status and nothing more. */
    const no = (status: number, headers: Record<string, string> = {}) => {
      this.send(response, { status, headers, body: '' });
      if (request.complete) return;
      request.resume();
      const cut = setTimeout(() => request.socket.destroy(), REFUSED_TIME);
      cut.unref();
      request.once('end', () => clearTimeout(cut));
    };
    try {
      await this.route(request, response, no);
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
  ): Promise<void> {
    const target = request.url ?? '';
    if (!target.startsWith('/') || target.length > ADDRESS_MOST) return no(414);
    const hosts = request.rawHeaders.filter((h, i) => i % 2 === 0 && h.toLowerCase() === 'host');
    if (hosts.length !== 1) return no(400);
    if (!this.options.hosts().includes(String(request.headers.host).toLowerCase())) return no(421);
    const origin = request.headers.origin;
    if (origin !== undefined && !this.options.origins().includes(origin)) return no(403);

    const url = new URL(target, 'http://door.invalid');
    const method = request.method ?? '';
    const type = request.headers['content-type'] ?? '';
    const slow = (kind: keyof typeof PER_MINUTE) => !this.limits.take(kind, PER_MINUTE[kind]);
    const tooMany = () => no(429, { 'Retry-After': '60' });
    const signIn = this.options.signIn;
    const page = (reply: Reply) => this.send(response, reply);

    if (url.pathname === '/mcp') return this.protocol(request, response, no);

    if (url.pathname === '/.well-known/oauth-protected-resource/mcp' || url.pathname === '/.well-known/oauth-protected-resource') {
      if (method !== 'GET') return no(405, { Allow: 'GET' });
      return slow('about') ? tooMany() : page(signIn.resourceAbout());
    } // prettier-ignore
    if (url.pathname === '/.well-known/oauth-authorization-server') {
      if (method !== 'GET') return no(405, { Allow: 'GET' });
      return slow('about') ? tooMany() : page(signIn.serverAbout());
    }
    if (url.pathname === '/register') {
      if (method !== 'POST') return no(405, { Allow: 'POST' });
      if (slow('register')) return tooMany();
      if (!JSON_TYPE.test(type)) return no(415);
      const body = await bodyOf(request, SIGN_IN_MOST);
      return body === null ? no(413) : page(signIn.register(body));
    }
    if (url.pathname === '/authorize') {
      if (method === 'GET') return slow('page') ? tooMany() : page(signIn.ask(url.searchParams));
      if (method !== 'POST') return no(405, { Allow: 'GET, POST' });
      if (slow('form')) return tooMany();
      if (!FORM_TYPE.test(type)) return no(415);
      const body = await bodyOf(request, FORM_MOST);
      return body === null ? no(413) : page(signIn.answer(new URLSearchParams(body)));
    }
    if (url.pathname === '/token') {
      if (method !== 'POST') return no(405, { Allow: 'POST' });
      if (!FORM_TYPE.test(type)) return no(415);
      const body = await bodyOf(request, SIGN_IN_MOST);
      if (body === null) return no(413);
      const params = new URLSearchParams(body);
      // One that carries what Aven gave is not held back by strangers' requests.
      if (!signIn.knows(params) && slow('token')) return tooMany();
      return page(signIn.token(params, request.headers.authorization));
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
      if (!this.limits.take('noToken', PER_MINUTE.noToken)) return no(429, { 'Retry-After': '60' });
      const about = `${this.options.base()}/.well-known/oauth-protected-resource/mcp`;
      const error = request.headers.authorization ? ', error="invalid_token"' : '';
      return no(401, { 'WWW-Authenticate': `Bearer resource_metadata="${about}"${error}` });
    }
    if (!this.limits.take(`app:${signin}`, this.options.perApp ?? PER_MINUTE.app)) return no(429, { 'Retry-After': '30' }); // prettier-ignore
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
    // Disconnected, or gone offline, while it ran.
    if (this.options.signinOf(given!) !== signin) return no(401);
    this.send(response, reply);
  }
}
