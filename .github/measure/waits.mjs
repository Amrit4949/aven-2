/* Made-up rows only. Measures how long the main thread waits for the disk while many small rows and files are written:
   as Aven does now, with the journal put into the database by a second thread, and with two ways of writing down
   beforehand which file is coming. */
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { open, rename } from 'node:fs/promises';
import { Worker } from 'node:worker_threads';
import { tmpdir } from 'node:os';
import path from 'node:path';

const SECONDS = Number(process.argv[2] ?? 12);
const BESIDE = `
const { parentPort, workerData } = require('node:worker_threads');
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(workerData);
db.exec('PRAGMA synchronous = FULL; PRAGMA busy_timeout = 0');
parentPort.on('message', (m) => {
  if (m === 'end') { db.close(); process.exit(); }
  const from = performance.now();
  const r = db.prepare('PRAGMA wal_checkpoint(PASSIVE)').get();
  parentPort.postMessage({ ms: performance.now() - from, ...r });
});`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function run(name, { beside = false, syncWal = false, intent = false } = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'waits-'));
  const file = path.join(dir, 'library.db');
  const db = new DatabaseSync(file);
  db.exec(
    'PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; CREATE TABLE notes (id INTEGER PRIMARY KEY, doc TEXT); CREATE TABLE copied (kind TEXT, id TEXT, path TEXT, hash TEXT, PRIMARY KEY (kind, id)) WITHOUT ROWID; CREATE TABLE outbox (id TEXT PRIMARY KEY, at INTEGER)',
  );
  db.exec('BEGIN');
  const put = db.prepare('INSERT INTO notes VALUES (?, ?)');
  for (let i = 0; i < 2000; i += 1) put.run(i, `${i} made up `.repeat(1500));
  db.exec('COMMIT; PRAGMA wal_checkpoint(TRUNCATE)');
  db.exec(`PRAGMA wal_autocheckpoint = ${beside ? 0 : 8000}`);
  const took = { light: [], full: [], beside: [] };
  let working = false;
  let worker = null;
  if (beside) {
    worker = new Worker(BESIDE, { eval: true, workerData: file });
    worker.on('message', (m) => {
      working = false;
      took.beside.push(m.ms);
    });
  }
  const light = (work) => {
    const from = performance.now();
    db.exec('PRAGMA synchronous = NORMAL');
    db.exec('BEGIN IMMEDIATE');
    work();
    db.exec('COMMIT');
    db.exec('PRAGMA synchronous = FULL');
    took.light.push(performance.now() - from);
  };
  const keep = db.prepare('INSERT OR REPLACE INTO copied VALUES (?, ?, ?, ?)');
  const save = db.prepare('UPDATE notes SET doc = ? WHERE id = ?');
  const wal = syncWal ? await open(`${file}-wal`, 'r+') : null;
  const log = intent ? await open(path.join(dir, 'coming'), 'a') : null;
  const bytes = Buffer.alloc(30_000, 'made up ');
  const began = performance.now();
  let typed = began;
  let n = 0;
  while (performance.now() - began < SECONDS * 1000) {
    n += 1;
    light(() => keep.run('going', `${n % 3000}`, `Inbox/Note ${n}.md`, 'x'.repeat(32)));
    const target = path.join(dir, `f${n % 200}`);
    const part = (async () => {
      const h = await open(`${target}.part`, 'w');
      await h.writeFile(bytes);
      await h.sync();
      await h.close();
    })();
    await Promise.all([
      part,
      wal?.sync(),
      log && log.appendFile(`Inbox/Note ${n}.md ${'x'.repeat(32)}\n`).then(() => log.datasync()),
    ]);
    await rename(`${target}.part`, target);
    light(() => {
      keep.run('md', `${n % 3000}`, `Inbox/Note ${n}.md`, 'x'.repeat(32));
      db.prepare('DELETE FROM copied WHERE kind = ? AND id = ?').run('going', `${n % 3000}`);
    });
    // As bringing back does: whole notes go in, without waiting.
    if (n % 2) light(() => save.run(`${n} brought `.repeat(1500), n % 2000));
    if (performance.now() - typed > 700) {
      typed = performance.now();
      db.exec('BEGIN IMMEDIATE');
      save.run(`${n} typed `.repeat(9000), 7);
      const from = performance.now();
      db.exec('COMMIT');
      took.full.push(performance.now() - from);
    }
    if (beside && !working && statSync(`${file}-wal`).size > 4 << 20) {
      working = true;
      worker.postMessage('go');
    }
    await sleep(2);
  }
  while (working) await sleep(5);
  if (worker) {
    worker.postMessage('end');
    await new Promise((r) => worker.once('exit', r));
  }
  await wal?.close();
  await log?.close();
  const size = statSync(`${file}-wal`).size >> 20;
  db.close();
  const tell = (list) => {
    const s = [...list].sort((a, b) => b - a);
    return `${s.length} times, longest ${s.slice(0, 6).map(Math.round).join(' ')}, over 50 ms ${s.filter((x) => x > 50).length}, middle ${(s[s.length >> 1] ?? 0).toFixed(1)}`;
  };
  console.log(`${name}: ${n} files; journal ${size} MB at the end`);
  for (const k of ['light', 'full', 'beside']) if (took[k].length) console.log(`   ${k}: ${tell(took[k])}`);
  rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
}
for (let round = 1; round <= 2; round += 1) {
  await run('as it is');
  await run('second thread', { beside: true });
  await run('journal synced beside', { syncWal: true });
  await run('own list beside', { intent: true });
  await run('second thread + own list', { beside: true, intent: true });
}
