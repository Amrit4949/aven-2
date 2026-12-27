/* npm run test:app: files coming in that are odd, damaged or huge in one place. Every word that shows comes, in each of
   the three kinds that hold HTML; a to-do keeps its box; a link and a picture keep their words when what they name is
   not there. The page that reads the files breaks in the middle, and the notes after it still come. A safety copy is
   made first. The window goes on drawing. All of it is made up. */
import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { enex, md5, noteXml, png, resource } from '../fixtures/incoming.mjs';
import { clean, scratch, startApp, until } from './app.mjs';
import { ask } from './library.mjs';
import { chooseFolder } from './printKit.mjs';

let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};
const dir = scratch();
const profile = path.join(dir, 'library');
const given = path.join(dir, 'given');
const write = (name, bytes) => {
  const file = path.join(given, name);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, bytes);
};
const pic = png(30, 30, 1);
const own = png(9, 9, 3);
const many = (n, make) => Array.from({ length: n }, (_, i) => make(i)).join('');

/** Each word "w<number><letters>" has to come. */
const CASES = {
  'deep blocks': `${'<div>'.repeat(3000)}w1a${'</div>'.repeat(3000)}<div>w1b</div>`,
  'deep looks': `${'<span>'.repeat(3000)}w2a${'</span>'.repeat(3000)}`,
  'deep lists': `${many(200, (i) => `<ul><li>w3x${i}q`)}${'</li></ul>'.repeat(200)}`,
  'tables in tables': `${many(30, (i) => `<table><tr><td>w4x${i}q`)}${'</td></tr></table>'.repeat(30)}`,
  'broken lines': '<div>w5a<br/>w5b<br>w5c<br/><br/>w5d</div>',
  'nothing closed': '<div>w6a<b>w6b<i>w6c<table><tr><td>w6d<td>w6e</div>w6f',
  'boxes in a table': '<table><tr><td><en-todo/>w7a</td><td>w7b <en-todo checked="true"/> w7c<br/><en-todo/>w7d</td></tr></table>', // prettier-ignore
  'boxes in lists': '<ul><li><en-todo/>w8a<ul><li><en-todo checked="true"/>w8b</li></ul></li><li>w8c</li></ul>',
  'boxes in looks': '<div><span><en-todo/></span>w9a</div><div><b><en-todo checked="true"/>w9b</b></div><div><span><en-todo/>w9c<br/><en-todo checked="true"/>w9d</span></div>', // prettier-ignore
  'a box in a line': '<div>w10a <i><en-todo checked="true"/>w10b</i><br/>w10c <en-todo/> w10d</div>',
  'signs written out':
    'w11&nbsp;a &lt;w11b&gt; &#2361;&#2367;&#2344;&#2381;&#2342;&#2368; &hellip; w11c &unknown; w11d',
  'old tags': '<center>w12a<center>w12b</center></center><font color="red">w12c</font><dl><dt>w12d</dt><dd>w12e</dd></dl>', // prettier-ignore
  'code and quotes': '<pre>w13a\n   w13b\n</pre><code>w13c</code><blockquote>w13d<blockquote>w13e</blockquote></blockquote>', // prettier-ignore
  'a long table': `<table>${many(1500, (i) => `<tr><td>w14x${i}q</td><td>x</td><td colspan="2">y</td></tr>`)}</table>`,
  'thousands of attributes': `<div ${many(3000, (i) => `a${i} `)}>w15a</div><div ${'x '.repeat(100_000)}>w15b`,
  'loose lists': '<ul>w16a<li>w16b</li><div>w16c</div><ul><li>w16d</li></ul></ul><ol start="4"><li>w16e</li></ol>',
  'odd links': '<div><a href="www.example.org/page">w17a</a> <a href="page.pdf">w17b</a> <a href="note:///x/y">w17c</a> <a href="">w17d</a> <a href="/x">w17e</a> <a href="//example.org">w17f</a></div>', // prettier-ignore
  'pictures in the text': `<div>w18a<img src="data:image/png;base64,${own.toString('base64')}" alt="w18b"><img src="beside.png" alt="w18c"></div>`, // prettier-ignore
};
const plain = (html) =>
  html.replace(/<en-todo[^>]*checked[^>]*>/g, '<input type="checkbox" checked>').replace(/<en-todo[^>]*>/g, '<input type="checkbox">'); // prettier-ignore
