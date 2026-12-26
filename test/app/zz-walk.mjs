/* Review only: the "Done when" walk and the search features with real keys. Made-up notes and slides. */
import path from 'node:path';
import { clean, scratch, startApp, until } from './app.mjs';
import { ask } from './library.mjs';
import { slide, SLIDES } from './slideKit.mjs';

const out = '/tmp/claude-0/s/473445126280/scratchpad/review';
const say = (ok, name, more = '') => process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name} ${ok ? '' : more}\n`);
const profile = scratch();
const { app, page, trouble } = await startApp(profile, { size: [1360, 860] });
const sql = (q, ...v) => ask(profile, q, ...v);
const notes = () => JSON.stringify(sql('SELECT id, title, doc, rev, updatedAt FROM notes ORDER BY id'));
const theme = async (name) => {
  await page.keyboard.press('Control+,');
  await page.locator('.set-groups .side-row', { hasText: 'Appearance' }).click();
  await page.locator('.theme', { hasText: name }).click();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
};
const size = async (w) => {
  await app.evaluate(({ BrowserWindow }, width) => BrowserWindow.getAllWindows()[0].setBounds({ width, height: 760 }), w);
  await page.waitForTimeout(400);
};
const shot = (name) => page.screenshot({ path: path.join(out, `${name}.png`) });

// Paste a slide with the keys, as a screenshot.
await page.keyboard.press('Control+n');
await page.locator('.note-view .note').waitFor();
await page.waitForTimeout(400);
await page.locator('.note-title').fill('Lecture on local government');
const png = await slide(app, SLIDES.both);
await app.evaluate(async ({ clipboard, ClipboardItem }, data) => {
  await clipboard.write([new ClipboardItem({ 'image/png': new Blob([Buffer.from(data, 'base64')], { type: 'image/png' }) })]);
}, png.toString('base64'));
await page.locator('.note > *').last().click();
await page.keyboard.press('Control+v');
say(await until(() => sql('SELECT readAt FROM files')[0]?.readAt > 0, 60_000), 'a pasted slide is read');
await page.waitForTimeout(1000);
const before = notes();
for (const [t, w] of [['White', 1360], ['Dark', 1360], ['White', 683], ['Dark', 683]]) {
  await theme(t);
  await size(w);
  await page.keyboard.press('Control+k');
  await page.keyboard.type('sabha');
  await page.waitForTimeout(500);
  await shot(`found-${t}-${w}`);
  say((await page.locator('.palette-row .found-in').count()) === 1, `${t} ${w}: the answer shows it was found in a picture`);
  await page.keyboard.press('Control+Enter');
  await page.waitForTimeout(700);
  await shot(`list-${t}-${w}`);
  await page.keyboard.press('Control+k');
  await page.keyboard.type('women');
  await page.waitForTimeout(400);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(600);
  await page.locator('.note .pic img').click();
  await page.locator('.picture-bar [aria-label="Copy text"]').click();
  await page.locator('.words-box textarea').waitFor();
  await page.waitForTimeout(300);
  await shot(`words-${t}-${w}`);
  await page.keyboard.press('Escape');
}
say(notes() === before, 'searching, opening and copying text changed no note');
await theme('White');
await size(1360);

// Saved searches: two quick presses, odd names, an open quote with the filter, delete and undo.
const count = () => sql('SELECT count(*) AS n FROM searches WHERE deletedAt IS NULL')[0].n;
await page.keyboard.press('Control+k');
await page.keyboard.type('"gram sabha');
await page.waitForTimeout(500);
await page.locator('.palette-row', { hasText: 'Save this search' }).dblclick();
await page.waitForTimeout(800);
say(count() === 1, 'two quick presses keep one search', String(count()));
await page.keyboard.press('Control+a');
await page.keyboard.type('ग्राम 😀 ' + 'x'.repeat(300));
await page.keyboard.press('Enter');
await page.waitForTimeout(600);
say(sql('SELECT name FROM searches')[0].name.startsWith('ग्राम 😀'), 'a long Hindi name is kept');
await shot('search-long-name');
await page.locator('.list-head [aria-label="Filter"]').click();
await page.keyboard.type('women');
await page.waitForTimeout(600);
say((await page.locator('.list-row').count()) === 1, 'the filter narrows a search with an open quote', String(await page.locator('.list-row').count()));
await page.keyboard.press('Escape');
await page.keyboard.press('Escape');
const row = page.locator('.sidebar .side-row', { hasText: 'ग्राम 😀' });
await row.click({ button: 'right' });
await page.getByRole('menuitem', { name: 'Rename' }).click();
await page.keyboard.type('thrown away');
await page.keyboard.press('Escape');
await page.waitForTimeout(400);
say(sql('SELECT name FROM searches')[0].name.startsWith('ग्राम 😀'), 'Escape in the middle of a rename keeps the old name');
await row.click({ button: 'right' });
await page.getByRole('menuitem', { name: 'Delete search' }).click();
await page.waitForTimeout(400);
say(count() === 0, 'a search is deleted with a mark', String(count()));
await page.getByRole('button', { name: 'Undo' }).click();
await page.waitForTimeout(600);
say(count() === 1, 'and Undo brings it back', String(count()));

// The box with nothing, very much, and every odd sign.
for (const typed of ['', '   ', '"', '-', '#', 'in:"', 'has:', 'kind:clip', '😀', 'x'.repeat(2000), '%_\\', 'क्षेत्र']) {
  await page.keyboard.press('Control+k');
  await page.locator('.palette input').fill(typed);
  await page.waitForTimeout(150);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  if (await page.locator('.palette').count()) await page.keyboard.press('Escape');
  if (await page.locator('.scrim').count()) await page.keyboard.press('Escape');
}
say(trouble.length === 0, 'no error in the window', trouble.join(' | ').slice(0, 300));
await app.close();
clean(profile);
