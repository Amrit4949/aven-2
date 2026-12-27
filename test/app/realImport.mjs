/* Runs only when REAL_NOTES names a folder shaped like the old Aven's copy in Drive, like `realPrint.mjs`. It brings
   a copy of it into a scratch library in the usual way (Settings, Import and export, Choose folder), then: the same
   Markdown files as plain files through "Bring in files" into a new notebook, and every live note out as Markdown and
   back through "Bring in a folder". Each time every word of each note must come, in its order; no note that came
   before may change. It prints numbers and fixed words only: no title, no word, no id, no path and no address, not even
   when something goes wrong. The folder is only read, and everything made stays in the scratch folder and goes
   with it. */
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { clean, scratch, startApp } from './app.mjs';
import { print } from './driveKit.mjs';
import { ask } from './library.mjs';
import { letters, wordsOf } from './pdfKit.mjs';
import { chooseFolder, printed } from './printKit.mjs';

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
const out = path.join(root, 'out');
const log = path.join(root, 'net.json');
let app = null;
let page = null;
const wait = (ms) => page.waitForTimeout(ms);
/** Waits without a word: the report of a time that ran out could show the window. */
const soon = async (fn, ms = 8000) => {
  for (const end = Date.now() + ms; Date.now() < end; await wait(100)) if (await fn()) return true;
  return false;
};
const sql = (query, ...values) => ask(profile, query, ...values);
const toast = () => page.locator('.toast').innerText().catch(() => ''); // prettier-ignore

/** Every file of a folder, with its size, times and bytes, as one mark. */
const marked = (folder) =>
  readdirSync(folder, { recursive: true })
    .map(String)
    .sort()
    .map((name) => {
      const file = path.join(folder, name);
      const s = statSync(file);
      return s.isFile() ? `${name} ${s.size} ${s.mtimeMs} ${s.ctimeMs} ${createHash('sha256').update(readFileSync(file)).digest('hex')}` : name; // prettier-ignore
    })
    .join('\n');

/** What the library holds of the owner's, row by row; of files not the words read in them, which come later. */
const rows = () =>
  new Set(
    [
      'SELECT * FROM notes',
      'SELECT * FROM note_tags',
      'SELECT * FROM tags',
      'SELECT id, kind, name, mime, size FROM files',
      'SELECT * FROM versions',
      'SELECT * FROM notebooks',
      'SELECT * FROM comments',
      'SELECT * FROM tasks',
      'SELECT * FROM legacy',
    ].flatMap((q) => sql(q).map((r) => `${q} ${JSON.stringify(r)}`)),
  );
const kept = (before) => {
  const now = rows();
  return [...before].filter((r) => !now.has(r)).length;
};

const settingsIn = async () => {
  await page.keyboard.press('Control+,');
  await page.locator('.set-groups .side-row', { hasText: 'Import and export' }).click();
};
const dialog = () => page.locator('.dialog.bring');

/** Brings in what was chosen; `into` names a new notebook. How many notes came, as the library says. */
const bringIn = async (button, into) => {
  const count = () => sql('SELECT count(*) AS n FROM notes')[0].n;
  const had = count();
  await settingsIn();
  await page.getByRole('button', { name: button }).click();
  const go = dialog().getByRole('button', { name: 'Bring in', exact: true });
  await go.waitFor({ timeout: 600_000 });
  if (into) {
    await dialog().getByRole('button', { name: 'Inbox' }).click();
    await page.locator('.layer input').fill(into);
    await page.locator('.layer [role="menuitem"]', { hasText: 'New notebook' }).click();
  }
  await go.click();
  await dialog().getByRole('button', { name: 'Done' }).waitFor({ timeout: 600_000 });
  await dialog().getByRole('button', { name: 'Done' }).click();
  await dialog().waitFor({ state: 'detached' });
  if (await page.locator('.scrim').count()) await page.keyboard.press('Escape');
  return count() - had;
};

