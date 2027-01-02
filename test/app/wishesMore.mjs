/* The second half of the walk through docs/demand.md (see wishes.mjs): writing (D), and what is beyond (E).
   The helper speaks with the stand-in for Google on this computer, a recording is made from Chromium's made-up
   sound, and the slide whose words are searched is made up. No test speaks with anybody. */
import { startAi } from '../fixtures/aiServer.mjs';
import { clean } from './app.mjs';
import { madeKey } from './helperKit.mjs';
import { slide, SLIDES } from './slideKit.mjs';
import { open, until } from './wishKit.mjs';

const ai = await startAi();
Object.assign(process.env, { AVEN_AI_URL: ai.url });
if (process.platform !== 'win32') process.env.AVEN_TEST_LOCK = '1';
const kit = await open({ args: ['--use-fake-device-for-media-stream'] });
const { page, app, check, shot, sql, one, press, type, wait } = kit;
const bar = page.locator('.select-bar');
const menuRow = (name) => page.locator('.layer [role^="menuitem"]', { hasText: name }).first();
const options = () => page.locator('.note-top [aria-label="Note options"]').click();
const settings = async (name) => {
  await press('Control+,');
  await page.locator('.set-groups .side-row', { hasText: name }).click();
};
/** Every mark of this kind in the open note, with the words it is on. */
const marked = async (type) => {
  const out = [];
  const walk = (n) => {
    for (const m of n.marks ?? []) if (m.type === type) out.push({ text: n.text, attrs: m.attrs ?? {} });
    (n.content ?? []).forEach(walk);
  };
  walk(await kit.doc());
  return out;
};
const has = async (type, words) => (await marked(type)).some((m) => m.text === words);
const nodes = async (type) => {
  const out = [];
  const walk = (n) => {
    if (n.type === type) out.push(n);
    (n.content ?? []).forEach(walk);
  };
  walk(await kit.doc());
  return out;
};

// ---- D: writing -----------------------------------------------------------------------------------------------
await kit.newNote('A walk through writing');
await type('Sovereign means no outside power. Republic means an elected head. H2O and x2 stand here.');

// D7 and D8: a bar over chosen words; Bold is lit while bold is typed.
await kit.choose('Sovereign');
await bar.waitFor();
check('D7', 'a small bar stands over chosen words', await bar.isVisible());
await shot('D7-bar');

// D1: real letter size for chosen words, and for the note.
await bar.getByRole('button', { name: 'Text size: bigger' }).click();
check('D1', 'the letters of chosen words get larger', (await marked('textStyle')).some((m) => m.text === 'Sovereign' && m.attrs.size > 16)); // prettier-ignore
const fontOf = () =>
  page
    .locator('.note p')
    .first()
    .evaluate((p) => parseFloat(getComputedStyle(p).fontSize));
const size = await fontOf();
await press('Control+=');
check('D1', 'and those of the whole note, which still fit the page', await until(async () => (await fontOf()) > size && (await page.locator('.note').evaluate((n) => n.scrollWidth <= n.clientWidth + 1)))); // prettier-ignore
await press('Control+0');

// D2: the page does not zoom, by the wheel with Ctrl or by any key.
const zoom = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.getZoomFactor());
const view = () => page.evaluate(() => [window.innerWidth, window.devicePixelRatio, visualViewport.scale].join());
const unzoomed = await view();
await page.mouse.move(800, 400);
await page.keyboard.down('Control');
for (let i = 0; i < 4; i += 1) await page.mouse.wheel(0, -200);
await page.keyboard.up('Control');
await press('Control+NumpadAdd');
await press('Control+-');
await press('Control+0');
await wait(400);
check('D2', 'no wheel, pinch key or Ctrl key zooms the page', (await view()) === unzoomed && (await zoom()) === 1, `${unzoomed} then ${await view()}`); // prettier-ignore

await kit.choose('Republic');
await bar.getByRole('button', { name: 'Superscript' }).waitFor();
check('D5', 'superscript and subscript are buttons over chosen words', await bar.getByRole('button', { name: 'Subscript' }).isVisible()); // prettier-ignore
await kit.choose('H2O');
await press('ArrowLeft');
await press('ArrowRight');
await press('Shift+ArrowRight');
await bar.getByRole('button', { name: 'Subscript' }).click();
check('D5', 'and they write', await has('subscript', '2'), JSON.stringify(await marked('subscript')));

