/* npm run test:app: old pen marks on their words. It makes its own truth: made-up notes are laid out as the old
   app did, in each of its three ages and with other gaps between the lines, strokes are drawn at words it knows,
   and kept as old records. Then Aven places them, and each one is looked for on the words it was drawn for. */
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { tsImport } from 'tsx/esm/api';
import { clean, scratch, startApp, until } from './app.mjs';
import { ask, content, differs } from './library.mjs';
import { asOnWindows, lettersOf, oldFonts } from './oldFonts.mjs';

const {
  AGE_GAPS,
  asPhase02,
  drawByHand,
  drawOn,
  furtherOn,
  judge,
  madeNotes,
  otherGaps,
  readBody,
  strokeAt,
  writeFolder,
} = await tsImport('../fixtures/oldInkFolder.ts', import.meta.url);
let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};
const say = (line) => process.stdout.write(`     ${line}\n`);
const root = scratch();
say(`${process.platform}, the letters of the old page: ${oldFonts(root)}`);
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const pictures = { [id(901)]: [960, 540], [id(902)]: [400, 300] };
const sizes = Object.fromEntries(Object.entries(pictures).map(([k, [width, height]]) => [k, { width, height }]));

// ---- the truth -----------------------------------------------------------------------------------
const maker = await startApp(path.join(root, 'maker'));
await maker.app.evaluate(async ({ BrowserWindow }) => {
  const win = new BrowserWindow({ show: false, width: 1600, height: 1000, webPreferences: { sandbox: true } });
  await win.loadURL('aven://old-page/index.html');
  globalThis.truthPage = win.webContents;
});
const page = (...args) =>
  maker.app.evaluate(
    (_, code) => globalThis.truthPage.executeJavaScript(code),
    `oldPage.words(${args.map((a) => JSON.stringify(a)).join(',')})`,
  );
const letters = await maker.page.evaluate(lettersOf);
say(`one sentence in them is this wide: ${letters}`);
if (process.platform === 'win32' || process.env.AVEN_OLD_FONTS)
  check('the old page has letters as wide as Segoe UI and Georgia', asOnWindows(letters), letters);
// How much more a line, and how much more a gap between two paragraphs. The first is the layout as it is known.
const LAYOUTS = [[1, 1], [1.06, 1.06], [0.94, 0.94], [1.03, 0.97], [1, 1.06]]; // prettier-ignore
const cases = [];
const jobOf = (note, body, width = 760) => ({ doc: readBody(body), title: note.title, width, a4: false, font: null, size: null, strokes: [], sizes }); // prettier-ignore
for (const note of madeNotes(Object.keys(pictures)))
  for (const age of ['classic', 'clean', 'autumn'])
    for (const [line, gap] of LAYOUTS) {
      const known = line === 1 && gap === 1;
      const css = known ? '' : otherGaps(AGE_GAPS[age], line, gap);
      const { words } = await page(jobOf(note, note.body), age, css);
      const many = known ? { questions: 90, mixed: 45, hindi: 35 }[note.name] : 30;
      const kind = known ? 'known' : 'other';
      const n = cases.length;
      // On the layouts that are not known, every other note is drawn by hand.
      if (known || n % 2) cases.push({ ...note, id: id(n + 1), age, kind, ...drawOn(words, many, n + 1) });
      if (known || !(n % 2)) cases.push({ ...note, id: id(cases.length + 1), age, kind: known ? 'hand' : kind, byHand: true, ...drawByHand(words, many, n + 1) }); // prettier-ignore
    }
