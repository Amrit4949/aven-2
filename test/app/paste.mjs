/* npm run test:app: pasting with the computer's own clipboard: pages from Word, Excel, the web, a chat and a
   mail; text from a PDF, tidied and taken back; pictures; plain text; copying out and back in. A pasted page
   asks the internet for nothing. Runs by itself: the clipboard is one for the whole machine. */
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { pngOf } from '../fixtures/pictures.ts';
import { start, until } from './pasteKit.mjs';

const kit = await start({ netLog: true });
const { check, wait, page } = kit;

const t = (text) => ({ type: 'text', text });
const p = (...content) => ({ type: 'paragraph', ...(content.length ? { content } : {}) });
const types = (blocks) => blocks.map((b) => b.type);
const words = (n) => (n.type === 'text' ? n.text : (n.content ?? []).map(words).join(' '));
const all = (blocks, type) => {
  const out = [];
  const visit = (n) => {
    if (n.type === type) out.push(n);
    (n.content ?? []).forEach(visit);
  };
  blocks.forEach(visit);
  return out;
};
const pasteInto = async (name, fill) => {
  const id = await kit.fresh(name);
  await fill();
  await kit.paste();
  await kit.saved();
  return id;
};

// ---- pages from other programs ---------------------------------------------------------------------
const word = await pasteInto('From Word', () => kit.copyHtml(kit.fixture('word.html')));
let doc = kit.doc(word);
check(
  'Word: headings, real lists and the table',
  all(doc, 'heading').length === 1 &&
    all(doc, 'bulletList').length >= 2 &&
    all(doc, 'orderedList').length === 1 &&
    all(doc, 'table').length === 1,
  types(doc).join(),
);
check('Word: no bullet signs of its own', !JSON.stringify(doc).includes('·'), JSON.stringify(doc).slice(0, 400));
check('Word: the highlight is kept', JSON.stringify(doc).includes('"highlight","attrs":{"color":"yellow"}'));

const excel = await pasteInto('From Excel', () => kit.copyHtml(kit.fixture('excel.html')));
doc = kit.doc(excel);
check('Excel: one table of five rows', all(doc, 'tableRow').length === 5, types(doc).join());

const chat = await pasteInto('From a chat', () => kit.copyHtml(kit.fixture('chat.html')));
doc = kit.doc(chat);
check(
  'a chat answer: its table, tasks and code',
  all(doc, 'table').length === 1 && all(doc, 'taskItem').length === 2 && all(doc, 'codeBlock').length === 1,
  types(doc).join(),
);
check('the code of a chat without its copy bar', !words(all(doc, 'codeBlock')[0]).includes('XHIDDEN'));

const md = await pasteInto('From a chat as text', () => kit.copyText(kit.fixture('chat.txt')));
doc = kit.doc(md);
check(
  'the same as plain text: Markdown read into heading, table and list',
  all(doc, 'heading').length === 1 && all(doc, 'table').length === 1 && all(doc, 'bulletList').length === 1,
  types(doc).join(),
);

const web = await pasteInto('From the web', () => kit.copyHtml(kit.fixture('web.html')));
doc = kit.doc(web);
const chips = all(doc, 'picture');
check(
  'a web page: web pictures are chips that hold their address, the data one is kept',
  chips.filter((c) => !c.attrs.id && c.attrs.src?.startsWith('https://images.example.org/')).length === 2 &&
    chips.filter((c) => c.attrs.id && !c.attrs.src).length === 1,
  JSON.stringify(chips.map((c) => c.attrs)),
);
check(
  'and it says of each chip where from, with a button',
  (await page.locator('.note .pic.is-web').count()) === 2 &&
    (await page.locator('.note .pic.is-web').first().textContent()).includes('Picture from images.example.org'),
);
check('and one line above offers to get them all', (await page.locator('.web-bar').count()) === 1);
check(
  'and it says that a picture stayed behind',
  (await kit.toast()) === 'A picture could not come with the text. Copy each one by itself.',
  await kit.toast(),
);

