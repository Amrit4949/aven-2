/* npm run test:app: one thing done to all notes of a long list, and taken back: from the toast, after the toast
   is gone, and out of the trash. And what stands in the library when Aven is closed or killed meanwhile. */
import { stoodStill } from './app.mjs';
import { holds, tellHolds, waitedSince, watchHolds } from './holds.mjs';
import { start, until } from './placesKit.mjs';

const kit = await start();
const { check, wait, sql, one, side, menuRow, says, toast, chosen, live, tagged, inBook } = kit;
const page = () => kit.page;
const rows = () => page().locator('.list-row');
/** Everything about a note that is not its words. */
const state = () => ({
  notes: sql('SELECT id, notebookId, pinnedAt, trashedAt FROM notes ORDER BY id').map((n) => JSON.stringify(n)),
  tags: sql('SELECT noteId, tag FROM note_tags ORDER BY noteId, tag').map((n) => JSON.stringify(n)),
  names: sql('SELECT path FROM tags ORDER BY path').map((t) => t.path),
});
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const first = async () => {
  await rows().first().waitFor();
  await wait(200);
  return rows().first();
};
const all = async () => {
  await (await first()).focus();
  await page().keyboard.press('Control+a');
  return until(async () => (await chosen()).endsWith(' chosen'));
};
const bar = (label) => page().locator(`.several [aria-label="${label}"]`);
const noToast = () =>
  page()
    .locator('.toast [aria-label="Close"]')
    .click({ timeout: 1000 })
    .catch(() => undefined);
const openTrash = async () => {
  await page().locator('.side-row', { hasText: 'Settings' }).click();
  await page().locator('.set-groups .side-row', { hasText: 'Library and trash' }).click();
  await page().locator('.set-scroll button', { hasText: 'Open trash' }).click();
  await first();
};
const binned = () => one('SELECT count(*) AS n FROM notes WHERE trashedAt IS NOT NULL').n;

// Notes of many notebooks, some pinned, and some in the trash from before.
await side('Notes').click();
await rows().nth(3).click({ button: 'right' });
await menuRow('Pin').click();
await says('Pinned');
await rows().nth(6).click();
await rows()
  .nth(8)
  .click({ modifiers: ['Shift'] });
await bar('Move to trash').click();
await says('3 notes moved to trash');
await noToast();
const begin = state();
const before = binned();
const number = live();
const words = number.toLocaleString('en-IN');

// ---- four things done to all, then taken back one after the other, with no toast ---------------------
await side('Notes').click();
await all();
await bar('Move to').click();
await page().keyboard.type('Ethics');
await page().keyboard.press('Enter');
check('all notes of the list move', await until(() => inBook('Ethics') === number), String(inBook('Ethics')));
await noToast();
await all();
await bar('Add tag').click();
await page().keyboard.type('revise');
await page().keyboard.press('Enter');
check('all get a tag that some had', await until(() => tagged('revise') === number), String(tagged('revise')));
await noToast();
await page().keyboard.press('Escape');
await side('revise').click({ button: 'right' });
await page().locator('.layer [role="menuitem"]', { hasText: 'Delete tag' }).click();
await until(() => tagged('revise') === 0);
await noToast();
await side('Notes').click();
await all();
await page().keyboard.press('Delete');
check('all go to the trash', await until(() => live() === 0), String(live()));
await says(`${words} notes moved to trash`);
await noToast();
check('the toast is gone', (await toast()) === '');
await side('Notes').focus();
await page().keyboard.press('Control+z');
check('Ctrl+Z in the sidebar brings all of them back', await until(() => live() === number), String(live()));
check('and says what it took back', await says(`Taken back: ${words} notes moved to trash`), await toast());
check('those that were in the trash before stay there', binned() === before, String(binned()));
await page().locator('.side-foot [aria-label="Sidebar options"]').click();
check(
  'the menu of the sidebar has Undo, and says of what',
  (await page().locator('.layer .menu-hint').first().textContent()) ===
    '#revise deleted and taken off ' + `${words} notes`,
  await page().locator('.layer .menu-hint').first().textContent(),
);
await page().locator('.layer [role="menuitem"]', { hasText: 'Undo' }).click();
await until(() => tagged('revise') === number);
await (await first()).focus();
await page().keyboard.press('Control+z');
await until(() => tagged('revise') !== number);
await page().keyboard.press('Control+z');
check('after all are taken back, everything is as it was, to the last tag', await until(() => same(state(), begin)));

