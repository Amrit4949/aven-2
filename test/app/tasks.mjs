/* npm run test:app: Home and the Tasks page, on made-up notes, on the clock of India. Ticking a to-do changes that
   one tick and nothing else, in a note that is closed and in one that was just being typed in; reading changes
   nothing; a day is right at five past midnight without a restart. */
import { clean, scratch, startApp, until } from './app.mjs';
import { ask } from './library.mjs';

process.env.TZ = 'Asia/Kolkata';
const profile = scratch();
let { app, page, trouble } = await startApp(profile);
let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};
/** The clock of the window is India's: that of the machine where it stands there (GitHub's Windows machine is put
    there for the tests, as the owner's computer is), else as the browser is told. */
const offset = () => page.evaluate(() => new Date().getTimezoneOffset());
const inIndia = async () => {
  const own = await offset();
  if (process.env.GITHUB_ACTIONS && process.platform === 'win32')
    check('the window follows the clock of Windows, which stands in India', own === -330, String(own));
  if (own !== -330) {
    process.stdout.write(`     the window's own clock was ${own} minutes from London; it is told to be in India\n`);
    const session = await page.context().newCDPSession(page);
    await session.send('Emulation.setTimezoneOverride', { timezoneId: 'Asia/Kolkata' });
  }
  check('the clock of the window is that of India', (await offset()) === -330, String(await offset()));
};
await inIndia();

const sql = (query, ...values) => ask(profile, query, ...values);
const one = (query, ...values) => sql(query, ...values)[0];
const wait = (ms = 150) => page.waitForTimeout(ms);
const call = (name, ...args) => page.evaluate(([n, a]) => window.aven.call(n, a), [name, args]);
/** The day of this moment in India, `n` days on. */
const day = (n = 0) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(Date.now() + n * 86_400_000);
const side = (name) =>
  page.locator('.side-row', { has: page.locator('.side-label', { hasText: new RegExp(`^${name}$`) }) });
const go = async (name) => {
  await side(name).click();
  await wait();
};
const group = (name) => page.locator(`.task-group[aria-label="${name}"]`);
const rowsOf = (name) => group(name).locator('.task');
const textsOf = async (name) => (await rowsOf(name).locator('.task-text').allTextContents()).join(' | ');
const task = (text) => page.locator('.tasks-page .task', { hasText: text }).first();
const stored = (text) => one('SELECT * FROM tasks WHERE text = ?', text);
const waiting = async () =>
  (await side('Tasks')
    .locator('.side-count')
    .textContent({ timeout: 300 })
    .catch(() => '')) ?? '';

const t = (text) => ({ type: 'text', text });
const p = (...content) => ({ type: 'paragraph', content });
const todo = (text, checked = false) => ({ type: 'taskItem', attrs: { checked }, content: [p(t(text))] });
const list = (...items) => ({ type: 'taskList', content: items });
const make = (title, content) => call('createNote', { title, doc: { type: 'doc', content } }).then((n) => n.id);
const closed = await make('Polity plan', [
  p(t('Before the break.')),
  list(todo('Revise schedules', true), todo('Revise the writs')),
  {
    type: 'table',
    content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [list(todo('नक्शा बनाएँ'))] }] }],
  },
  {
    type: 'details',
    content: [
      { type: 'detailsSummary', content: [t('Answer')] },
      { type: 'detailsContent', content: [list(todo('Revise the writs'))] },
    ],
  },
]);
const busy = await make('Economy plan', [p(t('Money and banking')), list(todo('Read the monetary policy'))]);
const rows = () => sql('SELECT id, title, doc, rev, createdAt, updatedAt, trashedAt FROM notes ORDER BY id');
const versions = () => sql('SELECT noteId, at, hex(doc) AS doc FROM versions ORDER BY noteId, at');
const note = (id) => one('SELECT doc, rev, updatedAt, text FROM notes WHERE id = ?', id);