const mail = await pasteInto('From a mail', () => kit.copyHtml(kit.fixture('mail.html')));
check('a mail: its lists', all(kit.doc(mail), 'orderedList').length === 1);

// ---- text from a PDF --------------------------------------------------------------------------------
const lines = [];
for (let i = 1; i <= 10; i += 1)
  lines.push(
    '●',
    `The powers of the government number ${i} are not absolute and are limited by a body of`,
    'laws called the Constitution, which binds every officer of the State, however high',
    'the office may be.',
  );
const broken = lines.join('\n');
const pdf = await kit.fresh('From a PDF');
await kit.copyText(broken);
await kit.paste();
check('broken lines from a PDF are tidied', await kit.says('Lines joined and bullets made'));
await kit.saved();
doc = kit.doc(pdf);
check(
  'forty lines into ten clean bullets',
  all(doc, 'listItem').length === 10 && all(doc, 'hardBreak').length === 0,
  types(doc).join(),
);
await page.locator('.toast-act').click();
await kit.saved();
doc = kit.doc(pdf);
check(
  'one undo shows the text as it came',
  all(doc, 'listItem').length === 0 && all(doc, 'paragraph').length === 40,
  `${all(doc, 'paragraph').length} paragraphs`,
);
await page.keyboard.press('Control+y');
await kit.saved();
check('and redo tidies it again', all(kit.doc(pdf), 'listItem').length === 10);

await page.locator('.side-row', { hasText: 'Settings' }).click();
await page.locator('.set-groups button', { hasText: 'Writing' }).click();
await page.locator('[aria-label="Tidy up text pasted from a PDF"]').click();
await page.keyboard.press('Escape');
const off = await kit.fresh('From a PDF, not tidied');
await kit.copyText(broken);
await kit.paste();
check('with the setting off it offers to', await kit.says('This looks like text from a PDF'));
await kit.saved();
check('and leaves it as it came', all(kit.doc(off), 'listItem').length === 0);
await page.locator('.toast-act', { hasText: 'Tidy up' }).click();
await kit.saved();
check('"Tidy up" then does it', all(kit.doc(off), 'listItem').length === 10);

const hand = await kit.fresh('Tidied by hand');
await kit.copyText(broken);
await page.keyboard.press('Control+Shift+V');
await kit.saved();
check('Ctrl+Shift+V leaves it plain', all(kit.doc(hand), 'listItem').length === 0);
await page.locator('.toolbar [aria-label="More tools"]').click();
await page.locator('[role="menu"][aria-label="More tools"] button', { hasText: 'Tidy up' }).click();
await kit.saved();
check('More, "Tidy up" tidies all of the note', all(kit.doc(hand), 'listItem').length === 10);
await page.keyboard.press('Control+z');
await kit.saved();
check('and one undo brings the lines back', all(kit.doc(hand), 'listItem').length === 0);

const stars = await kit.fresh('Plain with stars');
await kit.copyText('## Not a heading\n\n**Not bold**');
await page.keyboard.press('Control+Shift+V');
await kit.saved();
check(
  'Ctrl+Shift+V never reads Markdown',
  all(kit.doc(stars), 'heading').length === 0 && words({ content: kit.doc(stars) }).includes('**Not bold**'),
  JSON.stringify(kit.doc(stars)),
);
const code = await kit.fresh('Into code', [{ type: 'codeBlock', content: [t('x')] }]);
await page.locator('.note pre').click();
await page.keyboard.press('End');
await kit.copyHtml('<b>bold</b> <i>words</i>', 'plain words');
await kit.paste();
await kit.saved();
check(
  'into a block of code only plain words go',
  JSON.stringify(kit.doc(code)[0].content) === JSON.stringify([t('xplain words')]),
  JSON.stringify(kit.doc(code)),
);

