/* npm run test:app: Hindi through an input method, in the fields where names and words are typed: the filter of
   the list, renaming in the sidebar, and the menus with a field. The signs are composed by the browser itself,
   as they are when Windows' input method sends them, and the keys pressed meanwhile say that they belong to
   it. Nothing may act on such a key, and each word must arrive whole. */
import { start, until } from './placesKit.mjs';

const kit = await start();
const { check, wait, sql, one, side, menuRow, count, chosen, tagged, bookOf, page } = kit;
const cdp = await kit.app.context().newCDPSession(page);
const compose = (text) =>
  cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
const commit = (text) => cdp.send('Input.insertText', { text });
await page.evaluate(() => {
  window.composed = [];
  for (const type of ['compositionstart', 'compositionend'])
    window.addEventListener(type, (e) => window.composed.push(`${type} ${e.data}`), true);
});
/** A key that goes to the input method: the page hears of it, marked as such. */
const imeKey = (key) =>
  page.evaluate((k) => {
    const el = document.activeElement;
    const e = new KeyboardEvent('keydown', {
      key: k,
      keyCode: 229,
      isComposing: true,
      bubbles: true,
      cancelable: true,
    });
    el.dispatchEvent(e);
    return { taken: e.defaultPrevented, left: document.activeElement !== el };
  }, key);
const KEYS = ['Enter', 'Escape', 'ArrowDown', 'ArrowUp', 'Home', 'End', 'Delete', 'Tab', ' '];
const value = () => page.evaluate(() => document.activeElement?.value ?? null);
/** Composes a word sign by sign, as a phonetic keyboard does, and presses every key that acts elsewhere. */
async function write(word, steps) {
  const acted = [];
  // A name that is chosen as a whole is written over.
  const had = await page.evaluate(() => {
    const { value: v, selectionStart, selectionEnd } = document.activeElement;
    return v.slice(0, selectionStart) + v.slice(selectionEnd);
  });
  for (const step of steps) {
    await compose(step);
    for (const key of KEYS) {
      const { taken, left } = await imeKey(key);
      if (taken || left) acted.push(key);
    }
    if ((await value()) !== had + step) acted.push(`“${await value()}”`);
  }
  await commit(word);
  return acted;
}
const quiet = (name, acted) => check(`${name}: no key acts while a sign is composed`, !acted.length, acted.join());
const library = () => JSON.stringify(sql('SELECT id, notebookId, trashedAt, pinnedAt FROM notes ORDER BY id'));
const RAJYA = ['र', 'रा', 'राज', 'राज्', 'राज्य', 'राज्य स', 'राज्य सभा'];
const NITI = ['n', 'ni', 'नि', 'नित', 'नीति'];

// ---- renaming in the row ---------------------------------------------------------------------------
await side('Ethics').click({ button: 'right' });
await menuRow('Rename').click();
await page.locator('.side-name').waitFor();
await page.keyboard.press('End');
const start1 = library();
await page.keyboard.type(' ');
quiet('rename', await write('राज्य सभा', RAJYA));
check('the field is still there', (await page.locator('.side-name').count()) === 1);
await page.keyboard.press('Enter');
const name = 'Ethics राज्य सभा';
check('the new name arrives whole', await until(() => Boolean(one('SELECT 1 FROM notebooks WHERE name = ?', name))));
check('the row shows it', (await side(name).count()) === 1);

await side(name).click({ button: 'right' });
await menuRow('Rename').click();
await page.locator('.side-name').waitFor();
await compose('संवि');
await compose('संविधान');
await side('Home').click(); // leaving the field while the last word is still composed
check(
  'a word still composed when the field is left is kept too',
  await until(() => Boolean(one("SELECT 1 FROM notebooks WHERE name = 'संविधान'"))),
  sql('SELECT name FROM notebooks')
    .map((b) => b.name)
    .join(),
);
check('no note was touched by any of these keys', library() === start1);

// ---- the filter of the list --------------------------------------------------------------------------
await side('Notes').click();
await page.locator('.list-row').first().waitFor();
await page.locator('.list-row').nth(2).click();
await wait(400);
const all = await count();
await page.locator('.list-head [aria-label="Filter"]').click();
await page.locator('.list-filter input').waitFor();
quiet('filter', await write('राज्य सभा', RAJYA));
check('the filter holds the whole word', (await value()) === 'राज्य सभा', await value());
const found = () =>
  sql("SELECT id FROM notes WHERE trashedAt IS NULL AND (text LIKE '%राज्य सभा%' OR title LIKE '%राज्य सभा%')").length;
