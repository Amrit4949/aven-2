/* npm run test:app: the helper, in the real app, against a small server on this computer that stands for Google.
   What is sent is exactly what the box names; asking changes nothing; one undo takes an answer out again. */
import { bullets, hidden, p, settle, startHelper, t, until } from './helperKit.mjs';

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
await kit.ready({ read: false });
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

// ---- the first time: what Google may do with it stands before the jobs ---------------------------------
await kit.choose('Parliament the power');
await page.keyboard.press('Control+j');
await kit.box().waitFor();
check(
  'before the first press the box says what Google may do with what is sent',
  (await kit.box().innerText()).includes('people there may read it') &&
    (await kit.box().innerText()).includes('Not checked against the page itself'),
);
check(
  'and offers nothing that would send a word',
  (await kit.button('Explain').count()) === 0 &&
    (await kit.box().getByLabel('Your question').count()) === 0 &&
    (await kit.box().locator('.helper-sent').count()) === 0,
);
check(
  'the keys are not on the button that says it was read',
  (await page.evaluate(() => document.activeElement?.textContent)) === 'Read at Google',
);
const early = await page.evaluate(() => window.aven.ask('ai.ask', [{ id: 'early', job: 'explain', text: 'Words' }]));
check(
  'a question asked all the same is not sent',
  early.ok === false && early.why === 'unread' && ai.asked().length === 1,
  JSON.stringify(early),
);
await kit.button('I have read this').click();
await kit.button('Explain').waitFor();
check('once it was read the jobs are there', (await kit.button('I have read this').count()) === 0);
check(
  'and the keys are in the field',
  await until(() => page.evaluate(() => document.activeElement?.getAttribute('aria-label') === 'Your question')),
);
await kit.shut();
await kit.choose('Parliament the power');
await kit.askWords();
check('it is not asked again', (await kit.button('Explain').count()) === 1);
await kit.shut();

// ---- chosen words: asked, shown, put in below, taken out again --------------------------------------
await settle(kit, 'since 1951.');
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

// ---- asked again about other words, and left --------------------------------------------------------
/** Where two writings of a note part, for a check that fails. */
const differs = (a, b) => {
  const at = [...a].findIndex((c, i) => c !== b[i]);
  return `now …${a.slice(at - 200, at + 200)}… was …${b.slice(at - 200, at + 200)}…`;
};
const lit = () =>
  page
    .locator('.note-scroll .note .asked')
    .allTextContents()
    .then((all) => all.join(''));
await kit.choose('often');
await kit.askWords();
await kit.choose('Second point');
await page.keyboard.press('Control+j');
await wait(500);
check(
  'asked about other words, those are lit and named',
  (await lit()) === 'Second point' && (await kit.line()) === 'Sent to Google: the 2 chosen words',
  `${await lit()} | ${await kit.line()}`,
);
await kit.settings('Appearance');
await wait(300);
check('a dialog closes the box and the light goes', (await kit.box().count()) === 0 && (await lit()) === '');
await page.keyboard.press('Escape');
await kit.choose('often');
await kit.askWords();
await page.locator('.side-row', { hasText: /^Home/ }).first().click();
await wait(400);
await page.keyboard.press('Alt+ArrowLeft');
await wait(600);
check(
  'left and come back to, no words are lit and no box is open',
  (await kit.box().count()) === 0 && (await lit()) === '',
  await lit(),
);

// ---- parts of two lines, replaced by their own words -----------------------------------------------
await kit.open('Amending power');
await page.locator('.note-scroll .note').focus();
await page.evaluate(() => {
  const [first, second] = document.querySelectorAll('.note-scroll .note li p');
  getSelection().setBaseAndExtent(first.lastChild, 2, second.firstChild, 6);
});
await wait(300);
await kit.askWords();
ai.answer = (request) => ({ pieces: [ai.words(request)[0]] });
await kit.button('Correct').click();
await kit.answered();
await kit.button('Replace').click();
await kit.saved();
/** A note's words and looks, without the ids of its blocks: a block that was replaced has a new one. */
const bare = (doc) => doc.replace(/"bid":"[a-z0-9-]+",?/g, '');
check(
  'parts of two points replaced by their own words read as before',
  bare(kit.stored(note).doc) === bare(before),
  differs(bare(kit.stored(note).doc), bare(before)),
);
await page.keyboard.press('Control+z');
await kit.saved();
check('and one undo brings back exactly what was there', kit.stored(note).doc === before);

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
// ---- closed, then an arrow, then asked again ---------------------------------------------------------
// A chosen line at the very start of a note: the arrow gives the choice up, and the box asked at once after it is
// about the whole note. (Within a fifth of a second after the box gives the keys back, the editor itself puts such a
// choice back: its guard against a browser that jumps to the start of a note. So the test waits that long.)
const alone = await kit.note('A link alone', [
  {
    type: 'orderedList',
    content: [{ type: 'listItem', content: [p({ type: 'noteLink', attrs: { id: null, title: 'Federalism' } })] }],
  },
  p(t('After.')),
]);
await kit.open('A link alone');
await page.evaluate(() => {
  const note = document.querySelector('.note-scroll .note');
  note.focus();
  const line = note.querySelector('li p');
  getSelection().setBaseAndExtent(line, 0, line, line.childNodes.length);
});
await wait(300);
await page.keyboard.press('Control+j');
await kit.box().waitFor();
await kit.shut();
await wait(300);
await page.keyboard.press('ArrowLeft');
await page.keyboard.press('Control+j');
await kit.box().waitFor();
check(
  'closed, unchosen with an arrow and asked again, the box is about the whole note',
  (await kit.line()).includes('this whole note'),
  await kit.line(),
);
await kit.shut();
await wait(300);
await page.keyboard.type('x');
await kit.saved();
check(
  'and a letter typed then writes over nothing',
  JSON.stringify(kit.doc(alone)).includes('noteLink'),
  JSON.stringify(kit.doc(alone)).slice(0, 300),
);

await kit.end();
