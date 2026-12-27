/* npm run test:app: files coming in as the owner meets it: a folder and files chosen in the system's dialog (stood in
   for here) or dropped onto the list. Every word comes, pictures and files with them; the files given are the same to
   the byte, their times too; nothing that was in the library changes; the same files twice bring nothing in twice
   unless asked; a damaged file brings in what can be read and names what cannot; no address is asked. All of it is
   made up. */
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { enex, md5, noteXml, PDF, png, resource } from '../fixtures/incoming.mjs';
import { clean, fill, scratch, startApp, until } from './app.mjs';
import { ask } from './library.mjs';
import { call, chooseFolder, p } from './printKit.mjs';

let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};

const dir = scratch();
const profile = path.join(dir, 'library');
const net = path.join(dir, 'net.json');
fill(profile);

// A server here that stands for every web address a file names. Nothing may ever ask it.
const asked = [];
const server = createServer((q, a) => {
  asked.push(q.url);
  a.end('');
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const web = `http://127.0.0.1:${server.address().port}`;

// ---- the made-up files ------------------------------------------------------------------------------------
const given = path.join(dir, 'given');
const write = (rel, content) => {
  const file = path.join(given, rel);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content);
  return file;
};
const chart = png(120, 80, 1);
const map = png(90, 90, 2);
write(
  'Polity.md',
  [
    '---',
    'title: Fundamental rights',
    'tags: [polity, rights]',
    'created: 2026-11-02T09:30:00Z',
    '---',
    '# Fundamental rights',
    '',
    'The **zymurgy** clause, अनुच्छेद इक्कीस, and an emoji 🌿 in a line.',
    '',
    'See [[Second note]] and [the paper](papers/outline.pdf) and <https://example.org/gazette>.',
    '',
    '![A made-up chart](images/chart.png)',
    '',
    '<u>underlined quokka</u> and H<sub>2</sub>O &amp; more.',
    '',
    '<details>',
    '<summary>Which article abolishes untouchability?</summary>',
    '',
    'It is **seventeen**, the ptarmigan answer.',
    '',
    '</details>',
    '',
    '<table><tr><th colspan="2">Merged wombat head</th></tr><tr><td>left</td><td>right</td></tr></table>',
    '',
    '- [x] Revise the narwhal chapter',
    '- [ ] Read the gecko report',
    '',
    '```',
    '<script>not run: axolotl</script>',
    '```',
    '',
    '<script>window.ran = 1</script> <img src="x" onerror="window.ran=2">',
    '',
    `![a web picture](${web}/never.png)`,
    '',
    '![](missing/nothing.png)',
    '',
    'The very last lemur words.',
  ].join('\n'),
);
write('papers/outline.pdf', PDF);
write('images/chart.png', chart);
write('images/spare.png', png(30, 30, 9));
write('Second note.md', 'A second note, about the capybara committee.\n');
write('History/Revolt.md', '# The revolt of 1857\n\nMangal Pandey, and the ibis regiment.\n');
write(
  'History/notes.txt',
  Buffer.from('Curly “quotes” and a café, in the okapi file.\r\nSecond line\rThird line\n', 'utf8'),
);
write(
  'History/windows.txt',
  Buffer.from([0x93, 0x4f, 0x6c, 0x64, 0x94, 0x20, 0x74, 0x61, 0x70, 0x69, 0x72, 0x20, 0x63, 0x61, 0x66, 0xe9]),
);
write(
  'History/hindi.txt',
  Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('हिन्दी में लिखा नोट, मंगूस 🦦\n', 'utf16le')]),
);
write('History/long.txt', `${'very long line of the yak '.repeat(20_000)}end-of-yak\n`);
write(
  'Saved page.html',
  [
    '<!doctype html><html><head><meta charset="utf-8"><title>A saved page about the Senate</title>',
    '<style>.x{display:none}</style><script>window.ran = 3</script></head><body>',
    '<h1>Upper house</h1><p onclick="window.ran=4">The <b>walrus</b> sits for six years.</p>',
    '<p style="display:none">hidden-manatee words</p>',
    '<img src="Saved%20page_files/seal.png" alt="seal">',
    `<img src="${web}/tracker.gif"><a href="javascript:window.ran=5">a script link</a>`,
    '<table><tr><td>one</td><td>two</td></tr><tr><td>three</td><td>pelican</td></tr></table>',
    '</body></html>',
  ].join('\n'),
);
write('Saved page_files/seal.png', map);
write('Saved page_files/site.css', 'body { color: red }');
write('Saved page_files/unused.png', png(12, 12, 4));
write('Photo of a map.png', png(60, 40, 5));
write('Syllabus.pdf', Buffer.concat([PDF, Buffer.from('% another\n')]));
write('Lecture.mp3', Buffer.from('made-up sound'));