// ---- pictures from the clipboard ------------------------------------------------------------------
const shot = await kit.fresh('Screenshots');
await kit.copyImage(pngOf(320, 200));
await kit.paste();
await until(async () => (await page.locator('.note .pic img').count()) === 1);
await page.keyboard.type(' typed while it came');
await kit.paste();
await until(async () => (await page.locator('.note .pic img').count()) === 2);
await kit.saved();
const pictures = all(kit.doc(shot), 'picture');
check(
  'a picture pasted twice is in the note twice, as one file',
  pictures.length === 2 && pictures[0].attrs.id === pictures[1].attrs.id,
  JSON.stringify(pictures),
);
const folder = path.join(kit.profile, 'Library', 'files');
const onDisk = readdirSync(folder, { recursive: true }).filter((f) => String(f).includes(pictures[0]?.attrs.id));
check('one file on the disk', onDisk.length === 1, onDisk.join());
check('the words typed meanwhile are there', words({ content: kit.doc(shot) }).includes('typed while it came'));
await page.keyboard.press('Control+z');
await kit.saved();
check('one undo takes the last picture back', all(kit.doc(shot), 'picture').length === 1);
await page.keyboard.press('Control+y');
await kit.saved();
check('and redo brings it again', all(kit.doc(shot), 'picture').length === 2);
check('no waiting box is left', (await page.locator('.paste-wait').count()) === 0);

// A big one, about 10 MB, as a screenshot of a large screen is. The disk of GitHub's Windows machine stands still for
// up to 2 s now and then, whoever writes. So it is done three times, each with a picture that was never written: the
// fastest must be there within the second that was promised, the middle one within 1.5 s; if a pause fell into two of
// them, two more. What is slow in Aven is slow every time, and fails both.
const middle = (all) => [...all].sort((x, y) => x - y)[Math.floor(all.length / 2)];
const times = [];
const quick = () => Math.min(...times) < 1000 && middle(times) < 1500;
for (let round = 1; round <= 3 || (round <= 5 && !quick()); round += 1) {
  const big = await kit.fresh(`A large picture ${round}`);
  const size = await kit.copyNoise(2400, 1400);
  const began = Date.now();
  await kit.paste();
  await page.keyboard.type('after');
  await until(async () => (await page.locator('.note .pic img').count()) === 1, 10_000);
  times.push(Date.now() - began);
  await kit.saved();
  const doc = kit.doc(big);
  check(
    `a picture of ${(size / 1024 / 1024).toFixed(1)} MB comes, and typing goes on meanwhile`,
    size > 8 * 1024 * 1024 && all(doc, 'picture').length === 1 && words({ content: doc }).includes('after'),
    JSON.stringify(doc),
  );
}
check('it appears within a second', quick(), `${times.join(', ')} ms`);
process.stdout.write(`     it took ${times.join(', ')} ms\n`);

// ---- copying out, and back in -----------------------------------------------------------------------
const rich = await kit.fresh('To be copied', [
  { type: 'heading', attrs: { level: 2 }, content: [t('Rivers')] },
  p(
    { type: 'text', text: 'Ganga ', marks: [{ type: 'highlight', attrs: { color: 'green' } }] },
    { type: 'text', text: 'red', marks: [{ type: 'textStyle', attrs: { color: 'red', size: 20 } }] },
  ),
  { type: 'bulletList', content: [{ type: 'listItem', content: [p(t('one'))] }] },
  {
    type: 'table',
    content: [
      {
        type: 'tableRow',
        content: [
          { type: 'tableCell', attrs: { fill: 'blue' }, content: [p(t('a'))] },
          { type: 'tableCell', content: [p(t('b'))] },
        ],
      },
    ],
  },
  {
    type: 'details',
    content: [
      { type: 'detailsSummary', content: [t('A question?')] },
      { type: 'detailsContent', content: [p(t('Its answer.'))] },
    ],
  },
  p({ type: 'picture', attrs: { id: pictures[0].attrs.id, width: 50, caption: 'A map' } }),
]);
await wait(600);
/** A note without its ids, and without what is only said when it is not the usual. */
const bare = (node) => {
  // A link also says how it opens, once it was saved by the editor.
  const usual = { colspan: 1, rowspan: 1, folded: false, target: '_blank', rel: 'noopener noreferrer nofollow' };
  const attrs = Object.entries(node.attrs ?? {})
    .filter(([k, v]) => k !== 'bid' && v !== null && v !== usual[k])
    .sort();
  const marks = (node.marks ?? []).map((m) => bare(m));
  return [node.type, attrs, marks, node.text ?? '', (node.content ?? []).map(bare)];
};
const same = (id) =>
  JSON.stringify(
    kit
      .doc(id)
      .filter((b) => b.type !== 'paragraph' || b.content)
      .map(bare),
  );
