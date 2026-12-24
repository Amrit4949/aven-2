/* A disk that is really full, and a library folder that may really not be written to. Not a part of
   npm run test:app: it needs a machine that may be changed, so it runs on GitHub's.
     Linux:   AVEN_SMALL_DISK names an empty disk of about 60 MB, made for this (check.yml).
     Windows: the rights of a scratch folder are taken away with icacls and given back. Not from
              Git's bash: it hands on a right to pass over them.
   Each message Aven gives is printed, to be read by a person. */
import { execFileSync } from 'node:child_process';
import {
  appendFileSync,
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  rmSync,
  statfsSync,
  statSync,
  truncateSync,
  writeFileSync,
  writeSync,
} from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { clean, fill, scratch, startApp, until } from './app.mjs';

let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};
const said = (what, words) => process.stdout.write(`     ${what}: ${words}\n`);

const small = process.env.AVEN_SMALL_DISK;
const windows = process.platform === 'win32';
if (!small && !windows) {
  process.stdout.write('nothing to try: AVEN_SMALL_DISK is not set\n');
  process.exit(1);
}
const profile = small ? path.join(small, 'aven') : scratch();
if (small && readdirSync(small).some((n) => n !== 'lost+found')) throw new Error('The small disk is not empty');
mkdirSync(profile, { recursive: true });
fill(profile);
const library = path.join(profile, 'Library');
const file = path.join(library, 'library.db');
const NOTE = 'Rocks and minerals';

