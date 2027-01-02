/* What the owner will really get, on the Windows machine of the checks: installs Aven 2 beside a made-up old
   Aven, brings its notes in, keeps a note with it over a restart and over a second install, and removes it again. After each step
   the old Aven must be exactly as it was, and after the last one the library must still be there.
   Then the door for AI apps is tried on it, as Claude's app would use it, and after removing it the extension left
   behind.
   It uses the true folders of Windows, because that is what it has to prove. So it never runs on a person's
   computer, and it stops if any of those folders is there already. */
import { execFileSync, fork, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { startApp, until } from './app.mjs';
import { connectApp } from './doorKit.mjs';
import { doorRun } from './doorRun.mjs';
import { ask } from './library.mjs';
import { powershell, screenTo } from './screen.mjs';
import { notFound, slide, SLIDES } from './slideKit.mjs';
import { listenToWindow, windowSaid } from './windowSays.mjs';

const stop = (why) => {
  process.stdout.write(`BAD  ${why}\n`);
  process.exit(1);
};
if (process.platform !== 'win32' || !process.env.GITHUB_ACTIONS)
  stop('This installs and removes Aven for real: only on the Windows machine of the checks.');

const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const setup = path.resolve('installer', `Aven-Setup-${version}.exe`);
// The same Aven shown as "Aven" (`AVEN_NAME=Aven node scripts/installer.cjs`), to try the change of name over it.
const renamed = path.resolve('installer', 'renamed', `Aven-Setup-${version}.exe`);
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

// The old Aven, made up.
const make = (dir, files) => {
  for (const [name, words] of Object.entries(files)) {
    const file = path.join(dir, name);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, words);
  }
};
// Its library is a whole one with made-up notes, written by Chromium, so that the installed app can bring it in.
const { oldFolder, records } = await import('./standIn.mjs');
cpSync(oldFolder, oldData, { recursive: true, preserveTimestamps: true });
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

