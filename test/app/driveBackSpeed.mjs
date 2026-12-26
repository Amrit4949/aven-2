/* npm run test:app: typing while 2,000 notes and 1,000 pictures are brought back from a Drive copy into a new Aven, with
   the copy of the whole library. No letter is later than 50 ms on the screen, the window shows how far it is, and in the
   end everything is there. All of it is made up. */
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { clean, scratch, startApp, until } from './app.mjs';
import { compareBack, print, switchOn, wrongIn } from './driveKit.mjs';
import { holds, tellHolds, watchHolds } from './holds.mjs';
import { ask } from './library.mjs';

let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};
const dir = scratch();
const [one, two] = ['one', 'two'].map((name) => path.join(dir, name));
const drive = path.join(dir, 'My Drive');
mkdirSync(drive);
const many = spawnSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'test/fixtures/many.mts', one, 'pictures', '60'], { encoding: 'utf8' }); // prettier-ignore
if (many.status !== 0) throw new Error(many.stderr);
switchOn(one, drive, 'library', 'now');
const there = print(drive);

process.env.AVEN_DRIVES = dir;
const { app, page, trouble } = await startApp(two);
const dialog = page.locator('.dialog.bring');
const button = (name) => dialog.getByRole('button', { name, exact: true });
await button('Look into it').click();
await button('Bring back').waitFor({ timeout: 60_000 });
await watchHolds(app);
const began = Date.now();
await button('Bring back').click();
const share = async () => Number(await dialog.getByRole('progressbar').getAttribute('aria-valuenow'));
const came = () => ask(two, 'SELECT count(*) AS n FROM notes')[0].n;
check('it begins', await until(() => came() > 0, 30_000));
const line = 'The committee met again and put off its report once more. संविधान का भाग पाँच। ';
const id = await page.evaluate(
  (content) => window.aven.call('createNote', [{ title: 'Typing', doc: { type: 'doc', content } }]).then((n) => n.id),
  Array.from({ length: 150 }, () => ({ type: 'paragraph', content: [{ type: 'text', text: line.repeat(2) }] })),
);
const seen = [await share()];
await page.keyboard.press('Escape'); // it goes on without its dialog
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
      const from = performance.now();
      requestAnimationFrame(() => setTimeout(() => window.took.push(performance.now() - from), 0));
    },
    true,
  );
});
const words = 'the finance commission is made every fifth year by the president ';
const over = () => ask(two, "SELECT 1 FROM settings WHERE key = 'broughtBack'").length > 0;
let typed = 0;
const from = came();
while (!over() && Date.now() - began < 300_000)
  for (const letter of words) {
    await page.keyboard.press(letter === ' ' ? 'Space' : letter);
    await page.waitForTimeout(40);
    typed += 1;
  }
const seconds = Math.round((Date.now() - began) / 1000);
const all = await holds(app, 10_000);
const letters = (await page.evaluate(() => window.took)).map(Math.round).sort((a, b) => b - a);
process.stdout.write(
  `     ${typed} letters typed while ${came() - from - 0} notes came, all in ${seconds} s; the slowest ${letters.slice(0, 5).join(' ')} ms; ` +
    `the main process was held ${all[0]?.ms ?? 0} ms at most, ${all.filter((h) => h.ms > 50).length} times for more than 50\n`,
);
tellHolds(all.slice(0, 6));
check('enough was typed meanwhile', typed >= words.length && came() - from > 200, `${typed} letters, ${came() - from} notes`); // prettier-ignore
check('no typed letter is later than 50 ms', letters.length > 0 && letters[0] <= 50, `${letters[0]} ms`);
/* Of all holds those that are of bringing back. Two others fall into the same time, compute as long with nothing being
   brought back, and are told below: the note that is typed in is saved (`driveSpeed.mjs`), and the window reads its
   lists anew, ten questions in one go, which goes through all 2,000 notes. */
const lists = (w) => /^SELECT (count\(\*\) AS n|n\.id) FROM notes n WHERE n\.trashedAt IS NULL/.test(w);
const own = all.filter((h) => !h.work.some((w) => w.startsWith('DELETE FROM find') || lists(w)));
const computing = Math.max(0, ...own.map((h) => h.computing));
process.stdout.write('     those that computed longest:\n');
tellHolds([...all].sort((a, b) => b.computing - a.computing).slice(0, 5));
check('no step of it keeps the main process computing for more than 50 ms', computing <= 50, `${computing} ms`);
check('it showed how far it was', seen[0] >= 0 && seen[0] < 100, seen.join(' '));
check('the window says that it is done', await until(async () => (await page.locator('body').innerText()).includes('Your notes are back.'), 10_000)); // prettier-ignore
await page.waitForTimeout(2500);
const text = ask(two, 'SELECT text FROM notes WHERE id = ?', id)[0].text;
check('every letter typed is in the note', text.split(words.trim()).length - 1 === typed / words.length);
check('no error in the window', trouble.length === 0, trouble.join(' | ').slice(0, 600));
await app.close();
const numbers = compareBack(one, two, { history: true });
// The note that was typed in is the one too many.
numbers['notes too many'] -= 1;
check(`everything is there: ${numbers.notes} notes, ${numbers.files} pictures`, wrongIn(numbers).length === 0, wrongIn(numbers).join('; ')); // prettier-ignore
check('the folder was only read', print(drive) === there);
clean(dir);
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
