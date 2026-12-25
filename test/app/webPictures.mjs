/* npm run test:app: web pictures in old notes brought in from a made-up copy of an old library, got from a
   server of this test on this computer. Nothing is fetched without a press; each got picture is kept with its
   address; the chip says why one did not come; no other note changes; one press is one step of undo.
   Runs by itself: it waits out the 15 seconds of a slow picture. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { pngOf } from '../fixtures/pictures.ts';
import { start, until } from './pasteKit.mjs';

// ---- the server --------------------------------------------------------------------------------------
const asked = [];
const server = createServer((req, res) => {
  const url = req.url ?? '';
  asked.push(url);
  const ok = /^\/ok-(\d+)\.png$/.exec(url);
  if (ok) return void res.end(pngOf(200, 120, Number(ok[1])));
  if (/^\/(tiny|icon)-\d+\.png$/.test(url)) return void res.end(pngOf(16, 16, 3));
  if (url.startsWith('/late.png')) return void setTimeout(() => res.end(pngOf(64, 64, 99)), 2500);
  if (url === '/gone.png') return void res.writeHead(404).end('gone');
  if (url === '/text.png') return void res.end('<html>a page, not a picture</html>');
  if (url === '/large.png') {
    res.writeHead(200, { 'content-type': 'image/png', 'content-length': String(21 * 1024 * 1024) });
    return void res.write(pngOf(8, 8));
  }
  // /slow.png: the head comes, the rest never does.
  res.writeHead(200);
  res.write(pngOf(8, 8).slice(0, 12));
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const site = `http://127.0.0.1:${server.address().port}`;

// ---- a made-up old library ----------------------------------------------------------------------------
const kit = await start({ netLog: true });
const { check, wait, sql, one, page } = kit;
const drive = path.join(kit.profile, 'Aven Notes');
mkdirSync(path.join(drive, 'notes'), { recursive: true });
const note = (n, title, body) =>
  writeFileSync(
    path.join(drive, 'notes', `${title}--0000040${n}.md`),
    `---\naven: 1\nid: "00000000-0000-4000-8000-00000000040${n}"\ntitle: "${title}"\nnotebook: "Press"\ntags: []\npinned: false\ndeleted: false\ncreated: "2026-10-0${n}T06:30:00.000Z"\nupdated: "2026-10-0${n}T06:31:00.000Z"\nbodyLength: ${body.length}\n---\n${body}`,
  );
const pictures = Array.from({ length: 20 }, (_, i) => `${site}/ok-${i + 1}.png`);
const tiny = [1, 2, 3].map((i) => `${site}/tiny-${i}.png`);
// Two of the old app's sizes: known to be small before anything is asked.
const icons = [1, 2].map((i) => `${site}/icon-${i}.png`);
const bad = ['gone', 'slow', 'large', 'text'].map((n) => `${site}/${n}.png`);
note(
  1,
  'Newspaper page',
  [
    'A page about the monsoon, with its buttons.',
    ...pictures.map((u, i) => `![](${u}) Paragraph ${i + 1} about rain.`),
    icons.map((u) => `![|24px](${u})`).join(' '),
    tiny.map((u) => `![](${u})`).join(' '),
    ...bad.map((u, i) => `![](${u}) Words beside picture ${i + 1}.`),
  ].join('\n\n'),
);
note(2, 'One picture', `Before.\n\n![A map|40%](${site}/ok-90.png)\n\nAfter.`);
note(3, 'Left while getting', `![](${site}/late.png) ![](${site}/ok-91.png)`);
note(4, 'No pictures', 'Words only, with a [link](https://example.org).');
note(5, 'Pen while getting', `Words.\n\n![](${site}/late.png?pen)`);

await kit.app.evaluate(({ dialog }, folder) => {
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
}, drive);
await page.locator('.side-row', { hasText: 'Settings' }).click();
await page.locator('.set-groups button', { hasText: 'Import and export' }).click();
await page.getByRole('button', { name: 'Choose folder' }).click();
const dialog = page.locator('.dialog.bring');
await dialog.getByRole('button', { name: 'Bring them in' }).click({ timeout: 20_000 });
await dialog.locator('.bring-good').waitFor({ timeout: 20_000 });
await dialog.getByRole('button', { name: 'Start writing' }).click();
const id = (title) => one('SELECT id FROM notes WHERE title = ?', title).id;
const chipsOf = (title) => {
  const out = [];
  const visit = (n) => {
    if (n.type === 'picture') out.push(n.attrs);
    (n.content ?? []).forEach(visit);
  };
  kit.doc(id(title)).forEach(visit);
  return out;
};
check(
  'they come in as chips that hold their address',
  chipsOf('Newspaper page').length === 29 && chipsOf('Newspaper page').every((c) => !c.id && c.src),
);
await wait(1000);
const others = () =>
  JSON.stringify(sql('SELECT id, doc, rev, updatedAt FROM notes WHERE title != ? ORDER BY id', 'Newspaper page'));
const whole = kit.snapshot();

// ---- opening changes and fetches nothing ----------------------------------------------------------------
for (const title of ['No pictures', 'Left while getting', 'One picture', 'Newspaper page']) await kit.open(title);
await wait(1500);
check('opening notes with web pictures asks for nothing', asked.length === 0, asked.join(' '));
check('and changes no note, time or version', kit.snapshot() === whole);
const webChips = page.locator('.note .pic.is-web');
check(
  'each chip says where it is from',
  (await webChips.count()) === 29 && (await webChips.first().textContent()).includes('Picture from 127.0.0.1'),
);
check('one line above the note offers all', (await page.locator('.web-bar').textContent()).includes('29 pictures'));

// ---- one by its own button ----------------------------------------------------------------------------
await kit.open('One picture');
await page.locator('.note .pic-get').click();
await until(async () => (await page.locator('.note .pic img').count()) === 1);
await kit.saved();
const [single] = chipsOf('One picture');
check(
  '"Get it" keeps the picture in the library, with its address and size in the note',
  single.id && single.src === `${site}/ok-90.png` && single.width === 40 && single.caption === 'A map',
  JSON.stringify(single),
);
check('the file is in the library', one('SELECT size FROM files WHERE id = ?', single.id)?.size > 0);
check('only that one was asked for', asked.join() === '/ok-90.png', asked.join());
await page.locator('.note').click({ position: { x: 5, y: 5 } });
await page.keyboard.press('Control+End');
await page.keyboard.press('Control+z');
await kit.saved();
check('one undo brings the chip back', !chipsOf('One picture')[0].id);
await page.keyboard.press('Control+y');
await kit.saved();
check(
  'and redo the picture, with nothing asked again',
  chipsOf('One picture')[0].id === single.id && asked.length === 1,
);

// ---- all of them --------------------------------------------------------------------------------------
asked.length = 0;
await kit.open('Newspaper page');
const before = chipsOf('Newspaper page');
const calm = others();
const began = Date.now();
await page.locator('.web-bar button', { hasText: 'Get all' }).click();
check(
  'while they are got each chip says so',
  await until(async () => (await webChips.first().textContent()).includes('Getting'), 2000),
);
await page.keyboard.press('Control+z'); // nothing has come yet: it takes back nothing of the chips
await until(
  async () =>
    (
      await page
        .locator('.toast span')
        .textContent({ timeout: 200 })
        .catch(() => '')
    ).includes('got'),
  25_000,
);
const took = Date.now() - began;
process.stdout.write(`     "Get all" took ${took} ms\n`);
await kit.saved();
const after = chipsOf('Newspaper page');
const got = after.filter((c) => c.id);
check(
  'every good picture came, and keeps its address',
  got.length === 20 && got.every((c) => pictures.includes(c.src)),
  `${got.length}`,
);
check(
  'the pictures known to be small were not asked for; the other small ones were and stayed chips',
  !asked.some((a) => a.startsWith('/icon-')) && asked.filter((a) => a.startsWith('/tiny-')).length === 3,
  asked.filter((a) => /tiny|icon/.test(a)).join(),
);
check(
  'the toast says what came',
  (await kit.toast()) === '20 pictures got. 4 could not be got; each says why. 3 very small ones left out',
  await kit.toast(),
);
const says = await webChips.allTextContents();
const has = (words) => says.filter((s) => s.includes(words)).length;
check(
  'each that did not come says what became of it',
  has('is not there any more') === 1 &&
    has('took too long') === 1 &&
    has('is larger than 20 MB') === 1 &&
    has('is not a picture') === 1 &&
    has('is very small') === 3,
  says.join(' | '),
);
check('the slow one was given 15 seconds', took > 14_000 && took < 20_000, `${took}`);
check('the other notes are as they were', others() === calm);
await page.locator('.note p', { hasText: 'A page about' }).click();
await page.keyboard.press('Control+z');
await kit.saved();
const places = (list) => JSON.stringify(list.map((c) => [c.id ?? null, c.src, c.width ?? null, c.caption]));
check(
  'one undo brings all the chips back',
  places(chipsOf('Newspaper page')) === places(before),
  places(chipsOf('Newspaper page')).slice(0, 300),
);
await page.keyboard.press('Control+y');
await kit.saved();
check('and redo the pictures', chipsOf('Newspaper page').filter((c) => c.id).length === 20);

// ---- kept for the next time -----------------------------------------------------------------------------
await kit.open('No pictures');
await kit.open('Newspaper page');
check(
  'what became of the others is still said when the note is opened again',
  (await webChips.allTextContents()).filter((s) => s.includes('is not there any more')).length === 1,
);
const gone = webChips.filter({ hasText: 'is not there any more' });
asked.length = 0;
await gone.locator('.pic-get').click();
await until(async () => asked.length === 1);
await wait(500);
check('"Try again" asks once more', asked.join() === '/gone.png', asked.join());
check(
  'a failed try changes no note',
  (await page.locator('.save-state').textContent()) === 'All changes saved' &&
    chipsOf('Newspaper page').filter((c) => c.id).length === 20,
);

// ---- left while getting ----------------------------------------------------------------------------------
await kit.open('Left while getting');
await page.locator('.web-bar button', { hasText: 'Get all' }).click();
await kit.open('No pictures');
const sits = kit.snapshot();
await until(async () => chipsOf('Left while getting').filter((c) => c.id).length === 2, 8000);
check(
  'a note left while its pictures were got still has them',
  chipsOf('Left while getting').filter((c) => c.id).length === 2,
  JSON.stringify(chipsOf('Left while getting')),
);
check(
  'and the note that was open is as it was',
  sql('SELECT doc FROM notes WHERE title = ?', 'No pictures')[0].doc ===
    JSON.parse(sits)[0].find((n) => n.title === 'No pictures').doc,
);
await kit.open('Left while getting');
check('and shows them', await until(async () => (await page.locator('.note .pic img').count()) === 2));

// ---- the pen taken up while one is got --------------------------------------------------------------------
const many = () => sql('SELECT count(*) AS n FROM notes')[0].n;
const notes = many();
await kit.open('Pen while getting');
await page.locator('.note .pic-get').click();
await page.keyboard.press('Control+Shift+D');
await until(async () => (await page.locator('.note .pic img').count()) === 1, 8000);
await page.keyboard.press('Control+Shift+D');
await page.locator('.note p', { hasText: 'Words.' }).click();
await page.keyboard.press('End');
await page.keyboard.type(' More words.');
await kit.saved();
check(
  'a picture that comes while the pen is on goes in, and no second copy of the note is made',
  chipsOf('Pen while getting')[0].id &&
    many() === notes &&
    JSON.stringify(kit.doc(id('Pen while getting'))).includes('More words.'),
  `${many()} ${notes} ${JSON.stringify(kit.doc(id('Pen while getting')))}`,
);

// ---- "Remove all chips" ----------------------------------------------------------------------------------
await kit.open('Newspaper page');
const chips = chipsOf('Newspaper page').filter((c) => !c.id).length;
await page.locator('.web-bar button', { hasText: 'Remove all chips' }).click();
await kit.saved();
check('"Remove all chips" takes the chips and no picture', chipsOf('Newspaper page').length === 20 && chips === 9);
check('and the bar goes', (await page.locator('.web-bar').count()) === 0);
await page.keyboard.press('Control+z');
await kit.saved();
check('one undo brings them back', chipsOf('Newspaper page').length === 29);

// ---- what was asked for ------------------------------------------------------------------------------------
await kit.app.close();
await new Promise((done) => {
  setTimeout(done, 500);
});
const elsewhere = kit.asked().filter((u) => !u.startsWith(site));
check('nothing but the pictures pressed for was asked of the internet', !elsewhere.length, elsewhere.join(' '));
server.closeAllConnections();
server.close();
await kit.end();
