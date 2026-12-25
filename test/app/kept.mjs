/* npm run test:app: the note that the window keeps while Home or Tasks is shown (`held.ts`). Whatever is ticked, typed
   or still on its way meanwhile, the newest words stay the newest: no tick, no letter and no picture is lost, nothing
   makes a second copy, and Ctrl+Z in the note takes back one step and never more. */
import { startApp } from './app.mjs';
import { start, until } from './pasteKit.mjs';

const kit = await start();
const { check, wait } = kit;
const page = () => kit.page;
const t = (text) => ({ type: 'text', text });
const p = (...content) => ({ type: 'paragraph', content });
const todo = (text, checked = false) => ({ type: 'taskItem', attrs: { checked }, content: [p(t(text))] });
const list = (...items) => ({ type: 'taskList', content: items });

const side = (name) =>
  page().locator('.side-row', { has: page().locator('.side-label', { hasText: new RegExp(`^${name}$`) }) });
const go = async (name) => {
  await side(name).click();
  await page()
    .locator(name === 'Tasks' ? '.tasks-page' : '.widgets')
    .waitFor();
};
const card = (title) => page().locator('.note-todos', { hasText: title });
const tick = (title, words) => card(title).getByRole('checkbox', { name: words, exact: true }).click();
const back = async (title) => {
  await card(title).locator('.note-todos-name').click();
  await until(async () => (await kit.title()) === title);
  await wait(200);
};
const row = (id) => kit.one('SELECT doc, text, rev FROM notes WHERE id = ?', id);
/** The to-dos of the stored note: its words, and whether they are ticked. */
const boxes = (id) => {
  const out = [];
  const visit = (n) => {
    if (n.type === 'taskItem') out.push(`${n.attrs.checked ? 'x' : 'o'} ${n.content[0].content?.[0].text ?? ''}`);
    (n.content ?? []).forEach(visit);
  };
  kit.doc(id).forEach(visit);
  return out.join(', ');
};
const inEditor = () => page().evaluate(() => document.querySelector('.note').editor.getText());
const atEndOf = async (words) => {
  await page().locator('.note p', { hasText: words }).first().click();
  await page().keyboard.press('End');
};
const copies = () => kit.one("SELECT count(*) AS n FROM notes WHERE title LIKE '%(second copy)%'").n;
const restart = async () => {
  await kit.app.close();
  Object.assign(kit, await startApp(kit.profile));
};
/** Makes the library answer these calls late, as on a disk that stands still for a moment. */
const slow = (names, ms) =>
  kit.app.evaluate(
    ({ ipcMain }, [slowNames, late]) => {
      const all = ipcMain._invokeHandlers;
      global.plain ??= new Map(all);
      for (const channel of ['library', 'app', 'take']) {
        const plain = global.plain.get(channel);
        all.set(channel, async (event, ...args) => {
          if (slowNames.includes(channel) || slowNames.includes(args[0])) await new Promise((r) => setTimeout(r, late));
          return plain(event, ...args);
        });
      }
    },
    [names, ms],
  );

// ---- nothing typed, ticked on Tasks, typed after, started again ---------------------------------------
const plan = await kit.make('Polity plan', [
  p(t('Before the break')),
  list(todo('Read part III'), todo('Read part IV')),
]);
await kit.open('Polity plan');
const asMade = row(plan).doc;
await go('Tasks');
await tick('Polity plan', 'Read part III');
await until(() => boxes(plan) === 'x Read part III, o Read part IV');
check('nothing typed: the tick changes that one and nothing else', row(plan).doc === asMade.replace('false', 'true'));
await back('Polity plan');
const ticked = row(plan);
await page().locator('.note').focus();
for (let i = 0; i < 3; i += 1) await page().keyboard.press('Control+z');
await wait(700);
check('Ctrl+Z in the note then changes nothing', row(plan).doc === ticked.doc && row(plan).rev === ticked.rev);
await atEndOf('Before the break');
await page().keyboard.type(' and after');
await go('Home');
await restart();
check(
  'after a restart the tick and every letter are there',
  row(plan).text.startsWith('Before the break and after\n') && boxes(plan) === 'x Read part III, o Read part IV',
  JSON.stringify([row(plan).text, boxes(plan)]),
);

