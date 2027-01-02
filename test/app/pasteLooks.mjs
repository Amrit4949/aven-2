/* npm run test:app: every look a note can have comes through a copy and paste: a whole note, part of a line from
   each kind of place, into each kind of place, out to other programs, and in from the old Aven's signs.
   Runs by itself: it uses the clipboard. */
import { EVERY_LOOK, EVERY_PLACE, runs } from '../fixtures/looks.ts';
import { pngOf } from '../fixtures/pictures.ts';
import { start } from './pasteKit.mjs';

const kit = await start();
const { check, wait } = kit;
const { page } = kit;

const t = (text, ...marks) => ({ type: 'text', text, ...(marks.length ? { marks } : {}) });
const p = (...content) => ({ type: 'paragraph', ...(content.length ? { content } : {}) });

// A picture, a file, a drawing and a link to a note, beside all the looks.
const other = await kit.make('A note linked to', [p(t('Words.'))]);
const map = await page.evaluate(
  (bytes) => window.aven.ask('file.add', [new Uint8Array(bytes), 'map.png']).then((f) => f.id),
  [...pngOf(120, 80, 10)],
);
const stroke = { tool: 'pen', size: 2, color: 'blue', pts: 'oAbQD3hQAlACUAJQAlA' };
const extras = [
  p(
    { type: 'picture', attrs: { id: map, width: 50, caption: 'A made-up map' } },
    t(' '),
    { type: 'noteLink', attrs: { id: other, title: 'A note linked to', label: 'there' } },
    t(' '),
    t('ticked', {
      type: 'ink',
      attrs: { id: 'ink1', color: 'red', strokes: [{ tool: 'pen', size: 1, pts: 'oAbQD3hQ' }] },
    }),
  ),
  { type: 'drawing', attrs: { height: 320, paper: 'ruled', ink: [stroke] } },
  p(t('Last words.')),
];
const source = await kit.make('Every look', [...EVERY_PLACE, ...extras]);

/** The note in the editor, without the ids of its blocks and without the empty line that is kept at the end. */
const shown = () =>
  page.evaluate(() => {
    const { content } = document.querySelector('.note').editor.getJSON();
    while (content.length > 1 && content.at(-1).type === 'paragraph' && !content.at(-1).content) content.pop();
    return JSON.parse(JSON.stringify(content, (key, value) => (key === 'bid' ? undefined : value)));
  });

/** The first place where two lists differ. */
const differ = (a, b) => {
  const i = a.findIndex((x, k) => x !== b[k]);
  const at = i < 0 ? a.length : i;
  return `\n       was ${JSON.stringify(a.slice(at, at + 3))}\n       now ${JSON.stringify(b.slice(at, at + 3))}`;
};
const same = (name, was, now) => check(name, JSON.stringify(was) === JSON.stringify(now), differ(was, now));
const blocks = (content) => content.map((b) => JSON.stringify(b));

// ---- a whole note into an empty one -----------------------------------------------------------------------
await kit.open('Every look');
const original = await shown();
await page.locator('.note > p').last().click();
await page.keyboard.press('Control+a');
await page.keyboard.press('Control+c');
await wait(300);
const out = await kit.app.evaluate(async ({ clipboard }) => {
  const [item] = await clipboard.read();
  const read = async (type) => (item?.types.includes(type) ? await (await item.getType(type)).text() : '');
  return { html: await read('text/html'), text: await clipboard.readText() };
});
await kit.fresh('A whole copy', [p()]);
await kit.paste();
await wait(600);
same('a whole note pasted into an empty one: every look, run by run', runs(original), runs(await shown()));
same('and every block as it was', blocks(original), blocks(await shown()));
await kit.saved();
same('saved so', runs(original), runs(kit.doc(kit.one("SELECT id FROM notes WHERE title = 'A whole copy'").id)));

