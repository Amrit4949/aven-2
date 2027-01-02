/* Every screen, menu and dialog of docs/screens.md, each with how one comes to it from a note. `controls.mjs` walks
   them: `root` is where its controls stand, `open` brings it up, `narrow: false` one that 683 px cannot show. */
import { until } from './app.mjs';

const settingsGroup = (name) => ({
  name: `settings-${name.split(' ')[0].toLowerCase()}`,
  root: '.dialog.settings',
  open: async ({ page }) => {
    await page.keyboard.press('Control+,');
    await page.locator('.set-groups .side-row', { hasText: name }).click();
    await page.waitForTimeout(400);
  },
});
const layer = (name, open) => ({ name, root: '.layer', open });
/* A bar that floats beside what is chosen, or a list that follows what is typed: Tab sets the line further in there.
   What it does has its keys elsewhere (keys.mjs, writing.mjs), so its Tab walk is not asked for. */
const elsewhere = (screen) => ({ ...screen, elsewhere: true });
const options = (row) => async (kit) => {
  await kit.page.locator('.note-top [aria-label="Note options"]').click();
  if (row) await kit.page.locator('.layer [role^="menuitem"]', { hasText: row }).first().click();
};
const sideMenu = (label) => async (kit) => {
  await kit.wide();
  await kit.page.locator(`.sidebar [aria-label="${label}"]`).click();
};
const inNote = async (kit, title) => {
  const { page } = kit;
  await page.keyboard.press('Control+k');
  await page.locator('.palette input').fill(title);
  await page.locator('.palette-row', { hasText: title }).first().click();
  // The walk types into titles too: the note then stands under a longer name.
  if (!(await until(async () => (await page.locator('.note-title').inputValue()).startsWith(title))))
    throw new Error('the note did not open');
  await page.keyboard.press('Escape');
};
const chooseWords = async ({ page }) => {
  // At the start of the line: its middle may hold something that is not words.
  await page
    .locator('.note p')
    .first()
    .click({ position: { x: 4, y: 8 } });
  await page.keyboard.press('Home');
  await page.keyboard.press('Shift+End');
  await page.locator('.select-bar').waitFor();
};
const insert = async (kit, row) => {
  await kit.page.getByRole('button', { name: 'Insert', exact: true }).click();
  if (row) await kit.page.locator('.layer [role="menuitem"]', { hasText: row }).first().click();
};

/** The note with a contents list (made in controls.mjs), with the list chosen. */
async function contents(k) {
  await inNote(k, 'A list of contents');
  await k.page.evaluate(() => {
    const { editor } = document.querySelector('.note');
    editor.view.focus();
    editor.commands.setNodeSelection(0);
  });
}
const contentsMenu = (row) => async (k) => {
  await contents(k);
  await k.page.locator('.note .contents-more').click();
  if (row) await k.page.locator('.layer [role^="menuitem"]', { hasText: row }).click();
};

