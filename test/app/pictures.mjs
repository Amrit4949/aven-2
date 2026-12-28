/* Takes pictures of the app on the made-up notes into look/: Home, a note, the list and Settings, and a note
   with pictures and files and one with drawing boxes, in White and Dark, wide and narrow. On Windows also the whole screen in all three themes, because the
   three window buttons are not part of the page. Nothing is checked; a person looks at them. */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer, request } from 'node:http';
import path from 'node:path';
import { clean, fill, scratch, startApp } from './app.mjs';
import { signIn } from './onlineKit.mjs';
import { chooseFolder } from './printKit.mjs';
import { screenTo } from './screen.mjs';

const out = path.resolve('look');
mkdirSync(out, { recursive: true });
const profile = scratch();
fill(profile);
const site = createServer((_q, a) => {
  a.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  a.end(
    '<title>The Finance Commission</title><article><h1>The Finance Commission</h1><p>Article 280 sets up a Finance Commission every five years to share out the taxes between the Union and the States. It also advises on grants in aid, and on the funds of the Panchayats. वित्त आयोग अनुच्छेद 280 में है।</p><h2>Members</h2><ul><li>A chairman with experience of public affairs.</li><li>Four other members, appointed by the President.</li></ul><table><tr><th>Commission</th><th>Years</th></tr><tr><td>Fifteenth</td><td>2021 to 2026</td></tr></table></article>',
  );
});
await new Promise((r) => site.listen(0, '127.0.0.1', r));
process.env.AVEN_WEB_URL = `http://127.0.0.1:${site.address().port}`;
// A stand-in for Tailscale's command, for the pictures of the online door.
const tailscale = path.join(profile, 'tailscale.json');
writeFileSync(tailscale, '{}');
process.env.AVEN_TAILSCALE = path.resolve('test/fixtures/fakeTailscale.mjs');
process.env.FAKE_TAILSCALE = tailscale;
const { app, page, trouble } = await startApp(profile);
const wait = (ms = 400) => page.waitForTimeout(ms);
const say = (line) => process.stdout.write(`${line}\n`);

/** An app registers and opens its page, as through Funnel: it then waits to be let in. */
async function asksToBeLetIn(port, clientName = 'claude-ai', back = 'https://claude.ai/api/mcp/auth_callback') {
  const name = 'aven-test.tail1234.ts.net';
  const send = (method, at, headers, body) =>
    new Promise((done, fail) => {
      const sent = request(
        { host: '127.0.0.1', port, method, path: at, headers: { host: name, ...headers }, agent: false },
        (res) => {
          // prettier-ignore
          let got = '';
          res.on('data', (d) => (got += d));
          res.on('end', () => done(got));
        },
      );
      sent.on('error', fail);
      sent.end(body);
    });
  const { client_id } = JSON.parse(await send('POST', '/register', { 'content-type': 'application/json' }, JSON.stringify({ client_name: clientName, redirect_uris: [back], token_endpoint_auth_method: 'none' }))); // prettier-ignore
  return send('GET', `/authorize?${new URLSearchParams({ client_id, redirect_uri: back, response_type: 'code', code_challenge: 'x'.repeat(43), code_challenge_method: 'S256' })}`, {}); // prettier-ignore
}

const size = async (width) => {
  await app.evaluate(({ BrowserWindow }, w) => {
    const win = BrowserWindow.getAllWindows()[0];
    win.setBounds({ x: 0, y: 0, width: w, height: 720 });
  }, width);
  await wait();
  say(`asked for ${width} px, the page has ${await page.evaluate(() => window.innerWidth)}`);
};
const theme = async (name) => {
  await page.keyboard.press('Control+,');
  await page.locator('.set-groups .side-row', { hasText: 'Appearance' }).click();
  await page.locator('.theme', { hasText: name }).click();
  await page.keyboard.press('Escape');
  await wait();
};
const shot = async (name) => {
  await wait();
  await page.screenshot({ path: path.join(out, `${name}.png`) });
};
const screen = (name) => {
  if (process.platform !== 'win32') return;
  const wrong = screenTo(path.join(out, `screen-${name}.png`));
  say(wrong ? `no picture of the screen (${name}): ${wrong}` : `took the screen: ${name}`);
};
const home = () => page.locator('.side-row:has-text("Home")').click();
const list = () => page.locator('.side-label', { hasText: /^Notes$/ }).click();
const openNote = () => page.locator('.list-row', { hasText: 'संघ की कार्यपालिका' }).first().click();

