/* npm run test:app: the words around what is pasted. A large picture takes a moment to be written: what is typed
   meanwhile, and another note opened meanwhile, stay as they are. Hindi composed beside a picture, or while one comes
   in, arrives whole. No key beside a picture, a file or a web chip takes a word with it. The visible line of a hidden
   answer stays with its answer. Runs by itself: the clipboard and what is being composed are one for the machine. */
import { createServer } from 'node:http';
import { pngOf } from '../fixtures/pictures.ts';
import { start, until } from './pasteKit.mjs';

const server = createServer((req, res) => void setTimeout(() => res.end(pngOf(64, 64, 9)), 350));
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const web = `http://127.0.0.1:${server.address().port}/late.png`;

const kit = await start();
const { check, wait, page } = kit;
const t = (text) => ({ type: 'text', text });
const p = (...content) => ({ type: 'paragraph', ...(content.length ? { content } : {}) });
const SIGNS = { picture: '[picture]', attachment: '[file]', hardBreak: '\n' };
/** The note in one line: each block in its brackets, a picture as "[picture]". */
const line = (blocks) =>
  blocks
    .map((n) =>
      n.type === 'text'
        ? n.text
        : (SIGNS[n.type] ?? `${n.type === 'paragraph' ? '' : n.type}(${line(n.content ?? [])})`),
    )
    .join('');
const now = () => page.evaluate(() => document.querySelector('.note').editor.getJSON().content).then(line);
const is = (name, got, wanted) => check(name, got === wanted, `${got} in place of ${wanted}`);
const pictures = (n) => until(async () => (await page.locator('.note .pic img').count()) === n, 8000);
const five = 'alpha beta gamma delta';

// ---- a large picture on its way ---------------------------------------------------------------------------
await kit.copyNoise(2400, 1400);
const over = await kit.fresh('Over a word', [p(t(five))]);
await kit.caret(7, 11);
await kit.paste();
await page.keyboard.type('XY');
await pictures(1);
await kit.saved();
is(
  'a picture takes the place of the chosen word, and what is typed stands after it',
  line(kit.doc(over)),
  '(alpha [picture]XY gamma delta)',
);

const front = await kit.fresh('Typed in front', [p(t(five))]);
await kit.caret(7, 11);
await kit.paste();
await kit.caret(1);
await page.keyboard.type('START ');
await pictures(1);
await page.keyboard.type('on ');
await kit.saved();
is(
  'typing somewhere else meanwhile moves nothing, and the caret stays',
  line(kit.doc(front)),
  '(START on alpha [picture] gamma delta)',
);

const other = await kit.make('Another note', [p(t('other words here'))]);
const left = await kit.fresh('Left at once', [p(t(five))]);
await wait(300);
await kit.caret(7);
await kit.paste();
await page.locator('.list-row', { hasText: 'Another note' }).first().click();
await until(async () => (await kit.title()) === 'Another note');
await until(() => line(kit.doc(left)).includes('[picture]'), 8000);
await kit.saved();
check(
  'left at once, the picture is in its own note',
  line(kit.doc(left)).includes('[picture]') &&
    line(kit.doc(left))
      .replace(/\(?\[picture\]\)?/, '')
      .replace(/[()]/g, '') === five,
  line(kit.doc(left)),
);
is('and the other note is as it was', line(kit.doc(other)), '(other words here)');

// ---- plain text from the menu ------------------------------------------------------------------------------
const plain = await kit.fresh('Plain by the menu', [p(t('Here: '))]);
await kit.copyHtml('<h2>A <b>bold</b> line</h2>', 'A bold line');
await kit.caret(7);
await page.locator('.note p').first().click({ button: 'right' });
await page.locator('[role="menu"][aria-label="Words"] button', { hasText: 'Paste as plain text' }).click();
await kit.saved();
check(
  'one line pasted as plain text has no look of its own',
  JSON.stringify(kit.doc(plain)[0].content) === JSON.stringify([t('Here: A bold line')]),
  JSON.stringify(kit.doc(plain)),
);
const byKey = await kit.fresh('Plain by the menu key', [p(t('Here: '))]);
await kit.copyHtml('<h2>One</h2><p><b>two</b></p>', 'One\ntwo');
await kit.caret(1, 5);
await page.keyboard.press('ContextMenu');
await page.locator('[role="menu"][aria-label="Words"]').waitFor();
for (let i = 0; i < 3; i += 1) await page.keyboard.press('ArrowDown');
await page.keyboard.press('Enter');
await kit.saved();
check(
  'the menu opened with its key goes by the arrows, and Enter picks',
  line(kit.doc(byKey)) === '(One)(two: )' && !JSON.stringify(kit.doc(byKey)).includes('bold'),
  JSON.stringify(kit.doc(byKey)),
);