// ---- the same from "My tasks" on Home, with a task made in the note -------------------------------------
const home = await kit.make('Economy plan', [p(t('Money and banking')), list(todo('Read the budget'))]);
await page().evaluate(async (id) => {
  const day = new Intl.DateTimeFormat('en-CA').format(Date.now());
  await window.aven.call('addTask', ['Ask about banking', day, id]);
}, home);
await kit.open('Economy plan');
const still = row(home);
await go('Home');
await page().locator('[aria-label="My tasks"]').getByRole('checkbox', { name: 'Ask about banking' }).click();
await until(() => kit.one('SELECT doneAt FROM tasks').doneAt !== null);
check('a task ticked on Home changes nothing in its note', JSON.stringify(row(home)) === JSON.stringify(still));
await page().locator('.note-card', { hasText: 'Economy plan' }).first().click();
await until(async () => (await kit.title()) === 'Economy plan');
await atEndOf('Money and banking');
await page().keyboard.type(' in India');
await go('Tasks');
await tick('Economy plan', 'Read the budget');
await until(() => boxes(home) === 'x Read the budget');
await go('Home');
await page().locator('.note-card', { hasText: 'Economy plan' }).first().click();
await until(async () => (await kit.title()) === 'Economy plan');
await atEndOf('Money and banking in India');
await page().keyboard.type(' today');
await restart();
check(
  'typed, ticked, typed: all of it is there after a restart',
  row(home).text.startsWith('Money and banking in India today\n') && boxes(home) === 'x Read the budget',
  JSON.stringify([row(home).text, boxes(home)]),
);

// ---- the other way round: ticked in the note while one types in it ----------------------------------------
await kit.open('Economy plan');
const box = page().locator('.note li', { hasText: 'Read the budget' }).locator('input[type="checkbox"]');
await atEndOf('Money and banking');
await page().keyboard.type(' and');
await box.click(); // at once, before the letters are on disk
await go('Tasks');
check(
  'opened again in the note, it is on the page',
  await until(async () => (await card('Economy plan').count()) === 1),
);
await back('Economy plan');
await atEndOf('Money and banking');
await page().keyboard.type(' trade');
await box.click();
await page().locator('.note p', { hasText: 'Money and banking' }).click();
await page().keyboard.press('End');
await page().keyboard.type(' too');
await go('Tasks');
await card('Polity plan').waitFor();
await wait(300);
check('ticked in the note, it is not on the page', (await card('Economy plan').count()) === 0);
check(
  'and what was typed before and after it is stored',
  row(home).text.startsWith('Money and banking in India today and trade too\n') && boxes(home) === 'x Read the budget',
  JSON.stringify([row(home).text, boxes(home)]),
);

// ---- the words of the to-do typed and at once ticked: two steps ------------------------------------------
const quick = await kit.make('Quick plan', [p(t('Quick')), list(todo('Read'))]);
await kit.open('Quick plan');
await atEndOf('Read');
await page().keyboard.type(' on');
await page().evaluate(() => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  return (async () => {
    [...document.querySelectorAll('.side-row')].find((r) => r.textContent.startsWith('Tasks')).click();
    for (;;) {
      const box = [...document.querySelectorAll('.note-todos')].find((c) => c.textContent.includes('Read on'));
      if (box) return box.querySelector('.tick').click();
      await wait(5);
    }
  })();
});
await until(() => boxes(quick) === 'x Read on');
await back('Quick plan').catch(() => undefined);
if ((await page().locator('.note').count()) === 0) await kit.open('Quick plan');
await page().locator('.note').focus();
await page().keyboard.press('Control+z');
await wait(700);
check('one Ctrl+Z takes back the tick, not the words typed just before', boxes(quick) === 'o Read on', boxes(quick));