// ---- out to other programs --------------------------------------------------------------------------------
/** For a run of words in the clipboard's HTML: the styles it and what holds it carry, and the tags round it. */
const dressed = await page.evaluate(
  ([html, words]) => {
    const body = new DOMParser().parseFromString(html, 'text/html').body;
    return words.map((word) => {
      const walk = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) {
        if (walk.currentNode.nodeValue !== word) continue;
        const found = { word, tags: [], weight: '', ground: '', marked: '', colour: '', size: '' };
        for (let el = walk.currentNode.parentElement; el !== body; el = el.parentElement) {
          found.tags.push(el.tagName.toLowerCase());
          found.weight ||= el.style.fontWeight;
          found.ground ||= el.tagName === 'SPAN' ? el.style.backgroundColor : '';
          found.marked ||= el.tagName === 'MARK' ? el.style.backgroundColor : '';
          found.colour ||= el.style.color;
          found.size ||= el.style.fontSize;
        }
        return found;
      }
      return { word, tags: [] };
    });
  },
  [out.html, ['bold', 'yellow', 'green', 'blue', 'pink', 'orange', 'Key term', 'coloured', 'large']],
);
const of = (word) => dressed.find((d) => d.word === word);
check(
  'out of Aven, bold is <b> with a weight of 700',
  of('bold').tags.includes('b') && of('bold').weight === '700',
  JSON.stringify(of('bold')),
);
for (const [word, ground] of [
  ['yellow', 'rgb(255, 233, 143)'],
  ['green', 'rgb(191, 238, 200)'],
  ['blue', 'rgb(201, 224, 255)'],
  ['pink', 'rgb(255, 208, 222)'],
  ['orange', 'rgb(255, 217, 176)'],
  ['Key term', 'rgb(255, 233, 143)'],
])
  check(
    `out of Aven, ${word} is a ground on <mark> and on the words themselves`,
    of(word).marked === ground && of(word).ground === ground,
    JSON.stringify(of(word)),
  );
check('out of Aven, letter colours and sizes are styles', of('coloured').colour !== '' && of('large').size === '24px');

// ---- part of a line, from each kind of place ----------------------------------------------------------------
/** The textblocks of the open note, with the kinds that hold each. */
const lines = () =>
  page.evaluate(() => {
    const { doc } = document.querySelector('.note').editor.state;
    const found = [];
    doc.descendants((node, pos) => {
      if (!node.isTextblock) return true;
      const $pos = doc.resolve(pos);
      const in_ = [];
      for (let d = 1; d <= $pos.depth; d += 1) in_.push($pos.node(d).type.name);
      found.push({ kinds: [...in_, node.type.name].join('/'), from: pos + 1, to: pos + 1 + node.content.size });
      return false;
    });
    return found;
  });
/** The runs of the words between two places of the open note. */
const between = async (from, to) =>
  runs(
    await page.evaluate(
      ([from, to]) => document.querySelector('.note').editor.state.doc.slice(from, to).content.toJSON(),
      [from, to],
    ),
  );
const places = [
  ['a paragraph', (k) => k === 'paragraph'],
  ['a heading', (k) => k === 'heading'],
  ['a list', (k) => k === 'bulletList/listItem/paragraph'],
  ['a to-do', (k) => k.startsWith('taskList')],
  ['a quote', (k) => k === 'blockquote/paragraph'],
  ['a callout', (k) => k === 'callout/paragraph'],
  ['a question', (k) => k === 'details/detailsSummary'],
  ['a hidden answer', (k) => k === 'details/detailsContent/paragraph'],
  ['a cell', (k) => k.includes('tableCell')],
  ['a head of a table', (k) => k.includes('tableHeader')],
];
for (const [name, is] of places) {
  await kit.open('Every look');
  await page.keyboard.press('Control+Shift+A'); // hidden answers shown, so that a part of one can be chosen
  const line = (await lines()).find((l) => is(l.kinds));
  const [from, to] = [line.from + 2, line.to - 2];
  await kit.caret(from, to);
  const chosen = await between(from, to);
  await page.keyboard.press('Control+c');
  await kit.fresh(`Into a line, ${name}`, [p()]);
  await kit.paste();
  await wait(250);
  same(`part of a line of ${name}`, chosen, runs(await shown()));
}

// ---- into each kind of place --------------------------------------------------------------------------------
await kit.open('Every look');
const first = (await lines()).find((l) => l.kinds === 'paragraph');
await kit.caret(first.from, first.to);
await page.keyboard.press('Control+c');
const copied = await between(first.from, first.to);
check('(the line holds every look)', copied.length === runs([p(...EVERY_LOOK)]).length, String(copied.length));

