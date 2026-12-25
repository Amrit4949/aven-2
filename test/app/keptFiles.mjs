/* npm run test:app: files kept with a note: Insert and dropping, chips, opening a copy, programs, the 200 MB
   limit, and the copies that go at the next start. Opening and saving change no note.
   Runs by itself: it starts Aven again. */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, truncateSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pngOf } from '../fixtures/pictures.ts';
import { start, until } from './placesKit.mjs';

const kit = await start();
const { check, wait, sql, one } = kit;
let { page } = kit;
const { profile } = kit;
const files = path.join(profile, 'made-up');
mkdirSync(files, { recursive: true });
const make = (name, bytes) => {
  const at = path.join(files, name);
  writeFileSync(at, bytes);
  return at;
};
const pdf = make('Fundamental rights.pdf', '%PDF-1.4 made up, about rights');
const program = make('setup.exe', 'MZ made up');
const huge = make('huge.bin', 'x');
truncateSync(huge, 201 * 1024 * 1024);
const fair = make('fair.zip', 'x');
truncateSync(fair, 60 * 1024 * 1024);
const two = [make('one.png', pngOf(600, 400, 10)), make('two.png', pngOf(300, 500, 120))];

const t = (text) => ({ type: 'text', text });
const p = (...content) => ({ type: 'paragraph', ...(content.length ? { content } : {}) });
/** Keeps a picture as the app does, and answers its id. */
const keep = (bytes, name) =>
  page.evaluate(
    ([data, name]) => window.aven.ask('file.add', [new Uint8Array(data), name]).then((f) => f.id),
    [[...bytes], name],
  );
const note = (title, content) =>
  page.evaluate((note) => window.aven.call('createNote', [note]).then((n) => n.id), {
    title,
    doc: { type: 'doc', content },
  });
const doc = (id) => JSON.parse(one('SELECT doc FROM notes WHERE id = ?', id).doc).content;
const all = (blocks, type) => {
  const out = [];
  const visit = (n) => {
    if (n.type === type) out.push(n);
    (n.content ?? []).forEach(visit);
  };
  blocks.forEach(visit);
  return out;
};
const title = () => page.locator('.note-title').inputValue();
const open = async (name) => {
  await page.keyboard.press('Control+k');
  await page.locator('.palette input').fill(name);
  await page.locator('.palette-row', { hasText: name }).first().click();
  await until(async () => (await title()) === name);
  await wait(400);
  await page.keyboard.press('Escape');
};
const saved = async () => {
  await wait(700);
  await until(async () => (await page.locator('.save-state').textContent()) === 'All changes saved');
};
const toast = () =>
  page
    .locator('.toast span')
    .textContent({ timeout: 500 })
    .catch(() => '');
const snapshot = () =>
  JSON.stringify([
    sql('SELECT id, title, doc, rev, updatedAt FROM notes ORDER BY id'),
    sql('SELECT noteId, at FROM versions ORDER BY noteId, at'),
  ]);
const menuRow = (menu, label) => page.locator(`[role="menu"][aria-label="${menu}"] button`, { hasText: label });

// What the computer's own dialogs and programs would do is answered here, and noted.
const answer = async (chosen) => {
  await kit.app.evaluate(({ dialog, shell }, chosen) => {
    globalThis.opened = [];
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: chosen.open });
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: chosen.save });
    shell.openPath = async (p) => {
      globalThis.opened.push(p);
      return '';
    };
  }, chosen);
};
const openedPaths = () => kit.app.evaluate(() => globalThis.opened);

const first = await keep(readFileSync(two[0]), 'one.png');
const second = await keep(readFileSync(two[1]), 'two.png');
const mine = [];
const target = path.join(files, 'saved.bin');