// ---- adding tasks, with a day typed with them -----------------------------------------------------
await go('Tasks');
const field = page.locator('.tasks-page input[aria-label="Add a task"]');
const chip = page.locator('.tasks-page .day-chip');
const add = async (text) => {
  await field.fill(text);
  await field.press('Enter');
  await until(async () => (await field.inputValue()) === '');
};
await field.fill('Revise polity tomorrow');
check('the day typed stands beside the field', (await chip.textContent()).startsWith('Tomorrow'));
await field.press('Enter');
check('it is kept as the day, without the word', await until(() => stored('Revise polity')?.dueOn === day(1)));
await field.fill('Study the Sun tomorrow');
await page.locator('.day-chip button').click();
check('with its × the day is gone', (await chip.count()) === 0);
await field.press('Enter');
check(
  'and the words stay as typed',
  await until(() => stored('Study the Sun tomorrow') && stored('Study the Sun tomorrow').dueOn === null),
);
await add('Money bill 110');
check('what only looks like a day stays', stored('Money bill 110')?.dueOn === null);
await add('Revise chapter 3/4');
check('chapters 3 and 4 are no day', stored('Revise chapter 3/4')?.dueOn === null);
await field.fill('Practice set 5');
await page.locator('.tasks-page [aria-label="Day"]').first().click();
await page.locator('.day-menu [role^="menuitem"]', { hasText: 'Today' }).click();
await field.press('Enter');
check('a day from the calendar', await until(() => stored('Practice set 5')?.dueOn === day(0)));
await add('Essay outline');
await add('Map work');
await call('addTask', 'Old work', day(-2));
await page.evaluate(() => window.aven.ask('library.state', []));
await go('Home');
await go('Tasks');

// ---- Hindi -----------------------------------------------------------------------------------------
const cdp = await page.context().newCDPSession(page);
const compose = async (word, steps) => {
  for (const step of steps)
    await cdp.send('Input.imeSetComposition', { text: step, selectionStart: step.length, selectionEnd: step.length });
  await cdp.send('Input.insertText', { text: word });
};
await field.focus();
await compose('राज्य सभा', ['र', 'रा', 'राज', 'राज्', 'राज्य', 'राज्य स', 'राज्य सभा']);
check('Hindi arrives whole in the field', (await field.inputValue()) === 'राज्य सभा', await field.inputValue());
await field.pressSequentially(' tomorrow');
await field.press('Enter');
check('and is kept whole, with its day', await until(() => stored('राज्य सभा')?.dueOn === day(1)));
await task('राज्य सभा').locator('.task-text').click();
const edit = page.locator('.task-edit');
await edit.press('End');
await edit.pressSequentially(' ');
await compose('का सत्र', ['क', 'का', 'का ', 'का स', 'का सत', 'का सत्', 'का सत्र']);
await edit.press('Enter');
check(
  'after Enter the focus is back on the words',
  await until(() => page.evaluate(() => document.activeElement?.className === 'task-text')),
);
check(
  'typed over in Hindi and kept by Enter',
  await until(() => Boolean(stored('राज्य सभा का सत्र'))),
  sql('SELECT text FROM tasks')
    .map((r) => r.text)
    .join(),
);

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
    return e.defaultPrevented || document.activeElement !== el;
  }, key);
const composing = (text) =>
  cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
await task('राज्य सभा का सत्र').locator('.task-text').click();
await composing('नीति');
const acted = [];
for (const key of ['Enter', 'Escape']) if (await imeKey(key)) acted.push(key);
check('no key acts while a sign is composed', !acted.length && (await edit.count()) === 1, acted.join());
await cdp.send('Input.insertText', { text: '' });
// Written in front of other Hindi letters: a halant and what follows it are one sign to the browser.
await edit.fill('संविधान');
await edit.press('Home');
await compose('राज्', ['र', 'रा', 'राज', 'राज्']);
await edit.press('Enter');
check(
  'Hindi written in front of Hindi loses no letter',
  await until(() => Boolean(stored('राज्संविधान'))),
  sql('SELECT text FROM tasks')
    .map((r) => r.text)
    .join(),
);
await field.focus();
await composing('अध्याय');
check('a word still being composed is not added by its keys', !(await imeKey('Enter')) && !stored('अध्याय'));
await cdp.send('Input.insertText', { text: 'अध्याय' });
await field.pressSequentially(' 12');
await field.press('Enter');
check('"अध्याय 12" stays as typed', await until(() => stored('अध्याय 12') && stored('अध्याय 12').dueOn === null));