const media = (hash) => `<en-media hash="${hash}" type="image/png"/>`;
write(
  'Odd.enex',
  enex([
    ...Object.entries(CASES).map(([title, content]) => noteXml({ title: `enex ${title}`, content })),
    noteXml({ title: 'split', content: 'w20a ]]]]><![CDATA[> w20b' }),
    noteXml({
      title: 'a picture in a link',
      content: `<a href="https://example.org/x">w21a ${media(md5(pic))} w21b</a>`,
      resources: [resource(pic, 'image/png', 'a.png')],
    }),
    noteXml({ title: 'nothing in it', content: '' }),
  ]),
);
for (const [title, content] of Object.entries(CASES)) {
  write(`html/${title}.html`, `<title>html ${title}</title><body>${plain(content)}`);
  write(`md/${title}.md`, `---\ntitle: md ${title}\n---\n${plain(content)}`);
}

const { app, page, trouble } = await startApp(profile);
const dialog = page.locator('.dialog.bring');
const choose = async (chosen) => {
  await chooseFolder(app, chosen);
  await page.keyboard.press('Control+,');
  await page.locator('.set-groups .side-row', { hasText: 'Import and export' }).click();
  await page.getByRole('button', { name: 'Bring in a folder' }).click();
  await dialog.getByRole('button', { name: 'Bring in', exact: true }).waitFor({ timeout: 120_000 });
};
const bring = async () => {
  await dialog.getByRole('button', { name: 'Bring in', exact: true }).click();
  await dialog.getByRole('button', { name: 'Done' }).waitFor({ timeout: 120_000 });
  return dialog.innerText();
};
const done = async () => {
  await dialog.getByRole('button', { name: 'Done' }).click();
  await dialog.waitFor({ state: 'detached' });
  await page.keyboard.press('Escape');
};