// A note with a picture, a file chip and web pictures not got yet (made-up addresses; nothing asks for them).
await page.evaluate(async () => {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 360;
  const g = canvas.getContext('2d');
  g.fillStyle = '#7aa7d9';
  g.fillRect(0, 0, 640, 360);
  g.fillStyle = '#d9c37a';
  for (let i = 0; i < 6; i += 1) g.fillRect(60 + i * 95, 300 - i * 40, 60, i * 40 + 30);
  const blob = await new Promise((done) => canvas.toBlob(done, 'image/png'));
  const add = (bytes, name) => window.aven.ask('file.add', [bytes, name]);
  const map = await add(new Uint8Array(await blob.arrayBuffer()), 'chart.png');
  const file = await add(new TextEncoder().encode('%PDF-1.4 made up'), 'Budget at a glance.pdf');
  const p = (...content) => ({ type: 'paragraph', content });
  const t = (text) => ({ type: 'text', text });
  const web = (src) => ({ type: 'picture', attrs: { id: null, src } });
  await window.aven.call('createNote', [
    {
      title: 'Rainfall and the budget',
      doc: {
        type: 'doc',
        content: [
          p(t('The chart shows the rise over six years. बजट में सिंचाई का हिस्सा भी बढ़ा है।')),
          p({ type: 'picture', attrs: { id: map.id, width: 60, caption: 'Rainfall, 2019 to 2024' } }),
          p(t('The full paper: '), { type: 'attachment', attrs: { id: file.id, name: file.name } }),
          p(
            web('https://news.example.org/a.png'),
            t(' A button, '),
            web('https://news.example.org/b.png'),
            t(' and a logo.'),
          ),
        ],
      },
    },
  ]);
});
await page.evaluate(() => {
  const curve = (x, y, w, h) => {
    const points = Array.from({ length: 25 }, (_, i) => [x + (w * i) / 24, y + Math.sin((i / 24) * Math.PI * 2) * h]);
    // As a stroke is packed: running differences, zig-zag, variable length, base64.
    const last = [0, 0, 0];
    const bytes = [];
    for (const [px, py] of points)
      [Math.round(px * 10), Math.round(py * 10), 60].forEach((v, i) => {
        const d = v - last[i];
        last[i] = v;
        let z = d < 0 ? -d * 2 - 1 : d * 2;
        for (; z >= 128; z = Math.floor(z / 128)) bytes.push((z % 128) + 128);
        bytes.push(z);
      });
    return btoa(String.fromCharCode(...bytes))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  };
  const ink = [
    { tool: 'pen', size: 2, color: 'blue', pts: curve(80, 90, 420, 40) },
    { tool: 'pen', size: 1, color: 'ink', pts: curve(120, 190, 600, 25) },
    { tool: 'highlighter', size: 1, color: 'yellow', pts: curve(80, 260, 500, 3) },
    { tool: 'pen', size: 2, color: 'red', pts: curve(640, 80, 200, 60) },
  ];
  const p = (text) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
  return window.aven.call('createNote', [
    {
      title: 'A map of rivers',
      doc: {
        type: 'doc',
        content: [
          p('भारत की प्रमुख नदियाँ: गंगा, यमुना और ब्रह्मपुत्र।'),
          { type: 'drawing', attrs: { height: 320, paper: 'ruled', ink } },
          p('The Ganga rises at Gaumukh.'),
          { type: 'drawing', attrs: { height: 240, paper: 'grid', ink: ink.slice(0, 2) } },
          { type: 'paragraph' },
        ],
      },
    },
  ]);
});
// Tasks of every kind, one of them long, and to-dos in a note.
await page.evaluate(async () => {
  const day = (n) => new Date(Date.now() + n * 86_400_000).toLocaleDateString('en-CA');
  const add = (text, n) => window.aven.call('addTask', [text, n === null ? null : day(n)]);
  await add('Finish the notes on federal relations', -3);
  await add('अध्याय 12 दोहराएँ', 0);
  await add(
    'Answer writing: two questions from the last paper, timed, and then read the model answers side by side',
    2,
  );
  await add('Mock test on economy', 9);
  await add('Collect examples for the essay', null);
  const todo = (text) => ({
    type: 'taskItem',
    attrs: { checked: false },
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  });
  await window.aven.call('createNote', [
    {
      title: 'This week',
      doc: {
        type: 'doc',
        content: [{ type: 'taskList', content: [todo('Read the editorial'), todo('भूगोल का नक्शा बनाएँ')] }],
      },
    },
  ]);
});
/** Home, the Tasks page with its menus, the choice of what Home shows, and "Make a task" over chosen words. */
const tasks = async (name, width) => {
  await size(1360);
  await home();
  await size(width);
  await page.locator('.home-custom').click();
  await shot(`${name}-customize`);
  await page.keyboard.press('Escape');
  await size(1360);
  await page.locator('.side-row:has-text("Tasks")').click();
  await size(width);
  await shot(`${name}-tasks`);
  await page.locator('.tasks-page .task', { hasText: 'essay' }).locator('[aria-label="Options for this task"]').click();
  await shot(`${name}-task-menu`);
  await page.keyboard.press('Escape');
  await page.locator('.tasks-page .task-add [aria-label="Day"]').click();
  await shot(`${name}-day-menu`);
  await page.keyboard.press('Escape');
  await page.locator('.tasks-page .task-add input').fill('Revise the writs tomorrow');
  await shot(`${name}-day-typed`);
  await page.locator('.tasks-page .task-add input').fill('');
  await size(1360);
  await list();
  await openNote();
  await size(width);
  await page.evaluate(() => {
    const first = document.querySelector('.note p');
    first.closest('.note').focus();
    getSelection().selectAllChildren(first);
  });
  await page.locator('.select-bar [aria-label="More for these words"]').click();
  await shot(`${name}-make-task`);
  await page.keyboard.press('Escape');
  await size(1360);
};
const openFigures = async () => {
  await page.keyboard.press('Control+k');
  await page.locator('.palette input').fill('Rainfall and the budget');
  await page.locator('.palette-row', { hasText: 'Rainfall and the budget' }).first().click();
  await wait();
  await page.keyboard.press('Escape');
};
/** A drawing box with made-up strokes, its bar, and the pen's tools over it. */
const drawings = async (name) => {
  await page.keyboard.press('Control+k');
  await page.locator('.palette input').fill('A map of rivers');
  await page.locator('.palette-row', { hasText: 'A map of rivers' }).first().click();
  await wait();
  await page.keyboard.press('Escape');
  await shot(`${name}-drawing`);
  const box = await page.locator('.note .drawing').first().boundingBox();
  await page.mouse.click(box.x + box.width * 0.9, box.y + box.height * 0.8);
  await shot(`${name}-drawing-bar`);
  await page.mouse.dblclick(box.x + box.width * 0.9, box.y + box.height * 0.8);
  await shot(`${name}-pen`);
  await page.keyboard.press('Escape');
};
const figures = async (name) => {
  await openFigures();
  await shot(`${name}-pictures`);
  await page.locator('.note .pic img').click();
  await page.locator('.picture-bar').waitFor();
  await shot(`${name}-picture-bar`);
  await page.locator('.note .pic img').click({ button: 'right' });
  await shot(`${name}-picture-menu`);
  await page.keyboard.press('Escape');
  await page.locator('.note .pic img').dblclick();
  await page.locator('.big-picture').waitFor();
  await shot(`${name}-large`);
  await page.keyboard.press('Escape');
  await page.locator('.note p', { hasText: 'The chart shows' }).click({ button: 'right' });
  await shot(`${name}-words-menu`);
  await page.keyboard.press('Escape');
  await page.locator('.toolbar [aria-label="More tools"]').click();
  await shot(`${name}-more`);
  await page.keyboard.press('Escape');
};

