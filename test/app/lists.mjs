/* npm run test:app: the list of notes. Long lists, choosing several, dragging, the right button, the keys,
   the filter and the width. The notes are brought in from a made-up old library. */
import { start, until } from './placesKit.mjs';

const kit = await start();
const {
  check,
  wait,
  one,
  side,
  row,
  menuRow,
  says,
  toast,
  undo,
  count,
  titleShown,
  chosen,
  focused,
  live,
  bookOf,
  tagged,
  inBook,
  drag,
} = kit;
let page = kit.page;
const rows = kit.rows();
// ---- every note of a long list can be reached ------------------------------------------------------
await side('Notes').click();
await rows.first().waitFor();
check('a long list shows 200 rows at first', (await rows.count()) === 200, String(await rows.count()));
check('its head counts all of them', (await count()) === live().toLocaleString('en-IN'), await count());
const scrollDown = () => page.locator('.list-rows').evaluate((el) => el.scrollTo(0, el.scrollHeight));
await until(async () => {
  await scrollDown();
  await wait(100);
  return (await rows.count()) >= live();
}, 20_000);
check(
  'scrolled to its end, every note is there',
  (await rows.count()) === live(),
  `${await rows.count()} of ${live()}`,
);
const oldest = one('SELECT title FROM notes WHERE trashedAt IS NULL AND pinnedAt IS NULL ORDER BY updatedAt LIMIT 1');
check(
  'the last one is the oldest note that came',
  (await rows.last().locator('.list-title').textContent()) === oldest.title,
  `${await rows.last().locator('.list-title').textContent()} / ${oldest.title}`,
);

// A change made to one row leaves the list where it was: the row stays where the eye has it.
const half = rows.nth(260);
const halfTitle = await half.locator('.list-title').textContent();
await half.scrollIntoViewIfNeeded();
await wait(500);
const stands = async () => Math.round((await half.boundingBox()).y);
const before = await stands();
await half.click({ button: 'right' });
await menuRow('Add tag').click();
await page.keyboard.type('halfway');
await page.keyboard.press('Enter');
check('a tag given from the row’s menu says so', await says('#halfway added'), await toast());
await wait(300);
check(
  'and the list keeps its place and its rows',
  Math.abs((await stands()) - before) < 3 && (await rows.count()) === live(),
  `${before} ${await stands()} ${await rows.count()}`,
);
await undo();
check('Undo takes the tag off again', await until(() => tagged('halfway') === 0), halfTitle);

// ---- choosing several ------------------------------------------------------------------------------
await side('Tasks').click();
await side('Notes').click();
await rows.first().waitFor();
await page.locator('.list-rows').evaluate((el) => el.scrollTo(0, 0));
const books = () => inBook('Ethics');
await rows.nth(2).click();
await rows.nth(11).click({ modifiers: ['Shift'] });
check('Shift chooses every row between', (await chosen()) === '10 chosen', await chosen());
await page.locator('.several [aria-label="Move to"]').click();
await page.keyboard.type('eth');
check('the field of the menu leaves only what is typed', (await page.locator('.layer .menu-row').count()) === 2);
await page.keyboard.press('Enter');
check('ten notes move together', await until(() => books() === 10), String(books()));
check('and the toast says so', await says('10 notes moved to Ethics'), await toast());
await undo();
check('Undo brings all ten back', await until(() => books() === 0), String(books()));
await rows.nth(1).click();
await rows.nth(3).click({ modifiers: ['Control'] });
await rows.nth(5).click({ modifiers: ['Control'] });
check('Ctrl adds one row at a time, the open one among them', (await chosen()) === '3 chosen', await chosen());
await page.keyboard.press('Escape');
check('Escape ends the choosing', (await chosen()) === '');
await rows.nth(0).focus();
await page.keyboard.press('Control+a');
check(
  'Ctrl+A chooses all of the list, also what is not loaded',
  await until(async () => (await chosen()) === `${live().toLocaleString('en-IN')} chosen`),
  await chosen(),
);
await side('Polity').click();
check('another place forgets what was chosen', (await chosen()) === '');

