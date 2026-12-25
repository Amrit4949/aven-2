/* npm run test:app: hidden answers and folding, on notes made here and on notes brought in from a made-up old
   library. Opening and closing them, one or all, changes no note: not its words, its time, its revision or its
   versions.
   Turning answer tables into hidden answers is writing, and one undo takes it back.
   Runs by itself: it presses in notes it makes, counts every change, and starts Aven again. */
import { start, until } from './placesKit.mjs';

const kit = await start();
const { check, wait, sql, one } = kit;
let page = kit.page;

const t = (text) => ({ type: 'text', text });
const p = (...content) => ({ type: 'paragraph', content });
const answer = (line, open, ...content) => ({
  type: 'details',
  attrs: { open },
  content: [
    { type: 'detailsSummary', content: [t(line)] },
    { type: 'detailsContent', content },
  ],
});
const cell = (...lines) => ({ type: 'tableCell', content: lines.map((l) => p(t(l))) });
const table = (...lines) => ({ type: 'table', content: [{ type: 'tableRow', content: [cell(...lines)] }] });
const make = (title, content) =>
  page.evaluate((note) => window.aven.call('createNote', [note]).then((n) => n.id), {
    title,
    doc: { type: 'doc', content },
  });

// One saved by the version before, which wrote "open" into the note.
const quiz = await make('Quiz on the Houses', [
  p(t('Test yourself.')),
  answer('Which House is permanent?', true, p(t('The Council of States.'))),
  answer('Who presides over it?', false, p(t('The Vice-President.'))),
  p(t('After both.')),
]);
const old = await make('Old answer tables', [
  p(t('Which House cannot be dissolved?')),
  table('Answer: the Rajya Sabha', 'Because of Article 83.'),
  p(t('Some words between.')),
  table('उत्तर: राज्य सभा'),
  p(t('A table of names')),
  table('Ansari'),
]);

const title = () => page.locator('.note-title').inputValue();
/** From the list, which lights no words; a search would open the answer that holds one. */
const pick = async (name) => {
  await kit.side('Notes').click();
  await kit.row(name).click();
  await until(async () => (await title()) === name);
  await wait(400);
};
const open = async (name, words = name) => {
  await page.keyboard.press('Control+k');
  await page.locator('.palette input').fill(words);
  await page.locator('.palette-row', { hasText: name }).first().click();
  await until(async () => (await title()) === name);
  await wait(400);
  await page.keyboard.press('Escape');
};
const snapshot = () =>
  JSON.stringify([
    sql('SELECT id, title, doc, rev, updatedAt FROM notes ORDER BY id'),
    sql('SELECT noteId, at FROM versions ORDER BY noteId, at'),
  ]);
const boxes = () => page.locator('.note [data-type="details"]');
const arrow = (i) => boxes().nth(i).locator(':scope > button');
const seen = (text) => page.locator('.note p', { hasText: text }).isVisible();
const both = async () => [await seen('The Council of States'), await seen('The Vice-President')].join();
const all = () => page.locator('.toolbar [aria-label="Show or hide all answers"]');
/** The button where it fits in the bar, else its row under "More tools". */
const pressAll = async () => {
  if (await all().isVisible()) return all().click();
  await page.locator('.toolbar [aria-label="More tools"]').click();
  await page.locator('[role="menu"][aria-label="More tools"] button', { hasText: 'Show or hide all answers' }).click();
};
/** Where the caret stands: the words before it in its block. */
const caret = () =>
  page.evaluate(() => {
    const s = getSelection();
    return s.anchorNode?.textContent?.slice(0, s.anchorOffset) ?? '';
  });

await pick('Quiz on the Houses');
const calm = snapshot();
check('all are closed when a note opens', (await both()) === 'false,false', await both());
check('the arrow says what it does', (await arrow(0).getAttribute('aria-label')) === 'Show the answer');
await arrow(0).click();
check('the arrow opens one', await until(async () => (await both()) === 'true,false'), await both());
check(
  'and then says it hides it',
  (await arrow(0).getAttribute('aria-label')) === 'Hide the answer' &&
    (await arrow(0).getAttribute('aria-expanded')) === 'true',
);
await arrow(0).click();
check('and closes it', await until(async () => (await both()) === 'false,false'));

