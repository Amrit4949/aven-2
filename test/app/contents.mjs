/* npm run test:app: the contents list. Insert puts it in; it lists the headings at the top of the note, follows them,
   and keeps only its look, in one undo step each. Its lines are no words of the note. A press goes to a heading and
   Back returns; the menu key lists the lines; Large lines fold the rest, unkept; what is typed with it chosen goes
   after it; copied, paper and other programs get its lines; the pen takes no box on it. Then the time of a letter in
   a spaced note of 5,000 words with it. Runs by itself: it uses the clipboard. */
import { start, until } from './pasteKit.mjs';

const kit = await start();
const { check, wait, sql, one } = kit;
const { page } = kit;

const t = (text) => ({ type: 'text', text });
const p = (text) => ({ type: 'paragraph', content: [t(text)] });
const h = (level, text) => ({ type: 'heading', attrs: { level }, content: [t(text)] });
const words = (name, n) => Array.from({ length: n }, (_, i) => p(`${name} ${i + 1}: the rivers of the plains.`));

const id = await kit.make('A study with contents', [
  p('Start here.'),
  h(1, 'Rivers'),
  ...words('Rivers', 12),
  h(2, 'The Ganga'),
  h(3, 'Its tributaries'),
  ...words('Ganga', 12),
  h(1, 'पर्वत'),
  h(2, 'हिमालय'),
  ...words('Mountains', 30),
]);
const list = page.locator('.note .contents');
const lines = () => list.locator('.contents-line').evaluateAll((all) => all.map((l) => l.textContent));
const blockOf = () => JSON.parse(one('SELECT doc FROM notes WHERE id = ?', id).doc).content.find((b) => b.type === 'contents'); // prettier-ignore
const attrs = () => JSON.stringify(Object.entries(blockOf()?.attrs ?? {}).filter(([k, v]) => k !== 'bid' && v !== null).sort()); // prettier-ignore
const textOf = () => one('SELECT text FROM notes WHERE id = ?', id).text;
const scrollTop = () => page.evaluate(() => document.querySelector('.note-scroll').scrollTop);
const below = (text) =>
  page.evaluate((text) => {
    const pane = document.querySelector('.note-scroll');
    const h = [...document.querySelectorAll('.note > :is(h1,h2,h3)')].find((e) => e.textContent === text);
    return h ? h.getBoundingClientRect().top - pane.getBoundingClientRect().top : null;
  }, text);
const atTop = (text) =>
  until(async () => {
    const gap = await below(text);
    return gap !== null && gap >= 0 && gap <= 4;
  });
const insert = async () => {
  await page.getByRole('button', { name: 'Insert', exact: true }).click();
  await page.locator('[role="menu"][aria-label="Insert"] .menu-label', { hasText: /^Contents$/ }).click();
};

await kit.open('A study with contents');
const before = textOf();
const countBefore = await page.locator('.word-count').textContent();
await page.locator('.note > p').first().click();
await page.keyboard.press('End');
await insert();
await kit.saved();
check('Insert, Contents puts a list after the line', (await list.count()) === 1);
check(
  'it lists the headings, numbered',
  (await lines()).join('|') === '1Rivers|1.1The Ganga|1.1.1Its tributaries|2पर्वत|2.1हिमालय',
  (await lines()).join('|'),
);
check('the note keeps only its look', attrs() === '[]' || attrs() === '[["depth",3],["look","numbers"]]', attrs());
check('nothing of its lines is in the note', !JSON.stringify(blockOf()).includes('Rivers') && !blockOf().content);
check('nor among the words the search reads', textOf() === before);
check('nor counted', (await page.locator('.word-count').textContent()) === countBefore);
await page.keyboard.press('Control+z');
await kit.saved();
check('one undo takes it out', (await list.count()) === 0);
await page.keyboard.press('Control+y');
await kit.saved();

