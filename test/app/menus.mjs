/* npm run test:app: every menu on something in a note, opened while the keys are in no field at all, as after a press
   beside the note. Each line of it is pressed. What changes the note is taken back by the next Ctrl+Z, to the letter,
   and the page stays where it was scrolled to; what only looks changes nothing. The note is made up. */
import { start } from './pasteKit.mjs';
import { png } from '../fixtures/incoming.mjs';

const kit = await start();
const { check, wait } = kit;
const { page } = kit;

// Nothing is opened, saved or printed for real: the dialogs of the system answer "no".
await kit.app.evaluate(({ dialog, shell }) => {
  dialog.showSaveDialog = async () => ({ canceled: true, filePath: '' });
  dialog.showOpenDialog = async () => ({ canceled: true, filePaths: [] });
  shell.openPath = async () => '';
  shell.openExternal = async () => undefined;
});
const file = (bytes, info) =>
  page.evaluate(
    ([bytes, info]) => window.aven.call('addFile', [Uint8Array.from(bytes), info]).then((f) => f.id),
    [[...bytes], info],
  );
const picture = await file(png(300, 200), { kind: 'picture', mime: 'image/png', width: 300, height: 200 });
const sound = await file(Buffer.from('made-up sound'), { kind: 'recording', name: 'Class', mime: 'audio/webm', seconds: 9 }); // prettier-ignore
const paper = await file(Buffer.from('made-up paper'), { kind: 'document', name: 'Outline.pdf', mime: 'application/pdf' }); // prettier-ignore
const film = await file(Buffer.from('made-up film'), { kind: 'document', name: 'Talk.mp4', mime: 'video/mp4' });

const t = (text, ...marks) => ({ type: 'text', text, ...(marks.length ? { marks } : {}) });
const p = (...content) => ({ type: 'paragraph', ...(content.length ? { content } : {}) });
const h = (level, text) => ({ type: 'heading', attrs: { level }, content: [t(text)] });
const lines = (n) => Array.from({ length: n }, (_, i) => p(t(`Line ${i + 1}: rain feeds the rivers of the plains.`)));
const cell = (text, type = 'tableCell') => ({ type, content: [p(t(text))] });
const row = (...words) => ({ type: 'tableRow', content: words.map((w) => cell(w)) });
const long = 'a long run of words that wants a wide column of its own, and a good deal more than that';
const around = (...blocks) => [...lines(14), ...blocks, ...lines(30)];

const notes = {
  Picture: around(p(t('A map: '), { type: 'picture', attrs: { id: picture, caption: 'rivers' } })),
  Recording: around(p({ type: 'recording', attrs: { id: sound, name: 'Class' } })),
  File: around(p(t('See '), { type: 'attachment', attrs: { id: paper, name: 'Outline.pdf' } })),
  Video: around(p({ type: 'video', attrs: { id: film, name: 'Talk.mp4', width: 60 } })),
  Drawing: around({ type: 'drawing', attrs: { height: 200, paper: 'ruled', ink: [] } }),
  'Contents options': [h(1, 'Rivers'), ...around({ type: 'contents', attrs: { look: 'numbers', depth: 3 } }), h(2, 'Delta')], // prettier-ignore
  Table: around({ type: 'table', content: [row('One', long, long), row('Four', long, long), row('Seven', 'x', 'y')] }),
  'Wider table': around({ type: 'table', attrs: { width: 180, wide: true }, content: [row('One', long, long), row('Four', long, long), row('Seven', 'x', 'y')] }), // prettier-ignore
  Words: around(p(t('a web address', { type: 'link', attrs: { href: 'https://example.org/' } }))),
};
/** How each menu is asked for: a right press on this, and then these lines that lead further in. */
const asked = [
  ['Picture', 'Picture', '.pic img'],
  ['Recording', 'Recording', '.rec-more'],
  ['File', 'File', '.file-chip button'],
  ['Video', 'Video', '.video'],
  ['Drawing', 'Drawing', '.drawing'],
  ['Contents options', 'Contents options', '.contents'],
  ['Contents options', 'Contents options', '.contents', 'Ground colour'],
  ['Contents options', 'Contents options', '.contents', 'Letter colour'],
  ['Table', 'Cell colour', 'td >> nth=4', 'Cell colour'],
  ['Table', 'Row', 'td >> nth=4', 'Row of the table'],
  ['Table', 'Row', 'td >> nth=4', 'Row of the table', 'Colour'],
  ['Table', 'Column', 'td >> nth=4', 'Column of the table'],
  ['Table', 'Column', 'td >> nth=4', 'Column of the table', 'Colour'],
  ['Wider table', 'Column', 'td >> nth=3', 'Column of the table'],
  ['Words', 'Words', 'a'],
];
/** Lines that go elsewhere, or ask for something first: pressed by other tests. */
const ELSEWHERE = ['Cut', 'Paste', 'Paste as plain text', 'Rename', 'Caption', 'Draw on it', 'Look at it large', 'Copy text', 'Full screen']; // prettier-ignore

