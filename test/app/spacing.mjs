/* npm run test:app: letter spacing is a setting of the note and of new notes. It reaches every kind of words but code;
   Hindi looks exactly as without it; paper has it too; the note's words, and other notes, are not changed. Then
   typing in a long spaced note of Hindi and English is timed, and Hindi is composed into it. By itself: it times. */
import { writeFileSync } from 'node:fs';
import { start, until } from './pasteKit.mjs';

const kit = await start();
const { check, wait, sql, one } = kit;
const { page } = kit;

const t = (text, ...marks) => ({ type: 'text', text, ...(marks.length ? { marks } : {}) });
const p = (...content) => ({ type: 'paragraph', ...(content.length ? { content } : {}) });
const cell = (...content) => ({ type: 'tableCell', content });
const hindi = 'भारत का संविधान और राज्य के नीति निदेशक तत्त्व';
const blocks = [
  { type: 'heading', attrs: { level: 2 }, content: [t('A heading of words')] },
  { type: 'heading', attrs: { level: 3 }, content: [t(hindi)] },
  p(t('Words of a line, with '), t('larger ones', { type: 'textStyle', attrs: { size: 24 } }), t(' and '), t('code', { type: 'code' }), t('.')), // prettier-ignore
  p(t(hindi)),
  p(t('Mixed: '), t('राज्यसभा', { type: 'bold' }), t(' and लोकसभा, the two houses.')),
  { type: 'bulletList', content: [{ type: 'listItem', content: [p(t('A point'))] }] },
  { type: 'bulletList', content: [{ type: 'listItem', content: [p(t(hindi))] }] },
  { type: 'table', content: [{ type: 'tableRow', content: [cell(p(t('In a cell'))), cell(p(t(hindi)))] }] },
  { type: 'callout', attrs: { kind: 'tip' }, content: [p(t('In a callout'))] },
  { type: 'details', content: [{ type: 'detailsSummary', content: [t('A question')] }, { type: 'detailsContent', content: [p(t('An answer'))] }] }, // prettier-ignore
  { type: 'codeBlock', content: [t('let x = 1;')] },
];
const id = await kit.make('Spacing', blocks);
const other = await kit.make('Left alone', [p(t('Nothing here changes.'))]);
await kit.open('Spacing');

const spaceOf = (css, words) =>
  page
    .locator(`.note ${css}`, { hasText: words })
    .first()
    .evaluate((el) => getComputedStyle(el).letterSpacing);
/** The widths of every Hindi word of the note, as drawn. */
const widths = () =>
  page.evaluate(() => {
    const out = [];
    const walk = document.createTreeWalker(document.querySelector('.note'), NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const node = walk.currentNode;
      for (const m of node.data.matchAll(/[\u0900-\u097f]+/g)) {
        const range = document.createRange();
        range.setStart(node, m.index);
        range.setEnd(node, m.index + m[0].length);
        out.push(`${m[0]} ${range.getBoundingClientRect().width.toFixed(2)}`);
      }
    }
    return out;
  });
/** Pictures of the lines that are all Hindi: the lines, not the cell round one, whose border the other column moves. */
const pictures = async () => {
  const out = [];
  for (const css of ['h3', 'p', 'li p', 'td p']) {
    const line = page.locator(`.note ${css}`, { hasText: /^भारत का संविधान/ }).first();
    out.push((await line.screenshot({ animations: 'disabled', caret: 'hide' })).toString('base64'));
  }
  return out;
};

await page.locator('.note-title').click();
const plainWidths = await widths();
const plainPictures = await pictures();
const doc = one('SELECT doc FROM notes WHERE id = ?', id).doc;
const shownAt = () => page.evaluate(() => Math.round(parseFloat(document.querySelector('.page').style.getPropertyValue('--note-spacing')) * 100)); // prettier-ignore
check('a note without it has the usual spacing', (await spaceOf('p', 'Words of')) === 'normal');
check('and nothing is marked in it', (await page.locator('.note .hindi').count()) === 0);

const appearance = async () => {
  await page.locator('[aria-label="Note options"]').click();
  await page.getByRole('radio', { name: 'Appearance' }).click();
};
const wider = () => page.locator('[aria-label="Letter spacing: bigger"]').click();
const shown = () => page.locator('[role="group"][aria-label="Letter spacing"] output').textContent();
await appearance();
check('it begins at “Usual”', (await shown()) === 'Usual', await shown());
check('which cannot be made narrower', await page.locator('[aria-label="Letter spacing: smaller"]').isDisabled());
await wider();
await wider();
await wider();
await wider();
check('four steps to the widest', (await shown()) === '+8%', await shown());
check('and no more', await page.locator('[aria-label="Letter spacing: bigger"]').isDisabled());
await page.locator('[aria-label="Letter spacing: smaller"]').click();
await page.locator('[aria-label="Letter spacing: smaller"]').click();
check('and back by one', (await shown()) === '+4%', await shown());
await page.keyboard.press('Escape');
await kit.saved();
check('kept beside the note', JSON.parse(one('SELECT page FROM notes WHERE id = ?', id).page).spacing === 4);
check('the words of the note are as they were', one('SELECT doc FROM notes WHERE id = ?', id).doc === doc);

