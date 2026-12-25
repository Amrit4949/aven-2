/* npm run test:app: "Edit drawing" on the drawings of the old Aven, wherever they stand. The picture's file and the
   strokes kept beside it stay as they are, byte for byte, and one undo brings the picture back. Also a drawing box
   that is damaged: the words round it are shown and can be written in. */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { tsImport } from 'tsx/esm/api';
import { line, p, packPoints, startPen, t } from './penKit.mjs';

const { drawingAsSvg } = await tsImport('../../src/main/old/files.ts', import.meta.url);
const { kit, page, check, wait, json, doc, on, off, stroke, rect, undo, boxes } = await startPen();
const files = path.join(kit.profile, 'Library', 'files');
/** Every file of the library with its bytes, and every row of `files` and `legacy`. */
const kept = () => {
  const list = readdirSync(files, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => path.join(f.parentPath, f.name))
    .toSorted()
    .map((f) => `${path.relative(files, f)} ${createHash('sha256').update(readFileSync(f)).digest('hex')}`);
  return JSON.stringify([list, kit.sql('SELECT * FROM files ORDER BY id'), kit.sql('SELECT * FROM legacy')]); // prettier-ignore
};
const strokes = Array.from({ length: 12 }, (_, i) => ({
  tool: i % 4 ? 'pen' : 'highlighter',
  colour: ['blue', 'red', 'green'][i % 3],
  size: 1 + (i % 3),
  // Some leave the sheet at the left and at the foot.
  pts: packPoints(Array.from({ length: 30 }, (_, k) => ({ x: i * 30 - 12 + k * 3, y: 20 + i * 27 + Math.sin(k) * 8, p: 0.5 })), 10), // prettier-ignore
}));
const made = drawingAsSvg({ id: 'old-drawing-2', kind: 'drawing', width: 400, height: 300, strokes });
const { id: file } = await page.evaluate(
  ([bytes]) => window.aven.ask('file.add', [new Uint8Array(bytes), 'Drawing']),
  [[...made.bytes]],
);
const db = new DatabaseSync(path.join(kit.profile, 'Library', 'library.db'));
db.exec('PRAGMA busy_timeout = 5000');
db.prepare('UPDATE files SET data = ? WHERE id = ?').run(JSON.stringify(made.info.data), file);
db.close();

const pic = (attrs = {}) => ({ type: 'picture', attrs: { id: file, caption: '', width: 50, ...attrs } });
const para = (...content) => ({ type: 'paragraph', content });
const cell = (...content) => ({ type: 'tableCell', content });
const PLACES = {
  'alone in a line': [para(pic())],
  'before words': [para(pic(), t(' words after'))],
  'after words': [para(t('words before '), pic())],
  'between words, with a caption': [para(t('words before '), pic({ caption: 'नक्शा' }), t(' words after'))],
  'in a heading': [{ type: 'heading', attrs: { level: 2 }, content: [t('A heading '), pic(), t(' goes on')] }],
  'in a bullet': [{ type: 'bulletList', content: [{ type: 'listItem', content: [para(t('bullet '), pic(), t(' end'))] }] }], // prettier-ignore
  'alone in a bullet': [{ type: 'bulletList', content: [{ type: 'listItem', content: [para(pic())] }] }],
  'in a tick list': [{ type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: true }, content: [para(pic(), t('task'))] }] }], // prettier-ignore
  'in a cell': [{ type: 'table', content: [{ type: 'tableRow', content: [cell(para(t('cell '), pic())), cell(p('other'))] }] }], // prettier-ignore
  'in a quote': [{ type: 'blockquote', content: [para(t('quoted '), pic(), t(' words'))] }],
};
const wordsOf = (content) => {
  let out = '';
  const see = (n) => {
    out += n.text ?? n.attrs?.caption ?? '';
    n.content?.forEach(see);
  };
  content.forEach(see);
  return out.replace(/\s+/g, '');
};
const boxesIn = (content) => content.flatMap((n) => (n.type === 'drawing' ? [n] : boxesIn(n.content ?? [])));
const was = kept();
for (const [name, content] of Object.entries(PLACES)) {
  await kit.fresh(`Old ${name}`, [p('Top.'), ...content, p('End.')]);
  const before = await json();
  await page.locator('.note .pic').first().click({ button: 'right' });
  await page.locator('.menu-label', { hasText: 'Edit drawing' }).click();
  await wait(250);
  const now = await doc();
  const found = boxesIn(now);
  check(
    `${name}: a box with all twelve strokes, and every word`,
    found.length === 1 && found[0].attrs.ink.length === 12 && wordsOf(now) === wordsOf(JSON.parse(before).content),
    `${found.length} ${wordsOf(now)}`,
  );
  await undo();
  check(`${name}: one undo makes it the picture again`, (await json()) === before, await json());
}
// Drawn in, saved, and the file still is what it was.
await page.locator('.note .pic').first().click({ button: 'right' });
await page.locator('.menu-label', { hasText: 'Edit drawing' }).click();
await wait(250);
await on();
const at = await rect('.drawing-ink');
await stroke(line([at.left + 40, at.top + 30], [at.left + 90, at.top + 40]), { kind: 'pen' });
await off();
await kit.saved();
check('a line more is in the box', boxesIn(await doc())[0].attrs.ink.length === 13);
check('the old files, their data and the old records are as they were, byte for byte', kept() === was);

// ---- a box that is damaged ------------------------------------------------------------------------------------
const good = { tool: 'pen', size: 1, color: 'red', pts: packPoints([{ x: 100, y: 50, p: 0.5 }, { x: 300, y: 90, p: 0.5 }], 10) }; // prettier-ignore
const bad = [{ ...good, pts: '%%%' }, {}, null, { ...good, size: 9 }];
await kit.fresh('Damaged', [
  { type: 'drawing', attrs: { height: -5, paper: 'zebra', ink: [...bad, good] } },
  p('Words after it.'),
]);
check('a damaged box does not keep the note from opening', (await page.locator('.note p').last().textContent()) === 'Words after it.'); // prettier-ignore
check('what can be read of it is drawn', (await page.locator('.drawing-ink g path').count()) === 1);
await page.keyboard.type(' More');
check('and the words can be written in', (await page.locator('.note p').last().textContent()) === 'Words after it. More'); // prettier-ignore
await on();
const box = await rect('.drawing-ink');
await stroke(line([box.left + 40, box.top + 90], [box.left + 90, box.top + 95]), { kind: 'pen' });
await kit.saved();
check('a new line goes into it, and the damaged ones are kept', (await boxes())[0].attrs.ink.length === 6);
await off();
await kit.end();
