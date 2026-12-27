/* What held up the main process, by name. Everything there that can take long in one go is timed: each question to
   the database, each file read or written, starting the reader and handing it a picture, packing an older text. A
   hold is a time in which the process did not come round; it is told with the work that fell into it, and with how
   much of it the process was computing. The rest of it it stood waiting: for the disk, or for its turn on the
   machine's processors. Only names of work are told: SQL with its values left out, never a word of a note. */
import { stoodStill } from './app.mjs';

/** Begins to watch. The first call puts the clocks in; a later one forgets what was seen so far. */
export const watchHolds = (app) =>
  app.evaluate(({ utilityProcess }) => {
    const kept = globalThis.holds;
    if (kept) {
      kept.work.length = 0;
      kept.gaps.length = 0;
      return;
    }
    const seen = { work: [], gaps: [] };
    globalThis.holds = seen;
    // Windows counts this in steps of 16 ms.
    const used = () => {
      const { user, system } = process.threadCpuUsage();
      return (user + system) / 1000;
    };
    const timed = (owner, key, name) => {
      const old = owner[key];
      owner[key] = function clocked(...args) {
        const from = performance.now();
        const cpu = used();
        try {
          return Reflect.apply(old, this, args);
        } finally {
          const ms = performance.now() - from;
          if (ms >= 1)
            seen.work.push({ name: name(this, args), at: performance.timeOrigin + from, ms, cpu: used() - cpu });
        }
      };
    };
    const { DatabaseSync, StatementSync } = process.getBuiltinModule('node:sqlite');
    const short = (sql) => String(sql).replace(/\s+/g, ' ').trim().slice(0, 60);
    // Words read are written without waiting for the disk (`lightTx`); every other write waits.
    let light = false;
    timed(DatabaseSync.prototype, 'exec', (_db, [sql]) => (light && sql === 'COMMIT' ? 'COMMIT of words read' : short(sql))); // prettier-ignore
    const exec = DatabaseSync.prototype.exec;
    DatabaseSync.prototype.exec = function noted(sql) {
      if (sql.startsWith('PRAGMA synchronous')) light = sql.endsWith('NORMAL');
      return Reflect.apply(exec, this, [sql]);
    };
    timed(DatabaseSync.prototype, 'prepare', (_db, [sql]) => `preparing ${short(sql)}`);
    for (const key of ['run', 'get', 'all']) timed(StatementSync.prototype, key, (made) => short(made.sourceSQL));
    const fs = process.getBuiltinModule('node:fs');
    for (const key of [
      'openSync',
      'readSync',
      'writeSync',
      'fsyncSync',
      'closeSync',
      'readFileSync',
      'writeFileSync',
      'renameSync',
      'existsSync',
      'statSync',
      'mkdirSync',
    ])
      // prettier-ignore
      timed(fs, key, () => `file: ${key}`);
    const zlib = process.getBuiltinModule('node:zlib');
    timed(zlib, 'deflateRawSync', () => 'packing an older text');
    process.getBuiltinModule('node:module').syncBuiltinESMExports();
    timed(utilityProcess, 'fork', () => "starting the reader's process");
    const begin = utilityProcess.fork;
    utilityProcess.fork = function fork(...args) {
      const child = Reflect.apply(begin, this, args);
      timed(child, 'postMessage', () => 'handing the reader a picture');
      timed(child, 'kill', () => 'ending the reader');
      return child;
    };
    const { PerformanceObserver } = process.getBuiltinModule('node:perf_hooks');
    new PerformanceObserver((list) => {
      for (const e of list.getEntries())
        seen.work.push({ name: 'clearing up memory', at: performance.timeOrigin + e.startTime, ms: e.duration });
    }).observe({ entryTypes: ['gc'] });
    let last = performance.now();
    let before = used();
    seen.ticking = setInterval(() => {
      const now = performance.now();
      const cpu = used();
      if (now - last >= 10)
        seen.gaps.push({ at: performance.timeOrigin + last, ms: now - last, computing: cpu - before });
      last = now;
      before = cpu;
    }, 5);
  });

/** Saving a note that is typed in goes through all that the search holds. Neither the Drive copy nor bringing notes
    back does that. */
export const isSaving = (name) => name.startsWith('DELETE FROM find');
/** The window reads its lists anew after a change, ten questions in one go, through all the notes there are. */
export const isLists = (name) =>
  /^SELECT (count\(\*\) AS n|n\.id\b.*) FROM notes n WHERE n\.trashedAt IS NULL/.test(name);

/** The longest holds since it was last asked to watch, the longest first, each with its work. */
export async function holds(app, most = 6) {
  const { work, gaps } = await app.evaluate(() => {
    const { work: w, gaps: g } = globalThis.holds;
    return { work: [...w], gaps: [...g] };
  });
  return gaps
    .sort((a, b) => b.ms - a.ms)
    .slice(0, most)
    .map(({ at, ms, computing: counted }) => {
      // Windows counts in steps of 16 ms and so may count more than the hold lasted: it cannot have computed longer.
      const computing = Math.min(counted, ms);
      const all = work.filter((w) => w.at < at + ms && w.at + w.ms > at).sort((a, b) => b.ms - a.ms);
      const inside = all.slice(0, 5);
      /** How much of the computing is left without the work of these names. */
      const without = (is) =>
        Math.max(0, Math.round(computing - all.reduce((sum, w) => sum + (is(w.name) ? w.ms : 0), 0)));
      return { at, ms: Math.round(ms), computing: Math.round(computing), still: stoodStill(at, at + ms), without, work: inside.map((w) => `${w.name} ${Math.round(w.ms)}${w.cpu >= 10 ? ` (${Math.round(w.cpu)} computing)` : ''}`) }; // prettier-ignore
    });
}

/** How long one kind of work took each time since it was last asked to watch, in ms; less than 1 is left out. */
export const timesOf = (app, name) =>
  app.evaluate((_e, sought) => globalThis.holds.work.filter((w) => w.name === sought).map((w) => Math.round(w.ms)), name); // prettier-ignore

/** For how long the main process stood waiting since this moment: for the disk, in work that is timed. */
export const waitedSince = (app, from) =>
  app.evaluate(
    (_e, since) => globalThis.holds.work.filter((w) => w.at >= since && w.cpu !== undefined).reduce((sum, w) => sum + Math.max(0, w.ms - w.cpu), 0), // prettier-ignore
    from,
  );

export const tellHolds = (list) => {
  for (const h of list)
    process.stdout.write(
      `     held ${h.ms} ms, ${h.computing} of them computing${h.still ? `, the disk stood still for ${h.still}` : ''}: ` +
        `${h.work.join('; ') || 'none of the work that is timed'}\n`,
    );
};
