/* npm run test:app: the helper's troubles, said in plain words; Stop; a second question; the keys stay where the
   person is while an answer grows, so that no Hindi word is ended; a picture; switched off; no internet. It
   composes Hindi, so it runs by itself. */
import { bullets, p, settle, startHelper, t, until } from './helperKit.mjs';
import { refusal } from '../fixtures/aiServer.mjs';

const kit = await startHelper({ env: { AVEN_AI_SILENCE: '4000' } });
const { ai, check, wait } = kit;
const { page } = kit;
const last = () => ai.asked().at(-1);
const note = await kit.note('Amending power', [
  p(t('Article 368 gives Parliament the power to amend the Constitution.')),
  p(t('It was used often since 1951.')),
  bullets('First point', 'Second point'),
]);
await kit.ready();
await kit.open('Amending power');
await settle(kit, 'since 1951.');
const before = kit.stored(note).doc;
const answer = kit.box().locator('.helper-answer');

// ---- each trouble, in words ------------------------------------------------------------------------
const troubles = [
  [
    'used up, with the time',
    { status: 429, error: refusal(429, 'RESOURCE_EXHAUSTED', 'quota', [{ retryDelay: '34s' }]) },
    'Used up for now. Try again in 34 seconds.',
  ],
  ['a key that is not accepted', { status: 403 }, 'Google does not accept the key.'],
  ['refused for its content', { block: 'SAFETY' }, 'Google refused to answer this because of its content.'],
  [
    'too long',
    { status: 400, error: refusal(400, 'INVALID_ARGUMENT', 'input token count exceeds the maximum') },
    'This is too long for the helper.',
  ],
  ['nothing for too long', { pieces: [], hang: true }, 'Nothing came from Google for a minute'],
  ['a model that is gone', { status: 404 }, 'The chosen model is not there any more.'],
];
await kit.choose('Second point');
await kit.askWords();
for (const [name, how, told] of troubles) {
  ai.answer = () => how;
  await kit.button('Explain').click();
  check(`${name} is said in words`, await until(async () => (await kit.said()).includes(told), 8000), await kit.said());
  check(`${name}: nothing to put in`, (await kit.button('Insert below').count()) === 0);
}
check(
  'and for a model that is gone the list is offered',
  (await kit.box().getByRole('button', { name: 'Get the list from Google' }).count()) === 1,
);
await kit.shut();

// ---- stop, and a second question while the first runs ----------------------------------------------
await kit.choose('Second point');
await kit.askWords();
ai.answer = () => ({ pieces: ['The first part '], hang: true });
await kit.button('Explain').click();
await until(async () => (await answer.innerText()).includes('The first part'));
const pressed = Date.now();
await kit.button('Stop').click();
await kit.answered();
check(
  'Stop works at once',
  Date.now() - pressed < 1500 && (await kit.said()).includes('Stopped.'),
  `${Date.now() - pressed} ms`,
);
check('and ends the connection', await until(() => ai.open === 0, 3000), String(ai.open));
check('what had come can still be put in', (await kit.button('Insert below').count()) === 1);
await kit.button('Explain').click();
await until(async () => (await answer.innerText()).includes('The first part'));
ai.answer = () => ({ pieces: ['The second answer.'] });
await kit.button('Make points').click();
await kit.answered();
check(
  'a second question ends the first',
  (await answer.innerText()).trim() === 'The second answer.' && (await until(() => ai.open === 0, 3000)),
  await answer.innerText(),
);
await kit.shut();

// ---- the keys stay where the person is while an answer grows ---------------------------------------
const cdp = await kit.app.context().newCDPSession(page);
const compose = (text) =>
  cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