const picture = png(40, 30, 6);
const loose = png(20, 20, 7);
write(
  'Exported notes.enex',
  enex([
    noteXml({
      title: 'Exported: the bicameral note',
      content:
        `<div>The <span style="background-color: #ffef9e;">ocelot</span> and the &amp; sign.</div>` +
        `<div><en-todo checked="true"/>Buy the anteater book</div><div><en-todo/>Read the mongoose law</div>` +
        `<div>A picture: <en-media type="image/png" hash="${md5(picture)}"/></div>` +
        `<div><en-crypt>bm90aGluZw==</en-crypt></div><div>Ends with the tanager.<br/></div>`,
      tags: ['polity', 'exported'],
      url: 'https://example.org/article',
      resources: [resource(picture, 'image/png', 'flag.png'), resource(loose, 'image/png', 'loose.png')],
    }),
    noteXml({ title: 'A second exported note', content: '<div>About the hoopoe assembly.</div>' }),
  ]),
);

/** Every file given: its bytes and its times. */
const lookAt = (folder) =>
  readdirSync(folder, { recursive: true, withFileTypes: false })
    .sort()
    .map((name) => {
      const file = path.join(folder, String(name));
      let s;
      try {
        s = statSync(file);
      } catch {
        return `${name} (nowhere)`;
      }
      if (!s.isFile()) return `${name} folder ${s.mtimeMs}`;
      let inside;
      try {
        inside = createHash('sha256').update(readFileSync(file)).digest('hex');
      } catch {
        inside = 'unreadable';
      }
      return `${name} ${s.size} ${s.mtimeMs} ${s.ctimeMs} ${inside}`;
    })
    .join('\n');

/** Every row of the library, each as words. */
const rows = () =>
  new Set(
    [
      'SELECT * FROM notes',
      'SELECT * FROM note_tags',
      'SELECT * FROM tags',
      'SELECT * FROM files',
      'SELECT * FROM versions',
      'SELECT * FROM notebooks',
      'SELECT * FROM comments',
      'SELECT * FROM tasks',
      'SELECT * FROM legacy',
    ].flatMap((q) => ask(profile, q).map((r) => `${q} ${JSON.stringify(r)}`)),
  );

const { app, page, trouble } = await startApp(profile, { args: [`--log-net-log=${net}`] });
await call(page, 'createNote', { title: 'Fundamental rights', doc: { type: 'doc', content: [p('my own note')] } });
await page.reload();
await page.waitForSelector('.window');
await until(() => ask(profile, 'SELECT count(*) AS n FROM notes')[0].n > 3, 5000);
await page.waitForTimeout(1500);
const before = rows();
const was = lookAt(given);
const dialog = () => page.locator('.dialog.bring');
const settingsIn = async (button) => {
  await page.keyboard.press('Control+,');
  await page.locator('.set-groups .side-row', { hasText: 'Import and export' }).click();
  await page.getByRole('button', { name: button }).click();
};
const ready = async () => {
  await dialog().getByRole('button', { name: 'Bring in', exact: true }).waitFor({ timeout: 90_000 });
  return dialog().innerText();
};
const bringIn = async () => {
  await dialog().getByRole('button', { name: 'Bring in', exact: true }).click();
  await dialog().getByRole('button', { name: 'Done' }).waitFor({ timeout: 120_000 });
  return dialog().innerText();
};
const done = async () => {
  await dialog().getByRole('button', { name: 'Done' }).click();
  await dialog().waitFor({ state: 'detached' });
};
const note = (title) => ask(profile, "SELECT * FROM notes WHERE title = ? AND source LIKE '%file:%'", title)[0];
const textOf = (title) => note(title)?.text ?? '';
const docOf = (title) => JSON.parse(note(title).doc);
const all = (doc, type) => {
  const found = [];
  const walk = (n) => {
    if (n.type === type) found.push(n);
    n.content?.forEach(walk);
  };
  walk(doc);
  return found;
};

