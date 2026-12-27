/* npm run test:app: printing as the owner meets it: Ctrl+P, the choices, "Save as PDF", and the PDF read back: every
   word in order, no line cut at a page's edge, answers as chosen, Hindi whole, nothing of this computer in the file,
   nothing asked of any address, and the library as it was. All of it is made up. With AVEN_LOOK it leaves pictures
   of the dialog and of the pages there. */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import path from 'node:path';
import { clean, fill, scratch, startApp, until } from './app.mjs';
import { everything } from './driveKit.mjs';
import { ask } from './library.mjs';
import { cut, dots, missing, pictures, readPdf, textOf, wordsOf } from './pdfKit.mjs';
import { call, everyKind, file, noPrinter, p, picture, printed, saveAs, SECRET, windows } from './printKit.mjs';

let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};
const dir = scratch();
const profile = path.join(dir, 'profile');
const out = path.join(dir, 'out');
const net = path.join(dir, 'net.json');
mkdirSync(out);
fill(profile);
const { app, page, trouble } = await startApp(profile, { args: [`--log-net-log=${net}`] });
await noPrinter(app);

// ---- the notes ---------------------------------------------------------------------------------------
const ids = {
  map: await picture(page, 900, 500, 'map.png'),
  tall: await picture(page, 300, 2400, 'tall.png'),
  sound: await file(page, 'lecture.webm', 'made-up sound'),
  paper: await file(page, 'Syllabus outline.pdf', 'made-up paper'),
};
const other = await call(page, 'createNote', { title: 'Panchayati raj', doc: { type: 'doc', content: [p('x')] } });
ids.other = other.id;
const doc = everyKind(ids);
const TITLE = 'Print test: रक्षा नीति';
const note = await call(page, 'createNote', { title: TITLE, doc });
await call(page, 'saveComment', note.id, {
  id: 'c-print',
  quote: 'and a comment',
  text: 'Ask the teacher about this.',
});
await call(page, 'saveComment', note.id, { id: 'c-hidden', quote: 'zorblat', text: 'A remark about the vexil.' });
const names = { [ids.other]: 'Panchayati raj' };
const open = async (title) => {
  await page.keyboard.press('Control+k');
  await page.locator('.palette input').fill(title);
  await page.locator('.palette-row', { hasText: title }).first().click();
  await until(async () => (await page.locator('.note-title').inputValue()) === title);
  await page.waitForTimeout(400);
  await page.keyboard.press('Escape');
};
// The words in the new pictures are read by themselves a moment later: the library is compared after that.
await until(
  () => ask(profile, "SELECT count(*) AS n FROM files WHERE mime = 'image/png' AND readAt IS NULL")[0].n === 0,
  90_000,
);
await open(TITLE);
await page.waitForTimeout(600);
const before = everything(profile);

// ---- the dialog ---------------------------------------------------------------------------------------
const dialog = page.locator('.print-dialog');
const pagesShown = async () => Number((await page.locator('.print-sheets').getAttribute('data-pages')) ?? 0);
const settled = async () => {
  await until(async () => (await pagesShown()) > 0, 30_000);
  await page.waitForTimeout(700);
  return pagesShown();
};
await page.keyboard.press('Control+p');
check('Ctrl+P opens the dialog', await until(async () => (await dialog.count()) === 1));
const shown = await settled();
check('nothing in the preview can be pressed', (await page.locator('.print-sheets a[href]').count()) === 0 && (await page.locator('.print-sheets input:not([tabindex="-1"])').count()) === 0); // prettier-ignore
const look = async (name) => {
  if (!process.env.AVEN_LOOK) return;
  for (const theme of ['light', 'paper', 'dark']) {
    await page.evaluate((x) => (document.documentElement.dataset.theme = x), theme);
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(process.env.AVEN_LOOK, `${name}-${theme}.png`) });
  }
  await page.evaluate(() => (document.documentElement.dataset.theme = 'light'));
};
await look('print-dialog');

