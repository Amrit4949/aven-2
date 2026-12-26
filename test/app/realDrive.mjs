/* Runs only when REAL_NOTES names a folder shaped like the old Aven's copy in Drive, like `realSearch.mjs`. It brings
   a copy of it into a scratch library, lets the app write the Drive copy into a folder in scratch, beside that old
   folder, and holds the one against the other. Then there and back: the copy is brought back into a new, empty scratch
   library, with the copy of the whole library and without it, and each once more. It prints numbers and fixed words only: no title, no name of a file or
   folder, no word, no id and no path, not even when something goes wrong. The folder itself is only read, nobody's
   Drive is looked for, and nothing is asked of the internet. */
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { clean, scratch, startApp } from './app.mjs';
import { compare, compareBack, everything, filesIn, print, rows, switchOn, waiting, wrongIn } from './driveKit.mjs';
import { ask } from './library.mjs';

const from = process.env.REAL_NOTES;
const say = (line) => process.stdout.write(`${line}\n`);
if (!from || !existsSync(from)) {
  say('REAL_NOTES is not set: passed over');
  process.exit(0);
}
const dir = scratch();
let bad = 0;
let doing = 'copying the folder';
let app = null;
const check = (what, ok, more = '') => {
  if (!ok) bad += 1;
  say(`${ok ? 'ok  ' : 'BAD '} ${what}${ok || !more ? '' : `: ${more}`}`);
};
/** Waits without a word of why: that could name something. */
const waitFor = async (yes, ms) => {
  for (const end = Date.now() + ms; Date.now() < end;) {
    if (yes()) return true;
    await new Promise((done) => {
      setTimeout(done, 200);
    });
  }
  return false;
};
try {
  const real = print(from);
  const drive = path.join(dir, 'My Drive');
  const old = path.join(drive, 'Aven Notes');
  const root = path.join(drive, 'Aven Library');
  mkdirSync(path.join(old, 'notes'), { recursive: true });
  for (const name of readdirSync(from)) {
    const file = path.join(from, name);
    const inside = statSync(file).isDirectory();
    if (inside && ['notes', 'ink', 'attachments'].includes(name))
      cpSync(file, path.join(old, name), { recursive: true });
    else if (!inside && /\.md$/i.test(name)) cpSync(file, path.join(old, 'notes', name));
    else if (!inside && /\.json$/i.test(name)) cpSync(file, path.join(old, name));
  }
  const oldBytes = print(old);
  const profile = path.join(dir, 'one');
  const trouble = [];
  const start = async (which = profile) => {
    const run = await startApp(which);
    ({ app } = run);
    trouble.push(run.trouble);
    return run.page;
  };
  doing = 'starting Aven';
  let page = await start();
  await app.evaluate(({ dialog }, f) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] });
  }, old);
  await page.keyboard.press('Control+,');
  await page.locator('.set-groups .side-row', { hasText: 'Import and export' }).click();
  await page.getByRole('button', { name: 'Choose folder' }).click();
  const dialog = page.locator('.dialog.bring');
  doing = 'bringing the notes in';
  await dialog.getByRole('button', { name: 'Bring them in' }).click({ timeout: 60_000 });
  await dialog.getByRole('button', { name: 'Copy report' }).waitFor({ timeout: 600_000 });
  await page.waitForTimeout(2000);
  await app.close();

  doing = 'writing the copy';
  switchOn(profile, drive, 'library');
  const before = rows(profile);
  page = await start();
  const began = Date.now();
  check(
    'everything was written',
    await waitFor(() => waiting(profile) === 0, 300_000),
    `${waiting(profile)} still wait`,
  );
  say(`     ${process.platform}, after ${Math.round((Date.now() - began) / 1000)} s, 20 of them before it begins`);
  await page.waitForTimeout(500);
  doing = 'comparing';
  const tell = () => {
    const numbers = compare(profile, root);
    for (const [what, n] of Object.entries(numbers)) say(`     ${what}: ${n}`);
    check('the copy is the library', wrongIn(numbers).length === 0);
    const longest = Math.max(...filesIn(root).map((p) => p.length));
    say(`     files in it: ${filesIn(root).length}; the longest place inside the folder has ${longest} signs`);
  };
  tell();
  check('copying changed no note, version, old record or row of a file', rows(profile) === before);
  check('nothing lies in the trash there', !existsSync(path.join(root, '_aven', 'trash')));
  check('the old folder is the same to the byte', print(old) === oldBytes);

  // There and back.
  await app.close();
  const bare = path.join(dir, 'bare', 'My Drive');
  cpSync(root, path.join(bare, 'Aven Library'), { recursive: true });
  rmSync(path.join(bare, 'Aven Library', '_aven', 'library-copy.db'));
  for (const [how, where, history] of [
    ['with the copy of the library', drive, true],
    ['without it', bare, false],
  ]) {
    doing = `bringing the copy back ${how}`;
    say(`there and back, ${how}:`);
    const folder = path.join(where, 'Aven Library');
    const held = print(folder);
    const two = path.join(dir, history ? 'two' : 'three');
    process.env.AVEN_DRIVES = path.dirname(where);
    page = await start(two);
    const box = () => page.locator('.dialog.bring');
    await box().getByRole('button', { name: 'Look into it' }).click({ timeout: 20_000 });
    await box().getByRole('button', { name: 'Bring back', exact: true }).click({ timeout: 60_000 });
    await box().getByRole('button', { name: 'Copy report' }).waitFor({ timeout: 600_000 });
    await page.waitForTimeout(500);
    const report = () => JSON.parse(ask(two, "SELECT value FROM settings WHERE key = 'broughtBack'")[0].value);
    const { notes: came, files } = report();
    say(`     notes: ${Object.entries(came).map(([k, n]) => `${k} ${Number(n)}`).join(', ')}`); // prettier-ignore
    say(`     files: ${Object.entries(files).map(([k, n]) => `${k} ${Number(n)}`).join(', ')}`); // prettier-ignore
    const numbers = compareBack(profile, two, { history });
    for (const [what, n] of Object.entries(numbers)) say(`     ${what}: ${n}`);
    check('there and back gives the same library', wrongIn(numbers).length === 0);
    check('every note was checked letter by letter', came.checked === numbers.notes, `${came.checked}`);
    const before2 = everything(two);
    const copies = readdirSync(path.join(two, 'Library', 'backups')).length;
    doing = `bringing the copy back a second time ${how}`;
    await box().getByRole('button', { name: 'Start writing' }).click();
    await page.keyboard.press('Control+,');
    await page.locator('.set-groups .side-row', { hasText: 'Drive copy' }).click();
    await page.locator('.set-scroll').getByRole('button', { name: 'Bring back', exact: true }).click();
    await box().getByRole('button', { name: 'Bring back', exact: true }).click({ timeout: 60_000 });
    await box().getByRole('button', { name: 'Copy report' }).waitFor({ timeout: 600_000 });
    await page.waitForTimeout(500);
    const again = report().notes;
    check('a second time nothing is added and nothing removed', everything(two) === before2 && again.same === numbers.notes, `${again.same} of ${numbers.notes} known`); // prettier-ignore
    check('nor one more safety copy made', readdirSync(path.join(two, 'Library', 'backups')).length === copies);
    check('the folder of the copy was only read', print(folder) === held);
    check(
      'the Drive copy is off in the new library',
      ask(two, "SELECT 1 FROM settings WHERE key = 'drive'").length === 0,
    );
    await app.close();
  }
  delete process.env.AVEN_DRIVES;
  check('the first library is as it was', rows(profile) === before);
  check('the old folder is the same to the byte after it', print(old) === oldBytes);
  page = await start();

  doing = 'changing notes of the scratch library';
  const call = (name, ...args) => page.evaluate(([n, a]) => window.aven.call(n, a), [name, args]);
  const live = ask(profile, 'SELECT id, rev FROM notes WHERE trashedAt IS NULL ORDER BY id');
  if (live.length >= 2) {
    const [a, b] = live;
    await call('saveNote', a.id, { title: 'A made-up name: CON?' }, a.rev);
    await call('trash', [b.id]);
    await app.close();
    page = await start();
    check('one note renamed and one put into the trash: written after the next start', await waitFor(() => waiting(profile) === 0, 120_000)); // prettier-ignore
    await page.waitForTimeout(500);
    doing = 'comparing again';
    tell();
    say(`     files in the trash there: ${filesIn(path.join(root, '_aven', 'trash')).length}`);
    check('no file was taken for someone else’s', ask(profile, "SELECT 1 FROM copied WHERE kind IN ('theirs', 'old', 'going')").length === 0); // prettier-ignore
    check('the old folder is still the same to the byte', print(old) === oldBytes);
  }
  check('the folder of the real notes is as it was', print(from) === real);
  check('no error in the window', trouble.flat().every((line) => line.includes('Failed to load resource'))); // prettier-ignore
} catch (e) {
  // The words of an error may name a file or a note.
  bad += 1;
  say(`it went wrong while ${doing} (${e instanceof Error ? e.name : 'error'})`);
} finally {
  await app?.close().catch(() => undefined);
  clean(dir);
}
say(bad ? `${bad} BAD` : 'all good');
process.exit(bad ? 1 : 0);