// ---- words typed and not added yet ----------------------------------------------------------------------
await go('Home');
const onHome = page.locator('[aria-label="My tasks"] input[aria-label="Add a task"]');
await onHome.fill('Half a thought');
await side('Tasks').click(); // at once, before it was written
check(
  'words not added yet go along to the other page',
  (await field.inputValue()) === 'Half a thought',
  await field.inputValue(),
);
await field.fill('');

// ---- editing, deleting, ticking --------------------------------------------------------------------
await task('Essay outline').locator('.task-text').click();
await edit.fill('Essay outline, changed my mind');
await edit.press('Escape');
await wait(400);
check(
  'Escape does not keep what was typed over',
  Boolean(stored('Essay outline')) && !stored('Essay outline, changed my mind'),
);
await task('Essay outline').locator('.task-text').click();
await edit.fill('   ');
await edit.press('Enter');
await wait(400);
check('no words at all are not saved', Boolean(stored('Essay outline')));
await task('Essay outline').locator('.task-text').click();
await edit.fill('Essay outline on water');
await go('Home'); // leaving the page keeps what was typed
check('leaving the page keeps the words', await until(() => Boolean(stored('Essay outline on water'))));
await go('Tasks');
await task('Map work').locator('[aria-label="Options for this task"]').click();
await page.locator('.layer [role="menuitem"]', { hasText: 'Delete' }).click();
check('delete is a mark', await until(() => Boolean(stored('Map work')?.deletedAt)));
await page.locator('.toast-act').click();
check('and Undo brings it back whole', await until(() => stored('Map work')?.deletedAt === null));
await task('Money bill 110').getByRole('checkbox').click();
await until(() => Boolean(stored('Money bill 110').doneAt));
check('a ticked task stays where it is, struck through', (await textsOf('No day')).includes('Money bill 110'));
await page.keyboard.press('Control+z');
check('Ctrl+Z takes the tick back', await until(() => stored('Money bill 110').doneAt === null));
await task('Money bill 110').getByRole('checkbox').click();
await until(() => Boolean(stored('Money bill 110').doneAt));
await go('Home');
await go('Tasks');
check('when the page is opened again it is under Done, folded', !(await textsOf('No day')).includes('Money bill 110'));
await group('Done').locator('h2 button').click();
check('and Done lists it', (await textsOf('Done')).includes('Money bill 110'), await textsOf('Done'));

// ---- days, groups and the number -------------------------------------------------------------------
check(
  'late, today and coming stand in groups',
  (await textsOf('Late')) === 'Old work' && (await textsOf('Today')) === 'Practice set 5',
);
check('the number beside Tasks is late and today', (await waiting()) === '2', await waiting());

// ---- dragging ----------------------------------------------------------------------------------------
/** Takes a row in steps, as a hand does, to a point of another element. */
const drag = async (from, to, at) => {
  // Both ends in sight before the row is taken: a page scrolled away hides where it is to go.
  await page.evaluate(() => document.querySelector('.tasks-page')?.scrollTo(0, 0));
  const a = await from.boundingBox();
  await page.mouse.move(a.x + 40, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + 60, a.y + a.height / 2 + 12, { steps: 4 });
  const b = await to.boundingBox();
  await page.mouse.move(b.x + (at?.x ?? b.width / 2), b.y + (at?.y ?? b.height / 2), { steps: 8 });
  await page.mouse.up();
  await wait();
};
const order = () => textsOf('No day');
const before = await order();
await drag(task('Map work'), rowsOf('No day').first(), { x: 80, y: 4 });
check(
  'a drag orders the tasks without a day',
  await until(async () => (await order()).startsWith('Map work')),
  `${before} -> ${await order()}`,
);
await drag(task('Map work'), group('Today'));
check(
  'a drag onto Today sets the day',
  await until(() => stored('Map work').dueOn === day(0)),
  stored('Map work').dueOn,
);
check('and the number follows', await until(async () => (await waiting()) === '3'), await waiting());
await page.locator('.toast-act').click();
check('Undo takes the day away again', await until(() => stored('Map work').dueOn === null));

