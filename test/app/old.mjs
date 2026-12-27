/* npm run test:app: brings in a stand-in for the old Aven's folder, and holds what is here afterwards
   against the records, one by one. Then once more, which must change nothing. */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { until } from './app.mjs';
import { ask, before, check, content, differs, end, oldFolder, open, print, records, root } from './standIn.mjs';

let app;
let page;
let trouble;
let dialog;
let button;
let settings;
let comes;
const start = async (profile) => {
  ({ app, page, trouble, dialog, button, settings, comes } = await open(profile));
};
const shut = () => app.close();

// ---- the first start -----------------------------------------------------------------------------
const one = path.join(root, 'one');
await start(one);
await comes(button('Bring them in'), 30_000);
const counts = await dialog().locator('.bring-count b').allTextContents();
check(
  'the first start finds the old library and says what is in it',
  counts.join(' ') === `${records.notes.length} 3 5 1`,
  counts.join(' '),
);
await button('Bring them in').click();
await comes(dialog().locator('.bring-good'), 60_000);
const good = await dialog().innerText();
check('the report says that every word was checked', good.includes('308 of 308 notes, every word checked'), good);
check('and that the old Aven is as it was', good.includes('The old Aven is as it was.'));
check('and what is worth a look', good.includes('1 picture or file is not on this computer'), good);
// The parts share one clipboard: what another one left there must not be taken for this report.
await app.evaluate(({ clipboard }) => clipboard.clear());
await button('Copy report').click();
const copied = () => app.evaluate(({ clipboard }) => clipboard.readText());
await until(async () => (await copied()).startsWith('Aven: report'));
const sent = await copied();
const titles = records.notes.map((n) => n.title).filter((x) => x.length > 3);
check(
  'the report that can be sent holds numbers, and no title, id or key',
  sent.includes('checked 308') &&
    ![...titles, ...records.notes.map((n) => n.id), 'made-up'].some((w) => sent.includes(w)),
  sent,
);
await button('Start writing').click();

const letters = (s) => (s.normalize('NFC').match(/[\p{L}\p{M}\p{N}]/gu) ?? []).join('');

// ---- every record against the library ------------------------------------------------------------
const rows = new Map(ask(one, 'SELECT * FROM notes').map((n) => [n.id, n]));
const kept = new Map(
  ask(one, 'SELECT kind, oldId, record FROM legacy').map((r) => [`${r.kind} ${r.oldId}`, JSON.parse(r.record)]),
);
const words = (n) =>
  n.type === 'text'
    ? n.text
    : n.type === 'picture'
      ? (n.attrs.caption ?? '')
      : n.type === 'noteLink'
        ? `${n.attrs.title}${n.attrs.anchor ?? ''}${n.attrs.label ?? ''}`
        : (n.attrs?.name ?? '') + (n.content ?? []).map(words).join('');
