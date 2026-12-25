/* npm run test:app: the pen, with pointer events of all three kinds, and how a drawing box comes to be. */
import { h, line, p, startPen, unpackPoints } from './penKit.mjs';

const {
  kit,
  page,
  app,
  check,
  wait,
  pen,
  stroke,
  turned,
  json,
  doc,
  boxes,
  word,
  rect,
  marks,
  on,
  off,
  tool,
  undo,
  one,
} = await startPen();

await kit.fresh('Pen', [
  p('The Constitution of India was adopted in November and came into force in January.'),
  p('Fundamental Rights are in Part Three of the Constitution.'),
  p(''),
]);
await on();

// ---- a finger draws while no pen was seen ---------------------------------------------------------------
let w = await word('Constitution');
await one(
  'touch: a line under a word underlines it',
  () => stroke(line([w.left + 2, w.bottom + 2], [w.right - 2, w.bottom + 3]), { kind: 'touch' }),
  async () => (await marks('underline'))[0]?.text === 'Constitution',
);

// ---- the old ways, with a mouse and a pen ---------------------------------------------------------------
for (const kind of ['mouse', 'pen']) {
  w = await word('adopted');
  await one(
    `${kind}: a line under a word underlines it`,
    () => stroke(line([w.left + 2, w.bottom + 2], [w.right - 2, w.bottom + 3]), { kind }),
    async () => (await marks('underline'))[0]?.color === 'red',
  );
  await one(
    `${kind}: a tick beside a word stays on the word`,
    () => stroke([[w.left + 4, w.mid - 4], [w.left + 8, w.mid + 4], [w.left + 18, w.mid - 10]], { kind }), // prettier-ignore
    async () => (await marks('ink')).length === 1 && (await boxes()).length === 0,
  );
  const ring = Array.from({ length: 30 }, (_, i) => {
    const a = (i / 29) * Math.PI * 2;
    return [(w.left + w.right) / 2 + Math.cos(a) * ((w.right - w.left) / 2 + 6), w.mid + Math.sin(a) * 14];
  });
  await one(
    `${kind}: a loop round a word rings it`,
    () => stroke(ring, { kind }),
    async () => (await marks('ring'))[0]?.text === 'adopted',
  );
}

// ---- an empty place ----------------------------------------------------------------------------------
const holder = await rect('.note');
const last = await word('Fundamental');
const blank = [holder.left + 60, last.bottom + 170];
await one(
  'pen: a stroke far from every word makes a box',
  () => stroke(line(blank, [blank[0] + 200, blank[1] + 40]), { kind: 'pen' }),
  async () => {
    const content = await doc();
    const at = content.findIndex((n) => n.type === 'drawing');
    const path = await rect('.drawing-ink g path');
    // Under the words, and the stroke where it was drawn.
    return at === 2 && content[at].attrs.ink.length === 1 && Math.abs(path.left - blank[0]) < 6 && Math.abs(path.top - blank[1]) < 6; // prettier-ignore
  },
);
await one(
  'a stroke near the words, but beside them, still goes to its word',
  async () => {
    const near = await word('Part Three');
    await stroke(line([near.right + 100, near.mid], [near.right + 120, near.mid + 8]), { kind: 'pen' });
  },
  async () => (await boxes()).length === 0 && (await marks('ink')).length === 1,
);
await stroke(line(blank, [blank[0] + 200, blank[1] + 40]), { kind: 'pen' });
check('the box is there, with its one stroke', (await boxes())[0]?.attrs.ink.length === 1);

