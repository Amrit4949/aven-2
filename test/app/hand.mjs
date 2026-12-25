/* A real hand's mouse, and another window that takes the focus meanwhile. The other tests move a pointer that only
   the browser knows; here the system itself moves the mouse, so dragging goes through its own dragging, as on the
   owner's computer. It takes the machine's mouse, so it runs only on GitHub's Windows machine, or with HAND set
   (on Linux with `xdotool` and a window manager). */
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { clean, realFocus, scratch, startApp } from './app.mjs';
import { start, until } from './placesKit.mjs';

const windows = process.platform === 'win32';
if (!process.env.HAND && !(windows && process.env.GITHUB_ACTIONS)) {
  process.stdout.write('it would take the mouse of this computer: passed over\n');
  process.exit(0);
}
const pause = (ms) =>
  new Promise((done) => {
    setTimeout(done, ms);
  });

/* On Windows one PowerShell moves the mouse and holds the other window, a program of its own. Without the first
   call Windows would only let that window blink in the taskbar. */
const HELPER = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -Namespace Hand -Name User -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
[DllImport("user32.dll")] public static extern void mouse_event(uint what, int x, int y, uint data, UIntPtr more);
[DllImport("user32.dll")] public static extern bool SystemParametersInfo(uint what, uint a, IntPtr b, uint c);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr window);
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
'@
[void][Hand.User]::SetProcessDPIAware()
[void][Hand.User]::SystemParametersInfo(0x2001, 0, [IntPtr]::Zero, 0)
$screen = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
$form = $null
[Console]::Out.WriteLine('ready')
while ($null -ne ($line = [Console]::In.ReadLine())) {
  $p = $line.Split(' ')
  $said = 'done'
  switch ($p[0]) {
    'move' {
      $x = [int](([double]$p[1] + 0.5) * 65536 / $screen.Width); $y = [int](([double]$p[2] + 0.5) * 65536 / $screen.Height)
      [Hand.User]::mouse_event(0x8001, $x, $y, 0, [UIntPtr]::Zero)
    }
    'down' { [Hand.User]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero) }
    'up' { [Hand.User]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero) }
    'rdown' { [Hand.User]::mouse_event(8, 0, 0, 0, [UIntPtr]::Zero) }
    'rup' { [Hand.User]::mouse_event(16, 0, 0, 0, [UIntPtr]::Zero) }
    'other' {
      $form = New-Object System.Windows.Forms.Form
      $form.StartPosition = 'Manual'; $form.Location = New-Object System.Drawing.Point([int]$p[1], [int]$p[2])
      $form.Size = New-Object System.Drawing.Size(260, 160); $form.TopMost = $true
      $form.Show(); $form.Activate(); [void][Hand.User]::SetForegroundWindow($form.Handle)
      [System.Windows.Forms.Application]::DoEvents()
      $said = if ([Hand.User]::GetForegroundWindow() -eq $form.Handle) { 'front' } else { 'behind' }
    }
    'gone' { $form.Close(); $form.Dispose(); [System.Windows.Forms.Application]::DoEvents() }
    'front' { [void][Hand.User]::SetForegroundWindow([IntPtr][long]$p[1]) }
  }
  [Console]::Out.WriteLine($said)
}`;

async function windowsHand() {
  const script = Buffer.from(HELPER, 'utf16le').toString('base64');
  const child = spawn('powershell', ['-NoProfile', '-EncodedCommand', script], { stdio: ['pipe', 'pipe', 'inherit'] });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  if ((await lines.next()).value !== 'ready') throw new Error('No hand');
  const tell = async (line) => {
    child.stdin.write(`${line}\n`);
    return (await lines.next()).value;
  };
  return {
    tell,
    other: async (x, y) => (await tell(`other ${x} ${y}`)) === 'front',
    gone: () => tell('gone'),
    end: () => child.kill(),
  };
}
/** On Linux the other window is a second Aven, on a library of its own. */
function linuxHand() {
  const x = (...args) => spawnSync('xdotool', args.map(String), { encoding: 'utf8' }).stdout;
  const does = {
    move: (a, b) => x('mousemove', '--sync', a, b),
    down: () => x('mousedown', 1),
    up: () => x('mouseup', 1),
    rdown: () => x('mousedown', 3),
    rup: () => x('mouseup', 3),
    front: () => undefined,
  };
  let two = null;
  return {
    tell: async (line) => {
      const [name, ...more] = line.split(' ');
      does[name](...more);
    },
    other: async (left, top) => {
      const profile = scratch();
      mkdirSync(profile, { recursive: true });
      writeFileSync(path.join(profile, 'window.json'), JSON.stringify({ x: left, y: top, width: 480, height: 400 }));
      two = { profile, ...(await startApp(profile)) };
      await two.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].focus());
      return until(() =>
        two.app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w.isFocused())),
      );
    },
    gone: async () => {
      await two.app.close();
      clean(two.profile);
    },
    end: () => undefined,
  };
}

const kit = await start();
const { check, side, row, menuRow, bookOf, wait, one } = kit;
const { page, app } = kit;
await realFocus(page);
const hand = windows ? await windowsHand() : linuxHand();
// Aven stands at the left; the other window comes at the right of it, over neither the list nor the sidebar.
const [handle, at] = await app.evaluate(({ BrowserWindow }) => {
  const [win] = BrowserWindow.getAllWindows();
  win.setBounds({ x: 0, y: 0, width: 1360, height: 860 });
  win.focus();
  const raw = win.getNativeWindowHandle();
  return [raw.length >= 8 ? raw.readBigUInt64LE().toString() : String(raw.readUInt32LE()), win.getContentBounds()];
});
await pause(500);
const front = () => hand.tell(`front ${handle}`);
await front();
const middle = async (target) => {
  const b = await target.boundingBox();
  return [Math.round(at.x + b.x + b.width / 2), Math.round(at.y + b.y + b.height / 2)];
};
let mouse = [700, 500];
/** Moves as a hand does: on the way, not at once. */
const glide = async ([x, y], steps = 12) => {
  const [a, b] = mouse;
  for (let i = 1; i <= steps; i += 1) {
    await hand.tell(`move ${Math.round(a + ((x - a) * i) / steps)} ${Math.round(b + ((y - b) * i) / steps)}`);
    await pause(15);
  }
  mouse = [x, y];
};
const press = async (target, button = '') => {
  await glide(await middle(target));
  await hand.tell(`${button}down`);
  await hand.tell(`${button}up`);
};
const OTHER = [1000, 560];
const focused = () => page.evaluate(() => document.hasFocus());

// ---- dragging ----------------------------------------------------------------------------------------
const titles = kit
  .sql(
    `SELECT title FROM notes WHERE trashedAt IS NULL AND notebookId = 'inbox' AND title <> ''
     GROUP BY title HAVING count(*) = 1 ORDER BY max(updatedAt) DESC LIMIT 4`,
  )
  .map((n) => n.title);
await press(side('Inbox'));
check('a press of the real mouse opens a place', await until(async () => (await kit.head()) === 'Inbox'));
const drags = [
  ['with nothing else going on', null, null],
  ['while another window opens and takes the focus', 'opens', 'after'],
  ['while that window goes', 'before', 'goes'],
];
for (const [i, [name, first, second]] of drags.entries()) {
  const title = titles[i];
  await row(title).scrollIntoViewIfNeeded();
  if (first === 'before') await hand.other(...OTHER);
  const from = await middle(row(title));
  const to = await middle(side('Ethics'));
  const half = [Math.round((from[0] + to[0]) / 2), Math.round((from[1] + to[1]) / 2)];
  await glide(from);
  await hand.tell('down');
  await glide(half, 8);
  if (first === 'opens') check('the other window has the focus', await hand.other(...OTHER));
  if (second === 'goes') await hand.gone();
  await glide(to, 8);
  // A hand rests a moment and is never quite still; the system asks at each move whether it may be dropped here.
  for (const by of [2, -2, 0]) {
    await glide([to[0] + by, to[1]], 1);
    await pause(100);
  }
  await hand.tell('up');
  check(`a note dragged ${name} goes where it is let go`, await until(() => bookOf(title) === 'Ethics'), bookOf(title));
  check('and nothing stays marked as if it were still dragged', await until(async () => (await page.locator('[data-drop]').count()) === 0)); // prettier-ignore
  if (second === 'after') await hand.gone();
  await front();
  await pause(300);
}

// ---- tips --------------------------------------------------------------------------------------------
const tip = () =>
  page
    .locator('.tip')
    .textContent({ timeout: 100 })
    .catch(() => '');
// A button that stays in the row: Undo leaves it for "More" first when the row is narrow.
const tipped = page.locator('.toolbar [aria-label^="Bold"]');
await press(row(titles[3]));
await tipped.waitFor();
await glide([700, 500]);
await glide(await middle(tipped));
check('resting on a button shows its tip', await until(async () => (await tip()) !== ''));
await hand.other(...OTHER);
await pause(300);
await hand.gone();
await front();
await pause(300);
await glide([700, 500]);
await glide(await middle(tipped));
check('and does so again after another window was in front', await until(async () => (await tip()) !== ''));

// ---- menus -------------------------------------------------------------------------------------------
await press(row(titles[3]), 'r');
check('a right press opens the menu', await until(async () => (await menuRow('Pin').count()) === 1));
await hand.other(...OTHER);
await pause(500);
check('it stays while another window is in front', !(await focused()) && (await menuRow('Pin').count()) === 1);
await press(menuRow('Pin'));
const pinned = () => one('SELECT pinnedAt FROM notes WHERE title = ?', titles[3])?.pinnedAt !== null;
check('and one press on it, straight from the other window, does what it says', await until(pinned));
await hand.gone();
await front();

// ---- words chosen, and a comment being typed ------------------------------------------------------------
const body = 'Choose these words here';
const mine = await page.evaluate(
  (text) =>
    window.aven
      .call('createNote', [
        {
          title: 'Hand',
          doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] },
        },
      ])
      .then((n) => n.id),
  body,
);
await press(side('Notes'));
await row('Hand').waitFor();
await press(row('Hand'));
const line = page.locator('.note p', { hasText: body });
await line.waitFor();
await wait(500);
const chosen = () => page.evaluate(() => getSelection().toString());
const box = await line.boundingBox();
mouse = [Math.round(at.x + box.x + 300), Math.round(at.y + box.y + box.height / 2)];
await glide(mouse, 2);
await hand.tell('down');
await glide([at.x + Math.round(box.x) + 1, mouse[1]]);
await hand.tell('up');
check('the real mouse chooses words', await until(async () => (await chosen()) === body), await chosen());
await hand.other(...OTHER);
await pause(400);
await hand.gone();
await front();
await until(focused);
check('they are still chosen when Aven is in front again', (await chosen()) === body, await chosen());
await page.keyboard.press('Control+Shift+M');
await page.keyboard.type('half a rem');
await hand.other(...OTHER);
await pause(400);
await hand.gone();
await front();
await until(focused);
await page.keyboard.type('ark');
await page.keyboard.press('Enter');
check(
  'a comment being typed is whole, though another window came between',
  await until(() => one('SELECT text FROM comments WHERE noteId = ?', mine)?.text === 'half a remark'),
  one('SELECT text FROM comments WHERE noteId = ?', mine)?.text,
);

// ---- names being typed -----------------------------------------------------------------------------------
/** Types the first half, lets another window have the focus, then types the rest. */
const halves = async (a, b) => {
  await page.keyboard.type(a);
  await hand.other(...OTHER);
  await pause(300);
  await hand.gone();
  await front();
  await until(focused);
  await page.keyboard.type(b);
  await page.keyboard.press('Enter');
};
const books = () => kit.sql('SELECT name FROM notebooks WHERE deletedAt IS NULL').map((b) => b.name);
await press(page.locator('.side-head [aria-label="New notebook"]'));
await page.locator('.side-name').waitFor();
await halves('Geog', 'raphy');
check('a name of a notebook is whole, though another window came between', await until(() => books().includes('Geography')), books().join()); // prettier-ignore
await press(side('Home'));
await page.locator('.pad-tab', { hasText: 'Ideas' }).dblclick();
await halves('Wor', 'ds');
check('and the name of a scratch pad', await until(async () => (await page.locator('.pad-tab').allTextContents()).includes('Words')), (await page.locator('.pad-tab').allTextContents()).join()); // prettier-ignore
hand.end();
await kit.end([], [mine]);
