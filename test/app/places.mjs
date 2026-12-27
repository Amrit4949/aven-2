/* npm run test:app: notebooks, spaces, tags and the sidebar's sections, with the pointer, from menus and
   with keys. The notes are brought in from a made-up old library; none of them may change. */
import { start, until } from './placesKit.mjs';

const kit = await start();
const { check, wait, sql, one, side, row, menuRow, says, toast, undo, head, count, focused, inBook, tagged, drag } =
  kit;
let page = kit.page;
// ---- notebooks and spaces --------------------------------------------------------------------------
const order = () =>
  sql('SELECT name FROM notebooks WHERE deletedAt IS NULL ORDER BY position, name')
    .map((b) => b.name)
    .join();
const spaceOf = (name) =>
  one('SELECT s.name FROM notebooks b JOIN spaces s ON s.id = b.spaceId WHERE b.name = ? AND s.deletedAt IS NULL', name)
    ?.name;
const sideNames = () => page.locator('.sidebar .side-label').allTextContents();

await page.locator('.side-head [aria-label="New notebook"]').click();
const field = page.locator('.side-name');
check('a new notebook starts with its name to type', await until(async () => (await field.count()) === 1));
await page.keyboard.type('History');
await page.keyboard.press('Enter');
check('Enter keeps it', await until(() => order().includes('History')), order());
await side('History').click();
await side('History').click({ button: 'right' });
await menuRow('Rename').click();
await page.keyboard.type('Histories');
await page.keyboard.press('Enter');
await until(async () => (await head()) === 'Histories');
check(
  'a renamed notebook that is open stays lit, under its new name',
  (await side('Histories').getAttribute('aria-current')) === 'page',
);
await undo();
await until(() => !order().includes('Histories'));
await side('History').click({ button: 'right' });
await menuRow('Rename').click();
await page.keyboard.type('Nothing of this');
await page.keyboard.press('Escape');
await wait(200);
check('Escape keeps the old name', order().includes('History') && !order().includes('Nothing'), order());
await side('History').click({ button: 'right' });
await menuRow('Rename').click();
await page.keyboard.type('Modern History');
await side('Home').click();
check('leaving the field keeps the name', await until(() => order().includes('Modern History')), order());
await undo();
check('Undo gives the old name back', await until(() => !order().includes('Modern')), order());

const wasOrder = order();
await drag(side('History'), side('Ethics'), { x: 60, y: 4 });
check(
  'a notebook dragged above another stands there',
  await until(() => order() === 'Inbox,Polity,History,Ethics'),
  order(),
);
await undo();
check('Undo puts it back', await until(() => order() === wasOrder), order());
await drag(side('History'), side('Prelims'));
check('dragged onto a space it goes into it', await until(() => spaceOf('History') === 'Prelims'), spaceOf('History'));
await undo();
check('Undo takes it out', await until(() => spaceOf('History') === undefined), spaceOf('History'));

await side('History').click({ button: 'right' });
await menuRow('Move up').click();
check('Move up does the same from the menu', await until(() => order() === 'Inbox,Polity,History,Ethics'), order());
await undo();
await until(() => order() === wasOrder);
await side('History').click({ button: 'right' });
await menuRow('Move to a space').click();
await page.keyboard.type('Mains');
await page.keyboard.press('Enter');
check(
  'a notebook can go into a new space from its menu',
  await until(() => spaceOf('History') === 'Mains'),
  spaceOf('History'),
);
await undo();
check(
  'Undo takes the new space away again',
  await until(
    () => spaceOf('History') === undefined && !one("SELECT 1 FROM spaces WHERE name = 'Mains' AND deletedAt IS NULL"),
  ),
);

await side('Prelims').click();
check(
  'a press on a space shows all its notes',
  await until(async () => (await head()) === 'Prelims' && (await count()) === '3'),
  await count(),
);
await side('Prelims').click({ button: 'right' });
await menuRow('Rename').click();
await page.keyboard.type('Prelims 2027');
await page.keyboard.press('Enter');
check(
  'the space is renamed, and the list says so',
  await until(async () => (await head()) === 'Prelims 2027'),
  await head(),
);
await undo();
await until(async () => (await head()) === 'Prelims');
await side('Prelims').click({ button: 'right' });
await page.locator('.layer [role="menuitem"]', { hasText: 'Delete space' }).click();
check(
  'deleting a space keeps its notebooks',
  await until(() => spaceOf('Polity') === undefined && inBook('Polity') === 3),
);
check('and says so', await says('“Prelims” deleted. Its notebooks stay'), await toast());
await undo();
check('Undo brings the space back with them', await until(() => spaceOf('Polity') === 'Prelims'));

