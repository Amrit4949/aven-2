/* npm run test:app: Aven never runs on with neither a window nor its sign by the clock: such an Aven would hold the
   library, and nobody could find or end it. The window is closed while Aven tries to go online for the first time and
   cannot; while the sign cannot be made; and before it was ever shown. Tailscale's command is a stand-in. */
import electronPath from 'electron';
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron } from 'playwright-core';
import { clean, scratch, startApp, until } from './app.mjs';

let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};
const stand = scratch();
const fake = path.join(stand, 'tailscale.json');
process.env.AVEN_TAILSCALE = fileURLToPath(new URL('../fixtures/fakeTailscale.mjs', import.meta.url));
process.env.FAKE_TAILSCALE = fake;
const funnelIs = (state) => writeFileSync(fake, JSON.stringify(state));
const profile = scratch();
const call = (page, name, ...args) => page.evaluate(([n, a]) => window.aven.ask(n, a), [name, args]);
/** Whether Aven's window is seen, and whether its sign stands. */
const now = (app) =>
  app.evaluate(({ BrowserWindow }) => ({
    seen: BrowserWindow.getAllWindows().some((w) => w.webContents.getURL().startsWith('aven://app/') && w.isVisible()),
    sign: Boolean(globalThis.avenTray?.()),
  }));
const closeIt = (app) =>
  app.evaluate(async ({ BrowserWindow }) => {
    // In the very moment the sign comes: going online fails soon after.
    for (let i = 0; i < 2000 && !globalThis.avenTray(); i += 1) await new Promise((done) => setTimeout(done, 1));
    BrowserWindow.getAllWindows()[0].close();
    return { seen: BrowserWindow.getAllWindows()[0].isVisible(), sign: Boolean(globalThis.avenTray()) };
  });

// ---- closed while it goes online for the first time, which fails ---------------------------------------------------
funnelIs({ funnel: 'https' });
{
  const { app, page } = await startApp(profile);
  await call(page, 'agent.turn', 'online', true);
  const going = call(page, 'agent.go', true);
  const at = await closeIt(app);
  check('closed while it goes online, only its sign stands', !at.seen && at.sign, JSON.stringify(at));
  await going;
  check('it could not go online: the sign goes, and the window comes back', await until(async () => { const n = await now(app); return n.seen && !n.sign; }), JSON.stringify(await now(app))); // prettier-ignore
  const said = (await call(page, 'agent.state')).web;
  check('and says why', said.status === 'offline' && Boolean(said.trouble), JSON.stringify(said));

  // ---- the sign cannot be made ---------------------------------------------------------------------------------------
  funnelIs({});
  await app.evaluate(({ nativeImage }) => {
    globalThis.made = nativeImage.createFromPath;
    nativeImage.createFromPath = () => nativeImage.createEmpty();
  });
  await call(page, 'agent.go', true);
  const online = (await call(page, 'agent.state')).web.status;
  check('online, and no sign can be made', online === 'online' && !(await now(app)).sign, online);
  const gone = new Promise((done) => app.once('close', () => done(true)));
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close()).catch(() => undefined);
  const ended = await Promise.race([gone, new Promise((done) => setTimeout(() => done(false), 8000))]);
  check('then closing the window ends Aven', ended);
  if (!ended) await app.close();
}

// ---- closed before it was ever shown, while online -------------------------------------------------------------------
{
  const linux = process.platform === 'linux' ? ['--no-sandbox'] : [];
  const args = ['.', ...linux];
  const env = { ...process.env, AVEN_PROFILE: profile };
  const app = await _electron.launch({ executablePath: electronPath, args, env });
  const before = await app.evaluate(async ({ app: aven, BrowserWindow }) => {
    const win = BrowserWindow.getAllWindows()[0] ?? (await new Promise((done) => aven.once('browser-window-created', (_e, w) => done(w)))); // prettier-ignore
    // As if the window's first picture were late: the moment is over before a test could reach it.
    const shown = win.isVisible();
    win.hide();
    win.close();
    return shown;
  });
  const page = await app.firstWindow();
  const library = () => call(page, 'library.state').then((s) => s.ok);
  const open = await Promise.race([library(), new Promise((done) => setTimeout(() => done('never'), 6000))]);
  check('closed before it was seen, the library is open all the same, for the Drive copy and AI apps', open === true, `${open}${before ? ', it had been shown' : ''}`); // prettier-ignore
  await page.waitForTimeout(1500);
  const at = await now(app);
  check('and it stays closed, with its sign', !at.seen && at.sign, JSON.stringify(at));
  // Aven is started once more by its owner: the one that runs shows its window, and the second ends.
  const second = spawn(electronPath, args, { env, stdio: 'ignore' });
  const left = new Promise((done) => second.once('exit', () => done(true)));
  check('started again, its window comes', await until(async () => (await now(app)).seen, 15_000), JSON.stringify(await now(app))); // prettier-ignore
  check('and there is only one Aven', await Promise.race([left, new Promise((done) => setTimeout(() => done(false), 10_000))])); // prettier-ignore
  const gone = app.waitForEvent('close');
  await app.evaluate(() => globalThis.avenTray().press('Quit')).catch(() => undefined);
  await gone;
}
clean(profile);
clean(stand);
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