await page.evaluate(() => {
  window.composed = [];
  for (const type of ['compositionstart', 'compositionend'])
    window.addEventListener(type, () => window.composed.push(type), true);
});
const growing = () => ({ pieces: Array.from({ length: 40 }, (_, i) => `piece ${i} `), gap: 100 });
const count = async () => ((await answer.innerText()).match(/piece/g) ?? []).length;
await kit.choose('Second point');
await kit.askWords();
ai.answer = growing;
await kit.button('Explain').click();
await until(async () => (await count()) > 1);
// A Hindi word composed in the question's field while the answer grows.
await kit.box().getByLabel('Your question').click();
const was = await count();
for (const step of ['र', 'रा', 'राज', 'राज्', 'राज्य']) {
  await compose(step);
  await wait(250);
}
check('the answer grew meanwhile', (await count()) > was);
check(
  'a word composed in the field was not ended',
  (await page.evaluate(() => [window.composed.join(), document.activeElement?.value])).join('|') ===
    'compositionstart|राज्य',
  (await page.evaluate(() => window.composed.join())) || '',
);
await cdp.send('Input.insertText', { text: 'राज्य' });
await kit.answered();
await kit.box().getByLabel('Your question').fill('');
// The same in the note.
await kit.caret('since 1951.');
await page.keyboard.type(' ');
await page.evaluate(() => (window.composed = []));
await kit.button('Explain').click();
await until(async () => (await count()) > 1);
for (const step of ['न', 'नी', 'नीत', 'नीति']) {
  await compose(step);
  await wait(250);
}
const focus = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
check('the keys are still in the note', (await focus()) === 'Note', await focus());
check(
  'and the word composed there was not ended',
  (await page.evaluate(() => window.composed.join())) === 'compositionstart',
  await page.evaluate(() => window.composed.join()),
);
await cdp.send('Input.insertText', { text: 'नीति' });
await kit.answered();
await kit.saved();
check(
  'the word arrived whole',
  JSON.stringify(kit.doc(note)).includes('since 1951. नीति"'),
  JSON.stringify(kit.doc(note)[1]),
);
await kit.shut();
await page.keyboard.press('Control+z');
await page.keyboard.press('Control+z');
await kit.saved();

// ---- reading a picture ------------------------------------------------------------------------------
const picture = await page.evaluate(async () => {
  const c = new OffscreenCanvas(400, 200);
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 400, 200);
  g.fillStyle = '#000000';
  g.fillRect(20, 20, 60, 60);
  const bytes = new Uint8Array(await (await c.convertToBlob({ type: 'image/png' })).arrayBuffer());
  return (await window.aven.ask('file.add', [bytes, 'slide.png'])).id;
});
const slide = await kit.note('A slide', [
  p({ type: 'picture', attrs: { id: picture, caption: 'Slide one' } }),
  p(t('Under it.')),
]);
await kit.open('A slide');
await settle(kit, 'Under it.');
const slideWas = kit.kept(slide);
await page.locator('.note-scroll .note .pic img').click({ button: 'right' });
await page.locator('[role="menu"][aria-label="Picture"] button', { hasText: 'Read with the helper' }).click();
check('the box names the picture', (await kit.line()) === 'Sent to Google: this picture', await kit.line());
ai.answer = () => ({ pieces: ['**Powers of Parliament**\n\n| List | Items |\n| --- | --- |\n| Union | 98 |'] });
await kit.button('Read the picture').click();
await kit.answered();
const [part] = last().body.contents[0].parts;
check(
  'the picture goes, and nothing else of the note',
  last().body.contents[0].parts.length === 1 &&
    part.inlineData.mimeType === 'image/png' &&
    !JSON.stringify(last().body).includes('Under it'),
);
check('reading it changes nothing in the note', kit.kept(slide) === slideWas);
await kit.button('Keep as the picture’s words'.replace('’', "'")).click();
await kit.box().waitFor({ state: 'detached' });
const kept = () => kit.one('SELECT words, fixedAt FROM files WHERE id = ?', picture);
check(
  'kept, they are the words of the picture',
  await until(() => kept().words.includes('Powers of Parliament') && kept().words.includes('Union')),
  kept().words,
);
check('and the note is as it was', kit.kept(slide) === slideWas);
// Words that were typed by hand are never written over.
await page.evaluate((id) => window.aven.call('savePictureWords', [id, 'My own words']), picture);
await page.locator('.note-scroll .note .pic img').click({ button: 'right' });
await page.locator('[role="menu"][aria-label="Picture"] button', { hasText: 'Read with the helper' }).click();
await kit.button('Read the picture').click();
await kit.answered();
check(
  'words that were typed are not replaced',
  (await kit.button("Keep as the picture's words").isDisabled()) && kept().words === 'My own words',
);
await kit.button('Insert below').click();
await kit.saved();
check(
  'the words can go in below the picture',
  kit
    .doc(slide)
    .map((n) => n.type)
    .join()
    .startsWith('paragraph,paragraph,table'),
  kit
    .doc(slide)
    .map((n) => n.type)
    .join(),
);
await page.keyboard.press('Control+z');
await kit.saved();
check('and one undo takes them out', kit.stored(slide).doc === JSON.parse(slideWas)[0].doc);

