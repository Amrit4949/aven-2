/* npm run test:app: getting notes out as the owner meets it: from a note's ⋯, a notebook's menu and Settings, into a
   folder of the system's dialog, stood in for here. "Everything" is brought back into a new Aven by "Bring back" and
   is the same, every word and every file. Nothing is written over, nothing in the library changes, and no address
   is asked. All of it is made up. */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { clean, fill, scratch, startApp, until } from './app.mjs';
import { compareBack, everything, filesIn, print, wrongIn } from './driveKit.mjs';
import { ask } from './library.mjs';
import { letters } from './pdfKit.mjs';
import { call, chooseFolder, everyKind, file, p, picture } from './printKit.mjs';

let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};
const dir = scratch();
const first = path.join(dir, 'first');
const second = path.join(dir, 'second');
const [one, notebook, all] = ['one', 'notebook', 'all'].map((n) => path.join(dir, n));
[one, notebook, all].forEach((f) => mkdirSync(f));
const net = [path.join(dir, 'net1.json'), path.join(dir, 'net2.json')];
fill(first);
const trouble = [];
let app;
let page;
const start = async (profile, log) => {
  const run = await startApp(profile, { args: [`--log-net-log=${log}`] });
  ({ app, page } = run);
  trouble.push(run.trouble);
};
await start(first, net[0]);

// ---- a note with every kind of thing, and one in the trash --------------------------------------------
const ids = {
  map: await picture(page, 600, 400, 'Made-up map.png'),
  tall: await picture(page, 200, 800, 'tall.png'),
  sound: await file(page, 'Lecture.webm', 'made-up sound'),
  paper: await file(page, 'Syllabus outline.pdf', 'made-up paper'),
};
const other = await call(page, 'createNote', { title: 'Panchayati raj', doc: { type: 'doc', content: [p('x')] } });
ids.other = other.id;
const doc = everyKind(ids);
const note = await call(page, 'createNote', { title: 'Everything: सब कुछ', doc });
await call(page, 'saveComment', note.id, { id: 'c-print', quote: 'and a comment', text: 'Ask the teacher.' });
const gone = await call(page, 'createNote', { title: 'In the trash', doc: { type: 'doc', content: [p('thrown')] } });
await call(page, 'trash', [gone.id]);
// A big cut keeps the text before it: an older text that only the copy of the whole library holds.
const cut = await call(page, 'createNote', {
  title: 'Rewritten',
  doc: { type: 'doc', content: [p('a long first text '.repeat(40))] },
});
await call(page, 'saveNote', cut.id, { doc: { type: 'doc', content: [p('short')] } }, cut.rev);
await page.reload();
await page.waitForSelector('.window');
// The made-up SVG pictures of the fixtures are never read; those made here are PNG.
const unread = () => ask(first, "SELECT count(*) AS n FROM files WHERE mime = 'image/png' AND readAt IS NULL")[0].n;
await until(() => unread() === 0, 90_000);
await page.waitForTimeout(800);

const toast = () => page.locator('.toast').innerText().catch(() => ''); // prettier-ignore
const told = (words, ms = 30_000) => until(async () => (await toast()).includes(words), ms);
const open = async (title) => {
  await page.keyboard.press('Control+k');
  await page.locator('.palette input').fill(title);
  await page.locator('.palette-row', { hasText: title }).first().click();
  await until(async () => (await page.locator('.note-title').inputValue()) === title);
  await page.waitForTimeout(400);
  await page.keyboard.press('Escape');
};
const settings = async (group) => {
  await page.keyboard.press('Control+,');
  await page.locator('.set-groups .side-row', { hasText: group }).click();
};
const before = () => everything(first);

// ---- one note, from its ⋯ -----------------------------------------------------------------------------
await open('Everything: सब कुछ');
const was = before();
await chooseFolder(app, one);
await page.getByRole('button', { name: 'Note options' }).click();
await page.getByRole('menuitem', { name: 'Export as Markdown' }).click();
check('a note exports from its ⋯, and it is said where', await told('Exported 1 note to “Everything सब कुछ.md”'), await toast()); // prettier-ignore
const md = readFileSync(path.join(one, 'Everything सब कुछ.md'), 'utf8');
const words = [
  'राष्ट्रपति',
  'ट्रस्ट',
  'Row 70 कक्ष',
  'zorblat',
  'frimble',
  'Caption of the made map',
  'The very last words',
];
check('with its words, the hidden answers too', words.every((w) => letters(md).includes(letters(w))), words.filter((w) => !letters(md).includes(letters(w))).join()); // prettier-ignore
const beside = readdirSync(path.join(one, 'Everything सब कुछ files')).sort();
check('and its pictures, recording and file beside it', beside.join() === ['Lecture.webm', 'Made-up map.png', 'Syllabus outline.pdf', 'Everything सब कुछ drawing 1.svg', 'tall.png'].sort().join(), beside.join()); // prettier-ignore
check('the export changes nothing in the library', before() === was);
const bytes = print(one);
await chooseFolder(app, one);
await page.getByRole('button', { name: 'Note options' }).click();
await page.getByRole('menuitem', { name: 'Export as Markdown' }).click();
check('a second time beside the first, as “ (2)”', await told('(2).md'), await toast());
check('and the first is as it was', print(one) !== bytes && readFileSync(path.join(one, 'Everything सब कुछ.md'), 'utf8') === md); // prettier-ignore

