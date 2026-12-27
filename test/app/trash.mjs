/* npm run test:app, fifth part: the trash, history and safety copies, with the pointer and with the
   keyboard alone. And that looking at any of them changes no note. */
import { readdirSync } from 'node:fs';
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
// At most one press for each row above it: eleven, with "Print or save as PDF" and "Export as Markdown" (phase 13).
for (let i = 0; i < 11 && !(await focused()).includes('Move to trash'); i += 1) await page.keyboard.press('ArrowDown');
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

// ---- history ----------------------------------------------------------------------------------
const OLD = 'Integrity and probity';
const writeAtEnd = async (words) => {
  await page.locator('.note-view .note').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+End');
  await page.keyboard.type(words);
};
await open(OLD);
const first = note(ask('SELECT title FROM notes WHERE title LIKE ?', `${OLD}%`)[0].title);
await page.locator('.note-title').fill('A new name');
await writeAtEnd(' one two three');
await until(() => note('A new name')?.text.includes('one two three'));
const edited = all();

await page.locator('.note-top [aria-label="Note options"]').focus();
await page.keyboard.press('Enter');
// History stands two rows lower since "Print or save as PDF" and "Export as Markdown" (phase 13).
for (let i = 0; i < 10 && !(await focused()).includes('History'); i += 1) await page.keyboard.press('ArrowDown');
await page.keyboard.press('Enter');
const history = page.locator('[aria-label="History"][role="dialog"]');
check('History opens from the keyboard', await until(() => history.isVisible()));
check(
  'under its day',
  await until(async () => /\d|Today|Yesterday/.test(await history.locator('.browse-day').first().textContent())),
);
check(
  'the focus stands on the newest text',
  await until(async () => (await page.evaluate(() => document.activeElement?.getAttribute('role'))) === 'option'),
);
const preview = history.locator('.reading');
check(
  'which is shown as it was',
  await until(
    async () =>
      (await preview.textContent()).includes(first.title) && !(await preview.textContent()).includes('one two three'),
  ),
);
check(
  'with how it compares',
  await until(async () =>
    (await history.locator('.browse-foot [role="status"]').textContent()).includes('3 fewer than now'),
  ),
  await history.locator('.browse-foot [role="status"]').textContent(),
);
await preview.locator('.note').click();
await page.keyboard.type('cannot be typed here');
check('and cannot be written in', !(await preview.textContent()).includes('cannot be typed'));
check('looking at History changes no note', !changed(edited).length, changed(edited).join(' '));
await page.keyboard.press('Escape');
check('Escape closes it', !(await history.count()));
check('looking and closing changes no note', !changed(edited).length, changed(edited).join(' '));

await option('History');
await history.locator('button', { hasText: 'Bring this text back' }).dblclick();
check('"Bring this text back" brings the text', await until(() => note(first.title)?.doc === first.doc));
check('and the title', await until(async () => (await titleShown()) === first.title));
check(
  'and the screen shows it',
  await until(async () => !(await page.locator('.note-view .note').textContent()).includes('one two three')),
);
await writeAtEnd(' after going back');
check('one more edit is saved', await until(() => note(first.title)?.text.includes('after going back')));
check('and no second copy was made', !ask("SELECT 1 FROM notes WHERE title LIKE '%(second copy)'").length);
check(
  'what was there before going back is in History, once, also after a double press',
  ask('SELECT why FROM versions WHERE noteId = ?', first.id).filter((v) => v.why === 'before going back').length === 1,
);

// ---- safety copies, with the pointer ----------------------------------------------------------
const toSettings = async () => {
  await page.locator('.side-row', { hasText: 'Settings' }).click();
  await page.locator('.set-groups .side-row', { hasText: 'Library and trash' }).click();
};
const dialog = page.locator('[aria-label="Safety copies"][role="dialog"]');
const copies = () => readdirSync(path.join(profile, 'Library', 'backups'));
const unchanged = all();
await toSettings();
await page.locator('.set-scroll button', { hasText: 'See copies' }).click();
check('the list of safety copies opens', await until(() => dialog.isVisible()));
await dialog.locator('button', { hasText: 'Copy now' }).click();
check('"Copy now" makes one', await until(() => copies().length === 1, 8000), copies().join(' '));
const count = Object.keys(unchanged).length;
check(
  'listed with its number of notes',
  await until(async () => (await dialog.locator('.copies').textContent()).includes(`${count} notes`)),
);
await dialog.locator('button', { hasText: 'Look inside' }).click();
const inside = dialog.locator('[role="option"]');
check(
  'looking inside lists its notes',
  await until(async () => (await inside.count()) === count),
  `${await inside.count()}`,
);
await dialog.locator('input[aria-label="Search this copy"]').fill('Objectivity');
check('which can be searched', await until(async () => (await inside.count()) === 1));
await inside.first().click();
check('and read', await until(async () => (await dialog.locator('.reading').textContent()).includes('Objectivity')));
check('looking into a copy changes no note', !changed(unchanged).length, changed(unchanged).join(' '));
// The smallest window at the largest app size: the button that matters is still inside the dialog.
const resize = (width, height, zoom) =>
  app.evaluate(
    ({ BrowserWindow }, [w, h, z]) => {
      const win = BrowserWindow.getAllWindows()[0];
      win.setSize(w, h);
      win.webContents.setZoomFactor(z);
    },
    [width, height, zoom],
  );
