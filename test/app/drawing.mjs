/* npm run test:app: what is done with a drawing box and with pen marks: menu, lower edge, hiding and clearing,
   words beside a box, cut, copy, paste and drag, and old drawings. */
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { tsImport } from 'tsx/esm/api';
import { pngOf } from '../fixtures/pictures.ts';
import { line, p, packPoints, startPen, t, unpackPoints, until } from './penKit.mjs';

const { drawingAsSvg } = await tsImport('../../src/main/old/files.ts', import.meta.url);
const { kit, page, app, check, wait, stroke, json, doc, boxes, word, rect, marks, on, off, tool, undo, one } =
  await startPen();

const box1 = (over = {}) => ({ type: 'drawing', attrs: { height: 200, paper: 'blank', ink: [{ tool: 'pen', size: 1, color: 'red', pts: packPoints([{ x: 100, y: 50, p: 0.5 }, { x: 300, y: 90, p: 0.5 }], 10) }], ...over } }); // prettier-ignore
await kit.fresh('Insert', [box1({ height: 260 }), p('')]);
// A note that begins with a box: it opens with nothing chosen, and one press chooses the box.
await kit.make('Elsewhere', [p('other words')]);
await kit.open('Elsewhere');
await page.locator('.side-label', { hasText: /^Notes$/ }).click();
await page.locator('.list-row', { hasText: 'Insert' }).first().click();
await wait(600);
const chosenNow = () =>
  page.evaluate(() => document.querySelector('.note').editor.state.selection.node?.type.name ?? '');
check('a note that begins with a box opens with the box not chosen', (await chosenNow()) === '', await chosenNow());
const first = await rect('.drawing');
await page.mouse.click(first.left + 100, first.top + 60);
await wait(200);
check('and one press chooses it', (await page.locator('.drawing.ProseMirror-selectednode').count()) === 1);
// The bar over the box lies over the title, as a picture's bar does: the keys are sent there instead.
await page.locator('.note-title').focus();
await page.mouse.click(first.left + 100, first.top + 60);
await wait(200);
check('also after the keys were in the title', (await page.locator('.drawing.ProseMirror-selectednode').count()) === 1);
await page.keyboard.press('Home');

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
let before = await json();
await kit.clear();
await menu('Copy as picture');
const copied = await until(() => app.evaluate(async ({ clipboard }) => (await clipboard.read()).some((i) => i.types.includes('image/png')))); // prettier-ignore
check('Copy as picture puts a picture on the clipboard, and changes nothing', copied && (await json()) === before);
const saveTo = path.join(kit.profile, 'saved.png');
await app.evaluate(({ dialog }, to) => {
  dialog.showSaveDialog = async () => ({ canceled: false, filePath: to });
}, saveTo);
await menu('Save as picture…');
check('Save as picture writes a PNG, and changes nothing', (await until(() => existsSync(saveTo))) && readFileSync(saveTo).subarray(1, 4).toString() === 'PNG' && (await json()) === before); // prettier-ignore
await on();
await menu('Ruled paper');
check('the menu works while the pen is on', (await boxes())[0].attrs.paper === 'ruled');
await undo();
// The lower edge.
let at;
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
let w = await word('beta');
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
check('what takes all marks off says so in words, and is no second eraser', (await page.locator('.pen-bar button', { hasText: 'Clear pen marks' }).count()) === 1); // prettier-ignore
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
// Other things pasted with a box chosen go after it too, in one step.
for (const [what, fill, expect] of [
  ['a line of text', () => kit.copyText('pasted line'), 'pasted line'],
  ['two lines of text', () => kit.copyText('one\ntwo'), 'one|two'],
  [
    'a page from the web',
    () => kit.copyHtml('<p>from <b>elsewhere</b></p><p>more</p>', 'from elsewhere\nmore'),
    'from |more',
  ],
]) {
  await choose();
  await fill();
  await one(
    `${what}, pasted with the box chosen, goes after it`,
    () => page.keyboard.press('Control+v'),
    async () => (await boxes()).length === 1 && (await textOf()).startsWith(`Words before the box.|[box 1]|${expect.split('|')[0]}`) && (await textOf()).endsWith('Words after the box.'), // prettier-ignore
  );
}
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
    return now === 'First line.|Second line.|[box 1]|Third line.';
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
// ---- copied whole and pasted: every box comes over as it was --------------------------------------------
const place = (content) => ({ type: 'listItem', content });
const everywhere = [
  p('Start.'),
  box1({ paper: 'grid' }),
  { type: 'bulletList', content: [place([p('In a list'), box1({ paper: 'ruled' })])] },
  { type: 'blockquote', content: [p('Quoted'), box1()] },
  { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [p('cell'), box1()] }, { type: 'tableCell', content: [p('other')] }] }] }, // prettier-ignore
  { type: 'details', content: [{ type: 'detailsSummary', content: [t('Q?')] }, { type: 'detailsContent', content: [box1({ ink: [] })] }] }, // prettier-ignore
  p('End.'),
];
await kit.fresh('Everywhere', everywhere);
const shape = async () => JSON.stringify(await doc(), (key, value) => (key === 'bid' || key === 'colwidth' ? undefined : value)); // prettier-ignore
const whole = await shape();
await kit.clear();
await page.keyboard.press('Control+a');
await page.keyboard.press('Control+c');
await wait(400);
await kit.fresh('Into', [p('')]);
await page.keyboard.press('Control+v');
await wait(400);
const pasted = await shape();
const bare = (json) => JSON.parse(json).filter((n) => !(n.type === 'paragraph' && !n.content));
check('a note with boxes in every place, copied whole and pasted, is the same', JSON.stringify(bare(pasted)) === JSON.stringify(bare(whole)), `${whole}\n  ${pasted}`); // prettier-ignore

// ---- the pen's bar fits a narrow window ------------------------------------------------------------------
await on();
for (const width of [683, 480]) {
  await app.evaluate(({ BrowserWindow }, w) => BrowserWindow.getAllWindows()[0].setSize(w, 860), width);
  await wait(400);
  const fits = await page.evaluate(() => {
    const bar = document.querySelector('.pen-bar');
    const done = [...bar.querySelectorAll('button')].at(-1).getBoundingClientRect();
    return bar.scrollWidth <= bar.clientWidth && done.right <= bar.getBoundingClientRect().right;
  });
  check(`at ${width} px the pen's bar is one row and "Done" is whole`, fits);
  await page.locator('.pen-bar [aria-label="More pen tools"]').click();
  check('and what did not fit is under "More"', (await page.locator('.pen-more button').count()) > 0);
  await page.keyboard.press('Escape');
  await wait(150);
  check('Escape closes that, and the pen stays on', (await page.locator('.pen-bar').count()) === 1 && (await page.locator('.pen-more').count()) === 0); // prettier-ignore
}
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1360, 860));
await off();
await kit.end();
