/* npm run test:app: the helper, in the real app, against a small server on this computer that stands for Google.
   What is sent is exactly what the box names; asking changes nothing; one undo takes an answer out again; each
   trouble is said in plain words; and the keys stay where the person is while an answer grows. */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { bullets, hidden, p, startHelper, t, until } from './helperKit.mjs';
import { refusal } from '../fixtures/aiServer.mjs';

const kit = await startHelper({ env: { AVEN_AI_SILENCE: '4000' }, args: [] });
const { ai, check, wait } = kit;
let { page } = kit;
const last = () => ai.asked().at(-1);
const words = () => ai.words(last());

const HIDDEN = 'The hidden part says Kesavananda.';
const REMARK = 'A private remark';
const note = await kit.note('Amending power', [
  p(t('Article 368 gives Parliament the power to amend the Constitution.')),
  p(
    t('It was used '),
    t('often', { type: 'link', attrs: { href: 'https://example.org/secret-address' } }),
    t(' since 1951.'),
  ),
  bullets(
    [t('Term', { type: 'bold' }, { type: 'highlight', attrs: { color: 'yellow' } }), t(': its meaning')],
    'Second point',
  ),
  hidden('Which case set the limit?', p(t(HIDDEN))),
  p(t('संविधान का अनुच्छेद ३६८ संशोधन की शक्ति देता है।')),
  p(t('Words with a '), t('remark', { type: 'comment', attrs: { id: 'c1' } }), t(' on them.')),
]);
await page.evaluate(
  ([id, text]) => window.aven.call('saveComment', [id, { id: 'c1', quote: 'remark', text }]),
  [note, REMARK],
);
await kit.open('Amending power');

// ---- without a key there is no trace of it ---------------------------------------------------------
await kit.choose('Parliament the power');
await page.locator('.select-bar').waitFor();
check(
  'without a key there is no button over chosen words',
  (await page.getByRole('button', { name: 'Ask about these words' }).count()) === 0,
);
await page.getByRole('button', { name: 'Note options' }).click();
check(
  'nor a row in the menu of the note',
  (await page.locator('.note-menu button', { hasText: 'Ask about' }).count()) === 0,
);
await page.keyboard.press('Escape');
await page.keyboard.press('Control+j');
await wait(300);
check('and the key opens nothing', (await kit.box().count()) === 0);
await kit.settings('Shortcuts');
check('nor is it among the shortcuts', !(await kit.body().innerText()).includes('Ask the helper'));
await page.keyboard.press('Escape');

// ---- the key, the model and "Try it" ---------------------------------------------------------------
await kit.settings();
check(
  'Settings says there is no key yet',
  await until(async () => (await kit.body().innerText()).includes('No key yet')),
);
check('"Try it" is greyed until there is one', await page.getByRole('button', { name: 'Try it' }).isDisabled());
await page.keyboard.press('Escape');
check('nothing was asked of the server without a press', ai.requests.length === 0);
await kit.ready();
check(
  'the model comes from the list that was asked for, and only the list was asked',
  JSON.parse(kit.one("SELECT value FROM settings WHERE key = 'ai'").value).model === 'models/test-fast' &&
    ai.requests.length === 1,
  String(ai.requests.length),
);
check(
  'the list was asked with the key in its header',
  ai.requests[0].headers['x-goog-api-key'] === kit.key && !ai.requests[0].url.includes(kit.key),
);
await kit.settings();
ai.answer = () => ({ pieces: ['I can be reached.'] });
await page.getByRole('button', { name: 'Try it' }).click();
check(
  '"Try it" says that it works',
  await until(async () => (await kit.body().innerText()).includes('It works. test-fast answered: I can be reached.')),
);
check(
  'and sends only its own few words',
  JSON.stringify(words()) === JSON.stringify(['Say in a few words that you can be reached.']),
  JSON.stringify(words()),
);
await page.keyboard.press('Escape');

