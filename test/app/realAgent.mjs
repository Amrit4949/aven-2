/* Runs only when REAL_NOTES names a folder shaped like the old Aven's copy in Drive, like `realImport.mjs`. It brings
   a copy of it into a scratch library in the usual way (Settings, Import and export, Choose folder), switches AI apps
   on, and then, through the actions an AI app gets (phase 13b): reads every live note whole, holding every word of it
   against the note's own words, in order; makes each kind of change on each note and takes each back with "Undo"; and
   checks that reading changed no row, that each note is back to the byte and every row that was there is as it was. It
   prints numbers and fixed words only: no title, no word, no id, no path and no address, not even when something goes
   wrong. The folder is only read, and everything made stays in the scratch folder and goes with it. */
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { pngOf } from '../fixtures/pictures.ts';
import { clean, scratch, startApp } from './app.mjs';
import { print } from './driveKit.mjs';
import { ask } from './library.mjs';
import { letters, wordsOf } from './pdfKit.mjs';
import { chooseFolder } from './printKit.mjs';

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

/** What the library holds of the owner's, row by row; of a note all but its `rev`, which only goes up. The search
    index and what the Drive copy still has to write are made from these. */
const rows = () =>
  new Set(
    [
      'SELECT id, notebookId, title, doc, text, has, cover, kind, source, page, pinnedAt, createdAt, updatedAt, trashedAt FROM notes',
      'SELECT * FROM note_tags',
      'SELECT * FROM tags',
      'SELECT * FROM note_files',
      'SELECT * FROM links',
      'SELECT id, kind, name, mime, size FROM files',
      'SELECT noteId, at, title, hex(doc) AS doc, why FROM versions',
      'SELECT * FROM notebooks WHERE deletedAt IS NULL',
      'SELECT * FROM spaces',
      'SELECT * FROM comments',
      'SELECT * FROM tasks WHERE deletedAt IS NULL',
      'SELECT * FROM legacy',
      'SELECT * FROM searches',
    ].flatMap((q) => sql(q).map((r) => `${q} ${JSON.stringify(r)}`)),
  );
const gone = (before) => {
  const now = rows();
  return [...before].filter((r) => !now.has(r)).length;
};

const LINK = /\[((?:\\.|[^\]\\])*)\]\((?:[^()\s]|\([^()]*\))*\)/g;
const PICTURE = new RegExp(`!${LINK.source}`, 'g');
/** Links and pictures as their words. Pictures first: one that begins a link's words would end them early. */
const unlinked = (md) => {
  let out = md.replace(PICTURE, ' $1 ');
  for (let last = ''; last !== out;) {
    last = out;
    out = out.replace(LINK, ' $1 ');
  }
  return out;
};

/** The words of a block's Markdown, without what only says how they look. Code is left as it is. */
const plain = (md) =>
  md
    .split(/(^[ \t>]*```[\s\S]*?```[ \t]*$|`[^`\n]*`)/m)
    .map((part, i) =>
      i % 2
        ? part
        : unlinked(
            part
              .replace(/<img [^>]*?alt="([^"]*)"[^>]*>/g, ' $1 ')
              .replace(/<((?:https?|mailto):[^>\s]*)>/g, ' $1 ')
              .replace(/<\/?(br|details|summary)\s*\/?>/g, ' ')
              .replace(/<[^>]*>/g, ''),
          )
            .replace(/\\([!-/:-@[-`{-~])/g, '$1')
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&quot;/g, '"')
            .replace(/&amp;/g, '&'),
    )
    .join('');

const hook = (name, input) =>
  app.evaluate((_e, args) => globalThis.avenAgent(...args), ['here', 'Claude', name, input]);
const undo = (change) => page.evaluate((id) => window.aven.ask('agent.undo', [id]), change);
/** A note read whole, in as many parts as it takes. */
const readWhole = async (note) => {
  const parts = [];
  let first = null;
  for (let at = '0'; at !== undefined;) {
    const r = await hook('read_note', { note, from: at });
    if (!r.ok) return null;
    first ??= r.result;
    for (const b of r.result.blocks) {
      if (b.part && b.part.from > 0 && parts.length && parts.at(-1).block === b.block)
        parts.at(-1).markdown += b.markdown;
      else parts.push({ ...b });
    }
    at = r.result.next;
  }
  return { ...first, blocks: parts };
};