const install = (file = setup) => {
  const run = spawnSync(file, ['/S'], { timeout: 180_000 });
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
  // The way in for tests is there only with AVEN_PROFILE, which the installed app is started without.
  const hook = await app.evaluate(() => typeof globalThis.avenAgent);
  check('the installed app has no hook for tests', hook === 'undefined', hook);
  await does(page, app);
  check('no error in the window', trouble.length === 0, trouble.join(' | '));
  const closed = app.waitForEvent('close');
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  await closed;
};
/** The newest picture of the library, once it has been read; undefined until then. */
const readPicture = () => {
  const db = new DatabaseSync(path.join(home, 'Library', 'library.db'), { readOnly: true });
  const file = db
    .prepare(
      `SELECT f.readAt, u.noteId FROM files f JOIN note_files u ON u.fileId = f.id JOIN notes n ON n.id = u.noteId
     WHERE n.title = 'A slide' AND f.readAt > 0`,
    )
    .get();
  db.close();
  return file;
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

// What Windows knows of each kind of file Aven can bring in: the installer must not touch any of it.
const KINDS = '.md .markdown .txt .text .html .htm .enex .png .jpg .jpeg .gif .webp .bmp .svg .pdf .webm .mp3 .m4a .wav .ogg .opus .aac'.split(' '); // prettier-ignore
const reg = (...args) => {
  const run = spawnSync('reg', ['query', ...args], { encoding: 'utf8' });
  return run.status === 0 ? run.stdout : '(none)';
};
const kindKeys = () =>
  KINDS.map((k) =>
    [
      k,
      reg(`HKCU\\Software\\Classes\\${k}`, '/s'),
      reg(`HKLM\\Software\\Classes\\${k}`, '/ve'),
      reg(`HKCR\\${k}`, '/ve'),
      reg(`HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\FileExts\\${k}\\UserChoice`),
    ].join('\n'),
  );
const opens = 'HKCU\\Software\\Classes\\Applications\\Aven 2.exe';
const kindsBefore = kindKeys();
const sameKinds = (when) => {
  const changed = kindKeys().filter((k, i) => k !== kindsBefore[i]);
  check(`${when}: what opens each kind of file is as it was`, !changed.length, changed.join(' | '));
};

mkdirSync('look', { recursive: true });
install();
const written = reg(opens, '/s');
process.stdout.write(`     what the installer wrote under ${opens}:\n${written.replace(/^/gm, '     ')}\n`);
check(
  'Aven stands in “Open with” for its kinds, with its own command',
  written.includes(`"${program}" "%1"`) && KINDS.every((k) => new RegExp(`^\\s+\\${k}\\s+REG_SZ`, 'm').test(written)),
  written,
);
sameKinds('installed');
// The PDF reader of the tests is under a licence that Aven is not: nothing of it may be handed to anyone. Its name
// stands in its program and in its wasm, so all that is Aven's own is read through.
const ofAven = path.join(place, 'resources');
const partsOf = readdirSync(ofAven, { recursive: true }).map(String).filter((n) => statSync(path.join(ofAven, n)).isFile()); // prettier-ignore
const holding = partsOf.filter((n) => /mupdf/i.test(n) || /mupdf/i.test(readFileSync(path.join(ofAven, n), 'latin1')));
check(`none of the ${partsOf.length} files of the installed app holds the PDF reader of the tests`, partsOf.length > 0 && !holding.length, holding.join()); // prettier-ignore
// Any other program would come without its licence (scripts/licences.mjs knows the packages, not the builder's helpers).
const exes = readdirSync(place, { recursive: true })
  .map(String)
  .filter((n) => /\.exe$/i.test(n))
  .sort();
check('no program lies there but Aven and its remover', exes.join() === 'Aven 2.exe,Uninstall Aven 2.exe', exes.join());
// The packer of the extension file is for building only: neither its files nor what it is made of.
const packer = partsOf.filter((n) => /@anthropic-ai|mcpb[\\/]/i.test(n) || /anthropic-ai\/mcpb|galactus|node-forge/i.test(readFileSync(path.join(ofAven, n), 'latin1'))); // prettier-ignore
check('nor anything of the packer of extension files', !packer.length, packer.join());
check('the server AI apps run and the extension file lie beside the app', ['ai/Aven.mcpb', 'ai/server/index.cjs'].every((n) => existsSync(path.join(ofAven, n))), partsOf.filter((n) => n.startsWith('ai')).join()); // prettier-ignore
oldIsAsItWas('installed');
check('the installer has the mark of Aven', hasMark(setup, 'installer'));
check('the program has the mark of Aven', hasMark(program, 'program'));
check(
  'and the standard program has not',
  !hasMark(path.resolve('node_modules/electron/dist/electron.exe'), 'standard'),
);

await session(async (page, app) => {
  // It finds the old library in the true folder by itself.
  const dialog = page.locator('.dialog.bring');
  await dialog.getByRole('button', { name: 'Bring them in' }).waitFor({ timeout: 60_000 });
  await page.screenshot({ path: path.resolve('look', 'bring-found.png') });
  await dialog.getByRole('button', { name: 'Bring them in' }).click();
  await dialog.locator('.bring-good').waitFor({ timeout: 120_000 });
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.resolve('look', 'bring-report.png') });
  const all = records.notes.length - 1; // one is empty
  const told = await dialog.innerText();
  check(
    'the installed app brings the old notes in, every word checked',
    told.includes(`${all} of ${all} notes, every word checked`) && told.includes('The old Aven is as it was.'),
    told,
  );
  await dialog.getByRole('button', { name: 'Start writing' }).click();
  await page.keyboard.press('Control+n');
  await page.locator('.note-view .note').waitFor();
  await page.keyboard.insertText(words);
  await page.waitForTimeout(1000);
  const wrong = screenTo(path.resolve('look', 'screen-installed.png'));
  process.stdout.write(wrong ? `     no picture of the screen: ${wrong}\n` : '     took the screen: installed\n');

  // The reader of words in pictures, from the installed app: a made-up slide is pasted and found by its words.
  await page.keyboard.press('Control+n');
  await page.locator('.note-view .note').waitFor();
  await page.waitForTimeout(400);
  await page.locator('.note-title').fill('A slide');
  const png = await slide(app, SLIDES.both);
  await app.evaluate(async ({ clipboard, ClipboardItem }, data) => {
    const blob = new Blob([Buffer.from(data, 'base64')], { type: 'image/png' });
    await clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  }, png.toString('base64'));
  await page.locator('.note > *').last().click();
  await page.keyboard.press('Control+v');
  const read = await until(() => Boolean(readPicture()), 120_000);
  check('the installed app reads a pasted slide', read);
  // Numbers of words only: what was read is never printed.
  const missed = read ? await notFound(page, SLIDES.both.words, readPicture().noteId) : ['all'];
  check('and finds it by each word on it, English and Hindi', !missed.length, `not found: ${missed}`);
});
check("the note is in the library file, in the owner's folder", saved());
oldIsAsItWas('started');

