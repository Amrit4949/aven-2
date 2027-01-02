/* Runs only when REAL_NOTES names a folder shaped like the old Aven's copy in Drive, like `realPaste.mjs`. It brings a
   copy of it into a scratch library; then of every heading of every note it copies the link (through the Outline),
   pastes it into a scratch note and presses it. Each must open the note it belongs to, with the heading at the top of
   what is seen of the note (within 4 px): the pane's top, or the foot of a bar that stays there, as the one over a note
   with pictures still on the web. No row of any other note, and no version of one, may change. It prints numbers
   and fixed words only: no title, no word of a note or heading, no id, no path and no address, not even when
   something goes wrong. The folder itself is only read. It uses this computer's clipboard. */
import { cpSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { clean, scratch, startApp, until } from './app.mjs';
import { ask } from './library.mjs';

const from = process.env.REAL_NOTES;
const say = (line) => process.stdout.write(`${line}\n`);
if (!from || !existsSync(from)) {
  say('REAL_NOTES is not set: passed over');
  process.exit(0);
}
const root = scratch();
let bad = 0;
let doing = 'copying the folder';
let app = null;
const wrong = (what) => {
  bad += 1;
  say(`  BAD: ${what}`);
};
try {
  const folder = path.join(root, 'Aven Notes');
  mkdirSync(path.join(folder, 'notes'), { recursive: true });
  for (const name of readdirSync(from)) {
    const file = path.join(from, name);
    const inside = statSync(file).isDirectory();
    if (inside && ['notes', 'ink', 'attachments'].includes(name))
      cpSync(file, path.join(folder, name), { recursive: true });
    else if (!inside && /\.md$/i.test(name)) cpSync(file, path.join(folder, 'notes', name));
    else if (!inside && /\.json$/i.test(name)) cpSync(file, path.join(folder, name));
  }
  const profile = path.join(root, 'one');
  doing = 'starting Aven';
  const run = await startApp(profile);
  const { page } = run;
  ({ app } = run);
  const wait = (ms) => page.waitForTimeout(ms);
  await app.evaluate(({ dialog }, f) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] });
  }, folder);
  await page.keyboard.press('Control+,');
  await page.locator('.set-groups .side-row', { hasText: 'Import and export' }).click();
  await page.getByRole('button', { name: 'Choose folder' }).click();
  const dialog = page.locator('.dialog.bring');
  doing = 'bringing the notes in';
  await dialog.getByRole('button', { name: 'Bring them in' }).click({ timeout: 60_000 });
  await dialog.getByRole('button', { name: 'Copy report' }).waitFor({ timeout: 600_000 });
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  if (await page.locator('.scrim').count()) await page.keyboard.press('Escape');

  doing = 'reading the notes';
  const ids = ask(profile, 'SELECT id FROM notes WHERE trashedAt IS NULL ORDER BY length(doc) DESC').map((n) => n.id);
  const scratchNote = await page.evaluate(() =>
    window.aven.call('createNote', [{ title: 'Pasted links' }]).then((n) => n.id),
  );
  await page.locator('.side-row', { hasText: /^Notes/ }).first().click(); // prettier-ignore
  const open = async (id) => {
    await page.locator(`.list-row[data-note="${id}"]`).click();
    await page.locator(`.list-row.is-open[data-note="${id}"]`).waitFor();
    await wait(600);
  };
  const others = () =>
    JSON.stringify([
      ask(profile, 'SELECT id, title, doc, page, rev, updatedAt, trashedAt, notebookId, pinnedAt FROM notes WHERE id <> ? ORDER BY id', scratchNote), // prettier-ignore
      ask(profile, 'SELECT noteId, at FROM versions WHERE noteId <> ? ORDER BY noteId, at', scratchNote),
    ]);
  /** The headings of the open note: how many, and how many have words (those have a link). */
  const count = () =>
    page.evaluate(() => {
      let all = 0;
      let named = 0;
      document.querySelector('.note').editor.state.doc.descendants((node) => {
        if (node.type.name !== 'heading') return !node.isTextblock;
        all += 1;
        const json = JSON.stringify(node.toJSON());
        if (node.textContent.trim() || /"(noteLink|attachment|recording)"/.test(json)) named += 1;
        return false;
      });
      return { all, named };
    });
  say(`${process.platform}; notes that came and are not in the trash: ${ids.length}`);

  const before = others();
  let headings = 0;
  let without = 0;
  let pressed = 0;
  let there = 0;
  let slowest = 0;
  let barred = 0;
  let n = 0;
  for (const id of ids) {
    n += 1;
    doing = `looking at note ${n}`;
    await open(id);
    const { all, named } = await count();
    headings += all;
    without += all - named;
    let here = 0;
    for (let k = 0; k < named; k += 1) {
      doing = `copying a link of note ${n}`;
      await open(id);
      await page.locator('[aria-label="Note options"]').click();
      await page.locator('.layer [role^="menuitem"]', { hasText: 'Outline' }).click();
      await page.locator('.outline-list li').nth(k).getByRole('button', { name: 'Copy link to this heading' }).click();
      await wait(200);
      doing = `pasting a link of note ${n}`;
      await open(scratchNote);
      await page.locator('.note').focus();
      await page.keyboard.press('Control+a');
      await page.keyboard.press('Control+v');
      const chip = page.locator('.note [data-chip="noteLink"]');
      await chip.first().waitFor();
      await wait(600);
      const link = await page.evaluate(() => {
        let found = null;
        document.querySelector('.note').editor.state.doc.descendants((node) => {
          if (node.type.name === 'noteLink') found = { id: node.attrs.id, anchor: node.attrs.anchor };
        });
        return found;
      });
      doing = `pressing a link of note ${n}`;
      const started = Date.now();
      await chip.first().click();
      pressed += 1;
      const below = () =>
        page.evaluate((anchor) => {
          const pane = document.querySelector('.note-scroll');
          const h = document.querySelector(`.note [data-bid="${CSS.escape(anchor)}"]`);
          const bar = pane.querySelector(':scope > .web-bar');
          const edge = bar ? bar.getBoundingClientRect().bottom : pane.getBoundingClientRect().top;
          return h && h.getClientRects().length ? h.getBoundingClientRect().top - edge : null;
        }, link.anchor);
      const opened = () => page.locator(`.list-row.is-open[data-note="${id}"]`).count();
      const arrived = await until(async () => {
        const gap = await below();
        return (await opened()) === 1 && link.id === id && gap !== null && gap >= 0 && gap <= 4;
      }, 8000);
      const took = Date.now() - started;
      await wait(700);
      const gap = await below();
      if (arrived && gap !== null && gap >= 0 && gap <= 4) {
        there += 1;
        here += 1;
        slowest = Math.max(slowest, took);
      } else wrong(`a link of note ${n} did not bring its heading to the top`);
    }
    const bar = named > 0 && (await page.evaluate(() => Boolean(document.querySelector('.note-scroll > .web-bar'))));
    if (bar) barred += 1;
    if (all) say(`note ${n}: headings ${all}, with words ${named}, arrived ${here}`);
  }
  await wait(2000);
  say(`headings ${headings}, without words ${without}, links pressed ${pressed}, arrived at the top ${there}; the slowest arrival ${slowest} ms`); // prettier-ignore
  say(`notes with headings under a bar that stays at the top: ${barred}`);
  if (there !== pressed) wrong('a link did not arrive');
  if (others() !== before) wrong('copying or pressing changed a note or its versions');
  else say('copying, pasting elsewhere and pressing changed no other note, no time and no version');
  const gone = run.trouble.filter((line) => line.includes('Failed to load resource')).length;
  say(`other errors in the window: ${run.trouble.length - gone}`);
  if (run.trouble.length > gone) bad += 1;
} catch (e) {
  // The words of an error may name a file or a note.
  bad += 1;
  say(`it went wrong while ${doing} (${e instanceof Error ? e.name : 'error'})`);
} finally {
  await app?.close().catch(() => undefined);
  clean(root);
}
say(bad ? `${bad} BAD` : 'all good');
process.exit(bad ? 1 : 0);