// ---- the folder, into a new notebook -----------------------------------------------------------------------
await chooseFolder(app, given);
await settingsIn('Bring in a folder');
let told = await ready();
check('before anything is written the box says how much', /notes?, \d+ pictures?, .*into Inbox\./.test(told), told);
check(
  'and nothing is written yet',
  ask(profile, 'SELECT count(*) AS n FROM notes')[0].n === ask(profile, 'SELECT count(*) AS n FROM notes')[0].n &&
    rows().size === before.size,
);
await dialog().getByRole('button', { name: 'Inbox' }).click();
await page.locator('.layer input').fill('Incoming');
await page.locator('.layer [role="menuitem"]', { hasText: 'New notebook “Incoming”' }).click();
told = await ready();
check('the notebook chosen is named', /into Incoming\./.test(told), told);
told = await bringIn();
await done();
await until(() => textOf('Fundamental rights').includes('zymurgy'), 5000);

const books = Object.fromEntries(ask(profile, 'SELECT id, name FROM notebooks').map((b) => [b.id, b.name]));
const bookOf = (title) => books[note(title)?.notebookId];
check('loose files went into the notebook chosen', bookOf('Second note') === 'Incoming' && bookOf('Photo of a map') === 'Incoming', JSON.stringify([bookOf('Second note'), bookOf('Photo of a map')])); // prettier-ignore
check('the folder History became a notebook', bookOf('The revolt of 1857') === 'History' && bookOf('notes') === 'History', `${bookOf('The revolt of 1857')}`); // prettier-ignore

const words = textOf('Fundamental rights');
for (const word of [
  'zymurgy',
  'अनुच्छेद',
  '🌿',
  'quokka',
  'ptarmigan',
  'wombat',
  'narwhal',
  'gecko',
  'axolotl',
  'lemur',
  'untouchability',
  'gazette',
  'the paper',
  'H2O & more',
])
  check(`Markdown: “${word}” came`, words.includes(word), words.slice(0, 400));
const md = docOf('Fundamental rights');
check(
  'its tags are on it',
  ask(
    profile,
    "SELECT count(*) AS n FROM note_tags WHERE noteId = ? AND tag IN ('polity', 'rights')",
    note('Fundamental rights').id,
  )[0].n === 2,
);
check(
  'its day is the day the file says',
  new Date(note('Fundamental rights').createdAt).toISOString() === '2026-11-02T09:30:00.000Z',
);
check(
  'the picture beside it is in it',
  all(md, 'picture').some((n) => n.attrs.id && n.attrs.caption === 'A made-up chart'),
);
check(
  'the PDF beside it is a file chip',
  all(md, 'attachment').some((n) => n.attrs.name === 'the paper'),
  JSON.stringify(all(md, 'attachment')),
);
check(
  'the [[link]] leads to the second note',
  all(md, 'noteLink').some((n) => n.attrs.id === note('Second note').id),
  JSON.stringify(all(md, 'noteLink')),
);
check(
  'a web picture stays a web address, not fetched',
  all(md, 'picture').some((n) => !n.attrs.id && n.attrs.src === `${web}/never.png`),
);
check('a picture that is not there is named in words', words.includes('a picture that is not there'));
check('the hidden answer is one', all(md, 'details').length === 1 && all(md, 'taskItem').length === 2 && all(md, 'table').length === 1); // prettier-ignore
check('a script in the file is words, never an element', words.includes('<script>window.ran = 1</script>'), words);
check('the own note of the same name is as it was', ask(profile, "SELECT text FROM notes WHERE title = 'Fundamental rights' AND source IS NULL")[0].text === 'my own note'); // prettier-ignore

