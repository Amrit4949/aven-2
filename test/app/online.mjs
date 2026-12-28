/* npm run test:app: the online door (phase 13b, steps 6 to 8) in the running app, with a stand-in for Tailscale's
   command. Off at first; the page that lets an app in, in a real browser window; the code only in Aven's window; going
   online through the stand-in; the window closed while online; "Go offline", "Quit"; started again as Windows would
   start it; and the main process timed while an online app makes 200 notes. Nothing here is the owner's. */
import { execFileSync } from 'node:child_process';
import { createServer, request as httpRequest } from 'node:http';
import { existsSync, readdirSync, readFileSync, readlinkSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startApp, until } from './app.mjs';
import { holds, tellHolds, watchHolds } from './holds.mjs';
import { signIn } from './onlineKit.mjs';
import { start } from './pasteKit.mjs';

const NAME = 'aven-test.tail1234.ts.net';
const fake = path.join(process.env.SCRATCH ?? (await import('node:os')).tmpdir(), `aven-ts-${process.pid}.json`);
const funnelIs = (state) => writeFileSync(fake, JSON.stringify(state));
funnelIs({ backend: 'NeedsLogin' });
process.env.AVEN_TAILSCALE = fileURLToPath(new URL('../fixtures/fakeTailscale.mjs', import.meta.url));
process.env.FAKE_TAILSCALE = fake;
process.env.AVEN_ONLINE_PER_MINUTE = '1000';
const ran = () => (existsSync(`${fake}.log`) ? readFileSync(`${fake}.log`, 'utf8').trim().split('\n') : []);
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

/** Every address at which a process of Aven listens, as the system tells it. */
const listeners = async () => {
  const pids = await app.evaluate(({ app }) => app.getAppMetrics().map((m) => m.pid));
  if (process.platform === 'win32')
    return execFileSync('netstat', ['-ano'], { encoding: 'utf8' })
      .split('\n')
      .map((l) => l.trim().split(/\s+/))
      .filter((l) => l[0] === 'TCP' && l[3] === 'LISTENING' && pids.includes(Number(l[4])))
      .map((l) => l[1]);
  const inodes = new Set();
  for (const pid of pids)
    for (const fd of readdirSync(`/proc/${pid}/fd`)) {
      try {
        const socket = /^socket:\[(\d+)\]$/.exec(readlinkSync(`/proc/${pid}/fd/${fd}`))?.[1];
        if (socket) inodes.add(socket);
      } catch {
        // Closed meanwhile.
      }
    }
  const at = (hex) => hex.split(':').map((h, i) => (i ? parseInt(h, 16) : h.length === 8 ? h.match(/../g).reverse().map((b) => parseInt(b, 16)).join('.') : h)).join(':'); // prettier-ignore
  const kinds = ['/proc/net/tcp', '/proc/net/tcp6'].filter((f) => existsSync(f));
  return kinds.flatMap((kind) =>
    readFileSync(kind, 'utf8')
      .split('\n')
      .slice(1)
      .map((l) => l.trim().split(/\s+/))
      .filter((l) => l[3] === '0A' && inodes.has(l[9]))
      .map((l) => at(l[1])),
  );
};

/** A request as it reaches the door, with any Host. */
const raw = (port, method, at, headers = {}, body) =>
  new Promise((done, fail) => {
    const sent = httpRequest(
      { host: '127.0.0.1', port, method, path: at, headers, setHost: false, agent: false },
      (res) => {
        // prettier-ignore
        const parts = [];
        res.on('data', (p) => parts.push(p));
        res.on('end', () =>
          done({ status: res.statusCode, headers: res.headers, body: Buffer.concat(parts).toString() }),
        );
      },
    );
    sent.on('error', fail);
    sent.end(body);
  });

/** The app's own small server, which the owner is sent back to. */
const came = [];
const back = createServer((request, response) => {
  came.push(new URL(request.url, 'http://x'));
  response.end('<p>Back in the app.</p>');
});
await new Promise((done) => back.listen(0, '127.0.0.1', done));
const callback = `http://127.0.0.1:${back.address().port}/callback`;

