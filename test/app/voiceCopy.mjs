/* npm run test:app: recordings that travel. Those of a Drive folder of the old Aven come in and play, or say plainly
   that they cannot, and are never changed. A recording made here is in the safety copy and in the Drive copy, and
   comes back with "Bring back". A recording that is still running is in neither. All of it is made up. */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { clean, scratch, startApp, until } from './app.mjs';
import { filesIn, print, switchOn, waiting } from './driveKit.mjs';
import { ask } from './library.mjs';
import { FAKE_SOUND, fileOf, parts, record, recordingsIn, stop, times, watchTracks } from './voiceKit.mjs';

let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};
const dir = scratch();
const [first, second] = ['first', 'second'].map((n) => path.join(dir, n));
const drive = path.join(dir, 'My Drive');
const root = path.join(drive, 'Aven Library');
const old = path.join(dir, 'Aven Notes');

let app;
let page;
const trouble = [];
const start = async (profile) => {
  const run = await startApp(profile, { args: [FAKE_SOUND] });
  ({ app, page } = run);
  trouble.push(run.trouble);
};

// ---- a Drive folder of the old Aven ------------------------------------------------------------------
/** Two seconds of a tone, as the browser records it: no microphone is asked. */
const tone = (mime) =>
  page.evaluate(async (mime) => {
    if (!MediaRecorder.isTypeSupported(mime)) return null;
    const sound = new AudioContext();
    const out = sound.createMediaStreamDestination();
    const osc = sound.createOscillator();
    osc.connect(out);
    osc.start();
    const recorder = new MediaRecorder(out.stream, { mimeType: mime });
    const pieces = [];
    recorder.ondataavailable = (e) => pieces.push(e.data);
    const over = new Promise((done) => (recorder.onstop = done));
    recorder.start();
    await new Promise((done) => setTimeout(done, 2200));
    recorder.stop();
    await over;
    await sound.close();
    return [...new Uint8Array(await new Blob(pieces).arrayBuffer())];
  }, mime);
/** Two seconds of a tone as a WAV file, written here. */
function wav(seconds = 2, rate = 8000) {
  const data = Buffer.alloc(seconds * rate * 2);
  for (let i = 0; i < seconds * rate; i += 1) data.writeInt16LE(Math.round(8000 * Math.sin(i / 3)), i * 2);
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(rate, 24);
  head.writeUInt32LE(rate * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write('data', 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

await start(first);
const sounds = [
  ['webm', await tone('audio/webm;codecs=opus'), true],
  ['m4a', await tone('audio/mp4'), true],
  ['wav', wav(), true],
  // Not a sound at all, under the name of one.
  ['mp3', Buffer.alloc(3000, 9), false],
].filter(([, bytes]) => bytes);
process.stdout.write(`     tried: ${sounds.map(([ext]) => ext).join(', ')}\n`);
mkdirSync(path.join(old, 'notes'), { recursive: true });
mkdirSync(path.join(old, 'attachments'));
writeFileSync(path.join(old, 'sync-manifest.json'), '{}');
const idOf = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
for (const [n, [ext, bytes]] of sounds.entries()) {
  writeFileSync(path.join(old, 'attachments', `${idOf(n)}.${ext}`), Buffer.from(bytes));
  writeFileSync(path.join(old, 'notes', `Sound ${ext}--1a2b3c4${n}.md`), `---\nid: ${idOf(100 + n)}\ntitle: Sound ${ext}\nnotebook: Inbox\n---\n\n![Lecture ${ext}](attachments/${idOf(n)}.${ext})\n`); // prettier-ignore
}
const oldBytes = print(old);

await app.evaluate(({ dialog }, f) => {
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] });
}, old);
await page.keyboard.press('Control+,');
await page.locator('.set-groups .side-row', { hasText: 'Import and export' }).click();
await page.getByRole('button', { name: 'Choose folder' }).click();
const dialog = page.locator('.dialog.bring');
await dialog.getByRole('button', { name: 'Bring them in' }).click({ timeout: 60_000 });
await dialog.getByRole('button', { name: 'Start writing' }).click({ timeout: 60_000 });
await page.keyboard.press('Escape');
await until(async () => (await page.locator('.scrim').count()) === 0);
await page.locator('.side-label', { hasText: /^Notes$/ }).click();

