/* Runs only when REAL_NOTES names a folder shaped like the old Aven's copy in Drive: notes (`.md`, in it or in
   `notes/`), `ink/<id>.json`, perhaps `attachments/`. It brings a copy of it through the Drive reader into a
   scratch library, lets Aven place the pen marks, and prints numbers: no title, no word, no id and no path, not
   even when something goes wrong. The folder itself is only read. */
import { cpSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { tsImport } from 'tsx/esm/api';
import { clean, scratch, startApp } from './app.mjs';
import { ask } from './library.mjs';
import { asOnWindows, lettersOf, oldFonts } from './oldFonts.mjs';

const from = process.env.REAL_NOTES;
const say = (line) => process.stdout.write(`${line}\n`);
if (!from || !existsSync(from)) {
  say('REAL_NOTES is not set: passed over');
  process.exit(0);
}
const root = scratch();
let bad = 0;
let doing = 'copying the folder';
let app = null;
try {
  const { inkNumbers } = await tsImport('../../src/shared/old.ts', import.meta.url);
  const look = await tsImport('../fixtures/inkLook.ts', import.meta.url);
  const { AGE_GAPS, otherGaps } = await tsImport('../fixtures/oldInkFolder.ts', import.meta.url);
  const { turnNote } = await tsImport('../../src/main/old/turn.ts', import.meta.url);
  say(`${process.platform}, the letters of the old page: ${oldFonts(root)}`);
  // Never the folder itself: the reader gets a copy, in the order the old app had it.
  const folder = path.join(root, 'Aven Notes');
  mkdirSync(path.join(folder, 'notes'), { recursive: true });
  for (const name of readdirSync(from)) {
    const file = path.join(from, name);
    const inside = statSync(file).isDirectory();
    if (inside && ['notes', 'ink', 'attachments'].includes(name))
      cpSync(file, path.join(folder, name), { recursive: true });
    else if (!inside && /\.md$/i.test(name)) cpSync(file, path.join(folder, 'notes', name));
    else if (!inside && /\.json$/i.test(name)) cpSync(file, path.join(folder, name));
  }
  const profile = path.join(root, 'one');
  doing = 'starting Aven';
  const run = await startApp(profile);
  ({ app } = run);
  const letters = await run.page.evaluate(lettersOf);
  say(`the letters are as wide as those of the old page: ${asOnWindows(letters) ? 'yes' : `NO, ${letters}`}`);
  await app.evaluate(({ dialog }, f) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] });
  }, folder);
  await run.page.keyboard.press('Control+,');
  await run.page.locator('.set-groups .side-row', { hasText: 'Import and export' }).click();
  await run.page.getByRole('button', { name: 'Choose folder' }).click();
  doing = 'looking into the folder';
  const dialog = run.page.locator('.dialog.bring');
  await dialog.getByRole('button', { name: 'Bring them in' }).click({ timeout: 60_000 });
  doing = 'bringing the notes in and placing their marks';
  await dialog.getByRole('button', { name: 'Copy report' }).waitFor({ timeout: 600_000 });

  doing = 'reading what came of it';
  const setting = (key) => JSON.parse(ask(profile, 'SELECT value FROM settings WHERE key = ?', key)[0]?.value ?? '{}');
  const { notes = {} } = setting('oldInk');
  const inks = ask(profile, "SELECT oldId, record FROM legacy WHERE kind = 'pageInk'");
  const came = setting('broughtIn').notes ?? {};
  say(
    `notes that came: ${came.added ?? 0}, letter by letter the same: ${came.checked ?? 0}, with pen marks: ${inks.length}`,
  );
  let n = 0;
  for (const { oldId, record } of inks) {
    n += 1;
    const r = notes[oldId];
    const drawn = JSON.parse(record).strokes?.length ?? 0;
    const lost = r ? drawn - r.lines - r.kept - r.pictured - r.unread : drawn;
    if (lost) bad += 1;
    const width = Number(JSON.parse(record).width) || 0;
    say(
      `note ${n}: ${r ? inkNumbers(r) : 'not placed'}; lost ${lost}, sheet ${width} wide, geometry ${Number(JSON.parse(record).geometry) || 'none'}`,
    );
  }
  if (!inks.length) bad += 1;

  // Why: how the strokes lie on each layout the old app had, and on some it is not known to have had.
  doing = 'laying the old pages out once more';
  await app.evaluate(async ({ BrowserWindow }) => {
    const win = new BrowserWindow({ show: false, width: 1600, height: 1000, webPreferences: { sandbox: true } });
    await win.loadURL('aven://old-page/index.html');
    globalThis.lookPage = win.webContents;
  });
  const lay = (...args) =>
    app.evaluate(
      (_, code) => globalThis.lookPage.executeJavaScript(code),
      `oldPage.words(${args.map((a) => JSON.stringify(a)).join(',')})`,
    );
  n = 0;
  for (const { oldId, record } of inks) {
    n += 1;
    const ink = JSON.parse(record);
    const [old] = ask(profile, "SELECT record, newId FROM legacy WHERE kind = 'note' AND oldId = ?", oldId);
    if (!old) continue;
    const note = JSON.parse(old.record);
    const files = new Map(ask(profile, "SELECT oldId, newId FROM legacy WHERE kind = 'file' AND newId IS NOT NULL").map((f) => [f.oldId, f.newId])); // prettier-ignore
    const { doc } = turnNote(note, { resolveNote: () => null, file: (f) => files.get(f.toLowerCase()) ?? null, ink: () => null }); // prettier-ignore
    const width = Number(ink.width) || 760;
    const sizes = Object.fromEntries(ask(profile, 'SELECT id, width, height FROM files WHERE width > 0 AND height > 0').map((f) => [f.id, f])); // prettier-ignore
    const job = { doc, title: String(note.title ?? ''), width, a4: note.pageSize === 'a4' || width === 794, font: null, size: null, strokes: [], sizes }; // prettier-ignore
    const hours = (Date.parse(note.updatedAt) || Number(note.updatedAt)) - Number(ink.updatedAt);
    say(`why, note ${n}: the drawing was ${Number(ink.width) || 0} wide and ${Math.round(Number(ink.height) || 0)} high; the note was last written in ${Math.round(hours / 3600e3)} hours after it; own font ${note.fontStyle ? 'yes' : 'no'}, own size ${Number(note.textSize) || 'none'}, title ${job.title.length} signs`); // prettier-ignore
    for (const l of look.noteNumbers(doc, note.body)) say(l);
    const pages = [];
    for (const age of Object.keys(AGE_GAPS)) pages.push(await lay(job, age, ''));
    for (const l of look.strokeNumbers(ink.strokes, 14.5)) say(l);
    Object.keys(AGE_GAPS).forEach((age, i) => say(look.layoutNumbers(ink.strokes, pages[i], age)));
    for (const l of look.pathNumbers(ink.strokes, pages)) say(l);
    // Other heights of a line and gaps between paragraphs: does one of them fit with a single shift?
    const tries = [];
    for (const age of Object.keys(AGE_GAPS))
      for (const line of [0.94, 0.97, 1, 1.03, 1.06])
        for (const gap of [0, 0.6, 0.8, 1, 1.2, 1.5]) {
          const page = await lay(job, age, otherGaps(AGE_GAPS[age], line, gap));
          tries.push({
            name: `${age} line ${line} gap ${gap}, ${page.height} high`,
            ...look.flatOn(ink.strokes, page),
          });
        }
    tries.sort((a, b) => b.score - a.score);
    say(`  other layouts, the best with one shift: ${tries.slice(0, 6).map((t) => `${t.name} ${look.flatly(t)}`).join('; ')}`); // prettier-ignore
    // Tables: the gap round them and in their cells is what the old sheet says least about.
    if (!doc.content.some((b) => b.type === 'table')) continue;
    const guesses = [];
    for (const age of Object.keys(AGE_GAPS))
      for (const round of [0, 6, 10, 14, 18, 24])
        for (const cell of ['', 'padding: 8px 10px', 'padding: 4px 9px'])
          for (const gap of [0.8, 1, 1.2]) {
            const css = `${otherGaps(AGE_GAPS[age], 1, gap)} .old-sheet.old-sheet table.table, .old-sheet.old-sheet table { margin: 0 0 ${round}px; } .old-sheet.old-sheet :is(td, th) { ${cell} }`;
            const page = await lay(job, age, css);
            guesses.push({ name: `${age} round ${round} cell ${cell || 'as it is'} gap ${gap}, ${page.height} high`, ...look.guessed(ink.strokes, page) }); // prettier-ignore
          }
    const best = (by) => guesses.sort((a, b) => b[by] - a[by]).slice(0, 8).map((g) => `${g.name}: certain ${g.told}, bent ${g.bent.toFixed(2)}`).join('; '); // prettier-ignore
    say(`  other tables, most certain: ${best('told')}`);
    say(`  other tables, best bent: ${best('bent')}`);
  }
} catch (e) {
  // The words of an error may name a file or a note.
  bad += 1;
  say(`it went wrong while ${doing} (${e instanceof Error ? e.name : 'error'})`);
} finally {
  await app?.close().catch(() => undefined);
  clean(root);
}
say(bad ? `${bad} BAD` : 'all good');
process.exit(bad ? 1 : 0);