// ---- chosen words: asked, shown, put in below, taken out again --------------------------------------
/** The note as the editor writes it, so that it can be held against itself to the letter. */
const settled = async (words) => {
  await kit.caret(words);
  await page.keyboard.type(' ');
  await kit.saved();
  await page.keyboard.press('Control+z');
  await kit.saved();
};
await settled('since 1951.');
const before = kit.stored(note).doc;
const untouched = kit.kept(note);
await kit.choose('Parliament the power to amend');
await kit.askWords();
await kit.box().waitFor();
check(
  'the foot of the box names what goes',
  (await kit.line()) === 'Sent to Google: the 5 chosen words',
  await kit.line(),
);
check(
  'the chosen words stay lit',
  (await page.locator('.note-scroll .note .asked').textContent()) === 'Parliament the power to amend',
);
const asked = ai.asked().length;
await kit.shut();
await wait(900);
check(
  'opening and closing asks nothing and changes nothing',
  ai.asked().length === asked && kit.kept(note) === untouched,
);

await kit.choose('Parliament the power to amend');
await kit.askWords();
// The answer comes three bytes at a time, which cuts every Hindi letter in two.
const EXPLAIN = '## In plain words\n\n- ==**संशोधन**==: a change to the law\n- an example: the 1st Amendment, 1951';
ai.answer = () => ({ pieces: [EXPLAIN.slice(0, 20), EXPLAIN.slice(20)], bytes: 3 });
await kit.button('Explain').click();
await kit.answered();
check(
  'what is sent is exactly the chosen words',
  JSON.stringify(words()) === JSON.stringify(['Parliament the power to amend']),
  JSON.stringify(words()),
);
check('the instruction says what the reader is', last().body.systemInstruction.parts[0].text.includes('UPSC'));
const answer = kit.box().locator('.helper-answer');
check(
  'the answer is drawn as a note would draw it',
  (await answer.locator('h2, li mark').count()) === 2 && (await answer.innerText()).includes('संशोधन'),
);
check('there is no "Replace" for an explanation', (await kit.button('Replace').count()) === 0);
await wait(900);
check('an answer that is only shown changes nothing', kit.kept(note) === untouched);
await kit.button('Insert below').click();
await kit.box().waitFor({ state: 'detached' });
await kit.saved();
const types = () => kit.doc(note).map((n) => n.type);
check(
  'it goes in below the words',
  types().join().startsWith('paragraph,heading,bulletList,paragraph'),
  types().join(),
);
await page.keyboard.press('Control+z');
await kit.saved();
check('one undo takes it out, and brings back exactly what was there', kit.stored(note).doc === before);

// ---- the whole note: only what one reads goes ------------------------------------------------------
await kit.caret('since 1951.');
await page.keyboard.press('Control+j');
await kit.box().waitFor();
const whole = await kit.line();
check(
  'the whole note is named with its title, and what is left out',
  /^Sent to Google: this whole note, \d+ words, and its title, without its 1 hidden answer$/.test(whole),
  whole,
);
check(
  'the keys are in the field',
  (await page.evaluate(() => document.activeElement?.getAttribute('aria-label'))) === 'Your question',
);
await page.keyboard.type('Why does it matter?');
check('and the line names the question too', (await kit.line()).endsWith(', and your question'));
ai.answer = () => ({ pieces: ['Because **368** says so.'] });
await page.keyboard.press('Enter');
await kit.answered();
const [title, sent, question] = words();
check(
  'the title, the words and the question go, each as it is',
  words().length === 3 && title === 'Title of the note: Amending power' && question === 'Question: Why does it matter?',
  JSON.stringify([title, question]),
);
check(
  'the words are the note’s, as Markdown',
  sent.startsWith('Article 368 gives Parliament') &&
    sent.includes('- ==**Term**==: its meaning') &&
    sent.includes('Which case set the limit?'),
  sent,
);
const all = JSON.stringify(last().body);
check(
  'no hidden answer, comment or web address goes',
  !all.includes('Kesavananda') && !all.includes(REMARK) && !all.includes('example.org'),
  sent,
);
await kit.shut();

// ---- correct, replace, one undo --------------------------------------------------------------------
await kit.choose('gives Parliament the power');
await kit.askWords();
ai.answer = () => ({ pieces: ['gives Parliament the *full* power'] });
await kit.button('Correct').click();
await kit.answered();
await kit.button('Replace').click();
await kit.box().waitFor({ state: 'detached' });
await kit.saved();
check(
  'the answer takes the place of the words, and nothing else moves',
  kit
    .doc(note)[0]
    .content.map((n) => n.text)
    .join('') === 'Article 368 gives Parliament the full power to amend the Constitution.' &&
    kit.doc(note).length === JSON.parse(before).content.length,
  JSON.stringify(kit.doc(note)[0]),
);
await page.keyboard.press('Control+z');
await kit.saved();
check('one undo brings the words back', kit.stored(note).doc === before);

