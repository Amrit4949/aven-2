/* npm run test:app: bringing back from the Drive copy as the owner meets it: a new computer whose first start asks for a
   copy, a second time from Settings, and into an Aven that is in use. All of it is made up, in scratch. With AVEN_LOOK
   it leaves pictures there. */
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { clean, fill, scratch, startApp, until } from './app.mjs';
import { compareBack, everything, print, switchOn, waiting, wrongIn } from './driveKit.mjs';
import { ask } from './library.mjs';

let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};
const dir = scratch();
const drive = path.join(dir, 'My Drive');
const root = path.join(drive, 'Aven Library');
const old = path.join(drive, 'Aven Notes');
mkdirSync(path.join(old, 'notes'), { recursive: true });
writeFileSync(path.join(old, 'notes', 'Preamble--1a2b3c4d.md'), 'old words');
const oldBytes = print(old);
const [first, second, third] = ['first', 'second', 'third'].map((name) => path.join(dir, name));

let app;
let page;
const trouble = [];
const start = async (profile, size) => {
  const run = await startApp(profile, size ? { size } : {});
  ({ app, page } = run);
  trouble.push(run.trouble);
};
const call = (name, ...args) => page.evaluate(([n, a]) => window.aven.call(n, a), [name, args]);
const dialog = () => page.locator('.dialog.bring');
const button = (name) => dialog().getByRole('button', { name, exact: true });
const says = (words, ms = 20_000) =>
  until(async () => (await dialog().count()) > 0 && (await dialog().innerText()).includes(words), ms);
const picture = async (name) => {
  if (!process.env.AVEN_LOOK) return;
  for (const theme of ['light', 'paper', 'dark']) {
    await page.evaluate((t) => (document.documentElement.dataset.theme = t), theme);
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(process.env.AVEN_LOOK, `${name}-${theme}.png`) });
  }
  await page.evaluate(() => (document.documentElement.dataset.theme = 'light'));
};
const group = () => page.locator('.set-scroll');
const settings = async () => {
  await page.keyboard.press('Control+,');
  await page.locator('.set-groups .side-row', { hasText: 'Drive copy' }).click();
};

// ---- the computer that will be lost ----------------------------------------------------------------
fill(first);
await start(first);
await page.waitForTimeout(600);
check('without a word of a Drive a test is not asked for a copy', (await dialog().count()) === 0);
const [a, b, c] = ask(first, 'SELECT id, rev FROM notes WHERE trashedAt IS NULL ORDER BY id');
await call('saveNote', a.id, { title: 'राष्ट्रपति: a new name' }, a.rev);
await call('saveNote', b.id, { doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'other words' }] }] } }, b.rev); // prettier-ignore
await call('saveComment', b.id, { id: 'c-1', quote: 'x', text: 'a remark' });
await call('saveSetting', 'folds', { [c.id]: { abc: true } });
await call('trash', [c.id]);
await app.close();
switchOn(first, drive, 'library');
await start(first);
await until(() => waiting(first) === 0, 60_000);
await page.waitForTimeout(700);
await app.close();
const there = print(root);

// ---- a new one ---------------------------------------------------------------------------------------
process.env.AVEN_DRIVES = dir;
await start(second);
check('the first start asks for a copy in Drive, and has found one', await says('Aven found a copy of a library in Google Drive')); // prettier-ignore
await picture('back-offer');
await button('Look into it').click();
check('it says what is in it', await says('This Aven is new and empty, so everything comes back as it was.'));
check('and offers the older texts', (await dialog().innerText()).includes('Older texts too'));
check('nothing is here yet', ask(second, 'SELECT 1 FROM notes').length === 0);
await picture('back-found');
await button('Bring back').click();
check('it comes back', await says('Your notes are back', 60_000), await dialog().innerText());
await picture('back-report');
const told = await dialog().innerText();
check('every word checked', /(\d+) of \1 notes, every word checked/.test(told), told);
await button('Start writing').click();
let numbers = compareBack(first, second, { history: true });
check(`there and back: ${numbers.notes} notes, ${numbers.files} files, ${numbers['older texts']} older texts are the same`, numbers['older texts'] > 0 && wrongIn(numbers).length === 0, wrongIn(numbers).join('; ')); // prettier-ignore
check('the notes are in the window', await until(async () => (await page.locator('.sidebar').innerText()).includes('Polity'))); // prettier-ignore
check('the Drive copy is off here', (await page.evaluate(() => window.aven.ask('drive.state', []))).doing === 'off');
check('the folder was only read', print(root) === there);

