/* The walks through the wishes, one after another, on the Aven named by AVEN_PROGRAM (the installed one) or on this
   project's own. Each runs on a scratch folder of its own. They are of a release, so `npm run check` does not run them:
   `node test/app/walk.mjs`, after `npm run build`, on Linux behind `scripts/app-test.sh`. */
import { spawnSync } from 'node:child_process';

const parts = process.argv.slice(2).length ? process.argv.slice(2) : ['wishes', 'wishesMore'];
let bad = 0;
for (const part of parts) {
  process.stdout.write(`\n${part}\n`);
  const run = spawnSync(process.execPath, [`test/app/${part}.mjs`], { stdio: 'inherit', timeout: 1_200_000 });
  if (run.status !== 0) bad += 1;
}
process.stdout.write(bad ? `\n${bad} part(s) with trouble\n` : '\nthe walk is all good\n');
process.exit(bad ? 1 : 0);
