/* What the two tests of places and lists share: a made-up old library, brought into a new one, so the notes
   have old times, pen marks and pictures of the old page; and the check that none of them was changed. */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import electronPath from 'electron';
import { clean, scratch, startApp, until } from './app.mjs';
import { ask } from './library.mjs';

export { until };

export async function start() {
  const root = scratch();
  const oldFolder = path.join(root, 'old');
  const profile = path.join(root, 'new');
  const made = spawnSync(
    electronPath,
    [
      ...(process.platform === 'linux' ? ['--no-sandbox'] : []),
      'reference/make-old-profile.cjs',
      oldFolder,
      '500',
      path.join(root, 'records.json'),
    ],
    { encoding: 'utf8' },
  );
  if (made.status !== 0) throw new Error(`No stand-in: ${made.stdout}${made.stderr}`);
  process.env.AVEN_OLD = oldFolder;

  // As the app was given it: on Windows a path asked back from the database may be written another way.
  const kit = { profile };
  let bad = 0;
  kit.check = (name, ok, more = '') => {
    if (!ok) bad += 1;
    process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
  };
  const open = async () => {
    Object.assign(kit, await startApp(profile));
    kit.pid = await kit.app.evaluate(() => process.pid);
  };
  await open();
  /** Closes Aven and starts it again on the same library. */
  kit.again = async () => {
    await kit.app.close();
    await open();
  };
  /** The same, but the program is killed, as when the power goes. `kit.pid` is Aven itself: on Windows
      `app.process()` is only the shell that started it. */
  kit.killed = async () => {
    process.kill(kit.pid, 'SIGKILL');
    const runs = () => {
      try {
        process.kill(kit.pid, 0);
        return true;
      } catch {
        return false;
      }
    };
    kit.check('Aven is really gone', await until(() => !runs()));
    await new Promise((done) => {
      setTimeout(done, 1500); // its helpers go a moment later
    });
    await open();
  };

  // ---- the old notes come in ----
  const dialog = kit.page.locator('.dialog.bring');
  await dialog.getByRole('button', { name: 'Bring them in' }).click({ timeout: 30_000 });
  await dialog.locator('.bring-good').waitFor({ timeout: 90_000 });
  await dialog.getByRole('button', { name: 'Start writing' }).click();

  const wait = (ms = 150) => kit.page.waitForTimeout(ms);
  const sql = (query, ...values) => ask(profile, query, ...values);
  const one = (query, ...values) => sql(query, ...values)[0];
  const exact = (text) => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\#/]/g, '\\$&')}$`);
  const page = () => kit.page;

  /** What moving, ordering, tagging, renaming and hiding must never change. */
  const kept = () => ({
    notes: new Map(
      sql('SELECT id, title, doc, rev, createdAt, updatedAt FROM notes').map((n) => [n.id, JSON.stringify(n)]),
    ),
    versions: sql('SELECT noteId, at, title, hex(doc) AS doc, why FROM versions ORDER BY noteId, at').map((v) =>
      JSON.stringify(v),
    ),
    legacy: sql('SELECT * FROM legacy ORDER BY kind, oldId').map((r) => JSON.stringify(r)),
  });
  const before = kept();

  const side = (name) =>
    page()
      .locator('.side-row', { has: page().locator('.side-label', { hasText: exact(name) }) })
      .first();
  const rows = () => page().locator('.list-row');
  const row = (title) =>
    page()
      .locator('.list-row', { has: page().locator('.list-title', { hasText: exact(title) }) })
      .first();
  const menuRow = (label) =>
    page()
      .locator('.layer [role^="menuitem"]', { hasText: exact(label) })
      .first();
  const toast = () =>
    page()
      .locator('.toast span')
      .textContent({ timeout: 500 })
      .catch(() => '');
  const inBook = (name) =>
    one(
      'SELECT count(*) AS n FROM notes n JOIN notebooks b ON b.id = n.notebookId WHERE b.name = ? AND n.trashedAt IS NULL',
      name,
    ).n;

  Object.assign(kit, {
    wait,
    sql,
    one,
    side,
    rows,
    row,
    menuRow,
    toast,
    inBook,
    came: before.notes.size,
    says: (text) => until(async () => (await toast()) === text),
    undo: () => page().locator('.toast-act').click(),
    head: () => page().locator('.list-head h1').textContent(),
    count: () => page().locator('.list-count').textContent(),
    titleShown: () =>
      page()
        .locator('.note-title')
        .inputValue({ timeout: 200 })
        .catch(() => ''),
    chosen: () =>
      page()
        .locator('.several-count')
        .textContent({ timeout: 200 })
        .catch(() => ''),
    focused: () =>
      page().evaluate(
        () => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '',
      ),
    live: () => one('SELECT count(*) AS n FROM notes WHERE trashedAt IS NULL').n,
    bookOf: (title) =>
      one(
        'SELECT b.name FROM notes n JOIN notebooks b ON b.id = n.notebookId WHERE n.title = ? AND n.trashedAt IS NULL ORDER BY n.createdAt',
        title,
      )?.name,
    tagged: (tag) =>
      one(
        'SELECT count(*) AS n FROM note_tags x JOIN notes n ON n.id = x.noteId WHERE tag = ? AND n.trashedAt IS NULL',
        tag,
      ).n,
    drag: (from, to, position) => from.dragTo(to, position ? { targetPosition: position } : {}),
  });

  /** Holds every note, version and old record against what came. `written` are the ids of the notes the
      test typed into, `mine` those of notes the test made itself. Then closes Aven and ends the test. */
  kit.end = async (written = [], mine = []) => {
    const now = kept();
    const changed = [...before.notes].filter(([id, was]) => now.notes.get(id) !== was).map(([id]) => id);
    kit.check(
      `of ${before.notes.size} old notes, only what was written in has other words, a time or a revision`,
      changed.join() === written.join(),
      changed.join(),
    );
    const made = now.versions.filter((v) => !before.versions.includes(v));
    kit.check(
      'every old version is as it was',
      before.versions.every((v) => now.versions.includes(v)) &&
        made.every((v) => [...written, ...mine].some((id) => v.includes(id))),
      made.join().slice(0, 200),
    );
    kit.check('every old record is as it came', now.legacy.join('\n') === before.legacy.join('\n'));
    kit.check(
      'no note was removed',
      [...before.notes.keys()].every((id) => now.notes.has(id)),
    );
    kit.check('no error in the window', kit.trouble.length === 0, kit.trouble.join(' | ').slice(0, 600));
    await kit.app.close();
    clean(root);
    process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
    process.exit(bad ? 1 : 0);
  };
  return kit;
}
