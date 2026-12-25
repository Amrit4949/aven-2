/* Takes pictures of the app on the made-up notes into look/: Home, a note, the list and Settings, and a note
   with pictures and files, in White and Dark, wide and narrow. On Windows also the whole screen in all three themes, because the
   three window buttons are not part of the page. Nothing is checked; a person looks at them. */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { clean, fill, scratch, startApp } from './app.mjs';
import { screenTo } from './screen.mjs';

const out = path.resolve('look');
mkdirSync(out, { recursive: true });
const profile = scratch();
fill(profile);
const { app, page, trouble } = await startApp(profile);
const wait = (ms = 400) => page.waitForTimeout(ms);
const say = (line) => process.stdout.write(`${line}\n`);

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
const openFigures = async () => {
  await page.keyboard.press('Control+k');
  await page.locator('.palette input').fill('Rainfall and the budget');
  await page.locator('.palette-row', { hasText: 'Rainfall and the budget' }).first().click();
  await wait();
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
    await size(1360);
    await figures('paper-1360');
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
  }
}
if (trouble.length) say(`the window complained: ${trouble.join(' | ')}`);
await app.close();
clean(profile);
