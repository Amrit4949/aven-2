/* npm run test:app: pen marks in a table that is wider than the page. Marks on words stay on their words as the frame
   scrolls, as the window changes width and when the note is opened again; those that reach above the first row or
   below the last are not cut off; no stroke lands on words the frame hides, and nothing hidden is rubbed out; with
   the pen on, Shift and the wheel still move the frame. All of it is made up. */
import { line, p, packPoints, startPen, t } from './penKit.mjs';

const kit = await startPen();
const { check, wait, page, app, stroke } = kit;
const book = kit.kit;

const COLS = 7;
/** A line `y` ems from the top of its word's letters, two ems long. */
const mark = (id, y) => ({
  type: 'ink',
  attrs: { id, color: 'red', strokes: [{ tool: 'pen', size: 3, pts: packPoints([{ x: 0, y, p: 0.5 }, { x: 4, y, p: 0.5 }], 100) }] }, // prettier-ignore
});
const marks = { Cell1x1: mark('above', -2.5), Cell3x1: mark('below', 3.4), Cell2x6: mark('far', 0.5) };
const cell = (r, c) => {
  const name = `Cell${r}x${c}`;
  const words = t(' the monsoon winds bring rain to the western coast');
  const first = marks[name] ? { ...t(name), marks: [marks[name]] } : t(name);
  return { type: 'tableCell', content: [{ type: 'paragraph', content: [first, words] }] };
};
const table = {
  type: 'table',
  attrs: { width: 300, wide: true },
  content: [1, 2, 3].map((r) => ({ type: 'tableRow', content: Array.from({ length: COLS }, (_, c) => cell(r, c + 1)) })), // prettier-ignore
};
const above = Array.from({ length: 4 }, (_, i) => p(`Above the table, line ${i + 1}.`));
const id = await book.make('Pen in a wide table', [...above, table, p('Below the table.'), p('More below.')]);
await book.open('Pen in a wide table');
const frame = page.locator('.note .table-frame');
const scrollTo = async (x) => {
  await frame.evaluate((f, x) => (f.scrollLeft = x), x);
  await wait(250);
};

/** Where a mark is drawn, against the word it is on. */
const onWord = (pen) =>
  page.evaluate((pen) => {
    const span = document.querySelector(`.note .ink[data-pen="${pen}"]`);
    const word = span.getBoundingClientRect();
    const em = parseFloat(getComputedStyle(span).fontSize);
    const of = (name) => parseFloat(span.style.getPropertyValue(name)) * em;
    return { word: span.textContent, dx: of('--x'), dy: of('--y'), left: word.left, top: word.top, w: of('--w'), h: of('--h') }; // prettier-ignore
  }, pen);
/** How many red dots of the screen are drawn in the place of a mark. */
const red = async (pen) => {
  const m = await onWord(pen);
  const clip = { x: Math.floor(m.left + m.dx), y: Math.floor(m.top + m.dy), width: Math.ceil(m.w), height: Math.ceil(m.h) }; // prettier-ignore
  const png = (await page.screenshot({ clip })).toString('base64');
  return page.evaluate(async (png) => {
    const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
    const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const canvas = new OffscreenCanvas(image.width, image.height);
    const g = canvas.getContext('2d');
    g.drawImage(image, 0, 0);
    const { data } = g.getImageData(0, 0, image.width, image.height);
    let n = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i] > 150 && data[i + 1] < 90 && data[i + 2] < 90) n += 1;
    return n;
  }, png);
};
const tableBox = () => kit.rect('.note .table-frame table');
const places = async () => {
  const out = [];
  for (const pen of ['above', 'below']) {
    const m = await onWord(pen);
    const at = await kit.word(m.word);
    out.push(`${m.word} ${Math.round(m.left - at.left)} ${Math.round(m.top - at.top)}`);
  }
  return out.join();
};

await page.locator('.note-scroll').evaluate((e) => (e.scrollTop = 0));
await page.mouse.move(5, 5);
const at = await tableBox();
const over = await onWord('above');
const under = await onWord('below');
check('(a mark reaches above the table, and one below it)', over.top + over.dy < at.top - 4 && under.top + under.dy + under.h > at.bottom + 4, JSON.stringify([over, under, at])); // prettier-ignore
check('the mark above the first row is drawn whole', (await red('above')) > 40, String(await red('above')));
check('and the one below the last', (await red('below')) > 40, String(await red('below')));
const kept = await places();
const pageStill = () =>
  page.evaluate(() => {
    const pane = document.querySelector('.note-scroll');
    return pane.scrollWidth - pane.clientWidth;
  });
