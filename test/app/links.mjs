/* npm run test:app: links between notes and the list "Linked from", on notes made here and on notes brought in
   from a made-up old library. Following a link and reading what points here change no note.
   Runs by itself: it uses the clipboard, which the whole machine shares. */
import { start, until } from './placesKit.mjs';

const kit = await start();
const { check, wait, sql, one, page } = kit;

const t = (text) => ({ type: 'text', text });
const p = (...content) => ({ type: 'paragraph', content });
const make = (title, content = [{ type: 'paragraph' }]) =>
  page.evaluate((note) => window.aven.call('createNote', [note]).then((n) => n.id), {
    title,
    doc: { type: 'doc', content },
  });
const filler = (n) => Array.from({ length: n }, (_, i) => p(t(`Line ${i + 1}.`)));

const river = await make('Rivers of the Deccan', [
  p(t('The peninsular rivers.')),
  ...filler(40),
  { type: 'heading', attrs: { level: 2, folded: true, bid: 'godavari00' }, content: [t('Godavari')] },
  p(t('The longest of them.')),
]);
const dams = await make('Dams and reservoirs', [p(t('A first line.')), p(t('Water is held back.'))]);
for (let i = 0; i < 9; i += 1) await make(`Deccan plateau ${i}`);
const other = await make('Trade winds', [p(t('Nothing points here.'))]);
const mine = [river, dams, other];

const open = async (title) => {
  await page.keyboard.press('Control+k');
  await page.locator('.palette input').fill(title);
  await page.locator('.palette-row', { hasText: title }).first().click();
  await until(async () => (await title_()) === title);
  await wait(400);
  await page.keyboard.press('Escape'); // the lit words of the search
};
const title_ = () => page.locator('.note-title').inputValue();
const stored = (id) => one('SELECT doc, text, rev, updatedAt, notebookId FROM notes WHERE id = ?', id);
const linksOf = (id) => sql('SELECT toId FROM links WHERE fromId = ?', id).map((r) => r.toId);
const chips = () => page.locator('.note [data-chip="noteLink"]');
const chipWords = () => chips().allTextContents();
const menu = page.locator('.link-menu');
const rows = () => menu.locator('[role="option"] .menu-label').allTextContents();
const lastLine = () => page.locator('.note > p').last().textContent();
const toEnd = async () => {
  await page.locator('.note p', { hasText: 'Water is held' }).click();
  await page.keyboard.press('End');
};
const snapshot = () => JSON.stringify(sql('SELECT id, title, doc, rev, updatedAt FROM notes ORDER BY id'));

// ---- typing a link ----------------------------------------------------------------------------------
await open('Dams and reservoirs');
await toEnd();
await page.keyboard.type(' See [[deccan');
await menu.waitFor();
await until(async () => (await rows()).length === 9);
const offered = await rows();
check('“[[” offers eight notes by what is typed, and a new one', offered.length === 9, offered.join(' | '));
check(
  'those that begin so come first',
  offered[0].startsWith('Deccan plateau') && offered.includes('Rivers of the Deccan') === false,
);
check('the last row makes a new note', offered.at(-1) === 'New note “deccan”', offered.at(-1));
await page.keyboard.type(' riv');
await page.keyboard.press('Backspace');
await page.keyboard.press('Backspace');
await page.keyboard.press('Backspace');
await page.keyboard.press('Backspace');
for (let i = 0; i < 6; i += 1) await page.keyboard.press('Backspace');
await page.keyboard.type('rivers o');
// Enter at once, before the list can have caught up with the last letter.
await Promise.all([page.keyboard.type('f'), page.keyboard.press('Enter')]);
await wait(500);
check('Enter puts the link in', (await chipWords()).join() === 'Rivers of the Deccan' && (await menu.count()) === 0);
check('and no new line', (await page.locator('.note > p').count()) === 2);
check('the library knows of it', await until(() => linksOf(dams).join() === river));
await page.keyboard.press('Control+z');
check(
  'one undo brings back what was typed',
  await until(async () => (await lastLine()) === 'Water is held back. See [[rivers of'),
  await lastLine(),
);
await page.keyboard.press('Escape');
check(
  'Escape closes the list and leaves the words',
  (await menu.count()) === 0 && (await lastLine()).endsWith('[[rivers of'),
);
await page.keyboard.press('Control+y');
check('redo puts the link back', (await chips().count()) === 1);

