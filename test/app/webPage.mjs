/* npm run test:app: "Bring in a web page", against a small server here that stands for every site: an article with
   scripts and hidden parts and pictures, a huge table with no article, a page that shows nothing without scripts, a
   redirect to a private address, a page too big and one too slow. Nothing is written before "Keep", no script runs, no
   cookie is sent, and a kept page asks nothing when it is opened, printed or exported. All of it is made up. */
import { mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { png } from '../fixtures/incoming.mjs';
import { clean, scratch, startApp, until } from './app.mjs';
import { ask } from './library.mjs';
import { chooseFolder } from './printKit.mjs';

let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};

// A second server stands for something private: the app must never reach it.
const secret = [];
const other = createServer((q, a) => {
  secret.push(q.url);
  a.end('secret');
});
await new Promise((r) => other.listen(0, '127.0.0.1', r));
const hidden = `http://127.0.0.1:${other.address().port}`;

const asked = [];
const page1 = `<!doctype html><html><head><meta charset="utf-8"><title>The Finance Commission</title>
<script>window.ran = 'head'</script></head><body>
<nav><a href="/">Home</a> <a href="/x">Menu words that are not the article</a></nav>
<article><h1>The Finance Commission</h1>
<p>Article 280 sets up a Finance Commission every five years to share out the taxes between the Union and the States. The <b>zygote</b> is a made-up word for this test, and so is the gharial.</p>
<p onclick="window.ran = 'click'">It also advises on grants in aid. संविधान का अनुच्छेद 280 वित्त आयोग के बारे में है। This paragraph is long enough that the reader takes the article as an article, with commas, and more words.</p>
<p style="display:none">invisible-pika words</p><div hidden>unseen-pika</div><p aria-hidden="true">quiet-pika</p>
<img src="/chart.png" alt="chart"><img src="${hidden}/private.png" alt="private">
<p>See <a href="javascript:window.ran='link'">a script link</a> and <a href="/more">more on it</a>. Another sentence with several words, to be sure of the article.</p>
<table><tr><th>Commission</th><th>Years</th></tr><tr><td>Fifteenth</td><td>2021 to 2026</td></tr></table>
<script>document.write('written by script')</script></article></body></html>`;
const table = `<!doctype html><title>A table of districts</title><table>${Array.from({ length: 1500 }, (_, i) => `<tr><td>District ${i}</td><td>${i * 7} made-up people</td></tr>`).join('')}</table>`;
const empty = `<!doctype html><title>App</title><body><div id="root"></div><noscript>Please enable JavaScript.</noscript><script src="/app.js"></script></body>`;

const server = createServer((q, a) => {
  asked.push({ url: q.url, headers: q.headers });
  const html = (body) => {
    a.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'set-cookie': 'session=made-up; Path=/' });
    a.end(body);
  };
  if (q.url === '/article') html(page1);
  else if (q.url === '/chart.png') a.writeHead(200, { 'content-type': 'image/png' }).end(png(200, 100, 8));
  else if (q.url === '/table') html(table);
  else if (q.url === '/empty') html(empty);
  else if (q.url === '/away') a.writeHead(302, { location: `${hidden}/secret` }).end();
  else if (q.url === '/big') html(`<p>${'x'.repeat(11 * 1024 * 1024)}</p>`);
  else if (q.url === '/slow') a.writeHead(200, { 'content-type': 'text/html' }).write('<p>slowly');
  else if (q.url === '/pdf') a.writeHead(200, { 'content-type': 'application/pdf' }).end('%PDF');
  else a.writeHead(404).end();
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const site = `http://127.0.0.1:${server.address().port}`;
process.env.AVEN_WEB_URL = site;

const dir = scratch();
const profile = path.join(dir, 'library');
const net = path.join(dir, 'net.json');
const { app, page, trouble } = await startApp(profile, { args: [`--log-net-log=${net}`] });
const box = page.locator('.web-box');
const open = async () => {
  await page.keyboard.press('Control+k');
  await page.locator('.palette input').fill('bring in a web');
  await page.locator('.palette-row', { hasText: 'Bring in a web page' }).click();
};
const show = async (address, ms = 30_000) => {
  await box.getByRole('textbox', { name: 'Address of the page' }).fill(address);
  await box.getByRole('button', { name: 'Show' }).click();
  await until(async () => (await box.locator('[role="alert"], h3').count()) > 0 && (await box.locator('p', { hasText: 'Fetching the page' }).count()) === 0, ms); // prettier-ignore
  return box.innerText();
};
const count = () => ask(profile, 'SELECT count(*) AS n FROM notes')[0].n;

