/* Runs only when REAL_NOTES names a folder shaped like the old Aven's copy in Drive, like `realInk.mjs`. It brings
   a copy of it into a scratch library and then uses find, hidden answers, folds and "Turn answer tables" in each
   note. It prints numbers and kinds only: no title, no word, no id and no path, not even when something goes wrong.
   The folder itself is only read. */
import { cpSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { tsImport } from 'tsx/esm/api';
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
  const look = await tsImport('../fixtures/answerLook.ts', import.meta.url);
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

  doing = 'reading the notes';
  const notes = ask(profile, 'SELECT id, doc, text FROM notes WHERE trashedAt IS NULL ORDER BY length(doc) DESC');
  const all = () =>
    JSON.stringify([
      ask(profile, 'SELECT id, title, doc, rev, updatedAt FROM notes ORDER BY id'),
      ask(profile, 'SELECT noteId, at FROM versions ORDER BY noteId, at'),
    ]);
  const docOf = (id) => ask(profile, 'SELECT doc FROM notes WHERE id = ?', id)[0].doc;
  const wait = (ms) => page.waitForTimeout(ms);
  const boxes = page.locator('.note [data-type="details"]');
  const openBoxes = page.locator('.note [data-type="details"].is-open');
  const heads = page.locator('.note > :is(h1, h2, h3)');
  const option = async (label) => {
    await page.locator('[aria-label="Note options"]').click();
    const row = page.locator('.layer [role="menuitem"]', { hasText: label }).first();
    const there = (await row.count()) === 1;
    if (there) await row.click();
    else await page.keyboard.press('Escape');
    return there;
  };
  await page
    .locator('.side-row', { hasText: /^Notes/ })
    .first()
    .click();
  const before = all();
  say(`${process.platform}; notes that came and are not in the trash: ${notes.length}`);

  let n = 0;
  let tables = 0;
  for (const { id, doc, text } of notes) {
    n += 1;
    doing = `using note ${n}`;
    const json = JSON.parse(doc);
    say(`note ${n}: ${Math.round(text.length / 1000)} KB of words; ${look.kindsIn(json)}`);
    const answers = look.answerNumbers(json);
    for (const line of answers.lines) say(line);
    if (answers.bad) wrong('turning the tables would change more than it says');
    tables += answers.tables;

    await page.locator(`.list-row[data-note="${id}"]`).click();
    await page.waitForFunction((want) => document.querySelector('.note')?.editor?.getText().length >= want, Math.min(1, text.length)); // prettier-ignore
    await wait(500);
    // Find: how many, and how long one letter takes.
    await page.keyboard.press('Control+f');
    await page.evaluate(() => {
      window.took = [];
      window.timing ??= (window.addEventListener('keydown', () => {
        const t0 = performance.now();
        requestAnimationFrame(() => setTimeout(() => window.took.push(performance.now() - t0), 0));
      }, true), true); // prettier-ignore
    });
    for (const letter of ['t', 'h', 'e', 'Backspace', 'Backspace', 'Backspace', 'e']) {
      await page.keyboard.press(letter);
      await wait(200);
    }
    const slowest = Math.round(Math.max(...(await page.evaluate(() => window.took))));
    const counts = [];
    for (const sought of ['e', 'the', '?', 'answer', 'उ']) {
      const { found, counted } = look.findNumbers(json, sought);
      await page.locator('.find-bar input').first().fill(sought);
      await wait(150);
      const bar = (await page.locator('.find-count').textContent()).replace(/^.* of /, '').replace(/[,+]/g, '');
      const shown = bar === 'Not found' ? 0 : Number(bar);
      counts.push(shown);
      if (shown !== found || found !== Math.min(counted, 5000)) wrong(`the bar says ${shown}, ${counted} are there`);
    }
    say(`  found: "e" ${counts[0]}, "the" ${counts[1]}, "?" ${counts[2]}, "answer" ${counts[3]}, a Hindi letter ${counts[4]}; a typed letter ${slowest} ms at most`); // prettier-ignore
    await page.keyboard.press('Escape');
    // Reading: answers, folds.
    const answersHere = await boxes.count();
    if (answersHere) {
      if (await openBoxes.count()) wrong(`${await openBoxes.count()} hidden answers were open at once`);
      await page.keyboard.press('Control+Shift+A');
      await wait(100);
      const opened = await openBoxes.count();
      await page.keyboard.press('Control+Shift+A');
      await wait(100);
      say(`  all answers: ${opened} of ${answersHere} opened, ${await openBoxes.count()} left open`);
      if (opened !== answersHere || (await openBoxes.count())) wrong('not all answers followed the one press');
    }
    const headings = await heads.count();
    if (headings) {
      const t0 = Date.now();
      await option('Fold all headings');
      await wait(100);
      const hidden = await page.locator('.note > .is-folded-away').count();
      await option('Open all headings');
      await wait(100);
      say(`  headings at the top ${headings}: folding hid ${hidden} blocks, ${await page.locator('.note > .is-folded-away').count()} are still hidden after opening all; both ${Date.now() - t0} ms`); // prettier-ignore
    }
  }
  await wait(2500);
  if (all() !== before) wrong('reading changed a note or its versions');
  else say('reading, finding, opening and folding changed no note, no time and no version');

  // Writing: the tables turned in the real app, and taken back by one undo.
  let i = 0;
  for (const { id, doc } of notes) {
    i += 1;
    const { tables: here } = look.answerNumbers(JSON.parse(doc));
    if (!here) continue;
    doing = `turning the tables of note ${i}`;
    await page.locator(`.list-row[data-note="${id}"]`).click();
    await wait(600);
    const was = await boxes.count();
    if (!(await option(`Turn answer tables into hidden answers (${here})`))) {
      wrong(`note ${i}: the offer to turn ${here} is not there`);
      continue;
    }
    await wait(1200);
    const made = (await boxes.count()) - was;
    const saved = docOf(id) !== doc;
    await page.keyboard.press('Control+z');
    await wait(1200);
    const back = look.bare(JSON.parse(docOf(id))) === look.bare(JSON.parse(doc));
    say(`note ${i}: ${made} of ${here} tables turned in the app, saved ${saved ? 'yes' : 'no'}, one undo brought ${back ? 'exactly what was there' : 'SOMETHING ELSE'}`); // prettier-ignore
    if (made !== here || !saved || !back) bad += 1;
  }
  // A copy of the folder may come without its pictures. Each shows an empty place, and the window asks for it in vain.
  const gone = run.trouble.filter((line) => line.includes('Failed to load resource')).length;
  const missing = JSON.parse(ask(profile, "SELECT value FROM settings WHERE key = 'broughtIn'")[0].value).files.missing;
  say(
    `answer tables in all: ${tables}; pictures the report calls missing: ${missing}, asked for in vain ${gone} times; other errors in the window: ${run.trouble.length - gone}`,
  );
  if (run.trouble.length > gone || (gone && !missing)) bad += 1;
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