/** Chooses, saves, and answers the PDF. */
const save = async (name, choose = async () => {}) => {
  if (!(await dialog.count())) {
    await page.keyboard.press('Control+p');
    await until(async () => (await dialog.count()) === 1);
    await settled();
  }
  await choose();
  await page.waitForTimeout(200);
  const to = path.join(out, `${name}.pdf`);
  await saveAs(app, to);
  await dialog.getByRole('button', { name: 'Save as PDF' }).click();
  check(`${name}: saved, and the dialog closes`, await until(async () => existsSync(to) && (await dialog.count()) === 0, 60_000)); // prettier-ignore
  const bytes = readFileSync(to);
  if (process.env.AVEN_LOOK) pictures(bytes, process.env.AVEN_LOOK, `page-${name}`);
  return { bytes, pdf: readPdf(bytes), to };
};
const radio = (group, name) => () => dialog.getByRole('radiogroup', { name: group }).getByRole('radio', { name }).click(); // prettier-ignore
const answers = (name) => radio('Hidden answers', name);
const headWords = wordsOf(TITLE);
const comment = wordsOf('and a comment Ask the teacher about this');

const all = await save('shown');
check('more than three pages', all.pdf.pages.length > 3, `${all.pdf.pages.length}`);
check(`the preview shows as many pages as the PDF has`, shown === all.pdf.pages.length, `${shown} and ${all.pdf.pages.length}`); // prettier-ignore
const want = [...headWords, ...printed(doc, 'shown', names)];
check('answers shown: every word is there, in order', missing(all.pdf, want) === null, `first missing: ${missing(all.pdf, want)}`); // prettier-ignore
check('the comment stands after the note', missing(all.pdf, [...want.slice(-3), ...comment]) === null);
check('no line reaches into a margin', cut(all.pdf) === 0, `${cut(all.pdf)} lines`);
// Not with a letter shape of this computer, whatever it has.
check('Hindi is drawn with the app’s own Noto Sans Devanagari', all.pdf.hindi.length > 0 && all.pdf.hindi.every((f) => f.includes('NotoSansDevanagari')), all.pdf.hindi.join(' ')); // prettier-ignore
check('the drawn pages are clean outside the margins', all.pdf.pages.every((_, i) => dots(all.bytes, i).outside === 0), all.pdf.pages.map((_, i) => dots(all.bytes, i).outside).join()); // prettier-ignore
const heads = all.pdf.pages.filter((pg) => pg.lines.some((l) => l.text.includes('Clauseheading'))).length;
const rowsAt = all.pdf.pages.filter((pg) => pg.lines.some((l) => /Row \d/.test(l.text))).length;
check('the head of the long table stands on each of its pages', rowsAt >= 2 && heads === rowsAt, `${heads} heads, ${rowsAt} pages with rows`); // prettier-ignore
check('each page has its number', all.pdf.pages.every((pg, i) => pg.lines.some((l) => l.text.trim() === String(i + 1) && l.y0 > pg.height - 60))); // prettier-ignore

// ---- what the file says of itself --------------------------------------------------------------------
const said = JSON.stringify(all.pdf.meta);
const raw = all.bytes.toString('latin1');
const user = userInfo().username;
const private_ = [dir, profile, 'aven://', 'file:', '/home/', 'Users\\', ...(user.length > 3 ? [user] : [])];
check('its title is the note’s', all.pdf.meta.Title === TITLE, said);
check(
  'nothing of this computer in what the file says of itself',
  private_.every((x) => !said.includes(x)),
  said,
);
check(
  'nor in its bytes',
  private_.every((x) => !raw.includes(x)),
  private_.filter((x) => raw.includes(x)).join(' '),
);
const links = [...raw.matchAll(/\/URI \(([^)]*)\)/g)].map((m) => m[1]);
check('its links lead only to the web', links.length > 0 && links.every((l) => l.startsWith('https://example.org/')), links.join(' ')); // prettier-ignore
const printedText = all.pdf.pages.flatMap((pg) => pg.lines.map((l) => l.text)).join(' ');
check(
  'nor in its words',
  private_.every((x) => !printedText.includes(x)),
);
check('a web picture that was not got is named, not fetched', printedText.includes('not kept here'));
check(
  'a script in a note is words on paper, and no script of the file',
  printedText.includes('window.ran') && !raw.includes('/JavaScript') && !raw.includes('javascript:'),
);

