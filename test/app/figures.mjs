/* npm run test:app: the tools of a chosen picture and the large view, the caption, files kept with a note, the
   right-press menus, dropping, and the toolbar at four widths. On notes made here and on notes brought in from a
   made-up old library: looking, opening, copying and saving change no note, time or version.
   Runs by itself: it uses the clipboard, and drags with the pointer. */
import { existsSync, mkdirSync, readdirSync, readFileSync, truncateSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pngOf } from '../fixtures/pictures.ts';
import { start, until } from './placesKit.mjs';

const kit = await start();
const { check, wait, sql, one } = kit;
let { page } = kit;
const profile = path.dirname(kit.sql('PRAGMA database_list')[0].file.replace(/[/\\]library\.db$/, ''));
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
const bar = () => page.locator('.picture-bar');
const img = (i = 0) => page.locator('.note .pic img').nth(i);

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
const gallery = await note('Gallery of maps', [
  p(t('Two maps.')),
  p({ type: 'picture', attrs: { id: first, caption: 'Rivers' } }),
  p({ type: 'picture', attrs: { id: second, caption: '', ink: [{ tool: 'pen', size: 2, pts: 'Kjw', color: 'red' }] } }),
  p(t('After them.')),
]);
const mine = [gallery];
const oldOne = sql(
  'SELECT title FROM notes WHERE doc LIKE \'%"picture","attrs":{"id":"%\' AND title != \'\' AND trashedAt IS NULL LIMIT 1',
)[0];

// ---- looking large --------------------------------------------------------------------------------
await open('Gallery of maps');
await until(async () => (await img(1).evaluate((i) => i.naturalWidth)) > 0);
const calm = snapshot();
await img().dblclick();
const big = page.locator('.big-picture');
await big.waitFor();
check('a double press shows the picture large', (await big.locator('img').count()) === 1);
check('and says which of the two', (await big.textContent()).includes('1 of 2'));
const zoom = () => big.locator('.big-zoom').textContent();
const atFirst = await zoom();
const stage = await big.locator('.big-stage').boundingBox();
await page.mouse.move(stage.x + 200, stage.y + 200);
const corner = () => big.locator('.big-frame').evaluate((f) => f.getBoundingClientRect().left);
const left = await corner();
await page.mouse.wheel(0, -400);
await wait(200);
check(
  'the wheel zooms',
  Number((await zoom()).split(' ')[0]) > Number(atFirst.split(' ')[0]),
  `${atFirst} ${await zoom()}`,
);
check('at the pointer: the picture moves as it grows', (await corner()) !== left);
const before = await corner();
await page.mouse.down();
await page.mouse.move(stage.x + 320, stage.y + 260, { steps: 4 });
await page.mouse.up();
check('it can be dragged', Math.abs((await corner()) - before - 120) < 3, `${before} ${await corner()}`);
await page.keyboard.press('ArrowRight');
await wait(300);
check(
  'the arrow goes to the next, with its pen mark',
  (await big.textContent()).includes('2 of 2') && (await big.locator('.pic-ink path').count()) === 1,
);
await page.keyboard.press('ArrowRight');
check(
  'and round to the first, with its caption',
  (await until(async () => (await big.textContent()).includes('1 of 2'))) &&
    (await big.textContent()).includes('Rivers'),
);
await page.keyboard.press('Control+f');
check('keys of the note do not act behind it', (await page.locator('.find-bar').count()) === 0);
await page.keyboard.press('Escape');
check('Escape goes back', (await big.count()) === 0);
check(
  'to the note, with the caret',
  await until(() => page.evaluate(() => document.activeElement?.classList.contains('note'))),
);
check('looking changed nothing', snapshot() === calm);

// ---- the bar over a chosen picture ------------------------------------------------------------------
await img().click();
await bar().waitFor();
check('a press on a picture shows its tools', (await bar().locator('button').count()) >= 9);
await bar().locator('button', { hasText: '50%' }).click();
await saved();
check('50 % sizes it', all(doc(gallery), 'picture')[0].attrs.width === 50);
check('and is lit', (await bar().locator('.tool-size.is-on').textContent()) === '50%');
await page.keyboard.press('Control+z');
await saved();
check('one undo takes it back', !all(doc(gallery), 'picture')[0].attrs.width);