// ---- the visible line of a hidden answer ---------------------------------------------------------------------
const answer = [
  {
    type: 'details',
    content: [
      { type: 'detailsSummary', content: [t('Which river is it?')] },
      { type: 'detailsContent', content: [p(t('Ganga'))] },
    ],
  },
  p(t('end')),
];
const answerIs = (words) => `details(detailsSummary(${words})detailsContent((Ganga)))(end)`;
const lineOf = async (name, copy, wanted) => {
  await kit.fresh(name, answer);
  await copy();
  await kit.caret(8, 13); // "river"
  const before = await now();
  await kit.paste();
  await until(async () => (await now()) !== before);
  await wait(200);
  is(name, await now(), wanted);
  await page.keyboard.press('Control+z');
  is('  and one undo brings back what was there', await now(), before);
};
await lineOf(
  'a picture pasted into a visible line stands above it',
  () => kit.copyImage(pngOf(90, 60)),
  `([picture])${answerIs('Which river is it?')}`,
);
await lineOf(
  'words with a picture: the words into the line, the picture above',
  () => kit.copyHtml(`<p>big</p><p><img src="${web}"></p><p>river</p>`, 'big\nriver'),
  `([picture])${answerIs('Which big river is it?')}`,
);
const own = await kit.fresh('Own words and a picture', [
  p(t('wide'), { type: 'picture', attrs: { id: null, src: web, caption: '' } }),
  p(t('lake')),
]);
await page.keyboard.press('Control+a');
await kit.clear();
await page.keyboard.press('Control+c');
await wait(300);
await lineOf('the same copied from a note', () => undefined, `([picture])${answerIs('Which wide lake is it?')}`);
check('and that note is as it was', kit.one('SELECT rev FROM notes WHERE id = ?', own).rev === 1);

// ---- Hindi and pictures -------------------------------------------------------------------------------------
const cdp = await page.context().newCDPSession(page);
const compose = async (word, gap = 60) => {
  for (let i = 1; i <= word.length; i += 1) {
    const text = word.slice(0, i);
    await cdp.send('Input.imeSetComposition', { text, selectionStart: i, selectionEnd: i });
    await wait(gap);
  }
  await cdp.send('Input.insertText', { text: word });
  await wait(150);
};
const kept = (bytes, name) =>
  page.evaluate(
    ([data, name]) => window.aven.ask('file.add', [new Uint8Array(data), name]).then((f) => f.id),
    [[...bytes], name],
  );
const here = { type: 'picture', attrs: { id: await kept(pngOf(200, 120), 'a.png'), caption: '' } };
const chip = { type: 'picture', attrs: { id: null, src: web, caption: '' } };
const file = { type: 'attachment', attrs: { id: await kept(Buffer.from('%PDF-1.4 x'), 'a.pdf'), name: 'a.pdf' } };
for (const [name, content, at, wanted] of [
  ['right after a picture', [p(here), p(t('end'))], 2, '([picture]राज्य)(end)'],
  ['between a picture and words', [p(here, t('tail')), p(t('end'))], 2, '([picture]राज्यtail)(end)'],
  ['after two pictures', [p(here, here), p(t('end'))], 3, '([picture][picture]राज्य)(end)'],
  ['before a picture', [p(here), p(t('end'))], 1, '(राज्य[picture])(end)'],
  ['after a web chip', [p(chip), p(t('end'))], 2, '([picture]राज्य)(end)'],
  ['after a file', [p(file), p(t('end'))], 2, '([file]राज्य)(end)'],
]) {
  await kit.fresh(`Hindi ${name}`, content);
  await kit.caret(at);
  await compose('राज्य');
  is(`Hindi ${name} arrives whole`, await now(), wanted);
}
await kit.copyImage(pngOf(1800, 1200));
await kit.fresh('Hindi while a picture comes', [p(t('पहले ')), p(t('end'))]);
await kit.caret(6);
await kit.paste();
await compose('राज्य', 90);
await pictures(1);
is('Hindi composed while a pasted picture comes arrives whole', await now(), '(पहले [picture]राज्य)(end)');
await kit.fresh('Hindi while a web picture comes', [p(chip, t(' '), t('पहले ')), p(t('end'))]);
await page.locator('.note .pic-get').click();
await kit.caret(8);
await compose('राज्य', 120);
await pictures(1);
is('and while a web picture is got', await now(), '([picture] पहले राज्य)(end)');
check('which came', (await page.locator('.note .pic.is-web').count()) === 0);

