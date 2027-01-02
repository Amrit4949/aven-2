/* npm run test:app: a table may be wider than the page. It is made so by its menu or by dragging its right edge past
   the page, and brought back by "Fit to the page", each one step of undo. It scrolls in its own frame while the page
   never scrolls sideways; the wheel alone is the page's. The caret, Find and a search bring a hidden cell into
   sight, the grips and "+" stand where they can be reached, and a table of before that says a width above 100 stays
   at the page. Opening, scrolling and printing write no row. Then the time of a letter in a long spaced note with
   Hindi, a contents list and such a table. All of it is made up. */
import { readPdf, cut, textOf, wordsOf } from './pdfKit.mjs';
import { call, noPrinter, saveAs } from './printKit.mjs';
import { start, until } from './pasteKit.mjs';
import { existsSync, readFileSync } from 'node:fs';
import { clean, scratch } from './app.mjs';
import path from 'node:path';

const kit = await start();
const { check, wait, one } = kit;
const { page, app } = kit;

const t = (text) => ({ type: 'text', text });
const p = (text) => ({ type: 'paragraph', content: text ? [t(text)] : [] });
const cell = (text, attrs = {}) => ({ type: 'tableCell', attrs, content: [p(text)] });
const row = (...content) => ({ type: 'tableRow', content });
const COLS = 7;
const sentence = (r, c) => `Cell${r}x${c} the monsoon winds bring rain to the western coast`;
const bigTable = () => ({
  type: 'table',
  content: [1, 2, 3].map((r) => row(...Array.from({ length: COLS }, (_, c) => cell(sentence(r, c + 1))))),
});
const more = Array.from({ length: 30 }, (_, i) => p(`After the table, line ${i + 1}.`));

const id = await kit.make('A wide study', [p('Before the table.'), bigTable(), ...more]);
// A table as a note of before could hold it: a width above the page, and no word of "wide".
const oldId = await kit.make('An old table', [
  {
    type: 'table',
    attrs: { width: 150 },
    content: [row(cell('one'), cell('two')), row(cell('three'), cell('four'))],
  },
  p('End.'),
]);

const row_ = () => one('SELECT doc, rev, updatedAt FROM notes WHERE id = ?', id);
const tableOf = (note = id) => kit.doc(note).find((b) => b.type === 'table');
const frame = page.locator('.note .table-frame').first();
const sizes = () =>
  page.evaluate(() => {
    const pane = document.querySelector('.note-scroll');
    const box = document.querySelector('.note .table-box');
    const f = box.querySelector('.table-frame');
    const table = f.querySelector('table');
    return {
      wide: box.classList.contains('wide'),
      table: table.offsetWidth,
      box: box.clientWidth,
      frameOver: f.scrollWidth - f.clientWidth,
      paneOver: pane.scrollWidth - pane.clientWidth,
      scrollLeft: f.scrollLeft,
      top: pane.scrollTop,
    };
  });
const colMenu = page.locator('[role="menu"][aria-label="Column"]');
const words = page.locator('[role="menu"][aria-label="Words"]');
/** The column menu of the cell at the caret, by the keys alone. */
const openColumnMenu = async () => {
  await page.keyboard.press('Shift+F10');
  await words.waitFor();
  await words.locator('button', { hasText: 'Column of the table' }).focus();
  await page.keyboard.press('Enter');
  await colMenu.waitFor();
};
const pick = async (name) => {
  await colMenu.locator('button', { hasText: name }).focus();
  await page.keyboard.press('Enter');
  await wait(300);
};
const item = (name) => colMenu.locator('button', { hasText: name });
const off = (name) => item(name).evaluate((el) => el.disabled || el.getAttribute('aria-disabled') === 'true');