// ---- the to-dos of notes ------------------------------------------------------------------------------
const was = rows();
const old = versions();
await go('Home');
await go('Tasks');
await group('In your notes').locator('.note-todos').first().waitFor();
await go('Home');
await go('Tasks');
await wait(400);
check(
  'opening Home and Tasks changes no note',
  JSON.stringify(rows()) === JSON.stringify(was) && JSON.stringify(versions()) === JSON.stringify(old),
);
const inNote = (name) => group('In your notes').locator('.note-todos', { hasText: name });
const items = async (name) => (await inNote(name).locator('.task > span').allTextContents()).join(' | ');
check(
  'to-dos in tables and answers are listed, done ones not',
  (await items('Polity plan')) === 'Revise the writs | नक्शा बनाएँ | Revise the writs',
  await items('Polity plan'),
);
const docWas = note(closed);
await inNote('Polity plan').getByRole('checkbox', { name: 'नक्शा बनाएँ' }).click();
await until(() => note(closed).rev > docWas.rev);
const expected = JSON.parse(docWas.doc);
expected.content[2].content[0].content[0].content[0].content[0].attrs.checked = true;
check('a tick changes that tick and nothing else', note(closed).doc === JSON.stringify(expected), note(closed).doc);
check('as one change with its rev', note(closed).rev === docWas.rev + 1);
check(
  'and no other note',
  JSON.stringify(rows().filter((n) => n.id !== closed)) === JSON.stringify(was.filter((n) => n.id !== closed)),
);
check('it stays on the page, struck through', (await inNote('Polity plan').locator('.task.is-done').count()) === 1);
await page.keyboard.press('Control+z');
check('Ctrl+Z puts the note back letter for letter', await until(() => note(closed).doc === docWas.doc));
check('and the box is open again', (await inNote('Polity plan').locator('.task.is-done').count()) === 0);
await inNote('Polity plan').getByRole('checkbox', { name: 'Revise the writs' }).nth(1).click();
await until(() => note(closed).doc !== docWas.doc);
const second = JSON.parse(docWas.doc);
second.content[3].content[1].content[0].content[0].attrs.checked = true;
check('of two with the same words, the one pressed is ticked', note(closed).doc === JSON.stringify(second));
await inNote('Polity plan').getByRole('checkbox', { name: 'Revise the writs' }).nth(1).click();
check('and pressing again takes it back', await until(() => note(closed).doc === docWas.doc));

// ---- the other way round, and the note that was just typed in ------------------------------------------
await inNote('Economy plan').locator('.note-todos-name').click();
await page.locator('.note', { hasText: 'Money and banking' }).waitFor();
const caret = () =>
  page.evaluate(() => {
    const first = document.querySelector('.note p');
    const range = document.createRange();
    range.selectNodeContents(first);
    range.collapse(false);
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    first.closest('.note').focus();
  });
await caret();
await page.keyboard.type(' and the रिज़र्व ');
// The last word is still being composed when the other page is asked for.
const inNoteIme = await page.context().newCDPSession(page);
for (const step of ['ब', 'बै', 'बैं', 'बैंक'])
  await inNoteIme.send('Input.imeSetComposition', {
    text: step,
    selectionStart: step.length,
    selectionEnd: step.length,
  });
const typed = 'Money and banking and the रिज़र्व बैंक';
await side('Tasks').click(); // at once: what was typed may not be on disk yet
await inNote('Economy plan').getByRole('checkbox', { name: 'Read the monetary policy' }).click();
check(
  'the tick lands in the note that was just typed in',
  await until(() => note(busy).doc.includes('"checked":true')),
);
check('and no letter is lost', note(busy).text.startsWith(typed), note(busy).text);
const ticked = note(busy).doc;
await inNote('Economy plan').locator('.note-todos-name').click();
await page.locator('.note', { hasText: typed }).waitFor();
check('the note shows the tick', (await page.locator('.note li[data-checked="true"]').count()) === 1);
await page.locator('.note').focus();
await page.keyboard.press('Control+z');
const unticked = ticked.replace('"checked":true', '"checked":false');
check('one undo takes back the tick and nothing else', await until(() => note(busy).doc === unticked), note(busy).doc);
check('the typing is still there', note(busy).text.startsWith(typed));
await page.keyboard.press('Control+y');
check('and redo ticks it again', await until(() => note(busy).doc === ticked));
// Ticked in the note, it is gone from the page.
await go('Tasks');
await wait(400);
check('ticked in the note, it is not on the page', (await inNote('Economy plan').count()) === 0);