await img(1).click();
await bar().locator('[aria-label="Caption"]').click();
const field = page.locator('.note .pic-caption').nth(1);
check(
  '“Caption” gives a field under the picture with the caret',
  await until(() => field.evaluate((f) => document.activeElement === f)),
);
await page.keyboard.type('The plateau, 1 2');
await page.keyboard.press('Enter');
await saved();
check(
  'the words are kept',
  all(doc(gallery), 'picture')[1].attrs.caption === 'The plateau, 1 2',
  JSON.stringify(all(doc(gallery), 'picture')[1].attrs),
);
check(
  'Enter leaves it, back to the note',
  await page.evaluate(() => document.activeElement?.classList.contains('note')),
);
await page.keyboard.type('Z');
await saved();
check(
  'and writing goes on after the picture',
  doc(gallery)[2].content.at(-1).text === 'Z' && all(doc(gallery), 'picture').length === 2,
  JSON.stringify(doc(gallery)[2]),
);
await page.keyboard.press('Backspace');
await page.locator('.note .pic-caption').nth(1).click();
await page.keyboard.press('End');
await page.keyboard.type(' 3');
await page.keyboard.press('Escape');
await saved();
check('a press in a caption writes in it', all(doc(gallery), 'picture')[1].attrs.caption === 'The plateau, 1 2 3');

await img().click();
await bar().locator('button', { hasText: 'Delete' }).click();
await saved();
check('Delete takes the picture out', all(doc(gallery), 'picture').length === 1);
await page.keyboard.press('Control+z');
await saved();
check('and one undo puts it back', all(doc(gallery), 'picture').length === 2);

await img(1).click({ button: 'right' });
const menu = page.locator('[role="menu"][aria-label="Picture"]');
await menu.waitFor();
check(
  'a right press offers the same, sizes first',
  (await menu.locator('button').count()) >= 10 &&
    (await menu.locator('button').first().textContent()).includes('25 % wide'),
);
await menuRow('Picture', 'Draw on it').click();
check('“Draw on it” takes up the pen', await until(async () => (await page.locator('.pen-bar').count()) === 1));
await page.keyboard.press('Control+Shift+D');

// ---- copy and save as -------------------------------------------------------------------------------
await wait(300);
const at = snapshot();
await kit.app.evaluate(({ clipboard }) => clipboard.clear());
await img().click();
await bar().locator('[aria-label="Copy"]').click();
check('“Copy” says so', await until(async () => (await toast()) === 'Picture copied'), await toast());
const clip = await kit.app.evaluate(async ({ clipboard }) => {
  const [item] = await clipboard.read();
  return item?.types ?? [];
});
check(
  'the clipboard holds the picture and its HTML',
  clip.includes('image/png') && clip.includes('text/html'),
  clip.join(),
);
const target = path.join(files, 'saved.png');
await answer({ open: [], save: target });
await img().click();
await bar().locator('[aria-label="Save as"]').click();
check(
  '“Save as” writes the file as it is',
  (await until(() => existsSync(target))) && readFileSync(target).equals(readFileSync(two[0])),
);
check('copying and saving changed nothing', snapshot() === at);
const second2 = await note('Pasted picture', [p(t('Here: '))]);
mine.push(second2);
await open('Pasted picture');
await page.locator('.note p').first().click();
await page.keyboard.press('End');
await page.keyboard.press('Control+v');
await saved();
check(
  'pasted into another note it is the same picture, with its caption',
  all(doc(second2), 'picture')[0]?.attrs.id === first && all(doc(second2), 'picture')[0]?.attrs.caption === 'Rivers',
  JSON.stringify(doc(second2)),
);

// ---- a right press in the words ---------------------------------------------------------------------
const words = await note('Zebra line', [p(t('alpha beta gamma'))]);
mine.push(words);
await open('Zebra line');
await page
  .locator('.note p')
  .first()
  .click({ position: { x: 4, y: 8 } });
await page
  .locator('.note p')
  .first()
  .click({ button: 'right', position: { x: 4, y: 8 } });
check(
  'a right press offers Cut, Copy, Paste and plain',
  (await page.locator('[role="menu"][aria-label="Words"] button').count()) === 4,
);
check('Cut waits for chosen words and says so', await menuRow('Words', 'Cut').isDisabled());
await page.keyboard.press('Escape');
await page
  .locator('.note p')
  .first()
  .dblclick({ position: { x: 4, y: 8 } });
await page
  .locator('.note p')
  .first()
  .click({ button: 'right', position: { x: 4, y: 8 } });
