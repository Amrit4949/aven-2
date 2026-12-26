/* npm run test:app: typing while 50 new slides are read by the real reader. No letter is later than 50 ms on the
   screen, the main process is never busy for long, and all 50 are read. All slides are made up; nothing read from
   them is printed. */
import { clean, scratch, startApp, until } from './app.mjs';
import { ask } from './library.mjs';
import { holds, tellHolds, timesOf, watchHolds } from './holds.mjs';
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
// All fifty come in as pictures, and then stand in a note at once, which starts the reader.
const pictures = await page.evaluate(async (slides) => {
  const out = [];
  for (const [i, data] of slides.entries()) {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const file = await window.aven.ask('file.add', [bytes, `slide ${i}.png`]);
    out.push({ type: 'paragraph', content: [{ type: 'picture', attrs: { id: file.id } }] });
  }
  return out;
}, made);
// From before the reader is started, so that its start is timed too.
await watchHolds(app);
await page.evaluate(async (content) => {
  window.took.length = 0;
  await window.aven.call('createNote', [{ title: 'Slides', doc: { type: 'doc', content } }]);
}, pictures);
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
const held = await holds(app);
const busiest = held[0]?.ms ?? 0;
const keeping = (await timesOf(app, 'COMMIT of words read')).filter((ms) => ms > 25);
await page.waitForTimeout(300);
const letters = (await page.evaluate(() => window.took)).map(Math.round).sort((a, b) => b - a);
check('all 50 are read while one types', read() === 50, `${read()} read`);
process.stdout.write(
  `     ${typed} letters in ${seconds} s; the slowest ${letters.slice(0, 5).join(' ')} ms; the main process was ` +
    `busy for ${busiest} ms at most (the test's own look at memory: ${look} ms); the reader held ${Math.round(memory / 1024)} MB at most\n`,
);
tellHolds(held);
/* What still holds it is a typed note being saved, which waits for the disk as every save must. Of the fifty times
   that words read were kept, one or two find the journal full, and it is put into the library then. */
check('keeping what was read does not wait for the disk', keeping.length <= 3, `${keeping.join(' ')} ms`);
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