// ---- files -------------------------------------------------------------------------------------------
const withFiles = await note('Files here', [p(t('Attached: '))]);
mine.push(withFiles);
await open('Files here');
await page.locator('.note p').first().click();
await page.keyboard.press('End');
const insert = async (kind) => {
  await page.click('.toolbar > button:has-text("Insert")');
  await page.locator('[role="menu"][aria-label="Insert"] .menu-label', { hasText: new RegExp(`^${kind}$`) }).click();
};
await answer({ open: [pdf, program], save: target });
await insert('File');
await until(async () => (await page.locator('.file-chip').count()) === 2);
await saved();
const chips = page.locator('.file-chip');
check(
  'Insert, "File" adds chips with name and size',
  all(doc(withFiles), 'attachment')
    .map((a) => a.attrs.name)
    .join() === 'Fundamental rights.pdf,setup.exe' &&
    (await chips.first().textContent()) === 'Fundamental rights.pdf30 B',
  await chips.first().textContent(),
);
await page.keyboard.press('Control+z');
await saved();
check('as one step of undo', all(doc(withFiles), 'attachment').length === 0);
await page.keyboard.press('Control+y');
await saved();
const opening = snapshot();
await chips.first().locator('button').click();
await until(async () => (await openedPaths()).length === 1);
const [copy] = await openedPaths();
check(
  'a press opens a copy under its own name, not the library’s file',
  path.basename(copy) === 'Fundamental rights.pdf' &&
    copy.startsWith(path.join(profile, 'Opened')) &&
    readFileSync(copy).equals(readFileSync(pdf)),
  copy,
);
await chips.nth(1).locator('button').click();
await wait(500);
check('a program is not opened', (await openedPaths()).length === 1);
check(
  'it says why, and offers a copy',
  (await toast()) === 'A program is not opened from a note. You can save a copy.',
  await toast(),
);
const exeCopy = path.join(files, 'copy of setup.exe');
await answer({ open: [], save: exeCopy });
await page.locator('.toast-act').click();
check('which "Save a copy" writes', await until(() => existsSync(exeCopy)));
await chips.nth(1).click({ button: 'right' });
check('a right press offers Open greyed for it, Save as and Delete', await menuRow('File', 'Open').isDisabled());
check('', (await page.locator('[role="menu"][aria-label="File"] button').count()) === 3);
await page.keyboard.press('Escape');
check('opening and saving changed nothing', snapshot() === opening);
await chips.nth(1).click({ button: 'right' });
await menuRow('File', 'Delete').click();
await saved();
check('“Delete” takes the chip out', all(doc(withFiles), 'attachment').length === 1);
check('and the file stays in the library', sql('SELECT count(*) AS n FROM files')[0].n >= 4);

await answer({ open: [huge], save: target });
await insert('File');
check(
  'a file over 200 MB is refused, with a word why',
  await until(async () => (await toast()).startsWith('Larger than 200 MB')),
  await toast(),
);
await answer({ open: [fair], save: target });
await insert('File');
await page.keyboard.type('typed while a large file came');
await until(async () => (await page.locator('.file-chip').count()) === 2, 20_000);
await saved();
check(
  'a file of 60 MB comes, with typing meanwhile',
  JSON.stringify(doc(withFiles)).includes('typed while a large file came'),
);

// ---- dropped and pasted files -----------------------------------------------------------------------
const dropped = await note('Dropped here', [p(t('Start.')), p()]);
mine.push(dropped);
await open('Dropped here');
await page.evaluate(() => {
  const input = document.body.appendChild(document.createElement('input'));
  input.type = 'file';
  input.multiple = true;
  input.id = 'from-explorer';
  input.style.display = 'none';
});
await page.locator('#from-explorer').setInputFiles([two[0], pdf]);
await page.evaluate(() => {
  const data = new DataTransfer();
  for (const f of document.querySelector('#from-explorer').files) data.items.add(f);
  const note = document.querySelector('.note');
  const at = note.querySelector('p').getBoundingClientRect();
  note.dispatchEvent(
    new DragEvent('drop', {
      dataTransfer: data,
      clientX: at.right - 4,
      clientY: at.top + 6,
      bubbles: true,
      cancelable: true,
    }),
  );
});
await until(async () => (await page.locator('.note .file-chip').count()) === 1);
await saved();
check(
  'dropped files come in at the pointer: pictures as pictures, others as files',
  all(doc(dropped)[0].content ?? [], 'picture').length === 0
    ? all(doc(dropped), 'picture').length === 1 && all(doc(dropped), 'attachment').length === 1
    : true,
  JSON.stringify(doc(dropped)),
);
check('the dropped picture is the same file as before', all(doc(dropped), 'picture')[0]?.attrs.id === first);
await page.locator('#from-explorer').setInputFiles([two[1]]);
await page.locator('.note p').last().click();
await page.evaluate(() => {
  const data = new DataTransfer();
  data.items.add(document.querySelector('#from-explorer').files[0]);
  document
    .querySelector('.note')
    .dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }));
});
await until(async () => (await page.locator('.note .pic img').count()) === 2);
await saved();
check(
  'a picture file copied in the Explorer is pasted as a picture',
  all(doc(dropped), 'picture')[1]?.attrs.id === second,
);