// ---- a notebook, from its menu -------------------------------------------------------------------------
const [polity] = ask(first, "SELECT id FROM notebooks WHERE name = 'Polity'");
const inBook = ask(first, 'SELECT id FROM notes WHERE notebookId = ? AND trashedAt IS NULL', polity.id).length;
await chooseFolder(app, notebook);
await page.locator('.side-row', { has: page.locator('.side-label', { hasText: /^Polity$/ }) }).click({ button: 'right' }); // prettier-ignore
await page.getByRole('menuitem', { name: 'Export as Markdown' }).click();
check('a notebook exports from its menu', await told(`${inBook} notes to “Polity”`), await toast());
check('one file a note, in a folder of its name', filesIn(path.join(notebook, 'Polity')).filter((f) => f.endsWith('.md')).length === inBook); // prettier-ignore

// ---- all notes as Markdown, and everything, from Settings ---------------------------------------------
const live = ask(first, 'SELECT title, text FROM notes WHERE trashedAt IS NULL');
await chooseFolder(app, all);
await settings('Import and export');
await page.getByRole('button', { name: 'Export Markdown' }).click();
check('all notes go out from Settings', await told(`${live.length} notes to “Notes from Aven`), await toast());
const made = readdirSync(all)[0];
const texts = filesIn(path.join(all, made)).filter((f) => f.endsWith('.md')).map((f) => letters(readFileSync(path.join(all, made, f), 'utf8'))); // prettier-ignore
const holds = (got, want) => {
  let k = 0;
  for (const c of got) if (c === want[k]) k += 1;
  return k >= want.length;
};
check('one file for each note that is not in the trash', texts.length === live.length, `${texts.length} of ${live.length}`); // prettier-ignore
check('every letter of every note is in them', live.every((n) => texts.some((x) => holds(x, letters(`${n.title}${n.text}`))))); // prettier-ignore
await page.waitForTimeout(300);
await chooseFolder(app, all);
await page.getByRole('button', { name: 'Export everything' }).click();
check('“Everything” goes out from Settings', await told('to “Everything from Aven', 90_000), await toast());
const whole = readdirSync(all).find((n) => n.startsWith('Everything from Aven'));
check('into a folder of its own, finished', Boolean(whole) && !whole.includes('not finished'), readdirSync(all).join());
check('the library is as it was after all exports', before() === was);
const kept = print(path.join(all, whole));

// ---- where nothing is written -------------------------------------------------------------------------
const old = path.join(dir, 'My Drive', 'Aven Notes');
mkdirSync(path.join(old, 'notes'), { recursive: true });
writeFileSync(path.join(old, 'notes', 'Preamble--1a2b3c4d.md'), 'old words');
const oldBytes = print(old);
for (const [folder, words_] of [
  [old, 'old Aven'],
  [path.join(all, whole), 'copy of your notes'],
]) {
  await chooseFolder(app, folder);
  await page.getByRole('button', { name: 'Export everything' }).click();
  check(`nothing is written where it may not be, and why is said (${words_})`, await told(words_), await toast());
}
check('the old folder is the same to the byte', print(old) === oldBytes);
check('and so is the earlier export', print(path.join(all, whole)) === kept);
await app.close();

// ---- and back into a new Aven --------------------------------------------------------------------------
await start(second, net[1]);
await chooseFolder(app, path.join(all, whole));
await settings('Drive copy');
await page.locator('.set-scroll').getByRole('button', { name: 'Bring back', exact: true }).click();
const dialog = page.locator('.dialog.bring');
const says = (words_, ms = 30_000) =>
  until(async () => (await dialog.count()) > 0 && (await dialog.innerText()).includes(words_), ms);
check('“Bring back” looks into the folder', await says('This Aven is new and empty'), await dialog.innerText());
await dialog.getByRole('button', { name: 'Bring back', exact: true }).click();
check('it comes back', await says('Your notes are back', 90_000), await dialog.innerText());
const report = await dialog.innerText();
check('every word checked', /(\d+) of \1 notes, every word checked/.test(report), report);
const numbers = compareBack(first, second, { history: true });
check(`there and back: ${numbers.notes} notes, ${numbers.files} files, ${numbers['older texts']} older texts are the same`, numbers['older texts'] > 0 && wrongIn(numbers).length === 0, wrongIn(numbers).join('; ')); // prettier-ignore
check('the export was only read', print(path.join(all, whole)) === kept);
await app.close();

check('no errors in the window', trouble.flat().length === 0, trouble.flat().join('\n'));
const asked = net.flatMap((log) => (existsSync(log) ? [...readFileSync(log, 'utf8').matchAll(/"url":"((?:https?|wss?):[^"]+)"/g)].map((m) => m[1]) : [])); // prettier-ignore
check('no address was asked for', asked.length === 0, asked.join(' '));
clean(dir);
process.exit(bad ? 1 : 0);
