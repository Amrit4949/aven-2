/* What `wishes.mjs` and `wishesMore.mjs` share: Aven on a scratch folder of made-up notes (the installed one, where
   AVEN_PROGRAM names it), what is pressed in it, and one line of the report for each wish. */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fill, scratch, startApp, until } from './app.mjs';
import { ask } from './library.mjs';

export { until };

export async function open({ args = [], size = [1366, 768], profile: given } = {}) {
  const profile = given ?? scratch();
  if (!given) fill(profile);
  const program = process.env.AVEN_PROGRAM || undefined;
  const kit = { profile, bad: 0 };
  Object.assign(kit, await startApp(profile, { args, size, program }));
  const { page, app } = kit;
  const out = path.resolve('look', 'wishes');
  mkdirSync(out, { recursive: true });
  /** A line of the report: the wish, what was seen, and yes or no. */
  kit.check = (wish, what, ok, more = '') => {
    if (!ok) kit.bad += 1;
    process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${wish}: ${what}${ok ? '' : `  ${more}`}\n`);
  };
  kit.wait = (ms = 250) => page.waitForTimeout(ms);
  kit.shot = async (name) => {
    await kit.wait(350);
    await page.screenshot({ path: path.join(out, `${name}.png`) });
  };
  kit.sql = (query, ...values) => ask(profile, query, ...values);
  kit.one = (query, ...values) => kit.sql(query, ...values)[0];
  kit.width = async (width) => {
    await app.evaluate(({ BrowserWindow }, w) => BrowserWindow.getAllWindows()[0].setContentSize(w, 768), width);
    await kit.wait(400);
  };
  kit.press = (keys) => page.keyboard.press(keys);
  kit.type = (words) => page.keyboard.type(words);
  /** A row of the sidebar by its whole name. */
  kit.side = (name) =>
    page.locator('.sidebar .side-row', { has: page.locator('.side-label', { hasText: new RegExp(`^${name}$`) }) });
  kit.toNotes = () => kit.side('Notes').click();
  kit.toHome = () => kit.side('Home').click();
  /** Opens a note by the search box, with keys only. */
  kit.openNote = async (title) => {
    // Ctrl+K also closes the box: it must be shut before it is opened.
    await until(async () => {
      if (!(await page.locator('.palette').count())) return true;
      await kit.press('Escape');
      return false;
    });
    await kit.press('Control+k');
    await page.locator('.palette input').fill(title);
    await page.locator('.palette-row', { hasText: title }).first().waitFor();
    await kit.press('Enter');
    await page.locator('.note-title').waitFor();
    await until(async () => (await page.locator('.note-title').inputValue()) === title);
    await kit.press('Escape'); // the words lit by the search
  };
  /** A new note with a title, the caret in its words. */
  kit.newNote = async (title) => {
    await kit.press('Control+n');
    await page.locator('.note-view .note').waitFor();
    await kit.wait(300);
    if (title) {
      await page.locator('.note-title').fill(title);
      await kit.press('Enter');
    } else await page.locator('.note > *').last().click();
  };
  /** The library's row of a note by its title, once it is saved. */
  kit.saved = async (title, test = () => true) => {
    let row;
    await until(() => {
      row = kit.one('SELECT * FROM notes WHERE title = ? ORDER BY createdAt DESC', title);
      return Boolean(row) && test(row);
    });
    return row;
  };
  kit.doc = () => page.evaluate(() => document.querySelector('.note').editor.getJSON());
  /** Chooses the words `text` of the open note with the keyboard's own selection. */
  kit.choose = async (text) => {
    const found = await page.evaluate((text) => {
      const note = document.querySelector('.note');
      const walk = document.createTreeWalker(note, NodeFilter.SHOW_TEXT);
      for (let n = walk.nextNode(); n; n = walk.nextNode()) {
        const i = n.data.indexOf(text);
        if (i < 0) continue;
        note.focus();
        const range = document.createRange();
        range.setStart(n, i);
        range.setEnd(n, i + text.length);
        getSelection().removeAllRanges();
        getSelection().addRange(range);
        return true;
      }
      return false;
    }, text);
    if (!found) throw new Error(`"${text}" is not in the note`);
    await kit.wait(200);
  };
  kit.end = async () => {
    if (kit.trouble.length) kit.check('all', 'no error in the window', false, kit.trouble.join(' | '));
    await kit.app.close();
  };
  return kit;
}