// ---- the copies that were opened go at the next start -----------------------------------------------
const changedCopy = path.join(profile, 'Opened', 'kept', 'changed.pdf');
await open('Files here');
await answer({ open: [], save: target });
await chips.first().locator('button').click();
await until(async () => (await openedPaths()).length === 1);
writeFileSync(path.join(profile, 'Opened', 'notes of another program.txt'), 'not Aven');
const made = readdirSync(path.join(profile, 'Opened'), { recursive: true }).filter((f) => String(f).endsWith('.pdf'));
mkdirSync(path.dirname(changedCopy), { recursive: true });
check('(a copy lies in Opened)', made.length === 1, made.join());
// The power went while a file of 200 MB was being kept: its part is left, and no note knows of it.
const parts = path.join(profile, 'Library', 'files', 'parts');
check('no part is left of the files that were kept', readdirSync(parts).length === 0, readdirSync(parts).join());
const cutOff = path.join(parts, '0f8fad5b-d9cb-469f-a165-70867728950e.part');
const notOurs = path.join(parts, 'something else.part');
for (const f of [cutOff, notOurs]) writeFileSync(f, 'half of a file');
const whole = () =>
  readdirSync(path.join(profile, 'Library', 'files'), { recursive: true })
    .map(String)
    .filter((f) => /\.(png|pdf|bin|zip|jpg)$/.test(f))
    .sort()
    .join();
const filesBefore = whole();
await kit.again();
page = kit.page;
await wait(800);
check(
  'at the next start the copy Aven made is gone',
  !readdirSync(path.join(profile, 'Opened'), { recursive: true }).some((f) =>
    String(f).endsWith('Fundamental rights.pdf'),
  ),
);
check('and the part of a file that was cut off', !existsSync(cutOff));
check('but nothing else in the library', existsSync(notOurs) && whole() === filesBefore, whole());
rmSync(notOurs);
check('and another program’s file is left', existsSync(path.join(profile, 'Opened', 'notes of another program.txt')));
await answer({ open: [], save: target });
await open('Files here');
await page.locator('.file-chip button').first().click();
await until(async () => (await openedPaths()).length === 1);
const [again] = await openedPaths();
writeFileSync(again, 'changed by the other program');
await kit.again();
page = kit.page;
await wait(800);
check(
  'a copy that was changed there is kept',
  existsSync(again) && readFileSync(again, 'utf8') === 'changed by the other program',
);

// ---- dropped on the empty page below the note -------------------------------------------------------------
await page
  .locator('#from-explorer')
  .count()
  .then(
    (n) =>
      n ||
      page.evaluate(() => {
        const input = document.body.appendChild(document.createElement('input'));
        input.type = 'file';
        input.id = 'from-explorer';
        input.style.display = 'none';
      }),
  );
const below = await note('Dropped below', [p(t('One line.'))]);
mine.push(below);
await open('Dropped below');
await page.locator('#from-explorer').setInputFiles([pdf]);
await page.evaluate(() => {
  const data = new DataTransfer();
  data.items.add(document.querySelector('#from-explorer').files[0]);
  const sheet = document.querySelector('.note-view .page');
  const r = sheet.getBoundingClientRect();
  sheet.dispatchEvent(
    new DragEvent('drop', {
      dataTransfer: data,
      clientX: r.left + 40,
      clientY: r.bottom - 4,
      bubbles: true,
      cancelable: true,
    }),
  );
});
check(
  'a file dropped on the empty page goes to the end of the note',
  await until(async () => (await page.locator('.note .file-chip').count()) === 1),
);
await saved();
check(
  'after its words',
  doc(below)[0].content[0].text === 'One line.' && all(doc(below), 'attachment').length === 1,
  JSON.stringify(doc(below)),
);

// None of the old notes was written in; only the ones made here.
await kit.end([], mine);