await kit.choose('outside');
await press('Control+b');
check('D8', 'Ctrl+B makes chosen words bold', await has('bold', 'outside'));
await page.locator('.note p').first().click();
// The end of the paragraph, not of its first line on the screen: at the usual size of a new note it takes two.
await page.evaluate(() => {
  const { editor } = document.querySelector('.note');
  editor.commands.setTextSelection(editor.state.doc.firstChild.nodeSize - 1);
});
await press('Control+b');
check('D8', 'and Bold is lit before the first letter is typed', (await page.locator('.toolbar [aria-label="Bold"]').getAttribute('aria-pressed')) === 'true'); // prettier-ignore
await type(' bold now');
check('D8', 'which then is bold', await has('bold', ' bold now'));
await press('Control+b');

// D11: key term in one press.
await kit.choose('elected');
await bar.getByRole('button', { name: 'Key term' }).click();
check('D11', 'Key term is bold and highlight in one press', (await has('bold', 'elected')) && (await has('highlight', 'elected'))); // prettier-ignore

// D4: every heading folds.
await page.locator('.note p').last().click();
await press('Control+End');
await press('Enter');
await press('Control+Shift+2');
await type('A heading to fold');
await press('Enter');
await type('Words under the heading.');
const under = page.locator('.note p', { hasText: 'Words under the heading.' });
await press('Control+.');
check('D4', 'a heading folds with its key', await until(async () => !(await under.isVisible())));
const arrow = () => page.locator('.note h2', { hasText: 'A heading to fold' }).click({ position: { x: 4, y: 10 } });
await arrow();
check('D4', 'and opens by a press on the arrow beside it', await until(() => under.isVisible()));
await arrow();
check('D4', 'and folds by it too', await until(async () => !(await under.isVisible())));
await press('Control+.');
await until(() => under.isVisible());

// D13: hidden answers, hide all and show all.
await page.locator('.note p').last().click();
await press('Control+End');
await press('Enter');
await page.locator('.toolbar [aria-label="Hidden answer"]').click();
await type('Which article gives the power to amend?');
await press('Enter');
await type('Article 368.');
const answer = page.locator('.note [data-type="detailsContent"]').first();
await press('Control+Shift+A');
await press('Control+Shift+A');
const shownNow = () => answer.isVisible();
const was = await shownNow();
await press('Control+Shift+A');
check('D13', 'one key shows or hides every hidden answer', (await shownNow()) !== was);
await shot('D13-answers');

// D6: tables, a + between rows and columns, never wider than the page.
await page.locator('.note p').last().click();
await press('Control+End');
await page.getByRole('button', { name: 'Insert', exact: true }).click();
await menuRow('Table').click();
await wait(300);
const table = page.locator('.note table').first();
const cols = () => table.locator('tr').first().locator('th, td').count();
const three = await cols();
const box = await table.boundingBox();
await page.mouse.move(box.x + box.width / three, box.y + 4);
await page.locator('.table-plus-col.on').click();
check('D6', 'a + between two columns adds one', (await cols()) === three + 1, `${three} then ${await cols()}`);
await page.locator('.note th, .note td').first().click();
const rows = await table.locator('tr').count();
await press('Shift+F10');
await menuRow('Row of the table').click();
await menuRow('Insert row below').click();
check('D6', 'and the menu key reaches the rows and columns', (await table.locator('tr').count()) === rows + 1);
const wide = await table.boundingBox();
await page.mouse.move(wide.x + wide.width / (three + 1), wide.y + wide.height / 2);
await page.locator('.table-line.on').waitFor();
await page.mouse.down();
await page.mouse.move(wide.x + wide.width * 2, wide.y + wide.height / 2, { steps: 5 });
await page.mouse.up();
check('D6', 'a line can be dragged, and the table is never wider than the page', (await table.boundingBox()).width <= (await page.locator('.note').boundingBox()).width + 1); // prettier-ignore
await shot('D6-table');

// D10: a press of the right button puts no box on the page.
const before = JSON.stringify(await kit.doc());
await page.locator('.note p').first().click({ button: 'right' });
await page.locator('.layer [role="menuitem"]').first().waitFor();
await press('Escape');
check('D10', 'a right press opens a menu and puts nothing on the page', JSON.stringify(await kit.doc()) === before);

