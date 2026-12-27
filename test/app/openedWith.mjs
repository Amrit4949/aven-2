/* npm run test:app: files that Windows hands to Aven, as "Open with" and a drop onto its sign do: on its command
   line, at its start and while it runs. They are looked at, and come in only at "Bring in". Several starts add up.
   All of it is made up. */
import { spawn } from 'node:child_process';
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import electronPath from 'electron';
import { clean, scratch, startApp, until } from './app.mjs';
import { ask } from './library.mjs';

let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};
const dir = scratch();
const profile = path.join(dir, 'library');
const folder = path.join(dir, 'files');
mkdirSync(folder);
const file = (name, words) => {
  const at = path.join(folder, name);
  writeFileSync(at, words);
  return at;
};
const first = file('Opened first.md', 'The marmot words.\n');
const second = file('Then this one.txt', 'The vicuna words.\n');
const third = file('And a third.md', 'The caracal words.\n');
file('not.exe', 'a kind Aven does not take');

const { app, page, trouble } = await startApp(profile, { args: [first, path.join(folder, 'not.exe'), 'no-such.md'] });
const dialog = page.locator('.dialog.bring');
const ready = async () => {
  await dialog.getByRole('button', { name: 'Bring in', exact: true }).waitFor({ timeout: 30_000 });
  return dialog.innerText();
};
let told = await ready().catch(() => '');
check('a file given at the start is looked at', told.includes('1 note') && told.includes('Opened first.md'), told);
const count = () => ask(profile, "SELECT count(*) AS n FROM notes WHERE source LIKE '%file:%'")[0].n;
check('and nothing is written before “Bring in”', count() === 0);

/** Aven started again, as Windows starts it: it hands its files over and ends. */
const again = (...files) =>
  new Promise((done) => {
    const args = ['.', ...(process.platform === 'linux' ? ['--no-sandbox'] : []), ...files];
    const child = spawn(electronPath, args, { env: { ...process.env, AVEN_PROFILE: profile }, stdio: 'ignore' });
    const late = setTimeout(() => child.kill(), 20_000);
    child.on('exit', (code) => {
      clearTimeout(late);
      done(code);
    });
  });
const codes = await Promise.all([again(second), again(third)]);
check(
  'a second start ends at once',
  codes.every((c) => c === 0),
  codes.join(),
);
await until(async () => (await dialog.innerText().catch(() => '')).includes('3 notes'), 30_000);
told = await ready();
check('what each gave joins what waits', told.includes('3 notes'), told);
await dialog.getByRole('button', { name: 'Bring in', exact: true }).click();
await dialog.getByRole('button', { name: 'Done' }).waitFor({ timeout: 60_000 });
await dialog.getByRole('button', { name: 'Done' }).click();
check('and all three come in', await until(() => count() === 3), `${count()}`);

// One given while Aven shows something else.
await page.keyboard.press('Control+,');
await page.locator('.set-groups .side-row', { hasText: 'Import and export' }).click();
await again(first);
told = await ready().catch(() => '');
check('a file already brought in says so', told.includes('brought in before'), told);
await dialog.getByRole('button', { name: 'Cancel' }).click();
check('the files are as they were', statSync(first).size === 'The marmot words.\n'.length);
check('no error in the window', trouble.length === 0, trouble.join(' | '));
await app.close();
clean(dir);
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
