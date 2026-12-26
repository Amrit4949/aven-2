/* npm run test:app: the Drive copy as the owner meets it, in Settings. The dialog of the system is stood in for; "My
   Drive" and the old Aven's folder in it are made up, in scratch. With AVEN_LOOK it leaves pictures there. */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { clean, fill, scratch, startApp, until } from './app.mjs';
import { compare, filesIn, print, waiting, wrongIn } from './driveKit.mjs';
import { ask } from './library.mjs';

let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};
const dir = scratch();
const profile = path.join(dir, 'profile');
const drive = path.join(dir, 'My Drive');
const root = path.join(drive, 'Aven Library');
const old = path.join(drive, 'Aven Notes');
mkdirSync(path.join(old, 'notes'), { recursive: true });
writeFileSync(path.join(old, 'sync-manifest.json'), '{}');
writeFileSync(path.join(old, 'notes', 'Preamble--1a2b3c4d.md'), 'old words');
const oldBytes = print(old);
fill(profile);
const made = () => JSON.stringify(ask(profile, "SELECT * FROM notes WHERE title <> 'While it is off' ORDER BY id"));
const before = made();
process.env.AVEN_DRIVES = dir;

const { app, page, trouble } = await startApp(profile);
const group = page.locator('.set-scroll');
const says = (words, ms = 15_000) => until(async () => (await group.innerText()).includes(words), ms);
const button = (name) => group.getByRole('button', { name, exact: true });
const toggle = () => group.getByRole('switch', { name: 'Keep a copy in Drive' }).click();
const isOn = () => group.getByRole('switch', { name: 'Keep a copy in Drive' }).getAttribute('aria-checked');
const settings = async () => {
  await page.keyboard.press('Control+,');
  await page.locator('.set-groups .side-row', { hasText: 'Drive copy' }).click();
};
let asked = [];
const answer = (folder) =>
  app.evaluate(({ dialog }, f) => {
    globalThis.asked = [];
    dialog.showOpenDialog = async (...args) => {
      globalThis.asked.push(args.at(-1).defaultPath);
      return { canceled: !f, filePaths: f ? [f] : [] };
    };
  }, folder);
const picture = async (name) => {
  if (!process.env.AVEN_LOOK) return;
  for (const theme of ['light', 'paper', 'dark']) {
    await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(process.env.AVEN_LOOK, `${name}-${theme}.png`) });
  }
  await page.evaluate(() => (document.documentElement.dataset.theme = 'light'));
};

await page.waitForTimeout(1500);
check('at the start it is off, and nothing was made', filesIn(root).length === 0 && ask(profile, "SELECT 1 FROM settings WHERE key = 'drive'").length === 0); // prettier-ignore
await settings();
check('the switch is off', (await isOn()) === 'false');
await toggle();
check('it finds Google Drive, and only asks', (await says('Google Drive is on this computer')) && (await isOn()) === 'false' && filesIn(root).length === 0); // prettier-ignore
await picture('drive-found');

// Another place, and the wrong one.
await answer(path.join(old, 'notes'));
await button('Choose another place').click();
check('the folder of the old Aven is refused, in words', await says('The old Aven writes to this folder'));
asked = await app.evaluate(() => globalThis.asked);
check('the dialog opened at Google Drive', asked[0] === drive, String(asked[0]));
check('nothing was made, and it is off', filesIn(root).length === 0 && (await isOn()) === 'false');
await picture('drive-old');
await button('Use the folder above it').click();
check('everything is copied', await says('Everything is copied.', 60_000), await group.innerText());
check('and it is on', (await isOn()) === 'true');
await until(() => waiting(profile) === 0);
await page.waitForTimeout(400);
let numbers = compare(profile, root);
check(`the copy is the library: ${numbers.live} notes`, wrongIn(numbers).length === 0, wrongIn(numbers).join('; '));
check('it says that Google Drive sends it on, and that Aven cannot see how far', (await group.innerText()).includes('Aven cannot see how far that is')); // prettier-ignore
await picture('drive-on');

// Open the folder, and no other.
await app.evaluate(({ shell }) => {
  shell.openPath = async (p) => {
    globalThis.opened = p;
    return '';
  };
});
await button('Open folder').click();
check('"Open folder" opens it', await until(async () => (await app.evaluate(() => globalThis.opened)) === root));

