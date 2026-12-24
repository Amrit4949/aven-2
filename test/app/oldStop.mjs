/* npm run test:app: bringing in old notes when it is stopped, cut off by the power, put off, met by an old
   Aven that is open, and from the copy in Drive. */
import { spawn } from 'node:child_process';
import { cpSync, existsSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { until } from './app.mjs';
import {
  ask,
  before,
  check,
  content,
  differs,
  end,
  maker,
  oldElectron,
  oldFolder,
  open,
  print,
  root,
} from './standIn.mjs';

let app;
let page;
let dialog;
let button;
let settings;
let comes;
const start = async (profile) => {
  ({ app, page, dialog, button, settings, comes } = await open(profile));
};
const shut = () => app.close();

// ---- stopped, and cut off, half-way --------------------------------------------------------------
const two = path.join(root, 'two');
await start(two);
await comes(button('Bring them in'), 30_000);
await button('Bring them in').click();
const share = async () => Number(await dialog().locator('.bring-bar').getAttribute('aria-valuenow'));
await until(async () => (await share()) >= 15, 20_000);
await button('Stop').click();
await comes(button('Go on'), 20_000);
const half = ask(two, 'SELECT count(*) AS n FROM notes')[0].n;
check(
  'it can be stopped half-way',
  half > 0 && half < 300 && JSON.parse(ask(two, "SELECT value FROM settings WHERE key = 'broughtIn'")[0].value).stopped,
  String(half),
);
await button('Go on').click();
await comes(button('Bring them in'), 30_000);
await button('Bring them in').click();
await until(async () => (await share()) >= 60, 20_000);
// The power goes. On Windows `app.process()` is only the shell that started Aven, so Aven is asked for its own number.
const pid = await app.evaluate(() => process.pid);
process.kill(pid, 'SIGKILL');
const runs = () => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
check('Aven is really gone', await until(() => !runs()));
await new Promise((done) => {
  setTimeout(done, 1500); // its helpers go a moment later
});
const cutOff = ask(two, 'SELECT count(*) AS n FROM notes')[0].n;
check('it can be cut off', cutOff >= half && cutOff < 308, String(cutOff));
await start(two);
await comes(button('Bring them in'), 30_000);
await button('Bring them in').click();
await comes(dialog().locator('.bring-good'), 60_000);
const resumed = content(two);
await shut();
// The same in one go, to compare with.
const one = path.join(root, 'one');
await start(one);
await comes(button('Bring them in'), 30_000);
await button('Bring them in').click();
await comes(dialog().locator('.bring-good'), 60_000);
check(
  'offered again, it goes on where it was, and ends the same as in one go',
  resumed.join('\n') === content(one).join('\n'),
  differs(content(one), resumed),
);
await shut();

// ---- the window is closed in the middle ----------------------------------------------------------
const five = path.join(root, 'five');
await start(five);
await comes(button('Bring them in'), 30_000);
await button('Bring them in').click();
await until(async () => (await share()) >= 20, 20_000);
const gone = app.waitForEvent('close', { timeout: 10_000 }).then(
  () => true,
  () => false,
);
await app.evaluate(({ BrowserWindow }) =>
  BrowserWindow.getAllWindows()
    .find((w) => w.isVisible())
    .close(),
);
check('closing the window in the middle ends Aven, the hidden reader too', await gone);
const left = new DatabaseSync(path.join(five, 'Library', 'library.db'));
check(
  'and leaves a whole library behind',
  left.prepare('PRAGMA quick_check').get().quick_check === 'ok' &&
    left.prepare("SELECT count(*) AS n FROM legacy WHERE kind = 'note' AND newId IS NOT NULL").get().n ===
      left.prepare('SELECT count(*) AS n FROM notes').get().n,
);
left.close();

// ---- not now, with the keyboard alone ------------------------------------------------------------
const three = path.join(root, 'three');
await start(three);
await comes(button('Bring them in'), 30_000);
check(
  'the button that goes on has the focus',
  await until(() => page.evaluate(() => document.activeElement?.textContent === 'Bring them in')),
);
await page.keyboard.press('Escape');
check(
  'Escape means not now',
  (await dialog().count()) === 0 && ask(three, 'SELECT count(*) AS n FROM notes')[0].n === 0,
);
await page.waitForTimeout(600);
await shut();
await start(three);
await page.waitForTimeout(800);
check('and it is not asked at every start', (await dialog().count()) === 0);
await settings();
check(
  'the other two sources are greyed while the old library is here',
  (await page.getByRole('button', { name: 'Choose folder' }).isDisabled()) &&
    (await page.getByRole('button', { name: 'Choose file' }).isDisabled()),
);

// ---- the old Aven is open ------------------------------------------------------------------------
check(
  'the old folder is the same to the last byte',
  print(oldFolder).join('\n') === before.join('\n'),
  differs(before, print(oldFolder)),
);
if (process.platform === 'win32') {
  // Only Windows can tell that a file is held. It writes into the folder, so it stands at the end.
  const held = spawn(oldElectron, maker('hold'), { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((done) => {
    held.stdout.on('data', (d) => String(d).includes('held') && done());
  });
  await page.getByRole('button', { name: 'Bring in', exact: true }).click();
  await comes(dialog().getByText('Close the old Aven'), 10_000);
  check(
    'while the old Aven is open it says so, and reads nothing',
    !existsSync(path.join(three, 'OldWork')) || !readdirSync(path.join(three, 'OldWork')).length,
  );
  held.kill();
  await new Promise((done) => {
    held.on('exit', done);
  });
  await page.waitForTimeout(500);
  await button('Try again').click();
  await comes(button('Bring them in'), 30_000);
  check('and once it is closed it goes on', true);
}
await shut();

// ---- an old library that is damaged ---------------------------------------------------------------
const broken = path.join(root, 'broken');
cpSync(oldFolder, broken, { recursive: true });
const database = path.join(broken, 'IndexedDB', 'app_aven_0.indexeddb.leveldb');
for (const name of readdirSync(database))
  if (name !== 'LOCK') writeFileSync(path.join(database, name), 'rubbish '.repeat(50));
const damaged = print(broken);
process.env.AVEN_OLD = broken;
const six = path.join(root, 'six');
await start(six);
await comes(dialog().getByText('could not be read'), 30_000);
await button('Not now').click();
await page.waitForTimeout(600);
await shut();
check(
  'an old library that cannot be read is said to be so, and is left as it is',
  print(broken).join() === damaged.join(),
);
await start(six);
await page.waitForTimeout(800);
check('and does not stand in the way at the next start', (await dialog().count()) === 0);
await shut();

// ---- a folder of the Drive copy, when there is no old library ------------------------------------
process.env.AVEN_OLD = path.join(root, 'nothing');
const four = path.join(root, 'four');
await start(four);
await page.waitForTimeout(500);
check('without an old library nothing is offered', (await dialog().count()) === 0);
const drive = path.join(root, 'Aven Notes');
cpSync('test/fixtures/drive', drive, { recursive: true });
await app.evaluate(({ dialog: d }, folder) => {
  d.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] });
}, drive);
await settings();
await page.getByRole('button', { name: 'Choose folder' }).click();
await comes(button('Bring them in'), 10_000);
check(
  'it says that the copy in Drive may lack something',
  (await dialog().innerText()).includes('may be missing there'),
);
await button('Bring them in').click();
await comes(dialog().locator('.bring-good'), 10_000);
check(
  'the notes of the Drive copy come in',
  ask(four, 'SELECT title FROM notes ORDER BY title')
    .map((n) => n.title)
    .join() === 'Monsoon,Rivers of India',
);
await shut();

end();
