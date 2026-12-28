/* Aven as its own sign-in server (OAuth 2.1, as the protocol of 2025-11-25 asks): an app registers itself, or is named
   by the address of its description, or was given an id in Settings; the owner lets it in by typing, on the page it
   opened, the code that Aven's window shows for that very request; it changes that yes into tokens, with PKCE.

   What holds it shut:
     - a code exists only for a request the owner picked in Aven, for two minutes, and five wrong tries end it. A
       stranger can ask to be let in, but no code of theirs exists, and they cannot type at the owner's page: what it
       takes is known only to the browser it was sent to;
     - every yes and code is good once; a renewing token too, but for a moment's grace (`store.ts`): used again after
       it, that app's sign-in ends;
     - registering gives nothing, and is kept in memory only until the owner says yes. */

import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { OAuthClientMetadataSchema } from '@modelcontextprotocol/sdk/shared/auth.js';
import type { WaitingApp, WebDoor } from '../../../shared/agent';
import { WebError } from '../../import/web';
import { appName } from '../appName';
import type { Described } from './cimd';
import { addressSays } from './known';
import { askPage, refusalPage, type Page } from './page';
import { redirectMatches, redirectOf } from './redirect';
import { hashOf, secretText, type Store } from './store';

export const CODE_TIME = 120_000;
export const CODE_TRIES = 5;
/** A request waits so long for the owner. */
export const ASK_TIME = 10 * 60_000;
/** So many requests wait at once; from one address, where it is known, so many: a stranger's flood pushes out its own. */
export const ASKS_MOST = { all: 20, each: 3 };
/** Registrations that nobody has let in yet: so many, for so long. */
export const REGISTERED_MOST = { all: 60, each: 10 };
const REGISTERED_TIME = 30 * 60_000;
/** The yes of the owner, to be changed into tokens: at once. */
export const GRANT_TIME = 60_000;
const SPENT_TIME = 10 * 60_000;

export interface SignInHooks {
  /** The owner let an app in, and it took its tokens. */
  letIn: (signin: string, name: string, client: string, site: string) => void;
  /** A sign-in is over: a token was used twice, or it made room for another. */
  ended: (signin: string) => void;
  /** Something that Settings shows has changed. */
  changed: () => void;
}

export interface SignInOptions {
  store: Store;
  hooks: SignInHooks;
  /** The door's address as it is reached just now, without a path. */
  base: () => string;
  /** Whether this is the address of an app's description, and the fetching of it. */
  isDescription: (clientId: string) => boolean;
  describe: (clientId: string) => Promise<Described>;
  now: () => number;
}

interface Registered {
  name: string;
  redirects: string[];
  secret?: string;
  until: number;
  /** The address it came from; empty: not known. */
  from: string;
}
interface Client {
  kind: 'registered' | 'made' | 'described';
  name: string;
  /** Null: any safe address, checked later or fixed at the first yes. */
  redirects: string[] | null;
}
interface Asked {
  ref: string;
  /** The hash of the value that only the page holds. */
  key: string;
  nonce: string;
  mark: string;
  client: string;
  kind: Client['kind'];
  name: string;
  redirect: string;
  challenge: string;
  state: string | null;
  resource: string;
  until: number;
  from: string;
  /** The hash of the client's secret as it was when it asked, if it has one. */
  secret?: string;
  described: boolean;
  code?: { digits: string; until: number; wrong: number; dead: boolean };
}
interface Grant {
  client: string;
  name: string;
  redirect: string;
  challenge: string;
  resource: string;
  secret?: string;
  until: number;
}

export interface Reply {
  status: number;
  headers: Record<string, string>;
  body: string;
}

const json = (status: number, body: unknown): Reply => ({
  status,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});
/** An error as OAuth writes it, with words that tell a stranger nothing. */
export const oauthError = (status: number, error: string, words: string): Reply =>
  json(status, { error, error_description: words });

