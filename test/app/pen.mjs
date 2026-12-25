/* npm run test:app: the pen and the drawing box, with pointer events of all three kinds. A finger draws until a
   pen was seen; after that it scrolls, and a palm does nothing. The events are made by the test: a real pen, a
   palm and a finger on a screen are not proven by it. */
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { tsImport } from 'tsx/esm/api';
import { start, until } from './pasteKit.mjs';
import { pngOf } from '../fixtures/pictures.ts';

const { drawingAsSvg } = await tsImport('../../src/main/old/files.ts', import.meta.url);
const { packPoints, unpackPoints } = await tsImport('../../src/shared/ink/points.ts', import.meta.url);

const kit = await start();
const { page, app, check, wait } = kit;
const cdp = await page.context().newCDPSession(page);
const t = (text) => ({ type: 'text', text });
const p = (text) => (text ? { type: 'paragraph', content: [t(text)] } : { type: 'paragraph' });
const h = (text) => ({ type: 'heading', attrs: { level: 2 }, content: [t(text)] });

// ---- pointers -----------------------------------------------------------------------------------------
const pen = (type, [x, y], more = {}) =>
  cdp.send('Input.dispatchMouseEvent', { type, x, y, pointerType: 'pen', button: 'left', buttons: 1, force: 0.5, ...more }); // prettier-ignore
const finger = (type, at) =>
  cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ x: at[0], y: at[1], id: 1, force: 0.5 }] : [] });
/** Points between two places. */
const line = (from, to, n = 12) =>
  Array.from({ length: n + 1 }, (_, i) => [from[0] + ((to[0] - from[0]) * i) / n, from[1] + ((to[1] - from[1]) * i) / n]); // prettier-ignore
async function stroke(points, { kind = 'mouse', shift = false } = {}) {
  const [first, ...rest] = points;
  const last = points.at(-1);
  if (kind === 'mouse') {
    await page.mouse.move(...first);
    if (shift) await page.keyboard.down('Shift');
    await page.mouse.down();
    for (const at of rest) await page.mouse.move(...at);
    await page.mouse.up();
    if (shift) await page.keyboard.up('Shift');
  } else if (kind === 'pen') {
    const modifiers = shift ? 8 : 0;
    await pen('mousePressed', first, { modifiers, clickCount: 1 });
    for (const at of rest) await pen('mouseMoved', at, { modifiers });
    await pen('mouseReleased', last, { modifiers, buttons: 0, clickCount: 1 });
  } else {
    await finger('touchStart', first);
    for (const at of rest) await finger('touchMove', at);
    await finger('touchEnd');
  }
  await wait(80);
}
/** The other end of a pen, which no tool of the test can turn: the events are made in the page. */
const turned = (points) =>
  page.evaluate((points) => {
    const sheet = document.querySelector('.pen-layer');
    const send = (type, [x, y], buttons) =>
      sheet.dispatchEvent(new PointerEvent(type, { pointerId: 9, pointerType: 'pen', clientX: x, clientY: y, button: type === 'pointermove' ? -1 : 5, buttons, bubbles: true })); // prettier-ignore
    send('pointerdown', points[0], 32);
    for (const at of points.slice(1)) send('pointermove', at, 32);
    send('pointerup', points.at(-1), 0);
  }, points);

// ---- what is there ------------------------------------------------------------------------------------
const json = () => page.evaluate(() => JSON.stringify(document.querySelector('.note').editor.getJSON()));
const doc = async () => JSON.parse(await json()).content;
const boxes = async () => (await doc()).filter((n) => n.type === 'drawing');
const word = (text) =>
  page.evaluate((text) => {
    const walk = document.createTreeWalker(document.querySelector('.note'), NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const i = n.data.indexOf(text);
      if (i < 0) continue;
      const range = document.createRange();
      range.setStart(n, i);
      range.setEnd(n, i + text.length);
      const r = range.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, mid: (r.top + r.bottom) / 2 };
    }
    return null;
  }, text);