check('and the list is narrowed by it', await until(async () => Number(await count()) === found()), await count());
await compose('अ');
await imeKey('Escape');
check('Escape meanwhile leaves the filter', (await page.locator('.list-filter').count()) === 1);
await commit('');
await page.keyboard.press('Escape');
await page.keyboard.press('Escape');
check('and afterwards it empties and closes it', await until(async () => (await count()) === all), await count());
check('nothing was chosen, moved or put in the trash', (await chosen()) === '' && library() === start1);

// ---- the menus with a field --------------------------------------------------------------------------
const target = await page.locator('.list-row').nth(4).locator('.list-title').textContent();
await page.locator('.list-row').nth(4).click({ button: 'right' });
await menuRow('Move to').click();
await page.locator('.menu-search input').waitFor();
quiet('move to', await write('नीति', NITI));
check('the menu is still open and offers the whole word', (await menuRow('New notebook “नीति”').count()) === 1);
check('no note moved meanwhile', library() === start1);
await page.keyboard.press('Enter');
check('Enter afterwards makes the notebook and moves the note', await until(() => bookOf(target) === 'नीति'));
await page.locator('.list-row').nth(4).click({ button: 'right' });
await menuRow('Add tag').click();
await page.locator('.menu-search input').waitFor();
quiet('add tag', await write('राज्य सभा', RAJYA));
await page.keyboard.press('Enter');
check('the tag arrives whole', await until(() => tagged('राज्य सभा') === 1));
// A pinned note has the same name; the tag stands below it.
await page
  .locator('.side-row', { hasText: /^राज्य सभा/ })
  .last()
  .click({ button: 'right' });
await menuRow('Rename').click();
await page.locator('.side-name').waitFor();
quiet('rename a tag', await write('नीति', NITI));
await page.keyboard.press('Enter');
check('and is renamed whole', await until(() => tagged('नीति') === 1 && tagged('राज्य सभा') === 0));
await side('संविधान').click({ button: 'right' });
await menuRow('Move to a space').click();
await page.locator('.menu-search input').waitFor();
quiet('move to a space', await write('राज्य सभा', RAJYA));
await page.keyboard.press('Enter');
check(
  'a new space gets the whole name',
  await until(() => Boolean(one("SELECT 1 FROM spaces WHERE name = 'राज्य सभा'"))),
);

// ---- find and replace in the open note ---------------------------------------------------------------
const mine = await page.evaluate(() =>
  window.aven
    .call('createNote', [
      {
        title: 'Houses of Parliament',
        doc: {
          type: 'doc',
          content: [1, 2, 3].map((i) => ({
            type: 'paragraph',
            content: [{ type: 'text', text: `${i} राज्य सभा का सत्र` }],
          })),
        },
      },
    ])
    .then((n) => n.id),
);
await side('Notes').click();
await page.locator('.list-row', { hasText: 'Houses of Parliament' }).click();
await wait(400);
const stored = () => one('SELECT doc, text, rev FROM notes WHERE id = ?', mine);
const unwritten = stored().doc;
const hits = () => page.locator('.find-count').textContent();
await page.keyboard.press('Control+h');
const findField = page.locator('.find-bar [aria-label="Find"]');
quiet('find', await write('राज्य सभा', RAJYA));
check('the find field holds the whole word', (await value()) === 'राज्य सभा', await value());
check('and it is found', (await hits()) === '1 of 3', await hits());
await compose('अ');
await imeKey('Escape');
await imeKey('Enter');
check('Escape and Enter meanwhile leave the bar where it is', (await page.locator('.find-bar').count()) === 1);
await commit('');
await findField.fill('राज्य');
await page.locator('[aria-label="Replace with"]').focus();
quiet('replace with', await write('नीति', NITI));
check('the second field holds the whole word', (await value()) === 'नीति', await value());
check('nothing was replaced while it was composed', stored().doc === unwritten);
await page.locator('[aria-label="Replace all"]').click();
check(
  'and then all three read it',
  await until(() => (stored().text.match(/नीति सभा/g) ?? []).length === 3),
  stored().text,
);
await page.keyboard.press('Escape');

const heard = await page.evaluate(() => window.composed);
check(
  'the browser did compose these words',
  heard.filter((h) => h.startsWith('compositionstart')).length >= 7 &&
    heard.includes('compositionend राज्य सभा') &&
    heard.includes('compositionend नीति'),
  heard.join(' | '),
);
await kit.end([], [mine]);
