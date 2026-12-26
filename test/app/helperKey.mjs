/* npm run test:app: where the key of the helper goes, and where it does not. It lies locked in `secrets.json` and
   nowhere else: not in the library, a safety copy, the Drive folder, `library-copy.db`, the window or anything Aven
   prints. A computer that cannot lock keeps none. The key of the old Aven is read out of its folder without any
   copy of it, and the folder stays as it was to the byte. Every key here is made at run time. */
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import electronPath from 'electron';
import { tsImport } from 'tsx/esm/api';
import { CANNOT_LOCK } from '../../src/shared/ai.ts';
import { madeKey, p, settle, startHelper, t, until } from './helperKit.mjs';
import { switchOn } from './driveKit.mjs';

const kit = await startHelper({ lock: false });
const { ai, check, wait, root, profile, key } = kit;
let { page } = kit;

const filesIn = (folder) =>
  readdirSync(folder, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? filesIn(path.join(folder, e.name)) : [path.join(folder, e.name)],
  );
/** The files that hold this value, as it is, in two bytes a letter, or in base64. */
const holders = (value, folders) => {
  const shapes = [
    Buffer.from(value),
    Buffer.from(value, 'utf16le'),
    Buffer.from(Buffer.from(value).toString('base64')),
  ];
  return folders.flatMap(filesIn).filter((file) => {
    let bytes;
    try {
      bytes = readFileSync(file);
    } catch {
      return false; // held by the app for itself: a lock file
    }
    return shapes.some((s) => bytes.includes(s));
  });
};
const secrets = () => path.join(profile, 'secrets.json');
const again = async () => {
  await kit.again();
  ({ page } = kit);
};
const note = await kit.note('A note', [p(t('Parliament amends by Article 368.'))]);

// ---- a computer that cannot lock keeps no key -------------------------------------------------------
if (process.platform === 'linux') {
  await kit.settings();
  check(
    'Linux without a key ring: Settings says so',
    await until(async () => (await kit.body().innerText()).includes(CANNOT_LOCK)),
  );
  check('and offers no field for a key', (await page.getByLabel('Key', { exact: true }).count()) === 0);
  const answer = await page.evaluate((key) => window.aven.ask('ai.keep', [key]), key);
  check('a key handed over all the same is not kept', answer === 'cannot' && !existsSync(secrets()), answer);
  check('nor is it anywhere on the disk', !holders(key, [root]).length, holders(key, [root]).join());
  await page.keyboard.press('Escape');
  process.env.AVEN_TEST_LOCK = '1'; // from here on a lock stands in, as Windows' own does there
  await again();
}

// ---- kept, used, and found nowhere else ---------------------------------------------------------------
await kit.ready();
check(
  'the key is kept',
  existsSync(secrets()) && Object.keys(JSON.parse(readFileSync(secrets(), 'utf8'))).join() === 'gemini',
);
// On Windows nothing stands in for the computer's lock: what was written is Windows' own, which the tests' lock
// cannot open.
if (process.platform === 'win32') {
  const { testLocker } = await tsImport('../../src/main/secrets.ts', import.meta.url);
  const held = Buffer.from(JSON.parse(readFileSync(secrets(), 'utf8')).gemini, 'base64');
  const opened = await Promise.resolve()
    .then(() => testLocker().open(held))
    .then(() => true, () => false); // prettier-ignore
  check('the key is locked by Windows itself', !opened && held.length > key.length);
}
await kit.open('A note');
await settle(kit, 'Article 368.');
await kit.choose('Article 368');
await kit.askWords();
ai.answer = () => ({ pieces: ['It gives the power.'] });
await kit.button('Explain').click();
await kit.answered();
await kit.button('Insert below').click();
await kit.saved();
check('the server was given the key', ai.asked().at(-1).headers['x-goog-api-key'] === key);
// An error too, which is written to the log.
ai.answer = () => ({ status: 403 });
await kit.choose('Parliament');
await kit.askWords();
await kit.button('Explain').click();
await kit.answered();
await kit.shut();
await page.evaluate(() => window.aven.ask('library.copyNow', []));
await kit.app.close();
const drive = path.join(root, 'drive');
mkdirSync(drive);
switchOn(profile, drive, 'library', 'now');
await again();
await wait(1500);
const copy = filesIn(drive);
check(
  'the Drive copy holds the notes and the copy of the whole library',
  copy.some((f) => f.endsWith('library-copy.db')) && copy.some((f) => f.endsWith('.md')),
  String(copy.length),
);
check(
  'there is a safety copy',
  filesIn(path.join(profile, 'Library', 'backups')).some((f) => f.endsWith('.db')),
);
const found = holders(key, [root]);
check(
  'the key is in no file of Aven, no copy and no export',
  !found.length,
  found.map((f) => path.relative(root, f)).join(),
);
check('nor in anything Aven printed', !kit.printed.join('').includes(key));
check('nor in the window', !(await page.content()).includes(key));
// Another start still opens it.
await kit.settings();
ai.answer = () => ({ pieces: ['Yes.'] });
await page.getByRole('button', { name: 'Try it' }).click();
await until(async () => (await kit.body().innerText()).includes('It works.'));
check('after a new start the kept key still opens', ai.asked().at(-1).headers['x-goog-api-key'] === key);
await page.getByRole('button', { name: 'Forget' }).click();
check(
  'forgotten, it is gone from secrets.json',
  await until(() => readFileSync(secrets(), 'utf8') === '{}'),
  readFileSync(secrets(), 'utf8').slice(0, 40),
);
await page.keyboard.press('Escape');

