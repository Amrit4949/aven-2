/* Runs the parts of the app test side by side, each on a scratch library of its own. No more at a
   time than the machine can carry: six at once on GitHub's two processors, and not one window came
   up within five seconds. */
import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';

// The longest first, so that the short ones fill the gaps.
const parts = ['held', 'trash', 'safety', 'run', 'keys', 'quiet'];
let bad = 0;
const runPart = (part) =>
  new Promise((done) => {
    const child = spawn(process.execPath, [`test/app/${part}.mjs`], { env: process.env });
    let out = '';
    for (const s of [child.stdout, child.stderr])
      s.on('data', (d) => {
        out += d;
      });
    child.on('exit', (code) => {
      process.stdout.write(`\n${part}\n${out}`);
      if (code !== 0) bad += 1;
      done();
    });
  });
const lane = async () => {
  for (let part = parts.shift(); part; part = parts.shift()) await runPart(part);
};
await Promise.all(Array.from({ length: availableParallelism() + 1 }, lane));
process.exit(bad ? 1 : 0);
