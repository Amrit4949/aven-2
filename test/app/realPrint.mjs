/* Runs only when REAL_NOTES names a folder shaped like the old Aven's copy in Drive, like `realVoice.mjs`. It brings
   a copy of it into a scratch library through the window, turns the answer tables of each live note into hidden
   answers (as `realAnswers.mjs` does), and then, for each live note: a PDF with the answers shown, hidden and at the
   end, each read back (every word in order, answers gone or after the last question, no line cut at a page's edge),
   and Markdown out and read back. Then "Everything", and "Bring back" from it into a new library. It prints numbers
   and fixed words only: no title, no word, no id, no path and no address, not even when something goes wrong. The
   folder is only read, and every PDF stays in the scratch folder and goes with it. */
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { tsImport } from 'tsx/esm/api';
import { clean, scratch, startApp } from './app.mjs';
import { compareBack, everything, print, wrongIn } from './driveKit.mjs';
import { ask } from './library.mjs';
import { cut, dots, letters, missing, readPdf, textOf, wordsOf } from './pdfKit.mjs';
import { chooseFolder, printed, saveAs } from './printKit.mjs';

const from = process.env.REAL_NOTES;
const say = (line) => process.stdout.write(`${line}\n`);
if (!from || !existsSync(from)) {
  say('REAL_NOTES is not set: passed over');
  process.exit(0);
}
// The words of an error may name a file or a note: only its kind is ever said.
for (const kind of ['uncaughtException', 'unhandledRejection']) {
  process.removeAllListeners(kind);
  process.on(kind, (e) => {
    say(`it went wrong outside a step (${e instanceof Error ? e.name : 'error'})\n1 BAD`);
    process.exit(1);
  });
}