// ---- in the box ----------------------------------------------------------------------------------------
let box = await rect('.drawing-ink');
const inside = [box.left + 100, box.top + 40];
await one(
  'a stroke that starts in a box stays in it, though it leaves it at the side',
  () => stroke(line(inside, [box.left - 40, box.top + 60]), { kind: 'pen' }),
  async () => {
    const b = (await boxes())[0];
    const pts = unpackPoints(b.attrs.ink[1].pts, 10);
    return b.attrs.ink.length === 2 && pts.at(-1).x === 0 && (await marks('ink')).length === 0;
  },
);
const h1 = (await boxes())[0].attrs.height;
await one(
  'a stroke near the lower edge makes the box grow',
  () => stroke(line([box.left + 80, box.bottom - 30], [box.left + 160, box.bottom - 12]), { kind: 'pen' }),
  async () => (await boxes())[0].attrs.height > h1 + 60,
);
check('undo gave the height back with the stroke', (await boxes())[0].attrs.height === h1);
await stroke(line(inside, [inside[0] + 150, inside[1] + 20]), { kind: 'mouse' });
await stroke(line([inside[0], inside[1] + 60], [inside[0] + 150, inside[1] + 80]), { kind: 'pen' });
await undo();
check('undo takes back exactly one stroke', (await boxes())[0].attrs.ink.length === 2);
await one(
  'a press without moving makes a dot',
  () => stroke([[inside[0] + 20, inside[1] + 100]], { kind: 'pen' }),
  async () => {
    const ink = (await boxes())[0].attrs.ink;
    return ink.length === 3 && unpackPoints(ink[2].pts, 10).length === 1;
  },
);
for (const kind of ['mouse', 'pen']) {
  await one(
    `${kind}: with Shift a straight line, level when it nearly is`,
    () =>
      stroke(
        [[inside[0], inside[1] + 120], [inside[0] + 60, inside[1] + 150], [inside[0] + 200, inside[1] + 124]], // prettier-ignore
        { kind, shift: true },
      ),
    async () => {
      const pts = unpackPoints((await boxes())[0].attrs.ink.at(-1).pts, 10);
      return pts.length === 2 && pts[0].y === pts[1].y;
    },
  );
}
await one(
  'Shift: a nearly upright line is upright',
  () =>
    stroke(line([inside[0] + 300, inside[1] + 20], [inside[0] + 306, inside[1] + 130]), { kind: 'pen', shift: true }),
  async () => {
    const pts = unpackPoints((await boxes())[0].attrs.ink.at(-1).pts, 10);
    return pts.length === 2 && pts[0].x === pts[1].x;
  },
);

// ---- rubbing out -------------------------------------------------------------------------------------
await tool('Eraser');
await one(
  'the eraser takes a stroke out of a box',
  () => stroke(line([inside[0] + 80, inside[1] - 20], [inside[0] + 80, inside[1] + 40], 20), { kind: 'pen' }),
  async () => (await boxes())[0].attrs.ink.length === 1,
);
// Three lines, rubbed out in one go.
await tool('Pen');
const rows = [0, 1, 2].map((i) => inside[1] + 60 + i * 30);
for (const y of rows) await stroke(line([inside[0] + 300, y], [inside[0] + 420, y + 4]), { kind: 'pen' });
await tool('Eraser');
await one(
  'what one press rubs out',
  () => stroke(line([inside[0] + 360, rows[0] - 20], [inside[0] + 364, rows[2] + 20], 60), { kind: 'pen' }),
  async () => (await boxes())[0].attrs.ink.length === 2,
);
for (let i = 0; i < 3; i += 1) await undo();
await tool('Pen');
await one(
  'the other end of the pen rubs out while it is turned',
  () => turned(line([inside[0] + 80, inside[1] - 20], [inside[0] + 80, inside[1] + 40], 20)),
  async () => (await boxes())[0].attrs.ink.length === 1,
);
await stroke(line([w.left, w.bottom + 2], [w.right, w.bottom + 3]), { kind: 'pen' });
await one(
  'the other end of the pen takes an underline off',
  () => turned(line([(w.left + w.right) / 2, w.bottom - 2], [(w.left + w.right) / 2 + 2, w.bottom - 1])),
  async () => (await marks('underline')).length === 0,
);
await undo();
check('and the tool is still the pen', (await page.locator('.pen-bar [aria-label="Pen"][aria-pressed="true"]').count()) === 1); // prettier-ignore

// ---- the palm and the finger ----------------------------------------------------------------------------
const scrolled = () => page.evaluate(() => document.querySelector('.note-scroll').scrollTop);
await page.evaluate(() => (document.querySelector('.note-scroll').scrollTop = 0));
let before = await json();
await pen('mouseMoved', [box.left + 50, box.top + 20], { buttons: 0, button: 'none' }); // the pen hovers
await stroke(line([box.left + 200, box.top + 200], [box.left + 220, box.top + 60]), { kind: 'touch' });
check('a palm while the pen is near does nothing', (await json()) === before && (await scrolled()) === 0, String(await scrolled())); // prettier-ignore
await stroke(line([inside[0], inside[1] + 140], [inside[0] + 40, inside[1] + 145]), { kind: 'pen' });
before = await json();
await stroke(line([box.left + 200, box.top + 200], [box.left + 220, box.top + 60]), { kind: 'touch' });
check('a touch just after the pen does nothing', (await json()) === before && (await scrolled()) === 0);
await undo();
await wait(3200);
before = await json();
await stroke(line([box.left + 200, box.top + 200], [box.left + 205, box.top + 40]), { kind: 'touch' });
check('a finger scrolls the page, and draws nothing', (await json()) === before && (await scrolled()) > 60, String(await scrolled())); // prettier-ignore
await page.evaluate(() => (document.querySelector('.note-scroll').scrollTop = 0));

