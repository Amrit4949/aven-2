/* npm run test:app: finding and replacing in the open note, on notes brought in from a made-up old library and
   on notes made here. Looking must change no note: not its words, its time, its revision or its versions. */
import { start, until } from './placesKit.mjs';

const kit = await start();
const { check, wait, sql, one, page } = kit;

const t = (text, ...marks) => ({ type: 'text', text, ...(marks.length ? { marks } : {}) });
const p = (...content) => ({ type: 'paragraph', content });
const h = (text, folded = false) => ({ type: 'heading', attrs: { level: 2, folded }, content: [t(text)] });
const answer = (line, ...content) => ({
  type: 'details',
  content: [
    { type: 'detailsSummary', content: [t(line)] },
    { type: 'detailsContent', content },
  ],
});
const cell = (text) => ({ type: 'tableCell', content: [p(t(text))] });
const filler = (n) => Array.from({ length: n }, (_, i) => p(t(`Line ${i + 1} of the notes on the federal structure.`)));
const make = (title, content) =>
  page.evaluate((note) => window.aven.call('createNote', [note]).then((n) => n.id), {
    title,
    doc: { type: 'doc', content },
  });

const main = await make('Zebra offices', [
  p(t('The '), t('Gov', { type: 'bold' }), t('ernor is named by the President.')),
  ...filler(30),
  h('Folded part', true),
  p(t('A governor may reserve a bill.')),
  h('Open part'),
  answer('Who appoints?', p(t('The President appoints the governor.'))),
  { type: 'table', content: [{ type: 'tableRow', content: [cell('Governor'), cell('State')] }] },
  p(t('भारत का संविधान और संवि', { type: 'bold' }), t('धान सभा')),
]);
// A note of 59 KB of words, to time a letter typed in the find bar.
const long = await make(
  'Long reading',
  Array.from({ length: 610 }, (_, i) =>
    p(t(`${i} The governor of a state acts on the advice of the council of ministers, save in a few matters.`)),
  ),
);

/** What may only change when something is written. */
const snapshot = () =>
  JSON.stringify([
    sql('SELECT id, title, doc, rev, updatedAt FROM notes ORDER BY id'),
    sql('SELECT noteId, at FROM versions ORDER BY noteId, at'),
  ]);
const inSightLit = () =>
  page.evaluate(() => {
    const el = document.querySelector('.note .find-hit.is-at');
    if (!el) return false;
    const at = el.getBoundingClientRect();
    const view = document.querySelector('.note-scroll').getBoundingClientRect();
    return at.height > 0 && at.top >= view.top && at.bottom <= view.bottom;
  });
const open = async (title) => {
  await page.keyboard.press('Control+k');
  await page.locator('.palette input').fill(title);
  await page.locator('.palette-row', { hasText: title }).first().click();
  await until(async () => (await page.locator('.note-title').inputValue()) === title);
  await wait(300);
};
const bar = page.locator('.find-bar');
const field = page.locator('.find-bar [aria-label="Find"]');
const count = () => page.locator('.find-count').textContent();
const hits = () => page.locator('.note .find-hit').count();
const seen = (text) => page.locator('.note p', { hasText: text }).first().isVisible();
const caret = () =>
  page.evaluate(() => {
    const s = getSelection();
    return { empty: s.isCollapsed, before: s.anchorNode?.textContent?.slice(0, s.anchorOffset) ?? '' };
  });
const inSight = () =>
  page.evaluate(() => {
    const el = document.querySelector('.note .find-hit.is-at');
    if (!el) return false;
    const at = el.getBoundingClientRect();
    const view = document.querySelector('.note-scroll').getBoundingClientRect();
    const bar = document.querySelector('.find-bar').getBoundingClientRect();
    const under = at.right > bar.left && at.top < bar.bottom;
    return at.top >= view.top && at.bottom <= view.bottom && !under;
  });

await open('Zebra offices');
const before = snapshot();
check('the folded line and the answer are not seen', !(await seen('reserve a bill')) && !(await seen('appoints the')));

// ---- finding ---------------------------------------------------------------------------------------
const pageTop = () => page.locator('.page').boundingBox();
const top = await pageTop();
await page
  .locator('.note p')
  .first()
  .click({ position: { x: 2, y: 8 } });