const rect = (css, n = 0) =>
  page.evaluate(([css, n]) => {
    const r = document.querySelectorAll(css)[n]?.getBoundingClientRect();
    return r && { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
  }, [css, n]); // prettier-ignore
const marks = async (type) => {
  const out = [];
  const see = (n) => {
    for (const m of n.marks ?? []) if (m.type === type) out.push({ ...m.attrs, text: n.text });
    n.content?.forEach(see);
  };
  (await doc()).forEach(see);
  return out;
};
const on = async () => {
  if (!(await page.locator('.pen-bar').count())) await page.keyboard.press('Control+Shift+D');
  await wait(100);
};
const off = async () => {
  if (await page.locator('.pen-bar').count()) await page.keyboard.press('Escape');
  await wait(100);
};
const tool = (name) => page.locator('.pen-bar').getByRole('button', { name, exact: true }).click();
const undo = async () => {
  await page.keyboard.press('Control+z');
  await wait(80);
};
/** Does `act`, checks `ok` of it, and that one undo brings back exactly what was there. */
async function one(name, act, ok) {
  const before = await json();
  await act();
  await wait(80);
  const changed = (await json()) !== before;
  const good = changed && (await ok());
  const after = await json();
  await undo();
  const back = (await json()) === before;
  check(`${name}, and one undo`, good && back, !changed ? 'nothing changed' : !good ? after.slice(0, 700) : `after undo: ${(await json()).slice(0, 700)}`); // prettier-ignore
}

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
    const c = await word('Constitution of India');
    const p2 = await word('Part Three');
    await stroke(line([p2.right + 100, p2.mid], [p2.right + 120, p2.mid + 8]), { kind: 'pen' });
    void c;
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
      document.body.offsetHeight;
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

// ---- its menu and its lower edge ------------------------------------------------------------------------
const menu = async (label) => {
  const at = await rect('.drawing');
  await page.mouse.click(at.left + 200, at.top + 30, { button: 'right' });
  await page.locator('[role="menu"][aria-label="Drawing"] .menu-label', { hasText: new RegExp(`^${label}$`) }).click();
  await wait(200);
};
await one('paper: Grid', () => menu('Grid paper'), async () => (await boxes())[0].attrs.paper === 'grid' && (await page.locator('.drawing-paper').getAttribute('d')).includes('V')); // prettier-ignore
await one(
  'Clear',
  () => menu('Clear'),
  async () => (await boxes())[0].attrs.ink.length === 0,
);
await one(
  'Delete',
  () => menu('Delete'),
  async () => (await boxes()).length === 0,
);
before = await json();
await kit.clear();
await menu('Copy as picture');
const copied = await until(() => app.evaluate(async ({ clipboard }) => (await clipboard.read()).some((i) => i.types.includes('image/png')))); // prettier-ignore
check('Copy as picture puts a picture on the clipboard, and changes nothing', copied && (await json()) === before);
const saveTo = path.join(kit.profile, 'saved.png');
await app.evaluate(({ dialog }, to) => {
  dialog.showSaveDialog = async () => ({ canceled: false, filePath: to });
}, saveTo);
await menu('Save as picture…');
const { readFileSync, existsSync } = await import('node:fs');
check('Save as picture writes a PNG, and changes nothing', (await until(() => existsSync(saveTo))) && readFileSync(saveTo).subarray(1, 4).toString() === 'PNG' && (await json()) === before); // prettier-ignore
await on();
await menu('Ruled paper');
check('the menu works while the pen is on', (await boxes())[0].attrs.paper === 'ruled');
await undo();
// The lower edge.
for (const pen of [false, true]) {
  if (pen) await on();
  else await off();
  at = await rect('.drawing');
  const stroke0 = await rect('.drawing-ink g path');
  const h0 = (await boxes())[0].attrs.height;
  const grab = async () => {
    const g = await rect('.drawing-grab');
    return [g.left + g.width / 2, g.top + g.height / 2];
  };
  await one(
    `the lower edge is dragged down, pen ${pen ? 'on' : 'off'}`,
    async () => {
      const from = await grab();
      await stroke(line(from, [from[0], from[1] + 60]), { kind: 'mouse' });
    },
    async () => (await boxes())[0].attrs.height > h0 + 50,
  );
  await one(
    `and up, but not above the lowest stroke`,
    async () => {
      const from = await grab();
      await stroke(line(from, [from[0], at.top - 100]), { kind: 'mouse' });
    },
    async () => {
      const now = await rect('.drawing-ink');
      return (await boxes())[0].attrs.height < h0 && now.bottom > stroke0.bottom;
    },
  );
}
await off();

// ---- hiding and clearing pen marks ----------------------------------------------------------------------
await kit.fresh('Marks', [
  p('Alpha beta gamma delta epsilon.'),
  { type: 'paragraph', content: [{ type: 'text', text: 'kept highlight', marks: [{ type: 'highlight', attrs: { color: 'yellow' } }] }] }, // prettier-ignore
  p('Zeta eta.'),
]);
await on();
w = await word('beta');
await stroke(line([w.left, w.bottom + 2], [w.right, w.bottom + 3]), { kind: 'pen' });
w = await word('delta');
await stroke(
  [
    [w.left + 4, w.mid - 4],
    [w.left + 8, w.mid + 4],
    [w.left + 18, w.mid - 10],
  ],
  { kind: 'pen' },
);
await off();
await kit.saved();
const snap = kit.snapshot();
const json0 = await json();
const rows = async () => {
  await page.locator('.note-top [aria-label="Note options"]').click();
  return page.locator('[role="menu"][aria-label="Actions"] .menu-label').allTextContents();
};
check('Note options offers Hide pen marks and Clear pen marks', (await rows()).includes('Hide pen marks') && (await page.locator('.menu-label', { hasText: 'Clear pen marks' }).count()) === 1); // prettier-ignore
await page.locator('.menu-label', { hasText: 'Hide pen marks' }).click();
await wait(300);
const hidden = () =>
  page.evaluate(() => {
    const u = document.querySelector('.note u[data-line]');
    const ink = document.querySelector('.note .ink');
    return getComputedStyle(u).textDecorationLine === 'none' && getComputedStyle(ink, '::before').display === 'none';
  });
check('the underline and the tick are hidden', await hidden());
check('the highlight is not', await page.locator('.note mark').isVisible());
await wait(900);
check('hiding changed no doc, rev, time or version', kit.snapshot() === snap && (await json()) === json0);
check('the foot says they are hidden', (await page.locator('.note-foot').textContent()).includes('Pen marks hidden'));
await on();
w = await word('Zeta');
await stroke(line([w.left, w.bottom + 2], [w.right, w.bottom + 3]), { kind: 'pen' });
check('while hidden nothing is drawn on the words', (await json()) === json0 && (await kit.says('Pen marks are hidden'))); // prettier-ignore
await tool('Eraser');
w = await word('beta');
await stroke(line([w.left + 2, w.bottom], [w.right - 2, w.bottom + 2]), { kind: 'pen' });
check('and nothing hidden is rubbed out', (await json()) === json0);
await page.locator('.pen-bar [aria-label="Hide pen marks"]').click();
await wait(200);
check('the pen bar shows them again', !(await hidden()));
await tool('Pen');
await off();
await page.locator('.note-top [aria-label="Note options"]').click();
await page.locator('.menu-label', { hasText: 'Clear pen marks' }).click();
await wait(200);
check('Clear pen marks takes them off, and keeps the highlight', (await marks('ink')).length === 0 && (await marks('underline')).length === 0 && (await marks('highlight')).length === 1); // prettier-ignore
await undo();
check('one undo brings them back exactly', (await json()) === json0);
// A new visit starts with the marks shown.
await page.locator('.note-top [aria-label="Note options"]').click();
await page.locator('.menu-label', { hasText: 'Hide pen marks' }).click();
await kit.open('Insert');
await kit.open('Marks');
check('another visit shows the marks', !(await hidden()));

// ---- words come first beside a box ----------------------------------------------------------------------
const box1 = (over = {}) => ({ type: 'drawing', attrs: { height: 200, paper: 'blank', ink: [{ tool: 'pen', size: 1, color: 'red', pts: packPoints([{ x: 100, y: 50, p: 0.5 }, { x: 300, y: 90, p: 0.5 }], 10) }], ...over } }); // prettier-ignore
const around = [p('Words before the box.'), box1(), p('Words after the box.')];
const textOf = async () => (await doc()).map((n) => (n.type === 'drawing' ? `[box ${n.attrs.ink.length}]` : (n.content ?? []).map((c) => c.text).join(''))).join('|'); // prettier-ignore
const start0 = 'Words before the box.|[box 1]|Words after the box.';
await kit.fresh('Words', around);
const bidOfBox = (await boxes())[0].attrs.bid;
const places = async () => {
  const found = await page.evaluate(() => {
    const { editor } = document.querySelector('.note');
    const out = [];
    editor.state.doc.forEach((n, pos) => n.isTextblock && out.push([pos + 1, pos + 1 + n.content.size]));
    return out;
  });
  return { endBefore: found[0][1], startAfter: found[1][0] };
};
const chosenBox = () => page.evaluate(() => document.querySelector('.note').editor.state.selection.node?.type.name);
/** Presses keys at a place; the words and the box must be there as they were, and one undo for each change. */
async function keys(name, where, press, expect) {
  const { endBefore, startAfter } = await places();
  await kit.caret(where === 'after' ? startAfter : endBefore);
  const before = await json();
  for (const key of press) {
    await page.keyboard.press(key);
    await wait(60);
  }
  const now = await textOf();
  const good = now === expect.text && (await chosenBox()) === expect.chosen;
  const after = await json();
  if (after !== before) await undo();
  check(`${name}${after === before ? '' : ', and one undo'}`, good && (await json()) === before, `${now} chosen ${await chosenBox()}`); // prettier-ignore
}
const stays = { text: start0, chosen: 'drawing' };
for (const key of ['Backspace', 'Control+Backspace', 'Shift+Backspace'])
  await keys(`${key} at the start of the line after a box chooses it, takes nothing`, 'after', [key], stays);
for (const key of ['Delete', 'Control+Delete'])
  await keys(`${key} at the end of the line before a box chooses it`, 'before', [key], stays);
await keys('a second Backspace takes the chosen box, and nothing else', 'after', ['Backspace', 'Backspace'], {
  text: 'Words before the box.|Words after the box.',
});
await keys('a letter with the box chosen goes after it', 'after', ['Backspace', 'x'], {
  text: 'Words before the box.|[box 1]|x|Words after the box.',
});
await keys('Shift+Enter with the box chosen does not replace it', 'after', ['Backspace', 'Shift+Enter'], {
  text: 'Words before the box.|[box 1]||Words after the box.',
});
await keys('Enter with the box chosen keeps it', 'after', ['Backspace', 'Enter'], {
  text: 'Words before the box.|[box 1]||Words after the box.',
});
await keys('Enter before a box', 'before', ['Enter'], { text: 'Words before the box.||[box 1]|Words after the box.' });
await keys('Enter after a box', 'after', ['Enter'], { text: 'Words before the box.|[box 1]||Words after the box.' });
await keys('a letter after a box', 'after', ['y'], { text: 'Words before the box.|[box 1]|yWords after the box.' });
await keys('a letter before a box', 'before', ['y'], { text: 'Words before the box.y|[box 1]|Words after the box.' });

// Cut, copy, paste.
const choose = async () => {
  const at = await rect('.drawing');
  await page.mouse.click(at.left + 100, at.top + 100);
  await wait(150);
};
await kit.clear();
await choose();
await one('Ctrl+X takes the box', () => page.keyboard.press('Control+x'), async () => (await textOf()) === 'Words before the box.|Words after the box.'); // prettier-ignore
await page.keyboard.press('Control+x');
await wait(100);
await kit.caret((await places()).startAfter - 0);
const cut = await json();
await page.keyboard.press('Control+v');
await wait(200);
check('Ctrl+V puts it back, with its strokes', (await textOf()).includes('[box 1]') && (await boxes())[0].attrs.ink.length === 1, await textOf()); // prettier-ignore
await undo();
check('and one undo takes it out again', (await json()) === cut);
await undo();
check('and another gives it back as it was', (await textOf()) === start0 && (await boxes())[0].attrs.bid === bidOfBox);
await choose();
await page.keyboard.press('Control+c');
await wait(300);
await one(
  'Ctrl+V with the box chosen makes a second one after it, never over it',
  () => page.keyboard.press('Control+v'),
  async () => {
    const found = await boxes();
    return (await textOf()) === 'Words before the box.|[box 1]|[box 1]|Words after the box.' && found[0].attrs.bid !== found[1].attrs.bid; // prettier-ignore
  },
);
const html = await app.evaluate(async ({ clipboard }) => {
  const [item] = await clipboard.read();
  return (await item.getType('text/html')).text();
});
check('what was copied is a picture for other programs too', /<img[^>]+data:image\/png/.test(html));
// A box pasted into the visible line of a hidden answer stands above it.
await kit.fresh('Hidden', [
  p('Top.'),
  { type: 'details', content: [{ type: 'detailsSummary', content: [t('Question?')] }, { type: 'detailsContent', content: [p('Answer.')] }] }, // prettier-ignore
  p(''),
]);
await page.evaluate(() => {
  const { editor } = document.querySelector('.note');
  let at;
  editor.state.doc.descendants((n, pos) => {
    if (n.type.name === 'detailsSummary') at = pos + 4;
  });
  editor.view.focus();
  editor.commands.setTextSelection(at);
});
await one(
  'a box pasted into the visible line of a hidden answer stands above the answer',
  () => page.keyboard.press('Control+v'),
  async () => {
    const content = await doc();
    const i = content.findIndex((n) => n.type === 'details');
    return content[i - 1]?.type === 'drawing' && content[i].content[0].content[0].text === 'Question?';
  },
);

// Dragging it.
await kit.fresh('Drag', [p('First line.'), box1(), p('Second line.'), p('Third line.')]);
await one(
  'a box is dragged below another line',
  async () => {
    const from = await rect('.drawing');
    const to = await word('Third line.');
    await page.mouse.move(from.left + 100, from.top + 100);
    await page.mouse.down();
    await page.mouse.move(from.left + 110, from.top + 120, { steps: 4 });
    await page.mouse.move(to.left + 10, to.bottom - 2, { steps: 12 });
    await page.mouse.up();
    await wait(300);
  },
  async () => {
    const now = await textOf();
    return now.indexOf('[box 1]') > now.indexOf('Second line.') && now.replace('|[box 1]', '') === 'First line.|Second line.|Third line.|'; // prettier-ignore
  },
);

// An empty box with nothing else is not an empty note.
const only = await kit.make('', [box1({ ink: [] })]);
await page.evaluate((id) => window.aven.call('trashIfEmpty', [id]), only);
check('a note with only a drawing box is not thrown away as empty', kit.one('SELECT trashedAt FROM notes WHERE id = ?', only).trashedAt === null); // prettier-ignore

// ---- old drawings ------------------------------------------------------------------------------------
const strokes = [
  { tool: 'pen', colour: 'blue', size: 2, pts: packPoints([{ x: 40, y: 30, p: 0.5 }, { x: 360, y: 250, p: 0.5 }], 10) }, // prettier-ignore
  { tool: 'highlighter', colour: 'red', size: 1, pts: packPoints([{ x: 50, y: 200, p: 0.5 }, { x: 300, y: 205, p: 0.5 }], 10) }, // prettier-ignore
];
const made = drawingAsSvg({ id: 'old-drawing-1', kind: 'drawing', width: 400, height: 300, strokes });
const kept1 = await page.evaluate(
  ([bytes]) => window.aven.ask('file.add', [new Uint8Array(bytes), 'Drawing']),
  [[...made.bytes]],
);
const db = new DatabaseSync(path.join(kit.profile, 'Library', 'library.db'));
db.exec('PRAGMA busy_timeout = 5000');
db.prepare('UPDATE files SET data = ? WHERE id = ?').run(JSON.stringify(made.info.data), kept1.id);
db.close();
const over = { tool: 'pen', size: 1, color: 'green', pts: packPoints([{ x: 10, y: 10, p: 0.5 }, { x: 60, y: 20, p: 0.5 }], 10) }; // prettier-ignore
const picture = (attrs) => ({ type: 'picture', attrs: { id: kept1.id, caption: '', width: 50, ...attrs } });
const oldId = await kit.make('Old', [
  { type: 'paragraph', content: [t('Before the drawing '), picture({ caption: 'A caption', ink: [over] }), t(' after it.')] }, // prettier-ignore
  p('End.'),
]);
await kit.open('Old');
const fileBytes = () => kit.one('SELECT id, size, data FROM files WHERE id = ?', kept1.id);
const wasFile = JSON.stringify(fileBytes());
const ask = async () => {
  await page.locator('.note .pic').click({ button: 'right' });
  await wait(300);
};
await ask();
check('the menu of an old drawing offers Edit drawing', (await page.locator('.menu-label', { hasText: 'Edit drawing' }).count()) === 1); // prettier-ignore
await page.keyboard.press('Escape');
await one(
  'Edit drawing makes it a box with its strokes, the words and the caption kept',
  async () => {
    await ask();
    await page.locator('.menu-label', { hasText: 'Edit drawing' }).click();
    await wait(300);
  },
  async () => {
    const content = await doc();
    const box = content.find((n) => n.type === 'drawing');
    const text = (await textOf()).replace(/\|+$/, '');
    const pts = unpackPoints(box.attrs.ink[0].pts, 10);
    return text === 'Before the drawing |[box 3]|A caption| after it.|End.' && Math.abs(box.attrs.height - 750) <= 1 && Math.abs(pts[0].x - 100) < 0.2 && box.attrs.ink[2].color === 'green'; // prettier-ignore
  },
);
check('the file of the old picture is as it was', JSON.stringify(fileBytes()) === wasFile);
await wait(900);
check('and the note is as it was', JSON.stringify(kit.doc(oldId)) === JSON.stringify(await doc()));
// An ordinary picture has no such row.
const plain = await kit.app.evaluate(() => 0);
void plain;
const other = await page.evaluate(
  ([bytes]) => window.aven.ask('file.add', [new Uint8Array(bytes), 'x.png']),
  [[...pngOf(60, 60)]],
);
await kit.fresh('Plain', [{ type: 'paragraph', content: [{ type: 'picture', attrs: { id: other.id, caption: '' } }] }]);
await ask();
check('an ordinary picture has no Edit drawing', (await page.locator('.menu-label', { hasText: 'Edit drawing' }).count()) === 0); // prettier-ignore
await page.keyboard.press('Escape');

// ---- ink on a picture ---------------------------------------------------------------------------------
await on();
const pic = await rect('.note .pic img');
await one(
  'a stroke on a picture stays on the picture',
  () => stroke(line([pic.left + 5, pic.top + 5], [pic.right - 5, pic.bottom - 5]), { kind: 'pen' }),
  async () => (await doc())[0].content[0].attrs.ink?.length === 1,
);
await off();
writeFileSync(path.join(kit.profile, 'done'), '');
await kit.end();