const wrong = [];
for (const n of records.notes) {
  if (JSON.stringify(kept.get(`note ${n.id}`)) !== JSON.stringify(n)) wrong.push(`${n.id} record`);
  const now = rows.get(n.id);
  const empty = !n.title && !n.body;
  if (empty !== !now) wrong.push(`${n.id} there or not`);
  if (!now) continue;
  const same =
    now.title === n.title && now.createdAt === n.createdAt && now.updatedAt === n.updatedAt && now.kind === n.kind;
  if (!same) wrong.push(`${n.id} title, time or kind`);
  const inTrash = n.deleted || n.id === 'n-welcome';
  if (Boolean(now.trashedAt) !== inTrash) wrong.push(`${n.id} trash`);
  // The extra notes have no picture, address or sign that means something, so nothing needs to be taken out.
  if (n.title.startsWith('Extra') && letters(words(JSON.parse(now.doc))) !== letters(n.body))
    wrong.push(`${n.id} words`);
}
check(
  `${records.notes.length} old notes: record, title, times and words are the same`,
  !wrong.length,
  wrong.slice(0, 5),
);
const first = rows.get(records.notes.find((n) => n.title === 'Parliament').id);
const doc = JSON.stringify(JSON.parse(first.doc));
check(
  'a note keeps its look, pin, comment, link and picture',
  first.page === '{"width":"wide","paper":"ruled","font":"serif"}' &&
    first.pinnedAt === first.updatedAt &&
    /"type":"comment"/.test(doc) &&
    /"type":"noteLink","attrs":\{"id":"00000000-0000-4000-8000-000000000002"/.test(doc) &&
    /"type":"picture","attrs":\{"id":"[0-9a-f]{32}","width":45/.test(doc),
  doc,
);
// Phase 03 adds pictures of the old page beside them.
const files = ask(one, "SELECT id, mime, size, name FROM files WHERE name <> 'Old page'");
check(
  'every picture, recording, document and drawing is there with all its bytes',
  files.length === 5 &&
    files.every((f) => {
      const folder = path.join(one, 'Library', 'files', f.id.slice(0, 2));
      const name = readdirSync(folder).find((x) => x.startsWith(f.id));
      return name && statSync(path.join(folder, name)).size === f.size;
    }) &&
    [records.notes.find((n) => n.recordings?.length).recordings[0].size, 5000].every((s) =>
      files.some((f) => f.size === s),
    ),
  JSON.stringify(files),
);
const of = (sql) => ask(one, sql).map((r) => Object.values(r).join('|'));
const beside = [
  of('SELECT name FROM notebooks ORDER BY position').join(),
  of('SELECT s.name AS space, b.name FROM notebooks b JOIN spaces s ON s.id = b.spaceId').join(),
  of('SELECT text, dueOn FROM tasks').join(),
  of('SELECT query FROM searches').length,
  of('SELECT why FROM versions').join(),
].join('; ');
check(
  'notebooks in their order, the space, the task, the searches, the older text',
  beside ===
    'Inbox,Polity,Ethics; Prelims|Polity; Revise Polity|2026-12-24; 2; before the old pen marks,from the old Aven',
  beside,
);
check(
  'pen marks are kept as they were, and one stroke that lies nowhere surely is shown on the old page',
  [...kept.keys()].some((k) => k.startsWith('pageInk ')) &&
    good.includes('1 note with pen marks: 1 note shown as pictures.'),
);
const everyFile = readdirSync(one, { recursive: true, withFileTypes: true }).filter((e) => e.isFile());
const holdsKey = everyFile.filter((e) => {
  try {
    return readFileSync(path.join(e.parentPath, e.name)).includes('made-up-key');
  } catch {
    return false; // Chromium's own files are held while it runs; Aven writes nothing there
  }
});
check('the key of the old app is nowhere', !holdsKey.length, holdsKey.map((e) => e.name).join());
check(
  'a safety copy was made first',
  readdirSync(path.join(one, 'Library', 'backups')).some((n) => /^before-bringing-in-\d+\.db$/.test(n)),
);

// ---- the notes in the window ---------------------------------------------------------------------
check('two pads stand on Home as tabs', (await page.locator('.pad-tab').allTextContents()).join() === 'Today,Ideas');
await page.locator('.pad-tab', { hasText: 'Ideas' }).click();
check('and hold their words', (await page.locator('.scratch textarea').inputValue()) === 'Essay on water');
await page.locator('.scratch textarea').fill('Essay on water and rivers');
await page.locator('.pad-tab', { hasText: 'Today' }).click();
await page.getByRole('button', { name: 'New scratch pad' }).click();
await page.locator('.scratch textarea').fill('Third');
await page.locator('.pad-tab', { hasText: 'Pad 3' }).dblclick();
await page.keyboard.type('Maps');
await page.keyboard.press('Enter');
const pads = () => JSON.parse(ask(one, "SELECT value FROM settings WHERE key = 'scratchPads'")[0].value);
check(
  'a pad can be added, written in and renamed, and the others keep their words',
  await until(
    () =>
      pads()
        .map((p) => `${p.title}: ${p.text}`)
        .join('; ') === 'Today: Buy a pen; Ideas: Essay on water and rivers; Maps: Third',
  ),
  JSON.stringify(pads()),
);
await page.locator('.side-label', { hasText: /^Notes$/ }).click();
await page.locator('.list-row', { hasText: 'Parliament' }).first().click();
await page.locator('.note .pic img').first().waitFor();
check(
  'an old note opens with its picture and its comment',
  (await page
    .locator('.note .pic img')
    .first()
    .evaluate((i) => i.naturalWidth)) === 320 &&
    (await page.locator('.note [data-comment]').innerText()).includes('Council of States'),
);
check('nothing complained', !trouble.length, trouble.join('\n'));
for (const title of ['Slide from class', 'Text from a page']) {
  await page.keyboard.press('Control+k');
  await page.keyboard.type(title);
  await page.locator('.palette', { hasText: title }).waitFor();
  await page.waitForTimeout(300);
  await page.keyboard.press('Enter');
  await page.locator('.note', { hasText: title }).waitFor();
  await page.waitForTimeout(600); // longer than a save would wait
}
const opened = ask(one, 'SELECT id, doc, rev, updatedAt FROM notes').filter((n) => {
  const was = rows.get(n.id);
  return n.doc !== was.doc || n.rev !== was.rev || n.updatedAt !== was.updatedAt;
});
check('opening old notes changes none of them', !opened.length, opened.map((n) => n.id).join());
check(
  'nothing complained but the place of the missing picture',
  trouble.length === 1 && trouble[0].includes('404'),
  trouble.join('\n'),
);

// ---- the old recording ---------------------------------------------------------------------------
// Recorded a moment ago by the old Chromium itself, from its made-up sound.
const old = records.notes.find((n) => n.recordings?.length).recordings[0];
const [sound] = ask(one, "SELECT id, name, size, seconds, mime FROM files WHERE kind = 'recording'");
const stored = path.join(one, 'Library', 'files', sound.id.slice(0, 2), `${sound.id}.webm`);
check('it has its old name, length and size', sound.name === old.name && sound.seconds === old.duration && sound.size === old.size && sound.mime === 'audio/webm' && old.size > 3000, JSON.stringify({ sound, old })); // prettier-ignore
const bytes = readFileSync(stored);
// Its day is nowhere on the screen, but it is kept, to the letter, in the old record.
const [{ record }] = ask(one, "SELECT record FROM legacy WHERE kind = 'file' AND oldId = ?", old.id);
check('its old date is kept', JSON.parse(record).createdAt === old.createdAt, record.slice(0, 200));
const [bill] = ask(
  one,
  "SELECT id, doc, rev, updatedAt FROM notes WHERE title = 'Money Bill' AND doc LIKE '%\"recording\"%'",
);
// Two notes are called "Money Bill": this one stands in Polity.
await page.locator('.side-row', { hasText: 'Polity' }).first().click();
await page.locator(`.list-row[data-note="${bill.id}"]`).click();
const time = async () => (await page.locator('.note .rec-time').textContent()).split(' / ');
check('the player shows its length', await until(async () => (await time())[1] === '0:03'), (await time()).join(' / '));
await page.locator('.note .rec-play').click();
check('it plays', await until(async () => (await time())[0] >= '0:01'), (await time()).join(' / '));
await page.locator('.note .rec-play').click();
await page.locator('.note .rec-line').evaluate((line) => {
  line.value = String(Number(line.max) * 0.8);
  line.dispatchEvent(new Event('input', { bubbles: true }));
});
check('and jumps', await until(async () => (await time())[0] === '0:02'), (await time()).join(' / '));
await page.waitForTimeout(1200);
const [billNow] = ask(one, 'SELECT id, doc, rev, updatedAt FROM notes WHERE id = ?', bill.id);
check('playing it changed nothing: not the note, not the file', JSON.stringify(billNow) === JSON.stringify(bill) && readFileSync(stored).equals(bytes)); // prettier-ignore
check('and the old folder is the same to the byte', JSON.stringify(print(oldFolder)) === JSON.stringify(before));

// ---- again ---------------------------------------------------------------------------------------
const had = content(one);
await settings();
await page.getByRole('button', { name: 'Bring in again' }).click();
await comes(button('Bring them in'), 30_000);
check(
  'it knows what is here already',
  (await dialog().innerText()).includes(`${records.notes.length} notes are here already`),
);
await button('Bring them in').click();
await comes(dialog().getByText('Nothing new'), 60_000);
check(
  'a second run adds nothing and changes nothing',
  content(one).join('\n') === had.join('\n'),
  differs(had, content(one)),
);
check(
  'nor makes one more safety copy',
  readdirSync(path.join(one, 'Library', 'backups')).filter((n) => n.startsWith('before-bringing')).length === 1,
);
await page.keyboard.press('Escape');

// ---- letters typed in the moment in which it ends --------------------------------------------------
// The window reads the open note anew then. The library answers late here, as on a slow disk, so that letters surely
// fall between the reading and the showing.
await app.evaluate(({ ipcMain }) => {
  const plain = ipcMain._invokeHandlers.get('library');
  ipcMain._invokeHandlers.set('library', async (event, ...args) => {
    const answer = await plain(event, ...args);
    if (args[0] === 'readNote') await new Promise((done) => setTimeout(done, 400));
    return answer;
  });
});
await page.keyboard.press('Control+n');
const inNote = () => page.evaluate(() => document.querySelector('.note').editor.getText());
const title = () => page.locator('.note-title').inputValue();
const abc = 'abcdefghijklmnopqrstuvwxyz';
for (const [where, field, read] of [
  ['the note', '.note', inNote],
  ['its title', '.note-title', title],
]) {
  await settings();
  await page.getByRole('button', { name: 'Bring in again' }).click();
  await comes(button('Bring them in'), 30_000);
  await button('Bring them in').click();
  await page.keyboard.press('Escape'); // it goes on without its dialog
  await page.locator(field).click();
  await page.keyboard.press('Control+End');
  await page.evaluate(() => {
    window.over = false;
    new MutationObserver(() => {
      if (document.body.innerText.includes('Your old notes are here.')) window.over = true;
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });
  let typed = await read();
  let after = 0;
  for (let i = 0; i < 1500 && after < 30; i += 1) {
    const letter = abc[i % abc.length];
    await page.keyboard.press(letter);
    typed += letter;
    if (await page.evaluate(() => window.over)) after += 1;
    await page.waitForTimeout(25);
  }
  check(`it ended while one typed in ${where}`, after === 30);
  await page.waitForTimeout(1500);
  const now = await read();
  check(`no letter typed in ${where} is lost by it, and none is in another place`, now === typed, `${typed.length} typed, ${now.length} there`); // prettier-ignore
  const stored = ask(one, 'SELECT title, text FROM notes ORDER BY createdAt DESC LIMIT 1')[0];
  check('and the library has them', stored[field === '.note' ? 'text' : 'title'].trim() === typed.trim());
}
await shut();
await start(one);
await page.waitForTimeout(800);
check('it is not offered again at the next start', (await dialog().count()) === 0);
check(
  'and the work folder is gone',
  !existsSync(path.join(one, 'OldWork')) || !readdirSync(path.join(one, 'OldWork')).length,
);
await shut();

check(
  'the old folder is the same to the last byte',
  print(oldFolder).join('\n') === before.join('\n'),
  differs(before, print(oldFolder)),
);
end();