await page.keyboard.press('Control+f');
check('Ctrl+F opens the bar with the caret in it', await field.evaluate((el) => el === document.activeElement));
check('and nothing moves', JSON.stringify(await pageTop()) === JSON.stringify(top));
await field.pressSequentially('governor');
check('all places are counted, over bold and plain too', (await count()) === '1 of 4', await count());
check('and drawn', (await hits()) === 5, String(await hits())); // "Gov" and "ernor" are drawn in two pieces
await page.keyboard.press('Enter');
check('Enter goes on', (await count()) === '2 of 4', await count());
check('into a folded part, which opens', await seen('reserve a bill'));
check('and it is in sight', await inSight());
await page.keyboard.press('Enter');
check('into a hidden answer, which opens', (await count()) === '3 of 4' && (await seen('appoints the')), await count());
check('and it is in sight', await inSight());
await page.keyboard.press('Enter');
await page.keyboard.press('Enter');
check('after the last comes the first', (await count()) === '1 of 4' && (await inSight()), await count());
await page.keyboard.press('Shift+Enter');
check('Shift+Enter goes back', (await count()) === '4 of 4', await count());
await page.locator('.find-case').click();
check('“Aa” takes capitals strictly', (await count()).endsWith('of 2'), await count());
await page.locator('.find-case').click();
await field.fill('no such words');
check('nothing found is said', (await count()) === 'Not found' && (await hits()) === 0, await count());
check('and the arrows are greyed', await bar.locator('[aria-label="Next"]').isDisabled());
await field.fill('संविधान');
check('Hindi is found, also across bold', (await count()).endsWith('of 2'), await count());

// Escape: a menu first, then the bar.
await field.fill('appoints the');
await page.locator('[aria-label="Note options"]').click();
await page.locator('.note-menu').waitFor();
await page.keyboard.press('Escape');
check('Escape closes the menu first', (await page.locator('.note-menu').count()) === 0 && (await bar.count()) === 1);
await field.focus();
await page.keyboard.press('Escape');
check('then the bar, and the lights go out', (await bar.count()) === 0 && (await hits()) === 0);
const at = await caret();
check('the caret is at the hit', at.empty && at.before.endsWith('appoints the'), JSON.stringify(at));
await page.keyboard.press('Escape');
check('another Escape leaves the note open', (await page.locator('.note-title').inputValue()) === 'Zebra offices');

// What was opened to be seen can be shut again, and opens with no change of the note.
check('the answer is still seen after the bar has gone', await seen('appoints the'));
await page.locator('.note [data-type="details"] > button').click();
check('its arrow hides it again', await until(async () => !(await seen('appoints the'))));
await page.locator('.note h2', { hasText: 'Folded part' }).click({ position: { x: 8, y: 12 } });
check('the arrow of the heading folds it again', await until(async () => !(await seen('reserve a bill'))));

await page.locator('[aria-label="Note options"]').click();
await kit.menuRow('Find in this noteCtrl F').click();
check(
  '“Find in this note” in Note options opens the bar',
  await until(() => field.evaluate((el) => el === document.activeElement)),
);
await page.keyboard.press('Escape');

// In the smallest window, at the largest size of the app, nothing of the bar is cut off.
await page.keyboard.press('Control+h');
await page.evaluate(() => window.aven.setScale(1.5));
await kit.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(480, 400));
await wait(600);
const cut = await page.evaluate(() => {
  const bar = document.querySelector('.find-bar').getBoundingClientRect();
  const out = [...document.querySelectorAll('.find-bar button, .find-bar input')].filter((el) => {
    const r = el.getBoundingClientRect();
    return r.left < bar.left || r.right > bar.right || bar.right > innerWidth;
  });
  const field = document.querySelector('.find-bar input').getBoundingClientRect().width;
  return { out: out.length, field: Math.round(field), width: innerWidth };
});
check('at 480 px and 150 % nothing of the bar is cut off', cut.out === 0 && cut.field >= 80, JSON.stringify(cut));
await page.keyboard.press('Escape');
await page.evaluate(() => window.aven.setScale(1));
await kit.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1360, 860));
await wait(1500);

// Words chosen in the note are taken over; a second Ctrl+F takes the words chosen then.
await page.locator('.note p', { hasText: 'named by the' }).dblclick({ position: { x: 14, y: 8 } });
await page.keyboard.press('Control+f');
check('chosen words are taken over', (await field.inputValue()).trim() === 'The', await field.inputValue());
await page
  .locator('.note p', { hasText: 'Line 1 ' })
  .first()
  .dblclick({ position: { x: 14, y: 8 } });
await page.keyboard.press('Control+f');
check('also while the bar is open', (await field.inputValue()).trim() === 'Line', await field.inputValue());
await page.keyboard.press('Escape');

await wait(2500); // longer than any save waits
check('finding, opening and closing changed no note', snapshot() === before);
await open('Long reading');
await open('Zebra offices');
check('closed again the next time', !(await seen('reserve a bill')) && !(await seen('appoints the')));
check('and the bar is gone', (await bar.count()) === 0);
await wait(1000);
check('still no note changed', snapshot() === before);

