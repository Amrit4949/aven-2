/* What a stranger can do who knows the owner's address, as anybody may: the address stands in public lists of
   certificates. Passing for an app the owner knows; keeping the owner's own apps out; naming another site; and what an
   app of the owner's meets while that goes on. From the review of phase 13b, steps 6 to 8. */

import { createHash } from 'node:crypto';
import net from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { appName } from '../src/main/agent/appName';
import { cameFrom, Limits, PER_MINUTE, UNFINISHED_MOST } from '../src/main/agent/online/http';
import { addressSays, asSeen, isAppSite } from '../src/main/agent/online/known';
import { redirectOf } from '../src/main/agent/online/redirect';
import { ASKS_MOST, REGISTERED_MOST } from '../src/main/agent/online/signIn';
import { ACCESS_TIME, GRACE, GRACE_TIMES } from '../src/main/agent/online/store';
import { devAddress, testFolder } from '../src/main/testFolder';
import { makeKit, type Kit } from './fixtures/agentKit';
import { form, makeOnline, NAME, ownerSaysYes, post, Provider, raw, signIn, type Online } from './fixtures/onlineKit';

let kit: Kit;
let online: Online;
beforeEach(async () => {
  kit = makeKit();
  online = await makeOnline(kit);
});
afterEach(() => {
  expect(online.failures).toEqual([]);
  expect(kit.failures).toEqual([]);
  online.door.quit();
  kit.close();
});

const CLAUDE = 'https://claude.ai/api/mcp/auth_callback';
const GOOGLE = 'https://oauth-redirect.googleusercontent.com/r/made-up';
const challenge = createHash('sha256').update('v'.repeat(50)).digest('base64url');
const host = () => new URL(online.base()).host;
/** A request as Funnel hands it on, with the address of who sent it. */
const from = (address: string, method: string, at: string, headers = {}, body?: string) =>
  raw(online.port(), method, at, { host: host(), 'x-forwarded-for': address, ...headers }, body);
const register = async (address = '', name = 'Made-up', redirect = CLAUDE, headers = {}) => {
  const got = await from(address, 'POST', '/register', { 'content-type': 'application/json', ...headers }, JSON.stringify({ client_name: name, redirect_uris: [redirect], token_endpoint_auth_method: 'none' })); // prettier-ignore
  return { status: got.status, id: got.status === 201 ? (JSON.parse(got.body) as { client_id: string }).client_id : '' }; // prettier-ignore
};
const path = (client: string, redirect = CLAUDE) =>
  `/authorize?${new URLSearchParams({ client_id: client, redirect_uri: redirect, response_type: 'code', code_challenge: challenge, code_challenge_method: 'S256' })}`; // prettier-ignore
const markOf = (page: string) => /class="mark">([^<]+)</.exec(page)?.[1];
const waits = (mark: string | undefined) => online.door.web().waiting.some((w) => w.mark === mark);
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

