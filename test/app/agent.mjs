/* npm run test:app: AI apps (phase 13b). The actions reached in the running app through the hook that exists only with
   AVEN_PROFILE: a change to the open note while the owner types, or composes Hindi, or is on Home; Ctrl+Z; "Undo";
   pictures from the web, from bytes and from a folder; and the main process timed while an app makes 200 notes. */
import { createServer } from 'node:http';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import electronPath from 'electron';
import { _electron } from 'playwright-core';
import { clean, scratch, until } from './app.mjs';
import { holds, tellHolds, watchHolds } from './holds.mjs';
import { start } from './pasteKit.mjs';
import { pngOf } from '../fixtures/pictures.ts';

let outside = 0;
const say = (name, ok, more = '') => {
  if (!ok) outside += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};

// ---- without AVEN_PROFILE there is no hook ----------------------------------------------------------------------
// Only on Linux, where the folder Aven then uses can be moved into scratch: never near anyone's library.
if (process.platform === 'linux') {
  const home = scratch();
  const env = { ...process.env, HOME: home, XDG_CONFIG_HOME: path.join(home, 'config'), XDG_DATA_HOME: path.join(home, 'data') }; // prettier-ignore
  delete env.AVEN_PROFILE;
  const app = await _electron.launch({ executablePath: electronPath, args: ['.', '--no-sandbox'], env });
  const first = await app.firstWindow();
  // Closed before its window can answer whether all is saved, Aven asks the person, and nobody is there to.
  await first.waitForSelector('.window', { timeout: 30_000 });
  const seen = await app.evaluate(({ app: a }) => ({ folder: a.getPath('userData'), hook: typeof globalThis.avenAgent })); // prettier-ignore
  say('without AVEN_PROFILE the folder is in scratch', seen.folder.startsWith(home), seen.folder);
  say('without AVEN_PROFILE there is no hook', seen.hook === 'undefined', seen.hook);
  await app.close();
  clean(home);
}

const picture = pngOf(2400, 1600, 3);
const asked = [];
const web = createServer((request, response) => {
  asked.push(request.url);
  if (request.url === '/map.png') {
    response.writeHead(200, { 'content-type': 'image/png' });
    response.end(Buffer.from(picture));
  } else if (request.url === '/round.png') {
    response.writeHead(302, { location: 'http://127.0.0.1:1/map.png' });
    response.end();
  } else {
    response.writeHead(404);
    response.end();
  }
});
await new Promise((done) => web.listen(0, '127.0.0.1', done));
const origin = `http://127.0.0.1:${web.address().port}`;
process.env.AVEN_WEB_URL = origin;

const kit = await start();
const { check, wait, sql, one } = kit;
const page = kit.page;
const call = (name, input = {}, app = 'Claude') =>
  kit.app.evaluate((_e, args) => globalThis.avenAgent(...args), ['here', app, name, input]);
