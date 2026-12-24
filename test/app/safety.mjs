/* npm run test:app, fourth part: what goes wrong, and whether Aven says so and keeps the words.
   The held file is real: a second program holds it. A full disk and a file that may not be written
   cannot be made on every machine, so inside the app SQLite is made to answer as it would then. */
import { randomBytes } from 'node:crypto';
import { closeSync, mkdirSync, openSync, readdirSync, rmSync, statSync, writeFileSync, writeSync } from 'node:fs';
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
// The note of that name, and not the one made of its rescued words, which stands above it.
const row = (title) =>
  page
    .locator('.list-row', { has: page.locator('.list-title', { hasText: new RegExp(`^${title}(?! \\(rescued)`) }) })
    .first();
const open = async (title) => {
  await page.locator('.side-label', { hasText: /^Notes$/ }).click();
  await row(title).click();
  await until(async () => (await page.locator('.note-title').inputValue()).startsWith(title));
  await page.waitForTimeout(150);
};
const writeAtEnd = async (words) => {
  await page.locator('.note').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+End');
  await page.keyboard.type(words);
};
const bar = () => page.locator('.trouble-bar');
const barSays = (words) =>
  until(
    async () =>
      (
        await bar()
          .textContent({ timeout: 100 })
          .catch(() => '')
      )?.includes(words),
    8000,
  );
const barGone = () => until(async () => !(await bar().isVisible()), 8000);

/** Makes every write inside the app fail with SQLite's own number, until it is mended again. */
const broken = (errcode, message) =>
  app.evaluate(
    (_electron, [code, words]) => {
      const { DatabaseSync: Database, StatementSync } = process.getBuiltinModule('node:sqlite');
      const { exec } = Database.prototype;
      const { run } = StatementSync.prototype;
      const fail = () => {
        throw Object.assign(new Error(words), { code: 'ERR_SQLITE_ERROR', errcode: code });
      };
      Database.prototype.exec = function (sql) {
        return sql.startsWith('BEGIN') ? fail() : exec.call(this, sql);
      };
      StatementSync.prototype.run = fail;
      globalThis.mend = () => {
        Database.prototype.exec = exec;
        StatementSync.prototype.run = run;
      };
    },
    [errcode, message],
  );
const mended = () => app.evaluate(() => globalThis.mend());

// ---- words that cannot be saved -------------------------------------------------------------
await start();
const NOTE = 'Rocks and minerals';
await open(NOTE);
check('no bar while all is well', !(await bar().isVisible()));

const holder = new DatabaseSync(file);
holder.exec('BEGIN EXCLUSIVE');
await writeAtEnd(' held-back');
check('a file held by another program: the bar says so', await barSays('cannot write to its library'));
check('and what to do', await barSays('Close that program'));
check(
  'the footer says the words are not saved',
  (await page.locator('.save-state').textContent()).includes('Not saved'),
);
check('the words are not in the library yet', !textOf(NOTE).includes('held-back'));
check('and are still in the window', (await page.locator('.note').textContent()).includes('held-back'));

// Leaving the note while saving fails keeps the words, and the bar.
await open('Essay openings');
check('the bar stays on another note', await barSays('cannot write'));
await open(NOTE);
check(
  'the words are there when the note is opened again',
  (await page.locator('.note').textContent()).includes('held-back'),
);

// Something else that cannot be done is said too, not dropped.
await page.locator('.note-top [aria-label="Note options"]').click();
await page.locator('[role="menuitem"]', { hasText: 'Pin to the sidebar' }).click();
await page.waitForTimeout(1500);
holder.exec('ROLLBACK');
check('once the file is let go, the words are saved', await until(() => textOf(NOTE).includes('held-back'), 9000));
check('a pin that failed was said', await barSays('could not be done'));
await bar().locator('[aria-label="Close"]').click();
check('and the bar can be closed', await barGone());
holder.close();

