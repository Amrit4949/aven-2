/* npm run test:app, first part: uses the real app the way a person does, on a scratch library, and looks
   into the library file itself to see what was really saved. */
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { clean, fill, scratch, startApp } from './app.mjs';

const profile = scratch();
fill(profile);
const db = new DatabaseSync(path.join(profile, 'Library', 'library.db'), { readOnly: true });
const all = () =>
  Object.fromEntries(
    db
      .prepare('SELECT id, title, text, doc, rev, page, trashedAt FROM notes')
      .all()
      .map((n) => [n.title || n.text.split('\n')[0], n]),
  );
let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};
const until = async (fn, ms = 4000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (await fn()) return true;
    await new Promise((r) => {
      setTimeout(r, 50);
    });
  }
  return false;
};
const same = (a, b, except = []) =>
  Object.keys(a).filter(
    (k) => !except.includes(k) && (a[k].doc !== b[k]?.doc || a[k].rev !== b[k]?.rev || a[k].title !== b[k]?.title),
  );

const first = all();
let { app, page, trouble } = await startApp(profile);
const row = (title) => page.locator('.list-row', { has: page.locator('.list-title', { hasText: title }) }).first();
const caretAtEnd = async () => {
  await page.locator('.note').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+End');
};

// Opening notes, slowly and as fast as possible, changes nothing.
await page.click('.side-row:has-text("Notes")');
const titles = Object.keys(first);
for (const t of titles) {
  await row(t).click();
  await page.waitForTimeout(60);
}
for (let i = 0; i < 40; i += 1) await row(titles[(i * 7) % titles.length]).click({ noWaitAfter: true });
await page.waitForTimeout(3000);
check('opening every note changes no note', same(first, all()).length === 0, same(first, all()).join(', '));

// Words typed just before another note is opened are saved in the right note.
await row('Rocks and minerals').click();
await page.waitForTimeout(150);
await caretAtEnd();
await page.keyboard.type(' typed and gone');
await row('Essay openings').click();
check(
  'words typed a moment before leaving are saved',
  await until(() => all()['Rocks and minerals'].text.includes('typed and gone')),
);
await page.waitForTimeout(800);
check(
  'and no other note changed',
  same(first, all(), ['Rocks and minerals']).length === 0,
  same(first, all()).join(', '),
);

// A new note exists only once something is typed.
const count = Object.keys(all()).length;
await page.keyboard.press('Control+n');
await page.waitForTimeout(700);
check('a new note with no words is not kept', Object.keys(all()).length === count);
await page.keyboard.type('A quick thought');
await page.keyboard.press('Enter');
await page.keyboard.insertText('राष्ट्रपति');
check(
  'typing makes it real, in English and Hindi',
  await until(() => all()['A quick thought']?.text.includes('राष्ट्रपति')),
);

// Buttons and keys.
await row('Integrity and probity').click();
await page.waitForTimeout(200);
await page
  .locator('.note li', { hasText: 'Objectivity' })
  .locator('p')
  .first()
  .dblclick({ position: { x: 150, y: 10 } });
check('the bar over chosen words appears', await until(() => page.locator('.select-bar').isVisible()));
await page.locator('.select-bar [aria-label="Underline"]').click();
check('its underline is saved', await until(() => all()['Integrity and probity'].doc.includes('"underline"')));
await page.keyboard.press('Control+z');
check('one undo takes it back', await until(() => !all()['Integrity and probity'].doc.includes('"underline"')));
await page.keyboard.press('Control+=');
check(
  "Ctrl+= makes this note's letters bigger",
  await until(() => JSON.parse(all()['Integrity and probity'].page).size === 17),
);
check(
  'the page itself does not zoom',
  (await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.getZoomFactor())) === 1,
);

// Search.
await page.keyboard.press('Control+k');
await page.keyboard.type('अनुच्छेद 53');
check(
  'search finds a Hindi note',
  await until(async () => (await page.locator('.palette-row b').first().textContent()) === 'संघ की कार्यपालिका'),
);
await page.keyboard.press('Enter');
check(
  'Enter opens it',
  await until(async () => (await page.locator('.note-title').inputValue()) === 'संघ की कार्यपालिका'),
);

