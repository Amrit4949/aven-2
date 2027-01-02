/* npm run test:app: a web address in a note is a link one can see and press, wherever it stands; Ctrl, Shift, a drag
   and the pen leave it be; only http, https and mailto go out. Pressing, hovering and looking change no note.
   The browser is stood in for: what would have gone to it is noted. Runs by itself: it uses the clipboard. */
import { start, until } from './pasteKit.mjs';

const kit = await start();
const { check, wait, sql } = kit;
const { page } = kit;

await kit.app.evaluate(({ shell }) => {
  globalThis.opened = [];
  shell.openExternal = async (url) => void globalThis.opened.push(url);
});
const opened = () => kit.app.evaluate(() => globalThis.opened.splice(0));

const t = (text, ...marks) => ({ type: 'text', text, ...(marks.length ? { marks } : {}) });
const to = (href) => ({ type: 'link', attrs: { href } });
const p = (...content) => ({ type: 'paragraph', content });
const cell = (...content) => ({ type: 'tableCell', content });
const at = (name) => `https://example.org/${name}`;
const link = (name, word = name) => t(word, to(at(name)));

/** One link in each kind of place. */
const places = ['heading', 'paragraph', 'list', 'cell', 'callout', 'quote', 'question', 'answer'];
await kit.make('Where links stand', [
  { type: 'heading', attrs: { level: 2 }, content: [t('A '), link('heading'), t(' here')] },
  p(t('A '), link('paragraph'), t(' here')),
  { type: 'bulletList', content: [{ type: 'listItem', content: [p(t('A '), link('list'), t(' here'))] }] },
  { type: 'table', content: [{ type: 'tableRow', content: [cell(p(t('A '), link('cell')))] }] },
  { type: 'callout', attrs: { kind: 'tip' }, content: [p(t('A '), link('callout'), t(' here'))] },
  { type: 'blockquote', content: [p(t('A '), link('quote'), t(' here'))] },
  {
    type: 'details',
    content: [
      { type: 'detailsSummary', content: [t('A '), link('question'), t(' here')] },
      { type: 'detailsContent', content: [p(t('A '), link('answer'), t(' here'))] },
    ],
  },
  p(t('The end.')),
]);
await kit.open('Where links stand');
// The hidden answer, shown.
await page.keyboard.press('Control+Shift+A');
await wait(300);
const word = (name) => page.locator('.note a', { hasText: name });
/** The caret two letters into the link of that word, with no press. */
const into = async (name) => {
  await page.evaluate((name) => {
    const { editor } = document.querySelector('.note');
    let pos = 0;
    editor.state.doc.descendants((node, at) => {
      if (node.isText && node.text === name) pos = at;
    });
    editor.view.focus();
    editor.commands.setTextSelection(pos + 2);
  }, name);
  await wait(150);
};
const snapshot = () => JSON.stringify(sql('SELECT id, title, doc, rev, updatedAt, page FROM notes ORDER BY id'));
const calm = snapshot();

for (const name of places) {
  const shown = await word(name).evaluate((a) => getComputedStyle(a).cursor);
  check(`in a ${name}: the hand`, shown === 'pointer', shown);
  await word(name).click();
  await wait(250);
  const went = await opened();
  check(`in a ${name}: a press opens it, once`, went.join() === at(name), went.join());
}

await word('paragraph').hover();
const tip = page.locator('.tip');
check(
  'the tip says where it goes',
  await until(
    async () => (await tip.count()) === 1 && (await tip.textContent()) === 'Open example.org/paragraph in the browser',
  ),
  await tip.textContent({ timeout: 200 }).catch(() => 'no tip'),
);
check('and stands beside the note', (await page.locator('.note .tip, .note [data-tip^="Open example"]').count()) === 0);
check('pressing and hovering changed no note', snapshot() === calm);

// ---- what chooses words opens nothing -------------------------------------------------------------------
await word('paragraph').click({ modifiers: ['Control'] });
await word('paragraph').click({ modifiers: ['Shift'] });
await wait(250);
check('Ctrl and Shift open nothing', (await opened()).length === 0);
const box = await word('paragraph').boundingBox();
await page.mouse.move(box.x + 2, box.y + box.height / 2);
await page.mouse.down();
await page.mouse.move(box.x + box.width - 2, box.y + box.height / 2, { steps: 5 });
await page.mouse.up();
await wait(250);
check('a drag chooses words and opens nothing', (await opened()).length === 0);
check(
  'the words are chosen',
  await until(() => page.evaluate(() => String(getSelection()).length > 3)),
  await page.evaluate(() => String(getSelection())),
);
await page.mouse.click(box.x + box.width + 60, box.y + box.height / 2);
await page.keyboard.press('Home');
for (let i = 0; i < 4; i += 1) await page.keyboard.press('ArrowRight');
check(
  'the caret goes into a link by the arrows',
  await page.evaluate(() => document.querySelector('.note').editor.isActive('link')),
);
await page.locator('.toolbar').getByRole('button', { name: 'Draw', exact: true }).click();
await page.locator('.pen-bar').waitFor();
await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
await wait(300);
check('with the pen on nothing opens', (await opened()).length === 0);
await page.keyboard.press('Control+z');
await page.locator('.pen-bar').getByRole('button', { name: 'Done' }).click();
await kit.saved();
// The dot the pen drew and the undo that took it back were writing; what follows is not.
const after = snapshot();

