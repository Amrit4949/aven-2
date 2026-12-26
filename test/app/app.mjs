/* Starts the real app on a scratch folder, for tests and pictures. Never on anyone's real library. */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import electronPath from 'electron';
import { _electron } from 'playwright-core';
import { sayWhy, watch } from './why.mjs';

export const scratch = () => mkdtempSync(path.join(process.env.SCRATCH ?? tmpdir(), 'aven-'));
// Windows holds on to a file for a moment after its program has closed, so removing is tried again.
export const clean = (dir) => rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });

/** Asks until the answer is yes. If it never is, says why that may be, and answers no. */
export async function until(fn, ms = 4000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) return true;
    await new Promise((r) => {
      setTimeout(r, 50);
    });
  }
  await sayWhy(`asked for ${ms} ms and was never answered with yes`);
  return false;
}

/** Puts the made-up study notes into a scratch folder. */
export function fill(profile) {
  const made = spawnSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'test/fixtures/fill.mts', profile], {
    encoding: 'utf8',
  });
  if (made.status !== 0) throw new Error(made.stderr);
}

/** For how long the disk stood still between two moments, as `plainDisk` saw it from outside of Aven. */
export function stoodStill(from, to) {
  let lines = [];
  try {
    lines = readFileSync(process.env.AVEN_DISK_LOG, 'utf8').trim().split('\n').filter(Boolean);
  } catch {
    // Not once.
  }
  return lines
    .map((line) => line.split(' ').map(Number))
    .reduce((sum, [end, ms]) => sum + Math.max(0, Math.min(end, to) - Math.max(end - ms, from)), 0);
}

/** `program` starts an installed Aven in place of this project's own code. With it, and only on the Windows
    machine of the checks, `profile` may be null: Aven then uses the folder it uses for the owner. */
export async function startApp(
  profile,
  { size = [1360, 860], scale = 1, args: more = [], program, patience = 5000 } = {},
) {
  if (!profile && !(program && process.env.GITHUB_ACTIONS)) throw new Error('A test needs a scratch folder');
  const env = { ...process.env, AVEN_PROFILE: profile, AVEN_SIZE: size.join('x') };
  if (!profile) delete env.AVEN_PROFILE;
  const args = [
    ...(program ? [] : ['.']),
    ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
    `--force-device-scale-factor=${scale}`,
    ...more,
  ];
  const app = await _electron.launch({
    executablePath: program ?? electronPath,
    args,
    env,
  });
  // Somebody is at the computer, as far as Aven can tell: the machines of the checks stand untouched, and pictures
  // that wait would be read in the middle of a test that compares a library. `slides.mjs` says otherwise.
  await app.evaluate(({ powerMonitor }) => {
    powerMonitor.getSystemIdleTime = () => 0;
  });
  const page = await app.firstWindow();
  watch(app, page);
  page.setDefaultTimeout(5000);
  const trouble = [];
  page.on('pageerror', (e) => trouble.push(`error: ${e.message}`));
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) trouble.push(`${m.type()}: ${m.text()}`);
  });
  const began = Date.now();
  await page.waitForSelector('.window', { timeout: patience }).catch(async (late) => {
    if (!process.env.AVEN_DISK_LOG) throw late;
    await page.waitForSelector('.window', { timeout: 25_000 });
    const took = Date.now() - began;
    // A pause is noted when it ends.
    await page.waitForTimeout(500);
    const still = stoodStill(began, began + took);
    process.stdout.write(`the window took ${took} ms to come; the disk stood still for ${still} ms of them\n`);
    if (took - still > patience) throw late;
  });
  return { app, page, trouble };
}

/** Playwright tells every page that it has the focus, always: a page under test never hears that another window
    took it. After this call it hears it, as on the owner's computer. */
export async function realFocus(page) {
  const session = await page.context().newCDPSession(page);
  await session.send('Emulation.setFocusEmulationEnabled', { enabled: false });
}