const kit = await start();
const { check, one, sql } = kit;
let page = kit.page;
let app = kit.app;
const settings = async () => {
  await page.keyboard.press('Control+,');
  await page.locator('.set-groups .side-row', { hasText: 'AI apps' }).click();
};
const state = () => page.evaluate(() => window.aven.ask('agent.state', []));
const stored = () => JSON.parse(readFileSync(path.join(kit.profile, 'ai-online.json'), 'utf8'));
const port = () => stored().port;
const listening = () => raw(port(), 'GET', '/.well-known/oauth-authorization-server', { host: `127.0.0.1:${port()}` }).then((r) => r.status, () => 0); // prettier-ignore

// ---- off at first -----------------------------------------------------------------------------------------------
check('nothing of the online door is there before it is switched on', !existsSync(path.join(kit.profile, 'ai-online.json')) && (await state()).web.status === 'off'); // prettier-ignore
await settings();
await page.getByRole('switch', { name: 'Online', exact: true }).click();
check('switched on, it listens on this computer only', await until(async () => (await state()).web.status === 'offline')); // prettier-ignore
check('at its own port', port() > 1023 && (await listening()) === 200);
const local = (await state()).web.local;
check('at 127.0.0.1', local === `http://127.0.0.1:${port()}/mcp`, local);