const layer = page.locator('.layer .menu').last();
const labels = () => layer.locator('button').evaluateAll((all) => all.map((b) => ({ label: b.querySelector('.menu-label').firstChild.textContent, off: b.disabled, sub: Boolean(b.querySelector('.menu-label + svg')) && !b.getAttribute('aria-checked') && ['Colour', 'Ground colour', 'Letter colour'].includes(b.querySelector('.menu-label').firstChild.textContent) }))); // prettier-ignore
const line = (label) => layer.locator('button', { has: page.locator('.menu-label', { hasText: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) }) }).first(); // prettier-ignore
const now = () =>
  page.evaluate(() => ({
    doc: JSON.stringify(document.querySelector('.note').editor.getJSON()),
    at: document.querySelector('.note-scroll').scrollTop,
  }));
/** The keys are in no field: as where the person pressed beside the note, or came from the list. */
const keysNowhere = () => page.evaluate(() => document.activeElement?.blur());

async function open(css, into) {
  await keysNowhere();
  const on = page.locator(`.note ${css}`).first();
  if (css === '.rec-more') await on.click();
  else await on.click({ button: 'right', position: css === '.contents' ? { x: 4, y: 4 } : undefined });
  await layer.waitFor();
  for (const label of into) {
    await line(label).click();
    await wait(30);
  }
  // Back to nowhere: a menu that opens by the mouse does not take them.
  await keysNowhere();
}

for (const name of Object.keys(notes)) await kit.make(name, notes[name]);
let last = '';
for (const [note, menu, css, ...into] of asked) {
  if (note !== last) await kit.open(note);
  last = note;
  await page.evaluate((css) => {
    const [first, nth] = css.split(' >> nth=');
    const el = document.querySelectorAll(`.note ${first}`)[Number(nth ?? 0)];
    const pane = document.querySelector('.note-scroll');
    pane.scrollTop += el.getBoundingClientRect().top - pane.getBoundingClientRect().top - 250;
  }, css);
  await wait(200);
  await open(css, into);
  const all = await labels();
  await page.keyboard.press('Escape');
  const where = [menu, ...into.slice(1)].join(', ');
  const faults = [];
  let changed = 0;
  for (const { label, off, sub } of all) {
    if (off || sub || ELSEWHERE.includes(label)) continue;
    const before = await now();
    await open(css, into);
    await line(label).click();
    await wait(60);
    const after = await now();
    if (Math.abs(after.at - before.at) > 2) faults.push(`“${label}” moved the page by ${after.at - before.at}`);
    if (after.doc === before.doc) continue;
    changed += 1;
    await page.keyboard.press('Control+z');
    await wait(60);
    const back = await now();
    if (back.doc !== before.doc) {
      faults.push(`“${label}” is not taken back by Ctrl+Z`);
      await page.evaluate((doc) => document.querySelector('.note').editor.commands.setContent(JSON.parse(doc)), before.doc); // prettier-ignore
    } else if (Math.abs(back.at - before.at) > 2) faults.push(`Ctrl+Z after “${label}” moved the page by ${back.at - before.at}`); // prettier-ignore
    await page.evaluate((at) => (document.querySelector('.note-scroll').scrollTop = at), before.at);
  }
  check(`${note}: the menu “${where}”, ${all.length} lines, ${changed} of them change the note and go back`, faults.length === 0, `\n       ${faults.join('\n       ')}`); // prettier-ignore
}