check(
  '.txt in UTF-8 with mixed line ends',
  ['café', 'Curly “quotes”', 'okapi', 'Second line', 'Third line'].every((w) => textOf('notes').includes(w)),
);
check('.txt in Windows-1252', textOf('windows').includes('“Old” tapir café'), textOf('windows'));
check('.txt in UTF-16 with a mark, Hindi whole', textOf('hindi').includes('हिन्दी में लिखा नोट, मंगूस 🦦'), textOf('hindi'));
check('a very long line', textOf('long').includes('end-of-yak') && textOf('long').length > 500_000);

const html = textOf('A saved page about the Senate');
check(
  'a saved web page: its words',
  ['Upper house', 'walrus', 'pelican', 'a script link'].every((w) => html.includes(w)),
  html,
);
check('and not its hidden words or scripts', !html.includes('manatee') && !html.includes('window.ran'), html);
check(
  'its picture beside it came',
  all(docOf('A saved page about the Senate'), 'picture').some((n) => n.attrs.id),
);
check('the unused files of the page are no notes', !note('unused') && !note('site'));
check('a picture that no note names is a note of its own', bookOf('spare') === 'images', `${bookOf('spare')}`);
check('a picture by itself is a note', all(docOf('Photo of a map'), 'picture').length === 1);
check('a PDF by itself is a note with the file', all(docOf('Syllabus'), 'attachment').length === 1);
check('sound by itself is a note with a player', all(docOf('Lecture'), 'recording').length === 1);

const x = textOf('Exported: the bicameral note');
check(
  'exported notes: the words',
  ['ocelot', '& sign', 'anteater', 'mongoose', 'locked part', 'tanager'].every((w) => x.includes(w)),
  x,
);
const xd = docOf('Exported: the bicameral note');
check(
  'its to-dos, one done',
  JSON.stringify(all(xd, 'taskItem').map((n) => n.attrs.checked)) === '[true,false]',
  JSON.stringify(all(xd, 'taskItem').map((n) => n.attrs)),
);
check(
  'its picture where it stood, and the other at the end',
  all(xd, 'picture').length === 2 && all(xd, 'picture').every((n) => n.attrs.id),
);
check('its highlight', JSON.stringify(xd).includes('"highlight"'));
check('its tags, days and address', ask(profile, 'SELECT count(*) AS n FROM note_tags WHERE noteId = ?', note('Exported: the bicameral note').id)[0].n === 2 && new Date(note('Exported: the bicameral note').createdAt).toISOString() === '2026-11-02T09:30:00.000Z' && note('Exported: the bicameral note').source.startsWith('https://example.org/article ')); // prettier-ignore
check('the second exported note', textOf('A second exported note').includes('hoopoe'));

const ran = await page.evaluate(() => window.ran ?? null);
check('no script ran', ran === null);
const after = rows();
const changed = [...before].filter((r) => !after.has(r));
check('nothing that was in the library changed', !changed.length, changed.slice(0, 3).join('\n'));
check('the files given are the same, their times too', lookAt(given) === was);
const count = () => ask(profile, 'SELECT count(*) AS n FROM notes')[0].n;
const came = count() - [...before].filter((r) => r.startsWith('SELECT * FROM notes ')).length;
check('the report said what came', told.includes(String(came)), `${came} ${told}`);

