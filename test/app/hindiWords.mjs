/* npm run test:app: Hindi written right before, or into, words that stand there already. The browser takes a halant
   and the letter after it for one sign: "राज्य" written before "संविधान" once lost its "सं". Here words are composed as
   Windows does it, the key for the input method first, and typed key by key as on an InScript keyboard. */
import { start, until } from './pasteKit.mjs';

const kit = await start();
const { check, page, wait } = kit;
let notes = 0;
/** A new note, under a name no other one has. */
const fresh = (name, content) => kit.fresh(`${name} ${(notes += 1)}`, content);
const cdp = await page.context().newCDPSession(page);
const compose = async (text) => {
  // The key goes to the input method first: that is all the page hears of it.
  await cdp.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Process', windowsVirtualKeyCode: 229 });
  await cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
};
const commit = (text) => cdp.send('Input.insertText', { text });
const key = async (text) => {
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', text, key: text, unmodifiedText: text });
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key: text });
};
const RAJYA = ['र', 'रा', 'राज', 'राज्', 'राज्य'];
const TRI = ['त', 'त्', 'त्र', 'त्रि'];
const KSHA = ['क', 'क्', 'क्ष'];

const text = (value, ...marks) => ({ type: 'text', text: value, ...(marks.length ? { marks } : {}) });
const p = (...content) => (content.length ? { type: 'paragraph', content } : { type: 'paragraph' });
const box = { type: 'drawing', attrs: { height: 160, ink: [{ tool: 'pen', size: 1, color: 'red', pts: '0A_oB2SgH6AGAA' }] } }; // prettier-ignore
/** The words of the note, as the editor holds them and as the page shows them. */
const words = () =>
  page.evaluate(() => {
    const { editor } = document.querySelector('.note');
    const held = [];
    editor.state.doc.descendants((n) => {
      if (n.type.name === 'drawing') held.push('[box]');
      if (n.isTextblock) held.push(n.textContent);
      return !n.isTextblock;
    });
    const shown = [...document.querySelectorAll('.note p, .note h1, .note h2, .note h3, .note summary, .note pre')];
    return { held: held.join('|'), shown: shown.map((el) => el.textContent.replace(/\u200b/g, '')).join('') };
  });
const json = () => page.evaluate(() => JSON.stringify(document.querySelector('.note').editor.getJSON()));
const wrongIn = async (want) => {
  const { held, shown } = await words();
  if (held !== want) return held;
  return shown === want.replace(/\||\[box\]/g, '') ? '' : `on the page: ${shown}`;
};

/** Writes `steps` at a place whose words are `before` and `after`, sees every step and one undo. */
async function write(name, before, after, steps, how = 'composed') {
  const was = await json();
  const bad = [];
  const see = async (now) => {
    await wait(25);
    const wrong = await wrongIn(before + now + after);
    if (wrong) bad.push(`${now}: ${wrong}`);
  };
  const word = steps.at(-1);
  if (how.startsWith('composed')) {
    for (const step of steps) {
      await compose(step);
      if (how === 'composed') await see(step);
      else await wait(25);
    }
    await commit(word);
  } else {
    let now = '';
    for (const sign of word) {
      await key(sign);
      await see((now += sign));
    }
  }
  await wait(90);
  await see(word);
  const after1 = await json();
  if (/\u200b/.test(after1)) bad.push('a sign without width is in the note');
  if (await page.locator('.note .no-width').count()) bad.push('a sign without width is left on the page');
  await page.keyboard.press('Control+z');
  await wait(60);
  if ((await json()) !== was) bad.push(`after undo: ${(await words()).held}`);
  check(`${name}, ${how}: “${word}”, no letter is lost, and one undo`, !bad.length, bad.join(' ; ').slice(0, 600));
}
/** The caret at the first place where the words `after` begin. */
const at = async (after, end = false) => {
  await page.evaluate(
    ([after, end]) => {
      const { editor } = document.querySelector('.note');
      let found = null;
      editor.state.doc.descendants((n, pos) => {
        const i = n.isTextblock && found === null ? n.textContent.indexOf(after) : -1;
        if (i >= 0) found = pos + 1 + i + (end ? after.length : 0);
      });
      editor.view.focus();
      editor.commands.setTextSelection(found);
    },
    [after, end],
  );
  await wait(120);
};