// ---- a full box ---------------------------------------------------------------------------------------
const many = (n) =>
  page.evaluate((n) => {
    const { editor } = document.querySelector('.note');
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name !== 'drawing') return !node.isTextblock;
      const ink = Array.from({ length: n }, () => ({ ...node.attrs.ink[0] }));
      editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, null, { ...node.attrs, ink }));
      return false;
    });
  }, n);
await many(1999);
await wait(300);
box = await rect('.drawing-ink');
await stroke(line([box.left + 30, box.top + 30], [box.left + 90, box.top + 50]), { kind: 'pen' });
check('at 2,000 strokes in one box it says so', await kit.says('This drawing box holds 2,000 strokes'));
await page.locator('.toast button', { hasText: 'New box' }).click();
await wait(200);
check('and offers a new one below', (await boxes()).length === 2 && (await boxes())[1].attrs.ink.length === 0);
await undo(); // the new box
await undo(); // the 2,000th stroke
await undo(); // the 1,999
check('undo took them back one by one', (await boxes()).length === 1 && (await boxes())[0].attrs.ink.length === 2, JSON.stringify((await boxes()).map((b) => b.attrs.ink.length))); // prettier-ignore

// ---- with 500 strokes a new one follows without delay ----------------------------------------------------
await many(500);
await wait(500);
box = await rect('.drawing-ink');
const times = await page.evaluate(
  async ([x, y]) => {
    const sheet = document.querySelector('.pen-layer');
    const send = (type, x, y) =>
      sheet.dispatchEvent(new PointerEvent(type, { pointerId: 7, pointerType: 'pen', clientX: x, clientY: y, button: 0, buttons: 1, bubbles: true })); // prettier-ignore
    const took = [];
    send('pointerdown', x, y);
    for (let i = 0; i < 200; i += 1) {
      const began = performance.now();
      send('pointermove', x + i * 2, y + Math.sin(i / 9) * 30);
      // The frame that shows it.
      sheet.getBoundingClientRect();
      took.push(performance.now() - began);
      if (i % 4 === 0) await new Promise((done) => requestAnimationFrame(done));
    }
    send('pointerup', x + 400, y);
    return took;
  },
  [box.left + 40, box.top + 80],
);
times.sort((a, b) => a - b);
process.stdout.write(`     a move in a box of 500 strokes: ${times[100].toFixed(1)} ms in the middle, ${times[197].toFixed(1)} ms at the 99th\n`); // prettier-ignore
check('with 500 strokes a move takes under 16 ms', times[197] < 16, String(times[197]));
await undo();
await undo();
check('and back to two strokes', (await boxes())[0].attrs.ink.length === 2);

// ---- nothing drawn moves against what it was drawn on ----------------------------------------------------
w = await word('adopted');
await stroke([[w.left + 4, w.mid - 4], [w.left + 8, w.mid + 4], [w.left + 18, w.mid - 10]], { kind: 'pen' }); // prettier-ignore
await off();
const look = () =>
  page.evaluate(() => {
    const svg = document.querySelector('.drawing-ink').getBoundingClientRect();
    const paths = [...document.querySelectorAll('.drawing-ink g path')].map((el) => {
      const r = el.getBoundingClientRect();
      return [(r.left - svg.left) / svg.width, (r.top - svg.top) / svg.width, r.width / svg.width].map((v) => Math.round(v * 200) / 200); // prettier-ignore
    });
    const ink = document.querySelector('.ink');
    const s = getComputedStyle(ink, '::before');
    const em = parseFloat(getComputedStyle(ink).fontSize);
    // The mark hangs on its word: its place in ems of the word never changes.
    const at = [s.left, s.top, s.width].map((v) => Math.round((parseFloat(v) / em) * 20) / 20);
    return { paths, at, word: ink.textContent, ratio: Math.round((svg.height / svg.width) * 200) / 200 };
  });
const first = await look();
const sizes = [[480, 12, 'sans'], [480, 28, 'mono'], [900, 20, 'serif'], [1600, 12, 'serif'], [1600, 28, 'sans']]; // prettier-ignore
for (const [width, size, font] of sizes) {
  await app.evaluate(({ BrowserWindow }, w) => BrowserWindow.getAllWindows()[0].setSize(w, 860), width);
  await page.evaluate(
    ([size, font]) => {
      const el = document.querySelector('.page');
      el.style.setProperty('--note-size', `${size}px`);
      el.dataset.font = font;
    },
    [size, font],
  );
  await wait(300);
  const now = await look();
  check(`${width} px, ${size}, ${font}: the drawing and the tick keep their look`, JSON.stringify(now) === JSON.stringify(first), `${JSON.stringify(first)} | ${JSON.stringify(now)}`); // prettier-ignore
}
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1360, 860));
await page.evaluate(() => {
  const el = document.querySelector('.page');
  el.style.setProperty('--note-size', '16px');
  el.dataset.font = 'sans';
});
await wait(300);