describe('an app that is not what it calls itself', () => {
  it('is said to be so, on the page and in Aven, however the name is written', async () => {
    for (const name of [
      'Claude',
      'claude-ai',
      'Сlаudе',
      'C l a u d e (official)',
      'CIaude',
      'Anthropic',
      'Ｃｌａｕｄｅ',
    ])
      expect(addressSays(appName(name), 'https://evil.example/cb'), name).toEqual({ kind: 'foreign', app: 'Claude' });
    for (const name of ['Gemini', 'Google', 'G0ogle Gemini', 'Gеmіnі'])
      expect(addressSays(appName(name), 'https://evil.example/cb'), name).toEqual({ kind: 'foreign', app: 'Gemini' });
    // By its site too, whatever it calls itself; and the right site at another place.
    for (const at of [
      'https://claude.ai.evil.example/api/mcp/auth_callback',
      'https://c1aude.ai/api/mcp/auth_callback',
      'https://claude.ai/api/mcp/other',
    ])
      // prettier-ignore
      expect(addressSays('Notes', at), at).toEqual({ kind: 'foreign', app: 'Claude' });
    expect(addressSays('Claude', GOOGLE)).toEqual({ kind: 'foreign', app: 'Claude' });
    const { id } = await register('', 'Claude', 'https://evil.example/cb');
    const page = (await from('', 'GET', path(id, 'https://evil.example/cb'))).body;
    expect(page).toContain('<p class="site">evil.example</p>');
    expect(page).toMatch(/<p class="foreign">Careful: this looks like Claude, but it is not an address/);
    expect(online.door.web().waiting[0]).toMatchObject({ site: 'evil.example', says: { kind: 'foreign', app: 'Claude' } }); // prettier-ignore
  });

  it('the real ones are not: Claude’s address is known, Gemini’s is to be compared, others are not known', async () => {
    expect(addressSays('Claude', CLAUDE)).toEqual({ kind: 'own', app: 'Claude' });
    expect(addressSays('Gemini', GOOGLE)).toEqual({ kind: 'compare', app: 'Gemini' });
    expect(addressSays('Claude Code', 'http://localhost:3118/callback')).toEqual({ kind: 'here', app: null });
    expect(addressSays('Study helper', 'https://helper.example/cb')).toEqual({ kind: 'unknown', app: null });
    expect(asSeen('अध्ययन')).not.toBe('');
    const { id } = await register('', 'claude-ai');
    const page = (await from('', 'GET', path(id))).body;
    // The right address is no proof of who started it: that is said there as well.
    expect(page).toContain('own address');
    expect(page).toContain('Never from a link somebody sent you.');
  });

  it('shows no sign that turns words round or hides, and keeps what Hindi needs', () => {
    expect(appName('Claude\u202Eevil\u2066')).toBe('Claudeevil');
    expect(appName('\u200B\u2060Cl\u00ADaude\u3164')).toBe('Claude');
    expect(appName('\u202E')).toBe('An AI app');
    expect(appName('क्\u200Dष नोट')).toBe('क्\u200Dष नोट');
  });

  it('cannot give an address that reads as another site, or that writes into the page’s rules', async () => {
    for (const bad of [
      'https://claude.ai\\@evil.example/',
      'https://evil.example\\@claude.ai/',
      'https:evil.example/x',
      'https://evil.example;sandbox/cb',
      'https://a,b.example/cb',
      "https://a'b.example/cb",
      'https://claude.ai@evil.example/',
    ]) {
      // prettier-ignore
      expect(redirectOf(bad), bad).toBeNull();
      expect((await register('', 'x', bad)).status, bad).toBe(400);
      online.now.value += 7000;
    }
    for (const good of [CLAUDE, 'http://127.0.0.1:3118/cb', 'http://[::1]:9/cb', 'https://x.example:8443/cb?a=1'])
      expect(redirectOf(good), good).not.toBeNull();
  });

  it('a description names its own site, on the page and in Aven', async () => {
    const page = (await from('', 'GET', path('https://app.example/client.json'))).body;
    expect(page).toContain('described by the site <b>app.example</b>');
    expect(online.door.web().waiting[0]).toMatchObject({ from: 'app.example', site: 'claude.ai' });
  });

  it('writes nothing into the page but words', async () => {
    const { id } = await register('', '"><img src=x onerror=alert(1)></bdi><script>', 'https://x.example/"><b>\'&amp;');
    const page = (await from('', 'GET', path(id, 'https://x.example/"><b>\'&amp;'))).body;
    expect(page).not.toMatch(/<(img|script|b>')/);
    expect(page).toContain('&quot;&gt;&lt;img');
  });
});

describe('the page', () => {
  it('takes the code only from the owner’s browser, which names the door', async () => {
    const { id } = await register();
    const held = form((await from('', 'GET', path(id))).body);
    await online.door.showCode(online.door.web().waiting[0]!.ref);
    const code = online.door.web().code!.code;
    const send = (headers: Record<string, string>) => post(online, '/authorize', { ...held, code }, headers);
    for (const headers of [{}, { origin: 'null' }, { origin: 'https://claude.ai' }, { origin: 'https://evil.example' }])
      expect((await send(headers as Record<string, string>)).status).toBe(403);
    expect((await send({ origin: online.base() })).status).toBe(303);
  });

  it('takes the figures as a Hindi keyboard types them, and any other sign as a wrong code', async () => {
    const { id } = await register();
    let held = form((await from('', 'GET', path(id))).body);
    await online.door.showCode(online.door.web().waiting[0]!.ref);
    const { code } = online.door.web().code!;
    const send = (typed: string) => post(online, '/authorize', { ...held, code: typed }, { origin: online.base() });
    const wrong = await send('éééééé');
    expect(wrong.status).toBe(200);
    held = form(await wrong.text());
    const hindi = [...code].map((c) => String.fromCharCode(0x966 + Number(c))).join('');
    expect((await send(hindi)).status).toBe(303);
  });
});

describe('Origin', () => {
  it('online, the servers of Claude and Gemini may name their site; no page may read an answer', async () => {
    await online.door.go();
    const app = await signIn(online);
    const token = { authorization: `Bearer ${app.provider.stored!.access_token}`, accept: 'application/json, text/event-stream', 'content-type': 'application/json' }; // prettier-ignore
    const list = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    for (const origin of ['https://claude.ai', 'https://gemini.google.com', online.base()]) {
      const got = await from('', 'POST', '/mcp', { ...token, origin }, list);
      expect(got.status, origin).toBe(200);
      expect(Object.keys(got.headers).filter((h) => h.startsWith('access-control'))).toEqual([]);
      expect((await register('', 'x', CLAUDE, { origin })).status, origin).toBe(201);
      // What a browser asks first, before a page's own request with a token: never allowed.
      const first = await from('', 'OPTIONS', '/mcp', { origin, 'access-control-request-method': 'POST' });
      expect(first.status).toBe(401);
      expect(Object.keys(first.headers).filter((h) => h.startsWith('access-control'))).toEqual([]);
    }
    for (const origin of [
      'https://evil.example',
      'http://claude.ai',
      'https://claude.ai.evil.example',
      'https://notclaude.ai',
      'https://claude.ai:444',
      'null',
    ])
      // prettier-ignore
      expect((await from('', 'POST', '/mcp', { ...token, origin }, list)).status, origin).toBe(403);
    // Which site was turned away stands in Settings, so that the owner can tell it. Only a site, never "null".
    expect(online.door.web().turnedAway).toMatchObject({ site: 'claude.ai' });
    await from('', 'POST', '/mcp', { origin: 'https://other.example' }, list);
    expect(online.door.web().turnedAway).toMatchObject({ site: 'other.example' });
    // The page itself is for the owner's browser alone.
    expect((await from('', 'GET', path('x'), { origin: 'https://claude.ai' })).status).toBe(403);
    online.door.offline();
    expect(online.door.web().turnedAway).toBeNull();
  });

  it('on this computer alone, only the door’s own', async () => {
    for (const origin of ['https://claude.ai', 'https://gemini.google.com', 'http://localhost:3000'])
      expect((await from('', 'POST', '/register', { origin, 'content-type': 'application/json' }, '{}')).status, origin).toBe(403); // prettier-ignore
    expect(isAppSite('https://claude.ai/')).toBe(false);
  });
});

describe('many who knock', () => {
  beforeEach(() => online.door.go());

  it('one address cannot push out what came from another, nor use up its share', async () => {
    const mine = await register('203.0.113.7');
    const page = await from('203.0.113.7', 'GET', path(mine.id));
    const flood = async (address: string) => {
      const last = [];
      for (let i = 0; i < PER_MINUTE.register + 2; i += 1) last.push(await register(address));
      expect(last.at(-1)!.status).toBe(429);
      for (let i = 0; i < PER_MINUTE.page + 2; i += 1) await from(address, 'GET', path(last[0]!.id));
    };
    for (const address of ['198.51.100.1', '198.51.100.2', '2001:db8:1:2::1']) await flood(address);
    // The same home's network under another number of IPv6 is the same address.
    expect((await register('2001:db8:1:2:9:9:9:9')).status).toBe(429);
    expect(online.door.web().waiting.length).toBe(1 + 3 * ASKS_MOST.each);
    expect(waits(markOf(page.body))).toBe(true);
    expect((await from('203.0.113.7', 'GET', path(mine.id))).status).toBe(200);
  });

  it('from very many addresses, those with the most go first, and only so much is kept', async () => {
    const mine = await register('203.0.113.7');
    const mark = markOf((await from('203.0.113.7', 'GET', path(mine.id))).body);
    for (let i = 1; i <= 9; i += 1)
      for (let k = 0; k < ASKS_MOST.each; k += 1) await from(`198.51.100.${i}`, 'GET', path(mine.id));
    expect(online.door.web().waiting.length).toBe(ASKS_MOST.all);
    expect(waits(mark)).toBe(true);
    for (let i = 0; i < REGISTERED_MOST.all + 10; i += 1) await register(`198.51.101.${i}`);
    // An app whose page is open stays registered meanwhile.
    expect((await from('203.0.113.7', 'GET', path(mine.id))).status).toBe(200);
  });

  it('a new request stands below the others, so that no button moves under the pointer', async () => {
    const { id } = await register();
    const marks = [];
    for (let i = 0; i < 3; i += 1) marks.push(markOf((await from('', 'GET', path(id))).body));
    expect(online.door.web().waiting.map((w) => w.mark)).toEqual(marks);
  });

  it('an app of the owner’s goes on, and renews, while strangers send slowly and send much', async () => {
    const app = await signIn(online);
    const sockets: net.Socket[] = [];
    const slow = (address: string, start: string) => {
      const socket = net.connect(online.port(), '127.0.0.1');
      socket.on('error', () => undefined);
      socket.resume();
      socket.write(`POST ${start} HTTP/1.1\r\nHost: ${NAME}\r\nX-Forwarded-For: ${address}\r\nContent-Type: application/x-www-form-urlencoded\r\nContent-Length: 100\r\n\r\na`); // prettier-ignore
      sockets.push(socket);
    };
    for (let i = 0; i < 300; i += 1) slow(`198.51.100.${i % 3}`, i % 2 ? '/token' : '/mcp');
    await wait(300);
    const open = sockets.filter((s) => !s.destroyed && !s.readableEnded).length;
    expect(open).toBeLessThanOrEqual(3 * UNFINISHED_MOST.each);
    for (let i = 0; i < 150; i += 1) {
      await from('198.51.100.9', 'POST', '/mcp', {}, '{}');
      await from('198.51.100.9', 'GET', '/.well-known/oauth-authorization-server');
      await from('198.51.100.9', 'POST', '/token', { 'content-type': 'application/x-www-form-urlencoded' }, 'grant_type=refresh_token&refresh_token=x'); // prettier-ignore
    }
    online.now.value += ACCESS_TIME + 1000;
    const before = app.provider.stored!.access_token;
    expect((await app.call('list_tags')).ok).toBe(true);
    expect(app.provider.stored!.access_token).not.toBe(before);
    for (const s of sockets) s.destroy();
  });

  it('from any number of addresses, a flood leaves no more behind than was let through', () => {
    let t = 0;
    const limits = new Limits(() => t);
    let through = 0;
    for (let i = 0; i < 100_000; i += 1) if (limits.take(['page', 200], [`page:${i}`, 20])) through += 1;
    expect(through).toBe(200);
    expect(limits.size).toBeLessThanOrEqual(201);
    for (let minute = 1; minute <= 20; minute += 1) {
      t += 60_001;
      for (let i = 0; i < 200; i += 1) limits.take(['page', 200], [`page:${minute}:${i}`, 20]);
    }
    expect(limits.size).toBeLessThan(1000);
    // What was refused is not counted: an address may come again as soon as its own have run out.
    for (let i = 0; i < 30; i += 1) limits.take(['form', 1000], ['form:x', 20]);
    t += 60_001;
    expect(limits.take(['form', 1000], ['form:x', 20])).toBe(true);
  });

  it('an address is used for sharing out only as Funnel writes it', () => {
    expect(cameFrom('203.0.113.7')).toBe('203.0.113.7');
    expect(cameFrom('::ffff:203.0.113.7')).toBe('203.0.113.7');
    expect(cameFrom('2001:db8::1')).toBe('2001:db8:0:0::');
    expect(cameFrom('2001:db8:0:0:5::1')).toBe('2001:db8:0:0::');
    expect(cameFrom('2001:db8:1:2:3:4:5:6')).toBe('2001:db8:1:2::');
    for (const odd of ['', 'x', '1.2.3.4, 5.6.7.8', 'fe80::1%eth0', undefined, ['1.2.3.4']]) expect(cameFrom(odd)).toBe(''); // prettier-ignore
  });

  it('an address that is none is refused as such, not as a fault of Aven’s', async () => {
    for (const at of ['//', '///', '//[', '/\\', '//evil.example/mcp', '/authorize?client_id=%'])
      expect((await from('', 'GET', at)).status, at).toBe(400);
  });
});

describe('renewing side by side', () => {
  const renew = async (client: string, token: string) => {
    const got = await post(online, '/token', { grant_type: 'refresh_token', client_id: client, refresh_token: token });
    return got.status === 200 ? ((await got.json()) as { access_token: string; refresh_token: string }) : null;
  };
  const letIn = async () => {
    const app = await signIn(online);
    return { client: (app.provider.info as { client_id: string }).client_id, token: app.provider.stored!.refresh_token! }; // prettier-ignore
  };
  const apps = () => kit.agent.state().apps.filter((a) => a.door === 'online').length;

  it('within a minute both get tokens, and the app stays let in with either', async () => {
    const { client, token } = await letIn();
    const [one, two] = await Promise.all([renew(client, token), renew(client, token)]);
    expect(one && two && one.refresh_token !== two.refresh_token).toBe(true);
    online.now.value += ACCESS_TIME;
    const three = await renew(client, two!.refresh_token);
    expect(three).not.toBeNull();
    expect(apps()).toBe(1);
  });

  it('but of what was given for one token only one goes on: the other, used later, ends the sign-in', async () => {
    const { client, token } = await letIn();
    const app = await renew(client, token);
    const thief = await renew(client, token);
    online.now.value += 1000;
    expect(await renew(client, app!.refresh_token)).not.toBeNull();
    // At once, though it was never used and a minute has not gone by.
    expect(await renew(client, thief!.refresh_token)).toBeNull();
    expect(apps()).toBe(0);
  });

  it('nor for a token whose follower was used already, nor more than a few times, nor later, nor for another app', async () => {
    const first = await letIn();
    const next = await renew(first.client, first.token);
    await renew(first.client, next!.refresh_token);
    expect(await renew(first.client, first.token)).toBeNull();
    const second = await letIn();
    for (let i = 0; i < GRACE_TIMES; i += 1) expect(await renew(second.client, second.token)).not.toBeNull();
    expect(await renew(second.client, second.token)).toBeNull();
    const third = await letIn();
    await renew(third.client, third.token);
    expect(await renew('another', third.token)).toBeNull();
    expect(apps()).toBe(1);
    online.now.value += GRACE + 1;
    expect(await renew(third.client, third.token)).toBeNull();
    expect(apps()).toBe(0);
  });
});

describe('an app of the owner’s', () => {
  it('makes a change once, though its token runs out while the change is made', async () => {
    const app = await signIn(online);
    const call = kit.agent.call.bind(kit.agent);
    let calls = 0;
    kit.agent.call = async (...given) => {
      const got = await call(...given);
      calls += 1;
      if (calls === 1) online.now.value += ACCESS_TIME + 1000;
      return got;
    };
    expect((await app.call('make_note', { title: 'Once' })).ok).toBe(true);
    expect(calls).toBe(1);
    expect(kit.lib.aiChanges(50, 0)).toHaveLength(1);
  });

  it('gets nothing by naming a session, its own or another’s, and no stream', async () => {
    const app = await signIn(online);
    const headers = { authorization: `Bearer ${app.provider.stored!.access_token}`, accept: 'text/event-stream', 'mcp-session-id': 'another' }; // prettier-ignore
    for (const method of ['GET', 'DELETE']) {
      const got = await from('', method, '/mcp', headers);
      expect(got).toMatchObject({ status: 405, body: '' });
      expect(got.headers['mcp-session-id']).toBeUndefined();
    }
  });

  it('has Aven fetch a picture over https only', async () => {
    const asked: boolean[] = [];
    const { deps } = kit.agent as unknown as { deps: { fetchPicture: (url: string, httpsOnly: boolean) => unknown } };
    const real = deps.fetchPicture;
    deps.fetchPicture = (url, httpsOnly) => (asked.push(httpsOnly), real(url, httpsOnly));
    const app = await signIn(online);
    online.door.letFetch(true);
    const note = kit.ids.hindi;
    const url = 'https://example.org/a.png';
    expect((await app.call('add_picture', { note, rev: kit.lib.readNote(note).rev, url })).ok).toBe(true);
    await kit.agent.call('here', 'Claude', 'add_picture', { note, rev: kit.lib.readNote(note).rev, url });
    expect(asked).toEqual([true, false]);
    // Nor may it leave an address of the owner's network, or one without https, in a note for "Get it" to ask.
    for (const at of [
      'http://example.org/a.png',
      'https://192.168.1.1/a.png',
      'https://printer.local/a.png',
      'http://127.0.0.1:80/x.png',
    ]) {
      // prettier-ignore
      const markdown = `![x](${at})`;
      expect((await app.call('make_note', { title: 'x', markdown })).said, at).toMatch(/must be https/);
      expect((await app.call('add_picture', { note, rev: kit.lib.readNote(note).rev, url: at })).said).toMatch(/must be https/); // prettier-ignore
    }
    expect((await app.call('make_note', { title: 'x', markdown: `![x](${url})` })).ok).toBe(true);
    expect(asked).toHaveLength(2);
  });

  it('is listed with the site it was let in for', async () => {
    await signIn(online);
    expect(kit.agent.state().apps.find((a) => a.door === 'online')).toMatchObject({
      name: 'Claude',
      site: 'claude.ai',
    });
  });

  it('with an ID that was removed in Settings meanwhile, is not let in by a page still open', async () => {
    const made = online.door.makeClient('Gemini')!;
    const held = form((await from('', 'GET', path(made.id, GOOGLE))).body);
    await online.door.showCode(online.door.web().waiting[0]!.ref);
    const { code } = online.door.web().code!;
    online.door.removeClient(made.id);
    expect((await post(online, '/authorize', { ...held, code }, { origin: online.base() })).status).toBe(400);
    expect(online.door.web().waiting).toEqual([]);
  });

  it('may leave out the address back when it changes its yes into tokens, but not name another', async () => {
    const provider = new Provider();
    const { id } = await register();
    provider.info = { client_id: id };
    const yes = await ownerSaysYes(online, new URL(`${online.base()}${path(id)}`));
    const code = new URL(yes.location!).searchParams.get('code')!;
    const got = await post(online, '/token', { grant_type: 'authorization_code', client_id: id, code, code_verifier: 'v'.repeat(50) }); // prettier-ignore
    expect(got.status).toBe(200);
  });
});

describe('what stands in for things in tests', () => {
  it('never counts for the owner’s own folder, by whatever way it is named, nor without a test’s folder', () => {
    const env = { AVEN_PROFILE: `${kit.dir}/../${kit.dir.split(/[\\/]/).pop()}`, AVEN_WEB_URL: 'http://127.0.0.1:1', AVEN_DEV_URL: 'http://127.0.0.1:2', PATH: 'x' }; // prettier-ignore
    expect(testFolder(env, kit.dir)).toBeNull();
    expect(env).toEqual({ PATH: 'x' });
    expect(testFolder({ AVEN_PROFILE: `${kit.dir}/other` }, kit.dir)).toMatch(/other$/);
    expect(testFolder({}, kit.dir)).toBeNull();
    expect(devAddress({ AVEN_DEV_URL: 'http://127.0.0.1:2' })).toBeNull();
    expect(devAddress({ AVEN_DEV_URL: 'http://127.0.0.1:2', AVEN_PROFILE: 'x' })).toBe('http://127.0.0.1:2');
  });
});