// ---- the key of the old Aven ------------------------------------------------------------------------
const oldFolder = path.join(root, 'old');
const oldKey = madeKey();
/** Written by the old Aven's own Electron where the checks have one (33). Then twice more with much written each
    time, so that what the first start wrote is sorted into a table, as in the files of an app used for long. */
const oldApp = process.env.AVEN_OLD_ELECTRON || electronPath;
const maker = (what) => [...(process.platform === 'linux' ? ['--no-sandbox'] : []), 'reference/make-old-profile.cjs', oldFolder, what]; // prettier-ignore
const write = (what) =>
  spawnSync(oldApp, [...maker(what), path.join(root, 'records.json')], {
    encoding: 'utf8',
    env: { ...process.env, AVEN_OLD_KEY: oldKey },
  }).status;
if (['0', 'again', 'again'].some((what) => write(what) !== 0)) throw new Error('No stand-in for the old Aven');
const storage = path.join(oldFolder, 'Local Storage', 'leveldb');
/** Each file of it that holds what was written, with its size: said, so that a failure can be understood. */
const sizes = () =>
  readdirSync(storage)
    .filter((f) => /\.(ldb|log)$/.test(f))
    .map((f) => `${f} ${statSync(path.join(storage, f)).size}`)
    .join(', ');
process.stdout.write(`     its Local Storage: ${sizes()}\n`);
/** Every file and folder of the old folder: its name, its times (written, changed in any way, made), its rights and
    its bytes. A file that a running program lets nobody read says so in place of its bytes. */
const print = () => {
  const bytes = (f) => {
    try {
      return createHash('sha256').update(readFileSync(f)).digest('hex');
    } catch (e) {
      return e.code;
    }
  };
  const all = readdirSync(oldFolder, { recursive: true, withFileTypes: true });
  return ['', ...all.map((e) => path.relative(oldFolder, path.join(e.parentPath, e.name)))]
    .sort()
    .map((name) => {
      const f = path.join(oldFolder, name);
      const s = statSync(f, { throwIfNoEntry: false });
      if (!s) return `${name} gone`;
      return `${name} ${s.mtimeMs} ${s.ctimeMs} ${s.birthtimeMs} ${s.mode} ${s.size} ${s.isFile() ? bytes(f) : 'folder'}`;
    })
    .join('\n');
};
const parted = (a, b) => {
  const was = new Set(a.split('\n'));
  return b.split('\n').filter((line) => !was.has(line)).join(' | '); // prettier-ignore
};
const before = print();
const { newestValue, storageKey } = await tsImport('../../src/main/old/leveldb.ts', import.meta.url);
const tables = readdirSync(storage)
  .filter((f) => f.endsWith('.ldb'))
  .map((name) => ({ name, bytes: readFileSync(path.join(storage, name)) }));