/** A word of the note's own that stands in one piece of text of a top block, without formatting if there is one. */
function wordIn(doc) {
  const found = [];
  doc.content.forEach((block, i) => {
    const visit = (n) => {
      if (n.type === 'codeBlock') return;
      if (n.type === 'text') {
        const word = /[\p{L}\p{M}\p{N}]{4,}/u.exec(n.text)?.[0];
        if (word) found.push({ at: i, word, clean: !n.marks?.length });
      }
      n.content?.forEach(visit);
    };
    visit(block);
  });
  return found.find((f) => f.clean) ?? found[0] ?? null;
}

const made = {};
const undone = {};
let refused = 0;
let undoFailed = 0;
let noneAnew = 0;
const count = (all, kind) => (all[kind] = (all[kind] ?? 0) + 1);

/** One change, then its "Undo". True: it was made. */
async function changeAndBack(kind, name, input) {
  const r = await hook(name, input);
  if (!r.ok) {
    refused += 1;
    return false;
  }
  count(made, kind);
  const u = await undo(r.result.change);
  if (u.ok && !u.said) count(undone, kind);
  else undoFailed += 1;
  return true;
}
const row = (id) => sql('SELECT rev, notebookId, pinnedAt, trashedAt, title, doc FROM notes WHERE id = ?', id)[0];

async function changes(id) {
  const rev = () => row(id).rev;
  const read = await readWhole(id);
  const blocks = read.blocks;
  const first = blocks[0].block;
  const edit = (edits) => ({ note: id, rev: rev(), edits });
  // A block written anew, where Markdown can hold it: the first that may be.
  let anew = false;
  for (const b of blocks) {
    if (b.fixed || b.markdown.length > 30_000) continue;
    const r = await hook('edit_note', edit([{ do: 'replace', block: b.block, markdown: `${b.markdown}\n\nzorblat made-up` }])); // prettier-ignore
    if (r.ok) {
      anew = true;
      count(made, 'written anew');
      const u = await undo(r.result.change);
      if (u.ok && !u.said) count(undone, 'written anew');
      else undoFailed += 1;
      break;
    }
    refused += 1;
  }
  if (!anew) noneAnew += 1;
  await changeAndBack('put before', 'edit_note', edit([{ do: 'before', block: first, markdown: 'Made-up zorblat before.' }])); // prettier-ignore
  await changeAndBack('put after', 'edit_note', edit([{ do: 'after', block: first, markdown: '- [ ] made-up zorblat' }])); // prettier-ignore
  await changeAndBack('taken out', 'edit_note', edit([{ do: 'remove', block: blocks.at(-1).block }]));
  const doc = JSON.parse(row(id).doc);
  const word = wordIn(doc);
  if (word) {
    const at = (await readWhole(id)).blocks[word.at].block;
    const quote = { note: id, block: at, words: word.word, nth: 1 };
    await changeAndBack('words replaced', 'replace_words', { ...quote, rev: rev(), with: 'zorblat' });
    for (const format of ['bold', 'italic', 'underline', 'strike', 'highlight', 'superscript', 'subscript', 'code', 'link']) // prettier-ignore
      await changeAndBack(format, 'format_text', { ...quote, rev: rev(), format, ...(format === 'link' ? { link: 'https://example.org/' } : {}) }); // prettier-ignore
    await changeAndBack('comment', 'add_comment', { ...quote, rev: rev(), text: 'A made-up remark.' });
  }
  await changeAndBack('picture', 'add_picture', { note: id, rev: rev(), data: Buffer.from(pngOf(30, 20, 9)).toString('base64') }); // prettier-ignore
  await changeAndBack('task', 'add_task', { note: id, text: 'A made-up task', day: '2026-12-31' });
  await changeAndBack('renamed', 'rename_note', { note: id, rev: rev(), title: 'Zorblat' });
  const other = await hook('make_notebook', { name: `Made-up ${Math.random().toString(36).slice(2, 8)}` });
  if (other.ok) {
    await changeAndBack('moved', 'move_note', { note: id, notebook: other.result.notebook });
    const u = await undo(other.result.change);
    if (!u.ok) undoFailed += 1;
  } else refused += 1;
  await changeAndBack('tagged', 'tag_note', { note: id, tag: 'zorblat/made-up' });
  await changeAndBack('pinned', 'pin_note', { note: id, on: row(id).pinnedAt === null });
  await changeAndBack('deleted', 'delete_note', { note: id });
  const deleted = await hook('delete_note', { note: id });
  if (deleted.ok) {
    await changeAndBack('restored', 'restore_note', { note: id });
    const u = await undo(deleted.result.change);
    if (!u.ok) undoFailed += 1;
  } else refused += 1;
}

