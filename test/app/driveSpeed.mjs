/* npm run test:app: typing while 2,000 notes and 1,000 pictures are written into the Drive copy for the first time. No
   letter is later than 50 ms on the screen, and in the end the copy is the library. All of it is made up. */
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { clean, scratch, startApp, until } from './app.mjs';
import { compare, switchOn, waiting, written, wrongIn } from './driveKit.mjs';
import { holds, isSaving, tellHolds, timesOf, watchHolds } from './holds.mjs';
import { ask } from './library.mjs';

let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};
const dir = scratch();
const profile = path.join(dir, 'profile');
const drive = path.join(dir, 'My Drive');
mkdirSync(drive);
const many = spawnSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'test/fixtures/many.mts', profile, 'pictures', '60'], { encoding: 'utf8' }); // prettier-ignore
if (many.status !== 0) throw new Error(many.stderr);
switchOn(profile, drive);

const { app, page, trouble } = await startApp(profile);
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
const words = 'the finance commission is made every fifth year by the president ';
let typed = 0;
// Before the copy begins, 20 s after the start: what the typed note itself asks of the main process.
await watchHolds(app);
for (const letter of words.repeat(4)) {
  if (written(profile) > 0) break;
  await page.keyboard.press(letter === ' ' ? 'Space' : letter);
  await page.waitForTimeout(40);
  typed += 1;
}
if (typed % words.length) throw new Error('The copy began too early for this test');
const alone = await holds(app, 3);
await until(() => written(profile) > 0, 60_000);
await watchHolds(app);
const began = Date.now();
// The note being typed is changed all the time and waits for the end: the 2,000 others are what counts.
while (written(profile) < 2000 && Date.now() - began < 400_000)
  for (const letter of words) {
    await page.keyboard.press(letter === ' ' ? 'Space' : letter);
    await page.waitForTimeout(40);
    typed += 1;
  }
const seconds = Math.round((Date.now() - began) / 1000);
const all = await holds(app, 10_000);
const held = all.slice(0, 6);
const often = all.filter((h) => h.ms > 50).length;
// `holds.mjs` calls every write that does not wait for the disk so: here nearly all of them are the copy's.
const full = (await timesOf(app, 'COMMIT of words read')).filter((ms) => ms > 25);
await page.waitForTimeout(300);
const letters = (await page.evaluate(() => window.took)).map(Math.round).sort((a, b) => b - a);
check('2,000 notes are written while one types', written(profile) >= 2000, `${written(profile)}`);
process.stdout.write(
  `     ${typed} letters in ${seconds} s; the slowest ${letters.slice(0, 5).join(' ')} ms; ` +
    `the main process was held ${held[0]?.ms ?? 0} ms at most, ${often} times for more than 50\n`,
);
process.stdout.write('     typing alone, before the copy began:\n');
tellHolds(alone);
process.stdout.write('     while it was written:\n');
tellHolds(held);
check('no typed letter is later than 50 ms', letters.length > 0 && letters[0] <= 50, `${letters[0]} ms`);
/* The note that is typed in is saved meanwhile, and going through the search for that takes as long with no copy being
   written (16 to 31 ms on GitHub's Windows, whose clock counts this in steps of 16). Only that work is taken off: what
   else falls into the same hold counts. The safety copy of the day is made in this time too, and is looked through
   beside the app. */
const computing = Math.max(0, ...all.map((h) => h.without(isSaving)));
check('no step of it keeps the main process computing for more than 50 ms', computing <= 50, `${computing} ms`);
// Now and then SQLite puts its journal into the library, and that waits for the disk (`longJournal`).
check('writing down what was copied seldom waits for the disk', full.length <= 10, `${full.length} times: ${full.join(' ')} ms`); // prettier-ignore
check('the note that was typed in follows', await until(() => waiting(profile) === 0, 90_000), `${waiting(profile)} wait`); // prettier-ignore
// The journal was left to grow meanwhile. It goes into the library once nobody is at the computer.
const intoLibrary = () => timesOf(app, 'PRAGMA wal_checkpoint(PASSIVE)');
check('while one is at the computer the journal is left to grow', (await intoLibrary()).length === 0);
await app.evaluate(({ powerMonitor }) => {
  powerMonitor.getSystemIdleTime = () => 10;
});
check('and goes into the library when nobody is', await until(async () => (await intoLibrary()).length > 0, 10_000));
process.stdout.write(`     that took ${(await intoLibrary()).join(' ')} ms\n`);
await page.waitForTimeout(1000);
const text = ask(profile, "SELECT text FROM notes WHERE title = 'Typing'")[0].text;
check('and every letter typed is in it', text.split(words.trim()).length - 1 === typed / words.length);
const numbers = compare(profile, path.join(drive, 'Aven Library'));
check(`the copy is the library: ${numbers.live} notes, ${numbers.files} pictures`, wrongIn(numbers).length === 0, wrongIn(numbers).join('; ')); // prettier-ignore
check('no error in the window', trouble.length === 0, trouble.join(' | ').slice(0, 600));
await app.close();
clean(dir);
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
