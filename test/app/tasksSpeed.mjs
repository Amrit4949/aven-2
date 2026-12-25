/* npm run test:app: the Tasks page with 2,000 made-up notes, 300 of them with to-dos: it opens in under 200 ms, the
   second time under 50, and reading changes nothing. */
import { spawnSync } from 'node:child_process';
import { clean, scratch, startApp } from './app.mjs';
import { ask } from './library.mjs';

let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};
let app, page, trouble;
const wait = (ms = 150) => page.waitForTimeout(ms);
const go = async (name) => {
  await page.locator('.side-row', { hasText: name }).first().click();
  await wait();
};

const many = scratch();
const made = spawnSync(process.execPath, ['node_modules/tsx/dist/cli.mjs', 'test/fixtures/many.mts', many], {
  encoding: 'utf8',
});
if (made.status !== 0) throw new Error(made.stderr);
({ app, page, trouble } = await startApp(many, { patience: 30_000 }));
await wait(1000);
const all = () =>
  JSON.stringify(
    ask(many, 'SELECT count(*) AS n, sum(rev) AS rev, sum(updatedAt) AS at, sum(length(doc)) AS size FROM notes'),
  );
const untouched = all();
/** From the press on "Tasks" until the to-dos of notes stand on the page, in ms, seen from inside the window. */
const opening = () =>
  page.evaluate(
    () =>
      new Promise((done) => {
        const row = [...document.querySelectorAll('.side-row')].find((r) => r.textContent.startsWith('Tasks'));
        const began = performance.now();
        row.click();
        const look = () =>
          document.querySelectorAll('.note-todos').length >= 200
            ? requestAnimationFrame(() => done(performance.now() - began))
            : setTimeout(look, 1);
        look();
      }),
  );
/** A limit is for the fastest of three goes: the machines of the checks stand still now and then. */
const first = Math.round(await opening());
const again = [];
for (let i = 0; i < 3; i += 1) {
  await go('Home');
  await wait(600);
  again.push(Math.round(await opening()));
}
process.stdout.write(`     the Tasks page: ${first} ms the first time, then ${again.join(', ')} ms\n`);
check('the page opens in under 200 ms', first < 200, `${first} ms`);
check('and the second time under 50', Math.min(...again) < 50, `${again.join()} ms`);
check('200 notes are listed at the most', (await page.locator('.note-todos').count()) === 200);
check(
  'and the page says how many notes more have some',
  (await page.locator('.todos-more').textContent()).includes('100 more notes have open to-dos'),
);
check('and reading them changed nothing', all() === untouched);
check('no error in the window', trouble.length === 0, trouble.join(' | ').slice(0, 600));
await app.close();
clean(many);
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
