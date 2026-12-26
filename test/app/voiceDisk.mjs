/* A disk that fills up while a recording runs. Not a part of npm run test:app: it needs a small disk of its own,
   made for this (check.yml), named by AVEN_SMALL_DISK. What was recorded must be kept, the strip must say what
   happened, and once there is room it goes into its note. */
import { closeSync, mkdirSync, openSync, readdirSync, rmSync, statfsSync, writeSync } from 'node:fs';
import path from 'node:path';
import { fill, startApp, until } from './app.mjs';
import { ask } from './library.mjs';
import { FAKE_SOUND, fileOf, live, partBytes, parts, press, record, recordingsIn, watchTracks } from './voiceKit.mjs';

let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};
const small = process.env.AVEN_SMALL_DISK;
if (!small) {
  process.stdout.write('nothing to try: AVEN_SMALL_DISK is not set\n');
  process.exit(1);
}
if (readdirSync(small).some((n) => n !== 'lost+found')) rmSync(path.join(small, 'aven'), { recursive: true, force: true }); // prettier-ignore
const profile = path.join(small, 'aven');
mkdirSync(profile, { recursive: true });
fill(profile);
const filler = path.join(small, 'filler');
function fillUp() {
  const fd = openSync(filler, 'a');
  for (const size of [1 << 20, 4096, 1])
    try {
      for (;;) if (writeSync(fd, Buffer.alloc(size, 1)) < size) break;
    } catch (e) {
      if (e.code !== 'ENOSPC') throw e;
    }
  closeSync(fd);
}
const free = () => Number(statfsSync(small).bavail) * Number(statfsSync(small).bsize);

const { app, page } = await startApp(profile, { args: [FAKE_SOUND] });
await watchTracks(page);
const NOTE = 'Rocks and minerals';
const note = () => JSON.parse(ask(profile, 'SELECT doc FROM notes WHERE title = ?', NOTE)[0].doc);
await page.locator('.side-label', { hasText: /^Notes$/ }).click();
await page
  .locator('.list-row', { has: page.locator('.list-title', { hasText: NOTE }) })
  .first()
  .click();
await until(async () => (await page.locator('.note-title').inputValue()) === NOTE);
await page.locator('.note p').last().click();
await record(page);
await page.waitForTimeout(4000);
const before = partBytes(profile);
fillUp();
check('(the disk is full)', free() === 0, `${free()} bytes free`);
// The part file may have a little room of its own.
const gone = await until(async () => {
  fillUp();
  return (await page.locator('.voice-strip').count()) === 0;
}, 30_000);
check('the recording stops by itself', gone);
const said = async () => (await page.locator('.voice-said').allTextContents()).join(' ');
check('and the strip says that the disk is full', (await said()).includes('The disk is full'), await said());
process.stdout.write(`     it says: ${await said()}\n`);
check('the microphone is let go', (await live(page)) === 0);
const inNote = recordingsIn(note()).length;
check('what was recorded is kept: in the note, or beside the library', inNote === 1 || partBytes(profile) >= before, `${inNote}, ${partBytes(profile)} of ${before} bytes`); // prettier-ignore

rmSync(filler);
if (!inNote) {
  await press(page, 'Try again');
  check('once there is room, "Try again" puts it into its note', await until(() => recordingsIn(note()).length === 1, 15_000)); // prettier-ignore
}
await until(async () => (await page.locator('.save-state').textContent()) === 'All changes saved', 15_000);
const [chip] = recordingsIn(note());
const file = chip && fileOf(profile, chip.attrs.id);
check('its file is whole in the library', Boolean(file) && file.bytes.length === file.size && file.size >= before * 0.9, `${file?.size} of ${before}`); // prettier-ignore
check('and nothing is left aside', await until(() => parts(profile).length === 0), parts(profile).join());
check('the library is sound', ask(profile, 'PRAGMA integrity_check')[0].integrity_check === 'ok');
await app.close();
rmSync(profile, { recursive: true, force: true });
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
