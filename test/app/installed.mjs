/* What the owner will really get, on the Windows machine of the checks: installs Aven 2 beside a made-up old
   Aven, keeps a note with it over a restart and over a second install, and removes it again. After each step
   the old Aven must be exactly as it was, and after the last one the library must still be there.
   It uses the true folders of Windows, because that is what it has to prove. So it never runs on a person's
   computer, and it stops if any of those folders is there already. */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { startApp } from './app.mjs';
import { powershell, screenTo } from './screen.mjs';

const stop = (why) => {
  process.stdout.write(`BAD  ${why}\n`);
  process.exit(1);
};
if (process.platform !== 'win32' || !process.env.GITHUB_ACTIONS)
  stop('This installs and removes Aven for real: only on the Windows machine of the checks.');

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const setup = path.resolve('installer', `Aven-Setup-${version}.exe`);
const programs = path.join(process.env.LOCALAPPDATA, 'Programs');
const place = path.join(programs, 'aven-library');
const program = path.join(place, 'Aven 2.exe');
const remover = path.join(place, 'Uninstall Aven 2.exe');
const home = path.join(process.env.APPDATA, 'Aven 2');
const oldData = path.join(process.env.APPDATA, 'Aven');
const oldProgram = path.join(programs, 'Aven');
for (const dir of [place, home, oldData, oldProgram]) if (existsSync(dir)) stop(`there already: ${dir}`);

let bad = 0;
const check = (name, ok, more = '') => {
  if (!ok) bad += 1;
  process.stdout.write(`${ok ? 'ok  ' : 'BAD '} ${name}${ok ? '' : `  ${more}`}\n`);
};

// The old Aven, made up: the folders of docs/old-aven.md, with a few files that only look like it.
const make = (dir, files) => {
  for (const [name, words] of Object.entries(files)) {
    const file = path.join(dir, name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, words);
  }
};
make(oldData, {
  'IndexedDB/app_aven_0.indexeddb.leveldb/CURRENT': 'MANIFEST-000001\n',
  'IndexedDB/app_aven_0.indexeddb.leveldb/MANIFEST-000001': 'made up',
  'IndexedDB/app_aven_0.indexeddb.leveldb/000003.log': 'a made-up old note: भारत का संविधान '.repeat(4000),
  'IndexedDB/app_aven_0.indexeddb.leveldb/LOCK': '',
  'IndexedDB/app_aven_0.indexeddb.blob/1/00/1': Buffer.alloc(100_000, 7),
  'Local Storage/leveldb/000003.log': 'aven.theme paper',
  Preferences: '{}',
});
make(oldProgram, {
  'Aven.exe': 'a made-up program',
  'Uninstall Aven.exe': 'a made-up remover',
  'resources/app.asar': 'made up',
});

/** Everything in a folder: names, times and what is inside. */
const look = (dir) =>
  readdirSync(dir, { recursive: true })
    .concat('.')
    .sort()
    .map((name) => {
      const file = path.join(dir, name);
      const s = statSync(file);
      const inside = s.isFile() ? createHash('sha256').update(readFileSync(file)).digest('hex') : 'folder';
      return `${name} ${s.mtimeMs} ${inside}`;
    });
const old = [oldData, oldProgram].map((dir) => [dir, look(dir)]);
const oldIsAsItWas = (when) => {
  for (const [dir, before] of old) {
    const now = existsSync(dir) ? look(dir) : [];
    const other = [...before.filter((x) => !now.includes(x)), ...now.filter((x) => !before.includes(x))];
    check(`${when}: the old Aven is as it was, ${before.length} things in ${dir}`, !other.length, other.join(' | '));
  }
};

