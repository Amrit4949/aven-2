/* npm run test:app: a link to a heading. Copied by the menu key, the right press, the Outline and the button at the
   heading's end; pasted, a chip that says "Note › Heading"; a press brings the heading to the top of the note, also
   at its very end, in Hindi and under a fold, at once where less motion is asked for; Back returns. It follows the
   heading renamed, cut and moved; gone, it is grey. None of it writes a row of any note, and the room under the last
   block is never saved, copied or printed. Runs by itself: it uses the clipboard. */
import { start, until } from './pasteKit.mjs';

const kit = await start();
const { check, wait, sql, one } = kit;
const { page } = kit;

const t = (text) => ({ type: 'text', text });
const p = (text) => ({ type: 'paragraph', content: [t(text)] });
const h = (level, text) => ({ type: 'heading', attrs: { level }, content: [t(text)] });
const words = (name, n) => Array.from({ length: n }, (_, i) => p(`${name} ${i + 1}: rain feeds the rivers of the plains.`)); // prettier-ignore
const HINDI = 'गंगा की सहायक नदियाँ';

const river = await kit.make('Long study of rivers', [
  h(1, 'Opening'),
  ...words('Opening', 30),
  h(2, 'Middle part'),
  ...words('Middle', 30),
  h(1, 'Folded chapter'),
  h(2, 'Under the fold'),
  ...words('Under', 8),
  h(1, 'Tributaries'),
  h(2, HINDI),
  ...words('Hindi', 30),
  h(3, 'The last heading'),
  p('The end of the note.'),
]);
const reading = await kit.make('Reading list', [p('Read these:'), { type: 'paragraph' }]);

const rows = () => JSON.stringify(sql('SELECT id, title, doc, rev, updatedAt, page FROM notes ORDER BY id'));
const versions = () => one('SELECT count(*) AS n FROM versions').n;
const doc = (id) => one('SELECT doc FROM notes WHERE id = ?', id).doc;
const title = () => kit.title();
/** How far the top of the heading stands below what is seen of the note: the pane's top, or the foot of a bar that
    stays there. Null while it is not there. */
const below = (text) =>
  page.evaluate((text) => {
    const pane = document.querySelector('.note-scroll');
    const h = [...document.querySelectorAll('.note :is(h1,h2,h3)')].find((e) => e.textContent === text);
    const bar = pane.querySelector(':scope > .web-bar');
    const edge = bar ? bar.getBoundingClientRect().bottom : pane.getBoundingClientRect().top;
    return h && h.getClientRects().length ? h.getBoundingClientRect().top - edge : null;
  }, text);
const atTop = async (text) => {
  const there = await until(async () => {
    const gap = await below(text);
    return gap !== null && gap >= 0 && gap <= 4;
  });
  // And it stays there: nothing that comes after moves it.
  await wait(600);
  return there && Math.abs((await below(text)) - 2) <= 2;
};
const scrolled = () => page.evaluate(() => document.querySelector('.note-scroll').scrollTop);
const room = () => page.evaluate(() => document.querySelector('.arrive-room').offsetHeight);
const chip = (text) => page.locator('.note [data-chip="noteLink"]', { hasText: text });
const caretIn = (text) =>
  page.evaluate((text) => {
    const { editor } = document.querySelector('.note');
    let at = 0;
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === 'heading' && node.textContent === text) at = pos;
    });
    editor.view.focus();
    editor.commands.setTextSelection(at + 2);
    editor.commands.scrollIntoView();
  }, text);
const words_ = page.locator('[role="menu"][aria-label="Words"]');
const copyRow = words_.locator('button', { hasText: 'Copy link to this heading' });
const clipped = () => kit.app.evaluate(({ clipboard }) => clipboard.readText());

/** Pastes what is on the clipboard at the end of the reading list, on a line of its own. */
async function pasteInReading() {
  await kit.open('Reading list');
  await page.locator('.note > *').last().click();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Enter');
  await kit.paste();
  await kit.saved();
}
const copyByKey = async (text, note = 'Long study of rivers') => {
  await kit.open(note);
  await caretIn(text);
  await page.keyboard.press('Shift+F10');
  await copyRow.click();
};

