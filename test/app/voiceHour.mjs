/* npm run test:app: an hour's recording is stopped, kept and jumped in without the window halting, and the disk is
   asked with every piece meanwhile, which is timed.

   Run plain, the hour is made: ten seconds are recorded by Aven itself from Chromium's made-up sound, their packets
   of sound are written again and again with their later times (webmHour.mjs), and these pieces of a second go the
   recorder's own way, one by one, into a recording that is stopped like any other. The file is what an hour recorded
   is: the same head, the same packets at 32,000 bits a second, the same size. What it does not show is an hour of
   waiting: for that, AVEN_HOUR=1 records a whole hour in real time (AVEN_HOUR=900 for so many seconds). */
import { until } from './app.mjs';
import { p, startHelper, t } from './helperKit.mjs';
import { holds, tellHolds, watchHolds } from './holds.mjs';
import { FAKE_SOUND, fileOf, jump, partBytes, parts, press, record, recordingsIn, stop, times, watchTracks } from './voiceKit.mjs'; // prettier-ignore
import { piecesOf } from './webmHour.mjs';

const real = Number(process.env.AVEN_HOUR ?? 0);
const seconds = real > 1 ? real : 3600;
const kit = await startHelper({ args: [FAKE_SOUND] });
const { check, wait, profile } = kit;
const { page, app } = kit;
await watchTracks(page);

/** Times every time the recording is put onto the disk itself. */
await app.evaluate(async ({ app: electron }) => {
  const { open } = process.getBuiltinModule('node:fs/promises');
  const path = process.getBuiltinModule('node:path');
  const handle = await open(path.join(electron.getPath('userData'), 'probe'), 'w');
  const proto = Object.getPrototypeOf(handle);
  await handle.close();
  const sync = proto.sync;
  globalThis.syncs = [];
  proto.sync = async function timed() {
    const from = performance.now();
    await sync.call(this);
    globalThis.syncs.push(performance.now() - from);
  };
});
const syncs = () => app.evaluate(() => globalThis.syncs.splice(0));
/** The longest stretch for which the window drew nothing, since it was last asked. */
await page.evaluate(() => {
  window.longest = 0;
  let last = performance.now();
  const tick = () => {
    const now = performance.now();
    window.longest = Math.max(window.longest, now - last);
    last = now;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});
const halted = () => page.evaluate(() => Math.round(window.longest));
const fromNow = async () => {
  await watchHolds(app);
  await page.evaluate(() => (window.longest = 0));
};

const id = await kit.note('Lecture', [p(t('The whole class'))]);
await kit.open('Lecture');
await kit.caret('The whole class');
const note = () => JSON.parse(kit.stored(id).doc);

// Ten seconds really recorded.
await record(page);
await wait(10_300);
const asked = await syncs();
await stop(page);
await kit.saved();
const short = fileOf(profile, recordingsIn(note())[0].attrs.id).bytes;
process.stdout.write(`     in ten seconds the disk was asked ${asked.length} times, ${asked.map((ms) => ms.toFixed(1)).join(' ')} ms\n`); // prettier-ignore
check('every piece, one a second, is put onto the disk itself', asked.length >= 8, `${asked.length}`);
await page.keyboard.press('Control+z');
await kit.saved();

if (real) {
  process.stdout.write(`     recording ${seconds} seconds in real time\n`);
  await record(page);
  await fromNow();
  await syncs();
  for (let done = 0; done < seconds; done += 60) {
    await wait(Math.min(60, seconds - done) * 1000);
    process.stdout.write(`     ${Math.min(seconds, done + 60)} s: the window drew nothing for ${await halted()} ms at most\n`); // prettier-ignore
  }
} else {
  const pieces = piecesOf(short, seconds).map((b) => b.toString('base64'));
  // In the place of the recorder, one that gives the made pieces, a second's worth at a time.
  await page.evaluate((pieces) => {
    const bytes = pieces.map((b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)));
    window.Recorder = window.MediaRecorder;
    window.MediaRecorder = class extends EventTarget {
      state = 'inactive';
      start() {
        this.state = 'recording';
        const next = () => {
          if (this.state !== 'recording' || !bytes.length) return;
          this.ondataavailable?.({ data: new Blob([bytes.shift()]) });
          setTimeout(next, 0);
        };
        next();
      }
      stop() {
        this.state = 'inactive';
        setTimeout(() => this.dispatchEvent(new Event('stop')));
      }
    };
    window.left = () => bytes.length;
  }, pieces);
  await record(page);
  await fromNow();
  await syncs();
  await until(async () => (await page.evaluate(() => window.left())) === 0, 120_000);
  // An hour's pieces came in some seconds, and each is put onto the disk by itself. Stop is timed as it is after an
  // hour: with nothing still on its way.
  const all = pieces.reduce((sum, b64) => sum + Buffer.byteLength(b64, 'base64'), 0);
  check('every piece is on the disk before Stop', await until(() => partBytes(profile) === all, 120_000), `${partBytes(profile)} of ${all} bytes`); // prettier-ignore
}
const size = () => fileOf(profile, recordingsIn(note())[0]?.attrs.id)?.bytes.length;
await wait(1500);
const through = await syncs();
const longest = through.length ? Math.max(...through) : 0;
process.stdout.write(`     meanwhile the disk was asked ${through.length} times, ${longest.toFixed(1)} ms at most; the window drew nothing for ${await halted()} ms at most\n`); // prettier-ignore

