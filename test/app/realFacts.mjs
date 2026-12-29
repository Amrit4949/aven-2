/* Runs only when REAL_NOTES names a folder shaped like the old Aven's copy in Drive, like `realTasks.mjs`. It brings a
   copy of it into a scratch library, presses "Copy facts for help", and holds what was copied against every title,
   tag, notebook name and word of those notes, and against the words the facts are made of. It prints numbers and fixed
   words only: no title, no word, no id, no path, not even when something goes wrong. It fetches nothing from the web.
   The folder itself is only read. */
import { cpSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { tsImport } from 'tsx/esm/api';
import { clean, scratch, startApp } from './app.mjs';
import { ask } from './library.mjs';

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
const wrong = (what) => {
  bad += 1;
  say(`  BAD: ${what}`);
};
const words = (text) => new Set((String(text).normalize('NFC').match(/[\p{L}\p{M}]+/gu) ?? []).map((w) => w.toLowerCase())); // prettier-ignore
/** Opens Settings, About, presses the button and answers the clipboard. */
const copied = async (run) => {
  await run.app.evaluate(({ clipboard }) => clipboard.clear());
  await run.page.keyboard.press('Control+,');
  await run.page.locator('.set-groups .side-row', { hasText: 'About' }).click();
  await run.page.getByRole('button', { name: 'Copy facts for help' }).click();
  await run.page.locator('.agent-lines').first().waitFor();
  const text = await run.app.evaluate(({ clipboard }) => clipboard.readText());
  await run.page.keyboard.press('Escape');
  return text;
};
try {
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

  // The words the facts are made of: those of an empty library, and what stands only where there is something to tell.
  doing = 'the facts of an empty library';
  const empty = await startApp(path.join(root, 'empty'));
  ({ app } = empty);
  const fixed = words(await copied(empty));
  for (const word of 'notes brought in stopped half way on copied writing waiting full other long held newer trouble off locked missing damaged it'.split(' ')) fixed.add(word); // prettier-ignore
  await app.close();

  doing = 'starting Aven';
  const profile = path.join(root, 'one');
  const run = await startApp(profile);
  const { page } = run;
  ({ app } = run);
  await app.evaluate(({ dialog }, f) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] });
  }, folder);
  await page.keyboard.press('Control+,');
  await page.locator('.set-groups .side-row', { hasText: 'Import and export' }).click();
  await page.getByRole('button', { name: 'Choose folder' }).click();
  const dialog = page.locator('.dialog.bring');
  doing = 'bringing the notes in';
  await dialog.getByRole('button', { name: 'Bring them in' }).click({ timeout: 60_000 });
  await dialog.getByRole('button', { name: 'Copy report' }).waitFor({ timeout: 600_000 });
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  if (await page.locator('.scrim').count()) await page.keyboard.press('Escape');

  doing = 'copying the facts';
  const facts = await copied(run);
  const low = facts.toLowerCase();
  const { readFacts } = await tsImport('../../src/shared/doc/read.ts', import.meta.url);
  const rows = ask(profile, 'SELECT title, doc, text, source FROM notes');
  const theirs = {
    titles: rows.map((r) => r.title).filter((t) => t.trim().length > 2),
    tags: ask(profile, 'SELECT path FROM tags').map((t) => t.path),
    notebooks: ask(profile, "SELECT name FROM notebooks WHERE id <> 'inbox'").map((b) => b.name),
    spaces: ask(profile, 'SELECT name FROM spaces').map((s) => s.name),
    addresses: rows.map((r) => r.source).filter(Boolean),
  };
  for (const [kind, all] of Object.entries(theirs)) {
    const inside = all.filter((x) => low.includes(x.toLowerCase())).length;
    say(`${kind}: ${all.length} of theirs checked, ${inside} found in the facts`);
    if (inside) wrong(`${kind} of the notes stand in the facts`);
  }
  const noteWords = new Set();
  for (const r of rows) for (const w of words(`${r.text} ${readFacts(JSON.parse(r.doc)).text}`)) noteWords.add(w);
  const told = [...words(facts)];
  // A word of theirs can be one of the fixed words too ("notes", "in"): those say nothing of the notes.
  const strange = told.filter((w) => !fixed.has(w));
  const leaked = strange.filter((w) => noteWords.has(w)).length;
  say(`words: ${noteWords.size} different words in the notes, ${told.length} in the facts, ${strange.length} not among the fixed words, ${leaked} of those are words of theirs`); // prettier-ignore
  if (strange.length) wrong('the facts hold words that are not among the fixed words');
  if (!facts.includes('Notes:')) wrong('the facts say nothing of the notes');
  if (facts.includes(root) || facts.includes(from)) wrong('a path stands in the facts');
  say(`the facts are ${facts.split('\n').length} lines`);
} catch (e) {
  wrong(`stopped while ${doing} (${e?.name ?? 'error'})`);
} finally {
  await app?.close().catch(() => undefined);
  clean(root);
}
say(bad ? `${bad} BAD` : 'all good');
process.exit(bad ? 1 : 0);