// ---- the box, the right press, the menu key -------------------------------------------------------------
await into('paragraph');
await page.keyboard.press('Control+Shift+L');
await page.locator('.link-box').waitFor();
await page
  .locator('.link-box button', { hasText: /^Open$/ })
  .click({ timeout: 1500 })
  .catch(() => undefined);
await wait(250);
check('the link box opens it', (await opened()).join() === at('paragraph'));
await page.keyboard.press('Escape');

const words = page.locator('[role="menu"][aria-label="Words"]');
const rows = () => words.locator('button .menu-label').allTextContents();
await word('list').click({ button: 'right' });
await words.waitFor();
const offered = await rows();
check(
  'a right press on a link offers to open it and to copy its address, above the rest',
  offered.slice(0, 3).join() === 'Open link,Copy address,Cut',
  offered.join(),
);
await words
  .locator('button', { hasText: 'Open link' })
  .click({ timeout: 1500 })
  .catch(() => undefined);
await wait(250);
check('“Open link” opens it', (await opened()).join() === at('list'));
await page.keyboard.press('Escape');
await kit.clear();
await word('cell').click({ button: 'right' });
await words
  .locator('button', { hasText: 'Copy address' })
  .click({ timeout: 1500 })
  .catch(() => undefined);
const clipped = () => kit.app.evaluate(({ clipboard }) => clipboard.readText());
check('“Copy address” copies it', await until(async () => (await clipped()) === at('cell')), await clipped());
await page.keyboard.press('Escape');
await page.locator('.note p', { hasText: 'The end.' }).click({ button: 'right' });
await words.waitFor();
check('and beside a link there is neither', (await rows())[0] === 'Cut', (await rows()).join());
await page.keyboard.press('Escape');
await into('quote');
await page.keyboard.press('Shift+F10');
await words.waitFor();
check('the menu key in a link offers the same', (await rows())[0] === 'Open link', (await rows()).join());
await page.keyboard.press('Escape');
check('none of all this changed the note', snapshot() === after);

// ---- what may not go out --------------------------------------------------------------------------------
const long = `https://example.org/${'a-very-long-way/'.repeat(9)}last-page`;
await kit.make('Odd addresses', [
  p(t('ftp', to('ftp://example.org/file'))),
  p(t('mail', to('mailto:someone@example.org'))),
  p(t('long', to(long))),
  p(t('The end.')),
]);
await kit.open('Odd addresses');
const still = snapshot();
await word('ftp').hover();
check(
  'another kind of address says that it cannot be opened',
  await until(
    async () => (await tip.textContent({ timeout: 200 }).catch(() => '')) === 'This address cannot be opened',
  ),
);
check('and shows no hand', (await word('ftp').evaluate((a) => getComputedStyle(a).cursor)) !== 'pointer');
await word('ftp').click();
await wait(300);
check('and a press opens nothing', (await opened()).length === 0);
await word('ftp').click({ button: 'right' });
await words.waitFor();
check(
  'its “Open link” is greyed',
  await words
    .locator('button', { hasText: 'Open link' })
    .isDisabled({ timeout: 500 })
    .catch(() => false),
);
await page.keyboard.press('Escape');
await word('mail').click();
await wait(250);
check('a mail address goes to the mail program', (await opened()).join() === 'mailto:someone@example.org');
await word('long').hover();
await until(async () => (await tip.textContent({ timeout: 200 }).catch(() => '')).startsWith('Open '));
const shortened = await tip.textContent({ timeout: 200 }).catch(() => '');
check(
  'a long address is shortened in the middle',
  shortened.includes('…') &&
    shortened.includes('example.org/a-very') &&
    shortened.includes('last-page in the') &&
    shortened.length < 90,
  shortened,
);

// ---- in the trash ----------------------------------------------------------------------------------------
await page.locator('[aria-label="Note options"]').click();
await page.locator('.layer [role^="menuitem"]', { hasText: 'Move to trash' }).click();
await wait(500);
await page.keyboard.press('Control+,');
await page.locator('.set-groups .side-row', { hasText: 'Library and trash' }).click();
await page.getByRole('button', { name: 'Open trash' }).click();
await page.locator('.list-row', { hasText: 'Odd addresses' }).click();
await page.locator('.trash-bar').waitFor();
await opened();
await word('long').click();
await wait(400);
check('in the trash a press opens it too, once', (await opened()).join() === long);
check(
  'and still changes nothing',
  JSON.stringify(sql('SELECT doc FROM notes ORDER BY id')) ===
    JSON.stringify(JSON.parse(still).map((n) => ({ doc: n.doc }))),
);

await kit.end();
