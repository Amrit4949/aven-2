/* npm run test:app: "Cell colour" gives one cell, or all the chosen ones, one of the seven colours or none, by the
   right press and by the menu key, in one step of undo. */
import { start, until } from './pasteKit.mjs';

const kit = await start();
const { check, wait } = kit;
const { page } = kit;

const t = (text) => ({ type: 'text', text });
const cell = (text, fill = null) => ({ type: 'tableCell', attrs: { fill }, content: [{ type: 'paragraph', content: [t(text)] }] }); // prettier-ignore
const row = (...content) => ({ type: 'tableRow', content });
const id = await kit.make('Cells', [
  {
    type: 'table',
    content: [row(cell('a1'), cell('b1'), cell('c1')), row(cell('a2'), cell('b2'), cell('c2', 'green'))],
  },
  { type: 'paragraph', content: [t('After.')] },
]);
await kit.open('Cells');
const fills = async () => {
  await kit.saved();
  const table = kit.doc(id)[0];
  return table.content.map((r) => r.content.map((c) => c.attrs?.fill ?? '-').join(' ')).join(' / ');
};
const at = (words) => page.locator('.note td', { hasText: words });
const words = page.locator('[role="menu"][aria-label="Words"]');
const colours = page.locator('[role="menu"][aria-label="Cell colour"]');
const pick = async (name) => {
  await words.locator('button', { hasText: 'Cell colour' }).click();
  await colours.locator('button', { hasText: name }).click();
  await wait(200);
};
const start_ = await fills();

await at('b1').click();
await at('b1').click({ button: 'right' });
await words.waitFor();
await words.locator('button', { hasText: 'Cell colour' }).click();
const offered = await colours.locator('button .menu-label').allTextContents();
check(
  'the seven colours and “No colour”',
  offered.join() === 'Grey,Red,Orange,Yellow,Green,Blue,Purple,No colour',
  offered.join(),
);
await colours.locator('button', { hasText: 'Yellow' }).click();
check('the cell at the caret alone takes it', (await fills()) === '- yellow - / - - green', await fills());
await page.keyboard.press('Control+z');
check('and one undo takes it away', (await fills()) === start_, await fills());
await page.keyboard.press('Control+y');

// Cells chosen by a drag, the last of them green already: all of them are to take it.
const from = await at('a2').boundingBox();
const to = await at('c2').boundingBox();
await page.mouse.move(from.x + 8, from.y + from.height / 2);
await page.mouse.down();
await page.mouse.move(to.x + 12, to.y + to.height / 2, { steps: 6 });
await page.mouse.up();
check('(three cells are chosen)', await until(async () => (await page.locator('.note .selectedCell').count()) === 3));
await at('b2').click({ button: 'right' });
await words.waitFor();
check('a right press on chosen cells keeps them chosen', (await page.locator('.note .selectedCell').count()) === 3);
await pick('Green');
check('all the chosen cells take it', (await fills()) === '- yellow - / green green green', await fills());
await page.keyboard.press('Control+z');
check('in one step of undo', (await fills()) === '- yellow - / - - green', await fills());

await at('b1').click();
await page.keyboard.press('Shift+F10');
await words.waitFor();
await words.locator('button', { hasText: 'Cell colour' }).focus();
await page.keyboard.press('Enter');
await colours.waitFor();
for (let i = 0; i < 7; i += 1) await page.keyboard.press('ArrowDown');
await page.keyboard.press('Enter');
check(
  'by the menu key and the arrows: “No colour” takes it away',
  (await fills()) === '- - - / - - green',
  await fills(),
);
await page.keyboard.type('!');
await kit.saved();
check('and the keys are back in the cell', JSON.stringify(kit.doc(id)[0]).includes('!'));

// A right press goes by what is pressed, also where the caret was somewhere else a moment before.
await page.locator('.note p', { hasText: 'After.' }).click();
await at('a1').click({ button: 'right' });
await words.waitFor();
await pick('Blue');
check(
  'a right press on a cell from outside colours that cell',
  (await fills()) === 'blue - - / - - green',
  await fills(),
);
await page.keyboard.press('Control+z');
await at('b1').click();
await at('c1').click({ button: 'right' });
await words.waitFor();
await pick('Red');
check('and from another cell, the pressed one', (await fills()) === '- - red / - - green', await fills());
await page.keyboard.press('Control+z');
await page.locator('.note p', { hasText: 'After.' }).click({ button: 'right' });
await words.waitFor();
check('outside a table it is not offered', (await words.locator('button', { hasText: 'Cell colour' }).count()) === 0);
await page.keyboard.press('Escape');

await kit.end();
