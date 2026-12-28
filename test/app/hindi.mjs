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
// The library has it a moment before the window reads it again.
check('the row shows it', await until(async () => (await side(name).count()) === 1));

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
// A pinned note has the same name; the tag stands below it, once the window has read it. Before that the last row of
// the name is the note's, whose menu has no "Rename".
const named = page.locator('.side-row', { hasText: /^राज्य सभा/ });
check(
  'the tag stands in the sidebar, below the note of its name',
  await until(async () => (await named.count()) === 2),
);
await named.last().click({ button: 'right' });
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

// ---- "[[" in the note, and typing there while words are lit ------------------------------------------
const make = (title, text) =>
  page.evaluate(
    ([title, text]) =>
      window.aven
        .call('createNote', [
          {
            title,
            doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] },
          },
        ])
        .then((n) => n.id),
    [title, text],
  );
const preamble = await make('संविधान की प्रस्तावना', 'हम भारत के लोग');
const writer = await make('Hindi links', 'पढ़ें');
await side('Home').click();
await side('Notes').click();
await page.locator('.list-row', { hasText: 'Hindi links' }).click();
await wait(400);
const line = () => page.locator('.note > p').first().textContent();
const chips = () => page.locator('.note [data-chip="noteLink"]');
const SAMVIDHAN = ['स', 'सं', 'संव', 'संवि', 'संविध', 'संविधा', 'संविधान'];
/** The same in the note itself, where there is no field with a value to read. */
async function writeInNote(word, steps) {
  const acted = [];
  const had = await line();
  for (const step of steps) {
    await compose(step);
    for (const key of KEYS) {
      const { taken, left } = await imeKey(key);
      if (taken || left) acted.push(key);
    }
    if ((await line()) !== had + step) acted.push(`“${await line()}”`);
  }
  await commit(word);
  await wait(200);
  return acted;
}
await page.locator('.note > p').first().click();
await page.keyboard.press('End');
await page.keyboard.type(' [[');
await page.locator('.link-menu').waitFor();
quiet('link list', await writeInNote('संविधान', SAMVIDHAN));
check('the words arrive whole after “[[”', (await line()) === 'पढ़ें [[संविधान', await line());
check('no link was put in by the keys of the input method', (await chips().count()) === 0);
check(
  'the list offers the note by the whole word',
  await until(async () =>
    (await page.locator('.link-menu .menu-label').allTextContents()).includes('संविधान की प्रस्तावना'),
  ),
);
await page.keyboard.press('Enter');
check('Enter afterwards puts the link in', await until(async () => (await chips().count()) === 1), await line());
check('to the note meant', await until(() => stored2().includes(preamble)));
function stored2() {
  return one('SELECT doc FROM notes WHERE id = ?', writer).doc;
}

// ---- a comment ---------------------------------------------------------------------------------------
await page.locator('.note > p').first().click({ clickCount: 3 });
await page.keyboard.press('Control+Shift+M');
const remark = page.locator('.comment-box textarea');
await remark.waitFor();
quiet('comment', await write('राज्य सभा', RAJYA));
check('the comment field holds the whole word', (await value()) === 'राज्य सभा', await value());
await compose('अ');
await imeKey('Escape');
await imeKey('Enter');
check('Escape and Enter meanwhile leave the box where it is', (await remark.count()) === 1);
await commit('');
await page.keyboard.press('Enter');
const remarks = () => sql('SELECT text FROM comments WHERE noteId = ?', writer).map((c) => c.text);
check('and the comment arrives whole', await until(() => remarks().join() === 'राज्य सभा'), remarks().join());
await page.locator('[aria-label="Note options"]').click();
await menuRow('Comments').click();
await page.locator('.comment-list li button', { hasText: 'Edit' }).click();
await page.keyboard.type(' ');
quiet('editing a comment', await write('नीति', NITI));
await page.keyboard.press('Enter');
check('and is edited whole', await until(() => remarks().join() === 'राज्य सभा नीति'), remarks().join());
await page.keyboard.press('Escape');

await page.keyboard.press('Control+f');
await page.locator('.find-bar [aria-label="Find"]').fill('पढ़ें');
await page
  .locator('.note > p')
  .first()
  .click({ position: { x: 4, y: 8 } });
await page.keyboard.press('End');
await page.keyboard.type(' ');
quiet('typing with the find bar open', await writeInNote('राज्य सभा', RAJYA));
check('the words arrive whole', (await line()).endsWith(' राज्य सभा'), await line());
check('and the found word is still lit', (await page.locator('.note .find-hit').count()) >= 1);
await page.keyboard.press('Escape');

await page.keyboard.press('Control+k');
await page.locator('.palette input').fill('पढ़ें');
await page.locator('.palette-row', { hasText: 'Hindi links' }).click();
await wait(400);
check('the searched word is lit', (await page.locator('.note .find-hit').count()) === 1);
await page
  .locator('.note > p')
  .first()
  .click({ position: { x: 4, y: 8 } });
await page.keyboard.press('End');
await page.keyboard.type(' ');
quiet('typing while words are lit', await writeInNote('नीति', NITI));
check('the words arrive whole', (await line()).endsWith(' नीति'), await line());
check('and then the lights go out', await until(async () => (await page.locator('.note .find-hit').count()) === 0));
await wait(1500);