const got = async (name, input, app) => {
  const r = await call(name, input, app);
  if (!r.ok) process.stdout.write(`     ${name}: ${r.said}\n`);
  return r.result;
};
const off = await call('list_tags');
check('off until the owner switches it on', !off.ok && /off in Aven's Settings/.test(off.said), off.said);
const settings = async () => {
  await page.keyboard.press('Control+,');
  await page.locator('.set-groups .side-row', { hasText: 'AI apps' }).click();
};
await settings();
const here = page.getByRole('switch', { name: 'On this computer' });
const online = page.getByRole('switch', { name: 'Online' });
check('both switches are off at first', (await here.getAttribute('aria-checked')) === 'false' && (await online.getAttribute('aria-checked')) === 'false'); // prettier-ignore
await online.click({ force: true }); // greyed, so it says it is not enabled
check('the online door cannot be switched yet', (await online.getAttribute('aria-checked')) === 'false' && (await online.getAttribute('data-tip')) === 'The online door is not built yet'); // prettier-ignore
await here.click();
check('switched on', await until(async () => (await here.getAttribute('aria-checked')) === 'true'));
await page.keyboard.press('Escape');
check('on, the list answers', (await call('list_tags')).ok);

const para = (bid, text) => ({ type: 'paragraph', attrs: { bid }, ...(text ? { content: [{ type: 'text', text }] } : {}) }); // prettier-ignore
const note = await kit.make('Money', [para('a', 'first block'), para('b', 'second block'), para('c', 'third block')]);
await kit.open('Money');
const words = () => page.evaluate(() => document.querySelector('.note').editor.getJSON().content.map((n) => (n.content ?? []).map((t) => t.text ?? '').join(''))); // prettier-ignore
const text = async () => (await words()).filter(Boolean).join(' | ');
const rev = () => one('SELECT rev FROM notes WHERE id = ?', note).rev;
/** Puts the caret at the end of a block, by its id: a line that wraps ends where the next begins. */
const atEndOf = async (bid) => {
  await page.evaluate((id) => {
    const { editor } = document.querySelector('.note');
    let end = null;
    editor.state.doc.descendants((n, pos) => {
      if (n.attrs.bid === id) end = pos + n.nodeSize - 1;
    });
    editor.view.focus();
    editor.commands.setTextSelection(end);
  }, bid);
  await wait(150);
};
const read = () => got('read_note', { note });
const replace = (block, markdown, at) => call('edit_note', { note, rev: at, edits: [{ do: 'replace', block, markdown }] }); // prettier-ignore

// ---- a change waits for the owner to stop, then is one step of undo ------------------------------------------------
await atEndOf('c');
await page.keyboard.type(' typed');
let last = Date.now();
await kit.saved();
let at = (await read()).rev;
let began;
const first = await replace('a', 'first block, **by the app**', at);
const took = Date.now() - last;
check('the change is made in the open note', first.ok && (await text()).startsWith('first block, by the app'), `${first.said} ${await text()}`); // prettier-ignore
check('and only two quiet seconds after the last key', took >= 2000, `${took} ms`);
check('the change is saved', (await until(async () => sql('SELECT doc FROM notes WHERE id = ?', note)[0].doc.includes('by the app'))) && rev() > at); // prettier-ignore
check('History keeps the note as it was', sql("SELECT why FROM versions WHERE noteId = ? AND why = 'before Claude changed it'", note).length === 1); // prettier-ignore
await page.keyboard.press('Control+z');
check('Ctrl+Z takes the app’s change back, and only it', (await text()) === 'first block | second block | third block typed', await text()); // prettier-ignore
await page.keyboard.press('Control+y');
await page.keyboard.type('X');
check('the caret stayed where it was', (await text()) === 'first block, by the app | second block | third block typedX', await text()); // prettier-ignore
await page.keyboard.press('Control+z');
await page.keyboard.press('Control+z');
await page.keyboard.press('Control+z');
check('the owner’s own steps of undo stay', (await text()) === 'first block | second block | third block', await text()); // prettier-ignore
await page.keyboard.press('Control+y');
await page.keyboard.press('Control+y');
await kit.saved();

// ---- typing without a pause while an app changes another block ----------------------------------------------------
const typeFor = async (ms, every = 120) => {
  const typed = [];
  const until_ = Date.now() + ms;
  while (Date.now() < until_) {
    const word = ` w${typed.length}`;
    typed.push(word);
    await page.keyboard.type(word);
    await wait(every);
  }
  return typed.join('');
};
await atEndOf('c');
at = (await read()).rev;
let typing = typeFor(5000);
await wait(600);
let pending = replace('a', 'first block, anew', at);
let typed = await typing;
let answer = await pending;
check('an app that read before the owner typed must read again', !answer.ok && /Read the note again/.test(answer.said), answer.said); // prettier-ignore
check('every letter typed is there', (await text()).endsWith(`third block typed${typed}`), (await text()).slice(-80));
check(
  'the other block is as it was',
  (await text()).startsWith('first block, by the app'),
  (await text()).slice(0, 60),
);

await page.keyboard.type(' more');
await kit.saved();
at = (await read()).rev;
await page.keyboard.type(' y');
pending = replace('a', 'first block, anew', at);
await wait(400);
typed = await typeFor(3000);
answer = await pending;
check('typing just after the app’s call: the app reads again', !answer.ok && /Read the note again/.test(answer.said), answer.said); // prettier-ignore
check('every letter typed is there', (await text()).endsWith(typed), (await text()).slice(-80));
await kit.saved();
const elsewhere = await kit.make('Elsewhere', [para('z', 'another note')]);
await atEndOf('c');
pending = replace('a', 'first block, anew', rev());
typing = typeFor(4000);
await wait(300);
began = Date.now();
const other = await call('edit_note', { note: elsewhere, rev: 1, edits: [{ do: 'replace', block: 'z', markdown: 'changed meanwhile' }] }); // prettier-ignore
check('a change to another note waits for no one', other.ok && Date.now() - began < 1500, `${Date.now() - began} ms ${other.said}`); // prettier-ignore
typed += await typing;
await pending;
await kit.saved();
await page.keyboard.press('Control+z');
check('Ctrl+Z takes back the owner’s typing, as ever', !(await text()).endsWith(typed), (await text()).slice(-60));
await page.keyboard.press('Control+y');
await kit.saved();

pending = replace('a', 'first block, anew', rev());
typed = await typeFor(22_000, 400);
answer = await pending;
check(
  'after 20 s of typing the change is refused',
  !answer.ok && /writing in this note/.test(answer.said),
  answer.said,
);
check('every letter typed is there', (await text()).endsWith(typed), (await text()).slice(-80));
await kit.saved();

// ---- Hindi composed while a change waits ----------------------------------------------------------------------
const cdp = await kit.app.context().newCDPSession(page);
const compose = (s) => cdp.send('Input.imeSetComposition', { text: s, selectionStart: s.length, selectionEnd: s.length }); // prettier-ignore
await atEndOf('c');
await page.keyboard.type(' ');
await kit.saved();
await wait(2500);
at = rev();
await compose('र');
pending = replace('b', 'second block, by the app', at);
for (const step of ['रा', 'राज', 'राज्', 'राज्य']) {
  await wait(700);
  await compose(step);
}
await cdp.send('Input.insertText', { text: 'राज्य' });
answer = await pending;
check('a word being composed comes whole', (await text()).endsWith(' राज्य'), (await text()).slice(-30));
check(
  'and the app reads again, as the words changed',
  !answer.ok && /Read the note again/.test(answer.said),
  answer.said,
);
await kit.saved();
answer = await replace('b', 'second block, by the app', rev());
check('then the change is made', answer.ok && (await text()).includes('second block, by the app') && (await text()).endsWith(' राज्य'), await text()); // prettier-ignore

// ---- on Home: the editor still holds the note -----------------------------------------------------------------
await kit.saved();
await page.locator('.side-label', { hasText: /^Home$/ }).click();
answer = await replace('a', 'first block from Home', rev());
check('a change while Home is shown', answer.ok, answer.said);
await kit.open('Money');
check('the note shows it', (await text()).startsWith('first block from Home'), await text());
await page.locator('.note p', { hasText: 'first block' }).click();
await page.keyboard.press('Control+z');
check('and Ctrl+Z takes it back there too', !(await text()).startsWith('first block from Home'), await text());
await page.keyboard.press('Control+y');
await kit.saved();

// ---- title, tag, trash and back, in the open note --------------------------------------------------------------
answer = await call('rename_note', { note, rev: rev(), title: 'Money Bills' });
check('the title field shows the new title', answer.ok && (await until(async () => (await kit.title()) === 'Money Bills')), `${answer.said} ${await kit.title()}`); // prettier-ignore
await got('tag_note', { note, tag: 'polity' });
check('the tag shows at the foot of the note', await until(async () => (await page.locator('.note-foot .chip', { hasText: 'polity' }).count()) === 1)); // prettier-ignore
await got('delete_note', { note });
check('the open note goes into the trash, and is only read', await until(async () => (await page.locator('.trash-bar').count()) === 1)); // prettier-ignore
await got('restore_note', { note });
check('and comes back', await until(async () => (await page.locator('.trash-bar').count()) === 0));

// ---- the owner's "Undo", to the byte -----------------------------------------------------------------------
await kit.saved();
const before = one('SELECT doc, title FROM notes WHERE id = ?', note);
answer = await call('format_text', { note, rev: rev(), block: 'a', words: 'Home', format: 'highlight' });
check('a highlight in the open note', answer.ok && (await page.locator('.note mark', { hasText: 'Home' }).count()) === 1, answer.said); // prettier-ignore
const undone = await page.evaluate((id) => window.aven.ask('agent.undo', [id]), answer.result.change);
check('Undo takes it back', undone.ok && (await page.locator('.note mark').count()) === 0, JSON.stringify(undone));
const after = one('SELECT doc, title FROM notes WHERE id = ?', note);
check('the note is as it was, to the byte', after.doc === before.doc && after.title === before.title);

// A bare address stays words: nothing is made a link by an app's change, so "Undo" comes back to the byte.
const plain = await kit.make('Address', [para('x', 'see https://example.org/page '), para('y', 'other words')]);
await kit.open('Address');
const bytes = () => one('SELECT doc FROM notes WHERE id = ?', plain).doc;
const was = bytes();
answer = await call('edit_note', { note: plain, rev: one('SELECT rev FROM notes WHERE id = ?', plain).rev, edits: [{ do: 'remove', block: 'x' }] }); // prettier-ignore
check(
  'a block with an address taken out of the open note',
  answer.ok && !(await text()).includes('example.org'),
  answer.said,
);
const took_ = await page.evaluate((id) => window.aven.ask('agent.undo', [id]), answer.result.change);
check('comes back by "Undo" as words, to the byte', took_.ok && (await page.locator('.note a').count()) === 0 && bytes() === was, `${JSON.stringify(took_)} ${await page.locator('.note a').count()}`); // prettier-ignore
await kit.open('Money Bills');

// ---- pictures --------------------------------------------------------------------------------------------
const own = scratch();
mkdirSync(path.join(own, 'Pictures'));
writeFileSync(path.join(own, 'Pictures', 'slide.png'), Buffer.from(pngOf(1800, 1000, 5)));
await kit.app.evaluate(({ app }, folder) => app.setPath('pictures', folder), path.join(own, 'Pictures'));
answer = await call('add_picture', { note, rev: rev(), url: `${origin}/map.png`, caption: 'From the web' });
check('a picture from the web goes into the open note', answer.ok && (await until(async () => (await page.locator('.note .picture, .note img').count()) > 0)), answer.said); // prettier-ignore
const fromWeb = answer.result?.picture;
answer = await call('add_picture', { note, rev: rev(), url: `${origin}/round.png` });
check('a redirect to this computer is refused', !answer.ok, answer.said);
answer = await call('add_picture', { note, rev: rev(), url: 'http://192.168.1.1/a.png' });
check('an address of the home network is refused', !answer.ok && /public web/.test(answer.said), answer.said);
answer = await call('add_picture', { note, rev: rev(), file: path.join(own, 'Pictures', 'slide.png') });
check('a picture from the Pictures folder', answer.ok, answer.said);
const fromFile = answer.result?.picture;
const look = async (id) => {
  const r = await call('look_at_picture', { note, picture: id });
  if (!r.ok) return r.said;
  return kit.app.evaluate(({ nativeImage }, p) => ({ ...nativeImage.createFromBuffer(Buffer.from(p.data, 'base64')).getSize(), mime: p.mime, bytes: p.data.length }), r.picture); // prettier-ignore
};
await watchHolds(kit.app);
let seen = await look(fromWeb);
check('a large picture is shown at most 1600 px', seen.width === 1600 && seen.height === 1067, JSON.stringify(seen));
seen = await look(fromFile);
check('a middle one too', seen.width === 1600 && seen.height === 889, JSON.stringify(seen));
let held = await holds(kit.app, 3);
process.stdout.write(`     looking at two pictures held the main process ${held.map((h) => `${h.ms} (${h.computing} computing)`).join(', ') || 'not at all'}\n`); // prettier-ignore
check('and held the main process for no more than 50 ms of computing', held.every((h) => h.computing <= 50), ''); // prettier-ignore
tellHolds(held.filter((h) => h.computing > 50));
// Claude's app takes no long answer: a picture of much detail is made rougher, or smaller, until it is short enough.
const noise = await page.evaluate(() => {
  const canvas = Object.assign(document.createElement('canvas'), { width: 1800, height: 1500 });
  const draw = canvas.getContext('2d');
  const image = draw.createImageData(1800, 1500);
  for (let i = 0; i < image.data.length; i += 1) image.data[i] = i % 4 === 3 ? 255 : Math.random() * 256;
  draw.putImageData(image, 0, 0);
  return canvas.toDataURL('image/png').split(',')[1];
});
writeFileSync(path.join(own, 'Pictures', 'noise.png'), Buffer.from(noise, 'base64'));
answer = await call('add_picture', { note, rev: rev(), file: path.join(own, 'Pictures', 'noise.png') });
seen = answer.ok ? await look(answer.result.picture) : answer.said;
check('a picture of much detail comes under 900,000 letters', seen.bytes > 0 && seen.bytes <= 900_000 && seen.mime === 'image/jpeg' && seen.width <= 1600, JSON.stringify(seen)); // prettier-ignore

// A picture may hold a script (SVG): shown to an app it is drawn, and nothing in it runs or asks for anything.
const script = `const at = '${origin}/ran'; new Image().src = at; fetch(at); fetch('aven://app/index.html').then((r) => r.text()).then((t) => fetch(at + t.length));`; // prettier-ignore
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="90" height="60" onload="${script.replaceAll('"', '&quot;')}"><rect width="90" height="60" fill="red"/><image href="${origin}/ran.png" width="9" height="9"/><script>${script}</script></svg>`;
answer = await call('add_picture', { note, rev: rev(), data: Buffer.from(svg).toString('base64') });
const drawn = answer.result?.picture;
seen = drawn ? await look(drawn) : answer.said;
check('a picture with a script in it is drawn for an app', seen.width === 90 && seen.height === 60, JSON.stringify(seen)); // prettier-ignore
const opened = await kit.app.evaluate(async ({ BrowserWindow }, id) => {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
  await win.loadURL(`aven://app/file/${id}`).catch(() => undefined);
  await new Promise((done) => setTimeout(done, 700));
  win.destroy();
  return true;
}, drawn);
check('and nothing in it runs, not even where it is opened as a page', opened && !asked.some((a) => a.startsWith('/ran')), asked.join()); // prettier-ignore

// ---- show_note -------------------------------------------------------------------------------------------
await page.locator('.side-label', { hasText: /^Home$/ }).click();
await wait(2200);
await got('show_note', { note });
check('show_note opens the note', await until(async () => (await kit.title()) === 'Money Bills'));
// The owner may be writing to the app that asked, as the window comes to the front: in a note that was open with its
// caret, and in one just made, which takes the caret by itself.
const justMade = (await got('make_note', { title: 'Just made', markdown: 'by the app' })).note;
for (const [what, id] of [
  ['open', note],
  ['just made', justMade],
]) {
  if (id === note) await atEndOf('c');
  await wait(2200);
  const untouched = one('SELECT doc, title FROM notes WHERE id = ?', id);
  await got('show_note', { note: id });
  await page.keyboard.type('meant for the other app');
  await page.keyboard.press('Enter');
  await wait(1500);
  const now = one('SELECT doc, title FROM notes WHERE id = ?', id);
  check(`keys that come right after show_note go into no note (${what})`, JSON.stringify(now) === JSON.stringify(untouched) && !(await text()).includes('meant for'), (await text()).slice(-60)); // prettier-ignore
}
await kit.open('Money Bills');

// ---- the 50 ms rule: 200 notes made, a long note read, a search ------------------------------------------------
const long = await kit.make('Long', Array.from({ length: 2000 }, (_, i) => para(`l${i}`, `Line ${i} of the Constitution, भाग पाँच, with words to fill the line.`))); // prettier-ignore
await wait(500);
await watchHolds(kit.app);
began = Date.now();
for (let i = 0; i < 200; i += 1) await got('make_note', { title: `Made ${i}`, markdown: `## Part ${i}\n\n- a line\n- a second` }); // prettier-ignore
const made = Date.now() - began;
for (let from = '0'; from !== undefined;) from = (await got('read_note', { note: long, from })).next;
for (let i = 0; i < 20; i += 1) await got('search_notes', { words: i % 2 ? 'Constitution' : 'पाँच', limit: 50 });
await wait(600);
held = await holds(kit.app, 8);
const worst = Math.max(0, ...held.map((h) => h.computing));
process.stdout.write(`     200 notes in ${made} ms; the longest holds: ${held.slice(0, 4).map((h) => `${h.ms} ms (${h.computing} computing)`).join(', ')}\n`); // prettier-ignore
check('no action computes for more than 50 ms at a time', worst <= 50, `${worst} ms`);
tellHolds(held.filter((h) => h.computing > 50));
check('200 notes were made', sql("SELECT count(*) AS n FROM notes WHERE title LIKE 'Made %'")[0].n === 200);

// ---- Settings: the apps that came, and what they did ---------------------------------------------------------
await page.locator('.side-label', { hasText: /^Home$/ }).click();
// Claude put one there before: on this computer all apps are counted together, as a name proves nothing.
for (let i = 0; i < 19; i += 1) await got('delete_note', { note: (await got('make_note', { title: `Gone ${i}` }, 'Gemini')).note }, 'Gemini'); // prettier-ignore
const extra = (await got('make_note', { title: 'Gone 20' }, 'Gemini')).note;
const stopped = await call('delete_note', { note: extra }, 'Gemini');
check('the twenty-first note into the trash stops the app', !stopped.ok && /stopped/.test(stopped.said), stopped.said);
for (const name of ['Claude', 'A new name']) check(`and no other name gets past it (${name})`, /stopped/.test((await call('list_tags', {}, name)).said)); // prettier-ignore
await settings();
const row = (name) => page.locator('.set-row', { has: page.locator('b', { hasText: new RegExp(`^${name}$`) }) });
check('each app that came is listed', await until(async () => (await row('Claude').count()) === 1 && (await row('Gemini').count()) === 1)); // prettier-ignore
check('the stopped one says so', /Stopped/.test(await row('Gemini').innerText()));
await row('Gemini').getByRole('button', { name: 'Let it go on' }).click();
await until(async () => (await row('Gemini').getByRole('button', { name: 'Let it go on' }).count()) === 0);
check('and may go on once the owner lets it', (await call('delete_note', { note: extra }, 'Gemini')).ok);
const top = page.locator('.agent-change').first();
check('what apps did is listed, the newest first, also while it is open', await until(async () => (await page.locator('.agent-change').count()) > 0 && /Gemini: Moved it to the trash/.test(await top.innerText())), await top.innerText()); // prettier-ignore
await top.getByRole('button', { name: 'Undo' }).click();
check('"Undo" there takes it back', (await until(async () => (await top.innerText()).includes('Taken back'))) && one('SELECT trashedAt FROM notes WHERE id = ?', extra).trashedAt === null); // prettier-ignore
check('a page of the list is 50', (await page.locator('.agent-change').count()) === 50);
await page.getByRole('button', { name: 'Show more' }).click();
check('and more comes', await until(async () => (await page.locator('.agent-change').count()) > 50));
await top.locator('.agent-note').click();
check('a note named there opens', await until(async () => (await kit.title()) === 'Gone 20'), await kit.title());

web.close();
clean(own);
if (outside) check('without AVEN_PROFILE: see above', false);
await kit.end();