const original = same(rich);
await page.locator('.note h2').click();
await page.keyboard.press('Control+a');
await kit.clear();
await page.keyboard.press('Control+c');
const clip = await kit.app.evaluate(async ({ clipboard }) => {
  const [item] = await clipboard.read();
  const html = item?.types.includes('text/html') ? await (await item.getType('text/html')).text() : '';
  // Windows ends the lines of its clipboard its own way.
  return { html, text: (await clipboard.readText()).replace(/\r\n/g, '\n') };
});
check(
  'the HTML has the looks as styles, table borders, the answer open and the picture inside',
  clip.html.includes('background-color:#bfeec8') &&
    clip.html.includes('font-size:20px') &&
    clip.html.includes('border-collapse:collapse') &&
    /<details[^>]* open/.test(clip.html) &&
    clip.html.includes('src="data:image/png;base64,'),
  clip.html.slice(0, 1500),
);
check(
  'as plain text: bullets with "-", cells with tabs',
  clip.text.includes('- one') && clip.text.includes('a\tb') && clip.text.includes('A question?\nIts answer.'),
  JSON.stringify(clip.text),
);
const back = await kit.fresh('Pasted back');
await kit.paste();
await kit.saved();
const again = same(back);
check('pasted back into Aven it is as it was', again === original, `${original}\n${again}`);

// Pictures that are links too, as on a page from a newspaper: still on the web, and here; with and without a caption.
const link = (href) => [{ type: 'link', attrs: { href } }];
const onWeb = (src, caption = '') => ({ type: 'picture', attrs: { id: null, src, caption } });
const linked = await kit.fresh('Linked pictures', [
  p(
    { ...onWeb('https://images.example.org/logo.png', 'Logo'), marks: link('https://news.example.org/') },
    t(' '),
    { ...onWeb('https://images.example.org/find.png'), marks: link('https://news.example.org/find') },
    t(' Read on'),
  ),
  p({
    type: 'picture',
    attrs: { id: pictures[0].attrs.id, caption: 'A chart' },
    marks: link('https://news.example.org/chart'),
  }),
  p(onWeb('https://images.example.org/alone.png', 'By itself'), t(' and words')),
  p({ type: 'text', text: 'Follow us', marks: link('https://news.example.org/follow') }),
]);
await wait(600);
const chipsBefore = same(linked);
await page.locator('.note p', { hasText: 'Read on' }).click();
await page.keyboard.press('Control+a');
await kit.clear();
await page.keyboard.press('Control+c');
const linkedBack = await kit.fresh('Linked pictures, pasted');
await kit.paste();
await kit.saved();
check(
  'pictures that are links, on the web or here, come back with no word added',
  same(linkedBack) === chipsBefore,
  `${chipsBefore}\n${same(linkedBack)}`,
);

// ---- the internet ------------------------------------------------------------------------------------
await kit.app.close();
await new Promise((done) => {
  setTimeout(done, 500);
});
const asked = kit.asked();
check('pasting pages with web pictures asked the internet for nothing', !asked.length, asked.join(' '));
await kit.end();