// ---- dragging --------------------------------------------------------------------------------------
await side('Notes').click();
await rows.first().waitFor();
const first = await rows.nth(4).locator('.list-title').textContent();
await drag(rows.nth(4), side('Ethics'));
check('a note dragged onto a notebook moves there', await until(() => bookOf(first) === 'Ethics'), bookOf(first));
check('and the toast says so', await says('Moved to Ethics'), await toast());
await undo();
check('Undo moves it back', await until(() => bookOf(first) === 'Inbox'), bookOf(first));
await rows.nth(6).click();
await rows.nth(7).click({ modifiers: ['Control'] });
await drag(rows.nth(7), side('Ethics'));
check('chosen notes are dragged together', await until(() => books() === 2), String(books()));
await undo();
await until(() => books() === 0);
await drag(rows.nth(8), side('revise'));
check('a note dragged onto a tag gets it', await until(() => tagged('revise') === 2), String(tagged('revise')));
await undo();
check('Undo takes it off', await until(() => tagged('revise') === 1), String(tagged('revise')));

// ---- dropping where nothing is taken ----------------------------------------------------------------
await rows.nth(3).click();
await until(async () => (await titleShown()) !== '');
await wait(400);
const openText = () => page.locator('.note').textContent();
const onPage = await openText();
const title = await titleShown();
await drag(rows.nth(4), page.locator('.note'));
await drag(rows.nth(4), page.locator('.note-title'));
await wait(800);
check(
  'a note dropped on the page or the title puts nothing there',
  (await openText()) === onPage && (await titleShown()) === title,
);

// ---- pinning, and the trash ------------------------------------------------------------------------
await side('Notes').click();
await rows.first().waitFor();
const pinned = () => one('SELECT count(*) AS n FROM notes WHERE pinnedAt IS NOT NULL AND trashedAt IS NULL').n;
const pins = pinned();
await rows.nth(5).click({ button: 'right' });
await menuRow('Pin').click();
check('a note is pinned from its row', await until(() => pinned() === pins + 1), String(pinned()));
await undo();
check('Undo unpins it', await until(() => pinned() === pins), String(pinned()));
await rows.nth(5).click();
await rows.nth(7).click({ modifiers: ['Shift'] });
const these = () => one('SELECT count(*) AS n FROM notes WHERE trashedAt IS NOT NULL').n;
const binned = these();
await page.locator('.several [aria-label="Move to trash"]').click();
check('the bar moves them to the trash', await until(() => these() === binned + 3), String(these()));
await page.locator('.side-row', { hasText: 'Settings' }).click();
await page.locator('.set-groups .side-row', { hasText: 'Library and trash' }).click();
await page.locator('.set-scroll button', { hasText: 'Open trash' }).click();
await rows.first().waitFor();
check('a row in the trash cannot be dragged', (await rows.first().getAttribute('draggable')) === 'false');
await rows.nth(0).click();
await rows.nth(1).click({ modifiers: ['Shift'] });
await page.locator('.several [aria-label="Restore"]').click();
check('two come back from the trash together', await until(() => these() === binned + 1), String(these()));
await undo();
check('and Undo puts them back into it', await until(() => these() === binned + 3), String(these()));
await rows.nth(0).click();
await rows.nth(2).click({ modifiers: ['Shift'] });
await page.locator('.several [aria-label="Restore"]').click();
await until(() => these() === binned);

