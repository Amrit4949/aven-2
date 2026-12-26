/* Runs only when REAL_NOTES names a folder shaped like the old Aven's copy in Drive, like `realPaste.mjs`. It brings
   a copy of it into a scratch library and records into each live note, from Chromium's own made-up sound: no
   microphone is asked. It prints numbers and fixed words only: no title, no word, no id, no path and no address,
   not even when something goes wrong. The folder is only read. */
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { clean, scratch, startApp } from './app.mjs';
import { switchOn } from './driveKit.mjs';
import { ask } from './library.mjs';
import { FAKE_SOUND } from './voiceKit.mjs';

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
const profile = path.join(root, 'aven');
const drive = path.join(root, 'My Drive');
const net = path.join(root, 'net.json');
let app = null;
let page = null;
const troubles = [];
const asked = [];
/** The addresses of one run: read before the next start writes the log anew. */
const readNet = () => {
  if (!existsSync(net)) return;
  asked.push(...[...readFileSync(net, 'utf8').matchAll(/"url":"((?:https?|wss?):[^"]+)"/g)].map((m) => m[1]));
};
const start = async () => {
  const run = await startApp(profile, { args: [FAKE_SOUND, `--log-net-log=${net}`] });
  ({ app, page } = run);
  troubles.push(run.trouble);
};
const shut = async () => {
  await app.close();
  await new Promise((r) => {
    setTimeout(r, 500);
  });
  readNet();
};
const wait = (ms) => page.waitForTimeout(ms);
/** Waits without a word: the report of a time that ran out could show the window. */
const soon = async (fn, ms = 8000) => {
  for (const end = Date.now() + ms; Date.now() < end; await wait(60)) if (await fn()) return true;
  return false;
};
const sql = (query, ...values) => ask(profile, query, ...values);
const docOf = (id) => JSON.parse(sql('SELECT doc FROM notes WHERE id = ?', id)[0].doc);
const saved = async () => {
  await wait(600);
  await soon(async () => (await page.locator('.save-state').textContent()) === 'All changes saved');
};

/** A note without its ids and what is only said when it is not the usual, neighbouring words with the same looks
    joined; empty lines at the end left out. */
const usual = { colspan: 1, rowspan: 1, folded: false, target: '_blank', rel: 'noopener noreferrer nofollow', start: 1 }; // prettier-ignore
const bare = (node) => {
  const attrs = Object.entries(node.attrs ?? {})
    .filter(([k, v]) => k !== 'bid' && k !== 'open' && v !== null && v !== '' && v !== usual[k])
    .sort();
  const marks = (node.marks ?? []).map(bare).sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
  const content = [];
  for (const child of (node.content ?? []).map(bare)) {
    const last = content.at(-1);
    if (last && last[0] === 'text' && child[0] === 'text' && JSON.stringify(last[2]) === JSON.stringify(child[2]))
      content[content.length - 1] = ['text', [], last[2], last[3] + child[3], []];
    else content.push(child);
  }
  return [node.type, attrs, marks, node.text ?? '', content];
};
const ended = (doc) => {
  const blocks = [...doc.content];
  while (blocks.at(-1)?.type === 'paragraph' && !blocks.at(-1).content) blocks.pop();
  return blocks;
};
const shape = (doc) => JSON.stringify(ended(doc).map(bare));
/** The note with this recording taken out. `line`: with the line it stood on alone. */
const without = (doc, id, line) => {
  const visit = (n) => {
    if (n.type === 'recording' && n.attrs.id === id) return null;
    if (!n.content) return n;
    const content = n.content.map(visit).filter(Boolean);
    if (line && n.type === 'paragraph' && !content.length && n.content.length) return null;
    const { content: _, ...rest } = n;
    return content.length ? { ...rest, content } : rest;
  };
  return visit(doc);
};
const sameBut = (doc, id, was) => shape(without(doc, id, false)) === was || shape(without(doc, id, true)) === was;
const recordings = (node) => [
  ...(node.type === 'recording' ? [node.attrs.id] : []),
  ...(node.content ?? []).flatMap(recordings),
];

/** Puts the caret at the start, the end, or in the first bullet or cell. Null: the note has no such place. */
const caretAt = (where) =>
  page.evaluate((where) => {
    const { editor } = document.querySelector('.note');
    const { doc } = editor.state;
    let pos = where === 'start' ? 1 : null;
    if (where === 'start')
      doc.descendants((node, at) => {
        if (pos === 1 && node.isTextblock) pos = at + 1;
        return pos === 1;
      });
    if (where === 'end')
      doc.descendants((node, at) => {
        if (node.isTextblock) pos = at + 1 + node.content.size;
        return true;
      });
    if (where === 'item')
      doc.descendants((node, at) => {
        if (pos !== null || !['listItem', 'taskItem', 'tableCell', 'tableHeader'].includes(node.type.name)) return true;
        const line = node.firstChild;
        if (line?.isTextblock) pos = at + 2 + line.content.size;
        return false;
      });
    if (pos === null) return null;
    editor.view.focus();
    editor.commands.setTextSelection(pos);
    return editor.state.selection.from;
  }, where);
/** Where the recording stands in the editor, and whether it stands alone on a line. */
const placeOf = (id) =>
  page.evaluate((id) => {
    const { editor } = document.querySelector('.note');
    let found = null;
    editor.state.doc.descendants((node, at) => {
      if (node.type.name === 'recording' && node.attrs.id === id)
        found = { at, alone: editor.state.doc.resolve(at).parent.childCount === 1 };
      return !found;
    });
    return { ...found, caret: editor.state.selection.from };
  }, id);

const record = async () => {
  await page.click('.toolbar > button:has-text("Insert")');
  await page.locator('[role="menu"][aria-label="Insert"] .menu-label', { hasText: /^Recording$/ }).click();
  const stop = page.locator('.voice-strip').getByRole('button', { name: 'Stop', exact: true });
  await stop.waitFor();
  await soon(() => stop.isEnabled());
  await wait(2100);
};
const stop = async () => {
  await page.locator('.voice-strip').getByRole('button', { name: 'Stop', exact: true }).click();
  await page.locator('.voice-strip').waitFor({ state: 'detached', timeout: 30_000 });
  await saved();
};
/** Plays the recording and jumps in it, also where it stands in a closed answer. */
const playsAndJumps = async (id) => {
  const player = page.locator('.note .rec').nth(recordings(docOf(id.note)).indexOf(id.file));
  const at = async () => Number((await player.locator('.rec-time').textContent()).split(' / ')[0].split(':').at(-1));
  await player.locator('.rec-play').evaluate((b) => b.click());
  const plays = await soon(async () => (await at()) >= 1);
  await player.locator('.rec-play').evaluate((b) => b.click());
  await player.locator('.rec-line').evaluate((line) => {
    line.value = '0';
    line.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const back = await soon(async () => (await at()) === 0);
  await player.locator('.rec-line').evaluate((line) => {
    line.value = String(Number(line.max) * 0.8);
    line.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const on = await soon(async () => (await at()) >= 1);
  return plays && back && on;
};
const inLibrary = (id) => {
  const file = path.join(profile, 'Library', 'files', id.slice(0, 2), `${id}.webm`);
  return (
    sql("SELECT 1 FROM files WHERE id = ? AND kind = 'recording'", id).length === 1 &&
    existsSync(file) &&
    createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 32) === id
  );
};
const inCopy = (id) => {
  const file = path.join(drive, 'Aven Library', '_aven', 'files', `${id}.webm`);
  return existsSync(file) && createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 32) === id;
};
const undo = async (key) => {
  await page.locator('.note-scroll .note').focus();
  await page.keyboard.press(key);
  await saved();
};
const openNote = async (id) => {
  await page.locator(`.list-row[data-note="${id}"]`).click();
  await wait(700);
};

try {
  await start();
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
  doing = 'bringing the notes in';
  await app.evaluate(({ dialog }, f) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] });
  }, folder);
  await page.keyboard.press('Control+,');
  await page.locator('.set-groups .side-row', { hasText: 'Import and export' }).click();
  await page.getByRole('button', { name: 'Choose folder' }).click();
  const dialog = page.locator('.dialog.bring');
  await dialog.getByRole('button', { name: 'Bring them in' }).click({ timeout: 60_000 });
  await dialog.getByRole('button', { name: 'Copy report' }).waitFor({ timeout: 600_000 });
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  if (await page.locator('.scrim').count()) await page.keyboard.press('Escape');

  doing = 'switching the Drive copy on';
  await shut();
  mkdirSync(drive, { recursive: true });
  switchOn(profile, drive, 'library');
  await start();
  await page.locator('.side-label', { hasText: /^Notes$/ }).click();

  const notes = sql('SELECT id FROM notes WHERE trashedAt IS NULL ORDER BY length(doc) DESC');
  say(`${process.platform}; notes that came and are not in the trash: ${notes.length}`);
  const sum = { recordings: 0, same: 0, caret: 0, line: 0, unmoved: 0, plays: 0, library: 0, copy: 0, undo: 0, redo: 0 }; // prettier-ignore

  let n = 0;
  for (const { id } of notes) {
    n += 1;
    doing = `note ${n}: opening`;
    await openNote(id);
    let did = 0;
    const files = [];
    for (const where of ['start', 'end', 'item']) {
      doing = `note ${n}: recording at the ${where === 'item' ? 'bullet or cell' : where}`;
      const caret = await caretAt(where);
      if (caret === null) continue;
      const doc = docOf(id);
      const was = shape(doc);
      const had = recordings(doc);
      await wait(150);
      await record();
      await stop();
      const now = docOf(id);
      const added = recordings(now).filter((r) => !had.includes(r));
      sum.recordings += 1;
      did += 1;
      if (added.length !== 1 || recordings(now).length !== had.length + 1) {
        wrong('not one recording came into the note');
        continue;
      }
      const [file] = added;
      files.push(file);
      const same = sameBut(now, file, was);
      sum.same += same ? 1 : 0;
      if (!same) wrong('something of the note changed besides the recording');
      const place = await placeOf(file);
      if (place.at === caret) sum.caret += 1;
      else if (place.alone) sum.line += 1;
      else wrong('the recording is not at the caret, nor on a line of its own beside it');
      if (place.caret === caret) sum.unmoved += 1;
      else if (!place.alone) wrong('the caret moved');
      doing = `note ${n}: playing`;
      const plays = await playsAndJumps({ note: id, file });
      sum.plays += plays ? 1 : 0;
      if (!plays) wrong('it did not play and jump');
      const kept = inLibrary(file);
      sum.library += kept ? 1 : 0;
      if (!kept) wrong('its file is not in the library');
      doing = `note ${n}: undo and redo`;
      await undo('Control+z');
      const undone = shape(docOf(id)) === was;
      sum.undo += undone ? 1 : 0;
      if (!undone) wrong('one undo did not give the note back as it was');
      await undo('Control+y');
      const redone = shape(docOf(id)) === shape(now);
      sum.redo += redone ? 1 : 0;
      if (!redone) wrong('a redo did not bring the recording back');
    }
    doing = `note ${n}: the Drive copy`;
    await page.evaluate(() => window.aven.ask('drive.again', []));
    await soon(async () => files.every(inCopy), 60_000);
    const copied = files.filter(inCopy).length;
    sum.copy += copied;
    if (copied !== files.length) wrong('a recording is not in the Drive copy');
    say(`note ${n}: ${Math.round(JSON.stringify(docOf(id)).length / 1000)} KB; places recorded at ${did}, in the Drive copy ${copied} of ${files.length}`); // prettier-ignore
  }

  doing = 'Stop while another note is open';
  if (notes.length > 1) {
    const [first, other] = notes;
    await openNote(first.id);
    await caretAt('start');
    const was = shape(docOf(first.id));
    const had = recordings(docOf(first.id));
    const stayed = shape(docOf(other.id));
    await record();
    await openNote(other.id);
    await stop();
    await soon(async () => recordings(docOf(first.id)).length === had.length + 1);
    const now = docOf(first.id);
    const [file] = recordings(now).filter((r) => !had.includes(r));
    const last = ended(now).at(-1);
    const atEnd = Boolean(file) && last?.content?.at(-1)?.attrs?.id === file;
    const same = Boolean(file) && sameBut(now, file, was);
    const others = shape(docOf(other.id)) === stayed;
    say(`Stop with another note open: at the end of its own note ${yes(atEnd)}, otherwise the same ${yes(same)}, the other note the same ${yes(others)}`); // prettier-ignore
    if (!atEnd || !same || !others) wrong('it did not go to the end of its own note alone');
  } else say('Stop with another note open: one note only, not tried');

  say(
    `recordings ${sum.recordings}: note the same but for it ${sum.same}; at the caret ${sum.caret}, on a line of its own ${sum.line}; caret unmoved ${sum.unmoved}; plays and jumps ${sum.plays}; in the library ${sum.library}; in the Drive copy ${sum.copy}; one undo the same ${sum.undo}; redo ${sum.redo}`,
  );
  if (!sum.recordings) wrong('nothing was recorded');
  doing = 'ending';
  await shut();
  const errors = troubles.flat().filter((l) => !l.includes('Failed to load resource')).length;
  say(`errors in the window: ${errors}`);
  say(`addresses asked of anything at all: ${asked.length}`);
  if (errors || asked.length) bad += 1;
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