// Written in after the marks: one paragraph more, near the top or far down.
for (const note of madeNotes(Object.keys(pictures)))
  for (const at of [0.3, 0.75]) {
    const parts = note.body.split('\n\n');
    let k = Math.floor(parts.length * at);
    while (!/^[^#|\-!>*]{40}/.test(parts[k])) k += 1;
    const less = parts.filter((_, i) => i !== k).join('\n\n');
    const { words } = await page(jobOf(note, less), 'classic', '');
    const n = cases.length + 1;
    const { strokes, truth } = drawByHand(words, 60, n);
    cases.push({ ...note, id: id(n), age: 'classic', kind: 'written', byHand: true, strokes, truth: furtherOn(readBody(less), readBody(note.body), truth) }); // prettier-ignore
  }
// One on a wide sheet, with a stroke drawn on its first picture.
const wide = madeNotes(Object.keys(pictures))[1];
const laid = await page(jobOf(wide, wide.body, 1280), 'classic', '');
const onWide = { ...wide, id: id(500), width: 1280, ...drawOn(laid.words, 40, 500) };
const [box] = laid.pictures;
const onPicture = strokeAt(
  [0.3, 0.4, 0.5, 0.6].map((x) => [box.left + (box.right - box.left) * x, box.top + 60 + 90 * x]),
);
await maker.app.close();
const folder = path.join(root, 'Aven Notes');
writeFolder(folder, cases, pictures);
say(`${cases.length} notes with ${cases.reduce((sum, c) => sum + c.strokes.length, 0)} strokes`);

// ---- marks that wait since phase 02 ------------------------------------------------------------------
const profile = path.join(root, 'one');
mkdirSync(profile);
await asPhase02(folder, path.join(profile, 'Library'));
const rows = () => new Map(ask(profile, 'SELECT id, title, doc, rev, updatedAt FROM notes').map((n) => [n.id, n]));
const strokesKept = () => ask(profile, "SELECT oldId, record FROM legacy WHERE kind = 'pageInk' ORDER BY oldId").map((r) => r.record).join('\n'); // prettier-ignore
const was = rows();
const strokes = strokesKept();
const began = Date.now();
let run = await startApp(profile);
const settled = () => {
  const [row] = ask(profile, "SELECT value FROM settings WHERE key = 'oldInk'");
  return row ? JSON.parse(row.value).notes : {};
};
const toast = () => run.page.locator('.toast', { hasText: 'old notes are placed' });
check(
  'marks that came with an earlier Aven are placed at the first start',
  await until(async () => (await toast().count()) === 1, 240_000),
  `${Object.keys(settled()).length} of ${cases.length}`,
);
say(`placed in ${((Date.now() - began) / 1000).toFixed(1)} s`);

const now = rows();
const results = settled();
/** For each kind of note: strokes on the right words, strokes put on words, all strokes, notes sure, notes not sure. */
const KINDS = {
  known: 'layouts it knows, straight strokes',
  hand: 'layouts it knows, drawn by hand',
  other: 'layouts it does not know',
  written: 'written in after the marks',
};
const sum = Object.fromEntries(Object.keys(KINDS).map((k) => [k, { right: 0, put: 0, all: 0, sure: 0, not: 0 }]));
const poor = [];
const lost = [];
for (const c of cases) {
  const r = results[c.id];
  if (!r || r.lines + r.kept + r.pictured !== c.strokes.length || r.unread) lost.push(c.id);
  const s = sum[c.kind];
  s.all += c.strokes.length;
  if (r?.how !== 'real') {
    s.not += 1;
    continue;
  }
  const { right } = judge(JSON.parse(now.get(c.id).doc), c.strokes, c.truth, c.byHand, r.fit.lost);
  const put = r.lines + r.kept;
  s.right += right;
  s.put += put;
  s.sure += 1;
  if (right < put * 0.95) poor.push(`${c.name} ${c.age} ${c.kind} ${right} of ${put}`);
}
for (const [kind, words] of Object.entries(KINDS)) {
  const { right, put, all, sure, not } = sum[kind];
  say(`${words}: ${sure} notes sure, ${not} not; ${put} of ${all} strokes put on words, ${right} of them on the right ones`); // prettier-ignore
}
if (poor.length) say(`less than 95 of 100 in: ${poor.join('; ')}`);
check(
  'every note in a layout it knows is sure, if the strokes are straight',
  !sum.known.not,
  `${sum.known.not} are not`,
);
check('and has nearly all its strokes on the words', sum.known.put >= sum.known.all * 0.9);
check('so have most of those drawn by hand', sum.hand.sure >= 6, `${sum.hand.sure} of 9`);
for (const [kind, words] of Object.entries(KINDS))
  check(`of the strokes put on words 98 of 100 are right: ${words}`, sum[kind].right >= sum[kind].put * 0.98, `${sum[kind].right} of ${sum[kind].put}`); // prettier-ignore
check('no stroke is lost', !lost.length, lost.join());
check('the strokes themselves are in the library as they came', strokesKept() === strokes);
check(
  'the time of each note is the same, and its text before is in History',
  [...now.values()].every((n) => n.updatedAt === was.get(n.id).updatedAt) &&
    ask(profile, "SELECT count(*) AS n FROM versions WHERE why = 'before the old pen marks'")[0].n === cases.length,
);
const shown = cases.filter((c) => results[c.id]?.how === 'shown');
const shots = ask(profile, "SELECT width, height, size FROM files WHERE name = 'Old page'");
check(
  'a note that is not sure has its old words, and pictures of the old page',
  shown.length > 0 &&
    shown.every((c) => {
      const { content: blocks } = JSON.parse(now.get(c.id).doc);
      const [last, before] = [blocks.at(-1), JSON.parse(was.get(c.id).doc).content];
      return JSON.stringify(blocks.slice(0, -1)) === JSON.stringify(before) && last.attrs.bid === 'old-page';
    }) &&
    shots.length >= shown.length &&
    shots.every((s) => s.width >= 760 && s.height <= 1400 && s.size > 500),
  JSON.stringify(shots),
);
check('a safety copy was made first', readdirSync(path.join(profile, 'Library', 'backups')).some((n) => n.startsWith('before-pen-marks-'))); // prettier-ignore

// ---- what the person sees ------------------------------------------------------------------------
await run.page.locator('.toast button', { hasText: 'See report' }).click();
const dialog = run.page.locator('.dialog.bring');
const text = await dialog.innerText();
const real = Object.values(results).reduce((n, r) => n + r.lines, 0);
check(
  'the report has a line of its own for them',
  text.includes(`${cases.length} notes with pen marks: ${real.toLocaleString('en-IN')} pen lines made real, `) &&
    text.includes(`${shown.length} notes shown as pictures.`),
  text,
);
await run.app.evaluate(({ clipboard }) => clipboard.clear()); // shared with the other parts
await dialog.getByRole('button', { name: 'Copy report' }).click();
const copied = () => run.app.evaluate(({ clipboard }) => clipboard.readText());
await until(async () => (await copied()).includes('pen marks, note by note'));
const sent = await copied();
check('the report that can be sent has their numbers, and no id or title', sent.includes('score') && !cases.some((c) => sent.includes(c.id) || sent.includes(c.title)), sent); // prettier-ignore
await run.page.keyboard.press('Escape');
const open = async (c) => {
  await run.page.evaluate(() => window.getSelection()?.removeAllRanges());
  await run.page.locator('.side-label', { hasText: /^Notes$/ }).click();
  await run.page
    .locator('.list-row')
    .nth(cases.length - 1 - cases.indexOf(c))
    .click(); // the newest is on top
};
await open(cases[0]);
check(
  'the marks are real formatting in the window',
  await until(async () => (await run.page.locator('.note u[data-line]').count()) > 10),
);
await open(shown[0]);
const answer = run.page.locator('.note [data-type="details"]').last();
await answer.waitFor();
check('the old page is a hidden answer', (await answer.innerText()).includes('The old page with its pen marks'));

// ---- again ---------------------------------------------------------------------------------------
const settings = async () => {
  await run.page.keyboard.press('Control+,');
  await run.page.locator('.set-groups .side-row', { hasText: 'Import and export' }).click();
};
const notes = () => content(profile).filter((l) => !l.includes('"key":'));
const had = notes();
await settings();
await run.page.getByRole('button', { name: 'Place again' }).click();
check('they can be placed again', await until(async () => (await toast().count()) === 1, 240_000));
check('which gives the same notes, and nothing twice', notes().join('\n') === had.join('\n'), differs(had, notes()));

// The same folder is brought in once more, through the window.
await run.app.evaluate(({ dialog: d }, f) => {
  d.showOpenDialog = async () => ({ canceled: false, filePaths: [f] });
}, folder);
if (!(await run.page.locator('.set-groups').count())) await settings();
await run.page.getByRole('button', { name: 'Choose folder' }).click();
const bring = dialog.getByRole('button', { name: 'Bring them in' });
await bring.waitFor({ timeout: 20_000 });
await bring.click();
await dialog.getByText('Nothing new').waitFor({ timeout: 60_000 });
check('bringing the same notes in again changes nothing', notes().join('\n') === had.join('\n'), differs(had, notes()));
await run.page.keyboard.press('Escape');
await open(shown[0]);
await answer.locator('button').first().click(); // the arrow before the line: it must be there to be pressed
check('one press on its arrow shows the pictures', await until(() => answer.locator('.pic img').first().isVisible()));
check('nothing complained', !run.trouble.length, run.trouble.join('\n'));
await run.app.close();

// ---- the whole way through the window, and a picture that is gone ---------------------------------
const second = path.join(root, 'two');
run = await startApp(second);
const some = [...cases.filter((c) => c.kind === 'known' && c.name === 'mixed'), onWide];
const note = (c) => ({ id: c.id, title: c.title, body: c.body, createdAt: 1, updatedAt: 2, notebookId: 'nb-inbox', boxes: [], tags: [], kind: 'note' }); // prettier-ignore
const file = path.join(root, 'aven-export.json');
const facts = Object.entries(sizes).map(([k, s]) => ({ id: k, mime: 'image/png', ...s })); // no bytes: they are gone
const inks = some.map((c) => ({ id: `ink:${c.id}`, kind: 'pageInk', noteId: c.id, version: 1, width: c.width ?? 760, height: 1000, strokes: c === onWide ? [...c.strokes, onPicture] : c.strokes })); // prettier-ignore
writeFileSync(file, JSON.stringify({ format: 1, notes: some.map(note), notebooks: [], tasks: [], meta: {}, attachments: [...facts, ...inks] })); // prettier-ignore
await run.app.evaluate(({ dialog: d }, f) => {
  d.showOpenDialog = async () => ({ canceled: false, filePaths: [f] });
}, file);
await settings();
await run.page.getByRole('button', { name: 'Choose file' }).click();
const again = run.page.locator('.dialog.bring');
await again.getByRole('button', { name: 'Bring them in' }).click({ timeout: 20_000 });
await again.locator('.bring-good').waitFor({ timeout: 60_000 });
const report = await again.innerText();
check(
  'after bringing notes in, their marks are placed by themselves',
  report.includes('4 notes with pen marks: '),
  report,
);
const secondInk = JSON.parse(ask(second, "SELECT value FROM settings WHERE key = 'oldInk'")[0].value).notes;
const placed = some.map((c) => {
  const { doc } = ask(second, 'SELECT doc FROM notes WHERE id = ?', c.id)[0];
  const r = secondInk[c.id];
  return {
    right: judge(JSON.parse(doc), c.strokes, c.truth, false, r.fit.lost).right,
    put: r.lines + r.kept,
    all: c.strokes.length,
  };
});
const good = (p, onPictures = 0) => p.right >= (p.put - onPictures) * 0.98 - 1 && p.put >= p.all * 0.9;
check('also below pictures that are gone, whose size is known', placed.slice(0, -1).every((p) => good(p)), JSON.stringify(placed)); // prettier-ignore
check('and on a wide sheet', good(placed.at(-1), 1), JSON.stringify(placed.at(-1)));
const drawnOn = [];
const see = (n) => {
  if (n.attrs?.bid === 'old-page') return; // pictures of the page itself
  if (n.type === 'picture') drawnOn.push(n.attrs.ink?.map((s) => s.color).join() ?? '');
  n.content?.forEach(see);
};
see(JSON.parse(ask(second, 'SELECT doc FROM notes WHERE id = ?', onWide.id)[0].doc));
check('a stroke on a picture stays on that picture', drawnOn.join('|') === 'blue|', drawnOn.join('|'));
await run.app.close();

// ---- closed in the middle ------------------------------------------------------------------------
const third = path.join(root, 'three');
const few = path.join(root, 'few');
const part = cases.slice(0, 12);
mkdirSync(third);
writeFolder(few, part, pictures);
await asPhase02(few, path.join(third, 'Library'));
const count = () => {
  const [row] = ask(third, "SELECT value FROM settings WHERE key = 'oldInk'");
  return row ? Object.keys(JSON.parse(row.value).notes).length : 0;
};
run = await startApp(third);
await until(() => count() >= 3, 30_000);
const gone = run.app.waitForEvent('close');
await run.app.evaluate(({ BrowserWindow }) =>
  BrowserWindow.getAllWindows()
    .find((w) => w.isVisible())
    .close(),
);
await gone;
const half = count();
run = await startApp(third);
const whole = await until(() => count() === part.length, 60_000);
check(
  'closed in the middle, it goes on at the next start',
  half >= 3 && half < part.length && whole,
  `${half}, ${count()}`,
);
await run.page.waitForTimeout(500);
check(
  'and places no note twice',
  ask(third, "SELECT count(*) AS n FROM versions WHERE why = 'before the old pen marks'")[0].n === part.length,
);
await run.app.close();
clean(root);
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