// ---- lit after a search of the library --------------------------------------------------------------
const search = async (query, title) => {
  await page.keyboard.press('Control+k');
  await page.locator('.palette input').fill(query);
  await page.locator('.palette-row', { hasText: title }).first().click();
  await wait(500);
};
await open('Long reading');
await search('reserve "appoints the"', 'Zebra offices');
check('the words of a search are lit in the note that opens', (await hits()) === 2, String(await hits()));
check('no bar comes with them', (await bar.count()) === 0);
check('the first is shown, though its part was folded', await inSightLit());
await page.locator('[aria-label="Note options"]').click();
await page.keyboard.press('Escape');
check('Escape closes a menu first', (await page.locator('.note-menu').count()) === 0 && (await hits()) === 2);
await page.keyboard.press('Escape');
check('then puts the words out', (await hits()) === 0);
check('and leaves the note open', (await page.locator('.note-title').inputValue()) === 'Zebra offices');
await search('reserve', 'Zebra offices');
check('also when the note was open already', (await hits()) === 1, String(await hits()));
await open('Long reading');
await search('governor', 'Zebra offices');
check('all four places of one word are lit', (await hits()) === 5, String(await hits()));
await wait(1500);
check('lighting words changed no note', snapshot() === before);
const spare = await make('Lantern note', [p(t('A lantern by the gate.')), p(t('Another line.'))]);
await search('lantern', 'Lantern note');
check('lit again in another note', (await hits()) === 1, String(await hits()));
await page.locator('.note p', { hasText: 'Another line' }).click();
await page.keyboard.press('End');
await page.keyboard.type('!');
check('and out at the first change', (await hits()) === 0, String(await hits()));
await wait(1200);
await open('Zebra offices');

// ---- replacing -------------------------------------------------------------------------------------
const doc = () => one('SELECT doc FROM notes WHERE id = ?', main).doc;
const words = () => one('SELECT text FROM notes WHERE id = ?', main).text;
// One thing written and taken away again, so that the note is kept as the editor writes it, ids and all.
await page.locator('.note p', { hasText: 'Line 2 ' }).first().click();
await page.keyboard.press('End');
await page.keyboard.type('x');
await page.keyboard.press('Backspace');
await wait(1500);
const was = doc();
await page
  .locator('.note p')
  .first()
  .click({ position: { x: 2, y: 8 } });
await page.keyboard.press('Control+h');
check('Ctrl+H opens the bar with “Replace with”', (await page.locator('[aria-label="Replace with"]').count()) === 1);
await field.fill('governor');
await page.locator('[aria-label="Replace with"]').fill('Speaker');
await page.locator('[aria-label="Replace with"]').press('Enter');
check('one is replaced', await until(() => words().includes('The Speaker is named')), words().slice(0, 80));
check('and the next is current', (await count()) === '1 of 3', await count());
await page.locator('[aria-label="Replace all"]').click();
check('all the others in one press', await until(() => !/governor/i.test(words())), words().slice(-200));
check('the bar says how many', (await count()) === '3 replaced', await count());
await page.keyboard.press('Escape');
await page.locator('.note p').first().click();
await page.keyboard.press('Control+z');
check('one undo takes “all” back', await until(() => (words().match(/governor/gi) ?? []).length === 3), words());
await page.keyboard.press('Control+z');
check('and one more the single one, exactly', await until(() => doc() === was));
const others = (rows) =>
  JSON.stringify(rows.filter((n) => n.id !== main && n.id !== spare).map((n) => [n.id, n.doc, n.rev, n.updatedAt]));
check(
  'no other note was written',
  others(sql('SELECT id, doc, rev, updatedAt FROM notes ORDER BY id')) === others(JSON.parse(before)[0]),
);

// The list of "[[" fits that window too. It is typed into the note here, which is written by now, and taken back.
await page.evaluate(() => window.aven.setScale(1.5));
await kit.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(480, 400));
await page.locator('.note p', { hasText: 'Line 3 ' }).first().click();
await page.keyboard.press('End');
await page.keyboard.type('[[');
await page.locator('.link-menu').waitFor();
await wait(400);
const list = await page.evaluate(() => {
  const r = document.querySelector('.link-menu').getBoundingClientRect();
  return { left: Math.round(r.left), right: Math.round(r.right), width: innerWidth };
});
check('the list of “[[” is not cut off there either', list.left >= 0 && list.right <= list.width, JSON.stringify(list));
await page.keyboard.press('Escape');
await page.keyboard.press('Control+z');
await page.evaluate(() => window.aven.setScale(1));
await kit.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1360, 860));
await wait(1500);