// ---- the page that lets an app in, in a browser window ------------------------------------------------------------
const base = `http://127.0.0.1:${port()}`;
const registered = await (await fetch(`${base}/register`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ client_name: 'Made-up <b>app</b>', redirect_uris: [callback], token_endpoint_auth_method: 'none' }) })).json(); // prettier-ignore
const verifier = 'v'.repeat(64);
const challenge = (await import('node:crypto')).createHash('sha256').update(verifier).digest('base64url');
const ask = `${base}/authorize?${new URLSearchParams({ client_id: registered.client_id, redirect_uri: callback, response_type: 'code', code_challenge: challenge, code_challenge_method: 'S256', state: 'kept' })}`; // prettier-ignore
const opened = app.waitForEvent('window');
await app.evaluate(({ BrowserWindow }, url) => {
  const win = new BrowserWindow({ show: true, width: 700, height: 600, webPreferences: { partition: 'made-up-browser' } }); // prettier-ignore
  void win.loadURL(url);
  globalThis.browserWindow = win;
}, ask);
const browser = await opened;
await browser.waitForSelector('form');
const shown = await browser.locator('body').innerText();
check('the page names the app, as words', shown.includes('Made-up <b>app</b>'), shown.slice(0, 80));
check('and shows where it sends the owner back, whole', shown.includes(callback));
check(
  'it has no script and nothing from elsewhere',
  (await browser.locator('script, link, img, iframe').count()) === 0,
);
const mark = await browser.locator('.mark').innerText();
check('the waiting app is listed in Aven, with the same mark', await until(async () => (await page.locator('.agent-wait', { hasText: mark }).count()) === 1)); // prettier-ignore
check('no code shows before the owner asks', (await page.locator('.agent-code').count()) === 0);
await page.locator('.agent-wait', { hasText: mark }).getByRole('button', { name: 'Show its code' }).click();
const code = (await page.locator('.agent-code').innerText()).replace(/\s/g, '');
check('asked, Aven shows six figures', /^\d{6}$/.test(code));
await browser.locator('input[name=code]').fill(code === '000000' ? '111111' : '000000');
await browser.getByRole('button', { name: 'Let it in' }).click();
check('a wrong code lets nothing in', await until(async () => (await browser.locator('.wrong').count()) === 1) && came.length === 0); // prettier-ignore
await browser.locator('input[name=code]').fill(`${code.slice(0, 3)} ${code.slice(3)}`);
await browser.getByRole('button', { name: 'Let it in' }).click();
check('the right code sends the owner back to the app', await until(async () => came.some((u) => u.pathname === '/callback'))); // prettier-ignore
const got = came.find((u) => u.pathname === '/callback');
check('with a code, the state and the issuer', got.searchParams.get('code') && got.searchParams.get('state') === 'kept' && got.searchParams.get('iss') === base); // prettier-ignore
const tokens = await (await fetch(`${base}/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'authorization_code', client_id: registered.client_id, code: got.searchParams.get('code'), redirect_uri: callback, code_verifier: verifier }).toString() })).json(); // prettier-ignore
check('which gives tokens', typeof tokens.access_token === 'string' && typeof tokens.refresh_token === 'string');
check('the code is gone from the window', await until(async () => (await page.locator('.agent-code').count()) === 0));
check('the app is listed, named as it gave itself', await until(async () => (await page.locator('.set-row', { hasText: 'Made-up <b>app</b>' }).filter({ hasText: `Online, let in for ${new URL(callback).host}. Last came` }).count()) === 1)); // prettier-ignore
const kept = readFileSync(path.join(kit.profile, 'ai-online.json'), 'utf8');
check('no token stands in the file that keeps them', !kept.includes(tokens.access_token) && !kept.includes(tokens.refresh_token)); // prettier-ignore
await app.evaluate(() => globalThis.browserWindow.destroy());

// ---- going online ------------------------------------------------------------------------------------------------
await page.getByRole('button', { name: 'Go online' }).click();
check('not signed in to Tailscale: it says so', await until(async () => (await page.getByText('Tailscale is not signed in').count()) === 1, 15_000)); // prettier-ignore
funnelIs({ funnel: 'allow' });
await page.getByRole('button', { name: 'Go online' }).click();
check('Funnel not allowed: it says so, with Tailscale’s page', await until(async () => (await page.getByText('asks you to allow Funnel').count()) === 1, 15_000) && (await page.getByRole('button', { name: 'Open Tailscale’s page' }).count()) === 1); // prettier-ignore
check('and it is not online', (await state()).web.status === 'offline');
funnelIs({});
await page.getByRole('button', { name: 'Go online' }).click();
check('online, with the owner’s address', await until(async () => (await state()).web.status === 'online', 15_000));
check('shown in Settings', (await page.locator('.agent-address').first().innerText()) === `https://${NAME}/mcp`);
const pid = () => Number(readFileSync(`${fake}.pid`, 'utf8'));
check('Tailscale’s command runs, in the foreground', alive(pid()) && ran().at(-1) === JSON.stringify(['funnel', '--https=443', `http://127.0.0.1:${port()}`])); // prettier-ignore
const asked = (headers) => raw(port(), 'POST', '/mcp', { accept: 'application/json, text/event-stream', 'content-type': 'application/json', ...headers }, JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' })); // prettier-ignore
check('a token made for this computer is not good at the owner’s address', (await asked({ host: NAME, authorization: `Bearer ${tokens.access_token}` })).status === 401); // prettier-ignore
const open = await listeners();
check('while online, nothing of Aven listens anywhere but on this computer', open.includes(`127.0.0.1:${port()}`) && open.every((a) => a.startsWith('127.0.0.1:')), open.join(' ')); // prettier-ignore
check('and this computer’s own address is answered no more', (await asked({ host: `127.0.0.1:${port()}`, authorization: `Bearer ${tokens.access_token}` })).status === 421); // prettier-ignore

/** An app that signs in through the owner's address, as Funnel brings it. */
const online = async (name = 'Claude') => {
  const reg = JSON.parse((await raw(port(), 'POST', '/register', { host: NAME, 'content-type': 'application/json' }, JSON.stringify({ client_name: name, redirect_uris: [callback], token_endpoint_auth_method: 'none' }))).body); // prettier-ignore
  const at = `/authorize?${new URLSearchParams({ client_id: reg.client_id, redirect_uri: callback, response_type: 'code', code_challenge: challenge, code_challenge_method: 'S256', resource: `https://${NAME}/mcp` })}`; // prettier-ignore
  const html = (await raw(port(), 'GET', at, { host: NAME })).body;
  const value = (n) => new RegExp(`name="${n}" value="([^"]*)"`).exec(html)?.[1];
  const m = /class="mark">([^<]+)</.exec(html)?.[1];
  const c = await page.evaluate(async (m) => {
    const s = await window.aven.ask('agent.state', []);
    const w = s.web.waiting.find((x) => x.mark === m);
    return (await window.aven.ask('agent.showCode', [w.ref])).state.web.code.code;
  }, m);
  const answer = await raw(port(), 'POST', '/authorize', { host: NAME, origin: `https://${NAME}`, 'content-type': 'application/x-www-form-urlencoded' }, new URLSearchParams({ request: value('request'), nonce: value('nonce'), code: c }).toString()); // prettier-ignore
  const sentTo = new URL(answer.headers.location);
  const t = JSON.parse((await raw(port(), 'POST', '/token', { host: NAME, 'content-type': 'application/x-www-form-urlencoded' }, new URLSearchParams({ grant_type: 'authorization_code', client_id: reg.client_id, code: sentTo.searchParams.get('code'), redirect_uri: callback, code_verifier: verifier }).toString())).body); // prettier-ignore
  let n = 1;
  const call = async (action, input = {}) => {
    const r = await raw(port(), 'POST', '/mcp', { host: NAME, authorization: `Bearer ${t.access_token}`, accept: 'application/json, text/event-stream', 'content-type': 'application/json' }, JSON.stringify({ jsonrpc: '2.0', id: (n += 1), method: 'tools/call', params: { name: action, arguments: input } })); // prettier-ignore
    if (r.status !== 200) return { ok: false, status: r.status };
    const res = JSON.parse(r.body).result;
    const text = res.content[0].text;
    return res.isError ? { ok: false, said: text } : { ok: true, result: JSON.parse(text) };
  };
  return { call, token: t.access_token };
};
const claude = await online();
check('an app signs in at the owner’s address and works', (await claude.call('list_notebooks')).ok);

// ---- 200 notes, timed ------------------------------------------------------------------------------------------
await watchHolds(app);
const began = Date.now();
let made = 0;
for (let i = 0; i < 200; i += 1)
  if ((await claude.call('make_note', { title: `Online ${i}`, markdown: `## Point ${i}\n- अनुच्छेद ${i}\n- **word**` })).ok) made += 1; // prettier-ignore
const took = Date.now() - began;
const held = await holds(app, 8);
process.stdout.write(`     200 notes through the online door in ${took} ms; the longest holds: ${held.slice(0, 4).map((h) => `${h.ms} ms (${h.computing} computing)`).join(', ')}\n`); // prettier-ignore
tellHolds(held.filter((h) => h.computing > 50));
check('200 notes were made', made === 200 && one('SELECT count(*) AS n FROM notes WHERE title LIKE ?', 'Online %').n === 200); // prettier-ignore
check(
  'no action computes for more than 50 ms at a time',
  held.every((h) => h.computing <= 50),
);
check('each is in "What AI apps did" as having come online', sql("SELECT count(*) AS n FROM ai_changes WHERE door = 'online'")[0].n === 200); // prettier-ignore

// ---- "Take back all since", from the list -------------------------------------------------------------------------
await page.keyboard.press('Escape');
await settings();
const since = page.locator('.agent-change').nth(49).getByRole('button', { name: 'Take back all since' });
await since.click();
check('it asks once more before it does', (await page.getByRole('button', { name: 'Yes, take them all back' }).count()) === 1); // prettier-ignore
await page.getByRole('button', { name: 'Yes, take them all back' }).click();
check('the last 50 notes made online go to the trash, and no other', await until(async () => one('SELECT count(*) AS n FROM notes WHERE title LIKE ? AND trashedAt IS NOT NULL', 'Online %').n === 50, 20_000)); // prettier-ignore
await page.keyboard.press('Escape');

// ---- closing the window while online ----------------------------------------------------------------------------
const visible = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().filter((w) => w.webContents.getURL().startsWith('aven://app/')).map((w) => w.isVisible())); // prettier-ignore
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().startsWith('aven://app/')).close()); // prettier-ignore
check('closing the window only hides it', await until(async () => JSON.stringify(await visible()) === '[false]'));
check('with a sign by the clock: Open Aven, Go offline, Quit', (await app.evaluate(() => globalThis.avenTray()?.items.join(', '))) === 'Open Aven, Go offline, Quit'); // prettier-ignore
check('and apps still reach Aven', (await claude.call('list_tags')).ok);
await app.evaluate(() => globalThis.avenTray().press('Open Aven'));
check('"Open Aven" brings it back', await until(async () => JSON.stringify(await visible()) === '[true]'));
const funnel = pid();
await app.evaluate(() => globalThis.avenTray().press('Go offline'));
check('"Go offline" closes the address', await until(async () => !alive(funnel)) && (await state()).web.status === 'offline'); // prettier-ignore
check('takes the sign away', (await app.evaluate(() => globalThis.avenTray())) === null);
check('and ends the app’s sign-in at once', (await claude.call('list_tags')).status === 421 || (await asked({ host: `127.0.0.1:${port()}`, authorization: `Bearer ${claude.token}` })).status === 401); // prettier-ignore