// ---- in a plain line ------------------------------------------------------------------------------------
for (const [before, after, steps] of [
  ['', 'संविधान', RAJYA],
  ['हम ', 'संविधान', RAJYA],
  ['', 'राजा', KSHA],
  ['', 'ं', RAJYA],
  ['राज्', 'संविधान', TRI],
  ['क्', 'षा', TRI],
  ['पूर्व', 'अर्थ', TRI],
  ['the ', 'state', RAJYA],
  ['हम ', '', RAJYA],
]) {
  await fresh('Line', [p(...(before + after ? [text(before + after)] : []))]);
  for (const how of ['composed', 'typed']) {
    await kit.caret(1 + before.length);
    await write(`“${before}|${after}”`, before, after, steps, how);
  }
}
// Begun inside a sign: the browser writes elsewhere meanwhile, and the line is whole when the word is there.
await fresh('Inside', [p(text('राज्क्षेत्र'))]);
await kit.caret(5);
for (const step of RAJYA) await compose(step);
await commit('राज्य');
await wait(120);
check('“राज्|क्षेत्र”: whole when the word is there', !(await wrongIn('राज्राज्यक्षेत्र')), await wrongIn('राज्राज्यक्षेत्र'));
// The browser wrote at two places, so it may take two.
for (let i = 0; i < 2 && (await wrongIn('राज्क्षेत्र')); i += 1) await page.keyboard.press('Control+z');
check('and undo brings back what was there', !(await wrongIn('राज्क्षेत्र')), await wrongIn('राज्क्षेत्र'));
// The word taken back sign by sign, and what stands behind it stays.
await fresh('Back', [p(text('हम संविधान'))]);
await kit.caret(4);
for (const sign of 'राज्य') await key(sign);
let left = 'राज्य';
let wrong = '';
while (left) {
  await page.keyboard.press('Backspace');
  left = left.slice(0, -1);
  await wait(40);
  wrong ||= await wrongIn(`हम ${left}संविधान`);
}
check('Backspace takes the typed word back sign by sign, and nothing of the next one', !wrong, wrong);
for (const sign of 'राज्') await key(sign);
await page.keyboard.press('Control+Backspace');
await wait(60);
check('Ctrl+Backspace after a halant takes its word only', !(await wrongIn('हम संविधान')), await wrongIn('हम संविधान'));
for (const sign of 'राज्') await key(sign);
await page.keyboard.press('Delete');
await wait(60);
check('Delete after a halant takes the next sign', !(await wrongIn('हम राज्विधान')), await wrongIn('हम राज्विधान'));
// Two words at once, without a pause between them.
await fresh('Two', [p(text('संविधान'))]);
await kit.caret(1);
for (const step of RAJYA) await compose(step);
await commit('राज्य');
for (const step of TRI) await compose(step);
await commit('त्रि');
await wait(120);
check('two words composed one after the other', !(await wrongIn('राज्यत्रिसंविधान')), await wrongIn('राज्यत्रिसंविधान'));
// Given up half-way.
await fresh('Given up', [p(text('संविधान'))]);
await kit.caret(1);
for (const step of RAJYA) await compose(step);
await compose('');
await wait(120);
check('a word given up half-way leaves the others whole', !(await wrongIn('संविधान')), await wrongIn('संविधान'));
// Over chosen words.
await fresh('Chosen', [p(text('हम भारत संविधान'))]);
await kit.caret(4, 9);
for (const step of RAJYA) await compose(step);
await commit('राज्य');
await wait(120);
check('written over chosen words, only these go', !(await wrongIn('हम राज्यसंविधान')), await wrongIn('हम राज्यसंविधान'));
await page.keyboard.press('Control+z');
await wait(60);
check('and one undo brings them back', !(await wrongIn('हम भारत संविधान')), await wrongIn('हम भारत संविधान'));

// ---- beside a hidden answer, a fold, a link, a comment, a drawing box, pen marks ------------------------------
const link = { type: 'link', attrs: { href: 'https://example.org/' } };
const comment = { type: 'comment', attrs: { id: 'c1' } };
const ring = { type: 'ring', attrs: { color: 'red' } };
const ink = { type: 'ink', attrs: { id: 'i1', color: 'red', strokes: [{ tool: 'pen', size: 1, pts: '0A_oB2SgH6AGAA' }] } }; // prettier-ignore
const lit = { type: 'highlight', attrs: { color: 'yellow' } };
/** Which marks the written word has: the same ones that a letter typed at that place gets. */
const marksOf = (word) =>
  page.evaluate((word) => {
    let found = 'not there in one piece';
    document.querySelector('.note').editor.state.doc.descendants((n) => {
      if (n.isText && n.text.includes(word)) found = n.marks.map((m) => m.type.name).join();
    });
    return found;
  }, word);