try {
  const real = print(from);
  doing = 'copying the folder';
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
  const copied = marked(folder);

  doing = 'starting Aven';
  const run = await startApp(profile, { args: [`--log-net-log=${log}`] });
  ({ app, page } = run);
  doing = 'bringing the notes in the usual way';
  await chooseFolder(app, folder);
  await page.keyboard.press('Control+,');
  await page.locator('.set-groups .side-row', { hasText: 'Import and export' }).click();
  await page.getByRole('button', { name: 'Choose folder' }).click();
  const old = page.locator('.dialog.bring');
  await old.getByRole('button', { name: 'Bring them in' }).click({ timeout: 60_000 });
  await old.getByRole('button', { name: 'Copy report' }).waitFor({ timeout: 600_000 });
  await page.keyboard.press('Escape');
  await old.waitFor({ state: 'detached' });
  if (await page.locator('.scrim').count()) await page.keyboard.press('Escape');
  await soon(async () => (await page.evaluate(() => window.aven.ask('ink.waiting', []))) === 0, 300_000);
  await page.evaluate(() => window.aven.ask('agent.turn', ['here', true]));
  await wait(1500);

  const notes = sql('SELECT id, title, text, doc FROM notes WHERE trashedAt IS NULL');
  say(`${process.platform}; notes that came the usual way and are not in the trash: ${notes.length}`);

  // ---- reading ----------------------------------------------------------------------------------------------
  doing = 'reading every note whole';
  const before = rows();
  let words = 0;
  let lost = 0;
  let whole = 0;
  let parts = 0;
  let fixed = 0;
  let blocks = 0;
  for (const note of notes) {
    const got = await readWhole(note.id);
    if (!got) {
      wrong('a note could not be read');
      continue;
    }
    const want = [...wordsOf(note.title), ...wordsOf(note.text)];
    const all = letters([got.title, ...got.blocks.map((b) => plain(b.markdown))].join(' '));
    let at = 0;
    const missed = want.filter((w) => {
      const found = all.indexOf(w, at);
      if (found >= 0) at = found + w.length;
      return found < 0;
    }).length;
    words += want.length;
    lost += missed;
    blocks += got.blocks.length;
    fixed += got.blocks.filter((b) => b.fixed).length;
    parts += got.blocks.filter((b) => b.part).length;
    if (!missed) whole += 1;
    await hook('note_history', { note: note.id });
    await hook('search_notes', { words: want[0] ?? 'a' });
  }
  await hook('recent_notes', {});
  await hook('list_notebooks', {});
  await hook('list_tags', {});
  await hook('due_tasks', {});
  say(`read whole with every word in order: ${whole} of ${notes.length} notes; ${words} words, ${lost} not there; ${blocks} blocks, ${fixed} that can only be moved or taken out, ${parts} too long for one answer`); // prettier-ignore
  if (whole !== notes.length) wrong('not every word was read');
  const read = gone(before);
  const more = rows().size - before.size;
  say(`reading changed ${read} rows and added ${more}`);
  if (read || more) wrong('reading changed the library');

  // ---- each kind of change, and back ---------------------------------------------------------------------------
  doing = 'changing and undoing';
  const bytes = () => new Map(sql('SELECT id, title, doc FROM notes').map((n) => [n.id, `${n.title}\n${n.doc}`]));
  const was = bytes();
  const all = rows();
  for (const note of notes) await changes(note.id);
  const kinds = Object.keys(made).sort();
  say(`changes made and taken back: ${kinds.map((k) => `${k} ${made[k]}/${undone[k] ?? 0}`).join(', ')}`);
  say(`changes refused, mostly formats that are there already: ${refused}; notes with no block that could be written anew: ${noneAnew}; "Undo" that did not do all: ${undoFailed}`); // prettier-ignore
  if (undoFailed) wrong('an "Undo" did not take all back');
  const now = bytes();
  const back = [...was].filter(([id, text]) => now.get(id) === text).length;
  say(`notes back to the byte: ${back} of ${was.size}`);
  if (back !== was.size) wrong('a note did not come back');
  const changed = gone(all);
  say(`rows that were there and are not as they were: ${changed}`);
  if (changed) wrong('a row changed');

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
  const missing = run.trouble.filter((l) => l.includes('Failed to load resource')).length;
  say(`errors in the window: ${run.trouble.length - missing}; pictures asked for in vain: ${missing}`);
  say(`addresses asked of anything at all: ${asked}`);
  if (run.trouble.length > missing || asked) bad += 1;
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
