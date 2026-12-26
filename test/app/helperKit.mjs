/* What the tests of the helper share: Aven on a scratch folder, the small server on this computer that stands for
   Google, a key made up at each run, and what is pressed in the box. No test speaks with Google. */
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { startAi } from '../fixtures/aiServer.mjs';
import { clean, scratch, startApp, until } from './app.mjs';
import { ask } from './library.mjs';

export { until };

/** Nothing in this project may look like a real key: this one is new at each run. */
export const madeKey = () => `made-up-${randomBytes(20).toString('hex')}`;

/** `lock`: a computer that can lock a key. Linux here has no key ring, so a test lock stands in; on Windows the
    computer's own is used. */
export async function startHelper({ lock = true, env = {}, args = [] } = {}) {
  const ai = await startAi();
  const root = scratch();
  const profile = path.join(root, 'aven');
  Object.assign(process.env, { AVEN_AI_URL: ai.url, ...env });
  if (lock && process.platform !== 'win32') process.env.AVEN_TEST_LOCK = '1';
  else delete process.env.AVEN_TEST_LOCK;
  const kit = { ai, root, profile, key: madeKey() };
  let bad = 0;
  kit.check = (name, ok, more = '') => {
    if (!ok) bad += 1;
    process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
  };
  /** Everything the app printed, so that the key can be looked for in it. */
  kit.printed = [];
  const open = async () => {
    Object.assign(kit, await startApp(profile, { args }));
    const child = kit.app.process();
    for (const stream of [child.stdout, child.stderr]) stream?.on('data', (d) => kit.printed.push(String(d)));
    kit.page.on('console', (m) => kit.printed.push(m.text()));
  };
  await open();
  kit.again = async () => {
    await kit.app.close();
    await open();
  };

  const page = () => kit.page;
  const wait = (ms = 150) => page().waitForTimeout(ms);
  const sql = (query, ...values) => ask(profile, query, ...values);
  const one = (query, ...values) => sql(query, ...values)[0];
  const saved = async () => {
    await wait(700);
    await until(async () => (await page().locator('.save-state').textContent()) === 'All changes saved');
  };
  const stored = (id) => one('SELECT title, doc, rev, updatedAt FROM notes WHERE id = ?', id);
  const box = () => page().locator('.helper-box');
  const button = (name) => box().getByRole('button', { name, exact: true });

  Object.assign(kit, {
    wait,
    sql,
    one,
    saved,
    stored,
    box,
    button,
    note: (title, content) =>
      page().evaluate((note) => window.aven.call('createNote', [note]).then((n) => n.id), {
        title,
        doc: { type: 'doc', content },
      }),
    doc: (id) => JSON.parse(stored(id).doc).content,
    /** A note as it is written: words, time and every older text. */
    kept: (id) => JSON.stringify([stored(id), sql('SELECT at, why FROM versions WHERE noteId = ? ORDER BY at', id)]),
    open: async (title) => {
      await page().keyboard.press('Control+k');
      await page().locator('.palette input').fill(title);
      await page().locator('.palette-row', { hasText: title }).first().click();
      await until(async () => (await page().locator('.note-title').inputValue()) === title);
      await wait(400);
      await page().keyboard.press('Escape');
    },
    /** Chooses these words of the open note, as a drag over them does. */
    choose: async (words) => {
      await page().locator('.note-scroll .note').focus();
      const found = await page().evaluate((words) => {
        const walk = document.createTreeWalker(document.querySelector('.note-scroll .note'), NodeFilter.SHOW_TEXT);
        for (let node = walk.nextNode(); node; node = walk.nextNode()) {
          const at = node.data.indexOf(words);
          if (at < 0) continue;
          getSelection().setBaseAndExtent(node, at, node, at + words.length);
          return true;
        }
        return false;
      }, words);
      if (!found) throw new Error(`"${words}" is not on the page`);
      await wait(200);
    },
    /** Puts the caret at the end of these words. */
    caret: async (words) => {
      await kit.choose(words);
      await page().keyboard.press('ArrowRight');
      await wait(100);
    },
    askWords: () => page().getByRole('button', { name: 'Ask about these words' }).click(),
    line: () => box().locator('.helper-sent').textContent(),
    /** Waits until an answer has come whole, or ended in a trouble. */
    answered: () => button('Again').waitFor({ timeout: 15_000 }),
    said: () =>
      box()
        .locator('.helper-note')
        .allTextContents()
        .then((all) => all.join(' ')),
    shut: async () => {
      await box().getByRole('button', { name: 'Close', exact: true }).last().click();
      await box().waitFor({ state: 'detached' });
    },
    settings: async (group = 'AI helper') => {
      await page().keyboard.press('Control+,');
      await page().locator('.set-groups .side-row', { hasText: group }).click();
    },
    body: () => page().locator('.set-body'),
    /** Puts the key in, chooses the model and says that Google's line was read, as the owner does. */
    ready: async ({ model = 'Test Fast', read = true } = {}) => {
      await kit.settings();
      await page().getByLabel('Key', { exact: true }).fill(kit.key);
      await page().getByRole('button', { name: 'Keep key' }).click();
      await page().getByText('The key is kept.').waitFor();
      await page().getByRole('button', { name: 'Get the list from Google' }).click();
      await page().locator('.layer [role^="menuitem"]', { hasText: model }).click();
      await wait(200);
      if (read) await page().getByRole('button', { name: 'I have read this' }).click();
      await wait(200);
      await page().keyboard.press('Escape');
    },
    end: async () => {
      kit.check('no error in the window', kit.trouble.length === 0, kit.trouble.join(' | ').slice(0, 600));
      await kit.app.close();
      await ai.close();
      clean(root);
      process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
      process.exit(bad ? 1 : 0);
    },
  });
  return kit;
}

/** Writes a space after these words and takes it back: the note then stands as the editor writes it, and can be
    held against itself to the letter. */
export async function settle(kit, words) {
  await kit.caret(words);
  await kit.page.keyboard.type(' ');
  await kit.saved();
  await kit.page.keyboard.press('Control+z');
  await kit.saved();
}
export const t = (text, ...marks) => ({ type: 'text', text, ...(marks.length ? { marks } : {}) });
export const p = (...content) => ({ type: 'paragraph', ...(content.length ? { content } : {}) });
export const hidden = (line, ...content) => ({
  type: 'details',
  content: [
    { type: 'detailsSummary', content: [t(line)] },
    { type: 'detailsContent', content },
  ],
});
export const bullets = (...items) => ({
  type: 'bulletList',
  content: items.map((i) => ({ type: 'listItem', content: [p(...(typeof i === 'string' ? [t(i)] : i))] })),
});
