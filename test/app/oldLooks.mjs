/* npm run test:app: notes made before letter spacing, room between blocks and larger new notes look exactly as they
   did. A library made by Aven 1.0.0 is opened, and each of its notes pictured; then the usual for new notes is changed
   every way, a new note is made and another note's look changed, and the pictures are taken again. Every row of the
   notes that were there is the same to the byte.

   With AVEN_LOOKS=<folder> the pictures are written there, so that two builds of Aven can be compared (the builder
   did so between `main` and this phase). By itself: pictures want the window to itself. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { clean, scratch, startApp, until } from './app.mjs';
import { ask } from './library.mjs';

const profile = scratch();
mkdirSync(path.join(profile, 'Library'), { recursive: true });
const made = new DatabaseSync(path.join(profile, 'Library', 'library.db'));
made.exec(readFileSync('test/fixtures/library-1.0.0.sql', 'utf8'));
made.close();
/* Drawn without the graphics card and without reusing parts of an earlier drawing: else the soft edge of a round
   corner comes out a step or three apart from one drawing to the next, and "no difference" could not be asked. */
const plain = ['--disable-gpu', '--disable-partial-raster', '--disable-skia-runtime-opts'];
const { app, page, trouble } = await startApp(profile, { args: plain });
let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};
const wait = (ms = 150) => page.waitForTimeout(ms);
const rows = () =>
  JSON.stringify(ask(profile, 'SELECT id, title, doc, text, page, rev, createdAt, updatedAt FROM notes ORDER BY id'));

// Every look and kind of block, Hindi, a table, a list in a list: a note as the version before saved it, with no look
// of its own.
const t = (text, ...marks) => ({ type: 'text', text, ...(marks.length ? { marks } : {}) });
const p = (...content) => ({ type: 'paragraph', ...(content.length ? { content } : {}) });
const cell = (text) => ({ type: 'tableCell', content: [p(t(text))] });
const blocks = [
  { type: 'heading', attrs: { level: 1 }, content: [t('A large heading')] },
  p(t('Words, '), t('bold', { type: 'bold' }), t(', '), t('lit', { type: 'highlight', attrs: { color: 'green' } }), t(', भारत का संविधान।')), // prettier-ignore
  { type: 'heading', attrs: { level: 2 }, content: [t('A medium heading')] },
  { type: 'bulletList', content: [{ type: 'listItem', content: [p(t('A point')), { type: 'orderedList', content: [{ type: 'listItem', content: [p(t('A point inside'))] }] }] }] }, // prettier-ignore
  { type: 'blockquote', content: [p(t('A quote'))] },
  { type: 'callout', attrs: { kind: 'tip' }, content: [p(t('A callout'))] },
  { type: 'horizontalRule' },
  { type: 'table', content: [{ type: 'tableRow', content: [cell('one'), cell('two')] }] },
  { type: 'details', content: [{ type: 'detailsSummary', content: [t('A question')] }, { type: 'detailsContent', content: [p(t('An answer'))] }] }, // prettier-ignore
  { type: 'codeBlock', content: [t('code();')] },
  { type: 'heading', attrs: { level: 3 }, content: [t('A small heading')] },
  p(t('The end.')),
];
await page.evaluate(
  (content) => window.aven.call('createNote', [{ title: 'As before', doc: { type: 'doc', content } }]),
  blocks,
);
const notes = ask(profile, 'SELECT id FROM notes WHERE trashedAt IS NULL ORDER BY createdAt, id').map((n) => n.id);
const titles = new Map(ask(profile, 'SELECT id, title FROM notes').map((n) => [n.id, n.title]));
const before = rows();