// ---- a photo goes without what the telephone wrote beside it ------------------------------------------
const SECRET = 'taken at a place nobody asked about';
const photo = await page.evaluate(async (secret) => {
  const c = new OffscreenCanvas(300, 200);
  const g = c.getContext('2d');
  g.fillStyle = '#336699';
  g.fillRect(0, 0, 300, 200);
  const jpeg = new Uint8Array(await (await c.convertToBlob({ type: 'image/jpeg' })).arrayBuffer());
  // An Exif part: turned by a quarter (6), and then words.
  const tiff = [77, 77, 0, 42, 0, 0, 0, 8, 0, 1, 1, 18, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0];
  const body = [...new TextEncoder().encode('Exif\0\0'), ...tiff, ...new TextEncoder().encode(secret)];
  const size = body.length + 2;
  const all = new Uint8Array([255, 216, 255, 225, size >> 8, size & 255, ...body, ...jpeg.subarray(2)]);
  return (await window.aven.ask('file.add', [all, 'photo.jpg'])).id;
}, SECRET);
const photoNote = await kit.note('A photo', [p({ type: 'picture', attrs: { id: photo } }), p(t('Beside it.'))]);
await kit.open('A photo');
const photoWas = kit.kept(photoNote);
await page.locator('.note-scroll .note .pic img').click({ button: 'right' });
await page.locator('[role="menu"][aria-label="Picture"] button', { hasText: 'Read with the helper' }).click();
await kit.button('Read the picture').click();
await kit.answered();
const sentPhoto = last().body.contents[0].parts[0].inlineData;
const drawn = await page.evaluate(async (data) => {
  const image = new Image();
  image.src = `data:image/jpeg;base64,${data}`;
  await image.decode();
  return `${image.naturalWidth} ${image.naturalHeight}`;
}, sentPhoto.data);
check(
  'what a telephone wrote beside a photo does not go; the photo does, turned as it is seen',
  sentPhoto.mimeType === 'image/jpeg' && !Buffer.from(sentPhoto.data, 'base64').includes(SECRET) && drawn === '200 300',
  drawn,
);
check('and nothing of its note changed', kit.kept(photoNote) === photoWas);
await kit.shut();

// ---- switched off, no trace -------------------------------------------------------------------------
await kit.open('Amending power');
await kit.settings();
await page.getByRole('switch', { name: 'Use the helper' }).click();
await page.keyboard.press('Escape');
await kit.choose('Second point');
await page.locator('.select-bar').waitFor();
await page.keyboard.press('Control+j');
await wait(300);
check(
  'switched off there is no button and no box',
  (await page.getByRole('button', { name: 'Ask about these words' }).count()) === 0 && (await kit.box().count()) === 0,
);
await kit.settings();
await page.getByRole('switch', { name: 'Use the helper' }).click();
await page.keyboard.press('Escape');

// ---- no internet ------------------------------------------------------------------------------------
await ai.close();
await kit.choose('Second point');
await kit.askWords();
await kit.button('Explain').click();
check(
  'with no way to Google it says so',
  await until(async () => (await kit.said()).includes('Google could not be reached')),
  await kit.said(),
);
await kit.shut();
await kit.open('A slide');
await kit.open('Amending power');
check(
  'and the rest of Aven does not notice',
  kit.stored(note).doc === before && (await page.locator('.trouble-bar').count()) === 0,
);
check('the key never came to the window', !(await page.content()).includes(kit.key));
await kit.end();
