/* npm run test:app: the search box, the found words in it and in the list, and the searches that are kept. Looking
   for something must change no note: not its words, its time, its revision or its versions. */
import { clean, scratch, startApp, until } from './app.mjs';
import { ask } from './library.mjs';

let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};
const profile = scratch();
const { app, page, trouble } = await startApp(profile);
const call = (name, ...args) => page.evaluate(([n, a]) => window.aven.call(n, a), [name, args]);
const p = (text) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const make = (title, lines, more = {}) =>
  call('createNote', { title, doc: { type: 'doc', content: lines.map(p) }, ...more });

const polity = (await call('saveNotebook', { name: 'Polity and law' })).id;
const filler = Array.from({ length: 40 }, (_, i) => `Line ${i + 1} of the class on the federal structure.`);
await make('Money and states', [...filler, 'The Finance Commission shares taxes under the devolution formula.'], {
  tags: ['polity', 'gs two'],
  notebookId: polity,
});
await make('Emergency', ['A proclamation needs the approval of Parliament.'], { tags: ['polity'] });
// One sign for the letter with a dot, as a web page may give it.
await make('भाषा', ['राजभाषा के रूप में हिन्दी और \u095bरूरी बातें']);
await make('<img src=x onerror="window.bad=1">', ['<b>ombudsman</b> <img src=y onerror="window.bad=2">']);
await page.reload();
await page.waitForSelector('.window');

const notes = () =>
  JSON.stringify([
    ask(profile, 'SELECT id, title, doc, rev, updatedAt FROM notes ORDER BY id'),
    ask(profile, 'SELECT noteId, at FROM versions ORDER BY noteId, at'),
  ]);
const before = notes();

const box = page.locator('.palette');
const field = box.locator('input');
const boxRows = box.locator('.palette-row');
const lit = (where) => where.locator('mark.found').allTextContents();
const titles = () => page.locator('.list-row .list-title').allTextContents();
const head = () => page.locator('.list-head h1').textContent();
const side = (name) => page.locator('.side-row', { hasText: name }).first();
const open = async (words) => {
  await page.keyboard.press('Control+k');
  await field.waitFor();
  if (words !== undefined) await field.fill(words);
};
const shut = async () => {
  await page.keyboard.press('Escape');
  await box.waitFor({ state: 'detached' });
};

// ---- the note that is open already ----
await open();
await boxRows.first().click();
await box.waitFor({ state: 'detached' });
await open();
await boxRows.first().click();
check('chosen once more, the open note is gone to: the box goes', await until(async () => (await box.count()) === 0));
if (await box.count()) await shut();

// ---- why it was found ----
await open('devol');
check('a row shows the words round the found one, marked whole', await until(async () => (await lit(boxRows.first())).join() === 'devolution'), (await lit(boxRows.first())).join()); // prettier-ignore
await field.fill('\u091c\u093cरूरी');
check('a letter written in two signs finds the one written in one', await until(async () => (await lit(box)).join() === '\u091c\u093cरूरी'), (await lit(box)).join()); // prettier-ignore
await field.fill('ombudsman');
await until(async () => (await lit(box)).length > 0);
check(
  'words of a note that look like HTML are shown as words',
  (await box.locator('img').count()) === 0 &&
    (await boxRows.first().textContent()).includes('<b>') &&
    !(await page.evaluate(() => window.bad)),
);

// ---- Hindi, composed by the browser as with an input method ----
const cdp = await page.context().newCDPSession(page);
await field.fill('');
for (const step of ['र', 'रा', 'राज', 'राजभा'])
  await cdp.send('Input.imeSetComposition', { text: step, selectionStart: step.length, selectionEnd: step.length });
await cdp.send('Input.insertText', { text: 'राजभा' });
check('Hindi composed in the box finds the whole word', await until(async () => (await lit(boxRows.first())).join() === 'राजभाषा') && (await field.inputValue()) === 'राजभा', (await lit(boxRows.first())).join()); // prettier-ignore

// ---- the special words ----
await field.fill('');
await box.locator('.palette-foot button', { hasText: '#tag' }).click();
check('a special word at the foot goes into the field', (await field.inputValue()) === '#');
const offered = () => box.locator('.menu-title').first().textContent();
check('and the tags are offered', (await offered()) === 'Tags');
await page.keyboard.type('pol');
await page.keyboard.press('Enter');
check('Enter takes the offered one', (await field.inputValue()) === '#polity ', await field.inputValue());
await until(async () => (await box.locator('.palette-end').count()) === 2);
check('both notes of the tag are counted', (await box.locator('.palette-end').first().textContent()).startsWith('Show all 2 in the list')); // prettier-ignore
await field.fill('in:pol');
await page.keyboard.press('Enter');
check('a notebook with spaces is put in quotes', (await field.inputValue()) === 'in:"Polity and law" ', await field.inputValue()); // prettier-ignore
await field.fill('#gs');
await page.keyboard.press('Enter');
check('and a tag with a space', (await field.inputValue()) === 'tag:"gs two" ', await field.inputValue());
await field.fill('has:ta');
await page.keyboard.press('Enter');
check('what a note can hold is offered', (await field.inputValue()) === 'has:table ', await field.inputValue());

