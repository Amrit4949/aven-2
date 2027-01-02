/* npm run test:app, sixth part: another program holds the library file for moments while one writes,
   as a backup or a virus scanner may on Windows; closing with several notes not saved; and a note
   that cannot be read just now. The holding is real: a second program does it. */
import { spawn } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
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
const textOf = (title) => ask('SELECT text FROM notes WHERE title = ?', title)[0]?.text ?? '';
let app;
let page;
const start = async () => {
  ({ app, page } = await startApp(profile));
};
const notesList = () => page.locator('.side-label', { hasText: /^Notes$/ }).click();
const open = async (title) => {
  await notesList();
  await page
    .locator('.list-row', { has: page.locator('.list-title', { hasText: new RegExp(`^${title}`) }) })
    .first()
    .click();
  await until(async () => (await page.locator('.note-title').inputValue()).startsWith(title));
  await page.waitForTimeout(150);
};
const toEnd = async () => {
  await page.locator('.note').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+End');
};
const barText = async () => (await page.locator('.trouble-bar').allTextContents()).join(' ');

// ---- held again and again while one writes ----------------------------------------------------
await start();
const NOTE = 'Rocks and minerals';
await open(NOTE);
const holding = `
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(process.argv[1], { timeout: 5000 });
  const wait = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
  // Shorter and longer than the second that a save waits.
  for (const ms of [200, 900, 1300, 2500, 100, 1700, 1050, 3500, 600, 1200]) {
    db.exec('BEGIN EXCLUSIVE');
    wait(ms);
    db.exec('ROLLBACK');
    wait(250);
  }`;
const other = spawn(process.execPath, ['-e', holding, file], { stdio: ['ignore', 'ignore', 'inherit'] });
let running = true;
const ended = new Promise((done) => {
  other.on('exit', (code) => {
    running = false;
    done(code);
  });
});
await toEnd();
const typed = [];
let troubled = 0;
let slowest = 0;
for (let i = 0; running && i < 900; i += 1) {
  typed.push(`w${i}`);
  const began = Date.now();
  await page.keyboard.type(` w${i}`);
  slowest = Math.max(slowest, Date.now() - began);
  if ((await barText()).includes('cannot write')) troubled += 1;
  // A rest now and then, so that saves also begin and end while nothing is typed.
  await page.waitForTimeout(i % 12 === 11 ? 700 : 40);
}
check('(the other program held the file and let it go, ten times)', (await ended) === 0);
check('(some saves failed on the way)', troubled > 0);
const all = typed.join(' ');
check(
  `every one of ${typed.length} words is in the library, in order, without another key`,
  await until(() => textOf(NOTE).includes(all), 9000),
  textOf(NOTE).slice(-200),
);
// While a save waits for the file the whole window stands still. That is why it waits one second and not four.
check(`the window never stood still for much longer than a second (${slowest} ms)`, slowest < 2000);
check('the bar has gone', await until(async () => !(await barText()), 5000), await barText());
check('no second copy was made', ask("SELECT 1 FROM notes WHERE title LIKE '%second copy%'").length === 0);

// ---- a note that cannot be read just now ------------------------------------------------------
await notesList();
await page.keyboard.press('Control+n');
// A new note puts the caret on its page. Before that, words meant for the title could land there.
await until(() => page.evaluate(() => document.activeElement?.classList.contains('note') === true));
await page.locator('.note-title').fill('Made just now');
await until(() => ask("SELECT 1 FROM notes WHERE title = 'Made just now'").length === 1);
await open(NOTE);
await app.evaluate(() => {
  const { StatementSync } = process.getBuiltinModule('node:sqlite');
  const { get } = StatementSync.prototype;
  StatementSync.prototype.get = function (...values) {
    if (this.sourceSQL === 'SELECT * FROM notes WHERE id = ?')
      throw Object.assign(new Error('database is locked'), { code: 'ERR_SQLITE_ERROR', errcode: 5 });
    return get.apply(this, values);
  };
  globalThis.mend = () => {
    StatementSync.prototype.get = get;
  };
});
await page.keyboard.press('Alt+ArrowLeft'); // to the list
await page.keyboard.press('Alt+ArrowLeft'); // and to the note
check(
  'a new note that cannot be read when one goes back to it: it is said',
  await until(async () => (await barText()).includes('could not be opened')),
  await barText(),
);
check(
  'and no empty note to write in is shown in its place',
  (await page.locator('.note-view[data-empty]').count()) === 1,
);
await app.evaluate(() => globalThis.mend());
await page.locator('.trouble-bar [aria-label="Close"]').click();
await open('Made just now');
check('it opens when it can be read again', (await page.locator('.note-title').inputValue()) === 'Made just now');

// ---- a note of a newer Aven ------------------------------------------------------------------
// It holds a kind of block that this one does not know. Shown without it, it would be saved without it.
const newer = {
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Before it.' }] }, { type: 'kindOfLater' }],
};
await page.evaluate((doc) => window.aven.call('createNote', [{ title: 'From a newer Aven', doc }]), newer);
const rowOf = (title) => JSON.stringify(ask(`SELECT doc, rev, updatedAt FROM notes WHERE title = '${title}'`));
const asItWas = rowOf('From a newer Aven');
await page.keyboard.press('Control+k');
await page.locator('.palette input').fill('From a newer Aven');
await page.locator('.palette-row', { hasText: 'From a newer Aven' }).first().click();
check(
  'a note of a newer Aven is not opened, and it is said why',
  await until(async () => (await barText()).includes('holds something that this Aven does not know')),
  await barText(),
);
// The note that was open stays, with its saver: what is typed there is kept there.
await page.locator('.note p').last().click();
await page.keyboard.type(' Typed after that.');
check('what is typed then goes into the note that is shown', await until(() => rowOf('Made just now').includes('Typed after that.'))); // prettier-ignore
check('and the newer note is as it was', rowOf('From a newer Aven') === asItWas);
await page.locator('.trouble-bar [aria-label="Close"]').click();
await open(NOTE);
await open('Made just now');

// ---- closing while several notes are not saved, and the person does not wait -------------------
const TITLES = [NOTE, 'Essay openings', 'Made just now'];
const held = new DatabaseSync(file);
held.exec('BEGIN EXCLUSIVE');
for (const [i, title] of TITLES.entries()) {
  await open(title);
  await toEnd();
  await page.keyboard.type(` unsaved-${i}`);
  await page.waitForTimeout(450);
}
await until(async () => (await barText()).includes('cannot write'), 8000);
// "Close anyway" is pressed at the first question, whichever it is.
await app.evaluate(({ dialog }) => {
  dialog.showMessageBox = async (_window, box) => ({ response: box.buttons.indexOf('Close anyway') });
});
const gone = app.waitForEvent('close', { timeout: 30_000 });
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
await gone;
const folder = path.join(profile, 'Library', 'rescue');
const kept = readdirSync(folder)
  .filter((n) => n.endsWith('.json'))
  .map((n) => readFileSync(path.join(folder, n), 'utf8'));
check(
  'each of three unsaved notes is kept aside, once',
  kept.length === 3 && TITLES.every((_, i) => kept.some((k) => k.includes(`unsaved-${i}`))),
  `${kept.length} files`,
);
held.exec('ROLLBACK');
held.close();
await start();
const back = ask("SELECT text FROM notes WHERE title LIKE '%(rescued)'").map((n) => n.text);
check(
  'and all three come back',
  back.length === 3 && TITLES.every((_, i) => back.some((t) => t.includes(`unsaved-${i}`))),
  JSON.stringify(back.map((t) => t.slice(-40))),
);
await app.close();
clean(profile);
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