// ---- the long note: a typed letter ------------------------------------------------------------------
await open('Long reading');
const length = one('SELECT length(text) AS n FROM notes WHERE id = ?', long).n;
await page.keyboard.press('Control+f');
await page.evaluate(() => {
  window.took = [];
  window.addEventListener(
    'keydown',
    () => {
      const t0 = performance.now();
      // The next frame is drawn, then this runs: what was typed is on the screen.
      requestAnimationFrame(() => setTimeout(() => window.took.push(performance.now() - t0), 0));
    },
    true,
  );
});
for (const letter of 'the ') {
  await page.keyboard.press(letter === ' ' ? 'Space' : letter);
  await wait(250);
}
for (let i = 0; i < 4; i += 1) {
  await page.keyboard.press('Backspace');
  await wait(250);
}
await page.keyboard.press('e'); // the letter with the most places
await wait(400);
const took = await page.evaluate(() => window.took.map((n) => Math.round(n)));
const worst = Math.max(...took);
check(
  `in a note of ${Math.round(length / 1000)} KB a letter in the find bar answers within 50 ms (worst ${worst} ms)`,
  length >= 59_000 && took.length >= 9 && worst < 50,
  `${took.join(' ')} (${await count()})`,
);
await page.keyboard.press('Escape');

// Only the hits near the screen are drawn when there are thousands; wherever one scrolls, they are there.
await page.keyboard.press('Control+f');
await field.fill('e');
const litOnScreen = () =>
  page.evaluate(() => {
    const view = document.querySelector('.note-scroll').getBoundingClientRect();
    const inView = (el) => {
      const r = el.getBoundingClientRect();
      return r.bottom > view.top && r.top < view.bottom;
    };
    const lines = [...document.querySelectorAll('.note p')].filter(inView);
    return { lines: lines.length, lit: lines.filter((p) => p.querySelector('.find-hit')).length };
  });
// (Only the first 5,000 are kept, so the very end of this note has none to show.)
for (const share of [0.5, 0.75, 0.2]) {
  await page.evaluate((s) => {
    const el = document.querySelector('.note-scroll');
    el.scrollTop = (el.scrollHeight - el.clientHeight) * s;
  }, share);
  await wait(300);
  const now = await litOnScreen();
  check(
    `scrolled to ${share * 100} %, every line in sight has its places lit`,
    now.lines > 5 && now.lit === now.lines,
    JSON.stringify(now),
  );
}
await page.keyboard.press('Escape');

// ---- old notes: looking changes none ----------------------------------------------------------------
const old = sql(
  `SELECT id, title, doc FROM notes WHERE trashedAt IS NULL AND title <> '' AND id IN (SELECT newId FROM legacy)
   AND title IN (SELECT title FROM notes GROUP BY title HAVING count(*) = 1) AND (doc LIKE '%"type":"details"%' OR doc LIKE '%"type":"ink"%' OR doc LIKE '%"type":"table"%') LIMIT 4`,
);
check('there are old notes with answers, pen marks or tables to look in', old.length > 0, String(old.length));
for (const note of old) {
  await open(note.title);
  await page.keyboard.press('Control+f');
  // Three letters of the first words that stand in the note itself: captions and names are not looked through.
  const first = (n) =>
    n.type === 'text' ? n.text.match(/\p{L}{3}/u)?.[0] : (n.content ?? []).map(first).find(Boolean);
  await field.fill(first(JSON.parse(note.doc)) ?? 'a');
  for (let i = 0; i < 6; i += 1) await page.keyboard.press('Enter');
  check(`found in “${note.title.slice(0, 30)}”`, (await hits()) > 0, await count());
  await page.keyboard.press('Escape');
}
// And down the list: thirty more old notes, one after another, each looked through with the commonest letter.
await kit.side('Notes').click();
let looked = 0;
let lit = 0;
for (let i = 0; i < 30; i += 1) {
  await kit.rows().nth(i).click();
  await wait(120);
  await page.keyboard.press('Control+f');
  await field.fill('e');
  for (let k = 0; k < 3; k += 1) await page.keyboard.press('Enter');
  looked += 1;
  lit += (await hits()) ? 1 : 0;
  await page.keyboard.press('Escape');
}
check(`looked through ${looked} old notes from the list, found in ${lit}`, lit > 15);
await wait(2500);

// A note in the trash can be looked through, and not written.
await open('Long reading');
await page.locator('[aria-label="Note options"]').click();
await kit.menuRow('Move to trash').click();
await wait(500);
await page.keyboard.press('Control+,');
await page.locator('.set-groups .side-row', { hasText: 'Library and trash' }).click();
await page.getByRole('button', { name: 'Open trash' }).click();
await page.locator('.list-row', { hasText: 'Long reading' }).click();
await wait(400);
await page.keyboard.press('Control+h');
await field.fill('governor');
check('a note in the trash can be searched', (await count()) === '1 of 610', await count());
check(
  'and nothing in it can be replaced',
  (await page.locator('[aria-label="Replace with"]').count()) === 0 &&
    (await bar.locator('[aria-label="Replace"]').isDisabled()),
);

await kit.end([], [main, long, spare]);