let bad = 0;
let doing = 'starting Aven';
const wrong = (what) => {
  bad += 1;
  say(`  BAD: ${what}`);
};
const yes = (ok) => (ok ? 'yes' : 'NO');
const root = scratch();
const profile = path.join(root, 'one');
const second = path.join(root, 'two');
const out = path.join(root, 'out');
let app = null;
let page = null;
const troubles = [];
const asked = [];
const logs = [];
const start = async (which) => {
  const log = path.join(root, `net-${logs.length}.json`);
  logs.push(log);
  const run = await startApp(which, { args: [`--log-net-log=${log}`] });
  ({ app, page } = run);
  troubles.push(run.trouble);
};
const shut = async () => {
  await app.close();
  app = null;
  await new Promise((r) => {
    setTimeout(r, 500);
  });
  const log = logs.at(-1);
  if (existsSync(log))
    asked.push(...[...readFileSync(log, 'utf8').matchAll(/"url":"((?:https?|wss?):[^"]+)"/g)].map((m) => m[1]));
};
const wait = (ms) => page.waitForTimeout(ms);
/** Waits without a word: the report of a time that ran out could show the window. */
const soon = async (fn, ms = 8000) => {
  for (const end = Date.now() + ms; Date.now() < end; await wait(100)) if (await fn()) return true;
  return false;
};
const sql = (query, ...values) => ask(profile, query, ...values);
const docOf = (id) => JSON.parse(sql('SELECT doc FROM notes WHERE id = ?', id)[0].doc);
const toast = () => page.locator('.toast').innerText().catch(() => ''); // prettier-ignore

/** The words of each hidden answer of a note, without those of answers inside it: a stretch of its first letters. */
const answersOf = (doc) => {
  const found = [];
  const inner = (n, to) => {
    if (n.type === 'details') return to;
    if (n.type === 'text') to.push(n.text);
    n.content?.forEach((c) => inner(c, to));
    return to;
  };
  const walk = (n) => {
    if (n.type === 'details') found.push(letters((n.content?.[1]?.content ?? []).flatMap((c) => inner(c, [])).join(' ')).slice(0, 30)); // prettier-ignore
    n.content?.forEach(walk);
  };
  walk(doc);
  return found;
};

/** One PDF of a note under one choice for its answers, as the print call makes it. */
const pdfOf = async (id, answers, name) => {
  const to = path.join(out, `${name}.pdf`);
  await saveAs(app, to);
  const done = await page.evaluate(
    ([ids, options]) => window.aven.ask('print.pdf', [ids, options]),
    [[id], { size: 11, answers, marks: true, black: false, list: true }],
  );
  if (done.how !== 'saved') return null;
  const bytes = readFileSync(to);
  return { bytes, pdf: readPdf(bytes) };
};

/** How many pages the dialog shows for the open note; 0 if it did not come. */
const previewPages = async () => {
  await page.keyboard.press('Control+p');
  const sheets = page.locator('.print-sheets');
  const came = await soon(async () => Number((await sheets.getAttribute('data-pages').catch(() => '0')) ?? 0) > 0, 60_000); // prettier-ignore
  await wait(1000);
  const pages = came ? Number(await sheets.getAttribute('data-pages')) : 0;
  await page.keyboard.press('Escape');
  await page.locator('.print-dialog').waitFor({ state: 'detached' });
  return pages;
};

/** The note as Markdown from its ⋯ into a folder of its own; null if it did not come. */
const markdownOf = async (name) => {
  const folder = path.join(out, name);
  mkdirSync(folder);
  await chooseFolder(app, folder);
  // Only this export's own message says that its file is whole: one of the note before may still stand.
  await soon(async () => !(await toast()).includes('Exported'), 15_000);
  await page.getByRole('button', { name: 'Note options' }).click();
  await page.getByRole('menuitem', { name: 'Export as Markdown' }).click();
  const made = () => readdirSync(folder).find((f) => f.endsWith('.md'));
  const said = await soon(async () => (await toast()).includes('Exported') && Boolean(made()), 60_000);
  const file = said ? made() : undefined;
  return file ? readFileSync(path.join(folder, file), 'utf8') : null;
};

/** Waits until the old pen marks are placed and the pictures' words read: they change the library by themselves. */
const settled = async () => {
  await soon(async () => (await page.evaluate(() => window.aven.ask('ink.waiting', []))) === 0, 300_000);
  await soon(
    async () => sql("SELECT count(*) AS n FROM files WHERE kind = 'picture' AND mime <> 'image/svg+xml' AND readAt IS NULL AND tries < 3")[0].n === 0, // prettier-ignore
    300_000,
  );
  await wait(1500);
};

try {
  const look = await tsImport('../fixtures/answerLook.ts', import.meta.url);
  const md = await tsImport('../fixtures/readMarkdown.ts', import.meta.url);
  const real = print(from);
  doing = 'copying the folder';
  const folder = path.join(root, 'Aven Notes');
  mkdirSync(path.join(folder, 'notes'), { recursive: true });
  mkdirSync(out);
  for (const name of readdirSync(from)) {
    const file = path.join(from, name);
    const inside = statSync(file).isDirectory();
    if (inside && ['notes', 'ink', 'attachments'].includes(name))
      cpSync(file, path.join(folder, name), { recursive: true });
    else if (!inside && /\.md$/i.test(name)) cpSync(file, path.join(folder, 'notes', name));
    else if (!inside && /\.json$/i.test(name)) cpSync(file, path.join(folder, name));
  }
  doing = 'starting Aven';
  await start(profile);
  doing = 'bringing the notes in';
  await chooseFolder(app, folder);
  await page.keyboard.press('Control+,');
  await page.locator('.set-groups .side-row', { hasText: 'Import and export' }).click();
  await page.getByRole('button', { name: 'Choose folder' }).click();
  const bring = page.locator('.dialog.bring');
  await bring.getByRole('button', { name: 'Bring them in' }).click({ timeout: 60_000 });
  await bring.getByRole('button', { name: 'Copy report' }).waitFor({ timeout: 600_000 });
  await page.keyboard.press('Escape');
  await bring.waitFor({ state: 'detached' });
  if (await page.locator('.scrim').count()) await page.keyboard.press('Escape');
  await settled();
  await page.locator('.side-row', { hasText: /^Notes/ }).first().click(); // prettier-ignore

  const notes = sql('SELECT id FROM notes WHERE trashedAt IS NULL ORDER BY length(doc) DESC');
  say(`${process.platform}; notes that came and are not in the trash: ${notes.length}`);
  const openNote = async (id) => {
    await page.locator(`.list-row[data-note="${id}"]`).click();
    if (!(await soon(async () => (await page.locator(`.list-row.is-open[data-note="${id}"]`).count()) === 1))) wrong('the note did not open'); // prettier-ignore
    await wait(700);
  };

  // ---- the answer tables become hidden answers ------------------------------------------------------
  let turned = 0;
  let n = 0;
  for (const { id } of notes) {
    n += 1;
    doing = `turning the tables of note ${n}`;
    const { tables } = look.answerNumbers(docOf(id));
    if (!tables) continue;
    await openNote(id);
    const before = JSON.stringify(docOf(id));
    await page.getByRole('button', { name: 'Note options' }).click();
    await page.locator('.layer [role="menuitem"]', { hasText: `Turn answer tables into hidden answers (${tables})` }).click(); // prettier-ignore
    if (!(await soon(async () => JSON.stringify(docOf(id)) !== before))) wrong('the tables were not turned');
    else turned += tables;
  }
  await settled();
  say(`answer tables turned into hidden answers: ${turned}`);
  const was = everything(profile);

  // ---- each note on paper and as Markdown ------------------------------------------------------------
  const titles = new Map(sql('SELECT id, title, text FROM notes').map((r) => [r.id, r.title.trim() || (r.text.split('\n')[0] ?? '').trim().slice(0, 120) || 'Untitled'])); // prettier-ignore
  const names = Object.fromEntries(titles);
  const sum = { notes: 0, words: 0, hidden: 0, end: 0, cut: 0, preview: 0, markdown: 0, answers: 0, checked: 0, absent: 0, after: 0 }; // prettier-ignore
  n = 0;
  for (const { id } of notes) {
    n += 1;
    doing = `note ${n}: opening`;
    await openNote(id);
    const doc = docOf(id);
    const [{ title }] = sql('SELECT title FROM notes WHERE id = ?', id);
    const head = wordsOf(title);
    sum.notes += 1;
    const pages = {};
    const pdfs = {};
    for (const how of ['shown', 'hidden', 'end']) {
      doing = `note ${n}: a PDF, answers ${how}`;
      const made = await pdfOf(id, how, `${n}-${how}`);
      if (!made) {
        wrong(`no PDF with the answers ${how}`);
        continue;
      }
      pdfs[how] = made.pdf;
      pages[how] = made.pdf.pages.length;
      const lines = cut(made.pdf) + made.pdf.pages.reduce((k, _p, i) => k + (dots(made.bytes, i).outside ? 1 : 0), 0);
      sum.cut += lines;
      if (lines) wrong(`${lines} lines or pages reach into a margin, answers ${how}`);
      const want = [...head, ...printed(doc, how, names)];
      const lost = missing(made.pdf, want);
      if (lost !== null) wrong(`a word is not there, or not in its place, answers ${how}`);
      else sum[how === 'shown' ? 'words' : how] += 1;
    }
    doing = `note ${n}: the answers`;
    const stretches = answersOf(doc);
    sum.answers += stretches.length;
    if (stretches.length && pdfs.hidden && pdfs.end) {
      const bare = printed(doc, 'hidden', names);
      const bodyWords = [...head, ...bare].join('');
      // Only a stretch that the rest of the note does not hold can show where an answer stands.
      const telling = stretches.filter((s) => s.length >= 8 && !bodyWords.includes(s));
      sum.checked += telling.length;
      const [hidden, end] = [textOf(pdfs.hidden), textOf(pdfs.end)];
      const gone = telling.filter((s) => !hidden.includes(s)).length;
      sum.absent += gone;
      if (gone !== telling.length) wrong(`${telling.length - gone} answers show although hidden`);
      // Where the last question's words end in the PDF with the answers at the end.
      let at = 0;
      for (const word of [...head, ...bare]) at = Math.max(at, end.indexOf(word, at) + word.length);
      const behind = telling.filter((s) => end.indexOf(s) >= at).length;
      sum.after += behind;
      if (behind !== telling.length) wrong(`${telling.length - behind} answers do not stand after the last question`);
    }
    doing = `note ${n}: the preview`;
    const shownPages = await previewPages();
    if (shownPages === pages.shown) sum.preview += 1;
    doing = `note ${n}: Markdown`;
    const text = await markdownOf(`md-${n}`);
    if (text === null) wrong('no Markdown file came');
    else {
      const got = letters(md.shown(md.tree(text)));
      let at = 0;
      const all = [...wordsOf(title), ...printed(doc, 'shown', names)];
      const lost = all.filter((word) => {
        const found = got.indexOf(word, at);
        if (found >= 0) at = found + word.length;
        return found < 0;
      }).length;
      if (lost) wrong(`${lost} words of ${all.length} do not come back from Markdown`);
      else sum.markdown += 1;
    }
    say(`note ${n}: ${Math.round(JSON.stringify(doc).length / 1000)} KB; hidden answers ${stretches.length}; pages shown ${pages.shown}, hidden ${pages.hidden}, at the end ${pages.end}; in the preview ${shownPages}`); // prettier-ignore
  }
  say(
    `notes ${sum.notes}: every word in order with answers shown ${sum.words}, hidden ${sum.hidden}, at the end ${sum.end}; lines or pages cut ${sum.cut}; preview pages as the PDF ${sum.preview}; every word back from Markdown ${sum.markdown}`,
  );
  say(`answers ${sum.answers}, of them that can be told apart ${sum.checked}: gone when hidden ${sum.absent}, after the last question at the end ${sum.after}`); // prettier-ignore

  // ---- everything, and back ---------------------------------------------------------------------------
  doing = 'Everything';
  const whole = path.join(root, 'whole');
  mkdirSync(whole);
  await chooseFolder(app, whole);
  await page.keyboard.press('Control+,');
  await page.locator('.set-groups .side-row', { hasText: 'Import and export' }).click();
  await page.getByRole('button', { name: 'Export everything' }).click();
  const came = await soon(async () => (await toast()).includes('to “Everything from Aven'), 300_000);
  const made = readdirSync(whole).find((f) => !f.includes('not finished'));
  say(`Everything written and finished: ${yes(came && Boolean(made))}`);
  if (!came || !made) wrong('Everything did not finish');
  const same = everything(profile) === was;
  say(`the library is the same after all printing and exports: ${yes(same)}`);
  if (!same) wrong('printing or exporting changed the library');
  await shut();

  doing = 'Bring back';
  await start(second);
  await chooseFolder(app, path.join(whole, made ?? '.'));
  await page.keyboard.press('Control+,');
  await page.locator('.set-groups .side-row', { hasText: 'Drive copy' }).click();
  await page.locator('.set-scroll').getByRole('button', { name: 'Bring back', exact: true }).click();
  const box = page.locator('.dialog.bring');
  await box.getByRole('button', { name: 'Bring back', exact: true }).click({ timeout: 120_000 });
  await box.getByRole('button', { name: 'Copy report' }).waitFor({ timeout: 600_000 });
  await wait(1000);
  const report = JSON.parse(ask(second, "SELECT value FROM settings WHERE key = 'broughtBack'")[0].value);
  const numbers = compareBack(profile, second, { history: true });
  for (const [what, k] of Object.entries(numbers)) say(`     ${what}: ${k}`);
  say(`notes checked letter by letter by Bring back: ${Number(report.notes.checked)}`);
  if (wrongIn(numbers).length) wrong('there and back gives another library');
  if (report.notes.checked !== numbers.notes) wrong('not every note was checked');
  await shut();

  doing = 'ending';
  say(`the folder of real notes is the same to the byte: ${yes(print(from) === real)}`);
  if (print(from) !== real) bad += 1;
  // A copy of the folder may come without its pictures. Each shows an empty place, and the window asks for it in vain.
  const lines = troubles.flat();
  const gone = lines.filter((l) => l.includes('Failed to load resource')).length;
  const missing_ = JSON.parse(ask(profile, "SELECT value FROM settings WHERE key = 'broughtIn'")[0].value).files
    .missing;
  say(
    `errors in the window: ${lines.length - gone}; pictures missing in the copy: ${missing_}, asked for in vain ${gone} times`,
  );
  say(`addresses asked of anything at all: ${asked.length}`);
  if (lines.length > gone || (gone && !missing_) || asked.length) bad += 1;
} catch (e) {
  // The words of an error may name a file or a note.
  bad += 1;
  say(`it went wrong while ${doing} (${e instanceof Error ? e.name : 'error'})`);
  await app?.close().catch(() => undefined);
} finally {
  clean(root);
}
say(bad ? `${bad} BAD` : 'all good');
process.exit(bad ? 1 : 0);