await side('Polity').click({ button: 'right' });
check(
  'the menu says what deleting a notebook does',
  (await page.locator('.layer .menu-hint').textContent()) === 'Its 3 notes go to the Inbox',
);
await page.locator('.layer [role="menuitem"]', { hasText: 'Delete notebook' }).click();
check('its notes go to the Inbox', await until(() => inBook('Polity') === 0 && !order().includes('Polity')), order());
check('the toast says so', await says('“Polity” deleted. Its 3 notes are in the Inbox'), await toast());
await undo();
check(
  'Undo brings the notebook and its notes back',
  await until(() => inBook('Polity') === 3),
  String(inBook('Polity')),
);
await side('Inbox').click({ button: 'right' });
// It cannot be renamed, moved or deleted; its notes can be printed and exported like any notebook's.
check(
  'the Inbox has New note, print and export, and nothing that would change it',
  (await page.locator('.layer [role="menuitem"]').allTextContents()).join() === 'New note here,Print or save as PDF,Export as Markdown', // prettier-ignore
);
await page.keyboard.press('Escape');

// ---- tags ------------------------------------------------------------------------------------------
await side('polity/parliament').click();
await side('polity/parliament').click({ button: 'right' });
await menuRow('Rename').click();
await page.keyboard.type('gs2/parliament');
await page.keyboard.press('Enter');
check('a tag is renamed', await until(() => tagged('gs2/parliament') === 2), String(tagged('gs2/parliament')));
check('and the open place goes with it', await until(async () => (await head()) === '#gs2/parliament'), await head());
await undo();
check('Undo renames it back', await until(() => tagged('polity/parliament') === 2 && tagged('gs2/parliament') === 0));
await side('revise').click({ button: 'right' });
check(
  'the menu says how many notes lose a tag',
  (await page.locator('.layer .menu-hint').textContent()) === 'Taken off 1 note',
);
await page.locator('.layer [role="menuitem"]', { hasText: 'Delete tag' }).click();
check(
  'the tag is deleted',
  await until(() => tagged('revise') === 0 && !one("SELECT 1 FROM tags WHERE path = 'revise'")),
);
await undo();
check('Undo gives it back to its notes', await until(() => tagged('revise') === 1));

// ---- sections --------------------------------------------------------------------------------------
const titles = () => page.locator('.side-title').allTextContents();
check(
  'the sections stand as at first',
  (await titles()).join() === 'Pinned,Notebooks,Tags,Searches',
  (await titles()).join(),
);
await page.locator('.side-title', { hasText: 'Tags' }).click({ button: 'right' });
await menuRow('Move up').click();
check('a section moves up', await until(async () => (await titles()).join() === 'Pinned,Tags,Notebooks,Searches'));
await undo();
check('Undo puts it back', await until(async () => (await titles()).join() === 'Pinned,Notebooks,Tags,Searches'));
await drag(page.locator('.side-head', { hasText: 'Tags' }), page.locator('.side-head', { hasText: 'Pinned' }), {
  x: 30,
  y: 4,
});
check(
  'sections can be dragged among each other',
  await until(async () => (await titles()).join() === 'Tags,Pinned,Notebooks,Searches'),
  (await titles()).join(),
);
await undo();
await until(async () => (await titles()).join() === 'Pinned,Notebooks,Tags,Searches');
await page.locator('.side-head [aria-label="Options for Tags"]').focus();
await page.keyboard.press('Enter');
for (let i = 0; i < 5 && (await focused()).trim() !== 'Hide'; i += 1) await page.keyboard.press('ArrowDown');
await page.keyboard.press('Enter');
check('a section is hidden, by keys alone', await until(async () => !(await titles()).includes('Tags')));
await page.locator('.side-foot [aria-label="Sidebar options"]').click();
await page.locator('.layer [role="menuitemcheckbox"]', { hasText: 'Tags' }).click();
check('and shown again from the menu of the sidebar', await until(async () => (await titles()).includes('Tags')));
await page.locator('.side-title', { hasText: 'Notebooks' }).click();
check('a section folds', await until(async () => !(await sideNames()).includes('Ethics')));

check('there is a row for clips, since one was brought', (await side('Clips').count()) === 1);
await side('Clips').click();
check(
  'it lists them',
  await until(async () => (await count()) === '1' && (await row('Monsoon explained').count()) === 1),
);

await kit.end();