// ---- copy and paste -------------------------------------------------------------------------------------
await kit.clear();
await copyByKey('Middle part');
check('the menu key in a heading offers its link', await kit.says('Link copied. Paste it into a note'));
check(
  'as plain words it is “Note › Heading”',
  await until(async () => (await clipped()) === 'Long study of rivers › Middle part'),
  await clipped(),
);
await pasteInReading();
check('pasted, it is a link with those words', (await chip('Long study of rivers › Middle part').count()) === 1);
const anchor = JSON.parse(doc(reading))
  .content.flatMap((b) => b.content ?? [])
  .find((n) => n.type === 'noteLink')?.attrs;
check('the link names the heading by its id', /^h-|^[0-9a-z]{10}$/.test(anchor?.anchor ?? ''), JSON.stringify(anchor));

await kit.clear();
await kit.open('Long study of rivers');
await page.locator('.note h3', { hasText: 'The last heading' }).click({ button: 'right' });
await copyRow.click();
await pasteInReading();
await kit.clear();
await kit.open('Long study of rivers');
await page.locator('.note h2', { hasText: HINDI }).scrollIntoViewIfNeeded();
await page.locator('.note h2', { hasText: HINDI }).hover();
const button = page.locator('.heading-link button');
check(
  'the pointer over a heading shows a link button at its end',
  await until(async () => (await button.count()) === 1),
);
check('which stands beside the note, not in it', (await page.locator('.note .heading-link').count()) === 0);
await button.click();
await pasteInReading();
await kit.clear();
await kit.open('Long study of rivers');
await page.locator('[aria-label="Note options"]').click();
await page.locator('.layer [role^="menuitem"]', { hasText: 'Outline' }).click();
await page
  .locator('.outline-list li', { hasText: 'Under the fold' })
  .getByRole('button', { name: 'Copy link to this heading' })
  .click();
await pasteInReading();
check('the Outline copies one too', (await chip('Long study of rivers › Under the fold').count()) === 1);
check('four chips in the list of reading', (await page.locator('.note [data-chip="noteLink"]').count()) === 4);

// ---- the fold that hides one of them --------------------------------------------------------------------
await kit.open('Long study of rivers');
await page.evaluate(() => {
  const { editor } = document.querySelector('.note');
  let at = 0;
  editor.state.doc.descendants((node, pos) => {
    if (node.textContent === 'Folded chapter') at = pos;
  });
  editor.commands.toggleFold(at + 1);
});
await until(async () => (await below('Under the fold')) === null);
await wait(700);
const folds = () => one("SELECT value FROM settings WHERE key = 'folds'")?.value;
const folded = folds();

// ---- a press --------------------------------------------------------------------------------------------
await kit.open('Reading list');
const still = rows();
const kept = versions();
const press = async (text) => {
  await kit.open('Reading list');
  await page.locator('.note [data-chip="noteLink"]', { hasText: text }).last().click();
  await until(async () => (await title()) === 'Long study of rivers');
};
await press('Middle part');
check(
  'a press opens the note with the heading at the top',
  await atTop('Middle part'),
  String(await below('Middle part')),
);
await page.locator('.title-bar').getByRole('button', { name: 'Back' }).click();
check('Back returns to where the press was made', await until(async () => (await title()) === 'Reading list'));

await press('The last heading');
check('also one at the very end', await atTop('The last heading'), String(await below('The last heading')));
check('for which room is made under the last block', (await room()) > 100, String(await room()));
check('and that room is not part of the note', (await page.locator('.note .arrive-room').count()) === 0);
await kit.clear();
await page.locator('.note p').last().click();
await page.keyboard.press('Control+a');
await page.keyboard.press('Control+c');
const html = await kit.app.evaluate(async ({ clipboard }) => {
  const [item] = await clipboard.read();
  return String(await (await item.getType('text/html')).text());
});
check('nor of a copy of it', !html.includes('arrive-room') && html.includes('The end of the note'));
// Scrolled back up, the room goes.
await page.locator('.note-scroll').hover();
await page.mouse.wheel(0, -3000);
check('scrolled back up, the room is gone', await until(async () => (await room()) === 0), String(await room()));

await press(HINDI);
check('one in Hindi', await atTop(HINDI), String(await below(HINDI)));
await press('Under the fold');
check('one under a fold, which opens', await atTop('Under the fold'), String(await below('Under the fold')));
check('and the fold is remembered as it was', folds() === folded, `${folds()} was ${folded}`);