const cellOf = (...content) => ({ type: 'tableCell', content });
const targets = [
  ['a heading', { type: 'heading', attrs: { level: 2 }, content: [t('H ')] }, (k) => k === 'heading'],
  ['a point', { type: 'bulletList', content: [{ type: 'listItem', content: [p(t('L '))] }] }, (k) => k.startsWith('bulletList')], // prettier-ignore
  ['a cell', { type: 'table', content: [{ type: 'tableRow', content: [cellOf(p(t('C ')))] }] }, (k) => k.includes('tableCell')], // prettier-ignore
  ['a callout', { type: 'callout', attrs: { kind: 'note' }, content: [p(t('N '))] }, (k) => k.startsWith('callout')],
  ['a quote', { type: 'blockquote', content: [p(t('Q '))] }, (k) => k.startsWith('blockquote')],
  ['a question', { type: 'details', content: [{ type: 'detailsSummary', content: [t('S ')] }, { type: 'detailsContent', content: [p(t('in'))] }] }, (k) => k.endsWith('detailsSummary')], // prettier-ignore
  ['a hidden answer', { type: 'details', content: [{ type: 'detailsSummary', content: [t('S')] }, { type: 'detailsContent', content: [p(t('A '))] }] }, (k) => k.includes('detailsContent')], // prettier-ignore
  ['bold words', p(t('all of these are bold words', { type: 'bold' })), (k) => k === 'paragraph'],
];
for (const [n, [name, block, is]] of targets.entries()) {
  // A title that shares no word with the note: a word the search found would open a hidden answer, and the key
  // below would then shut it.
  await kit.make(`Zq ${n}`, [block, p(t('end'))]);
  await kit.open(`Zq ${n}`);
  await page.keyboard.press('Control+Shift+A');
  const line = (await lines()).find((l) => is(l.kinds));
  // In bold words the caret goes into their middle, so that they are round what is pasted.
  const at = name === 'bold words' ? line.from + 7 : line.to;
  await kit.caret(at);
  await kit.paste();
  await wait(250);
  const end = await page.evaluate(() => document.querySelector('.note').editor.state.selection.from);
  same(`into ${name}, the pasted words keep theirs`, copied, await between(at, end));
}

// ---- in from the old Aven, as plain text ---------------------------------------------------------------------
const typed = [
  ['only bold', 'a **bold** word', ['a |', 'bold|bold', ' word|']],
  ['only a highlight', 'a ==yellow== word', ['a |', 'yellow|highlight(yellow)', ' word|']],
  ['a green one', '=={green}green== here', ['green|highlight(green)', ' here|']],
  ['a key term', '==**Term**==: meaning', ['Term|bold+highlight(yellow)', ': meaning|']],
  ['raised', 'x^^2^^', ['x|', '2|superscript']],
  ['no signs of a look', 'if a == b and c == d', ['if a == b and c == d|']],
];
for (const [name, text, expected] of typed) {
  await kit.fresh(`Old, ${name}`, [p()]);
  await kit.copyText(text);
  await kit.paste();
  await wait(300);
  same(`from the old Aven as text, ${name}`, expected, runs(await shown()));
}
// The same into a line that has words already, where one line goes in among them.
await kit.fresh('Old, among words', [p(t('Before '))]);
await kit.copyText('**bold** and ==lit==');
await kit.paste();
await wait(300);
same('among words', ['Before |', 'bold|bold', ' and |', 'lit|highlight(yellow)'], runs(await shown()));
await page.keyboard.press('Control+z');
await wait(200);
same('and one undo takes it out', ['Before |'], runs(await shown()));
// Ctrl+Shift+V is what it says: the signs stay.
await kit.fresh('Old, plain', [p()]);
await kit.copyText('a **bold** and ==lit== word');
await page.keyboard.press('Control+Shift+V');
await wait(300);
same('pasted as plain text the signs stay', ['a **bold** and ==lit== word|'], runs(await shown()));

// ---- and as the browser writes it ------------------------------------------------------------------------------
await kit.fresh('Old, HTML', [p()]);
await kit.copyHtml(kit.fixture('old-browser.html'), 'A made-up head');
await kit.paste();
await wait(400);
const got = runs(await shown());
check(
  'from the old Aven as HTML: bold and each highlight',
  ['bold words|bold', 'yellow words|highlight(yellow)', 'both|bold+highlight(green)', 'blue|highlight(blue)', 'Term|bold+highlight(yellow)'].every((r) => got.includes(r)), // prettier-ignore
  got.join('  '),
);
check(
  'the note copied from is as it was',
  (await page.evaluate((id) => window.aven.call('readNote', [id]).then((n) => n.rev), source)) === 1,
);

await kit.end();
