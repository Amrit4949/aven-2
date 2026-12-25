/* Taken away again after the review of phase 05: how long each part of "Bring in again" takes, over and over, beside a
   program that only writes to the same disk. */
import { spawn } from 'node:child_process';
import { closeSync, fsyncSync, mkdtempSync, openSync, rmSync, writeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Library } from '../src/main/library/library';
import { bringIn } from '../src/main/old/bring';
import { id, oldLibrary, oldNote, png, type Shape } from './fixtures/old';

const now = () => new Date().toISOString().slice(11, 23);
const wait = (ms: number) =>
  new Promise((r) => {
    setTimeout(r, ms);
  });
const spread = (name: string, all: number[]) => {
  const s = [...all].sort((a, b) => a - b);
  const at = (p: number) => Math.round(s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? 0);
  console.log(
    `${name}: ${s.length} times, half under ${at(0.5)} ms, 99 of 100 under ${at(0.99)}, the longest ${at(1)}`,
  );
};
const dir = mkdtempSync(path.join(tmpdir(), 'probe-'));

if (process.argv[2] === 'watch') {
  // Writes 4 KB, waits until it is on the disk, ten times a second. Nothing of Aven.
  const end = Date.now() + Number(process.argv[3]) * 1000;
  const fd = openSync(path.join(dir, 'plain'), 'w');
  const all: number[] = [];
  while (Date.now() < end) {
    const t = performance.now();
    writeSync(fd, Buffer.alloc(4096, 1), 0, 4096, 0);
    fsyncSync(fd);
    const ms = performance.now() - t;
    all.push(ms);
    if (ms > 150) console.log(`${now()} PLAIN WRITE took ${Math.round(ms)} ms`);
    await wait(100);
  }
  closeSync(fd);
  spread('plain writes', all);
  rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  process.exit(0);
}

const shape = (): Shape => ({
  notes: [
    oldNote(1, {
      title: 'One',
      body: `text ![](attachments/${id(9)}.png)`,
      comments: [{ id: 'c', quote: 'text', text: 'c' }],
    }),
    oldNote(2, { title: 'Two', body: 'second' }),
    oldNote(3),
  ],
  notebooks: [{ id: 'nb-x', name: 'Polity' }],
  files: [
    { id: id(9), mime: 'image/png', bytes: png(1) },
    { id: id(6), kind: 'document', name: 'S.pdf', mime: 'application/pdf', bytes: png(2) },
  ],
});
const minutes = Number(process.argv[2] ?? 4);
const watcher = spawn(
  process.execPath,
  ['node_modules/tsx/dist/cli.mjs', 'test/probe.mts', 'watch', String(minutes * 60)],
  { stdio: 'inherit' },
);
const took: Record<string, number[]> = { open: [], copy: [], bring: [], again: [], close: [], round: [] };
const timed = async <T,>(name: string, work: () => T | Promise<T>): Promise<T> => {
  const t = performance.now();
  const out = await work();
  const ms = performance.now() - t;
  took[name]!.push(ms);
  if (ms > 300 && name !== 'round') console.log(`${now()} ${name} took ${Math.round(ms)} ms`);
  return out;
};
const end = Date.now() + minutes * 60_000 - 3000;
let n = 0;
while (Date.now() < end)
  await timed('round', async () => {
    for (let stopAt = 1; stopAt <= 7; stopAt += 1) {
      const lib = await timed('open', () => new Library(path.join(dir, `l${(n += 1)}`)));
      const copy = lib.copyBefore.bind(lib);
      lib.copyBefore = (what) => timed('copy', () => copy(what));
      let asked = 0;
      const going = { from: 'here' as const, leave: { empty: true, samples: true }, tell: () => undefined };
      await timed('bring', () => bringIn(lib, oldLibrary(shape()), { ...going, stop: () => (asked += 1) >= stopAt }));
      await timed('again', () => bringIn(lib, oldLibrary(shape()), { ...going, stop: () => false }));
      await timed('close', () => lib.close());
    }
  });
for (const [name, all] of Object.entries(took)) spread(name, all);
await new Promise((r) => {
  watcher.once('exit', r);
});

// What the end of the test did: the folder is removed while a copy is still being written into it.
const lib = new Library(path.join(dir, 'last'));
lib.db.exec(
  'CREATE TABLE much AS WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 40000) SELECT i, hex(randomblob(500)) AS x FROM n',
);
const running = lib.copyBefore('test').then(
  () => 'made',
  (e: Error) => `failed: ${e.message.replace(dir, '…')}`,
);
await wait(5);
lib.close();
const t = performance.now();
let how = 'removed';
try {
  rmSync(path.join(dir, 'last'), { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
} catch (e) {
  how = (e as NodeJS.ErrnoException).code ?? 'error';
}
console.log(
  `removing the folder of a copy that is being made: ${how} after ${Math.round(performance.now() - t)} ms; the copy ${await running}`,
);
rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