// ---- folding and deleting the block above -----------------------------------------------------------------
await kit.fresh('Fold', [h('A map'), p('The rivers of the north.'), p(''), h('Next part'), p('Words below.')]);
await on();
let r = await word('rivers');
let below = [r.left + 420, r.bottom + 10];
await stroke(line(below, [below[0] + 150, below[1] + 10]), { kind: 'pen' });
let b = (await boxes())[0];
check('a box between two parts', b && (await doc()).findIndex((n) => n.type === 'drawing') < 4, JSON.stringify((await doc()).map((n) => n.type))); // prettier-ignore
await off();
const kept = JSON.stringify(b.attrs);
await page.locator('.note h2', { hasText: 'A map' }).click();
await page.keyboard.press('Control+.');
await wait(200);
check('folding the part hides the box and keeps it', (await page.locator('.drawing').isVisible()) === false && JSON.stringify((await boxes())[0].attrs) === kept); // prettier-ignore
await page.keyboard.press('Control+.');
await wait(200);
// Delete the paragraph above the box.
await page.evaluate(() => {
  const { editor } = document.querySelector('.note');
  const at = editor.state.doc.child(0).nodeSize;
  editor.view.dispatch(editor.state.tr.delete(at, at + editor.state.doc.child(1).nodeSize));
});
await wait(200);
check('deleting the block above keeps the box as it was', JSON.stringify((await boxes())[0]?.attrs) === kept);
await undo();
// A box drawn under a folded heading is seen.
await page.locator('.note h2', { hasText: 'Next part' }).click();
await page.keyboard.press('Control+.');
await wait(200);
await on();
r = await word('Next part');
await stroke(line([r.left, r.bottom + 100], [r.left + 90, r.bottom + 110]), { kind: 'pen' });
check('a box made under a folded heading is seen', (await boxes()).length === 2 && (await page.locator('.drawing').nth(1).isVisible()), JSON.stringify((await doc()).map((n) => n.type))); // prettier-ignore
await off();

// ---- an empty note ------------------------------------------------------------------------------------
await kit.fresh('Empty', [p('')]);
await on();
const e = await rect('.note');
await one(
  'in an empty note a stroke makes a box at the top',
  () => stroke(line([e.left + 40, e.top + 60], [e.left + 140, e.top + 90]), { kind: 'pen' }),
  async () => (await doc())[0].type === 'drawing',
);
await off();

// ---- Insert, Drawing; picking a box up -----------------------------------------------------------------
await kit.fresh('Insert', [p('Alpha beta gamma.'), p('Delta epsilon.')]);
await kit.caret(6);
await one(
  'Insert, Drawing puts a box after the line of the caret, and the pen is on',
  async () => {
    await page.locator('.toolbar > button', { hasText: 'Insert' }).click();
    await page.locator('[role="menu"][aria-label="Insert"] .menu-label', { hasText: /^Drawing$/ }).click();
    await wait(200);
  },
  async () => (await doc())[1].type === 'drawing' && (await page.locator('.pen-bar').count()) === 1,
);
await off();
await page.locator('.note p', { hasText: 'Delta' }).click();
await page.keyboard.press('End');
await page.locator('.toolbar > button', { hasText: 'Insert' }).click();
await page.locator('[role="menu"][aria-label="Insert"] .menu-label', { hasText: /^Drawing$/ }).click();
await wait(200);
await off();
let at = await rect('.drawing');
await page.mouse.click(at.left + 100, at.top + 60);
await wait(200);
check('a press chooses the box', (await page.locator('.drawing.ProseMirror-selectednode').count()) === 1 && (await page.locator('.drawing-bar').count()) === 1); // prettier-ignore
await page.mouse.dblclick(at.left + 100, at.top + 60);
await wait(200);
check('two presses switch the pen on in it', (await page.locator('.pen-bar').count()) === 1);
await stroke(line([at.left + 40, at.top + 60], [at.left + 160, at.top + 80]), { kind: 'mouse' });
check('and it draws in it', (await boxes())[0].attrs.ink.length === 1);
await off();
await kit.end();
