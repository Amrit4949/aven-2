/* Runs only when REAL_NOTES names a folder shaped like the old Aven's copy in Drive, like `realPaste.mjs`. It brings a
   copy of it into a scratch library, then:
     1. measures, in a window 1360 and 683 px wide, every table of every note: its drawn width, that of each of its
        columns, and whether the page scrolls sideways. This part uses nothing that a build of before lacks, so it can
        be run there too and the numbers compared.
     2. where the build knows wider tables: makes each table wider (by its menu; where its words have room, by
        dragging its right edge), scrolls it, fits it back and undoes both. After the undos the note must be as it
        was, and no other row may have changed at all.
   It prints numbers and fixed words only: no title, no word of a cell, no id, no path and no address, not even when
   something goes wrong. The folder itself is only read. */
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
  const tablesIn = (node) => (node.type === 'table' ? 1 : 0) + (node.content ?? []).reduce((n, c) => n + tablesIn(c), 0); // prettier-ignore
  const notes = ask(
    profile,
    'SELECT id, doc FROM notes WHERE trashedAt IS NULL ORDER BY length(doc) DESC, createdAt',
  ).map(({ id, doc }) => ({ id, tables: tablesIn(JSON.parse(doc)) }));
  const withTables = notes.map((note, i) => ({ ...note, n: i + 1 })).filter((note) => note.tables);
  say(`${process.platform}; notes that came and are not in the trash: ${notes.length}, with tables ${withTables.length}, tables ${withTables.reduce((n, x) => n + x.tables, 0)}`); // prettier-ignore

  const rows = () => [
    ...ask(
      profile,
      'SELECT id, title, doc, page, rev, updatedAt, trashedAt, notebookId, pinnedAt FROM notes ORDER BY id',
    ),
  ];
  const versions = () =>
    ask(profile, 'SELECT noteId, at FROM versions ORDER BY noteId, at').map((v) => JSON.stringify(v));
  await page.locator('.side-row', { hasText: /^Notes/ }).first().click(); // prettier-ignore
  const resize = async (width) => {
    await app.evaluate(({ BrowserWindow }, w) => BrowserWindow.getAllWindows()[0].setContentSize(w, 860), width);
    await wait(500);
  };
  /** Opens a note with every fold and hidden answer of it open, which changes no note. */
  const open = async (id) => {
    const row = page.locator(`.list-row[data-note="${id}"]`);
    if (!(await row.isVisible())) await page.getByRole('button', { name: 'Back to the list' }).click();
    await row.click();
    await page.locator(`.list-row.is-open[data-note="${id}"]`).waitFor({ state: 'attached' });
    await wait(600);
    await page.evaluate(() => {
      const { editor } = document.querySelector('.note');
      editor.commands.foldAll(false);
      if (document.querySelector('.note [data-type="details"]:not(.is-open)')) editor.commands.toggleAnswers();
    });
    await wait(300);
  };
  /** The drawn tables of the open note: width, columns by the edges of their cells, and the page. */
  const measure = () =>
    page.evaluate(() => {
      const pane = document.querySelector('.note-scroll');
      const tables = [...document.querySelectorAll('.note table')].map((table) => {
        const own = table.getBoundingClientRect();
        const edges = [];
        for (const cell of table.querySelectorAll(':scope > tbody > tr > *')) {
          const at = cell.getBoundingClientRect();
          edges.push(at.left - own.left, at.right - own.left);
        }
        edges.sort((a, b) => a - b);
        const xs = edges.filter((x, i) => i === 0 || x - edges[i - 1] > 2);
        return {
          width: Math.round(own.width),
          columns: xs
            .slice(1)
            .map((x, i) => Math.round(x - xs[i]))
            .join(' '),
        };
      });
      return {
        page: document.querySelector('.note').clientWidth,
        sideways: pane.scrollWidth - pane.clientWidth,
        tables,
      };
    });

  // ---- 1. as they are drawn -----------------------------------------------------------------------------------
  const untouched = JSON.stringify([rows(), versions()]);
  for (const width of [1360, 683]) {
    await resize(1360);
    for (const { id, n } of withTables) {
      doing = `measuring note ${n} at ${width} px`;
      await open(id);
      await resize(width);
      const seen = await measure();
      say(`window ${width}, note ${n}: page ${seen.page} px, the page scrolls sideways by ${seen.sideways} px`);
      seen.tables.forEach((t, k) => say(`  table ${k + 1}: ${t.width ? `${t.width} px; columns ${t.columns}` : 'not drawn'}`)); // prettier-ignore
      if (width !== 1360) await resize(1360);
    }
  }
  await wait(1500);
  if (JSON.stringify([rows(), versions()]) !== untouched) wrong('opening and measuring changed a note or a version');
  else say('opening and measuring changed no note, no time and no version');

  // ---- 2. wider, scrolled, fitted back, undone ------------------------------------------------------------------
  const knows = await page.evaluate(() => Boolean(document.querySelector('.note .table-frame')));
  if (!withTables.length) say('no note has a table: nothing to make wider');
  else if (!knows) say('this build has no wider tables: part 2 passed over');
  else {
    /** A note as it is, whatever ids it was given and whatever is only said when it is not the usual. */
    const bare = (node) => {
      const usual = { colspan: 1, rowspan: 1, folded: false, target: '_blank', rel: 'noopener noreferrer nofollow', start: 1 }; // prettier-ignore
      const attrs = Object.entries(node.attrs ?? {})
        .filter(([k, v]) => k !== 'bid' && k !== 'open' && v !== null && v !== '' && v !== usual[k])
        .sort();
      const marks = (node.marks ?? []).map(bare).sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
      return [node.type, attrs, marks, node.text ?? '', (node.content ?? []).map(bare)];
    };
    const shape = (doc) => {
      const blocks = [...JSON.parse(doc).content];
      while (blocks.at(-1)?.type === 'paragraph' && !blocks.at(-1).content) blocks.pop();
      return JSON.stringify(blocks.map(bare));
    };
    const saved = async () => {
      await wait(700);
      await until(async () => (await page.locator('.save-state').textContent()) === 'All changes saved');
    };
    const colMenu = page.locator('[role="menu"][aria-label="Column"]');
    /** Puts the caret into the first cell of the table and opens its column menu by the keys. */
    const menuOf = async (k) => {
      await page.evaluate((k) => {
        const { editor } = document.querySelector('.note');
        let seen = 0;
        let place = null;
        editor.state.doc.descendants((node, pos) => {
          if (node.type.name === 'table' && seen++ === k) place = pos;
        });
        editor.view.focus();
        editor.commands.setTextSelection(editor.state.selection.constructor.near(editor.state.doc.resolve(place + 3)).from); // prettier-ignore
        editor.view.domAtPos(editor.state.selection.from).node.parentElement?.scrollIntoView({ block: 'center' });
      }, k);
      await wait(200);
      await page.keyboard.press('Shift+F10');
      await page.locator('[role="menu"][aria-label="Words"] button', { hasText: 'Column of the table' }).focus();
      await page.keyboard.press('Enter');
      await colMenu.waitFor();
    };
    const row = (name) => colMenu.locator('button', { hasText: name });
    const greyed = (name) => row(name).evaluate((el) => el.disabled || el.getAttribute('aria-disabled') === 'true');
    const pick = async (name) => {
      await row(name).focus();
      await page.keyboard.press('Enter');
      await saved();
    };
    const table = (k) => page.locator('.note table').nth(k);
    const frameOf = (k) =>
      table(k).evaluate((t) => {
        const f = t.closest('.table-frame');
        const pane = document.querySelector('.note-scroll');
        f.scrollLeft = f.scrollWidth;
        const out = { width: t.offsetWidth, reach: f.scrollLeft, sideways: pane.scrollWidth - pane.clientWidth };
        f.scrollLeft = 0;
        return out;
      });

    let made = 0;
    for (const { id, n } of withTables) {
      doing = `opening note ${n}`;
      await open(id);
      const count = await page.locator('.note table').count();
      for (let k = 0; k < count; k += 1) {
        doing = `making table ${k + 1} of note ${n} wider`;
        if (!(await table(k).evaluate((t) => t.offsetWidth))) {
          say(`note ${n}, table ${k + 1}: not drawn, passed over`);
          continue;
        }
        const before = rows();
        const own = shape(before.find((r) => r.id === id).doc);
        const was = (await frameOf(k)).width;
        await menuOf(k);
        const already = await greyed('Fit to the page');
        let how = 'by the menu';
        if (!already) {
          await page.keyboard.press('Escape');
          await page.keyboard.press('Escape');
          say(`note ${n}, table ${k + 1}: already wider than the page, passed over`);
          continue;
        }
        if (!(await greyed('Let it be wider than the page'))) await pick('Let it be wider than the page');
        else {
          await page.keyboard.press('Escape');
          await page.keyboard.press('Escape');
          how = 'by a drag';
          await table(k).evaluate((t) => t.scrollIntoView({ block: 'center' }));
          await wait(200);
          const at = await table(k).boundingBox();
          const y = Math.max(at.y + 8, 140);
          await page.mouse.move(at.x + at.width - 1, y);
          await wait(100);
          await page.mouse.down();
          await page.mouse.move(at.x + at.width + 240, y, { steps: 8 });
          await page.mouse.up();
          await saved();
        }
        const wide = await frameOf(k);
        if (!(wide.width > was)) wrong(`table ${k + 1} of note ${n} did not get wider`);
        if (wide.sideways) wrong(`the page scrolls sideways with table ${k + 1} of note ${n} wide`);
        doing = `fitting table ${k + 1} of note ${n} back`;
        await menuOf(k);
        await pick('Fit to the page');
        const fitted = await frameOf(k);
        if (fitted.reach) wrong(`table ${k + 1} of note ${n} still scrolls after "Fit to the page"`);
        await page.keyboard.press('Control+z');
        await page.keyboard.press('Control+z');
        await saved();
        const after = rows();
        const same = shape(after.find((r) => r.id === id).doc) === own;
        const others = before.filter((r) => r.id !== id).every((r) => JSON.stringify(after.find((x) => x.id === r.id)) === JSON.stringify(r)); // prettier-ignore
        const at = after.find((r) => r.id === id);
        const kept = before.find((r) => r.id === id);
        const beside = at.title === kept.title && at.page === kept.page && at.notebookId === kept.notebookId;
        made += 1;
        say(
          `note ${n}, table ${k + 1}, ${how}: ${was} to ${wide.width} px; its frame scrolls ${wide.reach} px, the page ${wide.sideways}; fitted back ${fitted.width} px; after two undos the note is ${same && beside ? 'as it was' : 'NOT as it was'}, the others ${others ? 'the same to the byte' : 'NOT the same'}`,
        );
        if (!same || !beside || !others) wrong(`table ${k + 1} of note ${n}: rows are not as they were`);
        if (after.length !== before.length) wrong('the number of notes changed');
      }
    }
    say(`tables made wider, fitted back and undone: ${made}`);
  }
  // A picture a note names and the folder does not hold is asked for and not found: those are counted apart.
  const gone = run.trouble.filter((line) => line.includes('Failed to load resource')).length;
  say(`pictures asked for in vain ${gone} times; other errors in the window: ${run.trouble.length - gone}`);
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