const MARK_SIGNS = 'ACDEFGHJKMNPQRTUVWXY34679';
const mark = () => Array.from({ length: 4 }, () => MARK_SIGNS[randomInt(MARK_SIGNS.length)]).join('');
const challengeOf = (verifier: string) => createHash('sha256').update(verifier).digest('base64url');
/** Held against each other as bytes: six Hindi figures are as many signs as six others, and more bytes. */
const sameText = (a: string, b: string) => {
  const [one, two] = [Buffer.from(a), Buffer.from(b)];
  return one.length === two.length && timingSafeEqual(one, two);
};
/** A code as it was typed: spaces between do not count, and figures may be Hindi ones. */
const codeOf = (typed: string) =>
  typed.replace(/\s+/g, '').replace(/[\u0966-\u096f]/g, (c) => String(c.charCodeAt(0) - 0x966));

/** Makes room for one more: first from what the same address has too many of, then from the address that has most, the
    oldest first. So one stranger's flood never pushes out what came from elsewhere. */
function makeRoom<T extends { from: string }>(
  held: Map<string, T>,
  from: string,
  most: { all: number; each: number },
  keep: (key: string, value: T) => boolean = () => false,
): void {
  const of = (address: string) => [...held].filter(([k, v]) => v.from === address && !keep(k, v));
  while (from && of(from).length >= most.each) held.delete(of(from)[0]![0]);
  while (held.size >= most.all) {
    const counts = new Map<string, number>();
    for (const [k, v] of held) if (!keep(k, v)) counts.set(v.from, (counts.get(v.from) ?? 0) + 1);
    const [first] = [...counts].sort((a, b) => b[1] - a[1]);
    held.delete(first ? of(first[0])[0]![0] : held.keys().next().value!);
  }
}
/** A parameter given exactly once; a second one could say something else to another reader. */
const one = (params: URLSearchParams, name: string): string | undefined => {
  const all = params.getAll(name);
  return all.length === 1 ? all[0] : all.length === 0 ? undefined : '';
};
const isSameAddress = (given: string, address: string) => {
  try {
    return new URL(given).href === new URL(address).href;
  } catch {
    return false;
  }
};

export class SignInDoor {
  private registered = new Map<string, Registered>();
  private asks = new Map<string, Asked>();
  private grants = new Map<string, Grant>();
  /** Yeses already changed into tokens, to know a second try for what it is. */
  private spent = new Map<string, { signin: string; until: number }>();

  constructor(private readonly options: SignInOptions) {}

  private now(): number {
    return this.options.now();
  }
  private get store(): Store {
    return this.options.store;
  }
  get resource(): string {
    return `${this.options.base()}/mcp`;
  }

  private drop(): void {
    const t = this.now();
    for (const [k, v] of this.registered) if (v.until <= t) this.registered.delete(k);
    for (const [k, v] of this.asks) if (v.until <= t) this.asks.delete(k);
    for (const [k, v] of this.grants) if (v.until <= t) this.grants.delete(k);
    for (const [k, v] of this.spent) if (v.until <= t) this.spent.delete(k);
  }

  // ---- what stands in the open about the door -----------------------------------------------------