/** How many of `want` are not in the note, in their order. */
const lostIn = (want, note, names) => {
  const got = letters([note.title, ...printed(JSON.parse(note.doc), 'shown', names)].join(' '));
  let at = 0;
  return want.filter((word) => {
    const found = got.indexOf(word, at);
    if (found >= 0) at = found + word.length;
    return found < 0;
  }).length;
};
const brought = (before) =>
  sql("SELECT id, title, doc, source FROM notes WHERE source LIKE '%file:%'").filter((n) => !before.has(n.id));

/** Each note against the one that came for it. Says how many came whole, and how many words did not. */
const compare = (what, originals, came, names, pick, wanted = (doc) => doc) => {
  const pool = [...came];
  let whole = 0;
  let words = 0;
  let lost = 0;
  let none = 0;
  for (const note of originals) {
    const want = [...wordsOf(note.title), ...printed(wanted(JSON.parse(note.doc)), 'shown', names)];
    words += want.length;
    const candidates = pick(note, pool);
    let best = null;
    let fewest = want.length;
    for (const c of candidates) {
      const n = lostIn(want, c, names);
      if (!best || n < fewest) [best, fewest] = [c, n];
    }
    if (!best) {
      none += 1;
      lost += want.length;
      continue;
    }
    pool.splice(pool.indexOf(best), 1);
    lost += fewest;
    if (!fewest) whole += 1;
  }
  say(`${what}: ${whole} of ${originals.length} notes with every word in order; ${words} words, ${lost} not there; ${none} notes did not come`); // prettier-ignore
  if (whole !== originals.length) wrong(`not every word came: ${what}`);
};

