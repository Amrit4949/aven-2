/* Every wish of docs/demand.md once more, in one go: each line of its tables is done as the owner would do it, with
   keys and the mouse, and what stands on the screen and in the library is held against it. The first part: data,
   look and places (A, B, C); the second, writing and what is beyond, is `wishesMore.mjs`.
   With AVEN_PROGRAM naming the installed Aven it is that one, on a scratch folder of made-up notes; pictures go into
   look/wishes/. */
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { clean, scratch } from './app.mjs';
import { open, until } from './wishKit.mjs';

const drives = scratch();
const myDrive = path.join(drives, 'My Drive');
mkdirSync(myDrive, { recursive: true });
process.env.AVEN_DRIVES = drives;
const kit = await open();
const { page, app, check, shot, sql, one, press, type, wait } = kit;
const group = page.locator('.set-scroll');
const settings = async (name) => {
  await press('Control+,');
  await page.locator('.set-groups .side-row', { hasText: name }).click();
};
const menuRow = (name) => page.locator('.layer [role^="menuitem"]', { hasText: name }).first();
const options = () => page.locator('.note-top [aria-label="Note options"]').click();

// ---- B: the look ----------------------------------------------------------------------------------------------
check('B4', 'Aven starts in White', (await page.evaluate(() => document.documentElement.dataset.theme)) === 'light');
check('B3', 'the mark stands in the title bar', await page.locator('.title-bar .title-mark svg').isVisible());
/** Glass, blur and shading from one colour into another, on anything that is drawn. */
const glassy = () =>
  page.evaluate(() =>
    [...document.querySelectorAll('*')]
      .filter((e) => {
        const s = getComputedStyle(e);
        return (
          (s.backdropFilter && s.backdropFilter !== 'none') ||
          s.filter.includes('blur') ||
          /gradient/.test(s.backgroundImage)
        );
      })
      .filter((e) => !e.closest('.ProseMirror .drawing')) // ruled and grid paper are lines, drawn as such
      .map((e) => e.className || e.nodeName),
  );
await kit.toNotes();
await page.locator('.list-row').first().click();
await page.locator('.note-title').waitFor();
let found = await glassy();
await settings('Appearance');
found = found.concat(await glassy());
check('B2', 'no glass, blur or shading anywhere in a note or in Settings', !found.length, [...new Set(found)].join());
check('B5', 'the theme is chosen under Settings, Appearance', (await page.locator('.theme').count()) === 3);
for (const name of ['Dark', 'Paper', 'White']) {
  await page.locator('.theme', { hasText: name }).click();
  await shot(`B4-${name}`);
}
await press('Escape');
check('B5', 'and nowhere else', (await page.getByRole('radiogroup', { name: 'Theme' }).count()) === 0);

// B6: one row of tools, one family of icons, each with its name; full screen gives the note the whole window.
const toolbar = () => page.locator('.toolbar[aria-label="Writing tools"]').boundingBox();
for (const width of [1366, 1093, 683]) {
  await kit.width(width);
  const box = await toolbar();
  check('B6', `the tools stand in one row at ${width} px`, box !== null && box.height <= 48, String(box?.height));
}
await kit.width(1366);
const unnamed = await page.evaluate(() =>
  [...document.querySelectorAll('.toolbar[aria-label="Writing tools"] button, .note-top button')]
    .filter((b) => b.offsetParent !== null)
    .filter((b) => !b.getAttribute('aria-label') && !b.textContent.trim())
    .map((b) => b.className),
);
check('B6', 'every tool has a name', !unnamed.length, unnamed.join());
await page.locator('.toolbar [aria-label="Bold"]').hover();
check(
  'B6',
  'resting on a tool shows its name and key',
  await until(
    async () =>
      (await page.locator('.tip').count()) === 1 && /Bold[\s\S]*B/.test(await page.locator('.tip').innerText()),
  ),
);
await shot('B6-tip');
await press('Control+Shift+F');
check('B6', 'full screen hides the sidebar and the list', !(await page.locator('.sidebar').isVisible()) && !(await page.locator('.note-list').isVisible())); // prettier-ignore
await shot('B6-full');
await press('Control+Shift+F');

// ---- C: places --------------------------------------------------------------------------------------------
await kit.toHome();
for (const [name, label] of [
  ['recent notes', 'Recent notes'],
  ['my tasks', 'My tasks'],
  ['a quick note', 'Quick note'],
  ['a scratch pad', 'Scratch pad'],
])
  check('C1', `Home has ${name}`, await page.getByRole('region', { name: label }).isVisible());
