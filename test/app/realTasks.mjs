/* Runs only when REAL_NOTES names a folder shaped like the old Aven's copy in Drive, like `realPaste.mjs`. It brings
   a copy of it into a scratch library, counts the to-dos and the old tasks that came, times Home and the Tasks page,
   opens every note so that it counts as recent, and ticks one to-do and takes it back where there is one. No note
   may be changed by any of it. It prints numbers and fixed words only: no title, no word, no id, no path, not even
   when something goes wrong. It fetches nothing from the web. The folder itself is only read. */
import { cpSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { tsImport } from 'tsx/esm/api';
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
const wrong = (what) => {
  bad += 1;
  say(`  BAD: ${what}`);
};
try {
  const { day, time, text } = await tsImport('../../src/main/old/types.ts', import.meta.url);
  const { readFacts } = await tsImport('../../src/shared/doc/read.ts', import.meta.url);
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

  doing = 'counting';
  const wait = (ms) => page.waitForTimeout(ms);
  const notes = ask(profile, 'SELECT id, doc FROM notes WHERE trashedAt IS NULL');
  const todos = notes.map((n) => readFacts(JSON.parse(n.doc)).todos);
  const open = todos.flat().filter((t) => !t.done && t.text.trim()).length;
  const withOpen = todos.filter((all) => all.some((t) => !t.done && t.text.trim())).length;
  say(`notes ${notes.length}; to-dos in them ${todos.flat().length}, open ${open}, in ${withOpen} notes`);
  const records = ask(profile, "SELECT record, newId FROM legacy WHERE kind = 'task'");
  const rows = new Map(ask(profile, 'SELECT id, text, dueOn, doneAt FROM tasks').map((t) => [t.id, t]));
  const came = records.filter((r) => r.newId);
  const whole = came.filter((r) => {
    const was = JSON.parse(r.record);
    const now = rows.get(r.newId);
    return now && now.text === text(was.text) && now.dueOn === day(was.dueDate) && (now.doneAt !== null) === !!was.done;
  });
  const done = came.filter((r) => JSON.parse(r.record).done).length;
  const dated = came.filter((r) => time(JSON.parse(r.record).dueDate) !== null).length;
  say(`old tasks ${records.length}, of which ${came.length} came (${done} done, ${dated} with a day)`);
  say(`of those, ${whole.length} have their text, day and done state`);
  if (whole.length !== came.length) wrong('an old task did not come whole');

  const kept = () =>
    JSON.stringify([
      ask(profile, 'SELECT id, title, doc, page, rev, createdAt, updatedAt, trashedAt FROM notes ORDER BY id'),
      ask(profile, 'SELECT noteId, at FROM versions ORDER BY noteId, at'),
    ]);
  const before = kept();
  doing = 'timing Home and Tasks';
  const want = Math.min(200, withOpen);
  /** From the press on a row of the sidebar until the page stands there, in ms. */
  const opening = (name, there, count) =>
    page.evaluate(
      ([name, there, count]) =>
        new Promise((done) => {
          const row = [...document.querySelectorAll('.side-row')].find((r) => r.textContent.startsWith(name));
          const began = performance.now();
          row.click();
          const look = () =>
            document.querySelector(there) && document.querySelectorAll('.note-todos').length >= count
              ? requestAnimationFrame(() => done(Math.round(performance.now() - began)))
              : setTimeout(look, 1);
          look();
        }),
      [name, there, count],
    );
  const tasksFirst = await opening('Tasks', '.tasks-page', want);
  await wait(600);
  const homeFirst = await opening('Home', '.widgets', 0);
  await wait(600);
  const tasksAgain = await opening('Tasks', '.tasks-page', want);
  await wait(600);
  say(`Tasks ${tasksFirst} ms, then ${tasksAgain} ms; Home ${homeFirst} ms`);
  const listed = await page.evaluate(() => window.aven.call('noteTodos', []));
  const items = listed.reduce((sum, n) => sum + n.items.length, 0);
  say(`listed ${items} open to-dos in ${listed.length} notes`);
  if (withOpen <= 200 && items !== open) wrong('not every open to-do is listed');

  doing = 'opening the notes';
  await opening('Notes', '.note-list', 0);
  await page.locator('.list-row').first().waitFor();
  const inList = await page.locator('.list-row').count();
  for (let i = 0; i < Math.min(inList, 30); i += 1) {
    await page.locator('.list-row').nth(i).click();
    await wait(900);
  }
  await opening('Home', '.widgets', 0);
  await wait(800);
  say(`opened ${Math.min(inList, 30)} notes; Home shows ${await page.locator('.note-card').count()} of them`);
  if (kept() !== before) wrong('reading and opening changed a note');
  else say('no note, time, revision or version was changed by reading and opening');

  if (open) {
    doing = 'ticking a to-do';
    await opening('Tasks', '.tasks-page', want);
    const docs = () => new Map(ask(profile, 'SELECT id, doc FROM notes').map((n) => [n.id, n.doc]));
    const was = docs();
    const changed = () => [...docs()].filter(([id, doc]) => was.get(id) !== doc);
    await page.locator('.note-todos .tick').first().click();
    await until(() => changed().length > 0);
    const after = changed();
    // One "false" has become "true", and every other letter is as it was.
    const one =
      after.length === 1 &&
      after[0][1].length === was.get(after[0][0]).length - 1 &&
      after[0][1].split('"checked":true').length === was.get(after[0][0]).split('"checked":true').length + 1;
    say(`ticking one to-do changed ${after.length} note(s)`);
    if (!one) wrong('the tick changed more than the tick');
    await page.keyboard.press('Control+z');
    if (await until(() => changed().length === 0)) say('and Ctrl+Z put every letter back');
    else wrong('Ctrl+Z did not put the note back');
  } else say('there is no open to-do to tick');
  say(`errors in the window: ${run.trouble.filter((line) => !line.includes('Failed to load resource')).length}`);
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