await open();
check('the search box opens it', (await box.count()) === 1);
const notes = count();
let told = await show(`${site}/article`);
check('the page is shown before it is kept', told.includes('The Finance Commission') && told.includes('Article 280') && told.includes('Fifteenth'), told); // prettier-ignore
check('without its hidden words or its menu', !told.includes('pika') && !told.includes('Menu words') && !told.includes('written by script'), told); // prettier-ignore
check('and nothing is written yet', count() === notes);
check('its pictures are not fetched to show it', !asked.some((a) => a.url === '/chart.png'));
await box.getByRole('button', { name: 'Keep' }).click();
await box.waitFor({ state: 'detached' });
await until(() => count() === notes + 1);
const note = ask(profile, "SELECT * FROM notes WHERE kind = 'clip'")[0];
check('kept as a clip with its address', note?.source === `${site}/article` && note.title === 'The Finance Commission', `${note?.source} ${note?.title}`); // prettier-ignore
const doc = note?.doc ?? '';
check('its words', ['zygote', 'gharial', 'अनुच्छेद', 'more on it', 'a script link'].every((w) => note.text.includes(w)), note?.text); // prettier-ignore
check('its picture is in the library', /"type":"picture","attrs":\{"id":"[0-9a-f]{32}"/.test(doc), doc.slice(0, 600));
check('the private picture was not fetched, and is words', secret.length === 0 && note.text.includes('a picture that did not come'), `${secret} ${note?.text}`); // prettier-ignore
check('no javascript: address was kept', !doc.includes('javascript:'));
check('the page’s scripts did not run', (await page.evaluate(() => window.ran ?? null)) === null);
check(
  'no cookie was sent back and no referrer',
  asked.every((a) => !a.headers.cookie && !a.headers.referer),
);
check('the toast says a picture did not come', (await page.locator('.toast').innerText().catch(() => '')).includes('did not come')); // prettier-ignore

// Opened, printed and exported, the kept page asks nothing.
const before = asked.length;
await page.waitForTimeout(800);
await page.keyboard.press('Control+p');
await until(async () => Number((await page.locator('.print-sheets').getAttribute('data-pages').catch(() => '0')) ?? 0) > 0, 30_000); // prettier-ignore
await page.keyboard.press('Escape');
const out = path.join(dir, 'out');
mkdirSync(out);
await chooseFolder(app, out);
await page.getByRole('button', { name: 'Note options' }).click();
await page.getByRole('menuitem', { name: 'Export as Markdown' }).click();
await until(() => readdirSync(out).length > 0);
await page.waitForTimeout(1000);
check('opening, printing and exporting it asks nothing', asked.length === before && secret.length === 0, asked.slice(before).map((a) => a.url).join()); // prettier-ignore

await open();
told = await show(`${site}/article`);
check('the same address again is said', told.includes('kept this address before'), told);
told = await show(`${site}/table`);
check('a huge table with no article comes whole', told.includes('A table of districts') && told.includes('District 0'), told.slice(0, 300)); // prettier-ignore
await box.getByRole('button', { name: 'Keep' }).click();
await box.waitFor({ state: 'detached' });
const rows = () => ask(profile, "SELECT text FROM notes WHERE title = 'A table of districts'")[0]?.text ?? '';
await until(() => rows().includes('District 1499'));
check('to its last row', rows().includes('District 1499') && rows().includes(`${1499 * 7} made-up people`));

await open();
for (const [address, words] of [
  [`${site}/empty`, 'shows nothing without its scripts'],
  [`${site}/away`, 'on this computer or its own network'],
  [`${site}/big`, 'larger than 10 MB'],
  [`${site}/nothing`, 'no page at that address'],
  [`${site}/pdf`, 'does not lead to a web page'],
  ['http://10.0.0.1/router', 'on this computer or its own network'],
  [`${hidden}/secret`, 'on this computer or its own network'],
  ['http://localhost:8/', 'on this computer or its own network'],
  ['file:///etc/passwd', 'no web address'],
  [`${site}/slow`, 'longer than 20 seconds'],
]) {
  told = await show(address, 40_000);
  check(`${address.replace(site, '').replace(hidden, '(private)')}: ${words}`, told.includes(words), told);
}
check('nothing private was ever reached', secret.length === 0, secret.join());
await page.keyboard.press('Escape');
check('Escape closes the box', await until(async () => (await box.count()) === 0));
check('no error in the window', trouble.length === 0, trouble.join(' | '));
await app.close();
await new Promise((r) => {
  setTimeout(r, 500);
});
const chromium = [
  ...new Set([...readFileSync(net, 'utf8').matchAll(/"url":"((?:https?|wss?):[^"]+)"/g)].map((m) => m[1])),
];
check('the window and its pages asked the web for nothing', chromium.length === 0, chromium.join(' '));

// Without the test's leave, this computer is refused: the server's address does not count.
delete process.env.AVEN_WEB_URL;
const plain = await startApp(path.join(dir, 'plain'));
const had = asked.length;
const refused = await plain.page.evaluate((url) => window.aven.ask('web.read', [url]), `${site}/article`);
check('without its leave the test’s server is refused', refused.ok === false && refused.why === 'private' && asked.length === had, JSON.stringify(refused)); // prettier-ignore
await plain.app.close();

server.closeAllConnections();
server.close();
other.close();
clean(dir);
process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