// Half a laptop screen: one thing at a time, and nothing cut off.
const inHalf = async (width) => {
  await app.evaluate(({ BrowserWindow }, w) => BrowserWindow.getAllWindows()[0].setSize(w, 720), width);
  await until(() => page.evaluate((w) => window.innerWidth <= w, width));
  await page.waitForTimeout(150);
  return page.evaluate(
    () =>
      document.documentElement.scrollWidth <= window.innerWidth &&
      document.querySelector('.toolbar').scrollWidth <= document.querySelector('.toolbar').clientWidth,
  );
};
check(
  'in a window of 683 the note has all the room',
  (await inHalf(683)) && !(await page.locator('.note-list').isVisible()),
);
await page.click('.note-top [aria-label="Back to the list"]');
check(
  'its first button leads back to the list',
  await until(
    async () => (await page.locator('.note-list').isVisible()) && !(await page.locator('.note-view').isVisible()),
  ),
);
await row('संघ की कार्यपालिका').click();
await page.waitForTimeout(200);
check('in a window of 1093 nothing is cut off', (await inHalf(1093)) && (await page.locator('.note-list').isVisible()));

// Settings fits too: in half a screen, in the smallest window, and there with the largest app size.
await page.keyboard.press('Control+,');
for (const [width, scale] of [
  [683, 1],
  [480, 1],
  [480, 1.5],
]) {
  await inHalf(width);
  await app.evaluate(({ BrowserWindow }, s) => BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(s), scale);
  for (const group of await page.locator('.set-groups .side-row').all()) {
    await group.click({ force: true });
    await page.waitForTimeout(150);
    const out = await page.evaluate(() => {
      const body = document.querySelector('.set-scroll');
      const right = body.getBoundingClientRect().left + body.clientWidth;
      const past = [...body.querySelectorAll('*')].filter((e) => e.getBoundingClientRect().right > right + 0.5);
      const more = body.scrollWidth > body.clientWidth ? ['a sideways scroll bar'] : [];
      return [...more, ...past.map((e) => e.className || e.textContent)].join(', ');
    });
    check(`Settings, ${await group.textContent()}, at ${width} px and ${scale * 100} %: nothing cut off`, !out, out);
  }
}
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.setZoomFactor(1));
await page.keyboard.press('Escape');
await inHalf(1360);

// Closing right after a key press loses nothing.
await page.waitForTimeout(200);
await caretAtEnd();
await page.keyboard.type(' last words');
const closed = app.waitForEvent('close');
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
await closed;
check('words typed just before closing are saved', all()['संघ की कार्यपालिका'].text.includes('last words'));
check('no error in the window', trouble.length === 0, trouble.join(' | '));

({ app, page, trouble } = await startApp(profile));
await page.click('.side-row:has-text("Notes")');
await row('संघ की कार्यपालिका').click();
check(
  'and are there after a new start',
  await until(async () => (await page.locator('.note').textContent()).includes('last words')),
);

// What is typed on Home outlives leaving the page, and closing the window at once.
const pad = (name) => page.locator(`textarea[aria-label="${name}"]`);
await page.click('.side-row:has-text("Home")');
await pad('Quick note').fill('Ask about Article 31A');
await page.click('.side-row:has-text("Tasks")');
await page.click('.side-row:has-text("Home")');
check(
  'a quick note is still there after leaving Home',
  (await pad('Quick note').inputValue()) === 'Ask about Article 31A',
);
await pad('Scratch pad').fill('Read chapter 7 again');
const shut = app.waitForEvent('close');
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
await shut;
({ app, page, trouble } = await startApp(profile));
check(
  'and both pads after closing at once',
  (await pad('Scratch pad').inputValue()) === 'Read chapter 7 again' &&
    (await pad('Quick note').inputValue()) === 'Ask about Article 31A',
);
await page.click('.quick-foot button');
check(
  'saving a quick note empties the field',
  await until(
    async () =>
      (await pad('Quick note').inputValue()) === '' &&
      Object.values(all()).some((n) => n.text === 'Ask about Article 31A'),
  ),
);
await app.close();
db.close();
clean(profile);
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
