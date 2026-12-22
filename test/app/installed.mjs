/* Windows only: installs what the owner will download, keeps a note with it over a restart and over a
   second install, and sees that the old Aven's folders were not made or touched. The note goes into a
   scratch library. It installs a real program, so away from the Windows job it wants AVEN_TRY_INSTALL=1. */
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { clean, scratch, startApp } from './app.mjs';

if (process.platform !== 'win32' || !(process.env.CI || process.env.AVEN_TRY_INSTALL)) {
  process.stdout.write('This installs Aven for real: Windows only, in CI or with AVEN_TRY_INSTALL=1.\n');
  process.exit(1);
}

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const setup = path.resolve('installer', `Aven-Setup-${version}.exe`);
const local = process.env.LOCALAPPDATA;
const program = path.join(local, 'Programs', 'aven-library', 'Aven 2.exe');
const old = [path.join(local, 'Programs', 'Aven'), path.join(process.env.APPDATA, 'Aven')];

/** Every file of a folder with its size and time, or null where there is no folder. */
const look = (dir) =>
  existsSync(dir)
    ? readdirSync(dir, { recursive: true })
        .map((name) => {
          const s = statSync(path.join(dir, name));
          return `${name} ${s.size} ${s.mtimeMs}`;
        })
        .concat(String(statSync(dir).mtimeMs))
        .sort()
        .join('\n')
    : null;
const before = old.map(look);

let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};
const install = () => {
  const run = spawnSync(setup, ['/S'], { timeout: 180_000 });
  check('the installer runs to its end', run.status === 0, String(run.error ?? run.status));
  check('the program is where it should be', existsSync(program), program);
};

const profile = scratch();
const words = 'Kept by the installed app: भारत का संविधान';
const saved = () => {
  const db = new DatabaseSync(path.join(profile, 'Library', 'library.db'), { readOnly: true });
  const all = db.prepare('SELECT text FROM notes').all();
  db.close();
  return all.some((n) => n.text.includes(words));
};
/** Starts the installed app, does `use`, and closes its window the way a person does. */
const session = async (does) => {
  const { app, page, trouble } = await startApp(profile, { program });
  await does(page);
  check('no error in the window', trouble.length === 0, trouble.join(' | '));
  const closed = app.waitForEvent('close');
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  await closed;
};
const seen = async (page) => {
  await page.locator('.side-label', { hasText: /^Notes$/ }).click();
  await page.locator('.list-row', { hasText: 'Kept by the installed app' }).first().click();
  await page.locator('.note', { hasText: words }).waitFor();
};

install();
await session(async (page) => {
  await page.keyboard.press('Control+n');
  await page.locator('.note-view .note').waitFor();
  await page.keyboard.insertText(words);
  await page.waitForTimeout(1000);
});
check('the note is in the library file', saved());
await session(seen);
check('the note is there after a new start', saved());

install();
await session(seen);
check('the note is there after installing over the first', saved());

old.forEach((dir, i) => {
  check(`the old app's folder was not made or touched: ${dir}`, look(dir) === before[i]);
});
clean(profile);
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
