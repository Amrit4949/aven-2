/* Takes pictures of the app on the made-up notes into look/: Home, a note, the list and Settings, in
   White and Dark, wide and narrow. On Windows also the whole screen in all three themes, because the
   three window buttons are not part of the page. Nothing is checked; a person looks at them. */
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { clean, fill, scratch, startApp } from './app.mjs';

const out = path.resolve('look');
mkdirSync(out, { recursive: true });
const profile = scratch();
fill(profile);
const { app, page, trouble } = await startApp(profile);
const wait = (ms = 400) => page.waitForTimeout(ms);
const say = (line) => process.stdout.write(`${line}\n`);

const size = async (width) => {
  await app.evaluate(({ BrowserWindow }, w) => {
    const win = BrowserWindow.getAllWindows()[0];
    win.setBounds({ x: 0, y: 0, width: w, height: 720 });
  }, width);
  await wait();
  say(`asked for ${width} px, the page has ${await page.evaluate(() => window.innerWidth)}`);
};
const theme = async (name) => {
  await page.keyboard.press('Control+,');
  await page.locator('.set-groups .side-row', { hasText: 'Appearance' }).click();
  await page.locator('.theme', { hasText: name }).click();
  await page.keyboard.press('Escape');
  await wait();
};
const shot = async (name) => {
  await wait();
  await page.screenshot({ path: path.join(out, `${name}.png`) });
};
const screen = (name) => {
  if (process.platform !== 'win32') return;
  const file = path.join(out, `screen-${name}.png`);
  const script = `
    $ErrorActionPreference = 'Stop'
    Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    $area = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
    $map = New-Object System.Drawing.Bitmap $area.Width, $area.Height
    [System.Drawing.Graphics]::FromImage($map).CopyFromScreen($area.Location, [System.Drawing.Point]::Empty, $area.Size)
    $map.Save($env:AVEN_SHOT)`;
  const run = spawnSync('powershell', ['-NoProfile', '-Command', script], {
    encoding: 'utf8',
    env: { ...process.env, AVEN_SHOT: file },
  });
  say(run.status === 0 ? `took the screen: ${name}` : `no picture of the screen (${name}): ${run.stderr}`);
};
const home = () => page.locator('.side-row:has-text("Home")').click();
const list = () => page.locator('.side-label', { hasText: /^Notes$/ }).click();
const openNote = () => page.locator('.list-row', { hasText: 'संघ की कार्यपालिका' }).first().click();

for (const [id, name] of [
  ['white', 'White'],
  ['paper', 'Paper'],
  ['dark', 'Dark'],
]) {
  await size(1360);
  await list();
  await openNote();
  await theme(name);
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].focus());
  await wait(800);
  screen(id);
  if (id === 'paper') continue;
  for (const width of [1360, 683]) {
    await size(1360);
    // Chosen while wide, where every pane is there to be pressed; narrowed afterwards.
    await home();
    await size(width);
    await shot(`${id}-${width}-home`);
    await size(1360);
    await list();
    await openNote();
    await size(width);
    await shot(`${id}-${width}-note`);
    if (width === 683) await page.click('.note-top [aria-label="Back to the list"]');
    await shot(`${id}-${width}-list`);
    await page.keyboard.press('Control+,');
    await shot(`${id}-${width}-settings`);
    await page.keyboard.press('Escape');
  }
}
if (trouble.length) say(`the window complained: ${trouble.join(' | ')}`);
await app.close();
clean(profile);