  resourceAbout(): Reply {
    return json(200, {
      resource: this.resource,
      authorization_servers: [this.options.base()],
      bearer_methods_supported: ['header'],
      resource_name: 'Aven',
    });
  }
  serverAbout(): Reply {
    const base = this.options.base();
    return json(200, {
      issuer: base,
      authorization_endpoint: `${base}/authorize`,
      token_endpoint: `${base}/token`,
      registration_endpoint: `${base}/register`,
      response_types_supported: ['code'],
      response_modes_supported: ['query'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      code_challenge_methods_supported: ['S256'],
      token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
      client_id_metadata_document_supported: true,
      authorization_response_iss_parameter_supported: true,
    });
  }

  // ---- registering ----------------------------------------------------------------------------

  register(body: string, from = ''): Reply {
    const bad = (words: string) => oauthError(400, 'invalid_client_metadata', words);
    let given: unknown;
    try {
      given = JSON.parse(body);
    } catch {
      return bad('Send the metadata as JSON.');
    }
    const read = OAuthClientMetadataSchema.safeParse(given);
    if (!read.success) return bad('That is no client metadata.');
    const meta = read.data;
    const redirects = meta.redirect_uris;
    if (!redirects.length || redirects.length > 5 || !redirects.every((u) => redirectOf(u)))
      return oauthError(400, 'invalid_redirect_uri', 'One to five https addresses, or addresses of this computer.');
    const method = meta.token_endpoint_auth_method ?? 'client_secret_basic';
    if (!['none', 'client_secret_post', 'client_secret_basic'].includes(method)) return bad('That way of signing in is not offered.'); // prettier-ignore
    if (meta.grant_types && !meta.grant_types.includes('authorization_code'))
      return bad('Only the authorization code.');
    if (meta.response_types && !meta.response_types.includes('code')) return bad('Only the authorization code.');

    this.drop();
    const asking = new Set([...this.asks.values()].map((a) => a.client));
    makeRoom(this.registered, from, REGISTERED_MOST, (id) => asking.has(id));
    const id = `app-${randomBytes(16).toString('hex')}`;
    const secret = method === 'none' ? undefined : secretText();
    const name = appName(meta.client_name);
    this.registered.set(id, { name, redirects, ...(secret ? { secret: hashOf(secret) } : {}), until: this.now() + REGISTERED_TIME, from }); // prettier-ignore
    return json(201, {
      client_id: id,
      client_id_issued_at: Math.floor(this.now() / 1000),
      ...(secret ? { client_secret: secret, client_secret_expires_at: 0 } : {}),
      client_name: name,
      redirect_uris: redirects,
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: method,
    });
  }

  private client(id: string): Client | null {
    const registered = this.registered.get(id) ?? this.store.known(id);
    if (registered) return { kind: 'registered', name: registered.name, redirects: registered.redirects };
    const made = this.store.made(id);
    if (made) return { kind: 'made', name: made.name, redirects: made.redirect ? [made.redirect] : null };
    if (this.options.isDescription(id)) return { kind: 'described', name: new URL(id).host, redirects: null };
    return null;
  }
  private secretOf(id: string): string | undefined {
    return (this.registered.get(id) ?? this.store.known(id) ?? this.store.made(id))?.secret;
  }

  // ---- the page --------------------------------------------------------------------------------

  /** GET /authorize: the request is held, and the page shows. */
  ask(params: URLSearchParams, from = ''): Page {
    this.drop();
    const no = (words: string) => refusalPage(400, words);
    const clientId = one(params, 'client_id') ?? '';
    const client = clientId && clientId.length <= 500 ? this.client(clientId) : null;
    if (!client) return no('Aven does not know this app. Remove Aven in the app, and add it again.');
    const redirect = one(params, 'redirect_uri') ?? '';
    if (!redirectOf(redirect)) return no('This app named no safe address to send you back to.');
    if (client.redirects && !redirectMatches(redirect, client.redirects))
      return no('This app asks to send you back to another address than the one it is known by.');
    if (one(params, 'response_type') !== 'code') return no('This app asked for something Aven does not give.');
    const challenge = one(params, 'code_challenge') ?? '';
    if (one(params, 'code_challenge_method') !== 'S256' || !/^[A-Za-z0-9_-]{43}$/.test(challenge))
      return no('This app did not ask in a safe way (PKCE with S256).');
    const resource = one(params, 'resource');
    if (resource !== undefined && !isSameAddress(resource, this.resource))
      return no('This app asked for another door than this one.');
    const state = one(params, 'state') ?? null;
    if (state === '' || (state !== null && state.length > 2000))
      return no('This app asked in a way Aven does not take.');

    const t = this.now();
    makeRoom(this.asks, from, ASKS_MOST, (_key, a) => a.code !== undefined && a.code.until > t);
    const request = secretText();
    const secret = this.secretOf(clientId);
    const asked: Asked = {
      ref: randomBytes(8).toString('hex'),
      key: hashOf(request),
      nonce: secretText(),
      mark: mark(),
      client: clientId,
      kind: client.kind,
      name: client.name,
      redirect,
      challenge,
      state,
      resource: this.resource,
      until: t + ASK_TIME,
      from,
      ...(secret ? { secret } : {}),
      described: client.kind !== 'described',
    };
    this.asks.set(asked.key, asked);
    this.options.hooks.changed();
    return this.page(asked, request, false);
  }

  private page(a: Asked, request: string, wrong: boolean): Page {
    return askPage({ name: a.name, address: a.redirect, from: this.from(a), mark: a.mark, request, nonce: a.nonce, wrong }); // prettier-ignore
  }

  /** The site an app's description lies on. */
  private from(a: Asked): string | null {
    return a.kind === 'described' ? new URL(a.client).host : null;
  }

  /** POST /authorize: the code typed on the page. */
  answer(params: URLSearchParams): Page | Reply {
    this.drop();
    const old = () => refusalPage(400, 'This page was already sent, or is too old. Start again in the app.');
    const request = one(params, 'request') ?? '';
    const asked = request ? this.asks.get(hashOf(request)) : undefined;
    if (!asked || !sameText(one(params, 'nonce') ?? '', asked.nonce)) return old();
    // This form is spent; a page shown again has a new one.
    asked.nonce = secretText();
    if (asked.resource !== this.resource) return old();
    const typed = codeOf(one(params, 'code') ?? '');
    const code = asked.code;
    if (!code || code.dead || code.until <= this.now()) return this.page(asked, request, true);
    if (!sameText(typed, code.digits)) {
      code.wrong += 1;
      if (code.wrong >= CODE_TRIES) code.dead = true;
      this.options.hooks.changed();
      return this.page(asked, request, true);
    }
    // The owner's yes.
    this.asks.delete(asked.key);
    const made = this.store.made(asked.client);
    if (made && !made.redirect) this.store.fix(asked.client, asked.redirect);
    const grant = secretText();
    const { secret } = asked;
    this.grants.set(hashOf(grant), {
      client: asked.client,
      name: asked.name,
      redirect: asked.redirect,
      challenge: asked.challenge,
      resource: asked.resource,
      ...(secret ? { secret } : {}),
      until: this.now() + GRANT_TIME,
    });
    this.options.hooks.changed();
    const back = new URL(asked.redirect);
    back.searchParams.set('code', grant);
    if (asked.state !== null) back.searchParams.set('state', asked.state);
    back.searchParams.set('iss', this.options.base());
    return {
      status: 303,
      headers: { Location: back.href, 'Referrer-Policy': 'no-referrer' },
      body: '',
    };
  }

  // ---- tokens ------------------------------------------------------------------------------------

  token(params: URLSearchParams, authorization: string | undefined): Reply {
    this.drop();
    let clientId = one(params, 'client_id') ?? '';
    let secret = one(params, 'client_secret') ?? '';
    const basic = /^Basic ([A-Za-z0-9+/=]{1,2000})$/.exec(authorization ?? '')?.[1];
    if (basic) {
      const [id = '', ...rest] = Buffer.from(basic, 'base64').toString('utf8').split(':');
      try {
        clientId = decodeURIComponent(id.replace(/\+/g, ' '));
        secret = decodeURIComponent(rest.join(':').replace(/\+/g, ' '));
      } catch {
        return oauthError(401, 'invalid_client', 'That sign-in cannot be read.');
      }
    }
    const grant = one(params, 'grant_type');
    const spent = () => oauthError(400, 'invalid_grant', 'That is not good any more.');
    const wrongClient = () => {
      const no = oauthError(401, 'invalid_client', 'That is not the app it was given to.');
      return basic ? { ...no, headers: { ...no.headers, 'WWW-Authenticate': 'Basic realm="Aven"' } } : no;
    };
    const otherDoor = () => oauthError(400, 'invalid_target', 'That is another door.');
    const isWrongSecret = (kept: string | undefined) => kept !== undefined && hashOf(secret) !== kept;
    const resource = one(params, 'resource');
    const tokens = (t: { access: string; refresh: string }) =>
      json(200, { access_token: t.access, token_type: 'Bearer', expires_in: 3600, refresh_token: t.refresh });

    if (grant === 'authorization_code') {
      const key = hashOf(one(params, 'code') ?? '');
      const yes = this.grants.get(key);
      if (!yes) {
        const before = this.spent.get(key);
        // A second use of one yes: what came of it is ended (RFC 6749, 4.1.2).
        if (before) this.end(before.signin);
        return spent();
      }
      // Good once, whether or not the rest of this is right.
      this.grants.delete(key);
      if (yes.client !== clientId) return spent();
      if (isWrongSecret(yes.secret)) return wrongClient();
      const verifier = one(params, 'code_verifier') ?? '';
      if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier) || challengeOf(verifier) !== yes.challenge) return spent();
      // OAuth 2.1 no longer asks for the address here, as PKCE does its work; where it is given it must be the same.
      const redirect = one(params, 'redirect_uri');
      if ((redirect !== undefined && redirect !== yes.redirect) || yes.resource !== this.resource) return spent();
      if (resource !== undefined && !isSameAddress(resource, yes.resource)) return otherDoor();
      const signin = this.store.signIn(yes.client, yes.secret, yes.resource);
      this.spent.set(key, { signin: signin.id, until: this.now() + SPENT_TIME });
      const registered = this.registered.get(yes.client);
      if (registered) {
        const { name, redirects, secret: hash } = registered;
        this.store.know({ id: yes.client, name, redirects, ...(hash ? { secret: hash } : {}) });
        this.registered.delete(yes.client);
      }
      signin.dropped.forEach((id) => this.options.hooks.ended(id));
      this.options.hooks.letIn(signin.id, yes.name, yes.client, new URL(yes.redirect).host);
      return tokens(signin);
    }

