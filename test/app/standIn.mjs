/* The stand-in for the old Aven's folder, written by Chromium itself, and what the two tests of
   bringing old notes in (old.mjs, oldStop.mjs) share.
   The old Aven was Electron 33. AVEN_OLD_ELECTRON names the program of one, kept outside this project, and
   it then writes and holds the stand-in; without it our own Electron does. */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import electronPath from 'electron';
import { clean, scratch, startApp } from './app.mjs';

export { ask, content, differs } from './library.mjs';

export const EXTRA = 300;
export const root = scratch();
export const oldFolder = path.join(root, 'old');
export const oldElectron = process.env.AVEN_OLD_ELECTRON || electronPath;
export const maker = (...args) => [
  ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
  'reference/make-old-profile.cjs',
  oldFolder,
  ...args,
];
let bad = 0;
export const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};

// ---- the stand-in --------------------------------------------------------------------------------
const made = spawnSync(oldElectron, maker(String(EXTRA), path.join(root, 'records.json')), { encoding: 'utf8' });
if (!existsSync(path.join(root, 'records.json'))) throw new Error(`No stand-in: ${made.stdout}${made.stderr}`);
const [writer = ''] = /\d+ notes, written by Chromium \d+/.exec(made.stdout) ?? [];
process.stdout.write(`     the stand-in: ${writer}\n`);
// The checks on GitHub name an Electron 33. If another one wrote it after all, they would prove less than they say.
if (process.env.AVEN_OLD_ELECTRON && !writer.endsWith(' 130')) throw new Error(`Not the old Chromium: ${made.stdout}`);
export const records = JSON.parse(readFileSync(path.join(root, 'records.json'), 'utf8'));
export const print = (folder) => {
  const out = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile())
        out.push(
          `${path.relative(folder, p)} ${statSync(p).mtimeMs} ${createHash('sha256').update(readFileSync(p)).digest('hex')}`,
        );
    }
  };
  walk(folder);
  return out;
};
export const before = print(oldFolder);
process.env.AVEN_OLD = oldFolder;

/** The app on this folder, with what the tests press in it. */
export async function open(profile) {
  const { app, page, trouble } = await startApp(profile);
  const dialog = () => page.locator('.dialog.bring');
  return {
    app,
    page,
    trouble,
    dialog,
    button: (name) => dialog().getByRole('button', { name, exact: true }),
    /** Waits for something in the dialog. If it never comes, tells what stands there instead. */
    comes: async (what, timeout) => {
      try {
        await what.waitFor({ timeout });
      } catch (e) {
        const shown = await Promise.race([
          page.evaluate(() => document.querySelector('.dialog.bring')?.innerText ?? 'nothing, it is gone'),
          new Promise((done) => {
            setTimeout(done, 5000, 'no answer: Aven gave none within 5 s');
          }),
        ]);
        process.stdout.write(`the dialog shows: ${shown}\n`);
        throw e;
      }
    },
    settings: async () => {
      await page.keyboard.press('Control+,');
      await page.locator('.set-groups .side-row', { hasText: 'Import and export' }).click();
    },
  };
}
export function end() {
  clean(root);
  process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
  process.exit(bad ? 1 : 0);
}