const install = () => {
  const run = spawnSync(setup, ['/S'], { timeout: 180_000 });
  check('the installer runs to its end', run.status === 0, String(run.error ?? run.status));
  check('the program is where it should be', existsSync(program), program);
};
const words = 'Kept by the installed app: भारत का संविधान';
const saved = () => {
  const file = path.join(home, 'Library', 'library.db');
  if (!existsSync(file)) return false;
  const db = new DatabaseSync(file, { readOnly: true });
  const all = db.prepare('SELECT text FROM notes').all();
  db.close();
  return all.some((n) => n.text.includes(words));
};
/** Starts the installed app on the owner's folder, runs `does`, and closes its window the way a person does. */
const session = async (does) => {
  const { app, page, trouble } = await startApp(null, { program });
  await does(page);
  check('no error in the window', trouble.length === 0, trouble.join(' | '));
  const closed = app.waitForEvent('close');
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  await closed;
};
const seen = async (page) => {
  await page.locator('.side-label', { hasText: /^Notes$/ }).click();
  await page.locator('.list-row', { hasText: 'Kept by the installed app' }).first().click();
  await page.locator('.note', { hasText: words }).waitFor();
};

/** Whether Windows shows Aven's mark for a program: white above, and red between the feet of the A. */
const hasMark = (file, name) => {
  const run = powershell(
    `$icon = [System.Drawing.Icon]::ExtractAssociatedIcon($env:AVEN_FILE).ToBitmap()
    $icon.Save($env:AVEN_SHOT)
    foreach ($y in 0.13, 0.62) {
      $c = $icon.GetPixel([int]($icon.Width / 2), [int]($icon.Height * $y))
      "$($c.A) $($c.R) $($c.G) $($c.B)"
    }`,
    { AVEN_FILE: file, AVEN_SHOT: path.resolve('look', `icon-${name}.png`) },
  );
  if (run.status !== 0) stop(`the icon of ${file} cannot be read: ${run.error ?? run.stderr}`);
  const [top, foot] = run.stdout
    .trim()
    .split(/\r?\n/)
    .map((line) => line.split(' ').map(Number));
  process.stdout.write(`     the icon of ${name}: ${top.join(' ')} above, ${foot.join(' ')} below\n`);
  return top.every((x) => x > 230) && foot[0] > 230 && foot[1] > 190 && foot[2] < 100 && foot[3] < 100;
};

mkdirSync('look', { recursive: true });
install();
oldIsAsItWas('installed');
check('the installer has the mark of Aven', hasMark(setup, 'installer'));
check('the program has the mark of Aven', hasMark(program, 'program'));
check(
  'and the standard program has not',
  !hasMark(path.resolve('node_modules/electron/dist/electron.exe'), 'standard'),
);

await session(async (page) => {
  await page.keyboard.press('Control+n');
  await page.locator('.note-view .note').waitFor();
  await page.keyboard.insertText(words);
  await page.waitForTimeout(1000);
  const wrong = screenTo(path.resolve('look', 'screen-installed.png'));
  process.stdout.write(wrong ? `     no picture of the screen: ${wrong}\n` : '     took the screen: installed\n');
});
check("the note is in the library file, in the owner's folder", saved());
oldIsAsItWas('started');
await session(seen);
check('the note is there after a new start', saved());

install();
await session(seen);
check('the note is there after installing over the first', saved());
oldIsAsItWas('installed again');

// As Windows does it. The remover works on from a copy of itself, so its end is seen by the program being gone.
const library = path.join(home, 'Library');
const before = look(library);
const removing = spawnSync(remover, ['/currentuser', '/S'], { timeout: 180_000 });
check('the remover starts', removing.status === 0, String(removing.error ?? removing.status));
for (let i = 0; i < 120 && (existsSync(program) || existsSync(remover)); i += 1)
  await new Promise((r) => {
    setTimeout(r, 500);
  });
check('the program is gone after removing it', !existsSync(program) && !existsSync(remover));
await new Promise((r) => {
  setTimeout(r, 2000); // so that anything it still did would be seen
});
const after = existsSync(library) ? look(library) : [];
check(
  `the library is still there, all ${before.length} things in it`,
  before.join() === after.join(),
  after.join(' | '),
);
check('and the note is in it', saved());
oldIsAsItWas('removed');

process.stdout.write(bad ? `${bad} BAD\n` : 'all good\n');
process.exit(bad ? 1 : 0);