try {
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
  const copied = marked(folder);

  doing = 'starting Aven';
  const run = await startApp(profile, { args: [`--log-net-log=${log}`] });
  ({ app, page } = run);
  doing = 'bringing the notes in the usual way';
  await chooseFolder(app, folder);
  await settingsIn();
  await page.getByRole('button', { name: 'Choose folder' }).click();
  const old = page.locator('.dialog.bring');
  await old.getByRole('button', { name: 'Bring them in' }).click({ timeout: 60_000 });
  await old.getByRole('button', { name: 'Copy report' }).waitFor({ timeout: 600_000 });
  await page.keyboard.press('Escape');
  await old.waitFor({ state: 'detached' });
  if (await page.locator('.scrim').count()) await page.keyboard.press('Escape');
  await soon(async () => (await page.evaluate(() => window.aven.ask('ink.waiting', []))) === 0, 300_000);
  await soon(
    async () => sql("SELECT count(*) AS n FROM files WHERE kind = 'picture' AND mime <> 'image/svg+xml' AND readAt IS NULL AND tries < 3")[0].n === 0, // prettier-ignore
    300_000,
  );
  await wait(1500);

  const originals = sql('SELECT id, title, doc FROM notes WHERE trashedAt IS NULL');
  const names = Object.fromEntries(sql('SELECT id, title, text FROM notes').map((r) => [r.id, r.title.trim() || (r.text.split('\n')[0] ?? '').trim().slice(0, 120) || 'Untitled'])); // prettier-ignore
  say(`${process.platform}; notes that came the usual way and are not in the trash: ${originals.length}`);

  // ---- every live note out as Markdown ----------------------------------------------------------------
  doing = 'exporting as Markdown';
  await chooseFolder(app, out);
  await settingsIn();
  await page.getByRole('button', { name: 'Export Markdown' }).click();
  await soon(async () => (await toast()).includes('Exported'), 300_000);
  await page.keyboard.press('Escape');
  const made = readdirSync(out).find((f) => !f.includes('not finished'));
  say(`Markdown of all notes written: ${yes(Boolean(made))}`);
  const exported = path.join(out, made ?? '.');

  // ---- the .md files of the folder, as plain files ------------------------------------------------------
  doing = 'bringing the .md files in as plain files';
  const files = readdirSync(path.join(folder, 'notes'))
    .filter((f) => /\.md$/i.test(f))
    .map((f) => path.join(folder, 'notes', f));
  // Which note each file is, by the id at its head: so that each note is held against its own file.
  const keyOf = new Map();
  for (const file of files) {
    const bytes = readFileSync(file);
    const id = /^id:[ \t]*"?([^"\r\n]+)"?[ \t]*$/m.exec(bytes.toString('utf8'))?.[1];
    if (id) keyOf.set(id, createHash('sha256').update(bytes).digest('hex').slice(0, 32));
  }
  let before = rows();
  let had = new Set(brought(new Set()).map((n) => n.id));
  await app.evaluate(({ dialog: d }, to) => {
    d.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: to });
  }, files);
  const added = await bringIn('Bring in files', 'As plain files');
  say(`.md files chosen: ${files.length}; notes that came of them: ${added}`);
  // The old page's picture, with its few words, is made from the folder's pen marks when the whole folder comes in. A
  // Markdown file alone holds no pen marks: that block is no word of the file.
  const oldPage = (n) => n.type === 'details' && n.attrs?.bid === 'old-page';
  const fileOnly = (doc) => ({ ...doc, content: (doc.content ?? []).filter((n) => !oldPage(n)) });
  say(`notes with a block of old pen marks, which no .md file holds: ${originals.filter((n) => JSON.parse(n.doc).content.some(oldPage)).length}`); // prettier-ignore
  compare(
    'as plain files',
    originals,
    brought(had),
    names,
    (note, pool) => {
      const key = keyOf.get(note.id);
      const own = key ? pool.filter((c) => c.source.endsWith(`file:${key}`)) : [];
      return own.length ? own : pool.filter((c) => c.title === note.title.trim());
    },
    fileOnly,
  );
  let changed = kept(before);
  say(`rows that were there and are not as they were: ${changed}`);
  if (changed) wrong('what was there before changed');

  // ---- and the exported Markdown back ------------------------------------------------------------------
  doing = 'bringing the exported Markdown back';
  before = rows();
  had = new Set(brought(new Set()).map((n) => n.id));
  await chooseFolder(app, exported);
  const back = await bringIn('Bring in a folder');
  say(`notes that came of the exported Markdown: ${back}`);
  compare('there and back as Markdown', originals, brought(had), names, (note, pool) => {
    const first = note.title || (printed(JSON.parse(note.doc), 'shown', names)[0] ?? '');
    // A space at the end of a title is nothing that a heading keeps.
    const own = pool.filter((c) => c.title.trim() === note.title.trim());
    return own.length || note.title.trim() ? own : pool.filter((c) => letters(c.title).startsWith(letters(first)));
  });
  changed = kept(before);
  say(`rows that were there and are not as they were: ${changed}`);
  if (changed) wrong('what was there before changed');

  doing = 'ending';
  await app.close();
  app = null;
  await new Promise((r) => {
    setTimeout(r, 500);
  });
  const asked = existsSync(log)
    ? [...readFileSync(log, 'utf8').matchAll(/"url":"((?:https?|wss?):[^"]+)"/g)].length
    : 0;
  say(`the copy of the folder is the same to the byte, its times too: ${yes(marked(folder) === copied)}`);
  say(`the folder of real notes is the same to the byte: ${yes(print(from) === real)}`);
  if (marked(folder) !== copied || print(from) !== real) bad += 1;
  // A copy of the folder may come without its pictures. Each shows an empty place, and the window asks for it in vain.
  const gone = run.trouble.filter((l) => l.includes('Failed to load resource')).length;
  say(`errors in the window: ${run.trouble.length - gone}; pictures asked for in vain: ${gone}`);
  say(`addresses asked of anything at all: ${asked}`);
  if (run.trouble.length > gone || asked) bad += 1;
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