// ---- a table of before --------------------------------------------------------------------------------------
await kit.open('An old table');
const oldRow = JSON.stringify(one('SELECT doc, rev, updatedAt FROM notes WHERE id = ?', oldId));
let s = await sizes();
check('a table of before that says 150 % stays at the page', !s.wide && s.table <= s.box + 1 && s.frameOver === 0, JSON.stringify(s)); // prettier-ignore
await page.locator('.note td').first().click();
await openColumnMenu();
check('and its menu offers no "Fit to the page"', await off('Fit to the page'));
await page.keyboard.press('Escape');
await page.keyboard.press('Escape');
await wait(700);
check('opening it wrote nothing', JSON.stringify(one('SELECT doc, rev, updatedAt FROM notes WHERE id = ?', oldId)) === oldRow); // prettier-ignore

// ---- made wider by the menu ---------------------------------------------------------------------------------
await kit.open('A wide study');
await kit.saved();
s = await sizes();
check('a new table fits the page', !s.wide && s.frameOver === 0 && s.paneOver === 0, JSON.stringify(s));
check('no "wide" is in its note', !row_().doc.includes('"wide"'));
await page.locator('.note td').first().click();
await openColumnMenu();
check('"Fit to the page" is greyed while it fits', await off('Fit to the page'));
check('"Let it be wider than the page" is not', !(await off('Let it be wider than the page')));
await pick('Let it be wider than the page');
await kit.saved();
s = await sizes();
check('it is wider than the page', s.wide && s.table > s.box && s.frameOver > 0, JSON.stringify(s));
check('and the page does not scroll sideways', s.paneOver === 0, JSON.stringify(s));
let a = tableOf().attrs;
check('the note says wide, with a width above 100 and at most 500', a.wide === true && a.width > 100 && a.width <= 500, JSON.stringify(a)); // prettier-ignore
const colwidths = tableOf().content[0].content.map((c) => c.attrs.colwidth?.[0]);
const em = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.note table')).fontSize));
check('no column wider than 40 em', Math.max(...colwidths) <= 40 * em + 2, `${colwidths} ${em}`);
await page.keyboard.press('Control+z');
await kit.saved();
s = await sizes();
check('one undo brings it back', !s.wide && s.frameOver === 0 && !row_().doc.includes('"wide"'), JSON.stringify(s));
await page.keyboard.press('Control+y');
await kit.saved();

// ---- the wheel ----------------------------------------------------------------------------------------------
const pane = () => page.evaluate(() => (document.querySelector('.note-scroll').scrollTop = 0));
await pane();
const at = await frame.boundingBox();
await page.mouse.move(at.x + at.width / 2, at.y + 30);
const snapshot = JSON.stringify(row_());
await page.mouse.wheel(0, 120);
await wait(300);
s = await sizes();
check('the wheel alone moves the page, not the frame', s.top > 0 && s.scrollLeft === 0, JSON.stringify(s));
await pane();
await page.keyboard.down('Shift');
await page.mouse.wheel(0, 120);
await page.keyboard.up('Shift');
await wait(300);
s = await sizes();
check('Shift and the wheel move the frame, not the page', s.scrollLeft > 0 && s.top === 0, JSON.stringify(s));
await page.mouse.wheel(5000, 0);
await wait(400);
s = await sizes();
check('a sideways swipe moves the frame to its end', s.scrollLeft >= s.frameOver - 1 && s.top === 0, JSON.stringify(s));
await page.mouse.wheel(400, 0);
await wait(300);
s = await sizes();
check('and at its end the page still stands', s.paneOver === 0 && s.top === 0, JSON.stringify(s));
const shades = () => page.evaluate(() => document.querySelector('.note .table-box').className);
check('a shade tells of what lies to the left only', /more-left/.test(await shades()) && !/more-right/.test(await shades()), await shades()); // prettier-ignore
await page.mouse.wheel(-6000, 0);
await wait(400);
check('and of what lies to the right only', /more-right/.test(await shades()) && !/more-left/.test(await shades()), await shades()); // prettier-ignore
check('scrolling wrote nothing', JSON.stringify(row_()) === snapshot);