// ---- a picture still being written when Home opens ---------------------------------------------------
await kit.copyNoise(300, 200);
for (const typed of [false, true]) {
  const name = typed ? 'Picture, typed' : 'Picture, not typed';
  const id = await kit.make(name, [p(t('one two')), p(t('last')), list(todo(`Draw ${name}`))]);
  await kit.open(name);
  await atEndOf('one two');
  if (typed) await page().keyboard.type(' three');
  await slow(['take', 'file.add'], 1500);
  await kit.paste();
  await wait(100);
  await go('Home');
  await go('Tasks');
  await tick(name, `Draw ${name}`);
  await until(() => boxes(id).startsWith('x'));
  await until(() => row(id).doc.includes('"picture"'), 6000);
  await slow([], 0);
  await wait(600);
  const first = JSON.stringify(kit.doc(id)[0]);
  check(`${name}: the picture stands where it was pasted, and the tick is there`, first.includes('"picture"') && boxes(id).startsWith('x'), JSON.stringify(kit.doc(id))); // prettier-ignore
  await go('Home');
  await kit.open(name);
  await atEndOf('last');
  await page().keyboard.type(' words');
  await kit.saved();
  check(
    `${name}: and typing after it keeps both`,
    row(id).text.includes('last words') && boxes(id).startsWith('x') && row(id).doc.includes('"picture"'),
    JSON.stringify(kit.doc(id)),
  );
}

// ---- two pictures on their way, and the note opened again between them ------------------------------------
const two = await kit.make('Two pictures', [p(t('one two')), p(t('last')), list(todo('Draw both'))]);
await kit.open('Two pictures');
await slow(['take', 'file.add'], 2500);
await atEndOf('one two');
await kit.paste();
await go('Home');
await kit.open('Two pictures');
await slow(['take', 'file.add'], 3000);
await atEndOf('last');
await page().keyboard.type(' words');
await kit.paste();
await go('Home');
await until(() => kit.doc(two).filter((b) => JSON.stringify(b).includes('"picture"')).length === 2, 9000);
await slow([], 0);
await go('Tasks');
await tick('Two pictures', 'Draw both');
await until(() => boxes(two) === 'x Draw both');
await wait(600);
check(
  'both pictures, the words and the tick are there, with no second copy',
  row(two).doc.split('"picture"').length === 3 &&
    row(two).text.includes('last words') &&
    boxes(two) === 'x Draw both' &&
    copies() === 0,
  JSON.stringify([kit.doc(two), copies()]),
);

// ---- a tick that cannot be written -----------------------------------------------------------------------
const stuck = await kit.make('Stuck plan', [p(t('Cannot be written')), list(todo('Try 🙂 it'))]);
await go('Home');
await go('Tasks');
await card('Stuck plan').waitFor();
const unstuck = row(stuck);
await kit.app.evaluate(({ ipcMain }) => {
  const all = ipcMain._invokeHandlers;
  const plain = global.plain.get('library');
  all.set('library', async (event, name, args) => {
    if (name === 'tickTodo') throw new Error('[full] database or disk is full');
    return plain(event, name, args);
  });
});
await tick('Stuck plan', 'Try 🙂 it');
check('a tick that cannot be written says so', await until(() => page().locator('.trouble-bar').isVisible()));
check('its box is open again', (await card('Stuck plan').locator('.is-done').count()) === 0);
check('and the note is as it was', JSON.stringify(row(stuck)) === JSON.stringify(unstuck));
await slow([], 0);
await tick('Stuck plan', 'Try 🙂 it');
check('pressed again later, it is ticked', await until(() => boxes(stuck) === 'x Try 🙂 it'));
kit.trouble.length = 0; // that error was made on purpose

// ---- a slow library: the note is opened and typed in while the tick is on its way ------------------------
for (const calls of [['tickTodo'], ['readNote'], ['readNote', 'tickTodo', 'saveNote']]) {
  const name = `Slow ${calls.join(' ')}`;
  const id = await kit.make(name, [p(t('Quick as it comes')), list(todo(`Go ${name}`), todo(`Stay ${name}`))]);
  await go('Home');
  await go('Tasks');
  await card(name).waitFor();
  await slow(calls, 600);
  await page().evaluate((title) => {
    const box = [...document.querySelectorAll('.note-todos')].find((c) => c.textContent.includes(title));
    box.querySelector('.tick').click();
    box.querySelector('.note-todos-name').click();
  }, name);
  await until(async () => (await inEditor().catch(() => '')).startsWith('Quick as it comes'));
  await atEndOf('Quick as it comes');
  await page().keyboard.type(' and stays, every letter of it', { delay: 40 });
  await wait(2500);
  await slow([], 0);
  await kit.saved();
  check(
    `${name}: the tick and every letter are there, with no second copy`,
    row(id).text.startsWith('Quick as it comes and stays, every letter of it\n') &&
      boxes(id) === `x Go ${name}, o Stay ${name}` &&
      copies() === 0,
    JSON.stringify([row(id).text, boxes(id), copies()]),
  );
}

