/* Runs only when REAL_NOTES names a folder shaped like the old Aven's copy in Drive, like `realInk.mjs`. It brings
   a copy of it into a scratch library, makes that library as the version before left it, and lets Aven bring it up
   to date and read whatever pictures are in it. No note, version or word of the old Aven may change by it, nothing
   may be asked of the internet, and search stays fast. It prints numbers and fixed words only: no title, no word, no
   word read from a picture, no id and no path, not even when something goes wrong. The folder itself is only read. */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { clean, scratch, startApp, until } from './app.mjs';
import { ask } from './library.mjs';

const from = process.env.REAL_NOTES;
const say = (line) => process.stdout.write(`${line}\n`);
if (!from || !existsSync(from)) {
  say('REAL_NOTES is not set: passed over');
  process.exit(0);
}
const root = scratch();
let bad = 0;
let doing = 'copying the folder';
let app = null;
const check = (name, ok) => {
  if (!ok) bad += 1;
  say(`${ok ? '  ok ' : '  BAD'}: ${name}`);
};
try {
  const folder = path.join(root, 'Aven Notes');
  mkdirSync(path.join(folder, 'notes'), { recursive: true });
  for (const name of readdirSync(from)) {
    const file = path.join(from, name);
    const inside = statSync(file).isDirectory();
    if (inside && ['notes', 'ink', 'attachments'].includes(name))
      cpSync(file, path.join(folder, name), { recursive: true });
    else if (!inside && /\.md$/i.test(name)) cpSync(file, path.join(folder, 'notes', name));
    else if (!inside && /\.json$/i.test(name)) cpSync(file, path.join(folder, name));
  }
  const profile = path.join(root, 'one');
  const log = path.join(root, 'net.json');
  const library = path.join(profile, 'Library', 'library.db');
  const rows = (sql) => JSON.stringify(ask(profile, sql));
  const notes = () => rows('SELECT id, title, doc, text, rev, updatedAt FROM notes ORDER BY id');
  const versions = () => rows('SELECT noteId, at, title, why FROM versions ORDER BY noteId, at');
  const oldWords = () => ask(profile, "SELECT id, words FROM files WHERE words <> '' ORDER BY id");

  doing = 'bringing the notes in';
  let run = await startApp(profile);
  ({ app } = run);
  let { page } = run;
  // Reading is off until the library has been brought up to date.
  await page.evaluate(() => window.aven.call('saveSetting', ['pictures', { read: false }]));
  await app.evaluate(({ dialog }, f) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] });
  }, folder);
  await page.keyboard.press('Control+,');
  await page.locator('.set-groups .side-row', { hasText: 'Import and export' }).click();
  await page.getByRole('button', { name: 'Choose folder' }).click();
  const dialog = page.locator('.dialog.bring');
  await dialog.getByRole('button', { name: 'Bring them in' }).click({ timeout: 60_000 });
  await dialog.getByRole('button', { name: 'Copy report' }).waitFor({ timeout: 600_000 });
  await page.waitForTimeout(3000);
  await app.close();

  doing = 'making the library as the version before left it';
  const db = new DatabaseSync(library);
  db.exec(`DROP INDEX files_to_read; ALTER TABLE files DROP COLUMN readAt; ALTER TABLE files DROP COLUMN tries;
    ALTER TABLE files DROP COLUMN fixedAt; DROP TABLE IF EXISTS copied; DROP TABLE IF EXISTS ai_changes;
    DROP INDEX IF EXISTS notes_pinned; DROP INDEX IF EXISTS notes_clipped; PRAGMA user_version = 3;`);
  db.close();
  const before = { notes: notes(), versions: versions(), words: JSON.stringify(oldWords()) };
  const found = rows('SELECT noteId, title, body, extra FROM find ORDER BY noteId');

  doing = 'bringing the library up to date';
  run = await startApp(profile, { args: [`--log-net-log=${log}`], patience: 60_000 });
  ({ app, page } = run);
  await page.waitForTimeout(3000);
  check('bringing it up to date changed no note', notes() === before.notes);
  check('no version', versions() === before.versions);
  check('no word the old Aven had read', JSON.stringify(oldWords()) === before.words);
  check('and nothing the search knows', rows('SELECT noteId, title, body, extra FROM find ORDER BY noteId') === found);
  const count = (sql) => ask(profile, `SELECT count(*) AS n FROM ${sql}`)[0].n;
  say(`pictures in the library: ${count("files WHERE kind = 'picture'")}; with words from the old Aven: ${oldWords().length}`); // prettier-ignore
  check('each with old words counts as read', count("files WHERE words <> '' AND readAt IS NULL") === 0);

  doing = 'reading the pictures';
  await app.evaluate(({ powerMonitor }) => {
    powerMonitor.getSystemIdleTime = () => 1000;
    powerMonitor.isOnBatteryPower = () => false;
  });
  const counts = () => page.evaluate(() => window.aven.call('pictureCounts', []));
  const at = await counts();
  const began = Date.now();
  await page.evaluate(() => window.aven.call('saveSetting', ['pictures', { read: true }]));
  const done = await until(async () => (await counts()).waiting === 0, 20 * 60_000);
  say(`pictures that waited: ${at.waiting}; all read: ${done ? 'yes' : 'no'}; in ${Math.round((Date.now() - began) / 1000)} s`); // prettier-ignore
  say(
    `with words now: ${count("files WHERE words <> ''")}; given up after three tries: ${count('files WHERE tries >= 3')}`,
  );
  check('every picture that waited was read', done);
  check('reading changed no note', notes() === before.notes);
  check('no version', versions() === before.versions);
  const still = new Map(oldWords().map((f) => [f.id, f.words]));
  check(
    'and no word the old Aven had read',
    JSON.parse(before.words).every((f) => still.get(f.id) === f.words),
  );

  doing = 'searching';
  const all = ask(profile, 'SELECT id, text FROM notes WHERE trashedAt IS NULL ORDER BY length(doc) DESC');
  let searched = 0;
  let missed = 0;
  let slowest = 0;
  for (const { id, text } of all) {
    const words = [...new Set(text.normalize('NFC').match(/[\p{L}\p{M}\p{N}]{3,}/gu) ?? [])];
    for (const word of words.filter((_, i) => i % Math.max(1, Math.floor(words.length / 12)) === 0)) {
      const answer = await page.evaluate(async (query) => {
        const start = performance.now();
        const list = await window.aven.call('list', [{ query }, 'updated', 200]);
        return { ms: performance.now() - start, ids: list.notes.map((n) => n.id) };
      }, word);
      searched += 1;
      slowest = Math.max(slowest, Math.round(answer.ms));
      if (!answer.ids.includes(id)) missed += 1;
    }
  }
  say(`notes not in the trash: ${all.length}; searches: ${searched}; the note itself not found: ${missed}; slowest: ${slowest} ms`); // prettier-ignore
  check('each note is found by its own words', missed === 0);
  check('no search took 60 ms', slowest < 60);
  if (run.trouble.some((line) => !line.includes('Failed to load resource'))) check('no error in the window', false);
  await app.close();
  app = null;
  await new Promise((r) => {
    setTimeout(r, 500);
  });
  const asked = readFileSync(log, 'utf8').match(/"url":"(?:https?|wss?):/g)?.length ?? 0;
  say(`addresses of the internet asked for: ${asked}`);
  check('nothing was asked of the internet', asked === 0);
} catch (e) {
  // The words of an error may name a file or a note.
  bad += 1;
  say(`it went wrong while ${doing} (${e instanceof Error ? e.name : 'error'})`);
} finally {
  await app?.close().catch(() => undefined);
  clean(root);
}
say(bad ? `${bad} BAD` : 'all good');
process.exit(bad ? 1 : 0);