/** The note with a web address (made in controls.mjs), with the caret in the address. */
async function webLink(k) {
  await inNote(k, 'A made-up address');
  await k.page.evaluate(() => {
    const { editor } = document.querySelector('.note');
    editor.view.focus();
    editor.commands.setTextSelection(4);
  });
}
export const SCREENS = [
  { name: 'home', root: '.home', open: (k) => k.go('Home') },
  { name: 'sidebar', root: '.title-bar, .sidebar', open: (k) => k.wide() },
  layer('sidebar-options', sideMenu('Sidebar options')),
  layer('section-menu', sideMenu('Options for Tags')),
  layer('pinned-menu', sideMenu('Options for The Preamble')),
  layer('notebook-menu', sideMenu('Options for Polity')),
  layer('space-menu', sideMenu('Options for Prelims')),
  layer('tag-menu', sideMenu('Options for revise')),
  { name: 'customize', root: '.dialog.customize', open: async (k) => { await k.go('Home'); await k.page.locator('.home-custom').click(); } }, // prettier-ignore
  { name: 'tasks', root: '.tasks-page', open: (k) => k.go('Tasks') },
  layer('task-menu', async (k) => { await k.go('Tasks'); await k.page.locator('[aria-label="Options for this task"]').first().click(); }), // prettier-ignore
  layer('day-menu', async (k) => { await k.go('Tasks'); await k.page.locator('.tasks-page [aria-label="Day"]').first().click(); }), // prettier-ignore
  { name: 'list-head', root: '.note-list', open: (k) => k.list() },
  { name: 'list-filter', root: '.note-list', open: async (k) => { await k.list(); await k.page.getByRole('button', { name: 'Filter' }).click(); } }, // prettier-ignore
  layer('list-sort', async (k) => { await k.list(); await k.page.getByRole('button', { name: 'Sort', exact: true }).click(); }), // prettier-ignore
  layer('row-menu', async (k) => { await k.list(); await k.page.locator('.list-row').nth(1).click({ button: 'right' }); }), // prettier-ignore
  { name: 'several', root: '.note-list', open: async (k) => { await k.list(); await k.page.locator('.list-row').nth(1).click({ modifiers: ['Control'] }); await k.page.locator('.list-row').nth(2).click({ modifiers: ['Control'] }); } }, // prettier-ignore
  { name: 'note', root: '.note-view', open: (k) => k.note() },
  { name: 'note-foot-tag', root: '.layer', open: async (k) => { await k.note(); await k.page.getByRole('button', { name: 'Add tag' }).click(); } }, // prettier-ignore
  layer('move-note', async (k) => {
    await k.note();
    await k.page.locator('.note-top .crumb').click();
  }),
  layer('note-options', async (k) => {
    await k.note();
    await options()(k);
  }),
  layer('appearance', async (k) => { await k.note(); await options()(k); await k.page.getByRole('radio', { name: 'Appearance' }).click(); }), // prettier-ignore
  layer('insert', async (k) => {
    await k.note();
    await insert(k);
  }),
  layer('kind-of-text', async (k) => { await k.note(); await k.page.locator('.note p').first().click(); await k.page.locator('.toolbar .tool-text').click(); }), // prettier-ignore
  layer('highlight-colours', async (k) => { await k.note(); await k.page.locator('.toolbar [aria-label="Highlight colours"]').click(); }), // prettier-ignore
  layer('more-tools', async (k) => { await k.note(); await k.page.locator('.toolbar [aria-label="More tools"]').click(); }), // prettier-ignore
  {
    elsewhere: true,
    name: 'selection-bar',
    root: '.select-bar',
    open: async (k) => {
      await k.note();
      await chooseWords(k);
    },
  },
  elsewhere(layer('selection-more', async (k) => { await k.note(); await chooseWords(k); await k.page.locator('.select-bar [aria-label="More for these words"]').click(); })), // prettier-ignore
  layer('link-box', async (k) => { await k.note(); await chooseWords(k); await k.page.locator('.select-bar [aria-label="Link"]').click(); }), // prettier-ignore
  layer('comment-box', async (k) => { await k.note(); await chooseWords(k); await k.page.locator('.select-bar [aria-label="Comment"]').click(); }), // prettier-ignore
  {
    name: 'comments',
    root: '.dialog',
    open: async (k) => {
      await k.note();
      await options('Comments')(k);
    },
  },
  {
    name: 'outline',
    root: '.dialog, .outline',
    open: async (k) => {
      await k.note();
      await options('Outline')(k);
    },
  },
  {
    name: 'history',
    root: '.dialog',
    open: async (k) => {
      await k.note();
      await options('History')(k);
    },
  },
  { name: 'find', root: '.find-bar', open: async (k) => { await k.note(); await k.page.locator('.note p').first().click(); await k.page.keyboard.press('Control+h'); await k.page.locator('.find-bar input').first().fill('the'); } }, // prettier-ignore
  elsewhere(layer('link-picker', async (k) => { await k.note(); await k.page.locator('.note p').first().click(); await k.page.keyboard.press('End'); await k.page.keyboard.type(' [['); await k.page.locator('.link-menu').waitFor(); })), // prettier-ignore
  { name: 'pen', root: '.pen-bar', open: async (k) => { await k.note(); await k.page.locator('.toolbar').getByRole('button', { name: 'Draw', exact: true }).click(); await k.page.locator('.pen-bar').waitFor(); } }, // prettier-ignore
  { elsewhere: true, name: 'drawing-bar', root: '.draw-bar, .drawing-bar, [aria-label="Chosen drawing"]', open: async (k) => { await inNote(k, 'A map of rivers'); const box = await k.page.locator('.note .drawing').first().boundingBox(); await k.page.mouse.click(box.x + box.width * 0.9, box.y + box.height * 0.8); await k.page.locator('[aria-label="Chosen drawing"]').waitFor(); } }, // prettier-ignore
  { elsewhere: true, name: 'picture-bar', root: '.picture-bar', open: async (k) => { await inNote(k, 'Rainfall and the budget'); await k.page.locator('.note .pic img').click(); await k.page.locator('.picture-bar').waitFor(); } }, // prettier-ignore
  { name: 'picture-large', root: '.big-picture', open: async (k) => { await inNote(k, 'Rainfall and the budget'); await k.page.locator('.note .pic img').dblclick(); await k.page.locator('.big-picture').waitFor(); } }, // prettier-ignore
  { name: 'web-pictures', root: '.note-view', open: (k) => inNote(k, 'Rainfall and the budget') },
  layer('table-row-menu', async (k) => { await k.note(); await k.page.locator('.note td').first().click(); await k.page.keyboard.press('Shift+F10'); await k.page.locator('.layer [role="menuitem"]', { hasText: 'Row of the table' }).click(); }), // prettier-ignore
  layer('cell-colour-menu', async (k) => { await k.note(); await k.page.locator('.note td').first().click(); await k.page.keyboard.press('Shift+F10'); await k.page.locator('.layer [role="menuitem"]', { hasText: 'Cell colour' }).click(); }), // prettier-ignore
  layer('table-column-menu', async (k) => { await k.note(); await k.page.locator('.note td').first().click(); await k.page.keyboard.press('Shift+F10'); await k.page.locator('.layer [role="menuitem"]', { hasText: 'Column of the table' }).click(); }), // prettier-ignore
  layer('wide-table-menu', async (k) => { await inNote(k, 'A wide table'); await k.page.locator('.note td').first().click(); await k.page.keyboard.press('Shift+F10'); await k.page.locator('.layer [role="menuitem"]', { hasText: 'Column of the table' }).click(); }), // prettier-ignore
  { name: 'video', root: '.note .video', open: async (k) => { await inNote(k, 'A class to watch'); await k.page.locator('.note .video-trouble:visible').waitFor(); }, close: (k) => k.page.evaluate(() => document.fullscreenElement && document.exitFullscreen()) }, // prettier-ignore
  layer('video-menu', async (k) => { await inNote(k, 'A class to watch'); await k.page.waitForTimeout(500); await k.page.locator('.note .video').first().click({ button: 'right', position: { x: 60, y: 40 } }); }), // prettier-ignore
  layer('heading-menu', async (k) => { await k.note(); await k.page.locator('.note :is(h1,h2,h3)').first().click({ button: 'right' }); }), // prettier-ignore
  { elsewhere: true, name: 'heading-link', root: '.heading-link', open: async (k) => { await k.note(); const h = k.page.locator('.note :is(h1,h2,h3)').first(); await h.scrollIntoViewIfNeeded(); await h.hover(); await k.page.locator('.heading-link').waitFor(); } }, // prettier-ignore
  { elsewhere: true, name: 'contents', root: '.note .contents', open: contents },
  layer('contents-menu', contentsMenu()),
  layer('contents-colours', contentsMenu('Ground colour')),
  layer('contents-letters', contentsMenu('Letter colour')),
  layer('contents-keys', async (k) => { await contents(k); await k.page.keyboard.press('Shift+F10'); }), // prettier-ignore
  layer('words-menu', async (k) => { await k.note(); await k.page.locator('.note p').first().click({ button: 'right' }); }), // prettier-ignore
  layer('web-link-menu', async (k) => { await webLink(k); await k.page.locator('.note a').first().click({ button: 'right' }); }), // prettier-ignore
  layer('web-link-box', async (k) => { await webLink(k); await k.page.keyboard.press('Control+Shift+L'); await k.page.locator('.link-box').waitFor(); }), // prettier-ignore
  {
    name: 'trash',
    root: '.note-list, .note-view',
    open: async (k) => {
      await k.trash();
    },
  },
  { name: 'copies', root: '.dialog', open: async (k) => { await k.page.keyboard.press('Control+,'); await k.page.locator('.set-groups .side-row', { hasText: 'Library and trash' }).click(); await k.page.getByRole('button', { name: 'See copies' }).click(); await k.page.waitForTimeout(400); } }, // prettier-ignore
  {
    name: 'search',
    root: '.palette',
    open: async (k) => {
      await k.page.keyboard.press('Control+k');
    },
  },
  { name: 'search-typed', root: '.palette', open: async (k) => { await k.page.keyboard.press('Control+k'); await k.page.locator('.palette input').fill('the'); await k.page.waitForTimeout(300); } }, // prettier-ignore
  settingsGroup('Appearance'),
  settingsGroup('Writing'),
  settingsGroup('Library and trash'),
  settingsGroup('Drive copy'),
  settingsGroup('AI helper'),
  settingsGroup('AI apps'),
  settingsGroup('Import and export'),
  settingsGroup('Shortcuts'),
  settingsGroup('About'),
  { name: 'print', root: '.dialog', open: async (k) => { await k.note(); await k.page.keyboard.press('Control+p'); await k.page.locator('.dialog .print-bar, .dialog').first().waitFor(); await k.page.waitForTimeout(700); } }, // prettier-ignore
  { name: 'web-page', root: '.web-box, .dialog', open: async (k) => { await k.page.keyboard.press('Control+k'); await k.page.locator('.palette input').fill('web'); await k.page.locator('.palette-row', { hasText: 'Bring in a web page' }).click(); } }, // prettier-ignore
  { name: 'files-in', root: '.dialog.bring', open: async (k) => { await settingsGroup('Import and export').open(k); await k.page.getByRole('button', { name: 'Bring in a folder' }).click(); await k.page.locator('.dialog.bring').getByRole('button', { name: 'Bring in', exact: true }).waitFor({ timeout: 30_000 }); } }, // prettier-ignore
  { name: 'old-notes', root: '.dialog.bring', open: async (k) => { await settingsGroup('Import and export').open(k); await k.page.getByRole('button', { name: /^Bring in( again)?$/ }).click(); await k.page.locator('.dialog.bring .dialog-foot .btn').first().waitFor({ timeout: 60_000 }); await k.page.waitForTimeout(500); } }, // prettier-ignore
  { name: 'helper', root: '.helper-box', open: async (k) => { await k.note(); await chooseWords(k); await k.page.getByRole('button', { name: 'Ask about these words' }).click(); await k.page.locator('.helper-box').waitFor(); } }, // prettier-ignore
  { name: 'recording', root: '.voice-strip', open: async (k) => { await inNote(k, 'Essay openings that work'); await k.page.locator('.note > *').last().click(); if (!(await k.page.locator('.voice-strip').count())) await insert(k, 'Recording'); await k.page.locator('.voice-strip').waitFor(); }, close: async (k) => { const stop = k.page.locator('.voice-strip').getByRole('button', { name: 'Stop' }); if (await stop.count()) await stop.click(); await k.page.locator('.voice-strip').waitFor({ state: 'detached', timeout: 15_000 }); } }, // prettier-ignore
  { name: 'player', root: '.note .rec', open: (k) => inNote(k, 'A recorded class') },
  layer('player-menu', async (k) => { await inNote(k, 'A recorded class'); await k.page.locator('.note .rec-more').click(); }), // prettier-ignore
];