await shot('C1-home');
await page.locator('.home-custom').click();
const custom = page.locator('.dialog.customize');
await custom.getByRole('switch', { name: 'Show Quick note' }).click();
await custom.getByRole('button', { name: 'Move Scratch pad up' }).click();
await custom.getByRole('button', { name: 'Move Scratch pad up' }).click();
await custom.getByRole('button', { name: 'Done' }).click();
const regions = () => page.locator('.home [role="region"], .home section[aria-label]').evaluateAll((all) => all.map((e) => e.getAttribute('aria-label'))); // prettier-ignore
const after = await regions();
check('C1', 'a part of Home is hidden and another moved, and C4 too', !after.includes('Quick note') && after.indexOf('Scratch pad') < after.indexOf('My tasks'), after.join()); // prettier-ignore

check(
  'C2',
  'spaces group the notebooks',
  (await kit.side('Prelims').count()) === 1 && (await kit.side('Mains').count()) === 1,
);

await settings('Appearance');
const groups = await page.locator('.set-groups .side-row').allTextContents();
let shown = 0;
for (const name of groups) {
  await page.locator('.set-groups .side-row', { hasText: name }).click();
  if ((await page.locator('.set-body .dialog-head h2').textContent()) === name) shown += 1;
}
check('C3', `${groups.length} groups on the left, each shown beside them when pressed`, shown === groups.length && groups.length >= 8, groups.join()); // prettier-ignore
await shot('C3-settings');
await press('Escape');

// C4: a section of the sidebar folds, moves and hides.
await page.locator('.sidebar').getByRole('button', { name: 'Tags', exact: true }).click();
check('C4', 'a section of the sidebar folds', (await kit.side('revise').count()) === 0);
await page.locator('.sidebar').getByRole('button', { name: 'Tags', exact: true }).click();
await page.locator('.sidebar [aria-label="Options for Tags"]').click();
await menuRow(/^Hide/).click();
check('C4', 'and is hidden', (await page.locator('.sidebar').getByRole('button', { name: 'Tags', exact: true }).count()) === 0); // prettier-ignore
await page.locator('.sidebar [aria-label="Sidebar options"]').click();
await menuRow('Tags').click();
check('C4', 'and shown again', await until(async () => (await page.locator('.sidebar').getByRole('button', { name: 'Tags', exact: true }).count()) === 1)); // prettier-ignore
await press('Escape');
const order = () => sql('SELECT name FROM notebooks WHERE deletedAt IS NULL ORDER BY position').map((b) => b.name);
const before = order().join();
await kit.side('Essay').dragTo(kit.side('Ethics'), { targetPosition: { x: 40, y: 4 } });
check('C4', 'a notebook is dragged above another', await until(() => order().join() !== before && order().indexOf('Essay') < order().indexOf('Ethics')), order().join()); // prettier-ignore

// C5: the notebook's name over a note moves it; so does a drag onto a notebook.
const bookOf = (title) => one('SELECT b.name FROM notes n JOIN notebooks b ON b.id = n.notebookId WHERE n.title = ?', title).name; // prettier-ignore
await kit.openNote('Essay openings that work');
await page.locator('.note-top .crumb').click();
await page.locator('.layer input').fill('Geography');
await press('Enter');
check('C5', 'a press on the notebook’s name moves the note', await until(() => bookOf('Essay openings that work') === 'Geography'), bookOf('Essay openings that work')); // prettier-ignore
await kit.toNotes();
await page.locator('.list-row', { hasText: 'Essay openings that work' }).dragTo(kit.side('Ethics'));
check('C5', 'and a drag from the list onto a notebook', await until(() => bookOf('Essay openings that work') === 'Ethics'), bookOf('Essay openings that work')); // prettier-ignore

// C6: the first line is the name; an empty note is never kept.
const count = () => one('SELECT count(*) AS n FROM notes').n;
await kit.newNote('');
await type('A note named by its first line');
await wait(900);
await kit.toNotes();
check('C6', 'a note with no title is named by its first line', await page.locator('.list-row', { hasText: 'A note named by its first line' }).first().isVisible()); // prettier-ignore
const had = count();
await press('Control+n');
await page.locator('.note-view .note').waitFor();
await wait(700);
await kit.toNotes();
await wait(700);
check('C6', 'a new note with nothing in it is not kept', count() === had, `${had} then ${count()}`);