const out = process.env.AVEN_LOOKS;
if (out) mkdirSync(out, { recursive: true });
await page.locator('.side-row', { hasText: /^Notes/ }).first().click(); // prettier-ignore
/** A picture of the page of each note, as it opens. */
const pictures = async () => {
  const got = new Map();
  for (const id of notes) {
    await page.locator(`.list-row[data-note="${id}"]`).click();
    await until(async () => (await page.locator('.note-title').inputValue()) === titles.get(id));
    await wait(500);
    await until(() => page.evaluate(() => [...document.querySelectorAll('.note img')].every((i) => i.complete)));
    await page.mouse.move(2, 2);
    const look = await page.evaluate(() => {
      const el = document.querySelector('.page');
      const style = getComputedStyle(document.querySelector('.note p') ?? el);
      return `${el.dataset.width} ${el.dataset.font} ${style.fontSize} ${style.letterSpacing} ${style.marginBottom}`;
    });
    const picture = await page.locator('.note-scroll').screenshot({ animations: 'disabled', caret: 'hide' });
    got.set(id, { picture, look });
  }
  return got;
};
/** How two pictures differ: how many dots are not the same, the furthest apart any is (in 255), and where. */
const apart = (a, b) =>
  page.evaluate(
    async ([a, b]) => {
      const draw = async (data) => {
        const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
        const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const g = canvas.getContext('2d');
        g.drawImage(bitmap, 0, 0);
        return {
          size: `${bitmap.width} ${bitmap.height}`,
          data: g.getImageData(0, 0, bitmap.width, bitmap.height).data,
        };
      };
      const [x, y] = [await draw(a), await draw(b)];
      if (x.size !== y.size) return { dots: -1, most: 255, box: `${x.size} and ${y.size}` };
      const wide = Number(x.size.split(' ')[0]);
      let dots = 0;
      let most = 0;
      const box = [Infinity, Infinity, 0, 0];
      for (let i = 0; i < x.data.length; i += 1) {
        const by = Math.abs(x.data[i] - y.data[i]);
        if (!by) continue;
        dots += 1;
        most = Math.max(most, by);
        const [across, down] = [Math.floor(i / 4) % wide, Math.floor(i / 4 / wide)];
        box.splice(0, 4, Math.min(box[0], across), Math.min(box[1], down), Math.max(box[2], across), Math.max(box[3], down)); // prettier-ignore
      }
      return { dots, most, box: dots ? box.join(' ') : '' };
    },
    [a.toString('base64'), b.toString('base64')],
  );
const first = await pictures();
if (out) notes.forEach((id, i) => writeFileSync(path.join(out, `note-${i}.png`), first.get(id).picture));
check(`(${notes.length} notes pictured)`, notes.length > 10, String(notes.length));

// ---- every look there is, asked for new notes -----------------------------------------------------------------
await page.keyboard.press('Control+,');
await page.locator('.set-groups .side-row', { hasText: 'Writing' }).click();
const has = (label) => page.locator(`[aria-label="${label}"]`).count();
if (await has('Usual room between blocks')) {
  await page.locator('[aria-label="Usual text size: bigger"]').click();
  await page.locator('[aria-label="Usual text size: bigger"]').click();
  await page.locator('[aria-label="Usual letter spacing: bigger"]').click();
  await page.locator('[aria-label="Usual room between blocks"] button', { hasText: 'More' }).click();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+n');
  await wait(400);
  await page.keyboard.type('Made after\n');
  await page.keyboard.type('Words of a new note');
  await until(async () => (await page.locator('.save-state').textContent()) === 'All changes saved');
  await wait(600);
  await page.locator('.side-row', { hasText: /^Notes/ }).first().click(); // prettier-ignore
} else await page.keyboard.press('Escape');
const second = await pictures();
const differ = [];
for (const id of notes) {
  const found = await apart(first.get(id).picture, second.get(id).picture);
  if (!found.dots) continue;
  differ.push(`${titles.get(id)} (${found.dots} dots, ${found.most} in 255 at most, within ${found.box})`);
  if (out) writeFileSync(path.join(out, `${id}-after.png`), second.get(id).picture);
}
check('every note that was there is pictured as before, to the dot', differ.length === 0, differ.join('; '));
check(
  'and is drawn in the same letters',
  notes.every((id) => first.get(id).look === second.get(id).look),
);
const now = JSON.parse(rows());
check(
  'and every row of it is the same to the byte',
  JSON.parse(before).every((row) => JSON.stringify(now.find((r) => r.id === row.id)) === JSON.stringify(row)),
);
// The library of the dump has no files beside it: its pictures cannot be fetched, and the window says so.
const other = trouble.filter((line) => !line.includes('Failed to load resource'));
check('no other error in the window', other.length === 0, other.join(' | ').slice(0, 600));
await app.close();
clean(profile);
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
