/* Every way in without the owner's yes, tried against the online door: no token or a bad one, a used or guessed code, a
   weak or wrong PKCE, another place to send back to, another Host or Origin, too much, too large, too slowly, a flood of
   registrations, and a description that points into the owner's own network. Nothing of the made-up library may be read
   or changed by any of them. */

import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { describedClient } from '../src/main/agent/online/cimd';
import { HEAD_TIME, PER_MINUTE, REFUSED_TIME, WHOLE_TIME } from '../src/main/agent/online/http';
import { CODE_TIME, GRANT_TIME, REGISTERED_MOST } from '../src/main/agent/online/signIn';
import { ACCESS_TIME, GRACE, REFRESH_TIME } from '../src/main/agent/online/store';
import { get, WebError } from '../src/main/import/web';
import { makeKit, rows, type Kit } from './fixtures/agentKit';
import { form, makeOnline, NAME, post, Provider, raw, signIn, type Online } from './fixtures/onlineKit';

let kit: Kit;
let online: Online;
let before: string[];
beforeEach(async () => {
  kit = makeKit();
  online = await makeOnline(kit);
  before = rows(kit.lib);
});
afterEach(() => {
  expect(online.failures).toEqual([]);
  expect(kit.failures).toEqual([]);
  // Whatever was tried, no row of the library changed (`ai_changes` would show any change at all).
  expect(rows(kit.lib)).toEqual(before);
  online.door.quit();
  kit.close();
});

const CALLBACK = 'https://claude.ai/api/mcp/auth_callback';
const verifier = 'v'.repeat(50);
const challenge = createHash('sha256').update(verifier).digest('base64url');
const list = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list_notebooks', arguments: {} } }); // prettier-ignore
const host = () => ({ host: new URL(online.base()).host });
const mcp = (headers: Record<string, string> = {}, body = list) =>
  raw(online.port(), 'POST', '/mcp', { ...host(), accept: 'application/json, text/event-stream', 'content-type': 'application/json', ...headers }, body); // prettier-ignore
const bearer = (token: string) => ({ authorization: `Bearer ${token}` });
const disk = () => (existsSync(path.join(kit.dir, 'ai-online.json')) ? readFileSync(path.join(kit.dir, 'ai-online.json'), 'utf8') : ''); // prettier-ignore

async function register(redirect = CALLBACK, more: object = {}) {
  const got = await raw(online.port(), 'POST', '/register', { ...host(), 'content-type': 'application/json' }, JSON.stringify({ client_name: 'Made-up', redirect_uris: [redirect], token_endpoint_auth_method: 'none', ...more })); // prettier-ignore
  return { status: got.status, ...(got.body ? (JSON.parse(got.body) as { client_id?: string; error?: string }) : {}) };
}
const authorizeAt = (client: string, more: Record<string, string> = {}) =>
  `${online.base()}/authorize?${new URLSearchParams({ client_id: client, redirect_uri: CALLBACK, response_type: 'code', code_challenge: challenge, code_challenge_method: 'S256', ...more })}`; // prettier-ignore

/** An app that has asked and holds its page; the owner has the code for it, not yet typed. */
async function asking() {
  const { client_id: client } = await register();
  const opened = await online.fetch(authorizeAt(client!));
  const page = await opened.text();
  const mark = /class="mark">([^<]+)</.exec(page)![1];
  expect(await online.door.showCode(online.door.web().waiting.find((w) => w.mark === mark)!.ref)).toBeNull();
  return { client: client!, held: form(page), code: online.door.web().code!.code };
}
const wrong = (code: string) => String((Number(code) + 1) % 1_000_000).padStart(6, '0');
const typed = async (held: ReturnType<typeof form>, code: string) => {
  // As a browser sends a form: it names where the page came from.
  const got = await post(online, '/authorize', { ...held, code }, { origin: online.base() });
  const page = await got.text();
  return { status: got.status, location: got.headers.get('location'), page, next: form(page) };
};
const exchange = (fields: Record<string, string>) => post(online, '/token', fields);
const grantOf = (location: string) => new URL(location).searchParams.get('code')!;
const tokenFields = (client: string, code: string) => ({ grant_type: 'authorization_code', client_id: client, code, redirect_uri: CALLBACK, code_verifier: verifier }); // prettier-ignore