await page.emulateMedia({ reducedMotion: 'reduce' });
await press('Middle part');
await wait(60);
check('with less motion it is there at once', Math.abs((await below('Middle part')) - 2) <= 2, String(await below('Middle part'))); // prettier-ignore
await page.emulateMedia({ reducedMotion: 'no-preference' });
check('pressing, arriving, folds and room wrote no note', rows() === still && versions() === kept);

// ---- a link in the same note ----------------------------------------------------------------------------
await copyByKey('Middle part');
await page.locator('.note h1', { hasText: 'Opening' }).click();
await page.keyboard.press('End');
await page.keyboard.press('Enter');
await kit.paste();
await kit.saved();
const here = rows();
await page.locator('.note [data-chip="noteLink"]', { hasText: 'Middle part' }).click();
check('in the same note only the scroll', await atTop('Middle part'), String(await below('Middle part')));
const from = await scrolled();
check('it went down', from > 300, String(from));
await page.locator('.title-bar').getByRole('button', { name: 'Back' }).click();
check(
  'and Back goes up to where the link is',
  await until(async () => (await scrolled()) < 100),
  String(await scrolled()),
);
check('without writing a note', rows() === here);

// ---- renamed, moved, gone -------------------------------------------------------------------------------
await caretIn('Middle part');
await page.keyboard.press('End');
await page.keyboard.type(' renamed');
await kit.saved();
check(
  'the link in the same note says the heading’s new words at once',
  (await chip('Long study of rivers › Middle part renamed').count()) === 1,
);
await kit.open('Reading list');
check(
  'and the one in another note, when it is opened',
  await until(async () => (await chip('Long study of rivers › Middle part renamed').count()) === 1),
);
await press('Middle part renamed');
check('and still arrives', await atTop('Middle part renamed'), String(await below('Middle part renamed')));

// Cut and pasted further down, it is the same heading: the words alone into a new heading line, and the heading
// with the line under it.
const moveIt = async (withNext) => {
  await kit.open('Long study of rivers');
  await page.evaluate((withNext) => {
    const { editor } = document.querySelector('.note');
    let at = 0;
    let size = 0;
    editor.state.doc.descendants((node, pos) => {
      if (node.type.name === 'heading' && node.textContent === 'Middle part renamed') [at, size] = [pos, node.nodeSize];
    });
    const next = withNext ? editor.state.doc.nodeAt(at + size).nodeSize : 0;
    editor.view.focus();
    editor.commands.setTextSelection({ from: at + 1, to: at + size - 1 + next });
    editor.commands.scrollIntoView();
  }, withNext);
  await page.keyboard.press('Control+x');
  await page.keyboard.press('Backspace');
  await page.locator('.note p', { hasText: 'Middle 20:' }).click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  if (!withNext) await page.keyboard.press('Control+Shift+2');
  await page.keyboard.press('Control+v');
  await kit.saved();
};
const placed = () => {
  const blocks = JSON.parse(doc(river)).content;
  const words = (b) => (b.content ?? []).map((c) => c.text ?? '').join('');
  const at = blocks.findIndex((b) => b.type === 'heading' && words(b) === 'Middle part renamed');
  return at > blocks.findIndex((b) => words(b).startsWith('Middle 19:'));
};
for (const withNext of [false, true]) {
  await moveIt(withNext);
  const how = withNext ? 'with the line under it' : 'its words';
  check(`a heading cut and pasted, ${how}, stands where it was put`, placed());
  await press('Middle part renamed');
  check(`and is still found (${how})`, await atTop('Middle part renamed'), String(await below('Middle part renamed'))); // prettier-ignore
  if (!withNext) {
    // Back where it was, by undo, for the second way.
    await page.locator('.note p').first().click();
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Control+z');
    await kit.saved();
  }
}

await caretIn('Middle part renamed');
await page.keyboard.press('Control+Shift+0');
await page.keyboard.press('Control+End');
await kit.saved();
await kit.open('Reading list');
const gone = page.locator('.note [data-chip="noteLink"].is-gone');
check('a heading that is no heading any more: the chip is grey', await until(async () => (await gone.count()) === 1));
check(
  'and says why',
  (await gone.getAttribute('data-tip')) === 'This heading is gone. A press opens the note at its top',
  await gone.getAttribute('data-tip'),
);
await gone.click();
await until(async () => (await title()) === 'Long study of rivers');
await wait(800);
check('a press opens its note at the top', (await scrolled()) === 0, String(await scrolled()));