    if (grant === 'refresh_token') {
      const found = this.store.renewal(one(params, 'refresh_token') ?? '');
      if (!found) return spent();
      const { signin, token } = found;
      if (signin.client !== clientId) return spent();
      if (isWrongSecret(signin.secret)) return wrongClient();
      if (token.until <= this.now() || token.resource !== this.resource) return spent();
      if (resource !== undefined && !isSameAddress(resource, token.resource)) return otherDoor();
      const next = this.store.renew(signin, token);
      if (next) return tokens(next);
      // Two hold what one was given: neither keeps it.
      this.end(signin.id);
      return spent();
    }
    return oauthError(400, 'unsupported_grant_type', 'Only a code, or a renewing token.');
  }

  private end(signin: string): void {
    this.store.end(signin);
    this.options.hooks.ended(signin);
  }

  // ---- for the owner, in Aven's window --------------------------------------------------------

  waiting(): WaitingApp[] {
    this.drop();
    // The newest last: one that comes while the owner reaches for a button must not move another under the pointer.
    return [...this.asks.values()].map((a) => ({
      ref: a.ref,
      name: a.name,
      address: a.redirect,
      site: new URL(a.redirect).host,
      says: addressSays(a.name, a.redirect),
      mark: a.mark,
      from: this.from(a),
      fetches: a.described ? null : a.client,
    }));
  }

  code(): WebDoor['code'] {
    const t = this.now();
    const a = [...this.asks.values()].find((x) => x.code && x.code.until > t);
    return a ? { ref: a.ref, code: a.code!.digits, until: a.code!.until, dead: a.code!.dead } : null;
  }

  /** The owner asks for the code of one request; answers why none shows, or null. */
  async showCode(ref: string): Promise<string | null> {
    this.drop();
    const gone = 'That request is gone. Start again in the app.';
    const find = () => [...this.asks.values()].find((a) => a.ref === ref);
    let asked = find();
    if (!asked) return gone;
    if (!asked.described) {
      let found: Described;
      try {
        found = await this.options.describe(asked.client);
      } catch (e) {
        return `The app’s description could not be fetched${e instanceof WebError && e.why === 'private' ? ': its address is not on the public web' : ''}.`; // prettier-ignore
      }
      asked = find();
      if (!asked) return gone;
      if (!redirectMatches(asked.redirect, found.redirects)) {
        this.asks.delete(asked.key);
        this.options.hooks.changed();
        return 'The app’s own description does not allow it to send you back to that address, so it was turned away.';
      }
      asked.name = appName(found.name || asked.name);
      asked.described = true;
    }
    // One code at a time.
    for (const a of this.asks.values()) delete a.code;
    asked.code = { digits: String(randomInt(1_000_000)).padStart(6, '0'), until: this.now() + CODE_TIME, wrong: 0, dead: false }; // prettier-ignore
    asked.until = Math.max(asked.until, asked.code.until);
    this.options.hooks.changed();
    return null;
  }

  /** An id made in Settings was removed: what it asked goes with it. */
  forgetClient(id: string): void {
    for (const held of [this.asks, this.grants]) for (const [k, v] of held) if (v.client === id) held.delete(k);
  }

  /** The door goes offline, or its switch off: nothing that was asked or said yes to holds. */
  forget(): void {
    this.registered.clear();
    this.asks.clear();
    this.grants.clear();
    this.spent.clear();
  }
}