for (const [id, name] of [
  ['white', 'White'],
  ['paper', 'Paper'],
  ['dark', 'Dark'],
]) {
  await size(1360);
  await list();
  await openNote();
  await theme(name);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].focus());
  await wait(800);
  screen(id);
  if (id === 'paper') {
    await tasks('paper-683', 683);
    await size(1360);
    await figures('paper-1360');
    await drawings('paper-1360');
    continue;
  }
  for (const width of [1360, 683]) {
    await size(1360);
    // Chosen while wide, where every pane is there to be pressed; narrowed afterwards.
    await home();
    await size(width);
    await shot(`${id}-${width}-home`);
    await size(1360);
    await list();
    await openNote();
    await size(width);
    await shot(`${id}-${width}-note`);
    // The find bar over the note, and the list of "[[". The two brackets are taken back.
    await page.keyboard.press('Control+h');
    await page.locator('.find-bar [aria-label="Find"]').fill('राष्ट्रपति');
    await shot(`${id}-${width}-find`);
    await page.keyboard.press('Escape');
    await page.locator('.note p').first().click();
    await page.keyboard.press('End');
    await page.keyboard.type(' [[');
    await page.locator('.link-menu').waitFor();
    await shot(`${id}-${width}-links`);
    await page.keyboard.press('Escape');
    for (let i = 0; i < 3; i += 1) await page.keyboard.press('Control+z');
    if (width === 683) await page.click('.note-top [aria-label="Back to the list"]');
    await shot(`${id}-${width}-list`);
    await page.keyboard.press('Control+,');
    await shot(`${id}-${width}-settings`);
    await page.locator('.set-groups .side-row', { hasText: 'Writing' }).click();
    await shot(`${id}-${width}-writing`);
    await page.keyboard.press('Escape');
    await size(1360);
    await list();
    await openFigures();
    await size(width);
    await figures(`${id}-${width}`);
    await size(1360);
    await list();
    await size(width);
    await drawings(`${id}-${width}`);
    await tasks(`${id}-${width}`, width);
    await size(1360);
  }
}
// Files and a web page coming in, in White and Dark: the box before anything is written, the report, and a page as it
// would be kept. The files are made up here; a small server here stands for the site.
const given = scratch();
writeFileSync(path.join(given, 'A made-up note about federalism.md'), '![a map](gone.png)\n\nWords.');
writeFileSync(path.join(given, 'empty.txt'), '');
writeFileSync(path.join(given, 'sheet.docx'), 'x');
for (const [id, name] of [
  ['white', 'White'],
  ['dark', 'Dark'],
]) {
  await size(1360);
  await theme(name);
  await chooseFolder(app, given);
  await page.keyboard.press('Control+,');
  await page.locator('.set-groups .side-row', { hasText: 'Import and export' }).click();
  await shot(`${id}-1360-import`);
  await page.getByRole('button', { name: 'Bring in a folder' }).click();
  const box = page.locator('.dialog.bring');
  await box.getByRole('button', { name: 'Bring in', exact: true }).waitFor({ timeout: 60_000 });
  await size(683);
  await shot(`${id}-683-files`);
  if (id === 'dark') await box.getByRole('switch').click();
  await box.getByRole('button', { name: 'Bring in', exact: true }).click();
  await box.getByRole('button', { name: 'Done' }).waitFor({ timeout: 60_000 });
  await size(1360);
  await shot(`${id}-1360-files-report`);
  await box.getByRole('button', { name: 'Done' }).click();
  await page.keyboard.press('Control+k');
  await page.locator('.palette input').fill('web');
  await page.locator('.palette-row', { hasText: 'Bring in a web page' }).click();
  const web = page.locator('.web-box');
  await web.getByRole('textbox').fill(`${process.env.AVEN_WEB_URL}/page`);
  await web.getByRole('button', { name: 'Show' }).click();
  await web.getByRole('button', { name: 'Keep' }).waitFor({ timeout: 30_000 });
  await size(683);
  await shot(`${id}-683-web`);
  await page.keyboard.press('Escape');
  await size(1360);
}
site.close();