await page.keyboard.type(' and [[Trade winds]]');
check(
  'a whole title and “]]” is a link by itself',
  await until(async () => (await chipWords()).includes('Trade winds')),
  (await chipWords()).join(),
);
await page.keyboard.type(' and [[No such note]] too');
await wait(600);
check(
  'what names no note stays as typed',
  (await lastLine()).endsWith('[[No such note]] too') && (await chips().count()) === 2,
  await lastLine(),
);
check('and no list hangs about', (await menu.count()) === 0);

await page.keyboard.press('Enter');
await page.keyboard.type('[[Tank irrigatio');
// Enter at once here too: what is made has the whole name.
await Promise.all([page.keyboard.type('n'), page.keyboard.press('Enter')]);
check(
  '“New note” makes the note and links it',
  await until(async () => (await chipWords()).includes('Tank irrigation')),
);
const tank = one("SELECT id, notebookId, trashedAt FROM notes WHERE title = 'Tank irrigation'");
check('in the notebook of this one', tank?.notebookId === stored(dams).notebookId && tank?.trashedAt === null);
check('the note that was open stays open', (await title_()) === 'Dams and reservoirs');
mine.push(tank.id);

await page.keyboard.press('Enter');
await page.locator('.toolbar > button', { hasText: 'Insert' }).click();
await page.locator('[role="menu"][aria-label="Insert"] .menu-label', { hasText: /^Code block$/ }).click();
await page.keyboard.type('a[[riv');
await wait(500);
check('no list in code', (await menu.count()) === 0);
await page.keyboard.press('Control+z');
await page.keyboard.press('Control+z');
await wait(1500);

// ---- pressing a link, and new names -----------------------------------------------------------------
const before = snapshot();
await chips().filter({ hasText: 'Rivers of the Deccan' }).click();
check('a press opens the note', await until(async () => (await title_()) === 'Rivers of the Deccan'));
await page.keyboard.press('Alt+ArrowLeft');
check('Back returns', await until(async () => (await title_()) === 'Dams and reservoirs'));
check('pressing links changed no note', snapshot() === before);

await open('Trade winds');
await page.locator('.note-title').fill('The trade winds');
await wait(1000);
await open('Dams and reservoirs');
const held = stored(dams);
check(
  'a link shows the name of today',
  await until(async () => (await chipWords()).includes('The trade winds')),
  (await chipWords()).join(),
);
check('and the note that holds it is as it was', held.doc.includes('"title":"Trade winds"'));
await chips().filter({ hasText: 'The trade winds' }).click();
check('the link still leads there', await until(async () => (await title_()) === 'The trade winds'));

await page.locator('[aria-label="Note options"]').click();
await kit.menuRow('Move to trash').click();
await wait(500);
await open('Dams and reservoirs');
const gone = chips().filter({ hasText: 'The trade winds' });
check(
  'a note in the trash is grey and says so',
  await until(
    async () =>
      (await gone.getAttribute('class'))?.includes('is-gone') &&
      (await gone.textContent()) === 'The trade windsin the trash',
  ),
  await gone.textContent(),
);
await gone.click();
check(
  'and can still be looked at',
  await until(async () => (await title_()) === 'The trade winds' && (await page.locator('.trash-bar').count()) === 1),
);
await page.locator('.trash-bar button').click();
await wait(500);

// ---- Linked from ------------------------------------------------------------------------------------
await open('Rivers of the Deccan');
const from = page.locator('.linked-from');
const head = from.locator('.linked-head');
check(
  '“Linked from” stands under the note with its number',
  await until(async () => (await head.textContent()) === 'Linked from1'),
  await head.textContent().catch(() => 'none'),
);
check('folded', (await from.locator('li').count()) === 0);
const at = snapshot();
await head.click();
const row = from.locator('li button');
check(
  'opened it names the note and shows the line',
  (await row.locator('b').textContent()) === 'Dams and reservoirs' &&
    (await row.locator('span').textContent()).includes('See Rivers of the Deccan and Trade winds'),
  await row.textContent(),
);
await row.click();
check('a press opens that note', await until(async () => (await title_()) === 'Dams and reservoirs'));
check('nothing at all where nothing points', (await from.count()) === 0);
check('reading what points here changed no note', snapshot() === at);