// As Windows opens a file with Aven: the installed program with the file on its command line.
const handed = path.join(process.env.RUNNER_TEMP ?? process.env.TEMP, 'Handed to Aven.md');
writeFileSync(handed, 'A made-up note about the tapir.\n');
{
  const { app, page, trouble } = await startApp(null, { program, args: [handed] });
  const dialog = page.locator('.dialog.bring');
  const offered = await dialog
    .getByRole('button', { name: 'Bring in', exact: true })
    .waitFor({ timeout: 60_000 })
    .then(
      () => dialog.innerText(),
      () => '',
    );
  check('the installed app takes a file it is given', offered.includes('Handed to Aven.md'), offered);
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  check('no error in the window', trouble.length === 0, trouble.join(' | '));
  await app.close();
}
await session(seen);
check('the note is there after a new start', saved());

install();
await session(seen);
check('the note is there after installing over the first', saved());
oldIsAsItWas('installed again');

// The name "Aven": the program, its folders and the library stay; what is shown changes, and nothing is doubled.
/** Each of Aven's shortcuts on the desktop and in the Start menu: its place, name and what it starts. */
const shortcuts = () => {
  const run = powershell(
    `$shell = New-Object -ComObject WScript.Shell
    foreach ($place in 'Desktop', 'Programs') {
      Get-ChildItem -LiteralPath ([Environment]::GetFolderPath($place)) -Filter 'Aven*.lnk' |
        ForEach-Object { "$place|$($_.BaseName)|$($shell.CreateShortcut($_.FullName).TargetPath)" }
    }`,
  );
  if (run.status !== 0) stop(`the shortcuts cannot be read: ${run.stderr}`);
  return run.stdout.trim().split(/\r?\n/).filter(Boolean);
};
/** The names under which Windows lists Aven among the installed programs. */
const listed = () =>
  powershell(
    `Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*' |
      Where-Object { $_.DisplayName -like 'Aven*' } | ForEach-Object { $_.DisplayName }`,
  )
    .stdout.trim()
    .split(/\r?\n/)
    .filter(Boolean);
const shown = (name) => `Desktop|${name}|${program}\nPrograms|${name}|${program}`;
check('one shortcut on the desktop and one in the Start menu, “Aven 2”', shortcuts().join('\n') === shown('Aven 2'), shortcuts().join(' | ')); // prettier-ignore
const libraryBefore = look(path.join(home, 'Library'));
install(renamed);
check('the name changes without a second icon: one shortcut in each place, “Aven”', shortcuts().join('\n') === shown('Aven'), shortcuts().join(' | ')); // prettier-ignore
check('and one entry among the installed programs', listed().join() === `Aven ${version}`, listed().join());
check('and “Open with” says Aven', reg(opens, '/v', 'FriendlyAppName').trim().endsWith('Aven'), reg(opens, '/v', 'FriendlyAppName')); // prettier-ignore
check('nothing of the library was touched by it', look(path.join(home, 'Library')).join() === libraryBefore.join());
await session(async (page, app) => {
  const name = await app.evaluate(({ app: a }) => a.getName());
  check('the renamed Aven is shown as Aven, with the same library', name === 'Aven', name);
  await seen(page);
});
sameKinds('renamed');
oldIsAsItWas('renamed');

