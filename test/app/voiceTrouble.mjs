/* npm run test:app: a recording that meets trouble: a recorder that ends by itself, a recording whose file is gone, a
   window nobody looks at, another page that wants to listen, and a computer that has no microphone at all, the only
   part that starts Aven without Chromium's made-up sound. */
import { spawnSync } from 'node:child_process';
import { renameSync } from 'node:fs';
import path from 'node:path';
import { until } from './app.mjs';
import { p, startHelper, t } from './helperKit.mjs';
import { ask } from './library.mjs';
import { FAKE_SOUND, fileOf, live, partBytes, parts, record, recordingsIn, times, watchTracks } from './voiceKit.mjs'; // prettier-ignore

const args = [FAKE_SOUND];
const kit = await startHelper({ args });
const { check, wait, sql, saved, profile } = kit;
let page;
const ready = async () => {
  page = kit.page;
  await watchTracks(page);
};
const again = async () => {
  await kit.again();
  await ready();
};
await ready();
const note = (id) => JSON.parse(kit.stored(id).doc);
const inside = (id) => recordingsIn(note(id)).map((n) => n.attrs.id);
const make = async (title) => {
  const id = await kit.note(title, [p(t('Alpha'))]);
  await kit.open(title);
  await kit.caret('Alpha');
  return id;
};
const said = () => page.locator('.voice-said').allTextContents().then((all) => all.join(' ')); // prettier-ignore
const closeSaid = async () => {
  while (await page.locator('.voice-said').count()) await page.locator('.voice-said .icon-btn').first().click();
};
const stripGone = () => page.locator('.voice-strip').waitFor({ state: 'detached', timeout: 20_000 });

// ---- while it runs ---------------------------------------------------------------------------------
await kit.app.evaluate(({ powerSaveBlocker }) => {
  globalThis.awake = [];
  const start = powerSaveBlocker.start.bind(powerSaveBlocker);
  powerSaveBlocker.start = (kind) => {
    const id = start(kind);
    globalThis.awake.push([kind, id]);
    return id;
  };
});
const awake = () => kit.app.evaluate(({ powerSaveBlocker }) => globalThis.awake.map(([kind, id]) => `${kind} ${powerSaveBlocker.isStarted(id)}`).join()); // prettier-ignore
/** What Windows itself says keeps its screen on. Only an administrator may ask, as on the machine of the checks. */
const asksWindows = () => {
  if (process.platform !== 'win32') return null;
  const { stdout, status } = spawnSync('powercfg', ['/requests'], { encoding: 'utf8' });
  if (status !== 0) return null;
  const display = /DISPLAY:([\s\S]*?)SYSTEM:/.exec(stdout)?.[1] ?? '';
  return /electron\.exe/i.test(display);
};
const one = await make('One');
await record(page);
check('the computer and its screen are kept awake', (await awake()) === 'prevent-display-sleep true', await awake());
const windowsSays = asksWindows();
if (windowsSays !== null) check('Windows itself lists Aven as what keeps the screen on', windowsSays);

// Another page of Aven's own address, in the same session, as a picture or a web page could at most become.
const other = await kit.app.evaluate(async ({ BrowserWindow }) => {
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
  await win.loadURL('aven://app/file/0');
  const got = await win.webContents.executeJavaScript(
    `navigator.mediaDevices ? navigator.mediaDevices.getUserMedia({ audio: true }).then(() => 'given', (e) => e.name) : 'none'`,
    true,
  );
  win.destroy();
  return got;
});
check('while recording, another page is refused the microphone', other === 'NotAllowedError' || other === 'none', other); // prettier-ignore

// The sound must come also while the window is not on the screen. (Under a test the page itself is still told that it
// is seen; a page that knows better was tried by hand, for seven minutes.)
await kit.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].hide());
await wait(1500);
const from = partBytes(profile);
await wait(6000);
const came = partBytes(profile) - from;
await kit.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].show());
check('the sound goes on coming while the window is hidden', came > 12_000, `${came} bytes in 6 s`);