// ---- the list by keys ------------------------------------------------------------------------------
await side('Notes').click();
await rows.first().waitFor();
const titleAt = (i) => rows.nth(i).locator('.list-title').textContent();
await rows.nth(0).click();
await until(async () => (await titleShown()) !== '');
await page.keyboard.press('ArrowDown');
await page.keyboard.press('ArrowDown');
await page.keyboard.press('ArrowDown');
const fourth = await titleAt(3);
check(
  'the arrows go from note to note, and it opens',
  await until(async () => (await titleShown()) === fourth),
  fourth,
);
await page.keyboard.press('End');
check(
  'End goes to the very last note',
  await until(async () => (await titleShown()) === oldest.title, 8000),
  await titleShown(),
);
await page.keyboard.press('Home');
const top = await titleAt(0);
check('Home to the first', await until(async () => (await titleShown()) === top), await titleShown());
await page.keyboard.press('ArrowDown');
await page.keyboard.press('Enter');
check(
  'Enter goes into the note',
  await until(() => page.evaluate(() => Boolean(document.activeElement?.classList.contains('note')))),
  await focused(),
);
await rows.nth(1).focus();
await page.keyboard.press('Shift+ArrowDown');
await page.keyboard.press('Shift+ArrowDown');
check('Shift and the arrows choose', (await chosen()) === '3 chosen', await chosen());
const three = [await titleAt(1), await titleAt(2), await titleAt(3)];
const gone = () =>
  three.filter((t) => one('SELECT trashedAt FROM notes WHERE title = ? ORDER BY createdAt', t)?.trashedAt).length;
await page.keyboard.press('Delete');
check('Delete moves them to the trash', await until(() => gone() === 3), String(gone()));
check('with one toast', await says('3 notes moved to trash'), await toast());
await undo();
check('Undo brings them back', await until(() => gone() === 0), String(gone()));

const inTrash = () => one('SELECT count(*) AS n FROM notes WHERE trashedAt IS NOT NULL').n;
const binnedNow = inTrash();
await rows.nth(1).focus();
await page.keyboard.down('Delete');
for (let i = 0; i < 4; i += 1) {
  await wait(250);
  await page.keyboard.down('Delete'); // held: the key repeats
}
await page.keyboard.up('Delete');
await wait(600);
check('a Delete key held down moves one note only', inTrash() === binnedNow + 1, String(inTrash() - binnedNow));
await undo();
await until(() => inTrash() === binnedNow);

// ---- the menu of a row by keys ---------------------------------------------------------------------
await rows.nth(2).focus();
const keyed = await titleAt(2);
await page.keyboard.press('Shift+F10');
check('the menu of a row opens by keys and takes them', await until(async () => (await focused()).includes('Open')));
for (let i = 0; i < 6 && !(await focused()).includes('Move to'); i += 1) await page.keyboard.press('ArrowDown');
await page.keyboard.press('Enter');
await page.keyboard.type('Ethics');
await page.keyboard.press('Enter');
check('and moves the note with no pointer at all', await until(() => bookOf(keyed) === 'Ethics'), bookOf(keyed));
await undo();
await until(() => bookOf(keyed) === 'Inbox');

// ---- a second copy ---------------------------------------------------------------------------------
await side('Polity').click();
await row('Parliament').click({ button: 'right' });
await menuRow('Duplicate').click();
const copy = () => one("SELECT * FROM notes WHERE title = 'Parliament (copy)'");
check('Duplicate makes a copy and opens it', await until(async () => (await titleShown()) === 'Parliament (copy)'));
check('with its picture and tags', tagged('polity/parliament') === 3 && copy().doc.includes('"picture"'));
await undo();
check('Undo puts the copy into the trash; nothing is removed', await until(() => copy().trashedAt !== null));