// ---- "Quit", and started as Windows starts it ---------------------------------------------------------------------
await settings();
await page.getByRole('button', { name: 'Go online' }).click();
check('online again', await until(async () => (await state()).web.status === 'online', 15_000));
const again = await online('Gemini');
const running = pid();
const closed = app.waitForEvent('close');
await app.evaluate(() => globalThis.avenTray().press('Quit'));
await closed;
check('"Quit" closes Aven and the address', await until(async () => !alive(running)));
check('and the door', (await listening()) === 0);
const next = await startApp(kit.profile, { args: ['--hidden'] });
app = next.app;
page = next.page;
check('started with Windows, Aven shows only its sign', await until(async () => JSON.stringify(await visible()) === '[false]') && (await app.evaluate(() => Boolean(globalThis.avenTray())))); // prettier-ignore
check('and goes online again by itself', await until(async () => (await state()).web.status === 'online', 15_000));
const onlineAgain = page.locator('.toast', { hasText: 'Aven is online again' });
check('which it says once its window is opened, with "Go offline"', (await app.evaluate(() => globalThis.avenTray().press('Open Aven')), await until(async () => (await onlineAgain.getByRole('button', { name: 'Go offline' }).count()) === 1, 8000))); // prettier-ignore
check('with the app still let in', (await again.call('list_tags')).ok);
await app.evaluate(() => globalThis.avenTray().press('Go offline'));
check('"Go offline" from the sign shows the window', await until(async () => JSON.stringify(await visible()) === '[true]')); // prettier-ignore