for (const [css, words, px] of [
  ['h2', 'A heading', '0.8px'],
  ['p', 'Words of', '0.64px'],
  ['p [data-size]', 'larger', '0.96px'],
  ['li p', 'A point', '0.64px'],
  ['td p', 'In a cell', '0.64px'],
  ['aside p', 'In a callout', '0.64px'],
  ['[data-type="details"] summary', 'A question', '0.64px'],
  ['[data-type="detailsContent"] p', 'An answer', '0.64px'],
  ['p code', 'code', 'normal'],
  ['pre code', 'let x', 'normal'],
]) {
  const got = await spaceOf(css, words);
  check(`${words}: ${px}`, got === px, got);
}
await page.locator('.note-title').click();
await wait(300);
const spacedWidths = await widths();
check(
  'every Hindi word is as wide as before, to a hundredth of a dot',
  spacedWidths.join() === plainWidths.join(),
  spacedWidths.filter((w, i) => w !== plainWidths[i]).join(' | '),
);
const spacedPictures = await pictures();
if (process.env.SHOTS)
  spacedPictures.forEach((pic, i) => {
    writeFileSync(`${process.env.SHOTS}/hindi-${i}-spaced.png`, Buffer.from(pic, 'base64'));
    writeFileSync(`${process.env.SHOTS}/hindi-${i}-plain.png`, Buffer.from(plainPictures[i], 'base64'));
  });
check(
  'pictures of the Hindi lines show no difference',
  spacedPictures.every((pic, i) => pic === plainPictures[i]),
  spacedPictures.map((pic, i) => (pic === plainPictures[i] ? 'same' : 'differs')).join(),
);
check(
  'undo takes back no setting: nothing was written',
  !(await page.evaluate(() => document.querySelector('.note').editor.can().undo())),
);

// ---- every step ----------------------------------------------------------------------------------------
await appearance();
await page.locator('[aria-label="Letter spacing: smaller"]').click();
await page.locator('[aria-label="Letter spacing: smaller"]').click();
await page.keyboard.press('Escape');
for (const step of [2, 4, 6, 8]) {
  await appearance();
  await wider();
  await page.keyboard.press('Escape');
  await page.locator('.note-title').click();
  await wait(300);
  const now = await pictures();
  check(
    `at +${step}% the Hindi lines are pictured as without spacing`,
    (await shownAt()) === step && now.every((pic, i) => pic === plainPictures[i]),
    now.map((pic, i) => (pic === plainPictures[i] ? 'same' : 'differs')).join(),
  );
}
await appearance();
await page.locator('[aria-label="Letter spacing: smaller"]').click();
await page.locator('[aria-label="Letter spacing: smaller"]').click();
await page.keyboard.press('Escape');
await kit.saved();

// ---- on paper ------------------------------------------------------------------------------------------
await page.keyboard.press('Control+p');
await page.locator('.paper .note p').first().waitFor();
const onPaper = await page.evaluate(() => {
  const note = document.querySelector('.paper .note');
  const of = (css) => getComputedStyle(note.querySelector(css)).letterSpacing;
  const runs = [...note.querySelectorAll('.hindi')].map((el) => getComputedStyle(el).letterSpacing);
  return { p: parseFloat(of('p')), code: of('code'), runs };
});
check('paper has the spacing', onPaper.p > 0, JSON.stringify(onPaper));
check('code keeps its own there', onPaper.code === 'normal', onPaper.code);
check('and so does Hindi', onPaper.runs.length >= 5 && onPaper.runs.every((r) => r === 'normal'), onPaper.runs.join());
await page.keyboard.press('Escape');