// ---- all of it in the list ----
await field.fill('parliament');
await until(async () => (await lit(box)).length > 0);
await page.keyboard.press('Control+Enter');
await box.waitFor({ state: 'detached' });
check('Ctrl+Enter shows what was found in the list', await until(async () => (await head()) === '“parliament”'), await head()); // prettier-ignore
check('with the found word marked there too', (await lit(page.locator('.list-row'))).join() === 'Parliament');
check('Sort is greyed, and no note can be made "here"', (await page.locator('[aria-label="Sort"]').isDisabled()) && (await page.locator('[aria-label="New note here"]').count()) === 0); // prettier-ignore
await page.locator('.list-row').first().click();
check('a note opened from it has the word lit', await until(async () => (await page.locator('.note .find-hit').count()) === 1)); // prettier-ignore

// ---- the searches made last ----
await open();
const again = box.locator('.palette-row', { has: page.locator('b', { hasText: /^parliament$/ }) });
check('the box keeps the searches made last', await until(async () => (await again.count()) === 1));
await again.click();
check('and a press puts one back into the field', (await field.inputValue()) === 'parliament');
await field.fill('');
await boxRows.filter({ hasText: 'Forget these' }).click();
check('"Forget these" forgets them', (await box.locator('.menu-title', { hasText: 'Searched before' }).count()) === 0);
await shut();

// ---- saved searches ----
await open('money');
await boxRows.filter({ hasText: 'Save this search' }).click();
const naming = page.locator('.side-name');
await naming.waitFor();
check('a saved search stands in the sidebar, its name to be typed', (await naming.inputValue()) === 'money');
await naming.fill('Money matters');
await naming.press('Enter');
check('with the name given', await until(async () => (await side('Money matters').count()) === 1));
check('and the list follows the name', await until(async () => (await head()) === 'Money matters'), await head());
await side('Home').click();
await side('Money matters').click();
check('a press on it shows what it finds', await until(async () => (await titles()).join() === 'Money and states'), (await titles()).join()); // prettier-ignore

// An old search with a word the new one does not know, as it came from the old Aven: its words are its name.
await call('saveSearch', { query: 'tag:polity kind:clip' });
await page.reload();
await page.waitForSelector('.window');
await side('tag:polity kind:clip').click();
check('it says in words what it does not know', await until(async () => (await page.locator('.note-list .unknown-words').textContent({ timeout: 300 }).catch(() => '')) === 'The search does not know “kind:clip”, so these are found without it.')); // prettier-ignore
check('and shows what the rest finds', (await titles()).sort().join() === 'Emergency,Money and states', (await titles()).join()); // prettier-ignore

await side('Money matters').click({ button: 'right' });
await page.locator('.layer [role="menuitem"]', { hasText: 'Delete search' }).click();
check('it can be deleted', await until(async () => (await side('Money matters').count()) === 0));
check('which only marks its row', ask(profile, 'SELECT count(*) AS n FROM searches WHERE deletedAt IS NOT NULL')[0].n === 1); // prettier-ignore
await page.locator('.toast-act').click();
check('and Undo brings it back', await until(async () => (await side('Money matters').count()) === 1));

// ---- their order ----
await open('emergency');
await boxRows.filter({ hasText: 'Save this search' }).click();
await naming.waitFor();
await naming.press('Enter');
const saved = () => page.locator('.side-section', { hasText: 'Searches' }).locator('.side-label').allTextContents();
await until(async () => (await saved()).length === 3);
await side('emergency').click({ button: 'right' });
await page.locator('.layer [role="menuitem"]', { hasText: 'Move up' }).click();
check('a saved search can be moved up', await until(async () => (await saved())[1] === 'emergency'), (await saved()).join()); // prettier-ignore
await side('emergency').click();
await page.locator('[aria-label="Filter"]').click();
await page.keyboard.type('zz');
check('a search narrowed by the filter says when nothing is left', await until(async () => (await page.locator('.note-list .list-empty').textContent({ timeout: 300 }).catch(() => '')) === 'Nothing here has these words.')); // prettier-ignore
await page.keyboard.press('Escape');
await page.keyboard.press('Escape');
check('and shows all of the search again without it', await until(async () => (await titles()).join() === 'Emergency'), (await titles()).join()); // prettier-ignore

// A name of one very long word: the message about it stays in the window, with its Undo.
await side('emergency').click({ button: 'right' });
await page.locator('.layer [role="menuitem"]', { hasText: 'Rename' }).click();
await naming.waitFor();
await naming.fill('k'.repeat(200));
await naming.press('Enter');
await page.locator('.toast-act').waitFor();
const inside = () =>
  page.evaluate(() => {
    const toast = document.querySelector('.toast').getBoundingClientRect();
    const undo = document.querySelector('.toast-act').getBoundingClientRect();
    return toast.left >= 0 && toast.right <= window.innerWidth && undo.right <= toast.right && undo.width > 20;
  });
check('a message with a very long name stays in the window, with its Undo', await inside());
await page.locator('.toast-act').click();
check('which takes the name back', await until(async () => (await side('emergency').count()) === 1));

check('searching and keeping searches changed no note', notes() === before);
check('no error in the window', trouble.length === 0, trouble.join(' | ').slice(0, 600));
await app.close();
clean(profile);
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