// Opening, printing and exporting a note brought in asks no address.
await page.keyboard.press('Control+k');
await page.locator('.palette input').fill('zymurgy');
await page.locator('.palette-row', { hasText: 'Fundamental rights' }).first().click();
await page.waitForTimeout(800);
await page.keyboard.press('Control+p');
await until(async () => Number((await page.locator('.print-sheets').getAttribute('data-pages').catch(() => '0')) ?? 0) > 0, 30_000); // prettier-ignore
await page.waitForTimeout(500);
await page.keyboard.press('Escape');

// ---- the same again ----------------------------------------------------------------------------------------
const first = count();
await chooseFolder(app, given);
await settingsIn('Bring in a folder');
told = await ready();
check('the same files say they were brought in', /brought in before/.test(told), told);
check('and nothing is offered', await dialog().getByRole('button', { name: 'Bring in', exact: true }).isDisabled());
await dialog().getByRole('switch', { name: 'Bring in again what was brought in before' }).click();
told = await dialog().innerText();
check('asked for, they are offered', !(await dialog().getByRole('button', { name: 'Bring in', exact: true }).isDisabled()), told); // prettier-ignore
await dialog().getByRole('button', { name: 'Cancel' }).click();
await dialog().waitFor({ state: 'detached' });
await page.keyboard.press('Escape');
check('and cancelled, nothing was written', count() === first);

// ---- damaged files ------------------------------------------------------------------------------------------
const broken = path.join(dir, 'broken');
const bwrite = (rel, content) => {
  const file = path.join(broken, rel);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, content);
  return file;
};
const whole = enex([
  noteXml({ title: 'Whole note before the cut', content: '<div>The quetzal stays.</div>' }),
  noteXml({ title: 'Cut note', content: '<div>The beginning of the pangolin text.</div>' }),
]);
bwrite('cut.enex', whole.slice(0, whole.indexOf('pangolin text') + 8));
const red = png(10, 10, 11);
bwrite(
  'mixed.enex',
  enex([
    noteXml({
      title: 'Bad base64',
      content: `<div>The serval.</div><en-media hash="${md5(red)}" type="image/png"/>`,
      resources: [resource(red, 'image/png', 'red.png', '!!!not base64@@@')],
    }),
    noteXml({
      title: 'Wrong hash',
      content: '<div>The kakapo.</div><en-media hash="0123456789abcdef0123456789abcdef" type="image/png"/>',
    }),
    noteXml({
      title: 'Bad date',
      content: '<div>The dugong.</div>',
      created: 'yesterday',
      updated: '20261399T000000Z',
    }),
  ]),
);
bwrite('empty.enex', '');
bwrite('empty.md', '  \n');
bwrite('other encoding.md', Buffer.from('A note in another encoding', 'utf16le'));
bwrite('binary.txt', Buffer.from([0, 1, 2, 3, 0, 0]));
bwrite('UTF-16 export.enex', Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(enex([noteXml({ title: 'Sixteen', content: '<div>विधेयक jerboa</div>' })], 'UTF-16'), 'utf16le')])); // prettier-ignore
bwrite('Word file.docx', 'not a kind that comes in');
bwrite('fine.md', 'The fine aardvark.');
const shut = bwrite('shut.md', 'a file that cannot be read');
// On Windows another program holds it, as happens there: the rights of a file are passed over from the shell that the
// checks run in. Elsewhere it is a link that leads nowhere.
let holder = null;
let said = '';
if (process.platform === 'win32') {
  // Its bytes are locked: Windows lets no other program read them then, whatever rights it has. A virus scanner may
  // still be busy with the new file for a moment, so it is asked for again.
  const hold = `$f = $null; foreach ($i in 1..100) { try { $f = [IO.File]::Open('${shut}', 'Open', 'ReadWrite', 'ReadWrite'); $f.Lock(0, $f.Length); break } catch { $why = $_; if ($f) { $f.Close(); $f = $null }; Start-Sleep -Milliseconds 100 } }; if ($f) { 'held' } else { "not held: $why" }; [Console]::In.ReadLine() | Out-Null; if ($f) { $f.Close() }`; // prettier-ignore
  holder = spawn('powershell', ['-NoProfile', '-Command', hold]);
  holder.stderr.on('data', (d) => (said += d));
  await new Promise((done) => {
    holder.stdout.once('data', (d) => {
      said += d;
      done();
    });
    setTimeout(done, 30_000);
  });
} else {
  rmSync(shut);
  symlinkSync(path.join(broken, 'nowhere.md'), shut);
}
let readable = true;
try {
  readFileSync(shut);
} catch {
  readable = false;
}
check('the test has made a file that cannot be read', !readable, said.slice(0, 400));
const wasBroken = lookAt(broken);
const beforeBroken = rows();
await chooseFolder(app, broken);
await settingsIn('Bring in a folder');
told = await ready();
told = await bringIn();
for (const [name, what] of [
  ['shut.md', 'could not be read'],
  ['empty.enex', 'is empty'],
  ['empty.md', 'is empty'],
  ['binary.txt', 'holds no text'],
  ['other encoding.md', 'holds no text'],
  ['cut.enex: Cut note', 'is cut off'],
  ['mixed.enex: Bad base64', 'damaged'],
  ['mixed.enex: Wrong hash', 'picture that is not there'],
  ['mixed.enex: Bad date', 'date that could not be read'],
  ['Word file.docx', 'cannot be brought in'],
])
  check(
    `the report names ${name}: ${what}`,
    told.includes(`${name} `) && told.split('\n').some((l) => l.startsWith(name) && l.includes(what)),
    told,
  );
