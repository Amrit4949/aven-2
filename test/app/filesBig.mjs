/* npm run test:app: a large file of exported notes, made here as it runs and never kept. The window goes on drawing
   and says how far it has got; the main process is never held long; memory stays small; "Stop" keeps what came
   before it, and the same file again brings only the rest. AVEN_BIG_MB says how large: 1024 measures a gigabyte.
   All of it is made up. */
import { randomBytes } from 'node:crypto';
import { closeSync, openSync, statSync, writeSync } from 'node:fs';
import path from 'node:path';
import { md5, noteXml, png, resource } from '../fixtures/incoming.mjs';
import { clean, scratch, startApp, until } from './app.mjs';
import { holds, isLists, isSaving, tellHolds, watchHolds } from './holds.mjs';
import { ask } from './library.mjs';
import { chooseFolder } from './printKit.mjs';

let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};
const MB = Number(process.env.AVEN_BIG_MB) || 80;
const EACH = 400 * 1024;
const NOTES = Math.ceil((MB * 1024 * 1024) / (EACH * 1.36));

const dir = scratch();
const file = path.join(dir, 'Big.enex');
const handle = openSync(file, 'w');
writeSync(handle, '<?xml version="1.0" encoding="UTF-8"?>\n<en-export>\n');
const head = png(64, 64, 3);
const line = 'The council of ministers is collectively responsible. मंत्रिपरिषद् सामूहिक रूप से उत्तरदायी है। ';
for (let i = 1; i <= NOTES; i += 1) {
  // Every tenth a picture, the rest a file: each different, so that each is kept.
  const picture = i % 10 === 0;
  const bytes = picture ? Buffer.concat([head, randomBytes(EACH)]) : randomBytes(EACH);
  writeSync(
    handle,
    noteXml({
      title: `Made-up lecture ${i}`,
      content: `<div>${line.repeat(12)}</div><div>Endofnote${i}.</div><en-media hash="${md5(bytes)}" type="x"/>`,
      tags: ['lectures'],
      resources: [
        resource(bytes, picture ? 'image/png' : 'application/pdf', picture ? 'slide.png' : `handout ${i}.pdf`),
      ],
    }),
  );
}
writeSync(handle, '</en-export>\n');
closeSync(handle);
const size = statSync(file).size;
process.stdout.write(
  `     a file of ${(size / 1024 / 1024).toFixed(0)} MB with ${NOTES} notes, on ${process.platform}\n`,
);

const profile = path.join(dir, 'library');
const { app, page, trouble } = await startApp(profile);
const dialog = () => page.locator('.dialog.bring');
/** What all of Aven's processes hold, in KB; what the hidden page of files holds is among them. */
const held = () =>
  app.evaluate(({ app: electron }) => electron.getAppMetrics().reduce((n, m) => n + m.memory.workingSetSize, 0));
await page.waitForTimeout(3000);
const rest = await held();
let most = rest;
const watch = setInterval(() => {
  held()
    .then((kb) => {
      most = Math.max(most, kb);
    })
    .catch(() => undefined);
}, 500);
const frames = () =>
  page.evaluate(() => {
    window.still = 0;
    let last = performance.now();
    const next = () => {
      const now = performance.now();
      window.still = Math.max(window.still, now - last);
      last = now;
      window.frames = requestAnimationFrame(next);
    };
    cancelAnimationFrame(window.frames);
    next();
  });
const count = () => ask(profile, "SELECT count(*) AS n FROM notes WHERE source LIKE '%file:%'")[0].n;
const choose = async () => {
  await chooseFolder(app, file);
  await page.keyboard.press('Control+,');
  await page.locator('.set-groups .side-row', { hasText: 'Import and export' }).click();
  await page.getByRole('button', { name: 'Bring in files' }).click();
};
const ready = () => dialog().getByRole('button', { name: 'Bring in', exact: true }).waitFor({ timeout: 900_000 });