// ---- a large note is kept, and one types a task ----------------------------------------------------------
const cell = (text) => ({ type: 'tableCell', content: [p(t(text))] });
const sentence =
  'The governor acts on the advice of the council of ministers, save in a few matters (Article 163). राज्यपाल सामान्यतः मंत्रिपरिषद की सलाह पर कार्य करता है।';
const table = (i) => ({
  type: 'table',
  content: [0, 1, 2, 3].map((r) => ({
    type: 'tableRow',
    content: [0, 1, 2].map((c) => cell(`${i}.${r}.${c} Article ${r}`)),
  })),
});
const large = Array.from({ length: 300 }, (_, i) => (i % 8 === 3 && i < 296 ? table(i) : p(t(`${i} ${sentence}`))));
large.push(list(todo('Read the large note')));
const big = await kit.make('A large note', large);
const kb = Math.round(row(big).doc.length / 1000);
const tables = large.filter((b) => b.type === 'table').length;
/** How long each letter takes until it is on the screen, in "Add a task" of this page. */
const letters = async (where) => {
  await go(where);
  const field = page().locator('input[aria-label="Add a task"]');
  await field.focus();
  await page().evaluate(() => {
    window.took = [];
    const el = document.activeElement;
    el.addEventListener('keydown', () => {
      const t0 = performance.now();
      requestAnimationFrame(() => setTimeout(() => window.took.push(performance.now() - t0), 0));
    });
  });
  for (const letter of 'revise the governor') {
    await page().keyboard.type(letter);
    // Longer than the pause after which the words are kept, now and then.
    await wait(letter === ' ' ? 600 : 60);
  }
  await wait(200);
  const took = await page().evaluate(() => window.took.map(Math.round));
  await field.fill('');
  await wait(600);
  return took;
};
const worst = {};
for (const kept of [false, true]) {
  if (kept) {
    await kit.open('A large note');
    await atEndOf('0 The governor');
    await page().keyboard.type(' typed');
  } else await restart();
  for (const where of ['Tasks', 'Home']) worst[`${where}${kept ? ', kept' : ''}`] = await letters(where);
}
process.stdout.write(
  `     ${kb} KB, ${large.length} blocks, ${tables} tables; ms for each letter: ${JSON.stringify(worst)}\n`,
);
await go('Tasks');
const began = Date.now();
await tick('A large note', 'Read the large note');
await until(() => boxes(big).startsWith('x'));
process.stdout.write(`     a tick in it was stored after ${Date.now() - began} ms\n`);
check('the note is as large as the largest', kb >= 108 && tables === 37, `${kb} KB, ${tables} tables`);
check(
  'a letter in "Add a task" is on the screen within 50 ms while it is kept',
  [...worst['Tasks, kept'], ...worst['Home, kept']].sort((a, b) => a - b).at(-2) < 50,
  JSON.stringify(worst),
);
// ---- pressed twice at once ----------------------------------------------------------------------------------
await card('A large note').getByRole('checkbox').click();
await until(() => boxes(big).startsWith('o'));
await page().evaluate(() => {
  const box = [...document.querySelectorAll('.note-todos')].find((c) => c.textContent.includes('A large note'));
  box.querySelector('.tick').click();
  setTimeout(() => box.querySelector('.tick').click(), 30);
});
await wait(1200);
check('two quick presses: ticked and open again', boxes(big).startsWith('o'), boxes(big));
await page().keyboard.press('Control+z');
check('one Ctrl+Z on the page takes back the second press only', await until(() => boxes(big).startsWith('x')));
await page().keyboard.press('Control+z');
check('and one more the first', await until(() => boxes(big).startsWith('o')));
check('the words typed in it are still there', row(big).text.includes(' typed'));

check('no note was made twice', copies() === 0);
await kit.end();
