/* Starts the real app on a scratch folder, for tests and pictures. Never on anyone's real library. */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import electronPath from 'electron';
import { _electron } from 'playwright-core';

export const scratch = () => mkdtempSync(path.join(process.env.SCRATCH ?? tmpdir(), 'aven-'));
// Windows holds on to a file for a moment after its program has closed, so removing is tried again.
export const clean = (dir) => rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });

/** Puts the made-up study notes into a scratch folder. */
export function fill(profile) {
  const made = spawnSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'test/fixtures/fill.mts', profile], {
    encoding: 'utf8',
  });
  if (made.status !== 0) throw new Error(made.stderr);
}

/** `program` starts an installed Aven in place of this project's own code. With it, and only on the Windows
    machine of the checks, `profile` may be null: Aven then uses the folder it uses for the owner. */
export async function startApp(profile, { size = [1360, 860], scale = 1, args: more = [], program } = {}) {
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
  const page = await app.firstWindow();
  page.setDefaultTimeout(5000);
  const trouble = [];
  page.on('pageerror', (e) => trouble.push(`error: ${e.message}`));
  page.on('console', (m) => {
    if (['error', 'warning'].includes(m.type())) trouble.push(`${m.type()}: ${m.text()}`);
  });
  await page.waitForSelector('.window');
  return { app, page, trouble };
}