// D12: text from a PDF is mended as it is pasted, or by Tidy up.
await page.locator('.note p').last().click();
await press('Control+End');
await press('Enter');
const broken = '● The Preamble names the\nsource of authority and the\nnature of the State.\n●\nJustice and liberty';
await app.evaluate(({ clipboard }, text) => clipboard.writeText(text), broken);
await press('Control+v');
await wait(500);
const text = await page.locator('.note').innerText();
check('D12', 'lines broken by a PDF are joined and the lone signs become bullets', text.includes('the source of authority and the nature of the State.') && !text.includes('●'), text.slice(-200)); // prettier-ignore

// D9: a pen line under words becomes a real underline, the same in full screen.
await kit.openNote('A walk through writing');
await page.locator('.note p').first().scrollIntoViewIfNeeded();
const wordBox = () =>
  page.evaluate(() => {
    const walk = document.createTreeWalker(document.querySelector('.note'), NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const i = n.data.indexOf('Republic');
      if (i < 0) continue;
      const r = document.createRange();
      r.setStart(n, i);
      r.setEnd(n, i + 8);
      const q = r.getBoundingClientRect();
      return { x: q.left, right: q.right, y: q.bottom };
    }
    return null;
  });
await page.locator('.toolbar').getByRole('button', { name: 'Draw', exact: true }).click();
await page.locator('.pen-bar').waitFor();
const word = await wordBox();
await page.mouse.move(word.x, word.y - 1);
await page.mouse.down();
await page.mouse.move(word.right, word.y - 1, { steps: 10 });
await page.mouse.up();
await wait(500);
await page.locator('.pen-bar').getByRole('button', { name: 'Done' }).click();
check('D9', 'a pen line under a word becomes an underline on that word', await has('underline', 'Republic'), JSON.stringify(await marked('underline'))); // prettier-ignore
const drawn = () => page.locator('.note u', { hasText: 'Republic' }).evaluate((u) => getComputedStyle(u).textDecorationLine + getComputedStyle(u).textDecorationColor); // prettier-ignore
const narrow = await drawn();
await press('Control+Shift+F');
await wait(300);
check('D9', 'and looks the same in full screen', (await drawn()) === narrow);
await shot('D9-full');
await press('Control+Shift+F');

// D3: a wide note uses the whole width; full screen hides the sidebar and the list (B6).
const pageWidth = () => page.locator('.note').evaluate((n) => n.getBoundingClientRect().width);
const standard = await pageWidth();
await options();
await page.getByRole('radio', { name: 'Appearance' }).click();
await page.locator('.layer').getByRole('radio', { name: 'Wide' }).click();
await press('Escape');
await press('Control+Shift+F');
await wait(300);
check('D3', 'a wide note goes to both sides of the screen, also in full screen', (await pageWidth()) > standard * 1.4 && !(await page.locator('.sidebar').isVisible()), `${standard} then ${await pageWidth()}`); // prettier-ignore
await press('Control+Shift+F');

// D14: pictures: pasted, sized, looked at large, their words searched; web pictures only at a press.
await kit.newNote('A slide on rights');
const png = await slide(app, SLIDES.english);
await app.evaluate(async ({ clipboard, ClipboardItem }, data) => {
  const blob = new Blob([Buffer.from(data, 'base64')], { type: 'image/png' });
  await clipboard.write([new ClipboardItem({ 'image/png': blob })]);
}, png.toString('base64'));
await press('Control+v');
await page.locator('.note .pic img').waitFor();
check('D14', 'a pasted picture stands in the note', true);
await page.locator('.note .pic img').click();
await page.locator('.picture-bar').getByRole('button', { name: '50%' }).click();
check('D14', 'and is sized by its tools', (await nodes('picture'))[0]?.attrs.width === 50);
await page.locator('.note .pic img').dblclick();
check('D14', 'and looked at large', await until(async () => (await page.locator('.big-picture').count()) === 1));
await shot('D14-large');
await press('Escape');
const readIt = await until(() => Boolean(one("SELECT 1 FROM files WHERE readAt IS NOT NULL AND words <> ''")), 90_000);
check('D14', 'its words are read on this computer', readIt);
await press('Control+k');
await page.locator('.palette input').fill('expression');
check('D14', 'and found by the search', await until(async () => (await page.locator('.palette-row', { hasText: 'A slide on rights' }).count()) >= 1)); // prettier-ignore
await press('Escape');

// D16: Hindi, in the letters of the app, searched with and without the joiners some keyboards put in.
await kit.newNote('हिंदी की जाँच');
await page.keyboard.insertText('संसद के दोनों सदन: लोक‌सभा और राज्य सभा।');
await wait(700);
const family = await page
  .locator('.note p')
  .first()
  .evaluate((p) => getComputedStyle(p).fontFamily);