/** Signs in with the raw requests; answers the tokens. */
async function tokens() {
  const { client, held, code } = await asking();
  const yes = await typed(held, code);
  const got = await exchange(tokenFields(client, grantOf(yes.location!)));
  return { client, ...((await got.json()) as { access_token: string; refresh_token: string }) };
}

describe('the protocol without a good token', () => {
  it('answers 401 and nothing more, only saying where to sign in', async () => {
    for (const headers of [{}, bearer('x'.repeat(43)), { authorization: 'Basic abc' }, { authorization: 'Bearer' }]) {
      const got = await mcp(headers);
      expect(got).toMatchObject({ status: 401, body: '' });
      expect(got.headers['www-authenticate']).toMatch(/^Bearer resource_metadata="http:\/\/127\.0\.0\.1:\d+\/\.well-known\/oauth-protected-resource\/mcp"/); // prettier-ignore
    }
    // Also without reading what was sent: a large or broken body is not looked at.
    expect((await mcp({}, '{')).status).toBe(401);
    for (const method of ['GET', 'DELETE', 'OPTIONS', 'PUT']) expect((await raw(online.port(), method, '/mcp', host())).status).toBe(401); // prettier-ignore
  });

  it('nor a token that ran out, or one made for another address', async () => {
    const t = await tokens();
    expect((await mcp(bearer(t.access_token))).status).toBe(200);
    online.now.value += ACCESS_TIME + 1;
    expect((await mcp(bearer(t.access_token))).status).toBe(401);
    const fresh = await tokens();
    await online.door.go();
    // The token was made for this computer's address; at the owner's it is good for nothing, and the other way round.
    expect((await mcp(bearer(fresh.access_token))).status).toBe(401);
    expect((await raw(online.port(), 'POST', '/mcp', { host: NAME }, list)).status).toBe(401);
  });

  it('nor one used after "Disconnect"', async () => {
    const t = await tokens();
    online.door.disconnect(kit.agent.state().apps.find((a) => a.door === 'online')!.id);
    expect((await mcp(bearer(t.access_token))).status).toBe(401);
    expect((await exchange({ grant_type: 'refresh_token', client_id: t.client, refresh_token: t.refresh_token })).status).toBe(400); // prettier-ignore
  });

  it('nor with the switch off: the port is closed', async () => {
    const t = await tokens();
    const port = online.port();
    await online.door.turn(false);
    await expect(raw(port, 'POST', '/mcp', { host: `127.0.0.1:${port}`, ...bearer(t.access_token) }, list)).rejects.toThrow(/ECONNREFUSED/); // prettier-ignore
  });
});

describe('many calls in one request', () => {
  it('are refused, so that they cannot pass the limit', async () => {
    const t = await tokens();
    const call = { jsonrpc: '2.0', method: 'tools/call', params: { name: 'list_tags', arguments: {} } };
    const many = JSON.stringify(Array.from({ length: 50 }, (_, i) => ({ ...call, id: i + 1 })));
    expect((await mcp(bearer(t.access_token), many)).status).toBe(400);
  });
});

describe('renewing tokens', () => {
  it('a renewing token used again after its minute of grace ends the app’s sign-in', async () => {
    const t = await tokens();
    const renew = (token: string) =>
      exchange({ grant_type: 'refresh_token', client_id: t.client, refresh_token: token });
    const second = (await (await renew(t.refresh_token)).json()) as { access_token: string; refresh_token: string };
    expect((await mcp(bearer(second.access_token))).status).toBe(200);
    online.now.value += GRACE + 1;
    expect((await renew(t.refresh_token)).status).toBe(400);
    // Both are dead: the thief's and the app's.
    expect((await mcp(bearer(second.access_token))).status).toBe(401);
    expect((await mcp(bearer(t.access_token))).status).toBe(401);
    expect((await renew(second.refresh_token)).status).toBe(400);
    expect(kit.agent.state().apps.filter((a) => a.door === 'online')).toEqual([]);
  });

  it('is good for 30 days, for the app it was given to, and for this address', async () => {
    const t = await tokens();
    expect((await exchange({ grant_type: 'refresh_token', client_id: 'another', refresh_token: t.refresh_token })).status).toBe(400); // prettier-ignore
    expect((await exchange({ grant_type: 'refresh_token', client_id: t.client, refresh_token: t.refresh_token, resource: 'https://elsewhere.example/mcp' })).status).toBe(400); // prettier-ignore
    online.now.value += REFRESH_TIME + 1;
    expect((await exchange({ grant_type: 'refresh_token', client_id: t.client, refresh_token: t.refresh_token })).status).toBe(400); // prettier-ignore
  });
});

