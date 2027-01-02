/* The walks of a release, one after another, on the Aven named by AVEN_PROGRAM (the installed one) or on this
   project's own: every wish of the owner's, then every screen and control. Each runs on a scratch folder of its own.
   `npm run check` does not run them: `node test/app/walk.mjs`, after `npm run build`, on Linux behind
   `scripts/app-test.sh`. */
import { spawnSync } from 'node:child_process';

const parts = process.argv.slice(2).length ? process.argv.slice(2) : ['wishes', 'wishesMore', 'controls look', 'controls press']; // prettier-ignore
let bad = 0;
for (const part of parts) {
  process.stdout.write(`\n${part}\n`);
  const [name, ...args] = part.split(' ');
  const run = spawnSync(process.execPath, [`test/app/${name}.mjs`, ...args], { stdio: 'inherit', timeout: 4_500_000 });
  // Stopped by its time, it says so: it once looked like a part with trouble and no red line.
  if (run.signal) process.stdout.write(`BAD  ${part}: stopped, it took too long\n`);
  if (run.status !== 0) bad += 1;
}
process.stdout.write(bad ? `\n${bad} part(s) with trouble\n` : '\nthe walk is all good\n');
process.exit(bad ? 1 : 0);
