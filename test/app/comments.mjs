/* npm run test:app: comments on words, on notes made here and on notes brought in from a made-up old library.
   Reading a comment changes no note, and words typed into one are kept however its box goes, but for Escape.
   Runs by itself: it closes and starts Aven again. */
import { start, until } from './placesKit.mjs';

const kit = await start();
const { check, wait, sql, one } = kit;

const t = (text) => ({ type: 'text', text });
const p = (...content) => ({ type: 'paragraph', content });
const make = (title, content) =>
  kit.page.evaluate((note) => window.aven.call('createNote', [note]).then((n) => n.id), {
    title,
    doc: { type: 'doc', content },
  });

const main = await make('Upper house', [
  p(t('Council of States')),
  p(t('Elections are indirect')),
  p(t('Members serve six years')),
  p(t('Money bills start elsewhere')),
  { type: 'codeBlock', content: [t('article 80')] },
]);
const other = await make('Other note', [p(t('Nothing remarked here'))]);

const open = async (title) => {
  await kit.page.keyboard.press('Control+k');
  await kit.page.locator('.palette input').fill(title);
  await kit.page.locator('.palette-row', { hasText: title }).first().click();
  await until(async () => (await kit.page.locator('.note-title').inputValue()) === title);
  await wait(400);
  await kit.page.keyboard.press('Escape');
};
const snapshot = () =>
  JSON.stringify([
    sql('SELECT id, title, doc, rev, updatedAt FROM notes ORDER BY id'),
    sql('SELECT noteId, at FROM versions ORDER BY noteId, at'),
  ]);
const rows = (noteId = main) =>
  sql('SELECT quote, text, doneAt FROM comments WHERE noteId = ? ORDER BY createdAt, rowid', noteId);
const stored = (id = main) => one('SELECT doc FROM notes WHERE id = ?', id).doc;
const marks = () => (stored().match(/"type":"comment"/g) ?? []).length;
/** Words of the note that have a dotted line to be seen. */
const lined = () =>
  kit.page.evaluate(() =>
    [...document.querySelectorAll('.note-view .note [data-comment]')]
      .filter((el) => getComputedStyle(el).borderBottomColor !== 'rgba(0, 0, 0, 0)')
      .map((el) => el.textContent),
  );
const line = (text) => kit.page.locator('.note > p', { hasText: text });
/** Chooses a whole line, by three presses as a person would. */
const choose = async (text) => {
  await line(text).click({ clickCount: 3 });
  await wait();
};
const box = () => kit.page.locator('.comment-box textarea');
const shown = () => kit.page.locator('.comment-box .comment p').allTextContents();
const add = async (on, text) => {
  await choose(on);
  await kit.page.keyboard.press('Control+Shift+M');
  await box().waitFor();
  await kit.page.keyboard.type(text);
};

await open('Upper house');

// ---- a new comment ---------------------------------------------------------------------------------------
await choose('Council of States');
await kit.page.locator('.select-bar [aria-label="Comment"]').click();
await box().waitFor();
check('the box opens beside the chosen words, from the bar over them', true);
await kit.page.keyboard.type('Also called the Rajya Sabha');
await kit.page.keyboard.press('Enter');
check(
  'Enter saves it with the words it stands on',
  await until(() => rows()[0]?.text === 'Also called the Rajya Sabha' && rows()[0]?.quote === 'Council of States'),
  JSON.stringify(rows()),
);
check('the note holds the mark', await until(() => marks() === 1));
check('the words have a dotted line', await until(async () => (await lined()).join() === 'Council of States'));
check('and the box is gone', (await kit.page.locator('.comment-box').count()) === 0);
await kit.page.keyboard.press('Control+z');
check('one undo takes the line off', await until(() => marks() === 0));
check('the comment itself is kept', rows().length === 1);
await kit.page.keyboard.press('Control+y');
check('and redo puts the line back', await until(() => marks() === 1));

// ---- reading it ------------------------------------------------------------------------------------------
await wait(1200);
const calm = snapshot();
await line('Members serve').click();
await kit.page.locator('.note [data-comment]').click();
check(
  'a press on the words shows the comment',
  await until(async () => (await shown()).join() === 'Also called the Rajya Sabha'),
  (await shown()).join(),
);
await kit.page.keyboard.press('Escape');
check('Escape closes it', (await kit.page.locator('.comment-box').count()) === 0);
await wait(1500);
check('reading a comment changes no note', snapshot() === calm);