// ---- paper ----------------------------------------------------------------------------------------------
await press('The last heading');
await atTop('The last heading');
const before = rows();
await page.keyboard.press('Control+p');
await page.locator('.print-preview, .dialog').first().waitFor();
await wait(1500);
check(
  'the pages to print hold no such room',
  (await page.locator('.paper .arrive-room').count()) === 0 && (await page.locator('.paper').count()) > 0,
);
await page.keyboard.press('Escape');
await kit.open('Reading list');
await page.keyboard.press('Control+p');
const printed = page.locator('.paper [data-chip="noteLink"]', { hasText: 'Long study of rivers › The last heading' });
check('a link says “Note › Heading” on paper too', await until(async () => (await printed.count()) > 0));
await page.keyboard.press('Escape');
check('and printing wrote no note', rows() === before);

// ---- a note with a bar that stays over it -----------------------------------------------------------------
// Two pictures still on the web: the line with "Get all" stays at the top, and the heading comes under it. Nothing
// is fetched for them.
const far = (name) => ({ type: 'picture', attrs: { id: null, src: `https://example.org/${name}.png` } });
await kit.make('Pictures from the web', [
  { type: 'paragraph', content: [far('a'), far('b')] },
  ...words('Before', 40),
  h(2, 'Middle of it'),
  ...words('Between', 30),
  h(3, 'End of it'),
  p('The last line.'),
]);
for (const name of ['Middle of it', 'End of it']) {
  await kit.clear();
  await copyByKey(name, 'Pictures from the web');
  await pasteInReading();
  await page.locator('.note [data-chip="noteLink"]', { hasText: name }).click();
  await until(async () => (await title()) === 'Pictures from the web');
  check(`under a bar that stays, “${name}” comes to just below it`, await atTop(name), String(await below(name)));
  check('(the bar is there)', (await page.locator('.note-scroll > .web-bar').count()) === 1);
}

// ---- leaving the note with the button under the pointer -----------------------------------------------------
// It once broke the whole window: the button must not lie in the editor's own element.
await kit.open('Long study of rivers');
for (const name of ['Home', 'Tasks', 'Notes']) {
  await page.locator('.note h1', { hasText: 'Opening' }).hover();
  await until(async () => (await button.count()) === 1);
  await page.locator('.side-row', { hasText: new RegExp(`^${name}`) }).first().click(); // prettier-ignore
  await wait(500);
  check(`from a heading’s button to ${name}: the window stands`, (await page.locator('.sidebar').count()) === 1);
  await kit.open('Long study of rivers');
}

// The order it was first seen in: the fold arrow pressed, then another note by the list, and by the keys.
const opening = page.locator('.note h1', { hasText: 'Opening' });
// By its name: another row shows these words too, in the links it holds.
const row = (name) => page.locator('.list-row', { has: page.locator('.list-title', { hasText: name }) }).first();
const pressArrow = async () => {
  await opening.hover();
  await until(async () => (await button.count()) === 1);
  await opening.click({ position: { x: 8, y: 12 } });
  await wait(300);
};
const stands = async () => (await page.locator('.list-row').count()) > 0 && (await page.locator('.note-title').count()) === 1; // prettier-ignore
await page.locator('.side-row', { hasText: /^Notes/ }).first().click(); // prettier-ignore
await row('Long study of rivers').click();
await until(async () => (await title()) === 'Long study of rivers');
await pressArrow();
await row('Reading list').click();
check('the arrow pressed, another note by the list: the window stands', (await until(async () => (await title()) === 'Reading list')) && (await stands())); // prettier-ignore
await row('Long study of rivers').click();
await until(async () => (await title()) === 'Long study of rivers');
await pressArrow();
await row('Long study of rivers').focus();
// To the row beside it, whichever side there is one.
const names = await page.locator('.list-title').allTextContents();
await page.keyboard.press(names.indexOf('Long study of rivers') ? 'ArrowUp' : 'ArrowDown');
check('and by the keys', (await until(async () => (await title()) !== 'Long study of rivers')) && (await stands()), await title()); // prettier-ignore

await kit.end();