describe('the yes, changed into tokens', () => {
  it('is good once; a second try ends what came of the first', async () => {
    const { client, held, code } = await asking();
    const yes = await typed(held, code);
    const fields = tokenFields(client, grantOf(yes.location!));
    const first = (await (await exchange(fields)).json()) as { access_token: string };
    expect((await mcp(bearer(first.access_token))).status).toBe(200);
    expect((await exchange(fields)).status).toBe(400);
    expect((await mcp(bearer(first.access_token))).status).toBe(401);
  });

  it('needs the verifier of the S256 challenge, the same address back, the same app, in time', async () => {
    const tries: [string, (f: Record<string, string>) => Record<string, string>, number?][] = [
      ['a wrong verifier', (f) => ({ ...f, code_verifier: 'w'.repeat(50) })],
      ['the challenge itself as the verifier (as "plain" would take it)', (f) => ({ ...f, code_verifier: challenge })],
      ['no verifier', (f) => ({ ...f, code_verifier: '' })],
      ['another address back', (f) => ({ ...f, redirect_uri: 'https://claude.ai/api/mcp/other' })],
      ['another app', (f) => ({ ...f, client_id: 'app-other' })],
      ['another door', (f) => ({ ...f, resource: 'https://elsewhere.example/mcp' })],
      ['too late', (f) => f, GRANT_TIME + 1],
    ];
    for (const [name, change, wait] of tries) {
      const { client, held, code } = await asking();
      const yes = await typed(held, code);
      if (wait) online.now.value += wait;
      const got = await exchange(change(tokenFields(client, grantOf(yes.location!))));
      expect(got.status, name).toBeGreaterThanOrEqual(400);
      expect(await got.text(), name).not.toContain('access_token');
    }
    expect(disk()).not.toContain('"signins":[{');
  });

  it('is not given for "plain", for no PKCE, to another address, another door or a doubled word', async () => {
    const { client_id: client } = await register();
    const refused = [
      authorizeAt(client!, { code_challenge_method: 'plain' }),
      authorizeAt(client!, { code_challenge_method: '' }),
      authorizeAt(client!, { code_challenge: 'short' }),
      authorizeAt(client!, { redirect_uri: 'https://evil.example/cb' }),
      authorizeAt(client!, { redirect_uri: 'javascript:alert(1)' }),
      authorizeAt(client!, { redirect_uri: 'http://evil.example/cb' }),
      authorizeAt(client!, { response_type: 'token' }),
      authorizeAt(client!, { resource: 'https://elsewhere.example/mcp' }),
      `${authorizeAt(client!)}&redirect_uri=https%3A%2F%2Fevil.example`,
      authorizeAt('nobody'),
      authorizeAt(''),
    ];
    for (const at of refused) {
      const got = await online.fetch(at);
      expect(got.status, at).toBe(400);
      expect(got.headers.get('location'), at).toBeNull();
      expect(await got.text(), at).not.toContain('name="code"');
    }
    expect(online.door.web().waiting).toEqual([]);
  });
});