for (const [name, mark] of Object.entries({ link, comment, ring, ink, highlight: lit, bold: { type: 'bold' } })) {
  for (const [where, content, before, after] of [
    ['before', [text('हम '), text('संविधान', mark), text(' में')], 'हम ', 'संविधान में'],
    ['first in the line, before', [text('संविधान', mark), text(' में')], '', 'संविधान में'],
    ['after', [text('सत्', mark), text('संविधान')], 'सत्', 'संविधान'],
    ['inside', [text('हम भारतसंविधान', mark)], 'हम भारत', 'संविधान'],
  ]) {
    await fresh('Marks', [p(...content)]);
    await kit.caret(1 + before.length);
    await page.keyboard.press('x');
    await wait(60);
    const usual = await marksOf('x');
    await page.keyboard.press('Control+z');
    await wait(60);
    await kit.caret(1 + before.length);
    // In a link the browser's loss is mended when the word is there, not before.
    if (name === 'link' && where === 'inside')
      await write(`${where} a ${name}`, before, after, RAJYA, 'composed, at its end');
    else await write(`${where} a ${name}`, before, after, RAJYA);
    await kit.caret(1 + before.length);
    for (const step of RAJYA) await compose(step);
    await commit('राज्य');
    await wait(90);
    const own = await marksOf('राज्य');
    check(`${where} a ${name}: the word is marked as a typed letter is`, own === usual, `${own} | ${usual}`);
  }
}
const answer = { type: 'details', content: [{ type: 'detailsSummary', content: [text('संविधान क्या है?')] }, { type: 'detailsContent', content: [p(text('संसद उत्तर'))] }] }; // prettier-ignore
await fresh('Answer', [p(text('ऊपर')), answer, p(text('संघ नीचे'))]);
await at('संविधान');
await write('the visible line of a hidden answer', 'ऊपर|', 'संविधान क्या है?|संसद उत्तर|संघ नीचे', RAJYA);
await at('संघ नीचे');
await write('the line after a hidden answer', 'ऊपर|संविधान क्या है?|संसद उत्तर|', 'संघ नीचे', RAJYA);
await at('ऊपर', true);
await write('the line before a hidden answer', 'ऊपर', '|संविधान क्या है?|संसद उत्तर|संघ नीचे', RAJYA);
await page.locator('.note [aria-label="Show the answer"]').click();
await wait(200);
await at('संसद');
await write('in an open answer', 'ऊपर|संविधान क्या है?|', 'संसद उत्तर|संघ नीचे', RAJYA);

const heading = (value) => ({ type: 'heading', attrs: { level: 2 }, content: [text(value)] });
await fresh('Fold', [heading('संविधान'), p(text('गुप्त शब्द')), heading('संसद'), p(text('नीचे'))]);
await page.locator('.note h2').first().click();
await page.keyboard.press('Control+.');
await wait(250);
check('the part is folded', !(await page.locator('.note p', { hasText: 'गुप्त' }).isVisible()));
await at('संविधान');
await write('a folded heading', '', 'संविधान|गुप्त शब्द|संसद|नीचे', RAJYA);
await at('संविधान', true);
await write('the end of a folded heading', 'संविधान', '|गुप्त शब्द|संसद|नीचे', RAJYA);
await at('संसद');
await write('the heading after a fold', 'संविधान|गुप्त शब्द|', 'संसद|नीचे', RAJYA);

await fresh('Box', [p(text('ऊपर')), box, p(text('संविधान'))]);
await at('संविधान');
await write('the line after a drawing box', 'ऊपर|[box]|', 'संविधान', RAJYA);
await at('ऊपर', true);
await write('the line before a drawing box', 'ऊपर', '|[box]|संविधान', RAJYA);