await fromNow();
let began = Date.now();
await press(page, 'Stop');
await page.locator('.voice-strip').waitFor({ state: 'detached', timeout: 60_000 });
await kit.saved();
process.stdout.write(`     stopped and kept in ${Date.now() - began} ms; the window drew nothing for ${await halted()} ms at most\n`); // prettier-ignore
const stopHolds = await holds(app, 3);
tellHolds(stopHolds);
const file = fileOf(profile, recordingsIn(note())[0].attrs.id);
process.stdout.write(`     ${seconds} s of sound: ${(size() / 1e6).toFixed(1)} MB\n`);
check('it is kept, and nothing is left aside', file && parts(profile).length === 0);
check('it is about 14 MB an hour', size() > (seconds / 3600) * 9e6 && size() < (seconds / 3600) * 18e6, `${size()}`);
check('the window did not halt while it was stopped and kept', (await halted()) <= 200 && stopHolds.every((h) => h.without(() => false) <= 100), `${await halted()} ms, main ${stopHolds[0]?.ms} ms`); // prettier-ignore

await fromNow();
began = Date.now();
await page.locator('.note .rec-play').click();
check('it plays', await until(async () => (await times(page))[0] >= 1, 30_000));
const length = (await times(page))[1];
check('the player knows that it is so long', Math.abs(length - seconds) < 15, `${length} of ${seconds}`);
process.stdout.write(`     playing after ${Date.now() - began} ms; the main process meanwhile:\n`);
tellHolds(await holds(app, 3));
// By itself, so that what starting to play costs is not taken for what a jump costs.
await watchHolds(app);
for (const share of [0.5, 0.95, 0.1, 0.7, 0.3, 0.9, 0.2]) {
  const from = Date.now();
  await jump(page, share);
  const there = await until(async () => Math.abs((await times(page))[0] - share * length) < 12, 30_000);
  check(`it jumps to ${Math.round(share * 100)} % and goes on`, there, `${await times(page)}`);
  process.stdout.write(`     there after ${Date.now() - from} ms\n`);
  await wait(400);
}
const jumped = await halted();
const jumpHolds = await holds(app, 3);
process.stdout.write(`     while it jumped the window drew nothing for ${jumped} ms at most\n`);
tellHolds(jumpHolds);
check('the window did not halt while it was played and jumped in', jumped <= 200, `${jumped} ms`);
await kit.end();
