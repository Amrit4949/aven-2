/* npm run test:app: notes made before letter spacing, room between blocks and larger new notes look exactly as they
   did. A library made by Aven 1.0.0 is opened, and each of its notes pictured; then the usual for new notes is changed
   every way, a new note is made and another note's look changed, and the pictures are taken again. Every row of the
   notes that were there is the same to the byte.

   Where a picture differs, both and a third with the differing dots in red are written to look/oldLooks, which a run on
   GitHub keeps. With AVEN_LOOKS=<folder> all pictures are written there, so that two builds of Aven can be compared
   (the builder did so between `main` and this phase). By itself: pictures want the window to itself. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { clean, scratch, startApp, until } from './app.mjs';
import { png } from '../fixtures/incoming.mjs';
import { ask } from './library.mjs';
import { packPoints } from './penKit.mjs';

const profile = scratch();
mkdirSync(path.join(profile, 'Library'), { recursive: true });
const made = new DatabaseSync(path.join(profile, 'Library', 'library.db'));
made.exec(readFileSync('test/fixtures/library-1.0.0.sql', 'utf8'));
made.close();
/* Drawn without the graphics card and without reusing parts of an earlier drawing: else the soft edge of a round
   thing (a list's bullet, a table's corner) comes out a step or three in 255 apart from one drawing to the next, with
   every word where it was, and "no difference" could not be asked. */
const plain = ['--disable-gpu', '--disable-partial-raster', '--disable-skia-runtime-opts'];
const { app, page, trouble } = await startApp(profile, { args: plain });
let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};
const wait = (ms = 150) => page.waitForTimeout(ms);
const rows = () =>
  JSON.stringify(
    [
      'SELECT id, title, doc, text, page, rev, createdAt, updatedAt FROM notes ORDER BY id',
      'SELECT id, kind, name, mime, size, width, height, seconds FROM files ORDER BY id',
    ].flatMap((q) => ask(profile, q)),
  );

// Every look and kind of block, Hindi, a table, a list in a list: a note as the version before saved it, with no look
// of its own.
const t = (text, ...marks) => ({ type: 'text', text, ...(marks.length ? { marks } : {}) });
const p = (...content) => ({ type: 'paragraph', ...(content.length ? { content } : {}) });
const cell = (text) => ({ type: 'tableCell', content: [p(t(text))] });
const add = (bytes, info) =>
  page.evaluate(
    ([bytes, info]) => window.aven.call('addFile', [Uint8Array.from(bytes), info]).then((f) => f.id),
    [[...bytes], info],
  );
