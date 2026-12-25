/* Runs only when REAL_NOTES names a folder shaped like the old Aven's copy in Drive, like `realInk.mjs`. It brings
   a copy of it into a scratch library and then searches for words taken from the notes themselves. It prints numbers
   and fixed words only: no title, no word, no search, no id and no path, not even when something goes wrong. The
   folder itself is only read, and nothing is asked of the internet. */
import { cpSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { clean, scratch, startApp } from './app.mjs';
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
const wrong = (what) => {
  bad += 1;
  say(`  BAD: ${what}`);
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
  doing = 'starting Aven';
  const run = await startApp(profile);
  const { page } = run;
  ({ app } = run);
  await app.evaluate(({ dialog }, f) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] });
  }, folder);
  await page.keyboard.press('Control+,');
  await page.locator('.set-groups .side-row', { hasText: 'Import and export' }).click();
  await page.getByRole('button', { name: 'Choose folder' }).click();
  const dialog = page.locator('.dialog.bring');
  doing = 'bringing the notes in';
  await dialog.getByRole('button', { name: 'Bring them in' }).click({ timeout: 60_000 });
  await dialog.getByRole('button', { name: 'Copy report' }).waitFor({ timeout: 600_000 });
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  if (await page.locator('.scrim').count()) await page.keyboard.press('Escape');

  const all = () =>
    JSON.stringify([
      ask(profile, 'SELECT id, title, doc, rev, updatedAt FROM notes ORDER BY id'),
      ask(profile, 'SELECT noteId, at FROM versions ORDER BY noteId, at'),
    ]);
  await page.waitForTimeout(2000);
  const before = all();
  const call = (name, ...args) => page.evaluate(([n, a]) => window.aven.call(n, a), [name, args]);
  const notes = ask(profile, 'SELECT id, text FROM notes WHERE trashedAt IS NULL ORDER BY length(doc) DESC');
  say(`${process.platform}; notes that came and are not in the trash: ${notes.length}`);

  doing = 'searching';
  let n = 0;
  for (const { id, text } of notes) {
    n += 1;
    // Words of this note, long and short, from all over it, and the inside of long ones.
    const words = [...new Set(text.normalize('NFC').match(/[\p{L}\p{M}\p{N}]{3,}/gu) ?? [])];
    const some = words.filter((_, i) => i % Math.max(1, Math.floor(words.length / 25)) === 0);
    const long = some.filter((w) => w.length >= 7 && /^\p{L}+$/u.test(w));
    const sought = [
      ...some.map((w) => ['whole', w, w]),
      ...some.map((w) => ['begin', w.slice(0, 3), w]),
      ...long.slice(0, 8).map((w) => ['inside', w.slice(2, -1), w]),
    ];
    let found = 0;
    // Whole words and beginnings are counted by themselves: a piece from inside a word that found the note must
    // not stand in for a word that did not.
    let lost = 0;
    let marked = 0;
    let slowest = 0;
    for (const [kind, query] of sought) {
      const began = Date.now();
      const answer = await call('list', { query }, 'updated', 200);
      slowest = Math.max(slowest, Date.now() - began);
      const hit = answer.notes.find((x) => x.id === id);
      if (!hit) {
        if (kind !== 'inside') lost += 1;
        continue;
      }
      found += 1;
      const shown = `${hit.found?.title ?? ''} ${hit.found?.text ?? ''}`;
      const marks = shown.split('\u0002').slice(1).map((part) => part.split('\u0003')[0]); // prettier-ignore
      if (marks.some((m) => m.toLowerCase().includes(query.toLowerCase().slice(0, 2)))) marked += 1;
    }
    say(`note ${n}: ${words.length} words; ${sought.length} searches, the note was found by ${found}, a mark shown by ${marked}; slowest ${slowest} ms`); // prettier-ignore
    // A piece from inside a word finds nothing when some other note has a word that begins with it.
    if (lost) wrong(`note ${n}: ${lost} of its own words, whole or begun, did not find it`);
    if (marked < found) wrong(`note ${n}: found ${found - marked} times with no word marked`);
  }

  doing = 'opening the saved searches';
  const searches = await call('searches');
  let finding = 0;
  let unknown = 0;
  let silent = 0;
  for (const s of searches) {
    const answer = await call('list', { query: s.query }, 'updated', 200);
    if (answer.total) finding += 1;
    if (answer.unknown) unknown += 1;
    if (!answer.total && !answer.unknown) silent += 1;
  }
  say(`saved searches: ${searches.length}; they find notes: ${finding}; with a word the search does not know: ${unknown}; find nothing and have no such word: ${silent}`); // prettier-ignore
  if (all() !== before) wrong('searching changed a note or its versions');
  else say('searching changed no note, no time and no version');
  if (run.trouble.some((line) => !line.includes('Failed to load resource'))) wrong('an error in the window');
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
