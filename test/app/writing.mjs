/* npm run test:app: the outline, the number of words, today's date, and how new notes are made (Settings,
   Writing). Going by the outline and counting change no note; the settings change no note that is there. */
import { start, until } from './placesKit.mjs';

const kit = await start();
const { check, wait, sql, one } = kit;
let page = kit.page;

const t = (text) => ({ type: 'text', text });
const p = (...content) => ({ type: 'paragraph', content });
const h = (level, text, folded = false) => ({ type: 'heading', attrs: { level, folded }, content: [t(text)] });
const make = (title, content) =>
  page.evaluate((note) => window.aven.call('createNote', [note]).then((n) => n.id), {
    title,
    doc: { type: 'doc', content },
  });
const filler = (n) => Array.from({ length: n }, (_, i) => p(t(`Line ${i + 1} of this part.`)));

const long = await make('Long chapter', [
  h(1, 'Parliament'),
  ...filler(30),
  h(2, 'Lok Sabha', true),
  p(t('Elected directly.')),
  h(3, 'राज्य सभा'),
  p(t('भारत का संविधान और संविधान सभा')),
  ...filler(30),
  h(1, 'President'),
  p(t('Elected by an electoral college.')),
]);
// 1,240 words, and a link whose name counts as words.
const counted = await make('Counted', [
  p(t(Array.from({ length: 1236 }, (_, i) => `w${i}`).join(' '))),
  p(t('चार शब्द '), { type: 'noteLink', attrs: { id: long, title: 'Long chapter' } }),
]);

const title = () => page.locator('.note-title').inputValue();
const pick = async (name) => {
  await kit.side('Notes').click();
  await kit.row(name).click();
  await until(async () => (await title()) === name);
  await wait(400);
};
const snapshot = () =>
  JSON.stringify([
    sql('SELECT id, title, doc, rev, updatedAt, page FROM notes ORDER BY id'),
    sql('SELECT noteId, at FROM versions ORDER BY noteId, at'),
  ]);
const option = async (label) => {
  await page.locator('[aria-label="Note options"]').click();
  await kit.menuRow(label).click();
};
const inSight = (selector, text) =>
  page.locator(selector, { hasText: text }).evaluate((el) => {
    const r = el.getBoundingClientRect();
    const view = el.closest('.note-scroll').getBoundingClientRect();
    return r.height > 0 && r.top >= view.top && r.bottom <= view.bottom;
  });
const words = () => page.locator('.word-count').textContent();

// ---- the outline ---------------------------------------------------------------------------------------
await pick('Long chapter');
const calm = snapshot();
await option('Outline');
const lines = page.locator('.outline-list button.menu-row');
check(
  'the outline lists the headings in order',
  (await lines.allTextContents()).join('|') === 'Parliament|Lok Sabha|राज्य सभा|President',
  (await lines.allTextContents()).join('|'),
);
await lines.filter({ hasText: 'राज्य सभा' }).click();
check('a press closes the list', await until(async () => (await page.locator('.dialog.outline').count()) === 0));
check('and goes there, opening the fold that hid it', await until(() => inSight('.note h3', 'राज्य सभा')));
check('with the part under it', await page.locator('.note p', { hasText: 'भारत' }).isVisible());
await option('Outline');
await page.keyboard.press('Escape');
check('Escape leaves the list', (await page.locator('.dialog.outline').count()) === 0);
await wait(1500);
check('going by the outline changes no note', snapshot() === calm);

// ---- the number of words ---------------------------------------------------------------------------------
await pick('Counted');
const counting = snapshot();
check('the foot says how many words', await until(async () => (await words()) === '1,240 words'), await words());
await page.locator('.note > p').last().click({ clickCount: 3 });
check('and how many are chosen', await until(async () => (await words()) === '4 of 1,240 words'), await words());
await page.keyboard.press('End');
check('none chosen again', await until(async () => (await words()) === '1,240 words'), await words());
await wait(1500);
check('counting changes no note', snapshot() === counting);
await page.keyboard.type(' one two');
check('typed words are counted', await until(async () => (await words()) === '1,242 words'), await words());
await page.keyboard.press('Control+z');
await wait(1500);

// ---- today's date ----------------------------------------------------------------------------------------
const today = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
await pick('Long chapter');
await page.locator('.note > p', { hasText: 'Elected by an electoral college' }).click();
await page.keyboard.press('End');
await page.keyboard.type(' ');
await page.locator('.toolbar > button', { hasText: 'Insert' }).click();
await page.locator('[role="menu"][aria-label="Insert"] .menu-label', { hasText: /^Date$/ }).click();
const last = () => page.locator('.note > p', { hasText: 'electoral college' }).textContent();
check(
  'Insert, Date puts in today, as words',
  await until(async () => (await last()).endsWith(` ${today}`)),
  await last(),
);
check('and it is saved', await until(() => one('SELECT text FROM notes WHERE id = ?', long).text.includes(today)));
await page.keyboard.press('Control+z');
check('one undo takes it out', await until(async () => (await last()).endsWith('college. ')), await last());
await wait(1500);

