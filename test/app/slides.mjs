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
await page.keyboard.press('Control+v');
await until(() => sql('SELECT count(*) AS n FROM note_files WHERE noteId = ?', pasted)[0].n === 1, 10_000);
const file = sql('SELECT fileId FROM note_files WHERE noteId = ?', pasted)[0].fileId;
await page.waitForTimeout(700);
await until(async () => (await page.locator('.save-state').textContent()) === 'All changes saved');
const before = note(pasted);
const began = Date.now();
check('a pasted slide is read without a press, while it is being looked at', await wait(file));
process.stdout.write(`     read within ${Date.now() - began} ms of the save\n`);
let missed = await notFound(page, SLIDES.english.words, pasted);
check('each English word on it finds the note, as found in a picture', !missed.length, `not found: ${missed}`);
check('and reading it changed no word, time or revision of the note', note(pasted) === before);

for (const [what, title] of [
  ['hindi', 'Lecture two'],
  ['both', 'Lecture three'],
]) {
  const ids = await slideNote(app, page, SLIDES[what], title);
  const made = note(ids.note);
  check(`the ${what} slide is read`, await wait(ids.file));
  missed = await notFound(page, SLIDES[what].words, ids.note);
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
await app.close();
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