// The focus is still in the list, where the note was pressed.
await kit.row('Quiz on the Houses').focus();
await page.keyboard.press('Control+Shift+A');
check('Ctrl+Shift+A shows all, straight from the list', await until(async () => (await both()) === 'true,true'));
check('and chooses no notes there', (await page.locator('.several-count').count()) === 0);
await page.keyboard.press('Control+Shift+A');
await until(async () => (await both()) === 'false,false');
await page.locator('.note p', { hasText: 'Test yourself' }).click();
await page.keyboard.press('Control+Shift+A');
check('Ctrl+Shift+A shows all', await until(async () => (await both()) === 'true,true'), await both());
check('and the button is lit', (await all().getAttribute('aria-pressed')) === 'true');
await pressAll();
check('the button hides all', await until(async () => (await both()) === 'false,false'), await both());
check('and is not lit', (await all().getAttribute('aria-pressed')) === 'false');
await arrow(1).click();
await pressAll();
check('with one of two open, it shows all', await until(async () => (await both()) === 'true,true'));
await wait(1500);
check('none of this changes a note', snapshot() === calm);
check(
  'the note that held "open" holds it still',
  one('SELECT doc FROM notes WHERE id = ?', quiz).doc.includes('"open"'),
);

// The caret is never left where it cannot be seen.
await page.locator('.note p', { hasText: 'The Council of States' }).click();
await page.keyboard.press('End');
await arrow(0).click();
await page.keyboard.type('!');
check(
  'closing round the caret puts it at the end of the visible line',
  await until(async () => (await boxes().nth(0).locator('summary').textContent()) === 'Which House is permanent?!'),
  await boxes().nth(0).locator('summary').textContent(),
);
await page.keyboard.press('Control+z');
await wait(600);
await page.locator('.note summary', { hasText: 'Which House' }).click();
await page.keyboard.press('End');
await page.keyboard.press('ArrowDown');
await page.keyboard.press('ArrowDown');
await wait(200);
check('the arrow keys go past a closed one', !(await caret()).includes('Council of States'), await caret());
check('which stays closed', !(await seen('The Council of States')));

// An undo that writes into a closed answer opens it.
await arrow(0).click();
await page.locator('.note p', { hasText: 'The Council of States' }).click();
await page.keyboard.press('End');
await page.keyboard.type(' Always.');
await wait(800);
await arrow(0).click();
await until(async () => !(await seen('The Council of States')));
await page.keyboard.press('Control+z');
check('an undo that writes into a closed answer opens it', await until(() => seen('The Council of States')));
check('and the words are as before', !(await boxes().nth(0).textContent()).includes('Always'));
await arrow(0).click();
await wait(800);

// Another note and back: closed again.
await pick('Old answer tables');
await pick('Quiz on the Houses');
check('closed again on the next visit', (await both()) === 'false,false', await both());

// A new one is open.
await page.locator('.note p', { hasText: 'After both' }).click();
await page.locator('.toolbar > button', { hasText: 'Insert' }).click();
await page.locator('[role="menu"][aria-label="Insert"] .menu-label', { hasText: /^Hidden answer$/ }).click();
await page.keyboard.type('What is new?');
check('a new one is open', await until(() => seen('After both')));
check('and the others stay closed', (await both()) === 'false,false', await both());
await page.keyboard.press('Control+z');
await page.keyboard.press('Control+z');
await wait(1500);

// A search opens what it lights.
const searched = snapshot();
await open('Quiz on the Houses');
check('a search opens the answer that holds a lit word', await until(() => seen('The Council of States')));
await wait(1500);
check('which changes no note either', snapshot() === searched);

