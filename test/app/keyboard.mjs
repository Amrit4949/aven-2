/* Hindi through Windows itself: its own Hindi keyboard (InScript) on, and keys pressed as the machine hears them, not as
   the browser is told of them. It takes the machine's keyboard, so it runs only on GitHub's Windows machine. The input
   method "Hindi Phonetic" composes nothing there, even switched on and with the Hindi parts of Windows fetched:
   `hindiWords.mjs` composes through the browser instead. */
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { realFocus } from './app.mjs';
import { start, until } from './pasteKit.mjs';

if (process.platform !== 'win32' || !process.env.GITHUB_ACTIONS) {
  process.stdout.write('it would take the keyboard of this computer: passed over\n');
  process.exit(0);
}
const HELPER = `
$ErrorActionPreference = 'Stop'
Add-Type -Namespace Hand -Name Keys -MemberDefinition @'
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr LoadKeyboardLayout(string id, uint flags);
[DllImport("user32.dll")] public static extern bool PostMessage(IntPtr window, uint what, IntPtr a, IntPtr b);
[DllImport("user32.dll")] public static extern bool SystemParametersInfo(uint what, uint a, IntPtr b, uint c);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr window);
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window, IntPtr process);
[DllImport("user32.dll")] public static extern IntPtr GetKeyboardLayout(uint thread);
[DllImport("user32.dll")] public static extern void keybd_event(byte key, byte scan, uint what, UIntPtr more);
'@
[void][Hand.Keys]::SystemParametersInfo(0x2001, 0, [IntPtr]::Zero, 0)
[Console]::Out.WriteLine('ready')
while ($null -ne ($line = [Console]::In.ReadLine())) {
  $p = $line.Split(' ')
  $said = 'done'
  try {
    switch ($p[0]) {
      'front' {
        $w = [IntPtr][long]$p[1]; [void][Hand.Keys]::SetForegroundWindow($w)
        $said = if ([Hand.Keys]::GetForegroundWindow() -eq $w) { 'front' } else { 'behind' }
      }
      'layout' {
        $l = [Hand.Keys]::LoadKeyboardLayout($p[2], 1)
        [void][Hand.Keys]::PostMessage([IntPtr][long]$p[1], 0x50, [IntPtr]::Zero, $l)
      }
      'which' {
        $t = [Hand.Keys]::GetWindowThreadProcessId([IntPtr][long]$p[1], [IntPtr]::Zero)
        $said = '{0:x8}' -f ([Hand.Keys]::GetKeyboardLayout($t).ToInt64() -band 0xffffffffL)
      }
      'key' {
        [Hand.Keys]::keybd_event(0, [byte]$p[1], 8, [UIntPtr]::Zero); [Hand.Keys]::keybd_event(0, [byte]$p[1], 10, [UIntPtr]::Zero)
      }
    }
  } catch { $said = "failed $_".Replace([string][char]10, ' ').Replace([string][char]13, ' ') }
  [Console]::Out.WriteLine($said)
}`;
const child = spawn('powershell', ['-NoProfile', '-EncodedCommand', Buffer.from(HELPER, 'utf16le').toString('base64')], { stdio: ['pipe', 'pipe', 'inherit'] }); // prettier-ignore
const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
if ((await lines.next()).value !== 'ready') throw new Error('No hand');
const tell = async (line) => {
  child.stdin.write(`${line}\n`);
  return (await lines.next()).value;
};
const say = (text) => process.stdout.write(`     ${text}\n`);
/** Where the keys lie on every keyboard. */
const SCAN = { d: 32, e: 18, j: 36, p: 25, '/': 53, back: 14, enter: 28 };

async function withAven(run) {
  const kit = await start();
  await realFocus(kit.page);
  const handle = await kit.app.evaluate(({ BrowserWindow }) => {
    const [win] = BrowserWindow.getAllWindows();
    win.focus();
    return win.getNativeWindowHandle().readBigUInt64LE().toString();
  });
  await kit.wait(400);
  say(`Aven's window is ${await tell(`front ${handle}`)}`);
  await kit.page.evaluate(() => {
    window.heard = [];
    for (const type of ['keydown', 'keypress', 'compositionstart', 'compositionupdate', 'compositionend'])
      window.addEventListener(type, (e) => window.heard.push(`${type} ${e.key ?? e.data}${type === 'keydown' ? ` ${e.keyCode}` : ''}`), true); // prettier-ignore
  });
  const line = () => kit.page.evaluate(() => document.querySelector('.note').editor.state.doc.firstChild.textContent);
  const press = async (keys) => {
    for (const k of keys) {
      await tell(`key ${SCAN[k]}`);
      await kit.wait(70);
    }
  };
  await run({ kit, handle, line, press });
  return kit;
}
const p = (text) => ({ type: 'paragraph', content: [{ type: 'text', text }] });