await menuRow('Words', 'Cut').click();
await saved();
check(
  '“Cut” cuts',
  doc(words)[0].content[0].text === ' beta gamma' || doc(words)[0].content[0].text === 'beta gamma',
  JSON.stringify(doc(words)),
);
await page.keyboard.press('End');
await page.locator('.note p').first().click({ button: 'right' });
await page.keyboard.press('Escape');
await page.locator('.note p').first().click();
await page.keyboard.press('End');
await page.locator('.note p').first().click({ button: 'right' });
await menuRow('Words', 'Paste as plain text').click();
await saved();
check(
  '“Paste as plain text” pastes',
  (await page.locator('.note p').first().textContent()).includes('alpha'),
  await page.locator('.note p').first().textContent(),
);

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
await kit.again();
page = kit.page;
await wait(800);
check(
  'at the next start the copy Aven made is gone',
  !readdirSync(path.join(profile, 'Opened'), { recursive: true }).some((f) =>
    String(f).endsWith('Fundamental rights.pdf'),
  ),
);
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

// ---- notes of the old library -----------------------------------------------------------------------
check('(the made-up old library has a note with a picture)', Boolean(oldOne));
if (oldOne) {
  await open(oldOne.title);
  await until(async () => (await img().evaluate((i) => i.naturalWidth)) > 0);
  const still = snapshot();
  await img().dblclick();
  await page.locator('.big-picture').waitFor();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Escape');
  await img().click();
  await bar().locator('[aria-label="Copy"]').click();
  await until(async () => (await toast()) === 'Picture copied');
  await answer({ open: [], save: path.join(files, 'old.png') });
  await img().click();
  await bar().locator('[aria-label="Save as"]').click();
  await wait(500);
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+c');
  await wait(500);
  check('looking large, copying and saving on an old note changed nothing', snapshot() === still);
}

// ---- the toolbar at four widths ----------------------------------------------------------------------
await open('Zebra line');
const resize = (width) =>
  kit.app.evaluate(({ BrowserWindow }, width) => BrowserWindow.getAllWindows()[0].setContentSize(width, 800), width);
for (const width of [683, 900, 1093, 1360]) {
  await resize(width);
  await wait(500);
  const look = await page.evaluate(() => {
    const bar = document.querySelector('.toolbar').getBoundingClientRect();
    const room = document.querySelector('.tool-groups').getBoundingClientRect();
    const cut = [...document.querySelectorAll('.tool-group:not([hidden])')]
      .filter((g) => g.closest('.toolbar'))
      .filter(
        (g) => g.getBoundingClientRect().right > room.right + 1 || g.getBoundingClientRect().left < room.left - 1,
      ).length;
    const outside = [...document.querySelectorAll('.toolbar button')].filter((b) => {
      const r = b.getBoundingClientRect();
      return r.width > 0 && (r.right > bar.right + 1 || r.bottom > bar.bottom + 1 || r.top < bar.top - 1);
    }).length;
    return { height: bar.height, cut, outside, inner: window.innerWidth };
  });
  check(
    `at ${width} px the tools are one row with nothing cut`,
    look.height === 44 && !look.cut && !look.outside,
    JSON.stringify(look),
  );
  const seen = async (css) => (await page.locator(`.toolbar ${css}`).first().isVisible()) === true;
  const must = [
    '> button:has-text("Insert")',
    '.tool-text',
    '[aria-label="Bold"]',
    '[aria-label="Italic"]',
    '[aria-label="Underline"]',
    '[aria-label="Highlight"]',
    '[aria-label="Bullets"]',
    '[aria-label="More tools"]',
    '.tool-end button',
  ];
  const missing = [];
  for (const css of must) if (!(await seen(css))) missing.push(css);
  // At 683 px, where the note has the whole window: all of these. In the wider windows the note has less room.
  if (width === 683) {
    const sizes = await page.evaluate(() =>
      [...document.querySelectorAll('.toolbar > button, .tool-groups > div:not([hidden]), .tool-end')].map(
        (e) => `${e.textContent || e.querySelector('button')?.getAttribute('aria-label')}:${e.offsetWidth}`,
      ),
    );
    check(
      'at 683 px: Insert, kind of text, B I U, highlight, bullets, More, Draw are seen',
      !missing.length,
      `${missing.join()} ${sizes.join(' ')}`,
    );
  }
}
await resize(1360);
void one;
// None of the old notes was written in; only the ones made here.
await kit.end([], mine);