// ---- answers hidden, and at the end -------------------------------------------------------------------
const hidden = await save('hidden', answers('Hidden'));
const wantHidden = [...headWords, ...printed(doc, 'hidden', names)];
check('answers hidden: every other word is there', missing(hidden.pdf, wantHidden) === null, `first missing: ${missing(hidden.pdf, wantHidden)}`); // prettier-ignore
check(
  'and not one word of an answer',
  SECRET.every((w) => !textOf(hidden.pdf).includes(w)),
);
check(
  'nor a comment on the words of an answer',
  !textOf(hidden.pdf).includes('vexil') && textOf(all.pdf).includes('vexil'),
);
check('no line reaches into a margin', cut(hidden.pdf) === 0, `${cut(hidden.pdf)} lines`);

const end = await save('end', answers('At the end'));
const wantEnd = [...headWords, ...printed(doc, 'end', names)];
check('answers at the end: every word is there, in order', missing(end.pdf, wantEnd) === null, `first missing: ${missing(end.pdf, wantEnd)}`); // prettier-ignore
const endText = textOf(end.pdf);
const lastQuestion = endText.indexOf(wordsOf('The very last words of the note').join(''));
check('the answers stand after the last words of the note', lastQuestion > 0 && SECRET.every((w) => endText.indexOf(w) > lastQuestion)); // prettier-ignore
check('a comment on the words of an answer goes to the end with it', endText.indexOf('vexil') > lastQuestion);
check('each question is numbered, and so is its answer', ['Answer1', 'Answer2', 'Answer3'].every((w) => endText.split(w).length === 3)); // prettier-ignore
check('no line reaches into a margin', cut(end.pdf) === 0, `${cut(end.pdf)} lines`);

// ---- black, pen marks, letters ------------------------------------------------------------------------
const colours = (saved) => saved.pdf.pages.reduce((n, _p, i) => n + dots(saved.bytes, i).colour, 0);
const black = await save('black', async () => {
  await answers('Shown')();
  await radio('Ink', 'Black')();
});
check('in black no dot has a colour', colours(black) === 0, `${colours(black)} of ${colours(all)}`);
check('in colours many have one', colours(all) > 1000, `${colours(all)}`);
const big = await save('big', async () => {
  await radio('Ink', 'Colours')();
  await dialog.getByRole('button', { name: 'Letters: bigger' }).click();
  await dialog.getByRole('button', { name: 'Letters: bigger' }).click();
});
const height = (saved) => saved.pdf.pages.flatMap((pg) => pg.lines).find((l) => l.text.startsWith('The very last'));
check('bigger letters are bigger', height(big).y1 - height(big).y0 > (height(all).y1 - height(all).y0) * 1.1);
check('with 13 pt every word is still there, none cut', missing(big.pdf, want) === null && cut(big.pdf) === 0);

// ---- a file that is there is never written over ------------------------------------------------------
const first = readFileSync(all.to);
await page.keyboard.press('Control+p');
await settled();
check('the choices are remembered', (await dialog.getByRole('group', { name: 'Letters' }).innerText()).includes('13'));
await saveAs(app, all.to);
await dialog.getByRole('button', { name: 'Save as PDF' }).click();
await until(async () => readdirSync(out).includes('shown (2).pdf') && (await dialog.count()) === 0, 60_000);
check('the same name again becomes “ (2)”', readdirSync(out).includes('shown (2).pdf'), readdirSync(out).join());
check('and the first file is as it was', readFileSync(all.to).equals(first));

// ---- folders that are never written into -------------------------------------------------------------
const oldFolder = path.join(dir, 'My Drive', 'Aven Notes');
const copyFolder = path.join(dir, 'My Drive', 'Aven Library');
mkdirSync(oldFolder, { recursive: true });
mkdirSync(path.join(copyFolder, '_aven'), { recursive: true });
writeFileSync(path.join(copyFolder, '_aven', 'about.json'), '{"app":"Aven","format":1,"libraryId":"made-up"}');
for (const [folder, words] of [
  [oldFolder, 'old Aven'],
  [copyFolder, 'copy of your notes'],
  [path.join(profile, 'Library'), 'own folder'],
]) {
  await page.keyboard.press('Control+p');
  await settled();
  await saveAs(app, path.join(folder, 'here.pdf'));
  await dialog.getByRole('button', { name: 'Save as PDF' }).click();
  const told = await until(async () => (await page.locator('.toast').innerText().catch(() => '')).includes(words), 20_000); // prettier-ignore
  check(`nothing is written where it may not be, and why is said (${words})`, told && !existsSync(path.join(folder, 'here.pdf'))); // prettier-ignore
  await page.keyboard.press('Escape');
  await until(async () => (await dialog.count()) === 0);
}