await resize(480, 400, 1.5);
await wait(500);
const inDialog = () =>
  page.evaluate(() => {
    const box = document.querySelector('.browse').getBoundingClientRect();
    const button = document.querySelector('.browse-foot button').getBoundingClientRect();
    return button.bottom <= box.bottom + 1 && button.right <= box.right + 1 && button.height > 20;
  });
check('at 480 x 400 and 150 %, "Bring this note back" is in reach', await inDialog());
await resize(1360, 860, 1);
await wait(500);
check('the copy itself is opened nowhere', copies().length === 1, copies().join(' '));
const look = () => readdirSync(profile).includes('Look');
check('a copy of it is looked at', look());
await dialog.locator('[aria-label="Close"]').click();
check('and removed when the dialog closes', await until(() => !look()));

// ---- safety copies, with the keyboard alone ----------------------------------------------------
await page.keyboard.press('Control+,');
await until(async () => page.evaluate(() => Boolean(document.activeElement?.closest('.settings'))));
await tabTo('Library and trash');
await page.keyboard.press('Enter');
check('Tab reaches "See copies"', await tabTo('See copies'));
await page.keyboard.press('Enter');
await until(() => dialog.isVisible());
check('and "Look inside"', await tabTo('Look inside'));
await page.keyboard.press('Enter');
check(
  'the search field has the focus',
  await until(async () => (await focused()) === 'Search this copy'),
  await focused(),
);
await page.keyboard.type('Objectivity');
await until(async () => (await inside.count()) === 1);
await page.keyboard.press('Tab');
await page.keyboard.press('Enter');
await until(async () => (await dialog.locator('.reading').textContent()).includes('Objectivity'));
check('Tab reaches "Bring this note back"', await tabTo('Bring this note back'));
await page.keyboard.press('Enter');
check('and Enter brings it back', await until(() => Object.keys(all()).length === count + 1));
const made = ask('SELECT title FROM notes ORDER BY updatedAt DESC LIMIT 1')[0].title;
check('as a new note that says which copy it is from', /\(copy of \d+ \w+\)$/.test(made), made);
check('which is opened', await until(async () => (await titleShown()) === made));
check('every other note is as it was', !changed(unchanged).length, changed(unchanged).join(' '));
check('and the looked-at copy is removed', await until(() => !look()));

// ---- no empty notes ---------------------------------------------------------------------------
const emptied = () => ask('SELECT count(*) AS n FROM notes WHERE trashedAt IS NOT NULL')[0].n;
const rows = () => Object.keys(all()).length;
const clear = async () => {
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Backspace');
};
let had = rows();
await notes();
await page.keyboard.press('Control+n');
await wait();
await page.keyboard.type('here and gone');
await until(() => rows() === had + 1);
await clear();
await wait(700);
check('while it is open the new note stays', emptied() === 0);
await page.locator('.side-row', { hasText: 'Home' }).click();
check('left with nothing in it, it goes to the trash', await until(() => emptied() === 1));
check(
  'without a toast',
  !(await page.locator('.toast').count()) || !(await page.locator('.toast').textContent()).includes('trash'),
);

await open(NOTE);
const old = note(NOTE);
await page.locator('.note-title').fill('');
await page.locator('.note-view .note').click({ position: { x: 5, y: 5 } });
await clear();
await wait(700);
await page.locator('.side-row', { hasText: 'Home' }).click();
await wait(700);
check(
  'a note from before is left alone, however empty',
  ask('SELECT trashedAt FROM notes WHERE id = ?', old.id)[0].trashedAt === null,
);

had = rows();
await notes();
await page.keyboard.press('Control+n');
await wait();
await page.locator('.chip-add').click();
await page.locator('.layer input[aria-label="Tag"]').fill('kept-by-its-tag');
await page.keyboard.press('Enter');
check(
  'a new note can be tagged before a word is typed',
  await until(() => ask("SELECT 1 FROM note_tags WHERE tag = 'kept-by-its-tag'").length === 1),
);
await page.locator('.side-row', { hasText: 'Home' }).click();
await wait(700);
check('and its tag keeps it', emptied() === 1 && rows() === had + 1, `${emptied()} ${rows()}`);

// Closing the window counts as leaving.
await notes();
await page.keyboard.press('Control+n');
await wait();
await page.keyboard.type('x');
await page.keyboard.press('Backspace');
await wait(700);

check('no error in the window', trouble.length === 0, trouble.join(' | '));
const gone = app.waitForEvent('close');
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
await gone;
check('an empty new note goes to the trash on closing too', emptied() === 2, `${emptied()}`);
clean(profile);
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
