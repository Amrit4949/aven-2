/* The online door on the made-up library, and an app that signs in to it as apps do: with the client of the protocol's
   toolkit, a stand-in for the owner's browser and the owner at the laptop, and a stand-in for Tailscale's Funnel, which
   hands requests for the owner's address to 127.0.0.1 with that Host. */

import http from 'node:http';
import { auth, UnauthorizedError, type OAuthClientProvider } from '@modelcontextprotocol/sdk/client/auth.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type {
  OAuthClientInformationMixed,
  OAuthClientMetadata,
  OAuthTokens,
} from '@modelcontextprotocol/sdk/shared/auth.js';
import { OnlineDoor, type Funnel, type OnlineOptions } from '../../src/main/agent/online/door';
import type { Kit } from './agentKit';

export const NAME = 'aven-test.tail1234.ts.net';

export interface Answered {
  status: number;
  headers: Record<string, string>;
  body: string;
}

/** One request as it arrives at the door, with any header at all. */
export function raw(
  port: number,
  method: string,
  path: string,
  headers: Record<string, string | string[]> = {},
  body?: string,
): Promise<Answered> {
  return new Promise((done, fail) => {
    const request = http.request(
      { host: '127.0.0.1', port, method, path, headers, setHost: false, agent: false },
      (res) => {
        const parts: Buffer[] = [];
        res.on('data', (p: Buffer) => parts.push(p));
        res.on('end', () =>
          done({
            status: res.statusCode ?? 0,
            headers: res.headers as Record<string, string>,
            body: Buffer.concat(parts).toString(),
          }),
        );
        res.on('error', fail);
      },
    );
    request.on('error', fail);
    request.end(body);
  });
}

export interface Online {
  door: OnlineDoor;
  port: () => number;
  /** The address the door answers to: this computer's, or the owner's once online. */
  base: () => string;
  /** A request for the door's address, as an app's servers or the owner's browser would send it. */
  fetch: typeof fetch;
  funnel: Funnel & { dropped: (() => void) | null; closed: number; fail: string | null };
  now: { value: number };
  failures: unknown[];
  changes: number;
}

export async function makeOnline(kit: Kit, options: Partial<OnlineOptions> = {}): Promise<Online> {
  const now = { value: Date.now() };
  const failures: unknown[] = [];
  const funnel: Online['funnel'] = {
    dropped: null,
    closed: 0,
    fail: null,
    find: async () => ({ name: NAME }),
    open: async (_port, dropped) => {
      funnel.dropped = dropped;
      return funnel.fail ? { trouble: funnel.fail, link: null } : { ok: true };
    },
    close: () => {
      funnel.closed += 1;
    },
  };
  const result = { changes: 0 } as Online;
  const door = new OnlineDoor({
    data: kit.dir,
    apps: kit.apps,
    agent: () => kit.agent,
    funnel,
    testWeb: null,
    changed: () => {
      result.changes += 1;
    },
    failed: (e) => failures.push(e),
    now: () => now.value,
    ...options,
  });
  await door.turn(true);
  const port = () => {
    const local = door.web().local ?? '';
    return Number(
      new URL(local || `http://127.0.0.1:${(door as unknown as { server: { port: number } }).server.port}`).port,
    );
  };
  const base = () => door.web().address?.replace(/\/mcp$/, '') ?? `http://127.0.0.1:${port()}`;
  const send: typeof fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((value, key) => (headers[key] = value));
    headers.host = url.host;
    const body = init?.body === undefined || init.body === null ? undefined : String(init.body);
    if (body !== undefined) headers['content-length'] = String(Buffer.byteLength(body));
    const got = await raw(port(), init?.method ?? 'GET', url.pathname + url.search, headers, body);
    return new Response(got.status === 204 || got.status === 304 ? null : got.body, {
      status: got.status,
      headers: got.headers,
    });
  };
  Object.assign(result, { door, port, base, fetch: send, funnel, now, failures });
  return result;
}

/** What the toolkit keeps of an app, in memory. */
export class Provider implements OAuthClientProvider {
  info: OAuthClientInformationMixed | undefined;
  stored: OAuthTokens | undefined;
  verifier = '';
  /** Where it was sent to be let in. */
  sent: URL | null = null;
  refreshes = 0;
  clientMetadataUrl?: string;