// ---- the caret, Find and a search -----------------------------------------------------------------------------
const seen = (text) =>
  page.evaluate((text) => {
    const cell = [...document.querySelectorAll('.note td')].find((c) => c.textContent.startsWith(text));
    const f = cell.closest('.table-frame').getBoundingClientRect();
    const c = cell.getBoundingClientRect();
    return c.left >= f.left - 1 && c.right <= f.right + 1;
  }, text);
const back = () => frame.evaluate((f) => (f.scrollLeft = 0));
await back();
await page.locator('.note td', { hasText: 'Cell1x1 ' }).click();
await page.keyboard.press('Control+Home');
await page.locator('.note td', { hasText: 'Cell1x1 ' }).click();
check(`(cell 1x${COLS} is out of sight)`, !(await seen(`Cell1x${COLS} `)));
for (let i = 1; i < COLS; i += 1) await page.keyboard.press('Tab');
await wait(200);
check('Tab into a hidden cell brings it into sight', await seen(`Cell1x${COLS} `));
for (let i = 1; i < COLS; i += 1) await page.keyboard.press('Shift+Tab');
await wait(200);
check('and Shift+Tab back again', await seen('Cell1x1 '));
await page.keyboard.press('End');
for (
  let i = 0;
  i < 400 && !(await page.evaluate(() => getSelection().anchorNode.textContent.startsWith('Cell1x4')));
  i += 1
)
  await page.keyboard.press('ArrowRight');
await wait(150);
const caretSeen = () =>
  page.evaluate(() => {
    const r = getSelection().getRangeAt(0).getBoundingClientRect();
    const f = document.querySelector('.note .table-frame').getBoundingClientRect();
    return r.left >= f.left - 1 && r.left <= f.right + 1;
  });
check('the arrows take the frame with the caret', await caretSeen());
await back();
await page.keyboard.press('Control+f');
await page.locator('.find-bar input').first().fill(`Cell2x${COLS}`);
await wait(400);
check('Find brings its hit into sight', await seen(`Cell2x${COLS} `));
await page.keyboard.press('Escape');
await kit.open('An old table');
await page.keyboard.press('Control+k');
await page.locator('.palette input').fill(`Cell3x${COLS}`);
await page.locator('.palette-row', { hasText: 'A wide study' }).first().click();
await until(async () => (await kit.title()) === 'A wide study');
await wait(500);
check('arriving from a search brings the cell into sight', await seen(`Cell3x${COLS} `));