check('the page does not scroll sideways', (await pageStill()) === 0);
const wordAbove = await kit.rect('.note > p', 3);
await page.mouse.click(wordAbove.left + 60, wordAbove.bottom - 8);
const caretIn = () => page.evaluate(() => document.querySelector('.note').editor.state.selection.$head.parent.textContent); // prettier-ignore
check('a press on the words above a mark’s room is theirs', (await caretIn()) === 'Above the table, line 4.', await caretIn()); // prettier-ignore

await scrollTo(150);
check('scrolled, the marks are on their words', (await places()) === kept, `${await places()} and ${kept}`);
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(683, 800));
await wait(600);
await scrollTo(0);
check('and at 683 px', (await places()) === kept && (await red('above')) > 40, `${await places()}`);
check('where the page does not scroll sideways either', (await pageStill()) === 0);
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(1360, 860));
await wait(600);
await book.fresh('Another note', [p('x')]);
await book.open('Pen in a wide table');
await wait(300);
check('and when the note is opened again', (await places()) === kept && (await red('below')) > 40, await places());

// ---- the pen on a scrolled table ------------------------------------------------------------------------------
const marked = async () => {
  const out = [];
  const walk = (n) => {
    if (n.type === 'text' && n.marks?.some((m) => m.type === 'highlight')) out.push(n.text);
    (n.content ?? []).forEach(walk);
  };
  (await kit.doc()).forEach(walk);
  return out.join(' ');
};
await kit.on();
await kit.tool('Highlighter');
await scrollTo(0);
const box = await kit.rect('.note .table-frame');
const row2 = await kit.word('Cell2x1');
// From the first word of the second row to well past the frame's right edge, out into the margin of the page.
await stroke(line([row2.left + 2, row2.mid], [box.right + 60, row2.mid], 60));
await wait(300);
const lit = await marked();
const hiddenWords = await page.evaluate(() => {
  const f = document.querySelector('.note .table-frame').getBoundingClientRect();
  const cells = [...document.querySelectorAll('.note tr:nth-child(2) td')];
  return cells.filter((c) => c.getBoundingClientRect().left >= f.right).map((c) => c.textContent.split(' ')[0]);
});
check('(some cells of the row are hidden)', hiddenWords.length > 2, hiddenWords.join());
check('a highlighter drawn past the frame marks words that are seen', lit.includes('Cell2x1'), lit);
check('and none that it hides', !hiddenWords.some((w) => lit.includes(w)), lit);
await page.keyboard.press('Control+z');
await wait(200);

// Nothing hidden is rubbed out: the eraser, where the mark of a hidden cell would be drawn.
const far = await onWord('far');
check('(the mark of the sixth cell is out of sight)', far.left > box.right, `${far.left} ${box.right}`);
await kit.tool('Eraser');
const before = JSON.stringify(await kit.doc());
const y = far.top + far.dy + far.h / 2;
if (far.left + far.dx + 8 < 1360) await stroke(line([far.left + far.dx + 2, y], [far.left + far.dx + 10, y], 4));
await wait(200);
check('the eraser beside the frame rubs nothing out', JSON.stringify(await kit.doc()) === before);

await kit.tool('Highlighter');
await page.mouse.move(box.left + 100, box.top + 20);
const top = await page.locator('.note-scroll').evaluate((e) => e.scrollTop);
await page.keyboard.down('Shift');
await page.mouse.wheel(0, 300);
await page.keyboard.up('Shift');
await wait(400);
const moved = await frame.evaluate((f) => f.scrollLeft);
check('with the pen on, Shift and the wheel move the frame', moved > 100, String(moved));
check('and not the page', (await page.locator('.note-scroll').evaluate((e) => e.scrollTop)) === top);
await page.mouse.wheel(500, 0);
await wait(400);
check('as a sideways swipe does', (await frame.evaluate((f) => f.scrollLeft)) > moved + 200);
check('(the note is there)', Boolean(id));

await book.end();
