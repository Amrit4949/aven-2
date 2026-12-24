/* Bringing in old notes on a disk that is really full: too little room to begin with, and full in the
   middle. AVEN_SMALL_DISK names a small disk that may be filled to the last byte, as for disk.mjs. */
import { existsSync, readdirSync, rmSync, statfsSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ask, before, check, end, oldFolder, open, print } from './standIn.mjs';

const small = process.env.AVEN_SMALL_DISK;
if (!small || statfsSync(small).blocks * statfsSync(small).bsize > 200e6)
  throw new Error('AVEN_SMALL_DISK must name a small disk of its own');
const profile = path.join(small, 'old-notes');
const filler = (n) => path.join(small, `filler-${n}`);
const free = () => statfsSync(small).bavail * statfsSync(small).bsize;
const empty = () => {
  for (const n of readdirSync(small)) if (n.startsWith('filler-')) rmSync(path.join(small, n));
};
const size = ['IndexedDB', 'Local Storage']
  .flatMap((d) => readdirSync(path.join(oldFolder, d), { recursive: true, withFileTypes: true }))
  .filter((e) => e.isFile())
  .reduce((sum, e) => sum + statSync(path.join(e.parentPath, e.name)).size, 0);

// The first start makes the library while there is room. The old one is not there yet.
process.env.AVEN_OLD = path.join(small, 'nothing');
const first = await open(profile);
await first.app.close();
process.env.AVEN_OLD = oldFolder;
writeFileSync(filler('a'), Buffer.alloc(free() - 2 * size));
const { app, page, dialog, button } = await open(profile);
await dialog().getByText('too little room').waitFor({ timeout: 10_000 });
check('with too little room it says so, and how much it needs', /needs \d+ MB/.test(await dialog().innerText()));
const work = path.join(profile, 'OldWork');
check('and leaves nothing lying', !existsSync(work) || !readdirSync(work).length);

empty();
await button('Try again').click();
await button('Bring them in').click({ timeout: 10_000 });
await page.waitForFunction(() => Number(document.querySelector('.bring-bar')?.getAttribute('aria-valuenow')) >= 10);
try {
  for (let n = 0; ; n += 1) writeFileSync(filler(n), Buffer.alloc(200_000));
} catch {
  /* not one byte more */
}
await dialog().getByText('It stopped: the disk is full').waitFor({ timeout: 20_000 });
const half = ask(profile, 'SELECT count(*) AS n FROM notes')[0].n;
check('full in the middle, it stops and says why', half < 308, String(half));

empty();
await button('Start again').click();
await button('Bring them in').click({ timeout: 10_000 });
await dialog().locator('.bring-good').waitFor({ timeout: 40_000 });
const all = ask(profile, 'SELECT count(*) AS n FROM notes')[0].n;
check('with room again it goes on, and every note is here', all === 308, String(all));
check('the old folder is the same to the last byte', print(oldFolder).join() === before.join());
await app.close();
end();