for (const [what, chosen] of [
  ['a comment', 'remark'],
  ['a link', 'often'],
]) {
  await kit.choose(chosen);
  await kit.askWords();
  await kit.button('Correct').click();
  await kit.answered();
  check(
    `where ${what} would be lost "Replace" is greyed and says why`,
    (await kit.button('Replace').isDisabled()) && (await kit.said()).includes('cannot carry'),
    await kit.said(),
  );
  await kit.shut();
}

// ---- words written while the box is open ------------------------------------------------------------
await kit.choose('often');
await kit.askWords();
await kit.caret('since 1951.');
await page.keyboard.type(' Much more.');
await wait(500);
check(
  'the words asked about are still the ones that were chosen',
  (await page.locator('.note-scroll .note .asked').textContent()) === 'often',
);
await kit.shut();
await page.keyboard.press('Control+z');
await kit.saved();

// ---- an answer with a table, a script and a picture address ----------------------------------------
await kit.choose('Second point');
await kit.askWords();
ai.answer = () => ({
  pieces: [
    '| Year | Amendment |\n| --- | --- |\n| 1951 | First |\n\n<script>window.ran = true</script>\n\n![seal](https://example.org/seal.png) <img src=x onerror="window.ran = true">',
  ],
});
await kit.button('Make points').click();
await kit.answered();
check(
  'the table is drawn, the tags are words',
  (await answer.locator('table').count()) === 1 &&
    (await answer.innerText()).includes('<script>window.ran = true</script>'),
);
await kit.button('Insert below').click();
await kit.saved();
const put = JSON.stringify(kit.doc(note));
check(
  'nothing of it became a picture, and nothing ran',
  !put.includes('"picture"') && put.includes('<script>') && !(await page.evaluate(() => window.ran)),
);
await page.keyboard.press('Control+z');
await kit.saved();
check('one undo takes all of it out', kit.stored(note).doc === before);

// ---- questions become hidden answers ----------------------------------------------------------------
await kit.caret('since 1951.');
await page.keyboard.press('Control+j');
const QUESTIONS = [
  {
    question: 'Which article gives the power to amend?',
    options: ['Article 356', 'Article 368', 'Article 370', 'Article 14'],
    right: 2,
    reason: 'The note says Article 368.',
  },
  {
    question: 'संशोधन की शक्ति किस अनुच्छेद में है?',
    options: ['३५२', '३५६', '३६०', '३६८'],
    right: 4,
    reason: 'नोट में ३६८ लिखा है।',
  },
];
ai.answer = () => ({ pieces: [JSON.stringify(QUESTIONS)], bytes: 5 });
await kit.button('Make questions').click();
await kit.button('Make').click();
await kit.answered();
check(
  'five Prelims questions are asked for as JSON of a shape',
  last().body.systemInstruction.parts[0].text.includes('Write 5 multiple-choice') &&
    Boolean(last().body.generationConfig.responseSchema),
);
check(
  'both are shown with their answers open',
  (await answer.locator('[data-type="details"]').count()) === 2 &&
    (await answer.innerText()).includes('(b) Article 368'),
);
await kit.button('Insert below').click();
await kit.saved();
const added = JSON.stringify(kit.doc(note).slice(JSON.parse(before).content.length - 1));
const letters = (s) => (s.normalize('NFC').match(/[\p{L}\p{M}\p{N}]/gu) ?? []).join('');
const missing = QUESTIONS.flatMap((q) => [q.question, q.reason, ...q.options]).filter((w) => {
  const got = letters(added);
  let at = 0;
  for (const c of got) if (c === letters(w)[at]) at += 1;
  return at !== letters(w).length;
});
check(
  'they stand in the note as hidden answers with no letter lost',
  (added.match(/"details"/g) ?? []).length === 2 && !missing.length,
  missing.join(' | '),
);
check(
  'at the end of the note, and closed answers stay closed',
  types().at(-1) !== 'details' || types().filter((x) => x === 'details').length === 3,
  types().join(),
);
await page.keyboard.press('Control+z');
await kit.saved();
check('one undo takes the questions out', kit.stored(note).doc === before);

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
await settled('Under it.');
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
