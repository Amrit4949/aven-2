/* npm run test:app: the words in pictures, with the real reader. A made-up slide is pasted and then found by its
   words, in English and in Hindi; no note, time or revision changes by it; a picture of a note in the trash is not
   read; the app asks the internet for nothing; and the reader folder works by itself, outside the project. Words
   read from a picture are never printed: only which of the words looked for were not found, by number. */
import { fork } from 'node:child_process';
import { cpSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { clean, scratch, startApp, until } from './app.mjs';
import { ask } from './library.mjs';
import { notFound, slide, slideNote, SLIDES } from './slideKit.mjs';

let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};
const profile = scratch();
const log = path.join(profile, 'net.json');
const { app, page, trouble } = await startApp(profile, { args: [`--log-net-log=${log}`] });
const sql = (query, ...values) => ask(profile, query, ...values);
const read = (id) => sql('SELECT readAt, words FROM files WHERE id = ?', id)[0];
const wait = (id) => until(() => read(id)?.readAt !== null && read(id)?.readAt !== undefined, 90_000);
const note = (id) => JSON.stringify(sql('SELECT title, doc, text, rev, updatedAt FROM notes WHERE id = ?', id)[0]);

// Pasted with the keys, as a screenshot is.
const english = await slide(app, SLIDES.english);
await app.evaluate(async ({ clipboard, ClipboardItem }, data) => {
  const blob = new Blob([Buffer.from(data, 'base64')], { type: 'image/png' });
  await clipboard.write([new ClipboardItem({ 'image/png': blob })]);
}, english.toString('base64'));
const pasted = await page.evaluate(() =>
  window.aven
    .call('createNote', [{ title: 'Lecture one', doc: { type: 'doc', content: [{ type: 'paragraph' }] } }])
    .then((n) => n.id),
);
await page.keyboard.press('Control+k');
await page.locator('.palette input').fill('Lecture one');
await page.locator('.palette-row', { hasText: 'Lecture one' }).first().click();
await until(async () => (await page.locator('.note-title').inputValue()) === 'Lecture one');
await page.waitForTimeout(400);
await page.keyboard.press('Escape');
await page.locator('.note > *').last().click();
const began = Date.now();
await page.keyboard.press('Control+v');
await until(() => sql('SELECT count(*) AS n FROM note_files WHERE noteId = ?', pasted)[0].n === 1, 10_000);
const file = sql('SELECT fileId FROM note_files WHERE noteId = ?', pasted)[0].fileId;
await page.waitForTimeout(700);
await until(async () => (await page.locator('.save-state').textContent()) === 'All changes saved');
const before = note(pasted);
check('a pasted slide is read without a press, while it is being looked at', await wait(file));
process.stdout.write(`     saved and read ${Date.now() - began} ms after Ctrl+V\n`);
let missed = await notFound(page, SLIDES.english.words, pasted);
check('each English word on it finds the note, as found in a picture', !missed.length, `not found: ${missed}`);
check('and reading it changed no word, time or revision of the note', note(pasted) === before);

// "Copy text": from the right button on the picture. The words are on the clipboard and in the box.
await app.evaluate(({ clipboard }) => clipboard.clear());
await page.locator('.note .pic img').first().click({ button: 'right' });
await page.getByRole('menuitem', { name: 'Copy text' }).click();
const box = page.getByRole('dialog', { name: 'Words in this picture' });
const field = box.locator('textarea');
await field.waitFor();
const shown = await field.inputValue();
// Windows ends each line on its clipboard with two signs, as its programs expect.
const clip = () => app.evaluate(async ({ clipboard }) => (await clipboard.readText()).replaceAll('\r\n', '\n'));
check('“Copy text” shows the words read', shown.length > 20 && shown === read(file).words);
check('and puts them on the clipboard', await until(async () => (await clip()) === shown));
// Typed over: kept, found, and the note as it was. Hindi is typed too.
await field.press('Control+End');
await page.keyboard.type(' zyxcorrected शुद्धि');
await box.getByRole('button', { name: 'Done' }).click();
check('words typed over them are kept', await until(() => read(file).words.endsWith(' zyxcorrected शुद्धि')));
missed = await notFound(page, ['zyxcorrected', 'शुद्धि', 'equality'], pasted);
check('and found, with what was read', !missed.length, `not found: ${missed}`);
check('and the note is still as it was', note(pasted) === before);
// The bar over a chosen picture, and Escape, which throws what was typed away.
await page.locator('.note .pic img').first().click();
await page.locator('.picture-bar').getByRole('button', { name: 'Copy text' }).click();
await field.waitFor();
await field.press('Control+End');
await page.keyboard.type(' thrownaway');
await page.keyboard.press('Escape');
await page.waitForTimeout(600);
check('Escape closes the box and keeps nothing', (await box.count()) === 0 && !read(file).words.includes('thrownaway'));
// The large view: the box lies over it, its arrows move the caret and not the pictures, Escape leaves the view.
await page.locator('.note .pic img').first().dblclick();
await page.locator('.big-picture').getByRole('button', { name: 'Copy text' }).click();
await field.waitFor();
await field.press('ArrowLeft');
await page.keyboard.press('Escape');
check('over the large view Escape closes the box only', (await box.count()) === 0 && (await page.locator('.big-picture').count()) === 1); // prettier-ignore
await page.keyboard.press('Escape');
check('and then the view', await until(async () => (await page.locator('.big-picture').count()) === 0));

