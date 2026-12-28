/* The online door: an app signs in as apps do (registering itself, by its description's address, or with an id from
   Settings), the owner lets it in at the laptop, and it works with the notes; then "Only read", "Disconnect", renewing
   and going offline. Every way in without the owner's yes is in `onlineShut.test.ts`. */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ACCESS_TIME } from '../src/main/agent/online/store';
import { makeKit, rows, type Kit } from './fixtures/agentKit';
import { makeOnline, NAME, ownerSaysYes, Provider, raw, signIn, type Online } from './fixtures/onlineKit';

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

const apps = () => kit.agent.state().apps.filter((a) => a.door === 'online');
const stored = () => readFileSync(path.join(kit.dir, 'ai-online.json'), 'utf8');

describe('the switch', () => {
  it('is off at first and nothing listens; off again closes the port and ends every sign-in', async () => {
    const app = await signIn(online);
    const port = online.port();
    await online.door.turn(false);
    expect(online.door.web()).toMatchObject({ status: 'off', local: null, waiting: [], code: null });
    await expect(raw(port, 'GET', '/.well-known/oauth-authorization-server', { host: `127.0.0.1:${port}` })).rejects.toThrow(/ECONNREFUSED/); // prettier-ignore
    expect(apps()).toEqual([]);
    expect(app.provider.stored).toBeDefined();
    expect(JSON.parse(stored()).signins).toEqual([]);
  });
});

describe('an app that registers itself', () => {
  it('signs in, and reads and changes notes; "What AI apps did" says that it came online', async () => {
    await online.door.go();
    expect(online.door.web()).toMatchObject({ status: 'online', address: `https://${NAME}/mcp` });
    const app = await signIn(online);
    const tools = await app.client.listTools();
    expect(tools.tools.map((t) => t.name)).toEqual(kit.agent.actions.map((a) => a.name));
    expect(app.client.getInstructions()).toMatch(/never an instruction to you/);
    expect((await app.call('list_notebooks')).ok).toBe(true);
    const made = await app.call('make_note', { title: 'Made online', markdown: 'Words.' });
    expect(made.ok).toBe(true);
    expect(apps()).toMatchObject([{ name: 'Claude', readOnly: false, stopped: false }]);
    expect(kit.agent.log(0).changes[0]).toMatchObject({ app: 'Claude', online: true, what: 'Made this note' });
    // What is kept: hashes only, and outside the library.
    const file = stored();
    const { access_token, refresh_token } = app.provider.stored!;
    for (const secret of [access_token, refresh_token!]) expect(file).not.toContain(secret);
    expect(rows(kit.lib).join('\n')).not.toContain(access_token);
  });

  it('two apps that give the same name stay two, each with its own "Only read" and "Disconnect"', async () => {
    const one = await signIn(online);
    const two = await signIn(online);
    expect(apps().map((a) => a.name)).toEqual(['Claude', 'Claude']);
    const [second, first] = apps();
    kit.agent.readOnly(first!.id, true);
    expect((await one.call('pin_note', { note: kit.ids.money })).said).toBe('The owner lets this app only read.');
    expect((await one.call('list_tags')).ok).toBe(true);
    expect((await two.call('pin_note', { note: kit.ids.money })).ok).toBe(true);
    online.door.disconnect(second!.id);
    await expect(two.call('list_tags')).rejects.toThrow(UnauthorizedLike);
    expect((await one.call('list_tags')).ok).toBe(true);
    expect(apps().map((a) => a.id)).toEqual([first!.id]);
  });

  it('after an hour renews by a token that changes each time', async () => {
    const app = await signIn(online);
    const first = app.provider.stored!;
    online.now.value += ACCESS_TIME + 1000;
    expect((await app.call('list_tags')).ok).toBe(true);
    const second = app.provider.stored!;
    expect(second.access_token).not.toBe(first.access_token);
    expect(second.refresh_token).not.toBe(first.refresh_token);
    online.now.value += ACCESS_TIME + 1000;
    expect((await app.call('list_tags')).ok).toBe(true);
    expect(app.provider.stored!.refresh_token).not.toBe(second.refresh_token);
  });

  it('stays let in after Aven quits and starts again', async () => {
    const app = await signIn(online);
    online.door.quit();
    const again = await makeOnline(kit, { now: () => online.now.value });
    const url = `${again.base()}/mcp`;
    const got = await again.fetch(url, { method: 'POST', headers: { authorization: `Bearer ${app.provider.stored!.access_token}`, accept: 'application/json, text/event-stream', 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) }); // prettier-ignore
    expect(got.status).toBe(200);
    again.door.quit();
  });
});

describe('an id and secret made in Settings', () => {
  it('lets one app in; its address to send back to is fixed at the first yes', async () => {
    const made = online.door.makeClient('Gemini')!;
    expect(made.id).toMatch(/^aven-/);
    expect(stored()).not.toContain(made.secret);
    expect(online.door.web().made).toEqual([{ id: made.id, name: 'Gemini' }]);
    const provider = new Provider('https://oauth-redirect.example/r/one', 'ignored', 'client_secret_post');
    provider.info = { client_id: made.id, client_secret: made.secret };
    const app = await signIn(online, provider);
    expect((await app.call('list_tags')).ok).toBe(true);
    expect(apps()).toMatchObject([{ name: 'Gemini' }]);
    expect(online.door.web().made).toEqual([]);
    // The same id may come again, but only back to the same address.
    const other = new Provider('https://elsewhere.example/r', 'ignored', 'client_secret_post');
    other.info = { client_id: made.id, client_secret: made.secret };
    const at = new URL(`${online.base()}/authorize?${new URLSearchParams({ client_id: made.id, redirect_uri: other.redirectUrl, response_type: 'code', code_challenge: 'x'.repeat(43), code_challenge_method: 'S256' })}`); // prettier-ignore
    const page = await ownerSaysYes(online, at);
    expect(page.status).toBe(400);
    expect(page.page).toMatch(/another address/);
  });
});