// ---- a heading in a cell, its looks and marks --------------------------------------------------------------------
{
  const words = (text, ...marks) => ({ type: 'text', text, ...(marks.length ? { marks } : {}) });
  const block = (...content) => ({ type: 'paragraph', content });
  const ink = { type: 'ink', attrs: { id: 'i1', color: 'red', strokes: [{ tool: 'pen', size: 3, pts: 'AAAA' }] } };
  const cells = Array.from({ length: 8 }, (_, i) => ({
    type: 'tableCell',
    attrs: { colwidth: [200], ...(i % 2 ? { fill: 'green' } : {}) },
    content:
      i === 6
        ? [{ type: 'heading', attrs: { level: 2, bid: 'farheading' }, content: [words('Far heading')] }]
        : [block(words(`a cell of many words ${i}, which want their room `), words('marked', ink))],
  }));
  const table = { type: 'table', attrs: { wide: true, width: 260 }, content: [{ type: 'tableRow', content: cells }] };
  const far = await kit.make('Heading in a cell', [block(words('Above.')), table, block(words('Below.'))]);
  const title = 'Heading in a cell › Far heading';
  await kit.make('Leads there', [block({ type: 'noteLink', attrs: { id: far, title, anchor: 'farheading' } })]);
  await kit.open('Leads there');
  await page.locator('.note [data-chip="noteLink"]').click();
  await until(async () => (await kit.title()) === 'Heading in a cell');
  await wait(900);
  const inSight = () =>
    page.evaluate(() => {
      const h = document.querySelector('.note td h2').getBoundingClientRect();
      const frame = document.querySelector('.note .table-frame').getBoundingClientRect();
      return h.left >= frame.left && h.left + 60 < frame.right;
    });
  check('a link to a heading in a hidden cell brings the cell into sight', await until(inSight));
  /** Each cell's colour and what stands in it, with its pen marks. */
  const looks = () =>
    JSON.stringify(
      kit.doc(far)[1].content[0].content.map((c) => [
        c.attrs.fill ?? null,
        c.content.map((b) => b.content.map((w) => [w.text, (w.marks ?? []).map((m) => [m.type, m.attrs.color, m.attrs.strokes])])), // prettier-ignore
      ]),
    );
  // Undo of words in a hidden cell, by the button of the toolbar: what comes back is seen.
  const frameAt = (to) => page.evaluate((to) => { const f = document.querySelector('.note .table-frame'); if (to !== undefined) f.scrollLeft = to; return f.scrollLeft; }, to); // prettier-ignore
  await frameAt(99999);
  await page.locator('.note td').last().click();
  await page.keyboard.press('End');
  await page.keyboard.type('zz');
  await wait(700);
  await page.locator('.note td').last().click();
  await frameAt(0);
  await page.locator('.toolbar [aria-label="More"], .toolbar [aria-label="More tools"]').first().click();
  await page.locator('.layer .menu-label', { hasText: /^Undo/ }).click();
  check('Undo by its button brings the cell it changes into sight', await until(async () => (await frameAt()) > 300), String(await frameAt())); // prettier-ignore
  await kit.saved();
  const column = async (line) => {
    await page.evaluate(() => (document.querySelector('.note .table-frame').scrollLeft = 0));
    await page.locator('.note td').first().click({ button: 'right' });
    await page.locator('.menu-label', { hasText: 'Column of the table' }).click();
    await page.locator('.menu-label', { hasText: line }).click();
    await kit.saved();
  };
  const was = looks();
  const kept = [];
  for (const line of ['Fit to the page', 'Let it be wider than the page']) {
    await column(line);
    kept.push(looks() === was);
  }
  for (const _ of kept) await page.keyboard.press('Control+z');
  await kit.saved();
  check('“wider”, “Fit to the page” and undo keep the cells’ colours and pen marks', kept.every(Boolean) && looks() === was && kit.doc(far)[1].attrs.width === 260, JSON.stringify(kept)); // prettier-ignore
}
await kit.open('A wide study');
await page.keyboard.press('Escape');

// ---- the grips and "+", at any scroll -------------------------------------------------------------------------
await frame.evaluate((f) => (f.scrollLeft = f.scrollWidth));
await wait(200);
await pane();
const inFrame = async (css) => {
  const box = await page.locator(css).first().boundingBox();
  const f = await frame.boundingBox();
  return box && box.x + box.width / 2 >= f.x - 12 && box.x + box.width / 2 <= f.x + f.width + 12;
};
const last = await page.locator('.note td', { hasText: `Cell1x${COLS} ` }).boundingBox();
await page.mouse.move(last.x + last.width / 2, last.y + last.height / 2);
await wait(200);
check('at the far end the column grip is in reach', await inFrame('.table-grip-col.on'));
check('and the row grip', await inFrame('.table-grip-row.on'));
await page.mouse.move(last.x + last.width / 2, last.y + last.height + 2);
await wait(100);
await page.mouse.move(last.x + 4, last.y + 2);
await wait(200);
const plusRow = await page.locator('.table-plus-row').boundingBox();
const f0 = await frame.boundingBox();
check('the row "+" stands at the left edge of the frame', plusRow && plusRow.x + plusRow.width / 2 <= f0.x + 12, JSON.stringify(plusRow)); // prettier-ignore
await page.mouse.move(last.x + last.width / 2, last.y + last.height / 2 + 30);
await wait(200);
await page.locator('.table-grip-col.on').click();
await colMenu.waitFor();
check('a grip opens its menu where the table is scrolled', await colMenu.isVisible());
await page.keyboard.press('Escape');

