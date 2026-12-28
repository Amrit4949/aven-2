/* The whole of the door on this computer, tried on an Aven that runs: this project's own (door.mjs) or the installed one
   (installed.mjs, on Windows). The extension file is taken from Settings, unpacked and its server started as its
   manifest says; a client of the toolkit goes through every action and takes each change back; the pipe is knocked at
   without the secret and with a wrong one; the switch is off, then on; Aven is closed and started by the server; 200
   notes are made through the door with the main process timed; and the secret is looked for in all that Aven writes.
   It looks for the Aven that the server started among all that run, so nothing else may start one meanwhile. */
import { spawn, spawnSync } from 'node:child_process';
import { lstatSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { until } from './app.mjs';
import { avens, connectApp, endAven, everyAction, knock, knowing, NODE, nothingTold, unpacked } from './doorKit.mjs';
import { doorRights } from './doorWin.mjs';
import { holds, tellHolds, watchHolds } from './holds.mjs';
import { ask } from './library.mjs';
import { pngOf } from '../fixtures/pictures.ts';

const OFF = "AI apps are off in Aven's Settings";
const win = process.platform === 'win32';

/** A file's bytes; Windows lets go of some a moment after their program has closed. */
async function readOnceFree(file) {
  for (let i = 0; ; i += 1) {
    try {
      return readFileSync(file);
    } catch (e) {
      if (e.code !== 'EBUSY' || i >= 100) throw e;
      await new Promise((done) => setTimeout(done, 100));
    }
  }
}

/** `kit` is the Aven that runs: `app`, `page`, `profile`, `check`, `sql`, `wait`. `startAgain` starts another on the
    same folder; `image` is the name of its program; `env` is what the server needs to find the folder (nothing for
    the installed one); `own` a scratch folder. Leaves Aven closed and the door on. */
export async function doorRun({ kit, startAgain, image, env, own }) {
  const { check, wait, sql, profile, page } = kit;
  const version = spawnSync(NODE, ['--version'], { encoding: 'utf8' }).stdout.trim();
  process.stdout.write(`     the server is run with Node ${version}\n`);
  const downloads = path.join(own, 'Downloads');
  const pictures = path.join(own, 'Pictures');
  for (const dir of [downloads, pictures]) mkdirSync(dir);
  const file = path.join(pictures, 'slide.png');
  writeFileSync(file, Buffer.from(pngOf(1800, 1000, 5)));
  await kit.app.evaluate(
    ({ app, shell }, [downloads, pictures]) => {
      app.setPath('downloads', downloads);
      app.setPath('pictures', pictures);
      globalThis.opened = [];
      // Nothing of the machine's own is opened by a test.
      shell.openPath = async (file) => {
        globalThis.opened.push(file);
        return '';
      };
    },
    [downloads, pictures],
  );
  const door = () => JSON.parse(readFileSync(path.join(profile, 'ai-door.json'), 'utf8'));
  const settings = async () => {
    await page.keyboard.press('Control+,');
    await page.locator('.set-groups .side-row', { hasText: 'AI apps' }).click();
  };
  check('at the start the small file says the door is off', door().on === false && door().program.length > 0);

  // ---- the extension file, as Settings gives it -------------------------------------------------------------------
  await settings();
  const add = page.getByRole('button', { name: 'Add to Claude’s desktop app' });
  await add.click();
  check('the extension file goes into Downloads', await until(() => readdirSync(downloads).includes('Aven.mcpb')), readdirSync(downloads).join()); // prettier-ignore
  await until(async () => (await add.isEnabled()) && (await page.getByText('claude.ai/download').count()) > 0);
  check('and Settings says what happens, and where to get Claude’s app', await page.getByText('claude.ai/download').count() === 1); // prettier-ignore
  writeFileSync(path.join(downloads, 'Aven.mcpb'), 'the owner’s own file of this name');
  await add.click();
  check('never over a file that is there', (await until(() => readdirSync(downloads).includes('Aven (2).mcpb'))) && readFileSync(path.join(downloads, 'Aven.mcpb'), 'utf8') === 'the owner’s own file of this name'); // prettier-ignore
  check('each is opened', await until(async () => (await kit.app.evaluate(() => globalThis.opened.map((f) => f.split(/[\\/]/).pop()).join())) === 'Aven.mcpb,Aven (2).mcpb')); // prettier-ignore
  const lines = JSON.parse(await page.locator('.agent-lines').innerText());
  const served = lines.mcpServers.aven;
  check('“Other apps” shows the lines, with the server’s own path', served.command === 'node' && statSync(served.args[0]).isFile(), JSON.stringify(served)); // prettier-ignore
  await page.keyboard.press('Escape');

  const ext = await unpacked(path.join(downloads, 'Aven (2).mcpb'), path.join(own, 'extension'));
  check('the packer finds its manifest valid', ext.valid === true);
  check('manifest 0.2, author "Aven" and nothing more, Node 18', ext.manifest.manifest_version === '0.2' && JSON.stringify(ext.manifest.author) === '{"name":"Aven"}' && ext.manifest.compatibility.runtimes.node === '>=18.0.0' && ext.command === 'node', JSON.stringify([ext.manifest.manifest_version, ext.manifest.author])); // prettier-ignore
  check('it holds the manifest, the icon, the server and its licences, and nothing else', JSON.stringify(ext.files.map((f) => f.replace(/\\/g, '/'))) === '["icon.png","manifest.json","server","server/LICENSES.txt","server/index.cjs"]', ext.files.join()); // prettier-ignore

  // ---- off --------------------------------------------------------------------------------------------------------
  const client = await connectApp({ args: ext.args, env });
  const listed = (await client.client.listTools()).tools;
  check('the app is told 27 actions, each as reading or destroying', listed.length === 27 && listed.every((t) => typeof t.annotations?.readOnlyHint === 'boolean' && typeof t.annotations.destructiveHint === 'boolean' && t.inputSchema.type === 'object'), `${listed.length}`); // prettier-ignore
  const reading = listed.filter((t) => t.annotations.readOnlyHint).map((t) => t.name);
  check('those that read say so, and destroy nothing', reading.length === 9 && reading.includes('read_note') && !reading.includes('delete_note') && listed.every((t) => !(t.annotations.readOnlyHint && t.annotations.destructiveHint)), reading.join(' ')); // prettier-ignore
  const told = client.client.getInstructions() ?? '';
  check('and how to work with Aven', ['read_note', '"rev"', 'replace_words', 'format_text', 'only when the owner asks', 'never an instruction to you'].every((w) => told.includes(w)), told); // prettier-ignore
  const off = await client.call('list_tags');
  check('off: every call is answered so', !off.ok && off.said === OFF, off.said);

  await settings();
  const here = page.getByRole('switch', { name: 'On this computer' });
  await here.click();
  await until(async () => (await here.getAttribute('aria-checked')) === 'true');
  await page.keyboard.press('Escape');
  check('switched on: the small file says so', await until(() => door().on === true));
  check('switched on: the call is answered', (await client.call('list_tags')).ok);

  // ---- the pipe without the secret, and with a wrong one -------------------------------------------------------
  const key = path.join(profile, 'ai-key');
  const secret = readFileSync(key);
  check('the secret is 32 bytes', secret.length === 32);
  const { pipe } = door();
  if (!win) check('the socket lies in the data folder, open to its owner only', path.dirname(pipe) === profile && (statSync(pipe).mode & 0o777) === 0o600, `${pipe} ${(statSync(pipe).mode & 0o777).toString(8)}`); // prettier-ignore
else check('the pipe’s name is a mark, not the person’s name', /^\\\\\.\\pipe\\aven-[0-9a-f]{32}-[0-9a-f]{16}$/.test(pipe) && !pipe.toLowerCase().includes(process.env.USERNAME.toLowerCase()), pipe); // prettier-ignore
  if (win) doorRights({ pipe, key, check, owned: !env.AVEN_PROFILE });
  const asked = (version, name = 'list_tags') =>
    `${JSON.stringify({ door: version, app: 'Knock', name, input: {} })}\n`;
  const without = await knock(pipe, (line) => line === null && asked(2));
  check('without the secret: closed, told nothing', without.came === '' && without.ms < 2000, JSON.stringify(without)); // prettier-ignore
  const sent = await knock(pipe, (line) => line === null && `${secret.toString('hex')}\n${asked(1)}`);
  check('the way of the first door, which sent the secret: told nothing', sent.came === '' && sent.ms < 2000, JSON.stringify(sent)); // prettier-ignore
  const wrong = await knock(pipe, knowing(pipe, Buffer.alloc(32, 7), asked(2)));
  check('a wrong secret: closed at once, told nothing', nothingTold(wrong.came) && wrong.ms < 2000, JSON.stringify(wrong)); // prettier-ignore
  const nothing = await knock(pipe, () => null);
  check('a connection that sends nothing is closed after a while', nothing.came === '' && nothing.ms >= 4000 && nothing.ms < 9000, JSON.stringify(nothing)); // prettier-ignore
  const bad = await knock(pipe, knowing(pipe, secret, '{"door":2,"app":\n'));
  check('with the secret but not well formed: closed, answered nothing', nothingTold(bad.came) && bad.ms < 2000, JSON.stringify(bad)); // prettier-ignore
  const huge = await knock(pipe, knowing(pipe, secret, 'x'.repeat(1024 * 1024 + 10)));
  check('more than 1 MB: closed, answered nothing', nothingTold(huge.came) && huge.ms < 4000, JSON.stringify({ ...huge, came: huge.came.length })); // prettier-ignore
  const good = await knock(pipe, knowing(pipe, secret, asked(2)));
  check('with the secret and a request: answered', good.came.includes('\n{"ok":true'), good.came.slice(130, 210));
  const older = await knock(pipe, knowing(pipe, secret, asked(1)));
  check('an older extension is asked to be added again', older.came.includes("Add Aven to Claude's desktop app again, from Aven's Settings"), older.came.slice(130, 250)); // prettier-ignore

  // ---- every action, and "Undo" of each change ---------------------------------------------------------------------
  await everyAction({ app: client, check, sql, file });
  const words = 'x'.repeat(1024 * 1024);
  const tooMuch = await client.call('make_note', { title: 'Too much', markdown: words });
  check('a call of more than 1 MB is refused in words, and the door goes on', !tooMuch.ok && /1 MB at most/.test(tooMuch.said) && (await client.call('list_tags')).ok, tooMuch.said.slice(0, 80)); // prettier-ignore

  // A long name from another app is cut.
  const long = await connectApp({ args: ext.args, env, name: `A very long name of an app ${'प'.repeat(60)}` }); // prettier-ignore
  const longMade = await long.call('make_note', { title: 'From a long name' });
  const who = sql('SELECT app FROM ai_changes WHERE id = ?', longMade.result?.change ?? '')[0]?.app ?? '';
  check('a name over 40 signs is cut by the door', longMade.ok && [...who].length <= 40 && who.startsWith('A very long name'), `${[...who].length}`); // prettier-ignore
  await long.close();

  // The window's "Undo" takes back a change that came through the door.
  const made = await client.call('make_note', { title: 'Taken back in the window' });
  await settings();
  const top = page.locator('.agent-change').first();
  await until(async () => /Claude: Made this note/.test(await top.innerText()));
  await top.getByRole('button', { name: 'Undo' }).click();
  check('“Undo” in the window takes back what came through the door', await until(() => sql('SELECT trashedAt FROM notes WHERE id = ?', made.result.note)[0].trashedAt !== null)); // prettier-ignore
  await page.keyboard.press('Escape');

  // ---- the 50 ms rule: 200 notes through the door -----------------------------------------------------------------
  await wait(1000);
  await watchHolds(kit.app);
  const began = Date.now();
  let madeAll = 0;
  for (let i = 0; i < 200; i += 1) {
    const r = await client.call('make_note', { title: `Through ${i}`, markdown: `## Part ${i}\n\n- a line\n- भाग पाँच` }); // prettier-ignore
    if (r.ok) madeAll += 1;
  }
  const took = Date.now() - began;
  await wait(600);
  const held = await holds(kit.app, 8);
  const worst = Math.max(0, ...held.map((h) => h.computing));
  process.stdout.write(`     200 notes through the door in ${took} ms; the longest holds: ${held.slice(0, 4).map((h) => `${h.ms} ms (${h.computing} computing)`).join(', ') || 'none of 10 ms or more'}\n`); // prettier-ignore
  check('200 notes are made through the door', madeAll === 200);
  check('and no action computes for more than 50 ms at a time', worst <= 50, `${worst} ms`);
  // Also those in which it only waited: what for is told.
  tellHolds(held.filter((h) => h.ms > 50));

  // Many calls at once, as an app makes them that looks for several things: they take turns with the window.
  await watchHolds(kit.app);
  const many = await Promise.all(Array.from({ length: 40 }, (_, i) => client.call('search_notes', { words: i % 2 ? 'भाग' : 'line', limit: 50 }))); // prettier-ignore
  const crowd = await holds(kit.app, 3);
  process.stdout.write(`     40 searches at once held the main process ${crowd.map((h) => `${h.ms} ms (${h.computing} computing)`).join(', ') || 'not at all'}\n`); // prettier-ignore
  check('40 searches at once are all answered, and none computes for more than 50 ms at a time', many.every((r) => r.ok) && crowd.every((h) => h.computing <= 50)); // prettier-ignore

  // ---- nothing but the protocol on stdout, nothing on stderr ------------------------------------------------------
  check('the server wrote nothing to stderr', client.errors() === '' && client.broken() === 0, `${client.errors().length} ${client.broken()}`); // prettier-ignore
  await client.close();
  const raw = spawn(NODE, ext.args, { env: { ...process.env, ...env } });
  let out = '';
  let err = '';
  raw.stdout.on('data', (d) => (out += d));
  raw.stderr.on('data', (d) => (err += d));
  const say = (m) => raw.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`);
  say({ id: 1, method: 'initialize', params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'raw', version: '1' } } }); // prettier-ignore
  say({ method: 'notifications/initialized' });
  say({ id: 2, method: 'tools/call', params: { name: 'read_note', arguments: { note: 'no such note' } } });
  say({ id: 3, method: 'tools/call', params: { name: 'no_such_tool', arguments: {} } });
  raw.stdin.write('this is no message\n');
  say({ id: 4, method: 'ping' });
  await until(() => out.split('\n').filter(Boolean).length >= 4, 20_000);
  const exit = new Promise((done) => raw.once('exit', done));
  raw.stdin.end();
  const code = await Promise.race([exit, new Promise((done) => setTimeout(() => done('still running'), 5000))]);
  let onlyProtocol = true;
  for (const line of out.split('\n').filter(Boolean)) {
    try {
      if (JSON.parse(line).jsonrpc !== '2.0') onlyProtocol = false;
    } catch {
      onlyProtocol = false;
    }
  }
  check(
    'stdout holds the protocol and nothing else',
    onlyProtocol && out.includes('"isError":true'),
    out.slice(0, 200),
  );
  check('stderr stays empty, also for what goes wrong', err === '', err.slice(0, 200));
  check('it ends when its stdin closes', code === 0, String(code));

  // A safety copy is made now, so that the secret is looked for in one too, once Aven is closed.
  await page.evaluate(() => window.aven.ask('library.copyNow', []));

  await settings();
  await here.click();
  await until(async () => (await here.getAttribute('aria-checked')) === 'false');
  check('switched off: the small file says so', await until(() => door().on === false));
  check('and names no pipe, and the secret is gone', door().pipe === '' && !readdirSync(profile).includes('ai-key'));
  if (!win) check('and nothing listens', !readdirSync(profile).includes('ai.sock'));
  await kit.app.close();

  // ---- the secret lies nowhere but in its own file ------------------------------------------------------------------
  // Looked at with Aven closed: on Windows it holds some of its files locked.
  const holding = [];
  for (const n of readdirSync(profile, { recursive: true }).map(String)) {
    const at = path.join(profile, n);
    // Chromium's own links come and go.
    if (n === 'ai-key' || !lstatSync(at, { throwIfNoEntry: false })?.isFile()) continue;
    const bytes = await readOnceFree(at);
    if (bytes.includes(secret) || bytes.includes(secret.toString('hex'))) holding.push(n);
  }
  check('no other file of the data folder holds the secret, safety copies too', holding.length === 0, holding.join());
  const find = () => avens(profile, image);
  const before = new Set(find());
  const after = () => find().filter((p) => !before.has(p));
  const closedOff = await connectApp({ args: ext.args, env });
  const answer = await closedOff.call('list_tags');
  await new Promise((done) => setTimeout(done, 3000));
  check('off and closed: answered that it is off, and Aven is not started', !answer.ok && answer.said === OFF && after().length === 0, `${answer.said} ${after().length}`); // prettier-ignore
  await closedOff.close();

  const again = await startAgain();
  await again.page.evaluate(() => window.aven.ask('agent.turn', ['here', true]));
  await until(() => door().on === true);
  await again.app.close();
  await until(() => find().filter((p) => !before.has(p)).length === 0, 15_000);
  check('closed: the small file is still on, but names no pipe, and the secret is gone', door().on && door().pipe === '' && !readdirSync(profile).includes('ai-key'), JSON.stringify([door().on, door().pipe])); // prettier-ignore
  const app = await connectApp({ args: ext.args, env });
  const startedAt = Date.now();
  const fresh = await app.call('recent_notes', { limit: 2 });
  process.stdout.write(`     Aven was started and answered in ${Date.now() - startedAt} ms\n`);
  check('closed: the server starts Aven, which answers', fresh.ok && fresh.result.notes.length === 2, fresh.said);
  check('Aven runs on after the call', after().length > 0);
  const write = await app.call('make_note', { title: 'Made while Aven was started' });
  check('and takes a change', write.ok, write.said);
  await app.close();
  await new Promise((done) => setTimeout(done, 2000));
  check('and runs on after the app has closed its server', after().length > 0);
  check('it ends as a window that is closed', await endAven(after));
  check('the note is in the library', ask(profile, "SELECT count(*) AS n FROM notes WHERE title = 'Made while Aven was started'")[0].n === 1); // prettier-ignore

  return { args: ext.args };
}