// A picture that was not read yet is read when it is asked for, with reading turned off.
const setting = page.getByRole('switch', { name: 'Read the words in pictures' });
const row = page.locator('.set-row', { has: setting });
const openWriting = async () => {
  await page.keyboard.press('Control+,');
  await page.getByRole('button', { name: 'Writing' }).click();
  await setting.waitFor();
};
const stored = () => sql("SELECT value FROM settings WHERE key = 'pictures'")[0]?.value;
await openWriting();
check('reading is on to begin with', (await setting.getAttribute('aria-checked')) === 'true');
await setting.click();
check('and the switch turns it off', await until(() => stored() === '{"read":false}'));
await page.keyboard.press('Escape');
const unread = await slideNote(app, page, { ...SLIDES.english, title: 'Asked for' }, 'Asked for');
await page.waitForTimeout(6000);
check('with reading turned off a new picture is left unread', read(unread.file).readAt === null);
await openWriting();
const counts = sql('SELECT count(readAt) AS read, count(*) - count(readAt) AS waiting FROM files f WHERE EXISTS (SELECT 1 FROM note_files u JOIN notes n ON n.id = u.noteId WHERE u.fileId = f.id AND n.trashedAt IS NULL)')[0]; // prettier-ignore
check('Settings says how many are read and how many wait', await until(async () => (await row.innerText()).includes(`${counts.read} read, ${counts.waiting} waiting`))); // prettier-ignore
check('and that nothing is sent', (await row.innerText()).includes('On this computer. Nothing is sent.'));
const answer = await page.evaluate((id) => window.aven.ask('picture.words', [id]), unread.file);
check('but it is read when its text is asked for', !answer.failed && answer.words.length > 20);
await setting.click();
check('the switch turns reading on again', await until(() => stored() === '{"read":true}'));
await page.keyboard.press('Escape');

// A picture that was not just put in waits for the computer to be left alone.
const idle = (seconds) =>
  app.evaluate(({ powerMonitor }, s) => {
    powerMonitor.getSystemIdleTime = () => s;
    powerMonitor.isOnBatteryPower = () => false;
  }, seconds);
const older = await slide(app, { ...SLIDES.english, title: 'Kept from before' });
const waiting = await page.evaluate(async (data) => {
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  // Kept the way the old notes come in, not the way a paste does.
  const file = await window.aven.call('addFile', [bytes, { kind: 'picture', mime: 'image/png', height: 620 }]);
  const picture = { type: 'paragraph', content: [{ type: 'picture', attrs: { id: file.id } }] };
  await window.aven.call('createNote', [{ title: 'Kept from before', doc: { type: 'doc', content: [picture] } }]);
  return file.id;
}, older.toString('base64'));
await page.waitForTimeout(7000);
check('a picture that waits is left while somebody is at the computer', read(waiting).readAt === null);
await idle(25);
check('and is read once it is left alone', await wait(waiting));
await idle(0);