for (const [what, code, message, says] of [
  ['a full disk', 13, 'database or disk is full', 'The disk is full'],
  ['a file that may not be written', 8, 'attempt to write a readonly database', 'cannot write to its library'],
]) {
  await broken(code, message);
  await writeAtEnd(` after-${code}`);
  check(`${what}: the bar says so`, await barSays(says));
  await mended();
  check(`${what}: saved once it is over`, await until(() => textOf(NOTE).includes(`after-${code}`), 9000));
  check(`${what}: and the bar goes by itself`, await barGone());
}

// Going back to an older text waits until the last words are saved.
await broken(13, 'database or disk is full');
await writeAtEnd(' typed-while-full');
await barSays('The disk is full');
await page.locator('.note-top [aria-label="Note options"]').click();
await page.locator('[role="menuitem"]', { hasText: 'History' }).click();
await page.locator('button', { hasText: 'Bring this text back' }).click();
check(
  'nothing is brought back while words are not saved, and it says so',
  await until(async () => (await page.locator('.toast').textContent()).includes('Nothing was brought back'), 8000),
);
check('the words are still there', (await page.locator('.note').textContent()).includes('typed-while-full'));
await mended();
check('and are saved in the end', await until(() => textOf(NOTE).includes('typed-while-full'), 9000));

// ---- closing while words cannot be saved ------------------------------------------------------
/** Answers Aven's questions for the person, and remembers what was asked. */
const answerWith = (button) =>
  app.evaluate(({ dialog }, label) => {
    globalThis.asked = [];
    dialog.showMessageBox = async (_window, box) => {
      globalThis.asked.push({ message: box.message, detail: box.detail, buttons: box.buttons });
      return { response: box.buttons.indexOf(label) };
    };
  }, button);
const asked = () => app.evaluate(() => globalThis.asked);
const closeWindow = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());

// The window's own place cannot be written either, as on a full disk: that must not close it early.
rmSync(path.join(profile, 'window.json'), { force: true });
mkdirSync(path.join(profile, 'window.json'));
const held = new DatabaseSync(file);
held.exec('BEGIN EXCLUSIVE');
await answerWith('Keep Aven open');
await writeAtEnd(' typed-before-closing');
await closeWindow();
check(
  'closing with words that cannot be saved asks first',
  await until(async () => (await asked()).length === 1, 9000),
);
let [question] = await asked();
check(
  'in plain words, with Keep Aven open first',
  question?.message === 'Your last words are not saved yet.' &&
    question.buttons.join() === 'Keep Aven open,Close anyway',
  JSON.stringify(question),
);
check('the words have been kept aside', question?.detail.startsWith('They have been kept aside'), question?.detail);
await page.waitForTimeout(500);
check(
  '"Keep Aven open" keeps it open, with the words',
  (await page.locator('.note').textContent()).includes('typed-before-closing'),
);

await answerWith('Close anyway');
const gone = app.waitForEvent('close');
await closeWindow();
await gone;
const rescued = () => readdirSync(path.join(profile, 'Library', 'rescue')).filter((n) => n.endsWith('.json'));
check('"Close anyway" closes and leaves the words in a rescue file', rescued().length > 0);
check('they are not in the library', !textOf(NOTE).includes('typed-before-closing'));
held.exec('ROLLBACK');
held.close();
const count = () => ask('SELECT count(*) AS n FROM notes')[0].n;
const before = count();
const textBefore = textOf(NOTE);

await start();
check(
  'the next start says they are back',
  await until(async () => (await page.locator('.toast').textContent()).includes('(rescued)')),
);
check(
  'as one new note beside the old one',
  count() === before + 1 && textOf(`${NOTE} (rescued)`).includes('typed-before-closing'),
);
check('the note they were typed in is as it was', textOf(NOTE) === textBefore);
check(
  'the rescue file is put away, not removed',
  rescued().length === 0 && readdirSync(path.join(profile, 'Library', 'rescue', 'done')).length > 0,
);