// ---- it follows the headings --------------------------------------------------------------------------------
const first = await list.locator('.contents-line').first().elementHandle();
await page.locator('.note > p', { hasText: 'Rivers 2:' }).click();
await page.keyboard.press('End');
await page.keyboard.type(' More words');
check('words typed elsewhere do not make the list again', await first.evaluate((el) => el.isConnected));
await page.locator('.note > h2', { hasText: 'The Ganga' }).click();
await page.keyboard.press('End');
await page.keyboard.type(' and Yamuna');
check('a heading renamed is renamed there', await until(async () => (await lines())[1] === '1.1The Ganga and Yamuna'));
await page.keyboard.press('Enter');
await page.keyboard.press('Control+Shift+1');
await page.keyboard.type('Lakes');
check('a new heading comes into it', await until(async () => (await lines()).includes('2Lakes')), (await lines()).join('|')); // prettier-ignore
await page.keyboard.press('Control+z');
await page.keyboard.press('Control+z');
await page.keyboard.press('Control+z');
await page.keyboard.press('Control+z');
await kit.saved();

// ---- how it looks -------------------------------------------------------------------------------------------
const menu = page.locator('[role="menu"][aria-label="Contents options"]');
const pick = async (label) => {
  await list.hover();
  await list.getByRole('button', { name: 'Contents options' }).click();
  await menu.locator('[role^="menuitem"]', { hasText: new RegExp(`^${label}$`) }).click();
};
await pick('Bullets');
await kit.saved();
check('bullets', (await lines())[0] === '•Rivers' && attrs().includes('"bullets"'), `${(await lines())[0]} ${attrs()}`);
await page.locator('.note > p').first().click();
await page.keyboard.press('Control+z');
check('one undo brings the numbers back', await until(async () => (await lines())[0] === '1Rivers'));
await pick('Medium headings');
check('down to the Medium headings', await until(async () => (await lines()).length === 4), (await lines()).join('|'));
await list.hover();
await list.getByRole('button', { name: 'Contents options' }).click();
await menu.locator('[role="menuitem"]', { hasText: 'Ground colour' }).click();
await menu.locator('[role^="menuitem"]', { hasText: 'Green' }).click();
await list.hover();
await list.getByRole('button', { name: 'Contents options' }).click();
await menu.locator('[role="menuitem"]', { hasText: 'Letter colour' }).click();
await menu.locator('[role^="menuitem"]', { hasText: 'Blue' }).click();
await kit.saved();
check(
  'a ground and letters, by their names',
  (await list.getAttribute('data-fill')) === 'green' && (await list.getAttribute('data-ink')) === 'blue' && attrs().includes('"green"'), // prettier-ignore
  attrs(),
);
const colours = await list.evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el.querySelector('.contents-go')).color]); // prettier-ignore
check('which are drawn', colours[0] !== 'rgba(0, 0, 0, 0)' && colours[1] !== colours[0], colours.join(' '));
await pick('Small headings');

// ---- folds --------------------------------------------------------------------------------------------------
await pick('Folds');
await kit.saved();
const folded = one('SELECT doc, rev FROM notes WHERE id = ?', id);
check(
  'in the look of folds the Large lines show',
  (await lines()).join('|') === 'Rivers|पर्वत',
  (await lines()).join('|'),
);
await list.getByRole('button', { name: 'Show the headings under Rivers' }).click();
check(
  'and its arrow opens what is under one',
  (await lines()).join('|') === 'Rivers|The Ganga|Its tributaries|पर्वत',
  (await lines()).join('|'),
);
await wait(900);
const after = one('SELECT doc, rev FROM notes WHERE id = ?', id);
check('whether it is open is not kept', after.doc === folded.doc && after.rev === folded.rev);
await pick('Numbers');
await kit.saved();

// ---- a press on a line --------------------------------------------------------------------------------------
const rows = () => JSON.stringify(sql('SELECT id, title, doc, rev, updatedAt FROM notes ORDER BY id'));
const still = rows();
await page.evaluate(() => (document.querySelector('.note-scroll').scrollTop = 0));
await list.locator('.contents-go', { hasText: 'हिमालय' }).click();
check('a press on a line brings its heading to the top', await atTop('हिमालय'), String(await below('हिमालय')));
await page.locator('.title-bar').getByRole('button', { name: 'Back' }).click();
check('Back returns', await until(async () => (await scrollTop()) < 5), String(await scrollTop()));
check('neither wrote the note', rows() === still);