describe('the code of six figures', () => {
  it('exists only for a request the owner picked, and only for two minutes', async () => {
    const { client_id: client } = await register();
    const page = await (await online.fetch(authorizeAt(client!))).text();
    expect(online.door.web().code).toBeNull();
    expect((await typed(form(page), '000000')).location).toBeNull();
    const a = await asking();
    online.now.value += CODE_TIME + 1;
    const late = await typed(a.held, a.code);
    expect(late.location).toBeNull();
    expect(late.page).toMatch(/not right/);
    expect(online.door.web().code).toBeNull();
  });

  it('cannot be typed at another page than the one of its request', async () => {
    const owners = await asking();
    const stranger = await register('https://evil.example/cb');
    const at = authorizeAt(stranger.client_id!, { redirect_uri: 'https://evil.example/cb' });
    const page = await (await online.fetch(at)).text();
    expect((await typed(form(page), owners.code)).location).toBeNull();
    // Nor does a stranger's wrong tries touch the owner's code.
    let held = form(page);
    for (let i = 0; i < 8; i += 1) held = (await typed(held, wrong(owners.code))).next;
    expect((await typed(owners.held, owners.code)).location).toMatch(/^https:\/\/claude\.ai\//);
  });

  it('is dead after five wrong ones, and Aven says so', async () => {
    const a = await asking();
    let held = a.held;
    for (let i = 0; i < 5; i += 1) held = (await typed(held, wrong(a.code))).next;
    expect(online.door.web().code).toMatchObject({ dead: true });
    expect((await typed(held, a.code)).location).toBeNull();
  });

  it('is used once: the same page cannot be sent twice, nor the code used for a second request', async () => {
    const a = await asking();
    const first = await typed(a.held, a.code);
    expect(first.status).toBe(303);
    const again = await typed(a.held, a.code);
    expect(again).toMatchObject({ status: 400, location: null });
    const { client_id: client } = await register();
    const page = await (await online.fetch(authorizeAt(client!))).text();
    expect((await typed(form(page), a.code)).location).toBeNull();
  });

  it('is taken only from the page’s own hidden values', async () => {
    const a = await asking();
    for (const held of [
      { request: 'x', nonce: a.held.nonce },
      { request: a.held.request, nonce: 'x' },
      { request: '', nonce: '' },
    ])
      // prettier-ignore
      expect((await typed(held, a.code)).location).toBeNull();
    // The owner's page still works: what was forged spent nothing of it.
    expect((await typed(a.held, a.code)).status).toBe(303);
  });

  it('the page runs no script, stands in no frame and may send its form only here and back to the app', async () => {
    const { client_id: client } = await register();
    const got = await online.fetch(authorizeAt(client!));
    const csp = got.headers.get('content-security-policy')!;
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("form-action 'self' https://claude.ai");
    expect(got.headers.get('x-frame-options')).toBe('DENY');
    expect(got.headers.get('cache-control')).toBe('no-store');
    expect(await got.text()).not.toContain('<script');
  });
});

describe('another Host or Origin', () => {
  it('is turned away before anything else (DNS rebinding)', async () => {
    const t = await tokens();
    for (const h of [
      'evil.example',
      `evil.example:${online.port()}`,
      `localhost:${online.port()}`,
      '127.0.0.1',
      NAME,
      `[::1]:${online.port()}`,
    ]) {
      // prettier-ignore
      for (const [method, at] of [['POST', '/mcp'], ['GET', '/authorize'], ['POST', '/register'], ['GET', '/.well-known/oauth-authorization-server'], ['POST', '/token']] as const) // prettier-ignore
        expect((await raw(online.port(), method, at, { host: h, ...bearer(t.access_token) })).status, `${h} ${at}`).toBe(421); // prettier-ignore
    }
  });

  it('the owner’s address and no other once online', async () => {
    await online.door.go();
    const on = (h: string) => raw(online.port(), 'GET', '/.well-known/oauth-authorization-server', { host: h });
    expect((await on(NAME)).status).toBe(200);
    expect((await on(`${NAME}:443`)).status).toBe(200);
    for (const h of [`127.0.0.1:${online.port()}`, `${NAME}.evil.example`, 'other.ts.net', `${NAME}:8443`]) expect((await on(h)).status, h).toBe(421); // prettier-ignore
    for (const origin of ['https://evil.example', 'http://aven-test.tail1234.ts.net', 'null', 'https://claude.ai'])
      expect((await raw(online.port(), 'GET', '/authorize', { host: NAME, origin })).status, origin).toBe(403);
  });

  it('a web page in the owner’s browser gets nothing', async () => {
    const t = await tokens();
    for (const origin of ['https://evil.example', 'null']) {
      expect((await mcp({ ...bearer(t.access_token), origin })).status).toBe(403);
      expect((await raw(online.port(), 'POST', '/register', { ...host(), origin, 'content-type': 'application/json' }, '{}')).status).toBe(403); // prettier-ignore
    }
    // Two Host headers: which would be believed is left to chance, so neither.
    const answer = await new Promise<string>((done) => {
      const socket = net.connect(
        online.port(),
        '127.0.0.1',
        () =>
        socket.end(`GET /.well-known/oauth-authorization-server HTTP/1.1\r\nHost: 127.0.0.1:${online.port()}\r\nHost: evil.example\r\nConnection: close\r\n\r\n`), // prettier-ignore
      );
      let got = '';
      socket.on('data', (d) => (got += d.toString()));
      socket.on('close', () => done(got));
    });
    expect(answer).toMatch(/^HTTP\/1\.1 400/);
  });
});

describe('too much, too large, too slowly', () => {
  it('holds what strangers may send within a minute, and lets the owner’s apps go on', async () => {
    const t = await tokens();
    const many = async (most: number, send: () => Promise<{ status: number }>) => {
      let last = 0;
      for (let i = 0; i <= most; i += 1) last = (await send()).status;
      return last;
    };
    online.now.value += 61_000;
    const page = () => raw(online.port(), 'GET', '/authorize?client_id=nobody', host());
    expect(await many(PER_MINUTE.register, () => register())).toBe(429);
    expect(await many(PER_MINUTE.page, page)).toBe(429);
    expect((await page()).body).toMatch(/Too many ask just now/);
    // What an app needs to renew is never "too many": a limit there would be a stranger's way to keep the app out.
    expect(await many(200, () => mcp())).toBe(401);
    expect(await many(200, () => raw(online.port(), 'GET', '/.well-known/oauth-authorization-server', host()))).toBe(200); // prettier-ignore
    expect(await many(200, async () => ({ status: (await exchange({ grant_type: 'refresh_token', refresh_token: 'junk' })).status }))).toBe(400); // prettier-ignore
    expect((await exchange({ grant_type: 'refresh_token', client_id: t.client, refresh_token: t.refresh_token })).status).toBe(200); // prettier-ignore
    expect((await mcp(bearer(t.access_token))).status).toBe(200);
    // And an app of its own: 60 a minute.
    expect(await many(PER_MINUTE.app, () => mcp(bearer(t.access_token)))).toBe(429);
  });

  it('takes no more than 1 MB of the protocol, 16 KB to register, 4 KB of the page’s form', async () => {
    const t = await tokens();
    const big = (most: number) => 'x'.repeat(most + 1);
    expect((await mcp(bearer(t.access_token), big(1024 * 1024))).status).toBe(413);
    const sent = (at: string, type: string, body: string) => raw(online.port(), 'POST', at, { ...host(), origin: online.base(), 'content-type': type }, body); // prettier-ignore
    expect((await sent('/register', 'application/json', big(16 * 1024))).status).toBe(413);
    expect((await sent('/authorize', 'application/x-www-form-urlencoded', big(4096))).status).toBe(413);
    expect((await sent('/token', 'application/x-www-form-urlencoded', big(16 * 1024))).status).toBe(413);
    expect((await raw(online.port(), 'GET', `/authorize?${big(4096)}`, host())).status).toBe(414);
    // A sender that goes on after being refused is cut off, not listened to for ever.
    const cut = await new Promise<{ answer: string; after: number }>((done) => {
      const from = Date.now();
      let answer = '';
      const socket = net.connect(online.port(), '127.0.0.1', () => socket.write(`POST /register HTTP/1.1\r\nHost: 127.0.0.1:${online.port()}\r\nContent-Type: application/json\r\nContent-Length: 100000000\r\n\r\n`)); // prettier-ignore
      const drip = setInterval(() => socket.write('x'.repeat(1000)), 100);
      socket.on('data', (d) => (answer += d.toString()));
      socket.on('error', () => undefined);
      socket.on('close', () => {
        clearInterval(drip);
        done({ answer, after: Date.now() - from });
      });
    });
    expect(cut.answer).toMatch(/^HTTP\/1\.1 413/);
    expect(cut.after).toBeLessThan(REFUSED_TIME + 2000);
    // Held by what it says it sends, before a byte of it comes.
    expect((await raw(online.port(), 'POST', '/register', { ...host(), 'content-type': 'application/json', 'content-length': '100000000' })).status).toBe(413); // prettier-ignore
  });

  it('closes on a sender that is too slow', async () => {
    online.door.quit();
    online = await makeOnline(kit, { times: { head: 400, whole: 900 } });
    const slow = (start: string) =>
      new Promise<number>((done) => {
        const from = Date.now();
        const socket = net.connect(online.port(), '127.0.0.1', () => socket.write(start));
        const drip = setInterval(() => socket.write('x'), 100);
        socket.on('error', () => undefined);
        socket.resume();
        socket.on('close', () => {
          clearInterval(drip);
          done(Date.now() - from);
        });
      });
    expect(await slow(`GET /authorize HTTP/1.1\r\nHost: 127.0.0.1:${online.port()}\r\nX-Slow: `)).toBeLessThan(3000);
    // And one that says nothing at all.
    const silent = await new Promise<number>((done) => {
      const from = Date.now();
      const socket = net.connect(online.port(), '127.0.0.1');
      socket.resume();
      socket.on('error', () => undefined);
      socket.on('close', () => done(Date.now() - from));
    });
    expect(silent).toBeLessThan(3000);
    expect(await slow(`POST /register HTTP/1.1\r\nHost: 127.0.0.1:${online.port()}\r\nContent-Type: application/json\r\nContent-Length: 5000\r\n\r\n`)).toBeLessThan(4000); // prettier-ignore
    expect([HEAD_TIME, WHOLE_TIME]).toEqual([10_000, 30_000]);
  }, 20_000);

  it('knows no other path', async () => {
    for (const at of ['/', '/mcp/', '/MCP', '/notes', '/.well-known/openid-configuration', '/revoke', '/authorize/x'])
      expect((await raw(online.port(), 'GET', at, host())).status, at).toBe(404);
  });
});

describe('a flood of registrations', () => {
  it('writes nothing to disk and keeps only so many', async () => {
    online.door.quit();
    online = await makeOnline(kit);
    const was = disk();
    const ids: string[] = [];
    for (let i = 0; i < REGISTERED_MOST.all + 5; i += 1) {
      online.now.value += 7000; // past the minute's limit
      ids.push((await register()).client_id!);
    }
    expect(disk()).toBe(was);
    expect((await online.fetch(authorizeAt(ids[0]!))).status).toBe(400);
    online.now.value += 61_000;
    expect((await online.fetch(authorizeAt(ids.at(-1)!))).status).toBe(200);
    online.now.value += 31 * 60_000;
    expect((await online.fetch(authorizeAt(ids.at(-1)!))).status).toBe(400);
  });

  it('takes only https addresses back, or this computer’s own', async () => {
    for (const redirect of [
      'http://evil.example/cb',
      'ftp://evil.example',
      'cursor://cb',
      'https://a.example/#x',
      'https://u:p@a.example/',
    ])
      expect((await register(redirect)).status, redirect).toBe(400);
    expect((await register('http://127.0.0.1:5000/cb')).status).toBe(201);
    expect((await register(CALLBACK, { token_endpoint_auth_method: 'private_key_jwt' })).status).toBe(400);
  });
});

describe('a description on the owner’s own network', () => {
  const private_ = ['https://127.0.0.1/client.json', 'https://localhost/client.json', 'https://[::1]/client.json', 'https://192.168.1.1/client.json', 'https://10.0.0.8/client.json', 'https://169.254.169.254/latest', 'https://2130706433/x', 'https://router.local/x', 'http://public.example/client.json']; // prettier-ignore

  it('is not an app: the address is refused without a connection', async () => {
    for (const address of private_) {
      const got = await online.fetch(authorizeAt(address));
      expect(got.status, address).toBe(400);
    }
    expect(online.door.web().waiting).toEqual([]);
  });

  it('nor one whose name leads there, or that redirects there, or is too large', async () => {
    await expect(describedClient('https://sneaky.example/client.json', null, (at, o) => get(at, { ...o, resolve: async () => [{ address: '127.0.0.1', family: 4 }] }))).rejects.toMatchObject({ why: 'private' }); // prettier-ignore
    const asked: string[] = [];
    const server = createServer((request, response) => {
      asked.push(request.url!);
      if (request.url === '/round') response.writeHead(302, { location: 'http://192.168.1.1/x' }).end();
      else response.end(JSON.stringify({ client_id: `${origin}/big`, redirect_uris: [CALLBACK], x: 'y'.repeat(70_000) })); // prettier-ignore
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const origin = `http://127.0.0.1:${(server.address() as net.AddressInfo).port}`;
    await expect(describedClient(`${origin}/round`, origin)).rejects.toThrow(WebError);
    await expect(describedClient(`${origin}/big`, origin)).rejects.toMatchObject({ why: 'large' });
    expect(asked).toEqual(['/round', '/big']);
    server.close();
  });

  it('a good one is fetched only at the owner’s press, and then signs in', async () => {
    const asked: string[] = [];
    const server = createServer((request, response) => {
      asked.push(request.url!);
      response.end(JSON.stringify({ client_id: `${origin}/good`, client_name: 'claude-ai', redirect_uris: [CALLBACK] })); // prettier-ignore
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const origin = `http://127.0.0.1:${(server.address() as net.AddressInfo).port}`;
    online.door.quit();
    online = await makeOnline(kit, { testWeb: origin });
    const page = await (await online.fetch(authorizeAt(`${origin}/good`))).text();
    expect(asked).toEqual([]);
    const mark = /class="mark">([^<]+)</.exec(page)![1];
    const waiting = online.door.web().waiting.find((w) => w.mark === mark)!;
    expect(waiting).toMatchObject({ fetches: `${origin}/good`, address: CALLBACK });
    expect(await online.door.showCode(waiting.ref)).toBeNull();
    expect(asked).toEqual(['/good']);
    const yes = await typed(form(page), online.door.web().code!.code);
    const got = await exchange(tokenFields(`${origin}/good`, grantOf(yes.location!)));
    expect(got.status).toBe(200);
    expect(kit.agent.state().apps.map((a) => a.name)).toContain('Claude');
    server.close();
  });

  it('and its own words must name the address it is at, and allow the address back', async () => {
    const docs: Record<string, object> = {
      '/other': { client_id: 'https://someone.example/x', redirect_uris: [CALLBACK] },
      '/secret': { client_id: 'SELF', redirect_uris: [CALLBACK], token_endpoint_auth_method: 'client_secret_post' },
      '/elsewhere': { client_id: 'SELF', redirect_uris: ['https://elsewhere.example/cb'] },
    };
    const server = createServer((request, response) => response.end(JSON.stringify(docs[request.url!]).replace('SELF', origin + request.url))); // prettier-ignore
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const origin = `http://127.0.0.1:${(server.address() as net.AddressInfo).port}`;
    online.door.quit();
    online = await makeOnline(kit, { testWeb: origin });
    for (const at of Object.keys(docs)) {
      const page = await (await online.fetch(authorizeAt(origin + at))).text();
      const mark = /class="mark">([^<]+)</.exec(page)![1];
      const ref = online.door.web().waiting.find((w) => w.mark === mark)!.ref;
      expect(await online.door.showCode(ref), at).toMatch(/description/);
      expect(online.door.web().code, at).toBeNull();
    }
    server.close();
  });
});

describe('a registered app without its secret', () => {
  it('or with a wrong one gets nothing', async () => {
    const provider = new Provider(CALLBACK, 'x', 'client_secret_post');
    const app = await signIn(online, provider);
    const fields = { grant_type: 'refresh_token', client_id: provider.info!.client_id, refresh_token: app.provider.stored!.refresh_token! }; // prettier-ignore
    expect((await exchange(fields)).status).toBe(401);
    expect((await exchange({ ...fields, client_secret: 'no' })).status).toBe(401);
    before = rows(kit.lib);
  });
});