// ---- the note opened in the same moment as the tick --------------------------------------------------
const hasty = await make('Hasty plan', [p(t('Quick as it comes')), list(todo('Tick and go'))]);
await go('Home');
await go('Tasks');
await inNote('Hasty plan').waitFor();
// Both presses at once, before anything has answered.
await page.evaluate(() => {
  const card = [...document.querySelectorAll('.note-todos')].find((c) => c.textContent.includes('Hasty plan'));
  card.querySelector('.tick').click();
  card.querySelector('.note-todos-name').click();
});
await page.locator('.note', { hasText: 'Quick as it comes' }).waitFor();
check(
  'the note opened at once shows the tick',
  await until(async () => (await page.locator('.note li[data-checked="true"]').count()) === 1),
);
await page.locator('.note p').first().click();
await page.keyboard.press('End');
await page.keyboard.type(' and stays');
check('and takes what is typed', await until(() => note(hasty).text.startsWith('Quick as it comes and stays')));
check('with no second copy', !one("SELECT 1 FROM notes WHERE title LIKE '%(second copy)%'"));
check('and its tick', note(hasty).doc.includes('"checked":true'));
await go('Tasks');

// ---- a task made from words of a note ---------------------------------------------------------------
await inNote('Polity plan').locator('.note-todos-name').click();
await page.locator('.note', { hasText: 'Before the break' }).waitFor();
await wait(300);
const unchanged = note(closed);
await page.evaluate(() => {
  const first = document.querySelector('.note p');
  first.closest('.note').focus();
  getSelection().selectAllChildren(first);
});
await page.locator('.select-bar [aria-label="More for these words"]').click();
await page.locator('.layer [role="menuitem"]', { hasText: 'Make a task' }).click();
check(
  'the chosen words are a task that knows its note',
  await until(() => stored('Before the break.')?.noteId === closed),
);
check('and the note is as it was', note(closed).doc === unchanged.doc && note(closed).rev === unchanged.rev);
await go('Tasks');
await task('Before the break.').locator('[aria-label="Options for this task"]').click();
await page.locator('.layer [role="menuitem"]', { hasText: 'Open its note' }).click();
check(
  '"Open its note" goes to it',
  await until(
    async () =>
      (await page
        .locator('.note-title')
        .inputValue({ timeout: 200 })
        .catch(() => '')) === 'Polity plan',
  ),
);

// ---- Home: recent notes and its own parts ------------------------------------------------------------
await page.keyboard.press('Control+k');
await page.locator('.palette input').fill('Economy plan');
await page.locator('.palette-row', { hasText: 'Economy plan' }).first().click(); // once the search has answered
await page.locator('.note', { hasText: typed }).waitFor();
await wait(300);
const atRest = rows();
await go('Home');
const cards = () => page.locator('[aria-label="Recent notes"] .note-card b').allTextContents();
check(
  'the notes opened last come first',
  await until(async () => (await cards()).slice(0, 2).join() === 'Economy plan,Polity plan'),
  (await cards()).join(),
);
check('opening them changed nothing', JSON.stringify(rows()) === JSON.stringify(atRest));
await page.locator('[aria-label="Recent notes"] .note-card').first().click({ button: 'right' });
check(
  'a right press gives the menu of the list',
  (await page.locator('.layer [role="menuitem"]', { hasText: 'Move to trash' }).count()) === 1,
);
await page.keyboard.press('Escape');
const widgets = () =>
  page.locator('.widgets > section').evaluateAll((all) => all.map((s) => s.getAttribute('aria-label')).join(','));