// ---- copy a link ------------------------------------------------------------------------------------
await open('Rivers of the Deccan');
await kit.app.evaluate(({ clipboard }) => clipboard.clear());
await page.locator('[aria-label="Note options"]').click();
await kit.menuRow('Copy a link').click();
check('“Copy a link” says so', await kit.says('Link copied. Paste it into a note'));
const clip = await kit.app.evaluate(async ({ clipboard }) => {
  const [item] = await clipboard.read();
  const read = async (type) => (item?.types.includes(type) ? await (await item.getType(type)).text() : '');
  return { text: await clipboard.readText(), html: await read('text/html') };
});
check('the clipboard holds the title as words', clip.text === 'Rivers of the Deccan', clip.text);
check('and the link as HTML', clip.html.includes(`data-id="${river}"`), clip.html);
const untouchedRiver = stored(river).doc;
check('copying changed nothing', !untouchedRiver.includes('noteLink'));
await open('Trade winds'.replace('Trade', 'The trade'));
await page.locator('.note p').last().click();
await page.keyboard.press('End');
await page.keyboard.press('Control+v');
check(
  'pasted into a note it is a link',
  await until(async () => (await chipWords()).join() === 'Rivers of the Deccan'),
  (await chipWords()).join(),
);
check('to that very note', await until(() => linksOf(other).join() === river));
await wait(1000);
await open('Rivers of the Deccan');
check(
  'and “Linked from” counts it',
  await until(async () => (await head.textContent()) === 'Linked from2'),
  await head.textContent(),
);

// ---- brackets that are not typed now -----------------------------------------------------------------
const brackets = await make('Brackets', [p(t('See [[riv'))]);
mine.push(brackets);
await open('Brackets');
await page.locator('.note p').first().click();
await page.keyboard.press('End');
await page.keyboard.press('ArrowLeft');
await page.keyboard.press('ArrowRight');
await wait(500);
check('the caret moving into old brackets opens no list', (await menu.count()) === 0);
await page.keyboard.press('Enter');
await kit.app.evaluate(({ clipboard }) => clipboard.writeText('[[Trade winds]]'));
await page.keyboard.press('Control+v');
await wait(600);
check(
  'pasted brackets stay as they are',
  (await chips().count()) === 0 && (await lastLine()) === '[[Trade winds]]',
  await lastLine(),
);
await wait(1200);

// ---- a link to a heading ----------------------------------------------------------------------------
const pointer = await make('Pointer to Godavari', [
  p(t('See '), { type: 'noteLink', attrs: { id: river, title: 'Rivers of the Deccan', anchor: 'godavari00' } }),
]);
mine.push(pointer);
await open('Pointer to Godavari');
const calm = snapshot();
await chips().first().click();
await until(async () => (await title_()) === 'Rivers of the Deccan');
await wait(500);
const heading = page.locator('.note h2', { hasText: 'Godavari' });
check(
  'a link to a heading goes to it',
  await heading.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const view = el.closest('.note-scroll').getBoundingClientRect();
    return r.top >= view.top && r.bottom <= view.bottom;
  }),
);
check(
  'and opens its fold for this visit',
  await page.locator('.note p', { hasText: 'The longest of them' }).isVisible(),
);
await wait(1500);
check('which changes no note', snapshot() === calm);

// ---- old notes: opening them and following their links changes none ---------------------------------
const old = sql(
  `SELECT DISTINCT n.title FROM notes n JOIN links l ON l.fromId = n.id
   WHERE n.trashedAt IS NULL AND n.id IN (SELECT newId FROM legacy)
   AND n.title IN (SELECT title FROM notes GROUP BY title HAVING count(*) = 1) LIMIT 5`,
);
process.stdout.write(`     old notes with links and a title of their own: ${old.length}\n`);
for (const note of old) {
  await open(note.title);
  if (await chips().count()) {
    await chips().first().click();
    await wait(400);
    await page.keyboard.press('Alt+ArrowLeft');
    await wait(400);
  }
  if (await head.count()) await head.click();
}
await kit.side('Notes').click();
for (let i = 0; i < 20; i += 1) {
  await kit.rows().nth(i).click();
  await wait(150);
  if (await head.count()) await head.click();
}
await wait(2500);

await kit.end([], mine);