// ---- the words are kept however the box goes ---------------------------------------------------------------
await add('Elections are indirect', 'By the MLAs');
await line('Money bills').click();
check('a press elsewhere keeps what was typed', await until(() => rows().some((r) => r.text === 'By the MLAs')));
check('and marks the words', await until(() => marks() === 2), String(marks()));

await add('Members serve six years', 'A third retire every two years');
await kit.row('Other note').click();
check(
  'going to another note keeps it too',
  await until(() => rows().some((r) => r.text === 'A third retire every two years')),
  JSON.stringify(rows()),
);
check('with the line on the words of the note it was written on', await until(() => marks() === 3), String(marks()));
check('and nothing on the other note', !stored(other).includes('"comment"') && rows(other).length === 0);

await open('Upper house');
await add('Money bills start elsewhere', 'Never mind');
await kit.page.keyboard.press('Escape');
await wait(1500);
check('Escape throws it away', marks() === 3 && !rows().some((r) => r.text === 'Never mind'));

await add('Money bills start elsewhere', 'Kept while closing');
await kit.again();
check(
  'closing Aven keeps what was typed',
  rows().some((r) => r.text === 'Kept while closing') && marks() === 4,
  `${JSON.stringify(rows())} ${marks()}`,
);
await open('Upper house');

// ---- the box has the caret before the next key, which would else write over the chosen words ----------------
await choose('Council of States');
const held = await kit.page.evaluate(() => {
  const key = { key: 'M', code: 'KeyM', keyCode: 77, ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true };
  document.querySelector('.note').dispatchEvent(new KeyboardEvent('keydown', key));
  return document.activeElement.tagName; // asked in the same breath as the key
});
check('the box has the caret at once', held === 'TEXTAREA', held);
await kit.page.keyboard.press('Escape');
await line('Members serve').click();

await choose('Council of States');
const linked = await kit.page.evaluate(() => {
  const key = { key: 'L', code: 'KeyL', keyCode: 76, ctrlKey: true, shiftKey: true, bubbles: true, cancelable: true };
  document.querySelector('.note').dispatchEvent(new KeyboardEvent('keydown', key));
  return document.activeElement.getAttribute('aria-label');
});
check('and so has the box for the address of a link', linked === 'Web address', linked);
await kit.page.keyboard.press('Escape');
await line('Members serve').click();

// ---- words in code take none ------------------------------------------------------------------------------
await kit.page.locator('.note pre').click({ clickCount: 3 });
await wait();
await kit.page.keyboard.press('Control+Shift+M');
await wait(400);
check('words in code take none', (await kit.page.locator('.comment-box').count()) === 0);
check(
  'and the button says why',
  (await kit.page.locator('.select-bar [aria-label="Comment"]').getAttribute('data-tip')) === 'Code takes no comment',
);
await line('Members serve').click();

// ---- edit and done ----------------------------------------------------------------------------------------
const before = stored();
const press = async (words) => {
  await line('Money bills').click();
  await kit.page.keyboard.press('Home');
  await kit.page.locator('.note [data-comment]', { hasText: words }).click();
  await kit.page.locator('.comment-box').waitFor();
};
await press('Council of States');
await kit.page.locator('.comment-box button', { hasText: 'Edit' }).click();
await kit.page.keyboard.type(', the upper house');
await kit.page.keyboard.press('Enter');
check(
  'Edit writes new words into the comment',
  await until(() => rows()[0]?.text === 'Also called the Rajya Sabha, the upper house'),
  rows()[0]?.text,
);
await press('Elections are indirect');
await kit.page.locator('.comment-box button', { hasText: 'Done' }).click();
check('Done marks it done', await until(() => rows().filter((r) => r.doneAt !== null).length === 1));
check('and its line goes', await until(async () => !(await lined()).includes('Elections are indirect')));
await line('Money bills').click();
await kit.page.locator('.note [data-comment]', { hasText: 'Elections are indirect' }).click();
await wait(400);
check('a press on those words shows nothing now', (await kit.page.locator('.comment-box').count()) === 0);
await wait(1500);
check('neither changes the note', stored() === before);