await done();
check('and what can be read came', ['quetzal', 'pangolin', 'serval', 'kakapo', 'dugong', 'jerboa', 'aardvark'].every((w) => ask(profile, 'SELECT count(*) AS n FROM notes WHERE text LIKE ?', `%${w}%`)[0].n === 1), ask(profile, 'SELECT title, text FROM notes ORDER BY createdAt DESC LIMIT 8').map((r) => `${r.title}: ${r.text}`).join(' | ')); // prettier-ignore
check('a cut note says so', textOf('Cut note').includes('cut off'));
check(
  'nothing that was there changed',
  [...beforeBroken].every((r) => rows().has(r)),
);
if (process.platform !== 'win32') check('and the damaged files are as they were', lookAt(broken) === wasBroken);

// ---- dropped onto the list ----------------------------------------------------------------------------------
const dropped = path.join(dir, 'dropped');
mkdirSync(dropped);
writeFileSync(path.join(dropped, 'Dropped note.md'), 'Dropped with the kiwi.\n');
await page.keyboard.press('Escape');
await page.locator('.side-row', { hasText: /^Notes/ }).first().click(); // prettier-ignore
const box = await page.locator('.note-list').boundingBox();
const session = await page.context().newCDPSession(page);
const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
const data = { items: [], files: [path.join(dropped, 'Dropped note.md')], dragOperationsMask: 1 };
for (const type of ['dragEnter', 'dragOver', 'drop'])
  await session.send('Input.dispatchDragEvent', { type, ...at, data });
told = await ready().catch(() => '');
check('a file dropped onto the list is offered', /1 note, into/.test(told), told);
if (told) await bringIn().then(done);
check('and comes in', textOf('Dropped note').includes('kiwi'));

check('no error in the window', trouble.length === 0, trouble.join(' | '));
await app.close();
await new Promise((r) => {
  setTimeout(r, 500);
});
const addresses = [
  ...new Set([...readFileSync(net, 'utf8').matchAll(/"url":"((?:https?|wss?):[^"]+)"/g)].map((m) => m[1])),
];
check('no address was asked for', !addresses.length && !asked.length, [...addresses, ...asked].join(' '));
server.close();
holder?.stdin.end('\n');
if (holder) await new Promise((r) => holder.on('exit', r));
clean(dir);
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