/** What was measured while `work` ran. */
const measured = async (what, work) => {
  await watchHolds(app);
  await frames();
  const from = Date.now();
  await work();
  const seconds = (Date.now() - from) / 1000;
  const still = Math.round(await page.evaluate(() => window.still));
  // The window reading its lists anew, and saving a note into the search, are measured by their own tests.
  const long = (await holds(app, 40)).filter((h) => h.ms > 50 && h.without((n) => isLists(n) || isSaving(n)) > 0);
  const computing = long.filter((h) => h.computing > 50);
  process.stdout.write(`     ${what}: ${seconds.toFixed(1)} s; no frame for ${still} ms at most; the main process held ${long.length} times over 50 ms, ${computing.length} of them by computing\n`); // prettier-ignore
  if (long.length) tellHolds(long.slice(0, 4));
  check(`${what}: the window never stands still for half a second`, still < 500, `${still} ms`);
  check(`${what}: the main process never computes for more than 100 ms`, long.every((h) => h.computing < 100), long.map((h) => h.computing).join()); // prettier-ignore
};

await measured('looking', async () => {
  await choose();
  await ready();
});
check('it says how many would come', (await dialog().innerText()).includes(`${NOTES.toLocaleString('en-IN')} notes`), await dialog().innerText()); // prettier-ignore

let some = false;
await measured('bringing in, stopped half-way', async () => {
  await dialog().getByRole('button', { name: 'Bring in', exact: true }).click();
  some = await until(async () => {
    const m = /([\d,]+) notes? so far/.exec(
      await dialog()
        .innerText()
        .catch(() => ''),
    );
    return Number(m?.[1]?.replace(/,/g, '') ?? 0) >= Math.min(NOTES / 4, 100);
  }, 900_000);
  await dialog().getByRole('button', { name: 'Stop' }).click();
  await dialog().getByRole('button', { name: 'Done' }).waitFor({ timeout: 900_000 });
});
const kept = count();
check('“Stop” keeps what came before it, and says so', some && kept > 0 && kept < NOTES && (await dialog().innerText()).includes('Stopped half-way'), `${kept} of ${NOTES}`); // prettier-ignore
await dialog().getByRole('button', { name: 'Done' }).click();
await dialog().waitFor({ state: 'detached' });
await page.keyboard.press('Escape');

await measured('looking again', async () => {
  await choose();
  await ready();
});
check('the same file again says what was brought in before', (await dialog().innerText()).includes(`${kept.toLocaleString('en-IN')} note`), await dialog().innerText()); // prettier-ignore
await measured('bringing in the rest', async () => {
  await dialog().getByRole('button', { name: 'Bring in', exact: true }).click();
  await dialog().getByRole('button', { name: 'Done' }).waitFor({ timeout: 900_000 });
});
check('then every note is there once', count() === NOTES, `${count()} of ${NOTES}`);
const words = ask(profile, "SELECT count(*) AS n FROM notes WHERE text LIKE '%Endofnote%' AND title LIKE 'Made-up lecture %'")[0].n; // prettier-ignore
check('each with its words to the end', words === NOTES, `${words}`);
const files = ask(profile, 'SELECT count(*) AS n, sum(size) AS s FROM files')[0];
check('and each with its file, whole', files.n === NOTES && files.s === NOTES * EACH + Math.floor(NOTES / 10) * head.length, `${files.n} files, ${files.s} bytes`); // prettier-ignore
clearInterval(watch);
const [at, top] = [rest, most].map((kb) => Math.round(kb / 1024));
process.stdout.write(`     all of Aven's processes held ${at} MB before, ${top} MB at most\n`);
// The same however large the file is: it is never in memory whole.
check('memory grows by no more than 600 MB, whatever the size of the file', top - at < 600, `${top - at} MB`);
check('no error in the window', trouble.length === 0, trouble.join(' | '));
await app.close();
clean(dir);
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
