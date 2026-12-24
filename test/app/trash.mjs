/* npm run test:app, fifth part: the trash, history and safety copies, with the pointer and with the
   keyboard alone. And that looking at any of them changes no note. */
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { clean, fill, scratch, startApp, until } from './app.mjs';

const profile = scratch();
fill(profile);
const file = path.join(profile, 'Library', 'library.db');
let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};
const ask = (sql, ...values) => {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    return db.prepare(sql).all(...values);
  } finally {
    db.close();
  }
};
/** What must not change by looking: every note's words, revision and time. */
const all = () => Object.fromEntries(ask('SELECT id, doc, title, rev, updatedAt FROM notes').map((n) => [n.id, n]));
const changed = (before, after = all()) =>
  Object.keys(before).filter((id) => JSON.stringify(before[id]) !== JSON.stringify(after[id]));
const note = (title) => ask('SELECT * FROM notes WHERE title = ?', title)[0];

const { app, page, trouble } = await startApp(profile);
const wait = (ms = 150) => page.waitForTimeout(ms);
const row = (title) =>
  page.locator('.list-row', { has: page.locator('.list-title', { hasText: new RegExp(`^${title}`) }) }).first();
const notes = () => page.locator('.side-label', { hasText: /^Notes$/ }).click();
const titleShown = () =>
  page
    .locator('.note-title')
    .inputValue({ timeout: 200 })
    .catch(() => '');
const open = async (title) => {
  await notes();
  await row(title).click();
  await until(async () => (await titleShown()).startsWith(title));
  await wait();
};
const option = async (label) => {
  await page.locator('.note-top [aria-label="Note options"]').click();
  await page.locator('[role="menuitem"]', { hasText: label }).click();
};
const focused = () =>
  page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '');
/** Presses Tab until the focus stands on what is named. */
const tabTo = async (name, most = 60) => {
  for (let i = 0; i < most; i += 1) {
    if ((await focused()).trim() === name) return true;
    await page.keyboard.press('Tab');
  }
  return false;
};

// ---- trash, with the pointer ------------------------------------------------------------------
const NOTE = 'Rocks and minerals';
await open(NOTE);
const before = all();
const id = note(NOTE).id;
await option('Move to trash');
check('moving to trash marks the note and removes nothing', await until(() => note(NOTE).trashedAt !== null));
check('a toast says so, with Undo', (await page.locator('.toast').textContent()).includes('Moved to trash'));
await page.locator('.toast').hover();
await wait(6600);
check('it waits while the pointer is on it', await page.locator('.toast').isVisible());
await page.locator('.toast-act').click();
check('Undo brings the note back', await until(() => note(NOTE).trashedAt === null));
check('and opens it', await until(async () => (await titleShown()) === NOTE));
await option('Move to trash');
await page.mouse.move(5, 5);
check(
  'the toast goes by itself after six seconds',
  await until(async () => !(await page.locator('.toast').count()), 8000),
);

await page.locator('.side-row', { hasText: 'Settings' }).click();
await page.locator('.set-groups .side-row', { hasText: 'Library and trash' }).click();
check(
  'Settings counts the notes in the trash',
  await until(async () => (await page.locator('.set-scroll').textContent()).includes('1 note in the trash')),
);
await page.locator('.set-scroll button', { hasText: 'Open trash' }).click();
await row(NOTE).waitFor();
check('the trash lists it, and offers no new note', !(await page.locator('[aria-label="New note here"]').count()));
await row(NOTE).click();
await until(async () => (await titleShown()) === NOTE);
await wait(300);
check('the note says it is in the trash, with no tools', await page.locator('.trash-bar').isVisible());
check('no toolbar', !(await page.locator('.toolbar').count()));

// Reading it, and trying every way of writing in it, changes nothing.
await page.locator('.note-title').click();
await page.keyboard.type('xyz');
await page.locator('.note').click({ position: { x: 40, y: 20 } });
await page.keyboard.type('typed in the trash');
for (const keys of ['Control+b', 'Control+Shift+d', 'Control+.', 'Control+=', 'Enter', 'Backspace', 'Delete'])
  await page.keyboard.press(keys);
await page.locator('.note p').first().dblclick();
const heading = page.locator('.note h2, .note h3').first();
if (await heading.count()) await heading.click({ position: { x: 4, y: 8 } }); // the folding arrow
for (const box of await page.locator('.note input[type="checkbox"]').all()) await box.click({ force: true });
await wait(2500);
check('reading a note in the trash for a while changes nothing', !changed(before).length, changed(before).join(' '));
check('not even by the keys', !(await page.locator('.note').textContent()).includes('typed in the trash'));

await row(NOTE).click({ button: 'right' });
await page.locator('[role="menuitem"]', { hasText: 'Restore' }).click();
check('Restore in the list brings it back', await until(() => note(NOTE).trashedAt === null));
check('and it can be written in again', await until(async () => (await page.locator('.toolbar').count()) === 1));
check('with its words as they were', !changed(before).length, changed(before).join(' '));

// ---- trash, with the keyboard alone -----------------------------------------------------------
const KEYS = 'Essay openings';
await open(KEYS);
await page.locator('.note-top [aria-label="Note options"]').focus();
await page.keyboard.press('Enter');
check(
  'a menu opened by a key takes the focus',
  await until(async () => (await focused()).includes('Pin')),
  await focused(),
);
for (let i = 0; i < 6 && !(await focused()).includes('Move to trash'); i += 1) await page.keyboard.press('ArrowDown');
await page.keyboard.press('Enter');
check(
  'keys alone move a note to the trash',
  await until(() => note(ask('SELECT title FROM notes WHERE title LIKE ?', `${KEYS}%`)[0].title).trashedAt !== null),
);
await page.keyboard.press('Control+,');
check(
  'the settings take the focus',
  await until(async () => await page.evaluate(() => Boolean(document.activeElement?.closest('.settings')))),
);
check('Tab reaches Library and trash', await tabTo('Library and trash'));
await page.keyboard.press('Enter');
check('and Open trash', await tabTo('Open trash'));
await page.keyboard.press('Enter');
await row(KEYS).waitFor();
await row(KEYS).focus();
await page.keyboard.press('Shift+F10');
check(
  'the menu key on a row offers Restore',
  await until(async () => (await focused()).includes('Restore')),
  await focused(),
);
await page.keyboard.press('Enter');
check(
  'and Enter restores',
  await until(() => ask('SELECT count(*) AS n FROM notes WHERE trashedAt IS NOT NULL')[0].n === 0),
);
check('no note was changed by any of this', !changed(before).length, changed(before).join(' '));
check('the trash has not been emptied of anything', Object.keys(all()).length === Object.keys(before).length, id);

check('no error in the window', trouble.length === 0, trouble.join(' | '));
await app.close();
clean(profile);
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