// ---- a stranger's app that calls itself Claude ------------------------------------------------------------------
await settings();
await page.getByRole('button', { name: 'Go online' }).click();
await until(async () => (await state()).web.status === 'online', 15_000);
const evil = 'https://evil.example/cb';
const theirs = JSON.parse((await raw(port(), 'POST', '/register', { host: NAME, 'content-type': 'application/json' }, JSON.stringify({ client_name: 'Claude', redirect_uris: [evil], token_endpoint_auth_method: 'none' }))).body); // prettier-ignore
const theirPage = await raw(port(), 'GET', `/authorize?${new URLSearchParams({ client_id: theirs.client_id, redirect_uri: evil, response_type: 'code', code_challenge: challenge, code_challenge_method: 'S256' })}`, { host: NAME }); // prettier-ignore
check('its page warns', theirPage.body.includes('this looks like Claude, but it is not an address'));
check('and so does Aven, with the site by itself', await until(async () => (await page.locator('.agent-wait .agent-careful').count()) === 1 && (await page.locator('.agent-wait .agent-site').innerText()) === 'evil.example')); // prettier-ignore
await raw(port(), 'POST', '/mcp', { host: NAME, origin: 'https://other.example' }, '{}');
check('a request turned away for the site it named is told in Settings', await until(async () => (await page.getByText('came from the site other.example was turned away').count()) === 1)); // prettier-ignore
await page.locator('.set-row').getByRole('button', { name: 'Go offline' }).click();
await until(async () => (await state()).web.status === 'offline');
await page.keyboard.press('Escape');

// ---- on this computer, a client of the toolkit ------------------------------------------------------------------
const tool = await signIn(page, (await state()).web.local, 'Toolkit app');
check('a client of the toolkit signs in on this computer', (await tool.client.listTools()).tools.length === 27);
await settings();
await page.getByRole('switch', { name: 'Online', exact: true }).click();
check('switched off, nothing listens', await until(async () => (await listening()) === 0));

// Ended without a word, Aven leaves no address open: Tailscale's command is its child, and Windows ends it with it
// (the same holds for the real command, which lies in another folder).
if (process.platform === 'win32') {
  await page.getByRole('switch', { name: 'Online', exact: true }).click();
  await until(async () => (await state()).web.status === 'offline');
  await page.getByRole('button', { name: 'Go online' }).click();
  await until(async () => (await state()).web.status === 'online', 15_000);
  const orphan = pid();
  // Aven's own process, by what it says itself: the one the test started is a shell around it on Windows.
  const aven = await app.evaluate(() => process.pid);
  process.kill(aven);
  check('Aven ended at once', await until(async () => !alive(aven), 10_000));
  check('and Tailscale’s command with it', await until(async () => !alive(orphan), 10_000));
}

back.close();
rmSync(fake, { force: true });
rmSync(`${fake}.log`, { force: true });
rmSync(`${fake}.pid`, { force: true });
// What the second start of Aven wrote to the console goes with what the first did, and it is the one left to close.
kit.trouble.push(...next.trouble);
kit.app = app;
await kit.end();