// ---- out of the trash ------------------------------------------------------------------------------
await side('Notes').click();
await all();
await page().keyboard.press('Delete');
await until(() => live() === 0);
await kit.again(); // with it goes every Undo
await openTrash();
const old = begin.notes.map((n) => JSON.parse(n)).filter((n) => n.trashedAt !== null);
const lowest = one('SELECT max(trashedAt) AS at FROM notes').at;
check(
  'in the trash, what went last stands on top, together',
  same(
    [...new Set(await rows().evaluateAll((els) => els.map((el) => el.dataset.note)))].filter((id) =>
      old.some((n) => n.id === id),
    ),
    [],
  ) && lowest > Math.max(...old.map((n) => n.trashedAt)),
);
const lying = state();
await all();
await bar('Restore').click();
check('all of the trash comes back at once', await until(() => binned() === 0), String(binned()));
check(
  'each into its own notebook, with its tags and its pin',
  same(
    state().notes.map((n) => ({ ...JSON.parse(n), trashedAt: null })),
    begin.notes.map((n) => ({ ...JSON.parse(n), trashedAt: null })),
  ) && same(state().tags, begin.tags),
);
await noToast();
await side('Notes').focus();
await page().keyboard.press('Control+z');
check('Undo puts them back as they lay, each with its time', await until(() => same(state(), lying)));
await openTrash();
await (await first()).click();
await page().keyboard.press('Shift+End');
await until(async () => (await rows().count()) === number + before);
await wait(300);
for (let i = 0; i < before; i += 1) await page().keyboard.press('Shift+ArrowUp');
check('those that went together can be chosen together', (await chosen()) === `${words} chosen`, await chosen());
await bar('Restore').click();
check('and come back without the older ones', await until(() => same(state(), begin)), `${live()} ${binned()}`);

// ---- a choice that comes too late --------------------------------------------------------------------
await side('Notes').click();
await (await first()).focus();
await page().evaluate(() => {
  const at = document.activeElement;
  at.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true, cancelable: true }));
  [...document.querySelectorAll('.side-row')].find((el) => el.textContent.startsWith('Polity')).click();
});
await wait(800);
check('Ctrl+A and at once another place: nothing is chosen there', (await chosen()) === '', await chosen());

// ---- closed and killed in the middle -----------------------------------------------------------------
const wholeOr = (now, a, b) => same(now, a) || b(now);
let whole = true;
let cut = 0;
/* On GitHub's Windows this press was not answered within 5 s now and then, right after Aven had been killed. All 500
   notes come back in one step that waits until it lies on the disk, and the disk there stands still for seconds. It has
   5 s, as every press has, and besides only the time for which the disk held it; what held it is told. */
let slowest = 0;
const restore = async () => {
  await watchHolds(kit.app);
  const from = Date.now();
  await bar('Restore').click({ timeout: 60_000 });
  const took = Date.now() - from;
  const waited = Math.max(stoodStill(from, from + took), await waitedSince(kit.app, from));
  slowest = Math.max(slowest, took - waited);
  if (took < 2000) return;
  process.stdout.write(
    `     "Restore" was answered after ${took} ms, ${Math.round(waited)} of them waiting for the disk\n`,
  );
  tellHolds(await holds(kit.app, 3));
};
for (const ms of [0, 2, 5, 9, 14, 20, 40]) {
  await side('Notes').click();
  await all();
  await page().keyboard.press('Delete', { noWaitAfter: true });
  await wait(ms);
  if (ms === 5 || ms === 20) await kit.again();
  else await kit.killed();
  const now = state();
  const gone = live() === 0;
  if (!gone) cut += 1;
  whole &&= wholeOr(now, begin, () => gone && same(now.tags, begin.tags));
  if (gone) {
    await openTrash();
    await (await first()).click();
    await page().keyboard.press('Shift+End');
    await until(async () => (await rows().count()) === number + before);
    await wait(300);
    for (let i = 0; i < before; i += 1) await page().keyboard.press('Shift+ArrowUp');
    await restore();
    await until(() => live() === number);
  }
  whole &&= same(state(), begin);
}
check(`closed or killed at any moment, all went or none (none: ${cut} of 7), and all come back`, whole);
check('each time “Restore” answered within 5 s, but for the disk', slowest <= 5000, `${Math.round(slowest)} ms`);

await kit.end();