// ---- columns added and taken out ------------------------------------------------------------------------------
await page.locator('.note td', { hasText: 'Cell2x6' }).click();
const wide0 = await sizes();
a = tableOf().attrs;
await openColumnMenu();
check('a wider table greys "Let it be wider than the page"', await off('Let it be wider than the page'));
await pick('Insert column right');
await kit.saved();
s = await sizes();
check('a column added to a wider table makes it wider', s.table > wide0.table + 40 && tableOf().attrs.width > a.width, `${wide0.table} ${s.table}`); // prettier-ignore
await page.keyboard.press('Control+z');
await kit.saved();
await page.locator('.note td', { hasText: 'Cell2x6' }).click();
await openColumnMenu();
await pick('Delete column');
await kit.saved();
s = await sizes();
check('a column taken out makes it narrower', s.table < wide0.table - 40, `${wide0.table} ${s.table}`);
await page.keyboard.press('Control+z');
await kit.saved();
s = await sizes();
check('and one undo brings both back', Math.abs(s.table - wide0.table) < 3 && tableOf().content[0].content.length === COLS, JSON.stringify(s)); // prettier-ignore

// ---- "Fit to the page", and the drag --------------------------------------------------------------------------
await page.locator('.note td').first().click();
await openColumnMenu();
await pick('Fit to the page');
await kit.saved();
s = await sizes();
check('"Fit to the page" brings it back', !s.wide && s.frameOver === 0 && !row_().doc.includes('"wide"') && tableOf().attrs.width === null, JSON.stringify([s, tableOf().attrs])); // prettier-ignore
await page.keyboard.press('Control+z');
await kit.saved();
check('and one undo makes it wide again', (await sizes()).wide);
await page.keyboard.press('Control+y');
await kit.saved();
await pane();
const t1 = await page.locator('.note .table-frame table').first().boundingBox();
await page.mouse.move(t1.x + t1.width - 1, t1.y + 20);
await wait(100);
await page.mouse.down();
await page.mouse.move(t1.x + t1.width + 150, t1.y + 20, { steps: 8 });
await page.mouse.up();
await kit.saved();
s = await sizes();
a = tableOf().attrs;
check('dragging its right edge past the page makes it wider', s.wide && a.wide === true && a.width > 105 && s.paneOver === 0, JSON.stringify([s, a])); // prettier-ignore
await page.keyboard.press('Control+z');
await kit.saved();
check('in one step of undo', !(await sizes()).wide && !row_().doc.includes('"wide"'));
await page.keyboard.press('Control+y');
await kit.saved();

// ---- 683 px, and opened again ---------------------------------------------------------------------------------
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(683, 800));
await wait(500);
s = await sizes();
check('at 683 px the page never scrolls sideways', s.wide && s.paneOver === 0 && s.frameOver > 0, JSON.stringify(s));
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1360, 860));
await wait(500);
await kit.open('An old table');
await kit.open('A wide study');
s = await sizes();
check('opened again it is wide, from its start', s.wide && s.scrollLeft === 0 && s.paneOver === 0, JSON.stringify(s));

// ---- copied into another note -------------------------------------------------------------------------------
await page.locator('.note td').first().click();
await page.keyboard.press('Control+a');
await page.keyboard.press('Control+a');
await page.keyboard.press('Control+a');
await page.keyboard.press('Control+c');
const copyId = await kit.fresh('Pasted into', [p('')]);
await kit.paste();
await kit.saved();
check('copied and pasted, the table is as wide', tableOf(copyId)?.attrs.wide === true && tableOf(copyId).attrs.width === a.width, JSON.stringify(tableOf(copyId)?.attrs)); // prettier-ignore
await kit.open('A wide study');