// ---- Settings, Writing -----------------------------------------------------------------------------------
const others = () => JSON.stringify(sql('SELECT id, page, rev, updatedAt FROM notes ORDER BY id'));
/** A note's page as the library holds it, its parts in one order. */
const pageOf = (where) => {
  const page = one(`SELECT page FROM notes WHERE ${where}`)?.page;
  return page && JSON.stringify(Object.entries(JSON.parse(page)).sort());
};
const like = (page) => JSON.stringify(Object.entries(page).sort());
const drawn = (css) =>
  page.evaluate((css) => {
    const el = document.querySelector(`.note ${css}`);
    const { fontSize, marginBottom } = getComputedStyle(el);
    return `${fontSize} ${marginBottom}`;
  }, css);
// With nothing chosen, a new note is made larger and with more room, and says so itself.
await page.keyboard.press('Control+n');
await until(async () => (await title()) === '');
await wait(300);
await page.keyboard.type('Made before any choice');
check(
  'with nothing chosen a new note says 17 px and more room',
  await until(() => pageOf("text = 'Made before any choice'") === like({ size: 17, room: 'more' })),
  pageOf("text = 'Made before any choice'"),
);
check('and is drawn so', (await drawn('p')) === '17px 20.4px', await drawn('p'));
await pick('Long chapter');
check('a note that says neither is drawn as it was', (await drawn('p')) === '16px 11.2px', await drawn('p'));
await page.locator('.note > p').first().click();
await page.keyboard.press('Control+0');
await wait(900);
check('and Ctrl+0 leaves it so', (await drawn('p')) === '16px 11.2px' && pageOf(`id = '${long}'`) === like({}));
const before = others();
await page.keyboard.press('Control+,');
await page.locator('.set-groups .side-row', { hasText: 'Writing' }).click();
await page.locator('[aria-label="Usual text size: bigger"]').click();
await page.locator('[aria-label="Usual text size: bigger"]').click();
for (const name of ['Wide', 'Ruled', 'Serif']) await page.getByRole('radio', { name }).click();
await page.locator('[role="switch"][aria-label="Smart lines"]').click();
await page.keyboard.press('Escape');
check('the settings change no note that is there', others() === before);
const chosen = { size: 20, width: 'wide', paper: 'ruled', font: 'serif' };
check(
  'and are kept',
  await until(() => one("SELECT value FROM settings WHERE key = 'writing'")?.value === JSON.stringify(chosen)),
);
const usual = { ...chosen, room: 'more' };
const look = () =>
  page.locator('.page').evaluate((el) => ({
    size: el.style.getPropertyValue('--note-size'),
    width: el.dataset.width,
    paper: el.dataset.paper,
    font: el.dataset.font,
  }));