const rows = () => ask(first, 'SELECT id, title, doc, rev, updatedAt FROM notes ORDER BY title');
const brought = rows();
for (const [ext, bytes, plays] of sounds) {
  const note = brought.find((n) => n.title === `Sound ${ext}`);
  const id = createHash('sha256').update(Buffer.from(bytes)).digest('hex').slice(0, 32);
  check(`${ext}: came with its name`, recordingsIn(JSON.parse(note.doc))[0]?.attrs.name === `Lecture ${ext}` && recordingsIn(JSON.parse(note.doc))[0]?.attrs.id === id); // prettier-ignore
  await page.locator(`.list-row[data-note="${note.id}"]`).click();
  await page.locator('.note .rec').waitFor();
  if (plays) {
    check(`${ext}: its length is found`, await until(async () => (await times(page))[1] >= 1, 15_000), await page.locator('.note .rec').textContent()); // prettier-ignore
    await page.locator('.note .rec-play').click();
    check(`${ext}: it plays`, await until(async () => (await times(page))[0] >= 1, 8000), await page.locator('.note .rec').textContent()); // prettier-ignore
  } else
    check(`${ext}: it says plainly that it cannot be played`, await until(async () => (await page.locator('.rec-trouble').textContent()).includes('Cannot be played here'), 10_000)); // prettier-ignore
}
await page.waitForTimeout(1200);
check('opening and playing them changed no note', JSON.stringify(rows()) === JSON.stringify(brought));
check('the Drive folder is the same to the byte', print(old) === oldBytes);
const kept = () =>
  ask(first, "SELECT id, size FROM files WHERE kind = 'recording' ORDER BY id").map((f) => {
    const folder = path.join(first, 'Library', 'files', f.id.slice(0, 2));
    const name = filesIn(folder).find((x) => x.startsWith(f.id));
    return `${f.id} ${createHash('sha256')
      .update(readFileSync(path.join(folder, name)))
      .digest('hex')
      .slice(0, 32)}`;
  });
check('and each file in the library holds its own bytes', kept().every((line) => line.split(' ')[0] === line.split(' ')[1]) && kept().length === sounds.length); // prettier-ignore

// ---- one recorded here, the safety copy and the Drive copy ---------------------------------------------
await page.evaluate(() => window.aven.call('createNote', [{ title: 'Mine', doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'own words' }] }] } }])); // prettier-ignore
await app.close();
mkdirSync(drive, { recursive: true });
switchOn(first, drive, 'library');
process.env.AVEN_DRIVES = dir;
await start(first);
await watchTracks(page);
await page.keyboard.press('Control+k');
await page.locator('.palette input').fill('Mine');
await page.locator('.palette-row', { hasText: 'Mine' }).first().click();
await page.waitForTimeout(500);
await page.locator('.note p').first().click();
await record(page);
await page.waitForTimeout(2500);
await page.evaluate(() => window.aven.ask('drive.again', []));
await until(() => waiting(first) === 0, 60_000);
await page.waitForTimeout(1000);
const during = readFileSync(
  path.join(
    first,
    'Recording',
    parts(first).find((n) => n.endsWith('.webm')),
  ),
);
const inCopy = () => filesIn(root).filter((f) => f.startsWith('_aven/files/'));
check(
  'while it runs, nothing of it is in the copy',
  inCopy().every((f) => !during.subarray(0, 64).equals(readFileSync(path.join(root, f)).subarray(0, 64)) || kept().some((k) => f.includes(k.split(' ')[0]))) && !filesIn(root).some((f) => f.includes('.part')), // prettier-ignore
);
await stop(page);
await page.waitForTimeout(800);
const [mine] = ask(first, "SELECT doc FROM notes WHERE title = 'Mine'");
const id = recordingsIn(JSON.parse(mine.doc))[0].attrs.id;
const file = fileOf(first, id);
await page.evaluate(() => window.aven.ask('drive.again', []));
await until(() => waiting(first) === 0 && filesIn(root).includes(`_aven/files/${id}.webm`), 60_000);
await page.waitForTimeout(1500);
check('it is in the Drive copy, to the byte', filesIn(root).includes(`_aven/files/${id}.webm`) && readFileSync(path.join(root, '_aven', 'files', `${id}.webm`)).equals(file.bytes)); // prettier-ignore
check('and no half file', !filesIn(root).some((f) => f.includes('.part')));

const copy = await page.evaluate(() => window.aven.ask('library.copyNow', []));
const db = new DatabaseSync(path.join(first, 'Library', 'backups', copy.name), { readOnly: true });
check('it is in the safety copy', db.prepare('SELECT count(*) AS n FROM files WHERE id = ?').get(id).n === 1);
db.close();
// The copy of the whole library is taken once a week: the notes and files there are enough to bring it back.
await app.close();

// ---- a new computer ----------------------------------------------------------------------------------
await start(second);
const back = page.locator('.dialog.bring');
await back.getByRole('button', { name: 'Look into it' }).click({ timeout: 30_000 });
await back.getByRole('button', { name: 'Bring back' }).click({ timeout: 30_000 });
await back.getByRole('button', { name: 'Start writing' }).click({ timeout: 60_000 });
const returned = fileOf(second, id);
check('"Bring back" brings the recording back, to the byte', returned?.kind === 'recording' && returned.bytes.equals(file.bytes) && returned.seconds === file.seconds && returned.name === file.name); // prettier-ignore
await page.keyboard.press('Control+k');
await page.locator('.palette input').fill('Mine');
await page.locator('.palette-row', { hasText: 'Mine' }).first().click();
await page.locator('.note .rec-play').click();
check('and it plays there', await until(async () => (await times(page))[0] >= 1, 8000));
await app.close();

const said = trouble.flat().filter((t) => !/404|ERR_|DEMUXER|FFmpeg|PipelineStatus/.test(t));
check('nothing complained', said.length === 0, said.join(' | ').slice(0, 600));
clean(dir);
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