// ---- answer tables -----------------------------------------------------------------------------------
await pick('Old answer tables');
await page.locator('[aria-label="Note options"]').click();
const row = 'Turn answer tables into hidden answers (2)';
check('Note options offers to turn the two answer tables', (await kit.menuRow(row).count()) === 1);
await kit.menuRow(row).click();
check('both become hidden answers, open', await until(async () => (await boxes().count()) === 2));
check(
  'the question is the visible line',
  (await boxes().nth(0).locator('summary').textContent()).endsWith('dissolved?'),
);
check('another line is not taken', (await boxes().nth(1).locator('summary').textContent()) === 'Answer');
check('the other table stays', (await page.locator('.note table').count()) === 1);
check(
  'and it is saved with every word',
  await until(() => {
    const text = one('SELECT text FROM notes WHERE id = ?', old).text;
    return ['dissolved?', 'Article 83', 'राज्य सभा', 'Some words between', 'Ansari'].every((w) => text.includes(w));
  }),
);
await page.keyboard.press('Control+z');
check(
  'one undo brings all back',
  await until(async () => (await boxes().count()) === 0 && (await page.locator('.note table').count()) === 3),
);
await wait(1500);
await page.locator('[aria-label="Note options"]').click();
check('the offer is there again', (await kit.menuRow(row).count()) === 1);
await page.keyboard.press('Escape');
check('the words are as they were', one('SELECT text FROM notes WHERE id = ?', old).text.includes('dissolved?'));
await pick('Quiz on the Houses');
await page.locator('[aria-label="Note options"]').click();
check(
  'no offer where there are no tables',
  (await page.locator('.note-menu [role="menuitem"]', { hasText: 'answer tables' }).count()) === 0,
);
await page.keyboard.press('Escape');

// A note that ends in an answer and a table: opening it adds an empty line that must never be saved.
const ending = await make('Ends in an answer', [
  p(t('Before.')),
  table('A table'),
  answer('Last of all?', false, p(t('Yes.'))),
]);
await pick('Ends in an answer');
const ended = snapshot();
await arrow(0).click();
await page.keyboard.press('Control+Shift+A');
await page.keyboard.press('Control+Shift+A');
await page.locator('.note p', { hasText: 'Before.' }).click();
await arrow(0).click();
await wait(2000);
check('a note that ends in one is not written by any of this', snapshot() === ended);
await pick('Quiz on the Houses');

// ---- keys beside a closed answer: nothing goes or changes out of sight -------------------------------------
const h = (text, folded = false) => ({ type: 'heading', attrs: { level: 2, folded }, content: [t(text)] });
const edges = await make('Edges', [
  answer('Smile 😀', false, p(t('Under it.'))),
  p(t('Line after.')),
  h('Folded part'),
  p(t('In the fold.')),
  h('Next part'),
  p(t('Its words.')),
]);
await pick('Edges');
const lineOne = () => page.locator('.note summary').textContent();
await page.locator('.note summary').click();
await page.keyboard.press('End');
await page.keyboard.press('Backspace');
check('Backspace takes an emoji as a whole, not half of it', (await lineOne()) === 'Smile ', await lineOne());
await page.keyboard.press('Control+z');
await page.locator('.note p', { hasText: 'Line after' }).click();
await page.keyboard.press('Home');
await page.keyboard.press('Backspace');
await page.keyboard.type('!');
check(
  'Backspace after a closed answer goes to the end of its line',
  (await lineOne()) === 'Smile 😀!',
  await lineOne(),
);
check('and what is typed then is not written over the answer', (await page.locator('.note').textContent()).includes('Under it.')); // prettier-ignore
await page.locator('.note h2', { hasText: 'Folded part' }).click({ position: { x: 8, y: 12 } });
await until(async () => !(await seen('In the fold')));
await page.locator('.note h2', { hasText: 'Next part' }).click();
await page.keyboard.press('Home');
await page.keyboard.press('Backspace');
check(
  'a heading joined to the folded part before it stays in sight, and so does the part',
  await until(async () => (await seen('In the fold.Next part')) && (await seen('Its words'))),
);
await page.keyboard.press('Control+z');
await wait(800);
await pick('Quiz on the Houses');