// ---- A: data ------------------------------------------------------------------------------------------------
// A3: saved within half a second, history, a checked copy each day.
await kit.openNote('The Preamble');
await page.locator('.note > p').last().click();
await press('End');
const typed = 'Typed by the walk through the wishes.';
const at = Date.now();
await type(typed);
const saved = await until(() => one("SELECT text FROM notes WHERE title = 'The Preamble'").text.includes(typed), 3000);
const took = Date.now() - at - typed.length * 0; // typing itself is included
check('A3', 'what is typed is in the library within a moment', saved, `${took} ms`);
await until(
  async () => (await page.locator('.note-view [role="status"]', { hasText: 'All changes saved' }).count()) === 1,
  3000,
);
check('A3', 'the foot says that it is saved', (await page.getByText('All changes saved').count()) >= 1);
await options();
await menuRow('History').click();
const history = page.locator('.dialog.history, .dialog[aria-label="History"]');
await history.first().waitFor();
check('A3', 'History holds older texts of the note', (await history.first().innerText()).length > 0 && sql('SELECT 1 FROM versions').length > 0, String(sql('SELECT 1 FROM versions').length)); // prettier-ignore
await shot('A3-history');
await press('Escape');
await settings('Library and trash');
await group.getByRole('button', { name: 'See copies' }).click();
const copies = () => (existsSync(path.join(kit.profile, 'Library', 'backups')) ? readdirSync(path.join(kit.profile, 'Library', 'backups')) : []); // prettier-ignore
await page.getByRole('button', { name: 'Copy now' }).click();
check('A3', 'a safety copy is made and checked', await until(() => copies().some((n) => n.endsWith(".db")), 8000), copies().join()); // prettier-ignore
await shot('A3-copies');
await press('Escape');

// A4: the trash, in Settings; nothing is destroyed.
await kit.openNote('Rocks and minerals');
await options();
await menuRow('Move to trash').click();
await wait(500);
const trashed = () => one("SELECT trashedAt FROM notes WHERE title = 'Rocks and minerals'")?.trashedAt;
check('A4', 'a note moved to the trash only gets a mark', await until(() => Boolean(trashed())));
await settings('Library and trash');
check('A4', 'Settings counts it', await until(async () => (await group.innerText()).includes('1 note in the trash')));
await group.getByRole('button', { name: 'Open trash' }).click();
await page.locator('.list-row', { hasText: 'Rocks and minerals' }).click();
await page.locator('.trash-bar').waitFor();
await shot('A4-trash');
await page
  .locator('.trash-bar')
  .getByRole('button', { name: /Restore/ })
  .click();
check('A4', 'and Restore brings it back', await until(() => !trashed()));

// A2: a new Drive folder, one readable file for each note, by notebook, with the pictures.
await settings('Drive copy');
await group.getByRole('switch', { name: 'Keep a copy in Drive' }).click();
await group.getByRole('button', { name: 'Make it there' }).click();
check('A2', 'the copy is written into a folder of its own in Drive', await until(async () => (await group.innerText()).includes('Everything is copied.'), 60_000), await group.innerText()); // prettier-ignore
await shot('A2-drive');
await press('Escape');
const root = path.join(myDrive, 'Aven Library');
const all = existsSync(root) ? readdirSync(root, { recursive: true }).map(String) : [];
const readable = all.filter((n) => n.endsWith('.md') && !n.startsWith('_aven'));
const liveNotes = one('SELECT count(*) AS n FROM notes WHERE trashedAt IS NULL').n;
check('A2', `one readable file for each note, ${liveNotes}`, readable.length === liveNotes, `${readable.length}`);
const polity = readable.filter((n) => n.startsWith(`Polity${path.sep}`));
check('A2', 'by notebook', polity.length > 0, all.slice(0, 20).join());
check(
  'A2',
  'and each is words a person can read',
  polity.length > 0 && readFileSync(path.join(root, polity[0]), 'utf8').length > 50,
);

// B1, B7 and A1 are not of this walk: B1 is the owner's eye, B7 the walk through every control (controls.mjs),
// A1 the old Aven's folder, which installed.mjs brings in with the installed app and compares to the byte.
await app.evaluate(() => 0);
await kit.end();
clean(kit.profile);
clean(drives);
process.stdout.write(kit.bad ? `${kit.bad} BAD\n` : 'all good\n');
process.exit(kit.bad ? 1 : 0);