// Two quick presses of Stop.
await page.locator('.voice-strip').getByRole('button', { name: 'Stop', exact: true }).dblclick();
await stripGone();
await saved();
check(
  'Stop pressed twice: one recording',
  inside(one).length === 1 && parts(profile).length === 0,
  String(inside(one)),
);
check('and the computer may sleep again', (await awake()) === 'prevent-display-sleep false', await awake());

// ---- a recorder that ends by itself ----------------------------------------------------------------
const two = await make('Two');
await page.evaluate(() => {
  const Real = window.MediaRecorder;
  window.MediaRecorder = class extends Real {
    constructor(...given) {
      super(...given);
      window.recorder = this;
    }
  };
});
await record(page);
await wait(2300);
await page.evaluate(() => window.recorder.stop());
await stripGone();
await saved();
check('a recorder that ends by itself: the strip says so, and what was recorded is in the note', (await said()).includes('stopped by itself') && inside(two).length === 1 && (await live(page)) === 0, await said()); // prettier-ignore
await closeSaid();

// ---- saving a copy, and a file that is gone --------------------------------------------------------
await kit.open('One');
await kit.app.evaluate(({ dialog }) => {
  dialog.showSaveDialog = async (...given) => {
    globalThis.offered = given.at(-1).defaultPath;
    return { canceled: true };
  };
});
await page.locator('.note .rec-more').click();
await page.locator('.layer [role="menuitem"]', { hasText: 'Save as' }).click();
await until(() => kit.app.evaluate(() => Boolean(globalThis.offered)));
const offered = path.basename(await kit.app.evaluate(() => globalThis.offered));
check('"Save as" offers its name with its time and the ending', /^Recording, \d{1,2} \w{3,4}, \d\d\.\d\d\.webm$/.test(offered), offered); // prettier-ignore

const file = fileOf(profile, inside(one)[0]).path;
await kit.open('Two');
renameSync(file, `${file}.away`);
const before = kit.kept(one);
await kit.open('One');
await page.locator('.note .rec-play').click();
check('a recording whose file is gone says so', await until(async () => (await page.locator('.note .rec-trouble').textContent()) === 'Not on this computer'), await page.locator('.note .rec').textContent()); // prettier-ignore
await wait(1000);
check('and the note is as it was', kit.kept(one) === before);
await kit.open('Two');
renameSync(`${file}.away`, file);
await kit.open('One');
await page.locator('.note .rec-play').click();
check('once it is back it plays', await until(async () => (await times(page))[0] >= 1));

// ---- no microphone at all --------------------------------------------------------------------------
args.length = 0;
await again();
const last = await make('None');
await saved();
const asIt = kit.kept(last);
const had = sql('SELECT count(*) AS n FROM files')[0].n;
await page.click('.toolbar > button:has-text("Insert")');
await page.locator('[role="menu"][aria-label="Insert"] .menu-label', { hasText: /^Recording$/ }).click();
await page.locator('.voice-said').waitFor({ timeout: 20_000 });
process.stdout.write(`     without a microphone it says: ${await said()}\n`);
check('a computer without a microphone: it is said in plain words', /No microphone was found|Windows Settings, Privacy, Microphone/.test(await said())); // prettier-ignore
if (process.platform === 'win32') {
  const no = await kit.app.evaluate(({ systemPreferences }) => systemPreferences.getMediaAccessStatus('microphone'));
  process.stdout.write(`     Windows itself says: ${no}\n`);
  if (no === 'denied') check('and where to allow it, because Windows says no', (await said()).includes('Windows Settings, Privacy, Microphone')); // prettier-ignore
}
await saved();
check('and nothing is left half-made', parts(profile).length === 0 && (await page.locator('.voice-strip').count()) === 0 && kit.kept(last) === asIt && sql('SELECT count(*) AS n FROM files')[0].n === had); // prettier-ignore
await closeSaid();

check('the library is sound', ask(profile, 'PRAGMA integrity_check')[0].integrity_check === 'ok');
await kit.end();