// ---- all of them, in Note options --------------------------------------------------------------------------
await choose('Members serve');
await kit.page.keyboard.press('Delete');
await until(() => marks() === 3);
await wait(500);
const listOpen = async () => {
  await kit.page.locator('[aria-label="Note options"]').click();
  await kit.menuRow('Comments').click();
  await kit.page.locator('.dialog.comments').waitFor();
};
const items = kit.page.locator('.comment-list li');
const still = snapshot();
await listOpen();
check(
  '“Comments” lists all of the note',
  await until(async () => (await items.count()) === 4),
  String(await items.count()),
);
const gone = items.filter({ hasText: 'A third retire' });
check(
  'one whose words are gone is listed with its words as they were',
  (await gone.locator('blockquote').textContent()) === 'Members serve six years' &&
    (await gone.textContent()).includes('no longer in the note'),
  await gone.textContent(),
);
const done = items.filter({ hasText: 'By the MLAs' });
check('a finished one says so', (await done.textContent()).includes('Done'));
await done.locator('button', { hasText: 'Not done' }).click();
check('and can be opened again', await until(() => rows().every((r) => r.doneAt === null)));
await done.locator('button', { hasText: 'Edit' }).click();
await kit.page.keyboard.type(' of each state');
await kit.page.keyboard.press('Escape');
check('Escape leaves the edit and not the list', (await kit.page.locator('.dialog.comments').count()) === 1);
check(
  'with the words as they were',
  rows().some((r) => r.text === 'By the MLAs'),
);
await done.locator('button', { hasText: 'Edit' }).click();
await kit.page.keyboard.type(' of each state');
await kit.page.locator('.dialog.comments [aria-label="Close"]').click();
check(
  'closing the list keeps an edit',
  await until(() => rows().some((r) => r.text === 'By the MLAs of each state')),
  JSON.stringify(rows()),
);
await listOpen();
await items.filter({ hasText: 'Kept while closing' }).locator('button', { hasText: 'Go to words' }).click();
check('“Go to words” closes the list', (await kit.page.locator('.dialog.comments').count()) === 0);
await wait(1500);
check('the list changed no note', snapshot() === still);

// ---- a note in the trash is only read ------------------------------------------------------------------------
await kit.page.locator('[aria-label="Note options"]').click();
await kit.menuRow('Move to trash').click();
await wait(500);
await kit.page.keyboard.press('Control+k');
await kit.page.locator('.palette input').fill('Upper house');
await wait(300);
await kit.page.keyboard.press('Escape');
await kit.page.keyboard.press('Control+,');
await kit.page.locator('.set-groups .side-row', { hasText: 'Library and trash' }).click();
await kit.page.getByRole('button', { name: 'Open trash' }).click();
await kit.row('Upper house').click();
await kit.page.locator('.trash-bar').waitFor();
await kit.page.locator('.note [data-comment]', { hasText: 'Council of States' }).click();
check(
  'in the trash a comment is read and not written',
  (await until(async () => (await kit.page.locator('.comment-box .comment').count()) === 1)) &&
    (await kit.page.locator('.comment-box button').count()) === 0,
);
await kit.page.keyboard.press('Escape');
await kit.page.locator('.trash-bar button').click();
await wait(500);

// ---- old notes with comments: reading them changes none ------------------------------------------------------
const old = sql(
  `SELECT DISTINCT n.title FROM notes n JOIN comments c ON c.noteId = n.id
   WHERE n.trashedAt IS NULL AND n.id IN (SELECT newId FROM legacy) AND n.doc LIKE '%"comment"%'
   AND n.title IN (SELECT title FROM notes GROUP BY title HAVING count(*) = 1) LIMIT 4`,
);
process.stdout.write(`     old notes with comments and a title of their own: ${old.length}\n`);
for (const note of old) {
  await open(note.title);
  const marked = kit.page.locator('.note [data-comment]').first();
  if (await marked.count()) {
    await marked.click();
    await wait(300);
    await kit.page.keyboard.press('Escape');
  }
  await listOpen();
  await kit.page.keyboard.press('Escape');
}
await wait(2500);

// ---- on the whole note ------------------------------------------------------------------------------------
// Refused, what is typed as a comment would be written over all of the note.
const short = await kit.page.evaluate(() =>
  window.aven
    .call('createNote', [
      {
        title: 'All of a note',
        doc: { type: 'doc', content: ['One line.', 'Another.'].map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })) },
      },
    ])
    .then((n) => n.id),
); // prettier-ignore
await kit.side('Notes').click();
await kit.row('All of a note').click();
await line('One line').click();
await kit.page.keyboard.press('Control+a');
await kit.page.keyboard.press('Control+Shift+M');
await kit.page.keyboard.type('On all of it');
await kit.page.keyboard.press('Enter');
check(
  'all words of a note, chosen with Ctrl+A, take a comment and stay as they are',
  await until(() => {
    const row = kit.one('SELECT quote, text FROM comments WHERE noteId = ?', short);
    return row?.text === 'On all of it' && row.quote === 'One line. Another.';
  }),
  await kit.page.locator('.note').textContent(),
);
await wait(800);

await kit.end([], [main, other, short]);