// ---- print ------------------------------------------------------------------------------------------------------
const out = scratch();
await noPrinter(app);
const unprinted = JSON.stringify(row_());
await page.keyboard.press('Control+p');
const dialog = page.locator('.print-dialog');
await until(async () => Number((await page.locator('.print-sheets').getAttribute('data-pages')) ?? 0) > 0, 30_000);
await wait(700);
await saveAs(app, path.join(out, 'wide.pdf'));
await dialog.getByRole('button', { name: 'Save as PDF' }).click();
await until(async () => existsSync(path.join(out, 'wide.pdf')) && (await dialog.count()) === 0, 60_000);
const pdf = readPdf(readFileSync(path.join(out, 'wide.pdf')));
const lines = pdf.pages.flatMap((pg) => pg.lines.map((l) => ({ ...l, width: pg.width })));
check('the PDF cuts no line at an edge', cut(pdf) === 0, String(cut(pdf)));
const wanted = [1, 2, 3].flatMap((r) => Array.from({ length: COLS }, (_, c) => `Cell${r}x${c + 1}`));
const text = textOf(pdf);
check('and holds the words of every cell', wanted.every((w) => text.includes(wordsOf(w)[0])), wanted.find((w) => !text.includes(wordsOf(w)[0]))); // prettier-ignore
const rights = Math.max(...lines.map((l) => l.x1 - (l.width - 18 * (72 / 25.4))));
check('nothing reaches past the margin of the paper', rights <= 1.5, String(rights));
check('printing wrote nothing', JSON.stringify(row_()) === unprinted);

// ---- the time of a letter -------------------------------------------------------------------------------------
const hindi = 'भारत की नदियाँ और पर्वत बहुत पुराने हैं और उनका जल सबको जीवन देता है';
const long = [
  { type: 'contents' },
  { type: 'heading', attrs: { level: 1 }, content: [t('Rivers')] },
  ...Array.from({ length: 150 }, (_, i) => p(`${i + 1} the rivers of the plains flow east. ${i % 2 ? hindi : 'They carry rain and silt.'}`)), // prettier-ignore
  { type: 'heading', attrs: { level: 2 }, content: [t('A table of them')] },
  { ...bigTable(), attrs: { width: 260, wide: true } },
  ...Array.from({ length: 150 }, (_, i) => p(`${i + 151} more about the rivers and the mountains of the land.`)),
];
const longId = await call(page, 'createNote', {
  title: 'A long study',
  doc: { type: 'doc', content: long },
  page: { spacing: 4, room: 'more' },
});
const count = JSON.stringify(long).split(/\s+/).length;
await kit.open('A long study');
await page.evaluate(() => {
  window.took = [];
  window.addEventListener(
    'keydown',
    () => {
      const began = performance.now();
      requestAnimationFrame(() => setTimeout(() => window.took.push(performance.now() - began), 0));
    },
    true,
  );
});
const typed = 'the finance commission is made every fifth year ';
for (const [what, place] of [
  ['in words', page.locator('.note > p').nth(3)],
  ['in the wide table', page.locator('.note td').nth(1)],
]) {
  await place.click();
  await page.keyboard.press('End');
  await wait(300);
  await page.evaluate(() => (window.took = []));
  for (const letter of typed) {
    await page.keyboard.press(letter === ' ' ? 'Space' : letter);
    await wait(40);
  }
  await wait(300);
  const letters = (await page.evaluate(() => window.took)).map(Math.round).sort((x, y) => y - x);
  process.stdout.write(`     ${letters.length} letters ${what}, about ${count} words; the slowest ${letters.slice(0, 5).join(' ')} ms\n`); // prettier-ignore
  check(`no letter typed ${what} is later than 50 ms`, letters.length === typed.length && letters[0] <= 50, `${letters[0]} ms`); // prettier-ignore
}
check('(the long note is there)', Boolean(longId));

clean(out);
await kit.end();
