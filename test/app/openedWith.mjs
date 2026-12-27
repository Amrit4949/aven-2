/* npm run test:app: files that Windows hands to Aven, as "Open with" and a drop onto its sign do: on its command
   line, at its start and while it runs. They are looked at, and come in only at "Bring in". Several starts add up.
   All of it is made up. */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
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
const fresh = path.join(dir, 'fresh');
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

/** Aven started again, as Windows starts it: it hands its files over and ends. The last name may be `fresh`, for the
    Aven of another folder. */
const again = (...files) =>
  new Promise((done) => {
    const at = files.at(-1) === fresh ? files.pop() : profile;
    const args = ['.', ...(process.platform === 'linux' ? ['--no-sandbox'] : []), ...files];
    const child = spawn(electronPath, args, { env: { ...process.env, AVEN_PROFILE: at }, stdio: 'ignore' });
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

// Ten at once, as Explorer starts Aven once for each file that was chosen, with spaces and Hindi in their names; and
// a folder dropped onto the sign.
const many = Array.from({ length: 10 }, (_, i) => file(`संविधान भाग ${i + 1} & more (draft).md`, `Part ${i + 1} words.\n`)); // prettier-ignore
const whole = path.join(dir, 'एक फ़ोल्डर with spaces');
mkdirSync(path.join(whole, 'Inside'), { recursive: true });
writeFileSync(path.join(whole, 'Inside', 'Deep one.md'), 'The deep words.\n');
await page.keyboard.press('Escape');
await Promise.all(many.slice(0, 5).map((f) => again(f)));
await Promise.all([again(...many.slice(5)), again(whole)]);
await until(async () => (await dialog.innerText().catch(() => '')).includes('11 notes'), 30_000);
told = await ready().catch(() => '');
check('ten files with spaces and Hindi in their names and a folder, from seven starts, all join', told.includes('11 notes') && told.includes('Inside'), told); // prettier-ignore
await dialog.getByRole('button', { name: 'Bring in', exact: true }).click();
await dialog.getByRole('button', { name: 'Done' }).waitFor({ timeout: 60_000 });
await dialog.getByRole('button', { name: 'Done' }).click();
check('and come in', await until(() => count() === 14), `${count()}`);
check('by their names', ask(profile, "SELECT count(*) AS n FROM notes WHERE title LIKE 'संविधान भाग % & more (draft)'")[0].n === 10); // prettier-ignore

// Files given while others are coming in wait for them, and are looked at next.
const long = path.join(dir, 'long');
mkdirSync(long);
for (let i = 0; i < 400; i += 1) writeFileSync(path.join(long, `Long ${i}.md`), `Words of ${i}.\n`);
await again(long);
await until(async () => (await dialog.innerText().catch(() => '')).includes('400 notes'), 30_000);
await dialog.getByRole('button', { name: 'Bring in', exact: true }).click();
await dialog.getByRole('button', { name: 'Stop' }).waitFor();
await again(file('Late one.md', 'The late words.\n'));
told = (await until(async () => /1 note, into/.test(await dialog.innerText().catch(() => '')), 60_000))
  ? await dialog.innerText()
  : '';
check('a file given meanwhile is looked at when the others are in', told.includes('Late one.md') && count() === 414, `${count()} ${told}`); // prettier-ignore
await dialog.getByRole('button', { name: 'Cancel' }).click();

check('the files are as they were', statSync(first).size === 'The marmot words.\n'.length);
check('no error in the window', trouble.length === 0, trouble.join(' | '));
await app.close();

// All chosen at once while Aven is not open: the first start becomes Aven, and the others reach it while it is still
// starting. None of them may be lost.
const starting = startApp(fresh, { args: [many[0]] });
// Its lock lies in its folder as soon as it is the one that runs, long before its window comes.
await until(() => existsSync(fresh) && readdirSync(fresh).some((n) => /^(SingletonLock|lockfile)$/.test(n)), 20_000);
const others = Promise.all(many.slice(1, 7).map((f) => again(f, fresh)));
const { app: app2, page: page2 } = await starting;
const ended = await others;
const box = page2.locator('.dialog.bring');
const seven = await until(async () => (await box.innerText().catch(() => '')).includes('7 notes'), 30_000);
check('six more, given while Aven starts, are all there', seven && ended.every((c) => c === 0), `${ended} ${await box.innerText().catch(() => '')}`); // prettier-ignore
await app2.close();
clean(dir);
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