let app;
let page;
/** Starts Aven, also when it shows its page about a library that cannot be opened. */
const start = async () => {
  ({ app, page } = await startApp(profile));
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
const open = async (title) => {
  await page.locator('.side-label', { hasText: /^Notes$/ }).click();
  await page
    .locator('.list-row', { has: page.locator('.list-title', { hasText: new RegExp(`^${title}`) }) })
    .first()
    .click();
  await until(async () => (await page.locator('.note-title').inputValue()).startsWith(title));
  await page.waitForTimeout(150);
};
const writeAtEnd = async (words) => {
  await page.locator('.note').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+End');
  await page.keyboard.type(words);
};
const inWindow = async (words) => (await page.locator('.note').textContent()).includes(words);
const bar = async () => (await page.locator('.trouble-bar').allTextContents()).join(' ');
const footer = async () => (await page.locator('.save-state').textContent()).trim();
/** Presses "Copy now" and answers with what the dialog says. */
const copyNow = async () => {
  await page.keyboard.press('Control+,');
  await page.locator('.set-groups .side-row', { hasText: 'Library' }).click();
  await page.locator('button', { hasText: 'See copies' }).click();
  const button = page.locator('button', { hasText: 'Copy now' });
  await button.click();
  await page.waitForTimeout(300);
  await until(() => button.isEnabled(), 9000);
  const words = (await page.locator('.browse-wrong').allTextContents()).join(' ');
  await page.keyboard.press('Escape');
  return words;
};
/** Answers the question at closing with this button. The question itself is written down. */
const answerWith = (button) =>
  app.evaluate(({ dialog }, label) => {
    globalThis.asked = [];
    dialog.showMessageBox = async (_window, box) => {
      globalThis.asked.push(`${box.message} ${box.detail} [${box.buttons.join('] [')}]`);
      return { response: box.buttons.indexOf(label) };
    };
  }, button);
const asked = async () => (await app.evaluate(() => globalThis.asked)).join(' | ');
const press = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
const closed = async () => {
  const gone = app.waitForEvent('close', { timeout: 20_000 });
  await press();
  await gone;
};
const leftovers = () => {
  const found = [];
  for (const dir of [library, path.join(library, 'backups'), path.join(library, 'rescue')])
    if (existsSync(dir)) found.push(...readdirSync(dir).filter((n) => n.includes('.part')));
  return found;
};

// ---- a disk that is full ----------------------------------------------------------------------
const filler = small && path.join(small, 'filler');
/** Fills the disk until not one more byte goes on it. */
function fillUp(leave = 0) {
  const fd = openSync(filler, 'a');
  for (const size of [1 << 20, 4096, 1])
    try {
      for (;;) if (writeSync(fd, Buffer.alloc(size, 1)) < size) break;
    } catch (e) {
      if (e.code !== 'ENOSPC') throw e;
    }
  closeSync(fd);
  if (leave) truncateSync(filler, statSync(filler).size - leave);
}
const free = () => {
  const s = statfsSync(small);
  return Number(s.bavail) * Number(s.bsize);
};

async function fullDisk() {
  await start();
  await open(NOTE);
  await writeAtEnd(' before-it-was-full');
  await until(() => textOf(NOTE).includes('before-it-was-full'));
  fillUp();
  check('(the disk is full)', free() === 0, `${free()} bytes free`);
  // The file of the newest writing may have a little room of its own; long words use that up.
  let words = '';
  for (let i = 0; i < 40 && !(await bar()); i += 1) {
    const more = ` full${i} ${'संघ और राज्य '.repeat(25)}`;
    words += more;
    await page.locator('.note').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('Control+End');
    await page.keyboard.insertText(more);
    await page.waitForTimeout(700);
    fillUp();
  }
  check('typing on: the bar says that the disk is full', (await bar()).includes('The disk is full'), await bar());
  said('the bar', await bar());
  said('the footer', await footer());
  const last = ' typed-on-a-full-disk';
  await writeAtEnd(last);
  await page.waitForTimeout(3500);
  check('the words are still in the window', await inWindow(last.trim()));
  check('and not in the library', !textOf(NOTE).includes(last.trim()));

  await answerWith('Keep Aven open');
  await press();
  await until(async () => (await asked()).length > 0, 9000);
  said('closing', await asked());
  check(
    'closing says that they could not be kept aside either',
    (await asked()).includes('could not be kept aside either'),
    await asked(),
  );
  check('and nothing half written is left', leftovers().length === 0, leftovers().join(' '));

  rmSync(filler);
  check('there is room again: they are saved', await until(() => textOf(NOTE).includes(last.trim()), 9000));
  check('with every word before them', textOf(NOTE).includes(words.trim().split(/\s+/).at(-1)));
  check('and the bar goes', await until(async () => !(await bar()), 5000), await bar());

  // Room for a little, not for a whole safety copy: the copy must not take what the notes need.
  const need = statSync(file).size;
  fillUp(Math.floor(need / 2));
  const before = free();
  const wrong = await copyNow();
  said('Copy now', wrong);
  check('a safety copy that has no room says so', wrong.includes('the disk is full'), wrong);
  check(
    'and gives back the room it took',
    leftovers().length === 0 && free() >= before - 65536,
    `${free()} of ${before}`,
  );
  await page.keyboard.press('Escape');
  await open(NOTE);
  await writeAtEnd(' after-the-copy');
  check('so words are still saved', await until(() => textOf(NOTE).includes('after-the-copy'), 9000));

  // Full for the library, with room for a small file: the words are kept aside for real.
  fillUp();
  for (let i = 0; i < 40 && !(await bar()); i += 1) {
    await writeAtEnd(` again${i} ${'long words '.repeat(12)}`);
    await page.waitForTimeout(700);
    fillUp();
  }
  await writeAtEnd(' last-words');
  await page.waitForTimeout(3300);
  await answerWith('Close anyway');
  truncateSync(filler, statSync(filler).size - 32 * 1024);
  await closed();
  const rescue = path.join(library, 'rescue');
  const aside = existsSync(rescue) ? readdirSync(rescue).filter((n) => n.endsWith('.json')) : [];
  const inLibrary = textOf(NOTE).includes('last-words');
  said('after closing', inLibrary ? 'the words were saved after all' : `${aside.length} file kept aside`);
  check('closing with a little room: the words are saved, or kept aside', inLibrary || aside.length === 1);

  fillUp();
  await start();
  await page.waitForTimeout(500);
  const recover = (await page.locator('.recover-card').allTextContents()).join(' ');
  said('starting on a full disk', recover || `Aven opens. ${await bar()}`);
  check(
    'starting on a full disk: Aven opens, or says why not, and never calls the library damaged',
    recover ? recover.includes('the disk is full') : true,
    recover,
  );
  await app.close();
  rmSync(filler);
  await start();
  await page.waitForSelector('.sidebar');
  const all = ask('SELECT text FROM notes').map((n) => n.text);
  check(
    'with room again nothing is lost',
    all.some((t) => t.includes('last-words')),
  );
  check('and the file is whole', ask('PRAGMA quick_check')[0].quick_check === 'ok');
  check('nothing was called damaged', !readdirSync(library).some((n) => n.startsWith('damaged-')));
  await app.close();
}

// ---- a folder that may not be written to --------------------------------------------------------
const rights = (...args) => execFileSync('icacls', [library, ...args, '/T', '/C', '/Q'], { stdio: 'ignore' });
// Writing, adding and deleting only: the files can still be read, as in a folder set to read only.
const deny = () => rights('/deny', `${process.env.USERNAME}:(WD,AD,WEA,WA,DE,DC)`);
const allow = () => rights('/remove:d', process.env.USERNAME);
const mayWrite = () => {
  try {
    const probe = path.join(library, 'probe');
    writeFileSync(probe, '');
    rmSync(probe);
    appendFileSync(file, '');
    return true;
  } catch {
    return false;
  }
};

async function noRights() {
  await start();
  await open(NOTE);
  await writeAtEnd(' before-the-rights-went');
  await until(() => textOf(NOTE).includes('before-the-rights-went'));
  deny();
  check('(the folder may not be written to)', !mayWrite());
  await writeAtEnd(' typed-without-rights');
  await page.waitForTimeout(2500);
  // Asked of the window: a second reader could not open the file itself now.
  const saved = (await footer()) === 'All changes saved';
  said('while Aven is open', saved ? 'words are still saved: it holds the file since before' : await bar());
  check(
    'taken away while Aven is open: the words are saved, or the bar says why not',
    saved || (await bar()).includes('cannot write to its library'),
    await bar(),
  );
  const wrong = await copyNow();
  said('Copy now', wrong);
  check('a safety copy that cannot be made says why', wrong.includes('may not be written to'), wrong);
  await page.keyboard.press('Escape');
  await answerWith('Close anyway');
  await app.evaluate(() => {
    process.on('uncaughtExceptionMonitor', (e) => process.stderr.write(`UNCAUGHT ${e.message}\n`));
  });
  let complained = '';
  app.process().stderr.on('data', (d) => {
    complained += d;
  });
  await closed();
  check('Aven closes, with no error of its own', !complained.includes('UNCAUGHT'), complained);

  await start();
  const card = page.locator('.recover-card');
  await until(async () => (await card.count()) > 0 || (await page.locator('.sidebar').count()) > 0, 9000);
  const recover = (await card.allTextContents()).join(' ');
  said('starting without rights', recover);
  check(
    'starting without rights: the page says that the file may not be written to, not that it is damaged',
    recover.includes('may not be written to') && !recover.includes('is damaged'),
    recover,
  );
  await page.locator('button', { hasText: 'Try again' }).click();
  await page.waitForTimeout(4000);
  check('"Try again" while nothing has changed says it again', (await card.count()) === 1);
  allow();
  check('(the rights are back)', mayWrite());
  await page.locator('button', { hasText: 'Try again' }).click();
  await page.waitForSelector('.sidebar', { timeout: 15_000 });
  await open(NOTE);
  check('with the rights back Aven opens, with every word', await inWindow('typed-without-rights'));
  await writeAtEnd(' and-more');
  check('and saves', await until(() => textOf(NOTE).includes('and-more'), 9000));
  await app.close();
  check('the file is whole', ask('PRAGMA quick_check')[0].quick_check === 'ok');
  check('nothing was called damaged', !readdirSync(library).some((n) => n.startsWith('damaged-')));
}

if (small) await fullDisk();
else await noRights();
clean(profile);
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