// ---- old notes: opening and closing changes none -----------------------------------------------------
const withBoxes = sql(
  `SELECT DISTINCT title FROM notes WHERE trashedAt IS NULL AND id IN (SELECT newId FROM legacy)
   AND title IN (SELECT title FROM notes GROUP BY title HAVING count(*) = 1)
   AND (doc LIKE '%"type":"table"%' OR doc LIKE '%"type":"heading"%') LIMIT 4`,
);
const still = snapshot();
for (const note of withBoxes) {
  await open(note.title);
  await page.keyboard.press('Control+Shift+A');
  await page.keyboard.press('Control+Shift+A');
}
await wait(2500);
check('old notes are read without a change', snapshot() === still && withBoxes.length > 0, String(withBoxes.length));

// ---- folding -----------------------------------------------------------------------------------------
// The first was folded by the version before, which wrote it into the note.
const parts = await make('Parts', [
  h('Folded before', true),
  p(t('Under the first.')),
  h('Never folded'),
  p(t('Under the second.')),
]);
const heading = (text) => page.locator('.note h2', { hasText: text });
const press = (text) => heading(text).click({ position: { x: 8, y: 12 } });
const two = async () => [await seen('Under the first'), await seen('Under the second')].join();
const folds = () => JSON.parse(one("SELECT value FROM settings WHERE key = 'folds'")?.value ?? '{}');
await pick('Parts');
const flat = snapshot();
check('what was folded in the note is folded', (await two()) === 'false,true', await two());
await press('Folded before');
check('its arrow opens it', await until(async () => (await two()) === 'true,true'), await two());
await press('Never folded');
check('and folds another', await until(async () => (await two()) === 'true,false'), await two());
check('both are remembered, apart from the note', await until(() => Object.keys(folds()[parts] ?? {}).length === 2));
await pick('Quiz on the Houses');
await pick('Parts');
check('and are so again on the next visit', (await two()) === 'true,false', await two());
await kit.again();
page = kit.page;
await pick('Parts');
check('and after Aven was closed', (await two()) === 'true,false', await two());
await heading('Never folded').click();
await page.keyboard.press('Control+.');
check('Ctrl+. opens it again', await until(async () => (await two()) === 'true,true'), await two());
await page.locator('[aria-label="Note options"]').click();
await kit.menuRow('Fold all headings').click();
check('“Fold all headings” folds both', await until(async () => (await two()) === 'false,false'), await two());
await page.locator('[aria-label="Note options"]').click();
await kit.menuRow('Open all headings').click();
check('“Open all headings” opens both', await until(async () => (await two()) === 'true,true'), await two());
await press('Never folded');
// A search opens a folded part for the visit only.
await pick('Quiz on the Houses');
await open('Parts', 'second');
check('a search opens the part that holds a lit word', await until(() => seen('Under the second')));
check('and what is remembered stays', Object.keys(folds()[parts] ?? {}).length === 2);
await press('Never folded'); // shuts what was opened for the visit
await press('Never folded'); // and opens it for good
await wait(1500);
check('no folding changes a note or its versions', snapshot() === flat);
check(
  'and only what differs from the note is remembered',
  Object.keys(folds()[parts] ?? {}).length === 1,
  JSON.stringify(folds()[parts]),
);

// ---- old notes with headings: folding changes none ----------------------------------------------------
const headed = sql(
  `SELECT DISTINCT title FROM notes WHERE trashedAt IS NULL AND id IN (SELECT newId FROM legacy)
   AND title IN (SELECT title FROM notes GROUP BY title HAVING count(*) = 1) AND doc LIKE '%"type":"heading"%' LIMIT 4`,
);
const unfolded = snapshot();
for (const note of headed) {
  await open(note.title);
  await page.locator('[aria-label="Note options"]').click();
  await kit.menuRow('Fold all headings').click();
  await wait(300);
}
await wait(2500);
check('old notes fold without a change', snapshot() === unfolded && headed.length > 0, String(headed.length));

await kit.end([], [quiz, old, parts, ending, edges]);