// The word is ended by going elsewhere, while it still is composed.
const link2 = p(text('संघ '), text('कड़ी', link));
const mixed = [p(text('संविधान')), answer, box, link2, heading('अंत'), p()];
const rest = '|संविधान क्या है?|संसद उत्तर|[box]|संघ कड़ी|अंत|';
for (const [name, go] of [
  ['a press in another line', () => page.locator('.note p', { hasText: 'संघ' }).click({ position: { x: 4, y: 8 } })],
  ['the arrow of a hidden answer', () => page.locator('.note [aria-label="Show the answer"]').click()],
  ['a press on a drawing box', () => page.locator('.note .drawing').click()],
  ['a press in the title', () => page.locator('.note-title').click()],
  [
    'the arrow of a heading',
    () =>
      page
        .locator('.note h2')
        .hover()
        .then(() => page.locator('.note h2').click()),
  ],
]) {
  await fresh('Left', mixed);
  await at('संविधान');
  for (const step of RAJYA) await compose(step);
  await go();
  // A press that leaves the keys in the note ends no word by itself: Windows ends it then, before it tells of the press.
  if (await page.evaluate(() => document.querySelector('.note').editor.view.composing)) await commit('राज्य');
  await wait(150);
  check(`ended by ${name}: the word is there and nothing else is gone`, (await words()).held === `राज्यसंविधान${rest}`, (await words()).held); // prettier-ignore
}
const leftId = await fresh('Left for another', [p(text('संविधान'))]);
const other = await kit.make('Another one', [p(text('संविधान'))]);
await at('संविधान');
for (const step of RAJYA) await compose(step);
await page.locator('.list-row', { hasText: 'Another one' }).click();
await until(async () => (await kit.title()) === 'Another one');
await wait(900);
const textIn = (id) =>
  kit
    .doc(id)[0]
    .content.map((n) => n.text)
    .join('');
check('ended by opening another note: it is saved whole', textIn(leftId) === 'राज्यसंविधान', textIn(leftId));
check('and the other one is as it was', textIn(other) === 'संविधान' && !(await wrongIn('संविधान')), textIn(other));

const cell = (...content) => ({ type: 'tableCell', content });
await fresh('Places', [
  { type: 'bulletList', content: [{ type: 'listItem', content: [p(text('संघ'))] }] },
  { type: 'table', content: [{ type: 'tableRow', content: [cell(p(text('संसद'))), cell(p(text('सभा')))] }] },
  { type: 'codeBlock', content: [text('संकेत')] },
  p(),
]);
await at('संघ');
await write('a bullet', '', 'संघ|संसद|सभा|संकेत|', RAJYA);
await at('संसद');
await write('a cell', 'संघ|', 'संसद|सभा|संकेत|', RAJYA);
await at('संकेत');
await write('code', 'संघ|संसद|सभा|', 'संकेत|', RAJYA);

// ---- the fields of the window ---------------------------------------------------------------------------------
async function inField(name, field) {
  const value = () => field.inputValue();
  const place = (n) => field.evaluate((el, n) => (el.focus(), el.setSelectionRange(n, n)), n);
  await field.fill('हम संविधान');
  await place(3);
  for (const step of RAJYA) await compose(step);
  await commit('राज्य');
  await wait(80);
  const caret = await field.evaluate((el) => el.selectionStart);
  check(`${name}, composed: no letter is lost`, (await value()) === 'हम राज्यसंविधान' && caret === 8, `${await value()} ${caret}`); // prettier-ignore
  await field.fill('हम संविधान');
  await place(3);
  for (const sign of 'राज्य') await key(sign);
  await wait(80);
  check(`${name}, typed: no letter goes elsewhere`, (await value()) === 'हम राज्यसंविधान', await value());
  for (let i = 0; i < 5; i += 1) await page.keyboard.press('Backspace');
  await wait(80);
  check(`${name}: and Backspace takes the typed word only`, (await value()) === 'हम संविधान', await value());
}
const id = await fresh('Fields', [p(text('हम भारत के लोग'))]);
const title = page.locator('.note-title');
await inField('the title', title);
for (const step of RAJYA) await compose(step);
await commit('राज्य');
await page.keyboard.press('Enter');
await kit.saved();
const kept = () => kit.one('SELECT title FROM notes WHERE id = ?', id).title;
check('and the title is saved whole', await until(() => kept() === 'हम राज्यसंविधान'), kept());
await kit.caret(1, 3);
await page.keyboard.press('Control+Shift+M');
await page.locator('.comment-box textarea').waitFor();
await inField('a comment', page.locator('.comment-box textarea'));
await page.keyboard.press('Escape');
await page.keyboard.press('Control+f');
await inField('the find bar', page.locator('.find-bar [aria-label="Find"]'));
await page.keyboard.press('Escape');
await kit.end();
