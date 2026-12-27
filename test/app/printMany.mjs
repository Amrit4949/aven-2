/* npm run test:app: a whole notebook of 300 made-up notes printed. The window goes on drawing, it says how far it
   has got, it can be stopped while the notes are laid on the pages and while the pages are made, and the main
   process is never held for long. How long it takes is told. */
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { clean, scratch, startApp, until } from './app.mjs';
import { holds, isLists, tellHolds, watchHolds } from './holds.mjs';
import { cut, missing, readPdf, wordsOf } from './pdfKit.mjs';
import { call, saveAs, windows } from './printKit.mjs';

let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};
const NOTES = 300;
const dir = scratch();
const out = path.join(dir, 'out');
mkdirSync(out);
const { app, page, trouble } = await startApp(path.join(dir, 'profile'));

const book = await call(page, 'saveNotebook', { name: 'Made-up revision' });
const sentence = 'The council of ministers is collectively responsible to the House of the People. संविधान का भाग पाँच। ';
await page.evaluate(
  async ([notebookId, n, line]) => {
    const text = (t) => ({ type: 'paragraph', content: [{ type: 'text', text: t }] });
    for (let i = 1; i <= n; i += 1) {
      const content = Array.from({ length: 6 + (i % 9) }, (_, j) => text(`Point ${j} of note ${i}. ${line}`));
      content.push({
        type: 'table',
        content: [1, 2, 3].map((r) => ({
          type: 'tableRow',
          content: [1, 2].map((c) => ({ type: 'tableCell', content: [text(`Cell ${r}.${c} of ${i}`)] })),
        })),
      });
      content.push(text(`Endofnote${i}.`));
      await window.aven.call('createNote', [{ notebookId, title: `Revision ${i}`, doc: { type: 'doc', content } }]);
    }
  },
  [book.id, NOTES, sentence],
);
// Made past the window's own store: it reads the library anew.
await page.reload();
await page.waitForSelector('.window');
await page.locator('.side-row', { has: page.locator('.side-label', { hasText: /^Made-up revision$/ }) }).click();
await page.waitForTimeout(600);

const dialog = page.locator('.print-dialog');
const progress = () => dialog.locator('.print-going p').innerText().catch(() => ''); // prettier-ignore
/** From now on: the longest time in which the window drew no frame. */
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
const open = async () => {
  await page.locator('.side-row', { has: page.locator('.side-label', { hasText: /^Made-up revision$/ }) }).click({ button: 'right' }); // prettier-ignore
  await page.getByRole('menuitem', { name: 'Print or save as PDF' }).click();
  await until(async () => (await dialog.count()) === 1);
  await until(async () => (await page.locator('.print-sheets[data-pages]:not([data-pages="0"])').count()) === 1, 30_000); // prettier-ignore
};

await open();
check('the preview shows the first notes and says that all are printed', (await dialog.innerText()).includes(`All ${NOTES} are`)); // prettier-ignore

// ---- stopped while the notes are laid on the pages ----------------------------------------------------
const first = path.join(out, 'stopped.pdf');
await saveAs(app, first);
await dialog.getByRole('button', { name: 'Save as PDF' }).click();
const some = await until(async () => /^\d+ of 300 notes$/.test(await progress()), 20_000);
check('it says how far it has got', some, await progress());
await dialog.getByRole('button', { name: 'Stop' }).click();
const stopped = await until(async () => (await page.locator('.toast').innerText().catch(() => '')).includes('Stopped'), 20_000); // prettier-ignore
check('“Stop” stops it, and says so', stopped);
check('and nothing is written', !existsSync(first));
check('the print page is closed', await until(async () => (await windows(app)) === 1));

// ---- stopped while the pages are made -----------------------------------------------------------------
const second = path.join(out, 'stopped-late.pdf');
await saveAs(app, second);
await dialog.getByRole('button', { name: 'Save as PDF' }).click();
const making = await until(async () => (await progress()) === 'Making the pages…', 120_000);
if (making) await dialog.getByRole('button', { name: 'Stop' }).click();
check('“Stop” while the pages are made stops it too', making && (await until(async () => (await windows(app)) === 1, 20_000))); // prettier-ignore
await page.waitForTimeout(1000);
check('and nothing is written', !existsSync(second));

// ---- all of it ------------------------------------------------------------------------------------------
const whole = path.join(out, 'all.pdf');
await saveAs(app, whole);
await watchHolds(app);
await frames();
const began = Date.now();
await dialog.getByRole('button', { name: 'Save as PDF' }).click();
const done = await until(async () => existsSync(whole) && (await dialog.count()) === 0, 300_000);
const seconds = (Date.now() - began) / 1000;
const still = await page.evaluate(() => window.still);
const held = (await holds(app, 40)).filter((h) => h.ms > 50 && h.without(isLists) > 0);
check(`all ${NOTES} notes are saved`, done);
const bytes = readFileSync(whole);
const pdf = readPdf(bytes);
process.stdout.write(
  `     ${NOTES} notes, ${pdf.pages.length} pages, ${(statSync(whole).size / 1e6).toFixed(1)} MB in ${seconds.toFixed(1)} s; ` +
    `the window drew no frame for ${Math.round(still)} ms at most; the main process was held ${held.length} times over 50 ms\n`,
);
if (held.length) tellHolds(held.slice(0, 4));
check('the window never stands still for half a second', still < 500, `${Math.round(still)} ms`);
check('the main process is not held by computing for more than 100 ms', held.every((h) => h.computing < 100), held.map((h) => `${h.computing}`).join()); // prettier-ignore
const want = Array.from({ length: NOTES }, (_, i) => wordsOf(`Endofnote${i + 1}`).join('')).sort();
const order = missing(pdf, want.length ? [wordsOf('Made-up revision').join('')] : []);
check('every note is in it, to its last line', order === null && want.every((w) => missing(pdf, [w]) === null));
check('no line reaches into a margin', cut(pdf) === 0, `${cut(pdf)} lines`);
check('no errors in the window', trouble.length === 0, trouble.join('\n'));
await app.close();
clean(dir);
process.exit(bad ? 1 : 0);
