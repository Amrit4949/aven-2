/* npm run test:app: searching 2,000 made-up notes with 1,000 read pictures. An answer with its found words is there
   in under 60 ms, and a letter typed in the box is on the screen at once. Reading them changes nothing. */
import { spawnSync } from 'node:child_process';
import { clean, scratch, startApp } from './app.mjs';
import { ask } from './library.mjs';

let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};
const many = scratch();
const made = spawnSync(
  process.execPath,
  ['node_modules/tsx/dist/cli.mjs', 'test/fixtures/many.mts', many, 'pictures'],
  {
    encoding: 'utf8',
  },
);
if (made.status !== 0) throw new Error(made.stderr);
const { app, page, trouble } = await startApp(many, { patience: 30_000 });
await page.waitForTimeout(1000);
const all = () =>
  JSON.stringify(
    ask(many, 'SELECT count(*) AS n, sum(rev) AS rev, sum(updatedAt) AS at, sum(length(doc)) AS size FROM notes'),
  );
const untouched = all();

/* Words every note has, in English and Hindi, a short beginning, a phrase, the inside of a word, words that stand
   only in pictures, and words that only stand at the end of some notes. The list asks for 200, the box for 20. A limit is for the fastest of
   three goes: the machines of the checks stand still now and then. */
const sought = [
  'council',
  'संविधान',
  'co',
  '"ministers is"',
  'ouncil',
  'practise',
  'zzzz',
  'cartography',
  'मानचित्र',
  'artograph',
];
const pictured = ask(many, 'SELECT count(*) AS n FROM files WHERE readAt IS NOT NULL')[0].n;
check('the library holds 1,000 read pictures', pictured === 1000, String(pictured));
for (const limit of [200, 20]) {
  const took = [];
  for (const query of sought) {
    const times = await page.evaluate(
      async ([q, most]) => {
        const out = [];
        for (let i = 0; i < 3; i += 1) {
          const began = performance.now();
          const answer = await window.aven.call('list', [{ query: q }, 'updated', most]);
          out.push({ ms: performance.now() - began, total: answer.total, shown: answer.notes.filter((n) => n.found).length }); // prettier-ignore
        }
        return out;
      },
      [query, limit],
    );
    const [{ total, shown }] = times;
    const ms = Math.round(Math.min(...times.map((t) => t.ms)));
    took.push({ query, ms, total, shown });
  }
  process.stdout.write(
    `     ${limit} asked for: ${took.map((t) => `${t.query} ${t.total} in ${t.ms} ms`).join(', ')}\n`,
  );
  check(`an answer of ${limit} is there in under 60 ms`, took.every((t) => t.ms < 60), took.filter((t) => t.ms >= 60).map((t) => `${t.query} ${t.ms} ms`).join()); // prettier-ignore
  check(
    'and every note shown says why it was found',
    took.every((t) => t.shown === Math.min(t.total, limit)),
    took.map((t) => t.shown).join(),
  );
}

// Typing in the box: from the key to the frame that shows the letter.
await page.keyboard.press('Control+k');
await page.locator('.palette input').waitFor();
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
for (const letter of 'council of ministers') {
  await page.keyboard.press(letter === ' ' ? 'Space' : letter);
  await page.waitForTimeout(60);
}
await page.waitForTimeout(500);
const letters = (await page.evaluate(() => window.took)).map(Math.round);
const slowest = [...letters].sort((a, b) => b - a)[1];
process.stdout.write(`     a letter in the box: ${letters.join(' ')} ms\n`);
check('a letter typed in the box is on the screen in under 50 ms, but for one at the most', slowest < 50, `${slowest} ms`); // prettier-ignore
check('searching changed nothing', all() === untouched);
check('no error in the window', trouble.length === 0, trouble.join(' | ').slice(0, 600));
await app.close();
clean(many);
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
