/* npm run test:app: every fixture goes out as Markdown and comes back with every word. The made-up study notes and a
   note with every kind of thing are exported from Settings, brought into a new library through "Bring in a folder",
   and each note's words, in their order, are looked for in the note that came. All of it is made up. */
import { mkdirSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { clean, fill, scratch, startApp, until } from './app.mjs';
import { ask } from './library.mjs';
import { letters, wordsOf } from './pdfKit.mjs';
import { call, chooseFolder, everyKind, file, p, picture, printed } from './printKit.mjs';

let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};
const dir = scratch();
const first = path.join(dir, 'first');
const second = path.join(dir, 'second');
const out = path.join(dir, 'out');
mkdirSync(out);
fill(first);

const settings = async (page) => {
  await page.keyboard.press('Control+,');
  await page.locator('.set-groups .side-row', { hasText: 'Import and export' }).click();
};

// ---- out ---------------------------------------------------------------------------------------------------
const one = await startApp(first);
const ids = {
  map: await picture(one.page, 600, 400, 'Made-up map.png'),
  tall: await picture(one.page, 200, 800, 'tall.png'),
  sound: await file(one.page, 'Lecture.webm', 'made-up sound'),
  paper: await file(one.page, 'Syllabus outline.pdf', 'made-up paper'),
};
const other = await call(one.page, 'createNote', { title: 'Panchayati raj', doc: { type: 'doc', content: [p('x')] } });
ids.other = other.id;
const made = await call(one.page, 'createNote', { title: 'Everything: सब कुछ', doc: everyKind(ids), tags: ['made/up'] });
await call(one.page, 'saveComment', made.id, { id: 'c-print', quote: 'and a comment', text: 'Ask the teacher.' });
await one.page.reload();
await one.page.waitForSelector('.window');
await chooseFolder(one.app, out);
await settings(one.page);
await one.page.getByRole('button', { name: 'Export Markdown' }).click();
const said = () => one.page.locator('.toast').innerText().catch(() => ''); // prettier-ignore
await until(async () => (await said()).includes('Exported'), 60_000);
const folder = path.join(out, readdirSync(out)[0]);
const originals = ask(first, 'SELECT id, title, doc FROM notes WHERE trashedAt IS NULL');
const names = Object.fromEntries(originals.map((n) => [n.id, n.title]));
check('no error in the window while going out', one.trouble.length === 0, one.trouble.join(' | '));
await one.app.close();

// ---- and back ----------------------------------------------------------------------------------------------
const two = await startApp(second);
await chooseFolder(two.app, folder);
await settings(two.page);
await two.page.getByRole('button', { name: 'Bring in a folder' }).click();
const dialog = two.page.locator('.dialog.bring');
await dialog.getByRole('button', { name: 'Bring in', exact: true }).click({ timeout: 90_000 });
await dialog.getByRole('button', { name: 'Done' }).waitFor({ timeout: 120_000 });
const report = await dialog.innerText();
check('nothing is named as worth a look', !report.includes('Worth a look'), report);
check('no error in the window while coming back', two.trouble.length === 0, two.trouble.join(' | '));
await two.app.close();

const back = ask(second, "SELECT title, doc, notebookId FROM notes WHERE source LIKE '%file:%'");
check(`as many notes came back as went out (${originals.length})`, back.length === originals.length, `${back.length}`);
const books = Object.fromEntries(ask(second, 'SELECT id, name FROM notebooks').map((b) => [b.id, b.name]));
const bookOf = Object.fromEntries(
  ask(first, 'SELECT n.title, b.name FROM notes n JOIN notebooks b ON b.id = n.notebookId').map((r) => [r.title, r.name]), // prettier-ignore
);
let words = 0;
const lostIn = [];
const moved = [];
for (const note of originals) {
  // A note with no title goes out under its first line, which is then its title.
  const first = note.title || printed(JSON.parse(note.doc), 'shown', names)[0];
  const came = back.find((b) => b.title === note.title || (!note.title && letters(b.title).startsWith(first)));
  if (!came) {
    lostIn.push(`${note.title}: did not come`);
    continue;
  }
  if (books[came.notebookId] !== bookOf[note.title] && note.title)
    moved.push(`${note.title}: ${books[came.notebookId]}`);
  const want = [...wordsOf(note.title), ...printed(JSON.parse(note.doc), 'shown', names)];
  const got = letters([came.title, ...printed(JSON.parse(came.doc), 'shown', names)].join(' '));
  let at = 0;
  const lost = want.filter((word) => {
    const found = got.indexOf(word, at);
    if (found >= 0) at = found + word.length;
    return found < 0;
  });
  words += want.length;
  if (lost.length) lostIn.push(`${note.title}: ${lost.slice(0, 8).join(' ')}`);
}
check(`every word came back, in its order (${words} words)`, !lostIn.length, lostIn.join(' | '));
check('each note is in a notebook of the same name', !moved.length, moved.join(' | '));
const all = back.find((b) => b.title === 'Everything: सब कुछ');
const doc = all ? all.doc : '';
check('its hidden answers, table, pictures, to-do and code came back as such', ['"details"', '"table"', '"picture"', '"taskItem"', '"codeBlock"', '"recording"', '"attachment"', '"noteLink"'].every((k) => doc.includes(k)), doc.slice(0, 2000)); // prettier-ignore
check('and its tag', ask(second, "SELECT count(*) AS n FROM note_tags WHERE tag = 'made/up'")[0].n === 1);
if (!process.env.KEEP) clean(dir);
else process.stdout.write(`${dir}\n`);
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