check(
  'Home shows its parts, pinned notes hidden at first',
  (await widgets()) === 'Recent notes,My tasks,Quick note,Scratch pad',
  await widgets(),
);
const custom = page.locator('.dialog.customize');
await page.locator('.home-custom').click();
await custom.waitFor();
await custom.getByRole('switch', { name: 'Show Pinned notes' }).click();
await custom.getByRole('button', { name: 'Move Scratch pad up' }).click();
check(
  'Home follows at once',
  (await widgets()) === 'Recent notes,Pinned notes,My tasks,Scratch pad,Quick note',
  await widgets(),
);
await custom
  .locator('li[data-widget="quick"]')
  .dragTo(custom.locator('li[data-widget="recent"]'), { targetPosition: { x: 40, y: 3 } });
check(
  'a drag orders them too',
  await until(async () => (await widgets()).startsWith('Quick note,Recent notes')),
  await widgets(),
);
await page.keyboard.press('Escape');
await app.close();
({ app, page, trouble } = await startApp(profile));
await inIndia();
check(
  'and all this is kept over a restart',
  (await widgets()) === 'Quick note,Recent notes,Pinned notes,My tasks,Scratch pad',
  await widgets(),
);
await page.locator('.home-custom').click();
for (const name of ['Recent notes', 'Pinned notes', 'My tasks', 'Quick note', 'Scratch pad'])
  await page
    .locator('.dialog.customize')
    .getByRole('switch', { name: `Show ${name}` })
    .click();
await page.keyboard.press('Escape');
check(
  'with all hidden, Home says how to bring them back',
  (await page.locator('.home-empty').textContent()).includes('Customize'),
);
await page.locator('.home-custom').click();
const asAtFirst = page.locator('.dialog.customize').getByRole('button', { name: 'As it was at first' });
await asAtFirst.focus();
await page.keyboard.press('Enter');
check(
  'then "As it was at first" has nothing more to do and is greyed, and the keys stay in the dialog',
  (await until(() => asAtFirst.isDisabled())) &&
    (await page.evaluate(() => document.activeElement?.closest('.customize') !== null)),
);
await page.keyboard.press('Escape');
check('as it was at first', (await widgets()) === 'Recent notes,My tasks,Quick note,Scratch pad', await widgets());

// ---- five past midnight, without a restart -----------------------------------------------------------
/** Sets the clock of the window to this moment of India; the window looks at it every few seconds. */
const clock = (at) =>
  page.evaluate((to) => {
    window.realNow ??= Date.now.bind(Date);
    const by = to - window.realNow();
    Date.now = () => window.realNow() + by;
  }, Date.parse(at));
await call('addTask', 'Due on the last day', '2026-12-31');
await call('addTask', 'Due on the first day', '2027-01-01');
await clock('2026-12-31T23:59:00+05:30');
await go('Tasks');
await until(async () => (await textsOf('Today')).includes('Due on the last day'), 8000);
check(
  'before midnight it is due today',
  (await textsOf('Today')).includes('Due on the last day'),
  await textsOf('Today'),
);
await clock('2027-01-01T00:05:00+05:30');
check('and the window still runs on the clock of India', (await offset()) === -330);
check(
  'at five past midnight it is late',
  await until(async () => (await textsOf('Late')).includes('Due on the last day'), 8000),
  await textsOf('Late'),
);
check(
  'and the next day’s is due today',
  (await textsOf('Today')).includes('Due on the first day'),
  await textsOf('Today'),
);
const count = (await rowsOf('Late').count()) + (await rowsOf('Today').count());
check('the number beside Tasks follows', (await waiting()) === String(count), `${await waiting()} for ${count}`);
const early = page.locator('.tasks-page input[aria-label="Add a task"]');
await early.fill('Read early tomorrow');
await early.press('Enter');
check(
  '"tomorrow" typed early in the morning is the next day here',
  await until(() => stored('Read early')?.dueOn === '2027-01-02'),
  stored('Read early')?.dueOn,
);

check('no error in the window', trouble.length === 0, trouble.join(' | ').slice(0, 600));
await app.close();
clean(profile);

process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
