/* npm run test:app: looking is not writing. Notes of every kind, as the version before kept them (their blocks have no
   ids yet) and with all that phase 15 brought, are opened, scrolled, folded, found in, searched, played, printed,
   exported, copied to Drive and left again. Every row of every note, version, file, comment and task is then the same to
   the byte. All of it is made up. */
import { mkdirSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { clean, fill, scratch, startApp, until } from './app.mjs';
import { rows, switchOn, waiting } from './driveKit.mjs';
import { content, differs } from './library.mjs';
import { noPrinter, saveAs, call, chooseFolder, everyKind, file, p, picture } from './printKit.mjs';

let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};
const dir = scratch();
const profile = path.join(dir, 'aven');
const [drive, out] = ['My Drive', 'out'].map((n) => path.join(dir, n));
[drive, out].forEach((f) => mkdirSync(f));
fill(profile);

// ---- the notes ----------------------------------------------------------------------------------------------------
const first = await startApp(profile);
const ids = {
  map: await picture(first.page, 600, 400, 'Made-up map.png'),
  tall: await picture(first.page, 200, 800, 'tall.png'),
  sound: await file(first.page, 'Lecture.webm', 'made-up sound'),
  paper: await file(first.page, 'Syllabus outline.pdf', 'made-up paper'),
};
const film = await file(first.page, 'Talk.mp4', 'made-up film');
const other = await call(first.page, 'createNote', {
  title: 'Panchayati raj',
  doc: { type: 'doc', content: [p('x')] },
});
ids.other = other.id;
const every = await call(first.page, 'createNote', { title: 'Of before', doc: everyKind(ids) });
await call(first.page, 'saveComment', every.id, { id: 'c-print', quote: 'and a comment', text: 'Ask the teacher.' });
const t = (text, ...marks) => ({ type: 'text', text, ...(marks.length ? { marks } : {}) });
const h = (level, text) => ({ type: 'heading', attrs: { level }, content: [t(text)] });
const penned = { type: 'ink', attrs: { id: 'i1', color: 'red', strokes: [] } };
const cell = (attrs, ...content) => ({ type: 'tableCell', attrs, content: [p(...content)] });
const lines = (name) => Array.from({ length: 25 }, (_, i) => p(`${name} ${i + 1}: rain feeds the rivers.`));
await call(first.page, 'createNote', {
  title: 'With all that is new',
  page: { size: 17, spacing: 4, room: 'more' },
  doc: {
    type: 'doc',
    content: [
      { type: 'contents', attrs: { look: 'folds', depth: 3, fill: 'yellow', ink: 'red' } },
      h(1, 'Rivers'),
      ...lines('River'),
      h(2, 'Delta'),
      {
        type: 'table',
        attrs: { wide: true, width: 240 },
        content: [
          {
            type: 'tableRow',
            content: [
              cell({ fill: 'green', colwidth: [600] }, t('marked', penned)),
              cell({ colwidth: [900] }, 'far off'),
            ],
          },
        ],
      },
      h(2, 'Delta'),
      p({ type: 'video', attrs: { id: film, name: 'Talk.mp4', width: 60 } }),
      // An old file chip of a video stays one.
      p({ type: 'attachment', attrs: { id: film, name: 'Talk.mp4' } }),
      ...lines('Sea'),
    ],
  },
});
// The words in the made-up pictures are read by themselves, which the library notes beside each.
await until(() => content(profile).length > 0);
await first.page.waitForTimeout(500);
await first.app.close();

const { app, page, trouble } = await startApp(profile, { size: [1360, 860] });
await until(async () => {
  const before = rows(profile);
  await page.waitForTimeout(2500);
  return before === rows(profile);
}, 60_000);
const was = { all: content(profile), rows: rows(profile) };
const same = (after) =>
  check(`${after}: every row as it was`, rows(profile) === was.rows, differs(was.all, content(profile)).slice(0, 300));
