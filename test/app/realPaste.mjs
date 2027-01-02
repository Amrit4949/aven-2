/* Runs only when REAL_NOTES names a folder shaped like the old Aven's copy in Drive, like `realAnswers.mjs`. It
   brings a copy of it into a scratch library, then in each note: counts the pictures, looks at one large, tries
   "Tidy up" and takes it back, and copies the whole note and pastes it into an empty one, counting the letters that
   wear each kind and colour of mark before and after. It prints numbers and fixed words only: no title, no word of a
   note, no id, no path and no web address, not even when something goes wrong. It fetches nothing from the web
   ("Get it" is never pressed). The folder itself is only read. It uses this computer's clipboard. */
import { cpSync, existsSync, mkdirSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { tsImport } from 'tsx/esm/api';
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
  const { letters, visible } = await tsImport('../../src/shared/legacy/check.ts', import.meta.url);
  const { inkNumbers } = await tsImport('../../src/shared/old.ts', import.meta.url);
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
  const notes = ask(profile, 'SELECT id, doc FROM notes WHERE trashedAt IS NULL ORDER BY length(doc) DESC');
  const wait = (ms) => page.waitForTimeout(ms);
  // The pen marks are placed before the report shows. What came of them, so that a note without pictures is explained.
  const setting = (key) => JSON.parse(ask(profile, 'SELECT value FROM settings WHERE key = ?', key)[0]?.value ?? '{}');
  const inks = ask(profile, "SELECT count(*) AS n FROM legacy WHERE kind = 'pageInk'")[0].n;
  const placed = Object.values(setting('oldInk').notes ?? {});
  say(`notes with old pen marks ${inks}, of which ${placed.length} have been looked at`);
  for (const r of placed) say(`  marks: ${inkNumbers(r)}`);
  const docOf = (id) => JSON.parse(ask(profile, 'SELECT doc FROM notes WHERE id = ?', id)[0].doc);
  const all = (doc, type) => {
    const out = [];
    const visit = (n) => {
      if (n.type === type) out.push(n);
      (n.content ?? []).forEach(visit);
    };
    visit(doc);
    return out;
  };
  /** A note without its ids and without what is only said when it is not the usual; empty lines at the end left out.
      A link also says how it opens, once the editor has saved it. */
  const bare = (node) => {
    const usual = {
      colspan: 1,
      rowspan: 1,
      folded: false,
      target: '_blank',
      rel: 'noopener noreferrer nofollow',
      start: 1,
    };
    const attrs = Object.entries(node.attrs ?? {})
      .filter(([k, v]) => k !== 'bid' && k !== 'open' && v !== null && v !== '' && v !== usual[k])
      .sort();
    const marks = (node.marks ?? []).map(bare).sort((a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : 1));
    return [node.type, attrs, marks, node.text ?? '', (node.content ?? []).map(bare)];
  };
  const shape = (doc) => {
    const blocks = [...doc.content];
    while (blocks.at(-1)?.type === 'paragraph' && !blocks.at(-1).content) blocks.pop();
    return blocks.map((b) => JSON.stringify(bare(b)));
  };
  // Only words of this list are ever printed: what a note's file holds in their place is counted as "other".
  const KINDS = ['bold', 'italic', 'underline', 'strike', 'code', 'highlight', 'textStyle', 'superscript', 'subscript', 'link', 'ring', 'ink', 'comment']; // prettier-ignore
  const COLOURS = ['red', 'blue', 'green', 'yellow', 'ink', 'pink', 'orange', 'purple', 'grey'];
  /** How many letters wear each look. */
  const looks = (doc) => {
    const out = {};
    const count = (key, n) => (out[key] = (out[key] ?? 0) + n);
    for (const t of all(doc, 'text'))
      for (const m of t.marks ?? []) {
        const kind = KINDS.includes(m.type) ? m.type : 'other';
        const length = [...t.text].length;
        const { color, size } = m.attrs ?? {};
        const colour = color ? ` ${COLOURS.includes(color) ? color : 'other'}` : '';
        if (kind === 'textStyle') {
          if (color) count(`letter colour${colour}`, length);
          if (size) count(`letter size ${Number(size) || 'other'}`, length);
        } else count(`${kind}${colour}`, length);
      }
    return out;
  };
  const told = (counts) =>
    Object.keys(counts)
      .sort()
      .map((k) => `${k} ${counts[k]}`)
      .join(', ') || 'none';
  const make = (title) => page.evaluate((note) => window.aven.call('createNote', [note]).then((n) => n.id), { title });
  const targets = [];
  for (let i = 0; i < notes.length; i += 1) targets.push(await make(`Pasted copy ${i + 1}`));
  await page.locator('.side-row', { hasText: /^Notes/ }).first().click(); // prettier-ignore
  const open = async (id) => {
    await page.locator(`.list-row[data-note="${id}"]`).click();
    await wait(600);
  };
  const state = () =>
    JSON.stringify([
      ask(profile, 'SELECT id, title, doc, rev, updatedAt FROM notes ORDER BY id'),
      ask(profile, 'SELECT noteId, at FROM versions ORDER BY noteId, at'),
    ]);
  say(`${process.platform}; notes that came and are not in the trash: ${notes.length}`);

  const looking = state();
  let n = 0;
  for (const { id, doc } of notes) {
    n += 1;
    doing = `looking at note ${n}`;
    const json = JSON.parse(doc);
    const pictures = all(json, 'picture');
    const chips = pictures.filter((p) => !p.attrs.id && p.attrs.src);
    const sized = chips.filter((p) => p.attrs.px !== undefined && p.attrs.px !== null);
    const old = all(json, 'details').filter((d) => d.attrs?.bid === 'old-page').length;
    say(
      `note ${n}: ${old ? 'with pictures of its old page; ' : ''}${Math.round(JSON.stringify(json).length / 1000)} KB; pictures here ${pictures.length - chips.length}, on the web ${chips.length} (with a size ${sized.length}, known small ${sized.filter((p) => p.attrs.px < 32).length}); files ${all(json, 'attachment').length}, recordings ${all(json, 'recording').length}`,
    );
    await open(id);
    const shownChips = await page.locator('.note .pic.is-web').count();
    if (shownChips !== chips.length) wrong(`${shownChips} chips are shown of ${chips.length}`);
    const local = page.locator('.note .pic img');
    // A picture in a closed hidden answer is not in sight: the answers are opened first.
    if ((await local.count()) && !(await local.first().isVisible())) {
      await page.keyboard.press('Control+Shift+A');
      await wait(200);
    }
    if ((await local.count()) && (await local.first().isVisible())) {
      const first = local.first();
      await first.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      if (await first.evaluate((i) => i.naturalWidth)) {
        await first.dblclick();
        const big = page.locator('.big-picture');
        const t0 = Date.now();
        await big.waitFor({ timeout: 10_000 });
        for (let k = 0; k < Math.min(5, pictures.length); k += 1) await page.keyboard.press('ArrowRight');
        await page.keyboard.press('Escape');
        say(`  the large view opened in ${Date.now() - t0} ms and closed`);
      }
    }
  }
  await wait(2000);
  if (state() !== looking) wrong('opening and looking large changed a note or its versions');
  else say('opening and looking large changed no note, no time and no version');

  let i = 0;
  for (const { id, doc } of notes) {
    i += 1;
    const json = JSON.parse(doc);
    doing = `tidying note ${i}`;
    await open(id);
    await page.locator('.toolbar [aria-label="More tools"]').click();
    const tidy = page.locator('[role="menu"][aria-label="More tools"] button', { hasText: 'Tidy up' });
    if (await tidy.isDisabled()) {
      await page.keyboard.press('Escape');
      say(`note ${i}: nothing to tidy`);
    } else {
      await tidy.click();
      await wait(1500);
      const tidied = docOf(id);
      const kept = letters(visible(tidied)) === letters(visible(json));
      // Bullet signs are no letters; a note's words must be the same, letter by letter.
      const marks = (d) =>
        JSON.stringify(
          all(d, 'text')
            .flatMap((t) => (t.marks ?? []).map((m) => m.type))
            .reduce((c, m) => ({ ...c, [m]: (c[m] ?? 0) + 1 }), {}),
        );
      say(
        `note ${i}: "Tidy up": blocks ${json.content.length} to ${tidied.content.length}, list items ${all(json, 'listItem').length} to ${all(tidied, 'listItem').length}, every letter kept ${kept ? 'yes' : 'NO'}, marks ${marks(json) === marks(tidied) ? 'the same kinds' : `${marks(json)} to ${marks(tidied)}`}`,
      );
      if (!kept) wrong('tidying lost or changed letters');
      await page.locator('.note').focus();
      await page.keyboard.press('Control+z');
      await wait(1500);
      const back = shape(docOf(id)).join() === shape(json).join();
      say(`  one undo brought ${back ? 'exactly what was there' : 'SOMETHING ELSE'}`);
      if (!back) bad += 1;
    }
  }

  let c = 0;
  for (const { id, doc } of notes) {
    c += 1;
    doing = `copying note ${c}`;
    const json = JSON.parse(doc);
    await open(id);
    await page.locator('.note').focus();
    await page.keyboard.press('Control+a');
    const t0 = Date.now();
    await page.keyboard.press('Control+c');
    await wait(300);
    const copied = Date.now() - t0 - 300;
    await open(targets[c - 1]);
    await page.locator('.note p').first().click();
    await page.keyboard.press('Control+v');
    await until(async () => (await page.locator('.paste-wait').count()) === 0, 30_000);
    await wait(2000);
    const got = docOf(targets[c - 1]);
    const want = shape(json);
    const have = shape(got);
    const same = want.filter((b) => have.includes(b)).length;
    const words = letters(visible(got)) === letters(visible(json));
    say(
      `note ${c}: copied whole in ${copied} ms and pasted: ${same} of ${want.length} blocks exactly as they were (${have.length} came), every letter ${words ? 'there' : 'NOT the same'}`,
    );
    if (!words) wrong('copying and pasting lost or changed letters');
    const [before, after] = [told(looks(json)), told(looks(got))];
    say(`  letters with each mark: ${before === after ? `the same (${before})` : `${before} BEFORE; ${after} AFTER`}`);
    if (before !== after) wrong('a look was lost or added by copying and pasting');
  }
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
