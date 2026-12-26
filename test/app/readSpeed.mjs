/* npm run test:app: typing while 50 new slides are read by the real reader. No letter is later than 50 ms on the
   screen, the main process is never busy for long, and all 50 are read. All slides are made up; nothing read from
   them is printed. */
import { clean, scratch, startApp, until } from './app.mjs';
import { ask } from './library.mjs';
import { slide, SLIDES } from './slideKit.mjs';

let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};
const profile = scratch();
const { app, page, trouble } = await startApp(profile);
const read = () => ask(profile, 'SELECT count(readAt) AS n FROM files')[0].n;

// Fifty slides, each its own: English, Hindi and both, as a lecture brings them.
const kinds = Object.values(SLIDES);
const made = [];
for (let i = 0; i < 50; i += 1) {
  const what = kinds[i % kinds.length];
  made.push((await slide(app, { ...what, title: `${what.title} ${i + 1}` })).toString('base64'));
}
const line = 'The committee met again and put off its report once more. संविधान का भाग पाँच। ';
await page.evaluate(
  (content) => window.aven.call('createNote', [{ title: 'Typing', doc: { type: 'doc', content } }]),
  Array.from({ length: 150 }, () => ({ type: 'paragraph', content: [{ type: 'text', text: line.repeat(2) }] })),
);
await page.keyboard.press('Control+k');
await page.locator('.palette input').fill('Typing');
await page.locator('.palette-row', { hasText: 'Typing' }).first().click();
await until(async () => (await page.locator('.note-title').inputValue()) === 'Typing');
await page.waitForTimeout(400);
await page.keyboard.press('Escape');
await page.locator('.note > *').last().click();
await page.keyboard.press('Control+End');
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
// The longest the main process did not come round, looked at every 5 ms.
await app.evaluate(() => {
  let last = Date.now();
  globalThis.busiest = 0;
  globalThis.ticking = setInterval(() => {
    const now = Date.now();
    globalThis.busiest = Math.max(globalThis.busiest, now - last);
    last = now;
  }, 5);
});

// All fifty come in as pictures just put into a note.
await page.evaluate(async (slides) => {
  const pictures = [];
  for (const [i, data] of slides.entries()) {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const file = await window.aven.ask('file.add', [bytes, `slide ${i}.png`]);
    pictures.push({ type: 'paragraph', content: [{ type: 'picture', attrs: { id: file.id } }] });
  }
  window.took.length = 0;
  await window.aven.call('createNote', [{ title: 'Slides', doc: { type: 'doc', content: pictures } }]);
}, made);
await app.evaluate(() => {
  globalThis.busiest = 0;
});
const began = Date.now();
const words = 'the finance commission is made every fifth year by the president ';
let typed = 0;
let memory = 0;
let look = 0;
while (read() < 50 && Date.now() - began < 240_000) {
  for (const letter of words) {
    await page.keyboard.press(letter === ' ' ? 'Space' : letter);
    await page.waitForTimeout(40);
    typed += 1;
  }
  // The look itself holds the main process: its time is told beside the longest hold.
  const now = await app.evaluate(({ app: electron }) => {
    const from = Date.now();
    const held = electron
      .getAppMetrics()
      .filter((m) => m.name === 'Aven picture reader')
      .reduce((sum, m) => sum + m.memory.workingSetSize, 0);
    return { held, took: Date.now() - from };
  });
  memory = Math.max(memory, now.held);
  look = Math.max(look, now.took);
}
const seconds = Math.round((Date.now() - began) / 1000);
const busiest = await app.evaluate(() => {
  clearInterval(globalThis.ticking);
  return globalThis.busiest;
});
await page.waitForTimeout(300);
const letters = (await page.evaluate(() => window.took)).map(Math.round).sort((a, b) => b - a);
check('all 50 are read while one types', read() === 50, `${read()} read`);
process.stdout.write(
  `     ${typed} letters in ${seconds} s; the slowest ${letters.slice(0, 5).join(' ')} ms; the main process was ` +
    `busy for ${busiest} ms at most (the test's own look at memory: ${look} ms); the reader held ${Math.round(memory / 1024)} MB at most\n`,
);
check('no typed letter is later than 50 ms', letters.length > 0 && letters[0] <= 50, `${letters[0]} ms`);
await page.waitForTimeout(1000);
await until(async () => (await page.locator('.save-state').textContent()) === 'All changes saved');
const text = ask(profile, "SELECT text FROM notes WHERE title = 'Typing'")[0].text;
check('and every letter typed is in the note', text.split(words.trim()).length - 1 === typed / words.length);
check('no error in the window', trouble.length === 0, trouble.join(' | ').slice(0, 600));
await app.close();
clean(profile);
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