const open = async (title) => {
  await page.keyboard.press('Control+k');
  await page.locator('.palette input').fill(title);
  await page.locator('.palette-row', { hasText: title }).first().click();
  await until(async () => (await page.locator('.note-title').inputValue()) === title);
  await page.waitForTimeout(350);
};

// ---- opened, scrolled and read ----------------------------------------------------------------------------------
await page.locator('.side-row', { hasText: /^Notes/ }).first().click(); // prettier-ignore
const list = await page.locator('.list-row').count();
for (let i = 0; i < Math.min(list, 12); i += 1) {
  await page.locator('.list-row').nth(i).click();
  await page.waitForTimeout(250);
  await page.evaluate(() => document.querySelector('.note-scroll').scrollTo(0, 1e6));
  await page.waitForTimeout(100);
}
same(`${Math.min(list, 12)} notes opened and scrolled to their ends`);

for (const title of ['Of before', 'With all that is new']) {
  await open(title);
  await page.locator('.note h1').first().hover();
  await page.keyboard.press('Control+f');
  await page.keyboard.type('the');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Escape');
  await page.locator('.note td').last().click();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+c');
}
await page.locator('.contents-fold').first().click();
await page.locator('.contents-go', { hasText: 'Delta' }).last().click();
await page.waitForTimeout(700);
await page.evaluate(() => (document.querySelector('.table-box.wide > .table-frame').scrollLeft = 400));
await page.locator('.note h2').first().click(); // the whole note is not chosen any more
await page.locator('.note h2').first().click({ button: 'right' });
await page.locator('.menu-label', { hasText: 'Copy link to this heading' }).click();
await page.locator('.note h1').first().hover();
await page.locator('.note h1 .fold-arrow, .fold-arrow').first().click().catch(() => undefined); // prettier-ignore
await page.waitForTimeout(900);
await page.locator('.side-row', { hasText: 'Home' }).click();
await page.waitForTimeout(900);
same('found in, folded, pressed, copied, a link taken');

// ---- printed ------------------------------------------------------------------------------------------------------
await noPrinter(app);
for (const title of ['Of before', 'With all that is new']) {
  await open(title);
  await saveAs(app, path.join(out, `${title}.pdf`));
  await page.keyboard.press('Control+p');
  const save = page.getByRole('button', { name: /Save as PDF/ });
  await save.click({ timeout: 20_000 });
  await until(() => readdirSync(out).includes(`${title}.pdf`), 30_000);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
}
check('(both were printed)', readdirSync(out).length === 2, readdirSync(out).join(' '));
same('printed');

// ---- exported -----------------------------------------------------------------------------------------------------
const folder = path.join(out, 'exported');
mkdirSync(folder);
await chooseFolder(app, folder);
const toast = () => page.locator('.toast').innerText().catch(() => ''); // prettier-ignore
for (const button of ['Export Markdown', 'Export everything']) {
  await page.keyboard.press('Control+,');
  await page.locator('.set-groups .side-row', { hasText: 'Import and export' }).click();
  await page.getByRole('button', { name: button }).click();
  check(`(${button})`, await until(async () => (await toast()).includes('Exported'), 60_000), await toast());
  await page.locator('.toast [aria-label="Close"]').click().catch(() => undefined); // prettier-ignore
  await page.keyboard.press('Escape');
}
same('exported as Markdown, and everything');
const other_ = trouble.filter((line) => !line.includes('Failed to load resource'));
check('no error in the window', other_.length === 0, other_.join(' | ').slice(0, 500));
await app.close();

// ---- copied to Drive ------------------------------------------------------------------------------------------------
switchOn(profile, drive);
const last = await startApp(profile);
check('(the Drive copy is written)', await until(() => waiting(profile) === 0, 60_000), String(waiting(profile)));
await last.app.close();
const kept = content(profile).filter((row) => !row.startsWith('{"key"'));
check('copied to Drive: every note as it was', rows(profile) === was.rows, differs(was.all, kept).slice(0, 300));
clean(dir);
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