// The door for AI apps, on the installed Aven: the server finds it by the folder it uses for the owner.
const own = mkdtempSync(path.join(process.env.RUNNER_TEMP ?? process.env.TEMP, 'aven-door-'));
let extension;
// The disk is watched from outside meanwhile, to tell what Aven waits for from what the machine does.
process.env.AVEN_DISK_LOG = path.join(own, 'disk.txt');
const disk = fork('test/app/plainDisk.mjs');
{
  const open = await startApp(null, { program });
  const kit = { ...open, profile: home, check, sql: (query, ...values) => ask(home, query, ...values), wait: (ms) => open.page.waitForTimeout(ms) }; // prettier-ignore
  // Who may read what lets apps in: the person, Windows itself and the administrators, and nobody else.
  await open.page.evaluate(() => window.aven.ask('agent.turn', ['online', true]));
  for (const name of ['ai-online.json', 'ai-apps.json']) {
    const file = path.join(home, name);
    const said = (await until(() => existsSync(file))) ? execFileSync('icacls', [file], { encoding: 'utf8' }).replace(file, '') : ''; // prettier-ignore
    const who = [...said.matchAll(/^\s*(.+?):\(/gm)].map((m) => m[1].trim());
    const mine = `\\${process.env.USERNAME}`.toLowerCase();
    check(`${name} is for the person, Windows and the administrators only`, who.length > 0 && who.every((w) => ['nt authority\\system', 'builtin\\administrators'].includes(w.toLowerCase()) || w.toLowerCase().endsWith(mine)), who.join(', ')); // prettier-ignore
  }
  await open.page.evaluate(() => window.aven.ask('agent.turn', ['online', false]));
  extension = await doorRun({ kit, startAgain: () => startApp(null, { program }), image: path.basename(program), env: {}, own }); // prettier-ignore
  check('no error in the window', open.trouble.length === 0, open.trouble.join(' | '));
}
await new Promise((done) => {
  disk.once('exit', done);
  disk.send('end');
});
oldIsAsItWas('used by an AI app');

// The online door on the installed Aven, with a stand-in for Tailscale: "Start with Windows" stands in Windows, and
// Aven runs on with its window closed, so that removing it below is removing it while it is online.
const RUN = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run';
const startsWith = () => reg(RUN, '/v', 'Aven 2');
const net = mkdtempSync(path.join(process.env.RUNNER_TEMP ?? process.env.TEMP, 'aven-online-'));
const fake = path.join(net, 'tailscale.json');
writeFileSync(fake, '{}');
process.env.AVEN_TAILSCALE = path.resolve('test/fixtures/fakeTailscale.mjs');
process.env.FAKE_TAILSCALE = fake;
{
  const { app, page } = await startApp(net, { program });
  const ask_ = (name, ...args) => page.evaluate(([n, a]) => window.aven.ask(n, a), [name, args]);
  await ask_('agent.turn', 'online', true);
  await ask_('agent.go', true);
  check('the installed Aven goes online through Tailscale’s command', await until(async () => (await ask_('agent.state')).web.status === 'online', 30_000)); // prettier-ignore
  check('“Start with Windows” is not set by itself', startsWith() === '(none)', startsWith());
  await ask_('agent.startWithWindows', true);
  check('chosen, Windows starts it hidden', await until(() => startsWith().includes('--hidden'), 10_000), startsWith());
  // Once, on GitHub, the window was seen again after this close and nothing said why: now it is listened to.
  await listenToWindow(app);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close());
  const stayed = await until(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isVisible() === false), 10_000); // prettier-ignore
  check('closed, it stays on', stayed, stayed ? '' : await windowSaid(app));
}
delete process.env.AVEN_TAILSCALE;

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
check('and its shortcuts', !shortcuts().length, shortcuts().join(' | '));
check('“Start with Windows” is gone with it', startsWith() === '(none)', startsWith());
check('and its entry in “Open with” with it', reg(opens) === '(none)', reg(opens, '/s'));
// The extension stays in Claude's app, and says that Aven cannot be found.
{
  const left = await connectApp({ args: extension.args });
  const answer = await left.call('list_tags');
  check('the extension left behind says Aven cannot be found', !answer.ok && /cannot be found/.test(answer.said), answer.said); // prettier-ignore
  await left.close();
}
sameKinds('removed');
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
