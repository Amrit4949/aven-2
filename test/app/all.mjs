/* Runs the parts of the app test side by side, each on a scratch library of its own. */
import { spawn } from 'node:child_process';

const parts = ['run', 'keys', 'quiet', 'safety', 'trash', 'held'];
const codes = await Promise.all(
  parts.map(
    (part) =>
      new Promise((done) => {
        const child = spawn(process.execPath, [`test/app/${part}.mjs`], { env: process.env });
        let out = '';
        for (const s of [child.stdout, child.stderr])
          s.on('data', (d) => {
            out += d;
          });
        child.on('exit', (code) => {
          process.stdout.write(`\n${part}\n${out}`);
          done(code);
        });
      }),
  ),
);
process.exit(codes.some(Boolean) ? 1 : 0);