check('D16', 'Hindi is set in the Devanagari letters that come with Aven', family.includes('Devanagari'), family);
await press('Control+k');
await page.locator('.palette input').fill('लोकसभा');
check('D16', 'and found without its joiner', await until(async () => (await page.locator('.palette-row', { hasText: 'हिंदी की जाँच' }).count()) >= 1)); // prettier-ignore
await press('Escape');
await shot('D16-hindi');

// D15: half a laptop screen.
await kit.width(683);
check('D15', 'at 683 px the note is whole and its list a press away', (await page.locator('.note-view').evaluate((n) => n.scrollWidth <= n.clientWidth + 1)) && (await page.getByRole('button', { name: 'Back to the list' }).isVisible())); // prettier-ignore
await shot('D15-half');
await kit.width(1366);

// ---- E: beyond ------------------------------------------------------------------------------------------------
// E1: search with filters, a saved search.
await press('Control+k');
await page.locator('.palette input').fill('tag:revise');
await page.locator('.palette-row', { hasText: 'Save this search' }).click();
check('E1', 'a search with a filter is saved and stands in the sidebar', await until(() => sql('SELECT query FROM searches WHERE deletedAt IS NULL').some((s) => s.query === 'tag:revise'))); // prettier-ignore
await wait(600); // the list of what it found comes

// E2: the helper: its answer is shown first and put in only by a press.
const sent = () => ai.asked().length;
await kit.openNote('A walk through writing');
await kit.choose('stand here');
check('E2', 'without a key nothing of the helper is shown', (await page.getByRole('button', { name: 'Ask about these words' }).count()) === 0); // prettier-ignore
await settings('AI helper');
await page.getByLabel('Key', { exact: true }).fill(madeKey());
await page.getByRole('button', { name: 'Keep key' }).click();
await page.getByText('The key is kept.').waitFor();
await page.getByRole('button', { name: 'Get the list from Google' }).click();
await page.locator('.layer [role^="menuitem"]', { hasText: 'Test Fast' }).click();
await page.getByRole('button', { name: 'I have read this' }).click();
await press('Escape');
const asked = sent();
await kit.choose('stand here');
await page.getByRole('button', { name: 'Ask about these words' }).click();
await page.locator('.helper-box').waitFor();
await page.locator('.helper-box').getByRole('button', { name: 'Explain' }).click();
await page.locator('.helper-box').getByRole('button', { name: 'Again' }).waitFor({ timeout: 15_000 });
const noteBefore = JSON.stringify(await kit.doc());
check('E2', 'it asks, shows the answer first, and changes nothing by itself', sent() === asked + 1 && JSON.stringify(await kit.doc()) === noteBefore); // prettier-ignore
await page.locator('.helper-box').getByRole('button', { name: 'Insert below' }).click();
check('E2', 'a press puts it in', await until(async () => JSON.stringify(await kit.doc()) !== noteBefore));
await press('Control+z');

// E4: a recording in a note.
await page.locator('.note p').last().click();
await press('Control+End');
await page.getByRole('button', { name: 'Insert', exact: true }).click();
await menuRow('Recording').click();
await page.locator('.voice-strip').waitFor();
await wait(2000);
await page.locator('.voice-strip').getByRole('button', { name: 'Stop' }).click();
await page.locator('.voice-strip').waitFor({ state: 'detached', timeout: 15_000 });
check('E4', 'a recording is made and stands in the note as a player', await until(async () => (await page.locator('.note .rec-play').count()) === 1)); // prettier-ignore
await shot('E4-recording');

// E6 and E7: both doors are off until switched on.
await settings('AI apps');
await page.locator('.set-scroll [role="switch"]').first().waitFor();
const switches = await page.locator('.set-scroll [role="switch"]').evaluateAll((all) => all.slice(0, 2).map((s) => s.getAttribute('aria-checked'))); // prettier-ignore
check('E6', 'both doors for AI apps are off at first', switches.join() === 'false,false', switches.join());
await shot('E6-apps');
await press('Escape');
// E3 (the installer), E6 (an app's changes and their undoing) and E7 (the online door) are driven on the installed
// Aven by installed.mjs; E5 is how Aven was built.
await kit.end();
await ai.close();
clean(kit.profile);
process.stdout.write(kit.bad ? `${kit.bad} BAD\n` : 'all good\n');
process.exit(kit.bad ? 1 : 0);