// ---- the keys -----------------------------------------------------------------------------------------------
await page.evaluate(() => {
  const { editor } = document.querySelector('.note');
  let at = 0;
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === 'contents') at = pos;
  });
  editor.view.focus();
  editor.commands.setNodeSelection(at);
});
await page.keyboard.press('Shift+F10');
await menu.waitFor();
const offered = await menu.locator('.menu-label').allTextContents();
check(
  'the menu key on the chosen list offers its lines, and then its look',
  offered[0] === '1  Rivers' && offered.includes('Bullets') && offered.includes('Delete contents list'),
  offered.join('|'),
);
// The keys come to the menu a moment after it is there.
const held = () => page.evaluate(() => document.activeElement?.textContent ?? '');
check('the first line has the keys', await until(async () => (await held()) === '1  Rivers'), await held());
await page.keyboard.press('ArrowDown');
await page.keyboard.press('Enter');
check('and a line chosen so goes there', await atTop('The Ganga'), String(await below('The Ganga')));
await page.evaluate(() => (document.querySelector('.note-scroll').scrollTop = 0));
await page.evaluate(() => {
  const { editor } = document.querySelector('.note');
  let at = 0;
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === 'contents') at = pos;
  });
  editor.view.focus();
  editor.commands.setNodeSelection(at);
});
await page.keyboard.type('x');
await kit.saved();
check(
  'a letter typed with it chosen goes after it, and the list stays',
  (await list.count()) === 1 && (await page.locator('.note .contents + p').textContent()) === 'x',
);
await page.keyboard.press('Backspace');
await page.keyboard.press('Backspace');
check('Backspace beside it chooses it first', (await list.count()) === 1);
await page.keyboard.press('Control+z');
await page.keyboard.press('Control+z');
await kit.saved();

// ---- copied -------------------------------------------------------------------------------------------------
const other = await kit.make('Another note', [p('Before.')]);
await kit.clear();
await page.locator('.note > p').first().click();
await page.keyboard.press('Control+a');
await page.keyboard.press('Control+c');
const html = await kit.app.evaluate(async ({ clipboard }) => {
  const [item] = await clipboard.read();
  return String(await (await item.getType('text/html')).text());
});
check('other programs get its lines', /1 Rivers/.test(html.replace(/<[^>]+>/g, '')), html.slice(0, 300));
await kit.open('Another note');
await page.locator('.note > p').click();
await page.keyboard.press('End');
await page.keyboard.press('Enter');
await kit.paste();
await kit.saved();
const copy = JSON.parse(one('SELECT doc FROM notes WHERE id = ?', other).doc).content.find((b) => b.type === 'contents'); // prettier-ignore
check('pasted into a note it is a contents list again, with its look', copy?.attrs.fill === 'green' && copy.attrs.ink === 'blue' && !copy.content, JSON.stringify(copy)); // prettier-ignore
check('which lists that note’s headings', (await list.locator('.contents-line').count()) === 5);

// ---- an empty one -------------------------------------------------------------------------------------------
await kit.make('No headings yet', [p('Only words.')]);
await kit.open('No headings yet');
await page.locator('.note > p').click();
await page.keyboard.press('End');
await insert();
check(
  'without headings it says in grey what will be here',
  (await list.locator('.contents-empty').textContent()) === 'The headings of this note will be listed here',
);