// A second time.
const before = everything(second);
await settings();
await picture('back-settings');
await group().getByRole('button', { name: 'Bring back', exact: true }).click();
check('a second time it says what will be done', await says('Nothing here is removed.'));
await button('Bring back').click();
check('and finds nothing new', await says('Nothing new'), await dialog().innerText());
await button('Start writing').click();
check('nothing was added and nothing removed', everything(second) === before);
check('nor one more safety copy made', readdirSync(path.join(second, 'Library', 'backups')).filter((n) => n.startsWith('before-bringing-back')).length === 1); // prettier-ignore
check('the folder was only read', print(root) === there);

// The copy goes on from the new computer.
await settings();
await group().getByRole('switch', { name: 'Keep a copy in Drive' }).click();
await group().getByRole('button', { name: 'Make it there' }).click();
// Both computers are this one, so nobody is asked whether the other is still used.
check('switched on here, the copy goes on in the same folder', await until(async () => (await group().innerText()).includes('Everything is copied.'), 60_000)); // prettier-ignore
await until(() => waiting(second) === 0);
await page.waitForTimeout(700);
check('and nothing was moved to the trash there', !readdirSync(path.join(root, '_aven')).includes('trash'));
await app.close();
await start(second);
await page.waitForTimeout(700);
check('at the next start nobody asks', (await dialog().count()) === 0);
await app.close();

// ---- an Aven that is in use, 683 px wide -------------------------------------------------------------
await start(third, [683, 760]);
check('a new one asks', await says('Do you have a copy in Drive?'));
await picture('back-offer-narrow');
await button('No, start new').click();
await call('createNote', { title: 'Mine', doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'my words' }] }] } }); // prettier-ignore
await call('createNote', { id: a.id, title: 'An older one', doc: { type: 'doc', content: [{ type: 'paragraph' }] }, updatedAt: 1000 }); // prettier-ignore
await settings();
await group().getByRole('switch', { name: 'Keep a copy in Drive' }).click();
await group().getByRole('button', { name: 'Make it there' }).click();
check('the folder holds another library: it is said, and can be brought in', await until(async () => (await group().innerText()).includes('This folder holds the library of another computer'))); // prettier-ignore
await picture('back-other-narrow');
await group().getByRole('button', { name: 'Bring it in' }).click();
check('older texts are not offered here', await says('come only into a new, empty Aven'));
await picture('back-found-narrow');
await button('Bring back').click();
check('it is added', await says('Your notes are back', 60_000));
check('the one that was changed is worth a look', await says('Worth a look'));
await picture('back-report-narrow');
const cut = await dialog().evaluate((e) => [...e.querySelectorAll('*')].filter((x) => x.scrollWidth > x.clientWidth + 1 && getComputedStyle(x).overflowX !== 'visible').length); // prettier-ignore
check('nothing is cut off at 683 px', cut === 0, String(cut));
await dialog().locator('.set-row').first().getByRole('button', { name: 'Open' }).click();
check('and opens from there', await until(async () => (await page.locator('.note-title').inputValue()).includes('a new name'))); // prettier-ignore
const rows = ask(third, 'SELECT id, title FROM notes');
check('what was here is here', rows.some((r) => r.title === 'Mine') && rows.length === numbers.notes + 1);
check('the text that was replaced is in the history', ask(third, 'SELECT title FROM versions WHERE noteId = ?', a.id)[0]?.title === 'An older one'); // prettier-ignore
await app.close();

numbers = compareBack(first, second, { history: true });
check('the second one is still the first', wrongIn(numbers).length === 0, wrongIn(numbers).join('; '));
check('the old folder is the same to the byte', print(old) === oldBytes);
check('no error in the window', trouble.flat().length === 0, trouble.flat().join(' | '));
clean(dir);
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