// A window that does not answer: Aven asks after four seconds, and waits when told to.
await app.evaluate(({ dialog, ipcMain }) => {
  globalThis.asked = [];
  const answers = ['Wait', 'Close anyway'];
  dialog.showMessageBox = async (_window, box) => {
    globalThis.asked.push({ message: box.message, detail: box.detail, buttons: box.buttons });
    return { response: box.buttons.indexOf(answers.shift()) };
  };
  const once = ipcMain.once.bind(ipcMain);
  ipcMain.once = (name, hear) => (name === 'flushed' ? ipcMain : once(name, hear));
});
const started = Date.now();
const over = app.waitForEvent('close', { timeout: 20_000 });
await closeWindow();
await until(async () => (await asked()).length === 1, 9000);
[question] = await asked();
check(
  'a window that does not answer: asked after four seconds',
  question?.message === 'Aven does not answer.' && question.buttons.join() === 'Wait,Close anyway',
  JSON.stringify(question),
);
await over;
check('after "Wait" it waited four seconds more', Date.now() - started >= 7900, `${Date.now() - started} ms`);

// ---- a damaged library ------------------------------------------------------------------------
await start();
const copy = await page.evaluate(() => window.aven.ask('library.copyNow', []));
check('a safety copy can be made at once', copy.notes === count(), JSON.stringify(copy));
const all = ask('SELECT id FROM notes ORDER BY id').map((n) => n.id);
await open(NOTE);
await writeAtEnd(' written-after-the-copy');
check(
  '(the words are saved before the file is spoilt)',
  await until(() => textOf(NOTE).includes('written-after-the-copy')),
);
await app.close();

// The middle of the file is wiped out, and the power went while Aven was open.
const size = statSync(file).size;
const at = openSync(file, 'r+');
writeSync(at, randomBytes(40_000), 0, 40_000, Math.floor(size / 2));
closeSync(at);
writeFileSync(path.join(profile, 'Library', 'open'), '');

await start();
const recover = () => page.locator('.recover');
check(
  'a damaged library: the window says so instead of showing the app',
  await until(async () => (await recover().textContent()).includes('Your library file is damaged'), 9000),
);
check(
  'it offers the copy, with its day and number of notes',
  (await recover().textContent()).includes(`${copy.notes} notes`),
);
check('Aven itself is not shown', !(await page.locator('.sidebar').isVisible()));
const focused = () => page.evaluate(() => document.activeElement?.textContent);
check('the keyboard stands on "Use this copy"', (await focused()) === 'Use this copy', await focused());
await page.keyboard.press('Enter');
check(
  'mending says what came of it, in numbers',
  await until(async () => (await recover().textContent()).includes('notes from the copy of'), 20_000),
  await recover().textContent(),
);
process.stdout.write(`     it said: ${(await recover().locator('p').allTextContents()).join(' ')}\n`);
check('the keyboard stands on "Open Aven"', (await focused()) === 'Open Aven', await focused());
await page.keyboard.press('Enter');
check('and Aven opens', await until(async () => page.locator('.sidebar').isVisible(), 9000));
const now = ask('SELECT id FROM notes').map((n) => n.id);
check(
  'with every note there was',
  all.every((id) => now.includes(id)),
  all.filter((id) => !now.includes(id)).join(' '),
);
check('and the words written after the copy', textOf(NOTE).includes('written-after-the-copy'), textOf(NOTE).slice(-90));
check(
  'the damaged file is kept',
  readdirSync(path.join(profile, 'Library')).some((n) => /^damaged-\d+\.db$/.test(n)),
);
await app.close();

// A library made by a newer Aven: a plain page, and nothing in it changed.
const newer = new DatabaseSync(file);
newer.exec('PRAGMA user_version = 999');
newer.close();
await start();
check(
  'a library from a newer Aven: it says to update',
  await until(async () => (await recover().textContent()).includes('Update Aven'), 9000),
);
check('and offers no mending', !(await recover().textContent()).includes('Use this copy'));
await app.close();
clean(profile);
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