// One with more than 25 million dots is made smaller first, away from the main process.
const huge = await slideNote(app, page, SLIDES.english, 'Poster');
await wait(huge.file);
await app.evaluate(() => {
  let last = Date.now();
  globalThis.busiest = 0;
  globalThis.ticking = setInterval(() => {
    const now = Date.now();
    globalThis.busiest = Math.max(globalThis.busiest, now - last);
    last = now;
  }, 5);
});
const poster = await page.evaluate(async () => {
  const canvas = document.createElement('canvas');
  canvas.width = 6000;
  canvas.height = 4500;
  const draw = canvas.getContext('2d');
  draw.fillStyle = '#fff';
  draw.fillRect(0, 0, 6000, 4500);
  draw.fillStyle = '#000';
  draw.font = '110px Arial';
  for (let y = 300; y < 4500; y += 500) draw.fillText('Parliament and the President of India', 300, y);
  const blob = await new Promise((done) => canvas.toBlob(done, 'image/png'));
  const file = await window.aven.ask('file.add', [new Uint8Array(await blob.arrayBuffer()), 'poster.png']);
  return (await window.aven.ask('picture.words', [file.id])).words.includes('Parliament');
});
const busiest = await app.evaluate(() => {
  clearInterval(globalThis.ticking);
  return globalThis.busiest;
});
check('a picture of 27 million dots is read', poster);
process.stdout.write(`     meanwhile the main process was busy for ${busiest} ms at most\n`);
check('and the main process was not held up by making it smaller', busiest < 400, `${busiest} ms`);

for (const [what, title] of [
  ['hindi', 'Lecture two'],
  ['both', 'Lecture three'],
]) {
  const ids = await slideNote(app, page, SLIDES[what], title);
  const made = note(ids.note);
  check(`the ${what} slide is read`, await wait(ids.file));
  missed = await notFound(page, SLIDES[what].words, ids.note);
  // For one run: the made-up slide as this machine drew it, to read it again elsewhere. Never what was read.
  if (missed.length && process.env.GITHUB_ACTIONS)
    process.stdout.write(`SLIDE ${what} ${ids.png.toString('base64')}\n`);
  check(`each word on it finds its note`, !missed.length, `not found: ${missed}`);
  check('and its note is as it was', note(ids.note) === made);
}

// One that stands only in the trash is not read, though one that comes in after it is.
const thrown = { trashedAt: Date.now() };
const gone = await slideNote(app, page, { ...SLIDES.english, title: 'Thrown away' }, 'Thrown away', thrown);
const after = await slideNote(app, page, { ...SLIDES.english, title: 'Kept' }, 'Kept');
await wait(after.file);
await page.waitForTimeout(6000);
check('a picture of a note in the trash is left unread', read(gone.file).readAt === null);

check('no error in the window', trouble.length === 0, trouble.join(' | ').slice(0, 600));
// Typed into the box, and the window closed with the box still open: the words are there all the same.
await page.keyboard.press('Control+k');
await page.locator('.palette input').fill('Lecture one');
await page.locator('.palette-row', { hasText: 'Lecture one' }).first().click();
await until(async () => (await page.locator('.note-title').inputValue()) === 'Lecture one');
await page.waitForTimeout(400);
await page.keyboard.press('Escape');
await page.locator('.note .pic img').first().click({ button: 'right' });
await page.getByRole('menuitem', { name: 'Copy text' }).click();
await field.waitFor();
await field.press('Control+End');
await page.keyboard.type(' typedatclosing');
const closed = app.waitForEvent('close');
await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
await closed;
check('words in the box are kept when Aven is closed on it', read(file).words.endsWith(' typedatclosing'));
await new Promise((r) => {
  setTimeout(r, 500);
});
const asked = [...readFileSync(log, 'utf8').matchAll(/"url":"((?:https?|wss?):[^"]+)"/g)].map((m) => m[1]);
check('nothing was asked of the internet while pictures were read', !asked.length, [...new Set(asked)].join('  '));

// The folder of the reader, copied away from the project: nothing it needs may be borrowed from node_modules.
const away = scratch();
cpSync('dist/ocr', path.join(away, 'ocr'), { recursive: true });
writeFileSync(path.join(away, 'slide.png'), english);
writeFileSync(
  path.join(away, 'port.cjs'),
  `const { EventEmitter } = require('node:events');
   process.parentPort = Object.assign(new EventEmitter(), { postMessage: (a) => {
     if (a.ready) return process.parentPort.emit('message', { data: { id: 'one', file: ${JSON.stringify(path.join(away, 'slide.png'))} } });
     process.send({ words: a.failed ? 0 : a.text.split(/\\s+/).filter(Boolean).length });
     setTimeout(() => process.exit(0), 50);
   } });`,
);
const alone = fork(path.join(away, 'ocr', 'reader.cjs'), [], {
  execArgv: ['--require', path.join(away, 'port.cjs')],
  cwd: away,
  silent: true,
});
const words = await new Promise((done) => {
  const late = setTimeout(() => done(0), 60_000);
  alone.on('message', (m) => {
    clearTimeout(late);
    done(m.words);
  });
  alone.on('exit', () => setTimeout(done, 100, 0));
});
alone.kill();
check('the reader folder reads by itself, away from the project', words > 10, `${words} words`);
clean(away);
clean(profile);
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
