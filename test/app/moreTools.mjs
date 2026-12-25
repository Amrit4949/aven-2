/* npm run test:app: the tools that a narrow row puts into "More". At 1360 and at 683 px each of them is pressed there
   and by its key: both do the same, one undo takes it back, and what cannot act now is greyed and says why. */
import { start } from './pasteKit.mjs';

/** The groups that leave the row first at these widths, with their keys. A quote has none. */
const TOOLS = [
  ['Bigger words', 'Control+Shift+.'],
  ['Smaller words', 'Control+Shift+,'],
  ['Superscript', 'Control+Shift+='],
  ['Subscript', 'Control+Shift+-'],
  ['Quote', null],
  ['Code', 'Control+e'],
];

const kit = await start();
const { check, wait, page } = kit;
const now = () => page.evaluate(() => JSON.stringify(document.querySelector('.note').editor.getJSON().content));
const more = () => page.locator('.toolbar [aria-label="More tools"]').click();
const row = (label) =>
  page.locator('[role="menu"][aria-label="More tools"] button').filter({
    has: page.locator('.menu-label', { hasText: new RegExp(`^${label}$`) }),
  });
const inRow = (label) =>
  page.locator(`.toolbar .tool-group:not([hidden]) [aria-label^="${label}"]`).first().isVisible();

for (const width of [1360, 683]) {
  await kit.app.evaluate(({ BrowserWindow }, w) => BrowserWindow.getAllWindows()[0].setContentSize(w, 800), width);
  await wait(400);
  await kit.fresh(`Tools at ${width}`, [{ type: 'paragraph', content: [{ type: 'text', text: 'alpha beta gamma' }] }]);
  await more();
  check(
    `${width}: with nothing written Undo is greyed and says why`,
    (await row('Undo').isDisabled()) && Boolean(await row('Undo').getAttribute('data-tip')),
  );
  check(`${width}: Redo too`, (await row('Redo').isDisabled()) && Boolean(await row('Redo').getAttribute('data-tip')));
  check(
    `${width}: and Tidy up, where nothing is broken`,
    (await row('Tidy up').isDisabled()) && Boolean(await row('Tidy up').getAttribute('data-tip')),
  );
  await page.keyboard.press('Escape');
  for (const [label, key] of TOOLS) {
    const still = await now();
    await kit.caret(7, 11);
    await more();
    check(
      `${width}: ${label} is under More and not in the row`,
      (await row(label).count()) === 1 && !(await inRow(label)),
    );
    await row(label).click();
    await wait();
    const pressed = await now();
    check(`${width}: ${label} from More does something`, pressed !== still);
    check(
      `${width}:   and the menu is gone, the words still chosen`,
      (await page.locator('.menu').count()) === 0 && (await page.evaluate(() => getSelection().toString())) === 'beta',
    );
    // Undo and Redo are pressed under More as well.
    await more();
    await row('Undo').click();
    await wait();
    check(`${width}:   Undo from More takes it back`, (await now()) === still);
    await more();
    await row('Redo').click();
    await wait();
    check(`${width}:   and Redo brings it again`, (await now()) === pressed);
    await page.keyboard.press('Control+z');
    await wait();
    if (key) {
      await kit.caret(7, 11);
      await page.keyboard.press(key);
      await wait();
      check(`${width}:   ${key} does the same`, (await now()) === pressed, `${await now()} in place of ${pressed}`);
      await page.keyboard.press('Control+z');
      await wait();
    }
    check(`${width}:   one undo by its key too`, (await now()) === still);
  }
}
await kit.end();