const asSet = JSON.stringify({ size: '20px', width: 'wide', paper: 'ruled', font: 'serif' });
await page.keyboard.press('Control+n');
await until(async () => (await title()) === '');
check('a new note looks so before a word is typed', await until(async () => JSON.stringify(await look()) === asSet));
await page.keyboard.type('Made with the usual look');
const made = () => pageOf("text = 'Made with the usual look'");
check('and is made with that look', await until(() => made() === like(usual)), made());
await page.keyboard.press('Enter');
await page.keyboard.type('[[A linked new one');
await page.locator('.link-menu').waitFor();
await wait(300);
await page.keyboard.press('Enter');
const linked = () => pageOf("title = 'A linked new one'");
check('a note made from “[[” too', await until(() => linked() === like(usual)), linked());
await kit.side('Home').click();
await page.locator('textarea[aria-label="Quick note"]').fill('Quick words');
await page.locator('[aria-label="Quick note"] button', { hasText: 'Save' }).click();
const quick = () => pageOf("text = 'Quick words'");
check('and a quick note', await until(() => quick() === like(usual)), quick());
await pick('Long chapter');
check('an older note keeps its own look', (await look()).size === '16px');
await page.locator('.note > p').first().click();
await page.keyboard.press('Control+=');
await page.keyboard.press('Control+0');
check('Ctrl+0 goes to the usual size', await until(async () => (await look()).size === '20px'), (await look()).size);
// "Usual" room asked for new notes: a new note then says nothing of it.
await page.keyboard.press('Control+,');
await page.locator('.set-groups .side-row', { hasText: 'Writing' }).click();
await page.locator('[role="radiogroup"][aria-label="Usual room between blocks"] button', { hasText: 'Usual' }).click();
await page.keyboard.press('Escape');
await page.keyboard.press('Control+n');
await until(async () => (await title()) === '');
await wait(300);
await page.keyboard.type('Made with usual room');
const plain = () => pageOf("text = 'Made with usual room'");
check('with “Usual” room chosen a new note says none', await until(() => plain() === like(chosen)), plain());
await page.locator('[aria-label="Note options"]').click();
await page.getByRole('radio', { name: 'Appearance' }).click();
await page.locator('[role="radiogroup"][aria-label="Room between blocks"] button', { hasText: 'More' }).click();
await page.keyboard.press('Escape');
check('and “More” can be chosen for it', await until(() => plain() === like(usual)), plain());
await page.locator('[aria-label="Note options"]').click();
await page.getByRole('radio', { name: 'Appearance' }).click();
await page.locator('[role="radiogroup"][aria-label="Room between blocks"] button', { hasText: 'Usual' }).click();
await page.keyboard.press('Escape');
check('and taken back', await until(() => plain() === like(chosen)), plain());
await pick('Long chapter');
await page.locator('.note > p').first().click();
await page.keyboard.press('Control+Shift+D');
const smart = () => page.locator('.pen-bar [role="switch"][aria-label="Smart lines"]').getAttribute('aria-checked');
check('the pen has Smart lines off', await until(async () => (await smart()) === 'false'), await smart());
await page.keyboard.press('Escape');
await kit.again();
page = kit.page;
await pick('Long chapter');
await page.locator('.note > p').first().click();
await page.keyboard.press('Control+Shift+D');
check('also after Aven was closed', await until(async () => (await smart()) === 'false'), await smart());
await page.keyboard.press('Escape');

// ---- a table by the menu key alone -----------------------------------------------------------------------------
const cell = (words) => ({ type: 'tableCell', content: [p(t(words))] });
const row = (a, b) => ({ type: 'tableRow', content: [cell(a), cell(b)] });
const grid = await make('A table for keys', [{ type: 'table', content: [row('one', 'two'), row('three', 'four')] }]);
await pick('A table for keys');
await page.locator('.note td', { hasText: 'one' }).click();
const size = () => page.evaluate(() => [document.querySelectorAll('.note tr').length, document.querySelector('.note tr').children.length].join('x')); // prettier-ignore
const byKey = async (which, what) => {
  await page.keyboard.press('Shift+F10');
  await kit.menuRow(which).click();
  await kit.menuRow(what).click();
};
await byKey('Row of the table', 'Insert row below');
check('the menu key reaches the rows of a table', await until(async () => (await size()) === '3x2'), await size());
await byKey('Column of the table', 'Insert column right');
check('and its columns', await until(async () => (await size()) === '3x3'), await size());
await page.keyboard.press('Control+z');
await page.keyboard.press('Control+z');
check('one undo for each', await until(async () => (await size()) === '2x2'), await size());
await page.keyboard.press('Shift+F10');
await kit.menuRow('Row of the table').click();
await page.keyboard.press('Escape');
await page.keyboard.type('x');
check('Escape leaves the caret in the words', (await page.locator('.note tr').first().innerText()).includes('x'));
await page.keyboard.press('Control+z');

// ---- the menu key on what is chosen, and on words ----------------------------------------------------------------
const things = await make('Chosen things', [
  p(t('Before')),
  { type: 'drawing', attrs: { height: 320, paper: 'blank', ink: [] } },
  p(t('Words to remember')),
]);
await pick('Chosen things');
const focused = () => page.evaluate(() => document.activeElement?.textContent ?? '');
await page.locator('.note > p', { hasText: 'Words to' }).click();
await page.keyboard.press('Home');
await page.keyboard.press('Backspace'); // beside a box it chooses the box first
await page.keyboard.press('Shift+F10');
check('the menu key on a chosen drawing opens its menu, with the keys in it', await until(async () => (await focused()).includes('paper')), await focused()); // prettier-ignore
await page.keyboard.press('Escape');
check('Escape gives the keys back to the note', await until(() => page.evaluate(() => document.activeElement?.closest('.note') !== null))); // prettier-ignore
await page.locator('.note > p', { hasText: 'Words to' }).click();
await page.keyboard.press('Home');
await page.keyboard.press('Shift+End');
await page.keyboard.press('Shift+F10');
await kit.menuRow('Make a task').click();
check('and on chosen words the menu makes a task', await until(() => Boolean(one("SELECT 1 FROM tasks WHERE text = 'Words to remember'")))); // prettier-ignore

const own = sql("SELECT id FROM notes WHERE title = 'A linked new one' OR text LIKE 'Made with the usual look%'");
await kit.end([], [long, counted, grid, things, ...own.map((n) => n.id)]);