  constructor(
    readonly redirectUrl = 'https://claude.ai/api/mcp/auth_callback',
    readonly name = 'claude-ai',
    readonly authMethod = 'none',
  ) {}

  get clientMetadata(): OAuthClientMetadata {
    return { client_name: this.name, redirect_uris: [this.redirectUrl], token_endpoint_auth_method: this.authMethod };
  }
  state = () => 'made-up-state';
  clientInformation = () => this.info;
  saveClientInformation = (info: OAuthClientInformationMixed) => {
    this.info = info;
  };
  tokens = () => this.stored;
  saveTokens = (tokens: OAuthTokens) => {
    if (this.stored) this.refreshes += 1;
    this.stored = tokens;
  };
  redirectToAuthorization = (url: URL) => {
    this.sent = url;
  };
  saveCodeVerifier = (v: string) => {
    this.verifier = v;
  };
  codeVerifier = () => this.verifier;
  invalidateCredentials = (scope: string) => {
    if (scope === 'all' || scope === 'tokens') this.stored = undefined;
  };
}

/** The values the page holds in its form. */
export function form(page: string): { request: string; nonce: string } {
  const value = (name: string) => new RegExp(`name="${name}" value="([^"]*)"`).exec(page)?.[1] ?? '';
  return { request: value('request'), nonce: value('nonce') };
}

export function post(
  online: Online,
  path: string,
  fields: Record<string, string>,
  headers: Record<string, string> = {},
) {
  return online.fetch(`${online.base()}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers },
    body: new URLSearchParams(fields).toString(),
  });
}

/** The owner's browser opens the page an app sent them to; the owner picks the request in Aven, reads its code there
    and types it. Answers where the browser is then sent, or the page. */
export async function ownerSaysYes(online: Online, at: URL, wrongFirst = 0) {
  const opened = await online.fetch(at.href);
  const page = await opened.text();
  if (opened.status !== 200) return { status: opened.status, page, location: null };
  const mark = /class="mark">([^<]+)</.exec(page)?.[1];
  const waiting = online.door.web().waiting.find((w) => w.mark === mark)!;
  const said = await online.door.showCode(waiting.ref);
  if (said) return { status: 400, page: said, location: null };
  const code = online.door.web().code!.code;
  let held = form(page);
  for (let i = 0; i < wrongFirst; i += 1) {
    const no = await post(
      online,
      '/authorize',
      { ...held, code: code === '000000' ? '000001' : '000000' },
      { origin: online.base() },
    );
    held = form(await no.text());
  }
  const answer = await post(online, '/authorize', { ...held, code }, { origin: online.base() });
  return { status: answer.status, page: await answer.text(), location: answer.headers.get('location') };
}

export interface SignedIn {
  client: Client;
  provider: Provider;
  call: (
    name: string,
    input?: Record<string, unknown>,
  ) => Promise<{ ok: boolean; said: string; result: Record<string, unknown> }>;
}

/** An app signs in as the toolkit does it, and connects. */
export async function signIn(online: Online, provider = new Provider()): Promise<SignedIn> {
  const url = new URL(`${online.base()}/mcp`);
  const options = { authProvider: provider, fetch: online.fetch };
  const first = new StreamableHTTPClientTransport(url, options);
  try {
    await new Client({ name: 'made-up', version: '1' }).connect(first);
  } catch (e) {
    if (!(e instanceof UnauthorizedError)) throw e;
    const yes = await ownerSaysYes(online, provider.sent!);
    if (!yes.location) throw new Error(yes.page);
    await first.finishAuth(new URL(yes.location).searchParams.get('code')!);
  }
  const client = new Client({ name: 'made-up', version: '1' });
  await client.connect(new StreamableHTTPClientTransport(url, options));
  // The client opens a stream for news right after, which this door does not offer: let that be over first.
  await new Promise((done) => setTimeout(done, 50));
  return {
    client,
    provider,
    call: async (name, input = {}) => {
      const got = await client.callTool({ name, arguments: input });
      const said = (got.content as { type: string; text?: string }[])[0]?.text ?? '';
      return {
        ok: got.isError !== true,
        said,
        result: got.isError ? {} : (JSON.parse(said) as Record<string, unknown>),
      };
    },
  };
}

export { auth };