await page.evaluate(() => {
  window.still = 0;
  let last = performance.now();
  const next = () => {
    const now = performance.now();
    window.still = Math.max(window.still, now - last);
    last = now;
    requestAnimationFrame(next);
  };
  next();
});
await choose(given);
await bring();
const still = Math.round(await page.evaluate(() => window.still));
check('the window never stands still for half a second', still < 500, `${still} ms`);
const notes = ask(profile, 'SELECT title, text, doc FROM notes');
const find = (title) => notes.find((n) => n.title === title);
for (const [title, content] of Object.entries(CASES)) {
  const want = [...new Set(content.match(/\bw\d+[a-z]+(\d+q)?/g))];
  for (const kind of ['enex', 'html', 'md']) {
    const text = find(`${kind} ${title}`)?.text ?? '';
    const lost = want.filter((w) => !text.includes(w));
    check(`${kind}, ${title}: every word of ${want.length}`, lost.length === 0, `${lost.length} lost: ${lost.slice(0, 6)}`); // prettier-ignore
  }
}
const boxes = (title) => [...(find(title)?.doc.matchAll(/"taskItem","attrs":\{"checked":(true|false)/g) ?? [])].map((m) => m[1]).join(); // prettier-ignore
check('a to-do in a cell is one', boxes('enex boxes in a table') === 'false,false', boxes('enex boxes in a table'));
check('a to-do in a list is one', boxes('enex boxes in lists') === 'false,true', boxes('enex boxes in lists'));
check('a box inside a look makes a to-do all the same', boxes('enex boxes in looks') === 'false,true,false,true', find('enex boxes in looks')?.doc); // prettier-ignore
check('a box in the middle of a line stays a sign', /w10a ☑ w10b\s+w10c ☐ w10d/.test(find('enex a box in a line')?.text ?? ''), find('enex a box in a line')?.text); // prettier-ignore
check('Hindi written as signs, and an unknown sign', (find('enex signs written out')?.text ?? '').includes('<w11b> हिन्दी … w11c &unknown; w11d')); // prettier-ignore
check('a text split over two CDATA parts', find('split')?.text.trim() === 'w20a ]]> w20b', find('split')?.text);
check('a picture in a link stands in its place', /w21a.*"picture".*w21b/s.test(find('a picture in a link')?.doc ?? ''), find('a picture in a link')?.doc); // prettier-ignore
check('an address without “https://” is a link', (find('enex odd links')?.doc ?? '').includes('"https://www.example.org/page"')); // prettier-ignore
check('a picture inside the text is kept', /"picture","attrs":\{"id":"[0-9a-f]{32}"/.test(find('enex pictures in the text')?.doc ?? '')); // prettier-ignore
const left = notes.filter((n) => /aven-(ref|media):|x-aven/.test(n.doc)).map((n) => n.title);
check('no sign of the reading is left in any note', !left.length, left.join());
check(
  'a safety copy was made first',
  readdirSync(path.join(profile, 'Library', 'backups')).some((n) => n.startsWith('before-bringing-in-')),
);
await done();

// ---- the page that reads breaks ------------------------------------------------------------------------------
const breaking = path.join(dir, 'breaking');
mkdirSync(breaking);
for (let i = 1; i <= 8; i += 1) writeFileSync(path.join(breaking, `Whole ${i}.md`), `The words of number ${i}.`);
await choose(breaking);
await app.evaluate(({ app: electron }) => {
  let asked = 0;
  electron.on('web-contents-created', (_e, contents) => {
    const run = contents.executeJavaScript.bind(contents);
    contents.executeJavaScript = (code) => {
      if (code.startsWith('readPage.') && (asked += 1) === 3) contents.forcefullyCrashRenderer();
      return run(code);
    };
  });
});
const told = await bring();
const whole = ask(profile, "SELECT count(*) AS n FROM notes WHERE title LIKE 'Whole %'")[0].n;
check('the page breaks over one file: all the others come', whole === 7, `${whole} of 7; ${told}`);
check('and that one is named', /Whole 3\.md could not be read/.test(told), told);
await done();
check('no hidden window is left', await until(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length === 1))); // prettier-ignore
await choose(breaking);
check('the same folder again offers just that one', /1 note, into/.test(await dialog.innerText()), await dialog.innerText()); // prettier-ignore
await bring();
await done();
check('and brings it', ask(profile, "SELECT count(*) AS n FROM notes WHERE title LIKE 'Whole %'")[0].n === 8);

// ---- more that is wrong than fits a short list ----------------------------------------------------------------
const wrong = path.join(dir, 'wrong');
mkdirSync(wrong);
for (let i = 1; i <= 40; i += 1) writeFileSync(path.join(wrong, `Sheet ${i}.docx`), 'x');
writeFileSync(path.join(wrong, 'Good.md'), 'A good one.');
await choose(wrong);
const report = await bring();
const unnamed = Array.from({ length: 40 }, (_, i) => `Sheet ${i + 1}.docx`).filter((n) => !report.includes(`${n} `));
check('each file that cannot come in is named, also the fortieth', unnamed.length === 0, unnamed.join());
const foot = await dialog.locator('.dialog-foot').boundingBox();
const tall = page.viewportSize()?.height ?? 860;
check('and “Done” stays in the window', foot.y + foot.height <= tall, JSON.stringify(foot));
await done();

check('no error in the window', trouble.length === 0, trouble.join(' | '));
await app.close();
clean(dir);
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
