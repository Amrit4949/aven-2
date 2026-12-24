/* Runs only when REAL_NOTES names a folder shaped like the old Aven's copy in Drive: notes (`.md`, in it or in
   `notes/`), `ink/<id>.json`, perhaps `attachments/`. It brings a copy of it through the Drive reader into a
   scratch library, lets Aven place the pen marks, and prints numbers: no title, no word, no id and no path, not
   even when something goes wrong. The folder itself is only read. */
import { cpSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { tsImport } from 'tsx/esm/api';
import { clean, scratch, startApp } from './app.mjs';
import { ask } from './library.mjs';
import { oldFonts } from './oldFonts.mjs';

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