// ---- moving while writing ---------------------------------------------------------------------------
await row('Money Bill').click();
await until(async () => (await titleShown()) === 'Money Bill');
await wait(300);
const writing = one(
  "SELECT n.id FROM notes n JOIN notebooks b ON b.id = n.notebookId WHERE n.title = 'Money Bill' AND b.name = 'Polity'",
).id;
await page.locator('.note h2').first().click();
await page.keyboard.press('End');
await page.keyboard.type(' typed before the move');
// At once, before the save that waits for 400 ms has run.
await page.locator('.note-top .crumb').click();
await page.keyboard.type('Ethics');
await page.keyboard.press('Enter');
check('a note moved while it is written in moves', await until(() => bookOf('Money Bill') === 'Ethics'));
const words = () => one('SELECT text, updatedAt, rev FROM notes WHERE id = ?', writing);
check(
  'and loses no letter',
  await until(() => words().text.includes('typed before the move')),
  words().text.slice(0, 80),
);
await wait(800);
const saved = words();
await page.locator('.note h2').first().click();
await page.keyboard.press('End');
await page.keyboard.type(' and after it');
check('writing goes on in it', await until(() => words().text.includes('before the move and after it')));
await wait(800);
const then = words();
await page.locator('.note-top .crumb').click();
await page.keyboard.type('Polity');
await page.keyboard.press('Enter');
await until(() => inBook('Polity') === 3);
await wait(800);
check(
  'a move by itself changes neither its time nor its revision',
  words().updatedAt === then.updatedAt && words().rev === then.rev && then.rev > saved.rev,
  JSON.stringify([saved.rev, then, words()]),
);

// ---- long names, the filter and the width -----------------------------------------------------------
const LONG = 'A notebook whose name goes on far past the edge of the sidebar and then some more';
await page.locator('.side-head [aria-label="New notebook"]').click();
await page.keyboard.type(LONG);
await page.keyboard.press('Enter');
await side(LONG).waitFor();
const cut = await side(LONG)
  .locator('.side-label')
  .evaluate((el) => el.scrollWidth > el.clientWidth && getComputedStyle(el).textOverflow === 'ellipsis');
check('a very long name is cut with …', cut);
await side(LONG).hover();
check(
  'and shown whole in the tip',
  await until(
    async () =>
      (await page
        .locator('.tip')
        .textContent({ timeout: 100 })
        .catch(() => '')) === LONG,
  ),
);
await side('Notes').hover();
await wait(700);
check('a short name has no tip', (await page.locator('.tip').count()) === 0);

await side('Notes').click();
await rows.first().waitFor();
await page.locator('.list-head [aria-label="Filter"]').click();
await page.keyboard.type('extra tag:nothing');
check('the filter knows the words of the search', await until(async () => (await count()) === '0'), await count());
await page.locator('.list-filter input').fill('"Extra 12"');
check(
  'and narrows the list',
  await until(async () => Number(await count()) >= 1 && Number(await count()) < 20),
  await count(),
);
await page.keyboard.press('Escape');
check('Escape empties it', (await page.locator('.list-filter input').inputValue()) === '');
await page.keyboard.press('Escape');
check('and then closes it', (await page.locator('.list-filter').count()) === 0);

const width = () => page.locator('.note-list').evaluate((el) => el.getBoundingClientRect().width);
const edge = page.locator('.list-edge');
const box = await edge.boundingBox();
await page.mouse.move(box.x + 4, box.y + 300);
await page.mouse.down();
await page.mouse.move(box.x + 300, box.y + 300, { steps: 8 });
await page.mouse.up();
check(
  'the edge drags the list wider, to 400 at most',
  await until(async () => (await width()) === 400),
  String(await width()),
);
await edge.dblclick();
check('two presses set 320', await until(async () => (await width()) === 320), String(await width()));
await edge.focus();
await page.keyboard.press('ArrowLeft');
await page.keyboard.press('ArrowLeft');
await page.keyboard.press('ArrowLeft');
await page.keyboard.press('ArrowLeft');
await page.keyboard.press('ArrowLeft');
check(
  'the arrows change it too, to 280 at least',
  await until(async () => (await width()) === 280),
  String(await width()),
);
await page.keyboard.press('ArrowRight');

// ---- after a new start -------------------------------------------------------------------------------
await page.locator('.side-title', { hasText: 'Tags' }).click();
await kit.again();
page = kit.page;
await side('Notes').click();
check('the width is remembered', (await width()) === 290, String(await width()));
check(
  'and which section is folded',
  (await page.locator('.side-title', { hasText: 'Tags' }).getAttribute('aria-expanded')) === 'false',
);

await kit.end([writing]);