// ---- keys beside pictures, files and chips ---------------------------------------------------------------------
const beside = [];
for (const [what, atom] of Object.entries({ picture: here, 'web chip': chip, file })) {
  const s = SIGNS[atom.type];
  await kit.fresh(`Keys beside a ${what}`, [p(t('one'), atom, t('two')), p(t('up')), p(atom), p(t('down'))]);
  const whole = `(one${s}two)(up)(${s})(down)`;
  for (const [at, key, wanted] of [
    [4, 'Backspace', `(on${s}two)(up)(${s})(down)`],
    [4, 'Delete', `(onetwo)(up)(${s})(down)`],
    [4, 'x', `(onex${s}two)(up)(${s})(down)`],
    [5, 'Backspace', `(onetwo)(up)(${s})(down)`],
    [5, 'Delete', `(one${s}wo)(up)(${s})(down)`],
    [5, 'x', `(one${s}xtwo)(up)(${s})(down)`],
    [5, 'Enter', `(one${s})(two)(up)(${s})(down)`],
    [14, 'Backspace', `(one${s}two)(up${s})(down)`],
    [14, 'Delete', `(one${s}two)(up)()(down)`],
    [15, 'Backspace', `(one${s}two)(up)()(down)`],
    [15, 'Delete', `(one${s}two)(up)(${s}down)`],
    [15, 'x', `(one${s}two)(up)(${s}x)(down)`],
  ]) {
    await kit.caret(at);
    await page.keyboard.press(key);
    await wait(60);
    const got = await now();
    if (got !== wanted) beside.push(`${key} at ${at} beside a ${what}: ${got} in place of ${wanted}`);
    await page.keyboard.press('Control+z');
    await wait(60);
    if ((await now()) !== whole) beside.push(`undo of ${key} at ${at} beside a ${what}: ${await now()}`);
  }
}
check(
  'no key beside a picture, a chip or a file takes a word, and one undo brings all back',
  !beside.length,
  beside.join('\n'),
);

// ---- Ctrl+C on a chosen picture ----------------------------------------------------------------------------------
const chosen = await kit.make('A chosen picture', [
  p({ ...here, attrs: { ...here.attrs, caption: 'Rivers' } }),
  p(t('end')),
]);
await kit.open('A chosen picture');
const calm = kit.snapshot();
await kit.clear();
await page.locator('.note .pic img').click();
await page.keyboard.press('Control+c');
const held = () =>
  kit.app.evaluate(async ({ clipboard }) => {
    const [item] = await clipboard.read();
    const html = item?.types.includes('text/html') ? await (await item.getType('text/html')).text() : '';
    return { types: item?.types ?? [], html };
  });
check(
  'Ctrl+C on a picture gives the picture itself',
  await until(async () => (await held()).types.includes('image/png')),
);
check('and its HTML, with the caption', (await held()).html.includes('data-caption="Rivers"'));
check('copying changed no note', kit.snapshot() === calm);
await page.keyboard.press('Control+c');
const target = await kit.fresh('Where it goes', [p(t('Here: '))]);
await kit.paste();
await kit.saved();
check(
  'pasted into a note it is the same picture with its caption',
  JSON.stringify(kit.doc(target)).includes('"caption":"Rivers"') && line(kit.doc(target)) === '(Here: [picture])',
  JSON.stringify(kit.doc(target)),
);
// On Windows what the main process puts there comes back with the frame of a page round it.
const { html: copiedPicture } = await held();
await kit.copyHtml(`<html>\r\n<body>\r\n<!--StartFragment-->${copiedPicture}<!--EndFragment-->\r\n</body>\r\n</html>`);
const framed = await kit.fresh('In a frame', [p(t('Here: '))]);
await kit.paste();
await kit.saved();
is('with the frame that Windows puts round it no empty lines come along', line(kit.doc(framed)), '(Here: [picture])');
check('(the picture is still where it was)', line(kit.doc(chosen)) === '([picture])(end)');
await kit.caret(1, 5);
await page.keyboard.press('Control+c');
await wait(500);
check(
  'chosen words are copied as before',
  (await kit.app.evaluate(({ clipboard }) => clipboard.readText())) === 'Here',
);

server.close();
await kit.end();