// Changed by someone else, and "Write everything again".
const [one] = ask(profile, "SELECT path FROM copied WHERE kind = 'md' ORDER BY path");
writeFileSync(path.join(root, one.path), 'changed on a phone');
await button('Compare and write').click();
check('a file that someone else changed is told, once', await says('1 file there was changed by someone else'));
await page.waitForTimeout(500);
check('it is as it should be again', readFileSync(path.join(root, one.path), 'utf8').startsWith('# '));
await picture('drive-theirs');
await button('Got it').click();
check('and is not told again', await until(async () => !(await group.innerText()).includes('changed by someone else')));
check('the changed one lies in the trash there', filesIn(path.join(root, '_aven', 'trash')).length === 1);

// The folder goes, and comes back.
renameSync(drive, `${drive} away`);
await button('Compare and write').click();
check('the folder is gone: it waits, and says so', await says('Waiting for the folder since'));
await picture('drive-waiting');
renameSync(`${drive} away`, drive);

// More than a day behind: made up, since nobody waits that long.
await app.evaluate(
  async (_e, file) => {
    const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
    const db = new DatabaseSync(file);
    db.exec("UPDATE copied SET at = at - 90000000 WHERE kind = 'late'");
    db.close();
  },
  path.join(profile, 'Library', 'library.db'),
);
await page.keyboard.press('Escape');
const late = page.locator('.side-late');
check('more than a day behind: a quiet line in the sidebar', await until(() => late.isVisible()));
await picture('drive-behind');
await late.getByRole('button').click();
check('which leads to the Drive copy in Settings', await says('Copy to Google Drive'));
await page.keyboard.press('Escape');
await settings();

// Off: nothing is written any more, and nothing goes.
await toggle();
check('switched off', await until(async () => (await isOn()) === 'false'));
await page.keyboard.press('Escape');
check('the line in the sidebar goes', await until(async () => !(await late.isVisible())));
await settings();
const left = print(root);
const call = (name, ...args) => page.evaluate(([n, a]) => window.aven.call(n, a), [name, args]);
await call('createNote', { title: 'While it is off' });
await page.waitForTimeout(1500);
check('off it writes nothing', print(root) === left);
await toggle();
check('on again it goes on in the same folder', await says('Everything is copied.', 60_000), await group.innerText());
await until(() => waiting(profile) === 0);
numbers = compare(profile, root);
check(`and is the library again: ${numbers.live} notes`, wrongIn(numbers).length === 0, wrongIn(numbers).join('; '));

// A stick.
const stick = path.join(dir, 'stick');
mkdirSync(stick);
await answer(stick);
await button('Change').click();
check('a folder outside of Drive is fine, and is said to stay here', await says('This folder is not in Google Drive.'));
await until(() => waiting(profile) === 0, 60_000);
// Nothing waits any more, but the round goes on: the copy of the whole library is written last. It is done when it
// says so.
check('and it says when all of it is there', await says('Everything is copied.', 60_000), await group.innerText());
numbers = compare(profile, path.join(stick, 'Aven Library'));
check('the whole copy is there too', wrongIn(numbers).length === 0, wrongIn(numbers).join('; '));
await answer(root);
await button('Change').click();
check('"Aven Library" itself: the folder it lies in is offered', await says('This is "Aven Library" itself'));
await button('Use the folder above it').click();
check('back in the first folder', await says(`${root}\n`));
await until(() => waiting(profile) === 0, 60_000);
await page.waitForTimeout(1500);
check('it is known again: nothing went to the trash there but the one from before', filesIn(path.join(root, '_aven', 'trash')).length === 1, String(filesIn(path.join(root, '_aven', 'trash')).length)); // prettier-ignore
check(
  'and it is the library',
  wrongIn(compare(profile, root)).length === 0,
  wrongIn(compare(profile, root)).join('; '),
);

// Narrow.
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(683, 860));
await page.waitForTimeout(400);
await picture('drive-narrow');
const wide = await group.evaluate((e) => e.scrollWidth - e.clientWidth);
check('nothing is cut off at 683 px', wide <= 0, `${wide} px`);

check('no note was changed by any of it', made() === before);
check('the old folder is the same to the byte', print(old) === oldBytes);
check('no error in the window', trouble.length === 0, trouble.join(' | '));
await app.close();
clean(dir);
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