// ---- paper, and the pen --------------------------------------------------------------------------------------
await kit.open('A study with contents');
await page.keyboard.press('Control+p');
const paper = page.locator('.paper .contents .contents-line');
check('paper has the list, every line open', await until(async () => (await paper.count()) === 5), String(await paper.count())); // prettier-ignore
await page.keyboard.press('Escape');
await page.evaluate(() => (document.querySelector('.note-scroll').scrollTop = 0));
await page.locator('.toolbar').getByRole('button', { name: 'Draw', exact: true }).click();
await page.locator('.pen-bar').waitFor();
const box = await list.boundingBox();
// A scribble at the right side of the list, far from any word.
await page.mouse.move(box.x + box.width - 60, box.y + box.height / 2);
await page.mouse.down();
await page.mouse.move(box.x + box.width - 30, box.y + box.height / 2 + 20, { steps: 4 });
await page.mouse.move(box.x + box.width - 60, box.y + box.height / 2 + 30, { steps: 4 });
await page.mouse.up();
await kit.saved();
const drawn = one('SELECT doc FROM notes WHERE id = ?', id).doc;
check(
  'a stroke over it goes to a word outside it, never a box',
  !drawn.includes('"drawing"') && drawn.includes('"ink"'),
);
await page.keyboard.press('Control+z');
await page.locator('.pen-bar').getByRole('button', { name: 'Done' }).click();

// ---- in the trash -------------------------------------------------------------------------------------------
await page.locator('[aria-label="Note options"]').click();
await page.locator('.layer [role^="menuitem"]', { hasText: 'Move to trash' }).click();
await wait(500);
await page.keyboard.press('Control+,');
await page.locator('.set-groups .side-row', { hasText: 'Library and trash' }).click();
await page.getByRole('button', { name: 'Open trash' }).click();
await page.locator('.list-row', { hasText: 'A study with contents' }).click();
await page.locator('.trash-bar').waitFor();
await list.locator('.contents-go', { hasText: 'हिमालय' }).click();
check('in the trash its lines still lead there', await atTop('हिमालय'), String(await below('हिमालय')));
check('and there is nothing to change', !(await list.locator('.contents-more').isVisible()));

// ---- typing in a long spaced note with a list -----------------------------------------------------------------
const long = [{ type: 'contents' }];
for (let i = 0; i < 25; i += 1) {
  long.push(h((i % 3) + 1, `Part ${i + 1} भारत का संविधान`));
  for (let k = 0; k < 10; k += 1)
    long.push(p(`${i}.${k} The committee met again and put off its report once more, भारत का संविधान और संविधान सभा, once more.`)); // prettier-ignore
}
const longId = await kit.make('A long note with contents', long);
await page.evaluate((id) => window.aven.call('saveNote', [id, { page: { spacing: 6 } }, 1]), longId);
await page.keyboard.press('Control+,');
await page.keyboard.press('Escape');
await page.locator('.side-row', { hasText: /^Notes/ }).first().click(); // prettier-ignore
await kit.open('A long note with contents');
check('(the long note has 25 lines, and is spaced)', (await list.locator('.contents-line').count()) === 25);
const spaced = await list
  .locator('.contents-go')
  .first()
  .evaluate((el) => getComputedStyle(el).letterSpacing);
check('whose Hindi in the list keeps its letters joined', spaced === 'normal', spaced);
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
const timed = async (place, typed) => {
  await place.click();
  await page.keyboard.press('End');
  await wait(200);
  await page.evaluate(() => (window.took = []));
  for (const letter of typed) {
    await page.keyboard.press(letter === ' ' ? 'Space' : letter);
    await wait(40);
  }
  await wait(300);
  return (await page.evaluate(() => window.took)).map(Math.round).sort((a, b) => b - a);
};
const typed = 'the finance commission is made every fifth year ';
for (const [what, place] of [
  ['in words', page.locator('.note > p').nth(3)],
  ['in a heading, which makes the list again', page.locator('.note > h1').nth(1)],
]) {
  const letters = await timed(place, typed);
  process.stdout.write(`     ${letters.length} letters ${what}, 5,000 words and a contents list; the slowest ${letters.slice(0, 5).join(' ')} ms\n`); // prettier-ignore
  check(`no letter typed ${what} is later than 50 ms`, letters.length === typed.length && letters[0] <= 50, `${letters[0]} ms`); // prettier-ignore
}

await kit.end();