// AI apps: Settings with apps that came (one stopped), what they did, and a note's History after their changes.
await page.keyboard.press('Escape');
await page.evaluate(() => window.aven.ask('agent.turn', ['here', true]));
const agent = (app_, name, input) => app.evaluate((_e, args) => globalThis.avenAgent(...args), ['here', app_, name, input]); // prettier-ignore
const hindi = await agent('Claude', 'search_notes', { words: 'कार्यपालिका' });
const id_ = hindi.result.notes[0].id;
const read = await agent('Claude', 'read_note', { note: id_ });
await agent('Claude', 'add_comment', { note: id_, rev: read.result.rev, block: read.result.blocks[0].block, words: 'मुख्य', text: 'Also read Article 75.' }); // prettier-ignore
await agent('Claude', 'tag_note', { note: id_, tag: 'polity/union' });
for (let i = 0; i < 21; i += 1) {
  const made = await agent('Gemini', 'make_note', { title: `A made-up page ${i + 1}` });
  await agent('Gemini', 'delete_note', { note: made.result.note });
}
// "Add to Claude's desktop app" writes into a scratch folder and opens nothing.
const downloads = path.join(profile, 'Downloads');
mkdirSync(downloads);
await app.evaluate(({ app: a, shell }, folder) => {
  a.setPath('downloads', folder);
  shell.openPath = async () => '';
}, downloads);
for (const [themeId, name] of [
  ['white', 'White'],
  ['paper', 'Paper'],
  ['dark', 'Dark'],
]) {
  await size(1360);
  await theme(name);
  for (const width of [1360, 683]) {
    await size(width);
    await page.keyboard.press('Control+,');
    await page.locator('.set-groups .side-row', { hasText: 'AI apps' }).click();
    await page.locator('.agent-change').first().waitFor();
    await page.getByRole('button', { name: 'Add to Claude’s desktop app' }).click();
    await page.getByText('claude.ai/download').waitFor();
    await shot(`${themeId}-${width}-ai-apps`);
    await page.locator('.agent-lines').evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await shot(`${themeId}-${width}-ai-apps-other`);
    await page.getByRole('heading', { name: 'What AI apps did' }).evaluate((el) => el.scrollIntoView());
    await shot(`${themeId}-${width}-ai-apps-did`);
    await page.keyboard.press('Escape');
  }
}
// The online door: an app that was let in, the owner's address (a made-up one), and an app that waits to be let in. No
// code and no secret is ever in a picture.
const door = (name, ...args) => page.evaluate(([n, a]) => window.aven.ask(n, a), [name, args]);
await door('agent.turn', 'online', true);
let web = (await door('agent.state')).web;
await signIn(page, web.local, 'Gemini');
await door('agent.go', true);
for (let i = 0; i < 100 && web.status !== 'online'; i += 1) {
  await wait(200);
  web = (await door('agent.state')).web;
}
say(`online for the pictures: ${web.status === 'online'}`);
const doorAt = Number(JSON.parse(readFileSync(path.join(profile, 'ai-online.json'), 'utf8')).port);
// The real one, Gemini, and a stranger's that takes Claude's name; and the page each of them shows.
const pages = {
  claude: await asksToBeLetIn(doorAt),
  gemini: await asksToBeLetIn(doorAt, 'Gemini', 'https://oauth-redirect.googleusercontent.com/r/user_bound_custom-mcp-made-up'), // prettier-ignore
  stranger: await asksToBeLetIn(doorAt, 'Claude', 'https://claude.ai.sign-in.example/api/mcp/auth_callback'),
};
for (const [who, html] of Object.entries(pages)) {
  const shown = app.waitForEvent('window');
  await app.evaluate(({ BrowserWindow }, text) => {
    const win = new BrowserWindow({ show: true, width: 683, height: 900, webPreferences: { partition: 'made-up-browser' } }); // prettier-ignore
    void win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(text)}`);
  }, html);
  const browser = await shown;
  await browser.waitForSelector('form');
  await browser.screenshot({ path: path.join(out, `let-in-page-${who}.png`) });
  await browser.close();
}
for (const [themeId, name] of [
  ['white', 'White'],
  ['paper', 'Paper'],
  ['dark', 'Dark'],
]) {
  await size(1360);
  await theme(name);
  for (const width of [1360, 683]) {
    await size(width);
    await page.keyboard.press('Control+,');
    await page.locator('.set-groups .side-row', { hasText: 'AI apps' }).click();
    await page.locator('.agent-wait').last().waitFor();
    await page.getByRole('heading', { name: 'Online', exact: true }).evaluate((el) => el.scrollIntoView());
    await shot(`${themeId}-${width}-ai-online`);
    await page
      .locator('.agent-wait')
      .last()
      .evaluate((el) => el.scrollIntoView({ block: 'center' }));
    await shot(`${themeId}-${width}-ai-online-waiting`);
    await page.getByRole('heading', { name: 'Apps that have come' }).evaluate((el) => el.scrollIntoView());
    await shot(`${themeId}-${width}-ai-online-apps`);
    await page.keyboard.press('Escape');
  }
}
await door('agent.go', false);
await size(1360);
await page.keyboard.press('Control+k');
await page.locator('.palette input').fill('कार्यपालिका');
await page.locator('.palette-row', { hasText: 'संघ की कार्यपालिका' }).first().click();
await page.locator('.note-top [aria-label="Note options"]').click();
await page.locator('.layer [role="menuitem"]', { hasText: 'History' }).click();
await size(683);
await shot('dark-683-ai-history');
await page.keyboard.press('Escape');

if (trouble.length) say(`the window complained: ${trouble.join(' | ')}`);
await app.close();
clean(profile);