check(
  'the stand-in holds its key in a table, where it is read too',
  Boolean(newestValue(tables, storageKey('app://aven', 'aven_gemini_config'))),
  sizes(),
);
process.env.AVEN_OLD = oldFolder;
await again();
// The old notes are offered at this start; not now.
await page.locator('.dialog.bring').waitFor({ timeout: 30_000 });
await page.keyboard.press('Escape');
await page.locator('.dialog.bring').waitFor({ state: 'detached' });
await kit.settings();
await page.getByRole('button', { name: 'Use the key of the old Aven' }).click();
check(
  'it is taken',
  await until(async () => (await kit.body().innerText()).includes('The key of the old Aven is kept here now.'), 30_000),
);
check(
  'with the model chosen there only where none is chosen here',
  (await kit.body().innerText()).includes('Chosen: test-fast'),
);
check(
  'the old folder is the same to the byte, its times and its folders too',
  print() === before,
  parted(before, print()),
);
const work = path.join(profile, 'OldWork');
const copies = () => (existsSync(work) ? readdirSync(work).filter((f) => f.startsWith('key-')) : []);
check('no copy of it was made', !copies().length, copies().join());
const after = holders(oldKey, [profile, drive]);
check('the old key is nowhere in Aven but locked', !after.length, after.map((f) => path.relative(root, f)).join());
check(
  'nor printed, nor in the window',
  !kit.printed.join('').includes(oldKey) && !(await page.content()).includes(oldKey),
);
await page.getByRole('button', { name: 'Try it' }).click();
await until(async () => (await kit.body().innerText()).includes('It works.'));
check('and it is the one that is sent', ai.asked().at(-1).headers['x-goog-api-key'] === oldKey);
await page.keyboard.press('Escape');

// ---- the same while the old Aven runs -----------------------------------------------------------------
const { held } = await tsImport('../../src/main/old/held.ts', import.meta.url);
const { readOldKey } = await tsImport('../../src/main/old/key.ts', import.meta.url);
const running = spawn(oldApp, maker('hold'), { stdio: ['ignore', 'pipe', 'inherit'] });
await new Promise((done) => {
  running.stdout.on('data', (d) => String(d).includes('held') && done());
});
// It writes for itself at its start. What is compared begins once it has come to rest.
let resting = '';
await until(async () => {
  const now = print();
  if (now === resting) return true;
  resting = now;
  await wait(1500);
  return false;
}, 30_000);
const locks = ['lockfile', path.join('Local Storage', 'leveldb', 'LOCK'), path.join('IndexedDB', 'app_aven_0.indexeddb.leveldb', 'LOCK')]; // prettier-ignore
if (process.platform === 'win32')
  for (const lock of locks) check(`its ${lock} is seen to be held`, await held(path.join(oldFolder, lock)));
const direct = await readOldKey(oldFolder).then((k) => (k?.key === oldKey ? 'read' : 'another'), (e) => e.why); // prettier-ignore
await kit.settings();
await page.getByRole('button', { name: 'Change' }).click();
await page.getByRole('button', { name: 'Use the key of the old Aven' }).click();
// Only Windows can tell that it runs. Elsewhere the key is read beside it.
const told =
  process.platform === 'win32' ? 'The old Aven is open. Close it' : 'The key of the old Aven is kept here now.';
check(
  'while the old Aven runs: Windows says to close it, elsewhere it is read all the same',
  (await until(async () => (await kit.body().innerText()).includes(told), 15_000)) &&
    direct === (process.platform === 'win32' ? 'open' : 'read'),
  direct,
);
check('and nothing in its folder is touched', print() === resting, parted(resting, print()));
check('it runs on', running.exitCode === null);
const over = new Promise((done) => {
  running.on('exit', done);
});
running.kill();
await over;
await page.keyboard.press('Escape');
// While Aven runs, Windows lets some of its files be read by nobody else: all of them are looked at once it is closed.
await kit.app.close();
const closed = [...holders(oldKey, [profile, drive]), ...holders(key, [profile, drive])];
check(
  'closed, Aven has neither key anywhere on the disk as it is',
  !closed.length,
  closed.map((f) => path.relative(root, f)).join(),
);
await again();
check('the note is still there', Boolean(kit.stored(note)));
await kit.end();