const map = await add(png(300, 200, 90), { kind: 'picture', name: 'map', mime: 'image/png', width: 300, height: 200 });
const sound = await add(Buffer.from('made-up sound'), { kind: 'recording', name: 'Class', mime: 'audio/webm', seconds: 75 }); // prettier-ignore
const film = await add(Buffer.from('made-up film'), { kind: 'document', name: 'Talk.mp4', mime: 'application/octet-stream' }); // prettier-ignore
const pen = (id, y) => ({ type: 'ink', attrs: { id, color: 'red', strokes: [{ tool: 'pen', size: 3, pts: packPoints([{ x: 0, y, p: 0.5 }, { x: 3, y: y + 0.4, p: 0.5 }], 100) }] } }); // prettier-ignore
const shaded = (attrs, ...content) => ({ type: 'tableCell', attrs, content: [p(...content)] });
const blocks = [
  { type: 'heading', attrs: { level: 1 }, content: [t('A large heading')] },
  p(t('Words, '), t('bold', { type: 'bold' }), t(', '), t('lit', { type: 'highlight', attrs: { color: 'green' } }), t(', भारत का संविधान।')), // prettier-ignore
  { type: 'heading', attrs: { level: 2 }, content: [t('A medium heading')] },
  { type: 'bulletList', content: [{ type: 'listItem', content: [p(t('A point')), { type: 'orderedList', content: [{ type: 'listItem', content: [p(t('A point inside'))] }] }] }] }, // prettier-ignore
  { type: 'blockquote', content: [p(t('A quote'))] },
  { type: 'callout', attrs: { kind: 'tip' }, content: [p(t('A callout'))] },
  { type: 'horizontalRule' },
  { type: 'table', content: [{ type: 'tableRow', content: [cell('one'), cell('two')] }] },
  // A table of two thirds of the page, a coloured cell, and pen marks on words in cells.
  { type: 'table', attrs: { width: 66 }, content: [
    { type: 'tableRow', content: [shaded({ fill: 'green', colwidth: [300] }, t('marked', pen('i1', 0.8))), shaded({ colwidth: [150] }, t('ringed', { type: 'ring', attrs: { color: 'red' } }))] },
    { type: 'tableRow', content: [shaded({ colwidth: [300] }, t('अनुच्छेद', pen('i2', 0.3))), shaded({ fill: 'blue', colwidth: [150] }, t('last'))] },
  ] }, // prettier-ignore
  // A width above the page that no "wide" stands beside is held to the page, as it was.
  {
    type: 'table',
    attrs: { width: 140 },
    content: [{ type: 'tableRow', content: [cell('held'), cell('to the page')] }],
  },
  p(t('A map '), { type: 'picture', attrs: { id: map, width: 40, caption: 'rivers' } }),
  p(t('Heard '), { type: 'recording', attrs: { id: sound, name: 'Class of Monday' } }),
  p(t('A video of before is a file '), { type: 'attachment', attrs: { id: film, name: 'Talk.mp4' } }),
  { type: 'drawing', attrs: { height: 160, paper: 'ruled', ink: [{ tool: 'pen', size: 2, color: 'blue', pts: packPoints([{ x: 20, y: 20, p: 0.5 }, { x: 600, y: 120, p: 0.6 }], 10) }] } }, // prettier-ignore
  p(t('A page', { type: 'link', attrs: { href: 'https://example.org/' } }), t(' and letters', { type: 'textStyle', attrs: { color: 'blue', size: 20 } })), // prettier-ignore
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
const kinds = new Set(ask(profile, 'SELECT doc FROM notes').flatMap((n) => [...n.doc.matchAll(/"type":"(\w+)"/g)].map((m) => m[1]))); // prettier-ignore
const wanted = ['heading', 'table', 'recording', 'attachment', 'drawing', 'picture', 'ink', 'ring', 'highlight', 'textStyle', 'link', 'details', 'taskList']; // prettier-ignore
check('the old notes hold every kind of thing', wanted.every((k) => kinds.has(k)), wanted.filter((k) => !kinds.has(k)).join(' ')); // prettier-ignore
const before = rows();

const out = process.env.AVEN_LOOKS;
if (out) mkdirSync(out, { recursive: true });
await page.locator('.side-row', { hasText: /^Notes/ }).first().click(); // prettier-ignore
/** Each note pictured from its top to its end, one window after another, under "<its id> <which>". */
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
    for (let n = 0; ; n += 1) {
      const end = await page.evaluate((n) => {
        const pane = document.querySelector('.note-scroll');
        pane.scrollTop = n * (pane.clientHeight - 60);
        return pane.scrollTop + pane.clientHeight >= pane.scrollHeight - 1;
      }, n);
      await wait(120);
      const picture = await page.locator('.note-scroll').screenshot({ animations: 'disabled', caret: 'hide' });
      got.set(`${id} ${n}`, { picture, look });
      if (end) break;
    }
  }
  return got;
};
/** How two pictures differ: how many dots are not the same, the furthest apart any is (in 255), where, and the first
    picture made pale with those dots in red. */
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
      if (x.size !== y.size) return { dots: -1, most: 255, box: `${x.size} and ${y.size}`, marked: '' };
      const wide = Number(x.size.split(' ')[0]);
      let dots = 0;
      let most = 0;
      const box = [Infinity, Infinity, 0, 0];
      const marked = new Uint8ClampedArray(x.data.length);
      for (let i = 0; i < x.data.length; i += 4) {
        const by = Math.max(...[0, 1, 2, 3].map((c) => Math.abs(x.data[i + c] - y.data[i + c])));
        if (by) marked.set([255, 0, 0, 255], i);
        else {
          marked.set(
            x.data.slice(i, i + 3).map((v) => 192 + v / 4),
            i,
          );
          marked[i + 3] = 255;
        }
        if (!by) continue;
        dots += 1;
        most = Math.max(most, by);
        const [across, down] = [(i / 4) % wide, Math.floor(i / 4 / wide)];
        box.splice(0, 4, Math.min(box[0], across), Math.min(box[1], down), Math.max(box[2], across), Math.max(box[3], down)); // prettier-ignore
      }
      if (!dots) return { dots, most, box: '', marked: '' };
      const canvas = new OffscreenCanvas(wide, marked.length / 4 / wide);
      canvas.getContext('2d').putImageData(new ImageData(marked, wide), 0, 0);
      const png = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
      return { dots, most, box: box.join(' '), marked: btoa(Array.from(png, (b) => String.fromCharCode(b)).join('')) };
    },
    [a.toString('base64'), b.toString('base64')],
  );
const first = await pictures();
const named = (key) => `${notes.indexOf(key.split(' ')[0])}-${key.split(' ')[1]}`;
if (out) for (const [key, { picture }] of first) writeFileSync(path.join(out, `note-${named(key)}.png`), picture);
check(`(${notes.length} notes pictured, in ${first.size} pictures)`, notes.length > 10 && first.size > notes.length, String(first.size)); // prettier-ignore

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
if (first.size !== second.size) differ.push(`${first.size} pictures, and then ${second.size}`);
for (const key of first.keys()) {
  if (!second.has(key)) continue;
  const found = await apart(first.get(key).picture, second.get(key).picture);
  if (!found.dots) continue;
  const i = named(key);
  differ.push(
    `note ${i}, ${titles.get(key.split(' ')[0])} (${found.dots} dots, ${found.most} in 255 at most, within ${found.box})`,
  );
  const kept = path.resolve('look', 'oldLooks');
  mkdirSync(kept, { recursive: true });
  writeFileSync(path.join(kept, `note-${i}-before.png`), first.get(key).picture);
  writeFileSync(path.join(kept, `note-${i}-after.png`), second.get(key).picture);
  writeFileSync(path.join(kept, `note-${i}-difference.png`), Buffer.from(found.marked, 'base64'));
}
check('every note that was there is pictured as before, to the dot', differ.length === 0, differ.join('; '));
check(
  'and is drawn in the same letters',
  [...first].every(([key, { look }]) => look === second.get(key)?.look),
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