const kit = await withAven(async ({ kit, handle, line, press }) => {
  await kit.fresh('Hindi keyboard', [p('हम संविधान')]);
  await tell(`layout ${handle} 00000439`);
  await kit.wait(400);
  const which = await tell(`which ${handle}`);
  say(`the keyboard of Aven's window: ${which}`);
  kit.check('Windows has put the Hindi keyboard on', which.endsWith('0439'), which);
  await kit.caret(4);
  // On an InScript keyboard j e p d / are र ा ज ् य.
  const seen = [];
  for (const k of 'jepd/') {
    await press([k]);
    seen.push(await line());
  }
  const want = ['र', 'रा', 'राज', 'राज्', 'राज्य'].map((w) => `हम ${w}संविधान`);
  kit.check('“राज्य” typed before “संविधान” with the keys of Windows, sign by sign', seen.join() === want.join(), seen.join(' ')); // prettier-ignore
  for (let i = 0; i < 5; i += 1) await press(['back']);
  kit.check('and taken back with Backspace', await until(async () => (await line()) === 'हम संविधान'), await line());
  await kit.page.locator('.note-title').fill('संविधान');
  await kit.page.locator('.note-title').evaluate((el) => (el.focus(), el.setSelectionRange(0, 0)));
  await press('jepd/');
  kit.check('the same in the title', (await kit.title()) === 'राज्यसंविधान', await kit.title());
  // The fields of Home and Tasks.
  const { page } = kit;
  const atStart = (field) => field.evaluate((el) => (el.focus(), el.setSelectionRange(0, 0)));
  const tasks = () =>
    kit
      .sql('SELECT text FROM tasks ORDER BY position')
      .map((r) => r.text)
      .join(' | ');
  for (const [place, words] of [
    ['Tasks', 'संविधान'],
    ['Home', 'सभा'],
  ]) {
    await page.locator('.side-row', { hasText: place }).first().click();
    const add = page.locator('input[aria-label="Add a task"]');
    await add.fill(words);
    await atStart(add);
    await press('jepd/');
    kit.check(
      `the same in "Add a task" on ${place}`,
      (await add.inputValue()) === `राज्य${words}`,
      await add.inputValue(),
    );
    await press(['back']);
    await press('/');
    await press(['enter']);
    kit.check('and Enter adds it whole', await until(() => tasks().endsWith(`राज्य${words}`)), tasks());
  }
  await page.locator('.side-row', { hasText: 'Tasks' }).first().click();
  await page.locator('.task-text', { hasText: 'राज्यसंविधान' }).click();
  const edit = page.locator('.task-edit');
  await atStart(edit);
  await press('jepd/');
  kit.check('the same in a task typed over', (await edit.inputValue()) === 'राज्यराज्यसंविधान', await edit.inputValue());
  await press(['enter']);
  kit.check('and Enter keeps it whole', await until(() => tasks().startsWith('राज्यराज्यसंविधान')), tasks());
  // The words of a picture, and the search box. The picture is an empty one that came with its words.
  const picture = await page.evaluate(async () => {
    const canvas = new OffscreenCanvas(300, 200);
    canvas.getContext('2d').fillRect(0, 0, 300, 200);
    const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
    const info = { kind: 'picture', mime: 'image/png', width: 300, height: 200, words: 'संविधान' };
    return (await window.aven.call('addFile', [bytes, info])).id;
  });
  const words = () => kit.one('SELECT words FROM files WHERE id = ?', picture).words;
  await kit.fresh('Picture', [{ type: 'paragraph', content: [{ type: 'picture', attrs: { id: picture } }] }]);
  await page.locator('.note .pic img').first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Copy text' }).click();
  const box = page.getByRole('dialog', { name: 'Words in this picture' });
  const field = box.locator('textarea');
  await field.waitFor();
  await atStart(field);
  await press('jepd/');
  kit.check('the same in the words of a picture', (await field.inputValue()) === 'राज्यसंविधान', await field.inputValue()); // prettier-ignore
  await press(['back']);
  await press('/');
  await press(['enter']);
  await box.getByRole('button', { name: 'Done' }).click();
  kit.check('and they are kept as typed', await until(() => words() === 'राज्य\nसंविधान'), words());
  await page.keyboard.press('Control+k');
  const search = page.locator('.palette input');
  await search.waitFor();
  await press('jepd/');
  const marked = () => page.locator('.palette-row', { hasText: 'Picture' }).first().locator('mark.found').allTextContents(); // prettier-ignore
  kit.check('the same in the search box', (await search.inputValue()) === 'राज्य', await search.inputValue());
  kit.check('and it finds the picture by it', await until(async () => (await marked()).join() === 'राज्य'));
  await search.fill('संविधान');
  await atStart(search);
  await press('jepd/');
  kit.check('also typed before other words there', (await search.inputValue()) === 'राज्यसंविधान', await search.inputValue()); // prettier-ignore
  await page.keyboard.press('Escape');
  if (!seen[0].includes('र')) say((await kit.page.evaluate(() => window.heard)).join(' | '));
});

child.kill();
await kit.end();