// ---- an AI app puts words in above while a menu is open ------------------------------------------------------------
// The thing stands further down then. What is pressed may change that thing or nothing, never what came to its place.
for (const [note, css, label] of [
  ['Picture', '.pic img', 'Delete'],
  ['Picture', '.pic img', '50 % wide'],
  ['Recording', '.rec-more', 'Delete'],
  ['File', '.file-chip button', 'Delete'],
  ['Video', '.video', 'Delete'],
  ['Contents options', '.contents', 'Delete contents list'],
  ['Contents options', '.contents', 'Bullets'],
]) {
  await kit.open(note);
  await page.evaluate((css) => document.querySelector(`.note ${css}`).scrollIntoView({ block: 'center' }), css);
  await open(css, []);
  const shifted = await page.evaluate(() => {
    const { editor } = document.querySelector('.note');
    editor.view.dispatch(editor.state.tr.insertText('Put in by an app. ', 1));
    return JSON.stringify(editor.getJSON());
  });
  // A menu whose thing is not there any more may have closed by itself.
  await line(label)
    .click({ timeout: 700 })
    .catch(() => page.keyboard.press('Escape'));
  await wait(60);
  check(`“${label}” of a ${note.toLowerCase()} menu, its thing moved meanwhile: nothing else is touched`, (await now()).doc === shifted); // prettier-ignore
  await page.evaluate(() => document.querySelector('.note').editor.commands.undo());
}

// A new name for a recording, with the caret far from it.
await kit.open('Recording');
await kit.caret(2);
await page.evaluate(() => document.querySelector('.note .rec-more').scrollIntoView({ block: 'center' }));
const first = await now();
await keysNowhere();
await page.locator('.note .rec-more').click();
await line('Rename').click();
await page.locator('input[aria-label="Name of the recording"]').fill('Class of Monday');
await page.keyboard.press('Enter');
await wait(80);
const named = await now();
check('a recording gets another name, and the page stays', named.doc.includes('Class of Monday') && Math.abs(named.at - first.at) <= 2, String(named.at - first.at)); // prettier-ignore
await page.keyboard.press('Control+z');
await wait(80);
const unnamed = await now();
check('one Ctrl+Z gives the old name back, and the page stays', unnamed.doc === first.doc && Math.abs(unnamed.at - first.at) <= 2, String(unnamed.at - first.at)); // prettier-ignore

// ---- the note is left while something of it is open, under the pointer or playing ----------------------------------
// The editor's element is moved as the note goes: nothing that stands in it or beside it may break the window.
const hover = (css) => () => page.locator(`.note ${css}`).first().hover();
const states = [
  ['Table', 'the grips of a table', hover('td >> nth=4')],
  ['Wider table', 'the grips of a wider table, scrolled', async () => {
    await page.evaluate(() => (document.querySelector('.note .table-frame').scrollLeft = 200));
    await hover('td >> nth=3')();
  }],
  ['Contents options', 'a contents list', hover('.contents-go')],
  ['Contents options', 'the button of a heading', hover('h1')],
  ['Video', 'a video', hover('.video')],
  ['Picture', 'the bar over a picture', () => page.locator('.note .pic img').click()],
  ['Drawing', 'the bar over a drawing', () => page.locator('.note .drawing').click({ position: { x: 20, y: 20 } })],
  ['Picture', 'a menu', () => open('.pic img', [])],
  ['Table', 'the pen', () => page.getByRole('button', { name: 'Draw', exact: true }).click()],
]; // prettier-ignore
for (const [note, name, get] of states) {
  const stood = [];
  for (const place of ['Home', 'Tasks', 'Notes']) {
    await kit.open(note);
    await get();
    await wait(80);
    // By the keys of the machine's own pointer nothing would be left under it: so a press that moves nothing.
    await page.locator('.side-row', { hasText: new RegExp(`^${place}`) }).first().dispatchEvent('click'); // prettier-ignore
    await wait(150);
    stood.push((await page.locator('.sidebar').count()) === 1);
  }
  await kit.open(note);
  const back = (await page.locator('.note p').count()) > 30;
  check(`left with ${name}: the window stands, and the note is there again`, stood.every(Boolean) && back, JSON.stringify([stood, back])); // prettier-ignore
  const drawing = page.getByRole('button', { name: 'Done', exact: true });
  if (await drawing.count()) await drawing.click();
}
await kit.end();
