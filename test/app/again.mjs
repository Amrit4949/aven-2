/* npm run test:app: "Bring in again", the week before the switch. After the first bringing in, the made-up old Aven is
   written in once more: a new note, a note changed there only, and one changed in both. While it is open, Aven says to
   close it and reads no further. Then only what is new or changed comes, a note changed in both keeps both, and a
   third time brings nothing. The old folder is only ever read. */
import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { until } from './app.mjs';
import { ask, check, content, differs, end, maker, oldElectron, oldFolder, open, print, records, root } from './standIn.mjs'; // prettier-ignore

const profile = path.join(root, 'one');
const { app, page, trouble, dialog, button, settings, comes } = await open(profile);
const shut = () => app.close();
const rows = () => ask(profile, 'SELECT id, title, text, rev, updatedAt, trashedAt FROM notes ORDER BY title, id');
const titled = (title) => rows().filter((n) => n.title === title);

// ---- the first time ------------------------------------------------------------------------------
await comes(button('Bring them in'), 30_000);
await button('Bring them in').click();
await comes(dialog().locator('.bring-good'), 60_000);
await button('Start writing').click();
const before = rows().length;

// ---- the week: the new Aven is written in ----------------------------------------------------------
await page.keyboard.press('Control+k');
await page.locator('.palette input').fill('Parliament');
await page.locator('.palette-row', { hasText: 'Parliament' }).first().click();
await until(async () => (await page.locator('.note-title').inputValue()) === 'Parliament');
await page.keyboard.press('Escape');
await page.locator('.note > p, .note > h1, .note > h2').first().click();
await page.keyboard.press('Control+End');
await page.keyboard.press('Enter');
await page.keyboard.type('Written here during the week.');
await until(() => titled('Parliament')[0]?.text.includes('Written here during the week'));

// ---- and the old one, which is open for a moment ------------------------------------------------------
const later = Date.UTC(2026, 11, 20);
const day = 86_400_000;
const old = (title) => records.notes.find((n) => n.title === title);
const written = {
  notes: [
    { ...old('Parliament'), body: `${old('Parliament').body}\n\nAdded in the old Aven.`, updatedAt: later },
    { ...old('Monsoon explained'), body: 'Changed in the old Aven only.', updatedAt: later + day },
    { ...old('Parliament'), id: '00000000-0000-4000-8000-000000009999', title: 'Written after the first time', body: 'A new note of the old Aven.', tags: [], pinned: false, comments: [], createdAt: later + 2 * day, updatedAt: later + 2 * day }, // prettier-ignore
  ],
};
const file = path.join(root, 'written.json');
writeFileSync(file, JSON.stringify(written));
const made = spawnSync(oldElectron, [...maker('write', file)], { encoding: 'utf8' });
check('the old Aven is written in once more', made.stdout.includes('written'), made.stdout + made.stderr);

const had = content(profile);
// Only Windows can tell that a file is held (old/held.ts): elsewhere the old Aven's being open is not tried here.
const windows = process.platform === 'win32';
const holder = windows ? spawn(oldElectron, maker('hold'), { stdio: ['ignore', 'pipe', 'inherit'] }) : null;
if (holder)
  await new Promise((done, fail) => {
    holder.stdout.on('data', (d) => String(d).includes('held') && done());
    holder.on('exit', () => fail(new Error('the old Aven did not stay open')));
  });
await settings();
await page.getByRole('button', { name: 'Bring in again' }).click();
if (holder) {
  await comes(dialog().getByText('The old Aven is open'), 30_000);
  check('with the old Aven open, Aven says to close it', (await dialog().innerText()).includes('Close the old Aven'));
  check('and reads no further', content(profile).join('\n') === had.join('\n'), differs(had, content(profile)));
  holder.kill();
  await new Promise((done) => {
    holder.once('exit', done);
  });
  await page.waitForTimeout(500);
}

// ---- the second time -------------------------------------------------------------------------------
const oldBytes = print(oldFolder);
if (holder) await button('Try again').click();
await comes(button('Bring them in'), 30_000);
await button('Bring them in').click();
await comes(dialog().locator('.bring-good'), 60_000);
const report = JSON.parse(ask(profile, "SELECT value FROM settings WHERE key = 'broughtIn'")[0].value);
check(
  'only what is new or changed comes: one new, one renewed, one beside',
  report.notes.added === 1 && report.notes.renewed === 1 && report.notes.beside === 1,
  JSON.stringify(report.notes),
);
check(
  'a note changed in both keeps both',
  titled('Parliament').length === 1 &&
    titled('Parliament')[0].text.includes('Written here during the week') &&
    titled('Parliament (from the old Aven)')[0]?.text.includes('Added in the old Aven'),
);
check('a note changed there only takes its new words', titled('Monsoon explained')[0]?.text.includes('Changed in the old Aven only')); // prettier-ignore
check('and a new one comes', titled('Written after the first time').length === 1);
check('nothing else was added', rows().length === before + 2, `${before} then ${rows().length}`);
await button('Start writing').click();

// ---- the third time --------------------------------------------------------------------------------
const after = content(profile);
await settings();
await page.getByRole('button', { name: 'Bring in again' }).click();
await comes(button('Bring them in'), 30_000);
await button('Bring them in').click();
await comes(dialog().getByText('Nothing new'), 60_000);
check('twice in a row brings nothing twice', content(profile).join('\n') === after.join('\n'), differs(after, content(profile))); // prettier-ignore
check('the old folder is only read: the same to the byte', print(oldFolder).join('\n') === oldBytes.join('\n'), differs(oldBytes, print(oldFolder))); // prettier-ignore
check('no error in the window but the place of the missing picture', trouble.every((t) => t.includes('404')), trouble.join(' | ')); // prettier-ignore
await shut();
end();
