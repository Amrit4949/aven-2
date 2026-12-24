/* npm run test:app, fourth part: what goes wrong, and whether Aven says so and keeps the words.
   The held file is real: a second program holds it. A full disk and a file that may not be written
   cannot be made on every machine, so inside the app SQLite is made to answer as it would then. */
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
const textOf = (title) => ask('SELECT text FROM notes WHERE title = ?', title)[0]?.text ?? '';

let app;
let page;
const start = async () => {
  ({ app, page } = await startApp(profile));
};
const row = (title) => page.locator('.list-row', { has: page.locator('.list-title', { hasText: title }) }).first();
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

await start();
await app.close();
clean(profile);
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