// ---- paper --------------------------------------------------------------------------------------------
await page.keyboard.press('Control+p');
await settled();
await dialog.getByRole('button', { name: 'Print', exact: true }).click();
const sent = await until(async () => (await app.evaluate(() => globalThis.sent.length)) === 1, 30_000);
check(
  '“Print” sends the pages to the printer’s dialog',
  sent && (await until(async () => (await dialog.count()) === 0)),
);
check('the print page is closed after its job', await until(async () => (await windows(app)) === 1), `${await windows(app)}`); // prettier-ignore

// ---- a notebook, from its menu -------------------------------------------------------------------------
const [polity] = ask(profile, "SELECT id FROM notebooks WHERE name = 'Polity'");
await page
  .locator('.side-row', { has: page.locator('.side-label', { hasText: /^Polity$/ }) })
  .click({ button: 'right' });
await page.getByRole('menuitem', { name: 'Print or save as PDF' }).click();
await until(async () => (await dialog.count()) === 1);
await settled();
const inBook = ask(profile, 'SELECT title FROM notes WHERE notebookId = ? AND trashedAt IS NULL', polity.id);
check('the dialog of a notebook offers its list in front', (await dialog.getByRole('switch', { name: 'List of notes in front' }).count()) === 1); // prettier-ignore
await saveAs(app, path.join(out, 'polity.pdf'));
await dialog.getByRole('button', { name: 'Save as PDF' }).click();
await until(async () => existsSync(path.join(out, 'polity.pdf')) && (await dialog.count()) === 0, 60_000);
const bookBytes = readFileSync(path.join(out, 'polity.pdf'));
const bookPdf = readPdf(bookBytes);
check(
  'the links of the list in front lead inside the file, not to the app',
  !bookBytes.toString('latin1').includes('aven:'),
);
const front = bookPdf.pages[0].lines.map((l) => l.text).join(' ');
check('the list stands on the first page, and each note after it', bookPdf.pages.length > inBook.length && inBook.every((n) => !n.title || front.includes(n.title)), `${bookPdf.pages.length} pages, ${inBook.length} notes`); // prettier-ignore
check('the PDF is named after the notebook', bookPdf.meta.Title === 'Polity', bookPdf.meta.Title);
check('no line reaches into a margin', cut(bookPdf) === 0, `${cut(bookPdf)} lines`);

// ---- a note with nothing in it yet ---------------------------------------------------------------------
await page.keyboard.press('Control+n');
await page.waitForTimeout(500);
await page.keyboard.press('Control+p');
await until(async () => (await dialog.count()) === 1);
const greyed = () => dialog.getByRole('button', { name: 'Save as PDF' }).isDisabled();
check('an empty new note says there is nothing to print', (await until(async () => greyed())) && (await dialog.innerText()).includes('nothing to print')); // prettier-ignore
await page.keyboard.press('Escape');
await until(async () => (await dialog.count()) === 0);
await page.locator('.side-row', { hasText: /^Notes/ }).first().click(); // prettier-ignore

// ---- nothing changed, nothing asked ------------------------------------------------------------------
await page.waitForTimeout(800);
check('the library is as it was before the first print', everything(profile) === before);
check('no errors in the window', trouble.length === 0, trouble.join('\n'));
await app.close();
await new Promise((r) => {
  setTimeout(r, 500);
});
const asked = [...readFileSync(net, 'utf8').matchAll(/"url":"((?:https?|wss?):[^"]+)"/g)].map((m) => m[1]);
check('no address was asked for', asked.length === 0, asked.join(' '));
clean(dir);
process.exit(bad ? 1 : 0);
