/* npm run test:app, fourth part: what goes wrong, and whether Aven says so and keeps the words.
   The held file is real: a second program holds it. A full disk and a file that may not be written
   cannot be made on every machine, so inside the app SQLite is made to answer as it would then. */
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

await app.close();
clean(profile);
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