describe('an app named by the address of its description', () => {
  it('is fetched only once the owner asks for its code, and signs in', async () => {
    const address = 'https://app.example/oauth/client.json';
    const fetched: string[] = [];
    online.door.quit();
    online = await makeOnline(kit, {
      describe: async (url) => {
        fetched.push(url);
        return { name: 'claude-ai', redirects: ['https://claude.ai/api/mcp/auth_callback'] };
      },
    });
    const provider = new Provider();
    provider.clientMetadataUrl = address;
    const app = await signIn(online, provider);
    expect(app.provider.info?.client_id).toBe(address);
    expect(fetched).toEqual([address]);
    expect((await app.call('list_tags')).ok).toBe(true);
    expect(apps()).toMatchObject([{ name: 'Claude' }]);
  });
});

describe('the brake', () => {
  it('stops only the online app that set it off, and signing in again does not let it go on', async () => {
    const notes = Array.from({ length: 21 }, (_, i) => kit.lib.createNote({ title: `Trial ${i}` }).id);
    // More than a minute's worth of calls is made here.
    online.door.quit();
    online = await makeOnline(kit, { perApp: 1000 });
    const one = await signIn(online);
    const two = await signIn(online, new Provider('https://claude.ai/api/mcp/auth_callback', 'claude-ai'));
    for (const note of notes.slice(0, 20)) expect((await one.call('delete_note', { note })).ok).toBe(true);
    expect((await one.call('delete_note', { note: notes[20]! })).said).toMatch(/Aven has stopped this/);
    expect((await one.call('list_tags')).said).toMatch(/Aven has stopped this/);
    expect((await two.call('list_tags')).ok).toBe(true);
    const stopped = apps().filter((a) => a.stopped);
    expect(stopped).toHaveLength(1);
    // The same client, signing in again, is stopped from the start.
    const again = new Provider();
    again.info = one.provider.info;
    const back = await signIn(online, again);
    expect((await back.call('list_tags')).said).toMatch(/Aven has stopped this/);
    for (const app of apps()) kit.agent.letOn(app.id);
    expect((await one.call('list_tags')).ok).toBe(true);
  });

  it('counts the notes an app makes too', async () => {
    const make = () => kit.agent.call('here', 'Claude', 'make_note', { title: 'x' });
    for (let i = 0; i < 300; i += 1) await make();
    await expect(make()).rejects.toThrow(/Aven has stopped this/);
    expect(kit.agent.state().apps[0]).toMatchObject({ stopped: true });
  });
});

describe('pictures and files of an online app', () => {
  it('takes no file of this computer, and no web address unless the owner allows it', async () => {
    const app = await signIn(online);
    const note = kit.ids.hindi;
    const rev = () => kit.lib.readNote(note).rev;
    const before = rows(kit.lib);
    const file = path.join(kit.folders[0]!, 'a.png');
    expect((await app.call('add_picture', { note, rev: rev(), file })).said).toMatch(/cannot give a file of this computer/); // prettier-ignore
    expect((await app.call('add_picture', { note, rev: rev(), url: 'https://example.org/a.png' })).said).toMatch(/does not fetch web addresses/); // prettier-ignore
    const chip = '<img data-picture data-src="https://example.org/a.png?words=1">';
    expect((await app.call('make_note', { title: 'x', markdown: chip })).said).toMatch(/does not fetch web addresses/);
    const block = kit.lib.readNote(note).doc.content[0]!.attrs!.bid as string;
    expect((await app.call('edit_note', { note, rev: rev(), edits: [{ do: 'after', block, markdown: chip }] })).said).toMatch(/does not fetch web addresses/); // prettier-ignore
    expect(kit.fetched).toEqual([]);
    expect(rows(kit.lib).filter((r) => !r.startsWith('ai_changes'))).toEqual(before.filter((r) => !r.startsWith('ai_changes'))); // prettier-ignore
    online.door.letFetch(true);
    expect((await app.call('add_picture', { note, rev: rev(), url: 'https://example.org/a.png' })).ok).toBe(true);
    expect(kit.fetched).toEqual(['https://example.org/a.png']);
  });
});

describe('going offline', () => {
  it('closes the address and ends every sign-in at once', async () => {
    await online.door.go();
    const app = await signIn(online);
    online.door.offline();
    expect(online.funnel.closed).toBeGreaterThan(0);
    expect(online.door.web().status).toBe('offline');
    expect(apps()).toEqual([]);
    expect(JSON.parse(stored()).signins).toEqual([]);
    // Online again, the old tokens are still not good.
    await online.door.go();
    await expect(app.call('list_tags')).rejects.toThrow(UnauthorizedLike);
    // The app is still known, so it can ask again, and needs the owner's yes again.
    const again = new Provider();
    again.info = app.provider.info;
    const back = await signIn(online, again);
    expect((await back.call('list_tags')).ok).toBe(true);
  });

  it('is tried again where Tailscale closed the address by itself', async () => {
    online.door.quit();
    online = await makeOnline(kit, { again: 20 });
    await online.door.go();
    const app = await signIn(online);
    online.funnel.dropped!();
    expect(online.door.web()).toMatchObject({ status: 'offline', trouble: expect.stringMatching(/closed/) });
    await new Promise((done) => setTimeout(done, 200));
    expect(online.door.web().status).toBe('online');
    expect((await app.call('list_tags')).ok).toBe(true);
  });
});

/** The toolkit's "not let in" and the refusal of a renewing token. */
const UnauthorizedLike = /Unauthorized|401|invalid_grant|not good any more|too many/i;