// ---- new notes, and the notes there already ----------------------------------------------------------------
const pageOf = (note) => one('SELECT page FROM notes WHERE id = ?', note).page;
const before = JSON.stringify(sql('SELECT id, doc, page, rev, updatedAt FROM notes ORDER BY id'));
await page.keyboard.press('Control+,');
await page.locator('.set-groups .side-row', { hasText: 'Writing' }).click();
await page.locator('[aria-label="Usual letter spacing: bigger"]').click();
await page.locator('[aria-label="Usual letter spacing: bigger"]').click();
await page.locator('[aria-label="Usual letter spacing: bigger"]').click();
await page.keyboard.press('Escape');
await wait(300);
check(
  'the usual for new notes changes no note',
  JSON.stringify(sql('SELECT id, doc, page, rev, updatedAt FROM notes ORDER BY id')) === before,
);
const newNote = async (title) => {
  await page.keyboard.press('Control+n');
  await until(async () => (await kit.title()) === '');
  await wait(300);
  await page.keyboard.type(`${title}\n`);
  await kit.saved();
  return until(() => one('SELECT id FROM notes WHERE text = ?', title)?.id);
};
await newNote('made after');
const made = one('SELECT id, page FROM notes WHERE text = ?', 'made after');
check('a new note has it written into it', JSON.parse(made?.page ?? '{}').spacing === 6, made?.page);
check(
  'and shows it',
  (await spaceOf('p', 'made after')) === '0.96px' || (await spaceOf('p', 'made after')) === '1.02px',
);
await kit.open('Left alone');
check('a note that was there keeps the usual', (await spaceOf('p', 'Nothing')) === 'normal' && pageOf(other) === '{}');
await page.keyboard.press('Control+,');
await page.locator('.set-groups .side-row', { hasText: 'Writing' }).click();
for (let i = 0; i < 3; i += 1) await page.locator('[aria-label="Usual letter spacing: smaller"]').click();
await page.keyboard.press('Escape');
await newNote('made at usual');
check(
  'at “Usual” a new note says nothing of it',
  !pageOf(one('SELECT id FROM notes WHERE text = ?', 'made at usual').id).includes('spacing'),
);

// ---- typing in a long spaced note --------------------------------------------------------------------------
const long = Array.from({ length: 250 }, (_, i) => p(t(`${i + 1}. The committee met again and put off its report once more, भारत का संविधान और संविधान सभा, once more.`))); // prettier-ignore
const longId = await kit.make('A long spaced note', long);
await page.evaluate((id) => window.aven.call('saveNote', [id, { page: { spacing: 6 } }, 1]), longId);
await kit.open('A long spaced note');
await page.locator('.note > p').nth(3).click();
await page.keyboard.press('End');
check('(the long note is spaced, and its Hindi marked)', (await page.locator('.note .hindi').count()) === 250);
await page.evaluate(() => {
  window.took = [];
  window.addEventListener(
    'keydown',
    () => {
      const began = performance.now();
      requestAnimationFrame(() => setTimeout(() => window.took.push(performance.now() - began), 0));
    },
    true,
  );
});
const typed = 'the finance commission is made every fifth year ';
for (const letter of typed) {
  await page.keyboard.press(letter === ' ' ? 'Space' : letter);
  await wait(40);
}
await wait(300);
const letters = (await page.evaluate(() => window.took)).map(Math.round).sort((a, b) => b - a);
process.stdout.write(
  `     ${letters.length} letters in a spaced note of 5,000 words; the slowest ${letters.slice(0, 5).join(' ')} ms\n`,
);
check('no typed letter is later than 50 ms', letters.length === typed.length && letters[0] <= 50, `${letters[0]} ms`);

// ---- Hindi composed, as Windows does it -------------------------------------------------------------------
const cdp = await page.context().newCDPSession(page);
const compose = async (text) => {
  await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Process', windowsVirtualKeyCode: 229 });
  await cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
  await wait(60);
};
const write = async (word, steps) => {
  for (const step of steps) await compose(step);
  await cdp.send('Input.insertText', { text: word });
  await wait(250);
};
const lineNow = () => page.locator('.note > p').nth(3).textContent();
// The end of the paragraph, which is on its second line on the screen.
await page.evaluate(() => {
  const { editor } = document.querySelector('.note');
  let end = 0;
  editor.state.doc.forEach((node, at, i) => {
    if (i === 3) end = at + node.nodeSize - 1;
  });
  editor.view.focus();
  editor.commands.setTextSelection(end);
});
await page.keyboard.press('Space');
await page.keyboard.type('then ');
const was = await lineNow();
// After English, at the start of a run of its own, and then after Hindi.
await write('राज्य', ['र', 'रा', 'राज', 'राज्', 'राज्य']);
await page.keyboard.press('Space');
await write('सभा', ['स', 'सभ', 'सभा']);
await page.keyboard.press('Space');
await page.keyboard.type('and');
await kit.saved();
check('composed words are written once, and whole', (await lineNow()) === `${was}राज्य सभा and`, await lineNow());
const run = page.locator('.note > p').nth(3).locator('.hindi', { hasText: 'राज्य सभा' });
check('and are marked to keep usual spacing', (await run.count()) === 1 && (await run.evaluate((el) => getComputedStyle(el).letterSpacing)) === 'normal'); // prettier-ignore
await kit.end();