// ---- the caption under a picture ------------------------------------------------------------------------
const map = await page.evaluate(async () => {
  const canvas = document.createElement('canvas');
  canvas.width = 320;
  canvas.height = 200;
  const blob = await new Promise((done) => canvas.toBlob(done, 'image/png'));
  const file = await window.aven.ask('file.add', [new Uint8Array(await blob.arrayBuffer()), 'map.png']);
  return window.aven
    .call('createNote', [
      {
        title: 'A map with a caption',
        doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'picture', attrs: { id: file.id } }] }] },
      },
    ])
    .then((n) => n.id);
});
await side('Notes').click();
await page.locator('.list-row', { hasText: 'A map with a caption' }).click();
await wait(400);
await page.locator('.note .pic img').click();
await page.locator('.picture-bar [aria-label="Caption"]').click();
const caption = page.locator('.note .pic-caption');
await caption.waitFor();
const captioned = () =>
  JSON.parse(one('SELECT doc FROM notes WHERE id = ?', map).doc).content[0].content[0].attrs.caption;
quiet('caption', await write('राज्य सभा', RAJYA));
check('the caption holds the whole word', (await value()) === 'राज्य सभा', await value());
await compose('अ');
await imeKey('Escape');
await imeKey('Enter');
check(
  'Escape and Enter meanwhile leave the caret in the caption',
  await caption.evaluate((f) => document.activeElement === f),
);
await commit('');
await page.keyboard.press('Enter');
check('and the caption arrives whole', await until(() => captioned() === 'राज्य सभा'), captioned());
await caption.click();
await page.keyboard.press('End');
await page.keyboard.type(' ');
quiet('writing on in a caption', await write('नीति', NITI));
// Leaving the field while the last word is still composed.
await compose('संवि');
await side('Home').click();
check(
  'a word still composed when the caption is left is kept too',
  await until(() => captioned() === 'राज्य सभा नीतिसंवि'),
  captioned(),
);
await wait(1500);

// ---- the words of a picture ----------------------------------------------------------------------------
// The same picture, which has no words: they are typed into its box.
await side('Notes').click();
await page.locator('.list-row', { hasText: 'A map with a caption' }).click();
await wait(400);
const wordsOfMap = () =>
  one('SELECT words FROM files WHERE id IN (SELECT fileId FROM note_files WHERE noteId = ?)', map).words;
const box = page.getByRole('dialog', { name: 'Words in this picture' });
const copyText = async () => {
  await page.locator('.note .pic img').click();
  await page.locator('.picture-bar [aria-label="Copy text"]').click();
  await box.locator('textarea').waitFor({ timeout: 90_000 });
};
await copyText();
quiet('words of a picture', await write('राज्य सभा', RAJYA));
check('the box holds the whole word', (await value()) === 'राज्य सभा', await value());
await compose('अ');
await imeKey('Escape');
check('Escape meanwhile leaves the box', (await box.count()) === 1);
await commit('');
await box.getByRole('button', { name: 'Done' }).click();
check('and the words arrive whole', await until(() => wordsOfMap() === 'राज्य सभा'), wordsOfMap());
await copyText();
await page.keyboard.press('Control+End');
await page.keyboard.type(' ');
// Closing the box while the last word is still composed.
await compose('संवि');
await box.getByRole('button', { name: 'Done' }).click();
check('a word still composed when the box is closed is kept too', await until(() => wordsOfMap() === 'राज्य सभा संवि'), wordsOfMap()); // prettier-ignore
await wait(1500);

// ---- beside a drawing box -----------------------------------------------------------------------------
const boxed = (title, after) =>
  page.evaluate(
    ([title, after]) => {
      const ink = [{ tool: 'pen', size: 1, color: 'red', pts: '0A_oB2SgH6AGAA' }];
      const content = [{ type: 'drawing', attrs: { height: 160, ink } }, after];
      return window.aven.call('createNote', [{ title, doc: { type: 'doc', content } }]).then((n) => n.id);
    },
    [title, after],
  );
const map2 = await boxed('Words round a box', { type: 'paragraph', content: [{ type: 'text', text: 'नीचे' }] });
const map3 = await boxed('A line after a box', { type: 'paragraph' });
const blocksOf = (id) =>
  JSON.parse(one('SELECT doc FROM notes WHERE id = ?', id).doc)
    .content.map((n) =>
      n.type === 'drawing' ? `[box ${n.attrs.ink.length}]` : (n.content ?? []).map((c) => c.text).join(''),
    )
    .join('|');
const openRow = async (title) => {
  await side('Notes').click();
  await page.locator('.list-row', { hasText: title }).click();
  await wait(400);
};
// The box chosen: what an input method writes goes after it, never over it. Its key comes first, as on Windows.
await openRow('Words round a box');
await page.locator('.note .drawing').click();
await wait(150);
check('the box is chosen', (await page.locator('.note .drawing.ProseMirror-selectednode').count()) === 1);
await imeKey('Process');
quiet(
  'beside a box',
  await (async () => {
    const acted = [];
    for (const step of SAMVIDHAN) {
      await compose(step);
      for (const key of KEYS) if ((await imeKey(key)).taken) acted.push(key);
    }
    await commit('संविधान');
    return acted;
  })(),
);
check(
  'Hindi typed with a box chosen arrives whole in a line after it, and the box stays',
  await until(() => blocksOf(map2) === '[box 1]|संविधान|नीचे'),
  blocksOf(map2),
);
// Right after a box, in an empty line.
await openRow('A line after a box');
await page.locator('.note > p').last().click();
for (const step of RAJYA) await compose(step);
await commit('राज्य सभा');
check(
  'and whole at the start of the line after a box',
  await until(() => blocksOf(map3) === '[box 1]|राज्य सभा'),
  blocksOf(map3),
);
await wait(1500);

const heard = await page.evaluate(() => window.composed);
check(
  'the browser did compose these words',
  heard.filter((h) => h.startsWith('compositionstart')).length >= 7 &&
    heard.includes('compositionend राज्य सभा') &&
    heard.includes('compositionend नीति'),
  heard.join(' | '),
);
await kit.end([], [mine, preamble, writer, map, map2, map3]);
