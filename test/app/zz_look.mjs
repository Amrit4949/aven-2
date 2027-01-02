import { start, until } from './pasteKit.mjs';
const kit = await start();
const { page, app, wait } = kit;
const out = process.env.AVEN_LOOK;
const p = (text) => ({ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] });
const cell = (type, text) => ({ type, content: [p(text)] });
const heads = ['Article', 'Subject', 'What it says', 'Amendment', 'Case', 'अनुच्छेद'];
const rows = [
  { type: 'tableRow', content: heads.map((h) => cell('tableHeader', h)) },
  ...[1, 2, 3].map((r) => ({ type: 'tableRow', content: [cell('tableCell', `Art ${14 + r}`), cell('tableCell', 'Right to equality'), cell('tableCell', 'The State shall not deny to any person equality before the law within the territory of India'), cell('tableCell', 'Forty-fourth, 1978'), cell('tableCell', 'A made-up case about a river and the town beside it'), cell('tableCell', 'विधि के समक्ष समता')] })),
];
await kit.make('Rights in a table', [p('The page stays as it is; the table scrolls in its frame.'), { type: 'table', content: rows }, p('Words after the table stay where they are.')]);
await kit.open('Rights in a table');
await page.locator('.note td').first().click();
await page.keyboard.press('Shift+F10');
await page.locator('[role="menuitem"]', { hasText: 'Column of the table' }).click();
await wait(300);
await page.screenshot({ path: out + '/menu.png' });
await page.locator('[role="menuitem"]', { hasText: 'Let it be wider than the page' }).click();
await wait(500);
const themes = async (name) => {
  for (const theme of ['light', 'paper', 'dark']) {
    await page.evaluate((x) => (document.documentElement.dataset.theme = x), theme);
    await wait(250);
    await page.screenshot({ path: `${out}/${name}-${theme}.png` });
  }
  await page.evaluate(() => (document.documentElement.dataset.theme = 'light'));
};
await page.locator('.note .table-frame').evaluate((f) => (f.scrollLeft = 300));
await wait(300);
const c = await page.locator('.note td').nth(3).boundingBox();
await page.mouse.move(c.x + 60, c.y + 30);
await themes('wide');
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setContentSize(683, 800));
await wait(600);
await themes('narrow');
await app.close();
process.exit(0);
