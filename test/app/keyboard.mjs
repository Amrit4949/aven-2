/* Hindi through Windows itself: its own Hindi keyboard (InScript) on, and keys pressed as the machine hears them, not as
   the browser is told of them. With AVEN_IME set, a word is composed with the input method "Hindi Phonetic" as well: it
   needs the Hindi parts of Windows, which that machine fetches in ten minutes, so the usual run leaves it out. It takes the machine's keyboard, so it runs only on GitHub's Windows machine. */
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
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
[ComImport, Guid("71C6E74C-0F28-11D8-A82A-00065B84435C"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IProfiles {
  [PreserveSig] int ActivateProfile(uint type, ushort language, ref Guid method, ref Guid profile, IntPtr layout, uint flags);
}
public static class Methods {
  // An input method, for this whole session, switched on if it was off.
  public static int On(string method, string profile) {
    var found = (IProfiles)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("33C53A50-F456-4884-B049-85FD643ECFED")));
    Guid a = new Guid(method), b = new Guid(profile);
    return found.ActivateProfile(1, 0x439, ref a, ref b, IntPtr.Zero, 0x20000005);
  }
}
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
      'tips' {
        $found = Get-ChildItem 'HKLM:\\SOFTWARE\\Microsoft\\CTF\\TIP' | ForEach-Object {
          $tip = $_.PSChildName; $at = Join-Path $_.PSPath 'LanguageProfile\\0x00000439'
          if (Test-Path $at) { Get-ChildItem $at | ForEach-Object { '0439:' + $tip + $_.PSChildName + '=' + (Get-ItemProperty $_.PSPath).Description.Replace(' ', '_') } }
        }
        $said = 'tips ' + ($found -join ' ')
      }
      'tip' {
        $l = New-WinUserLanguageList en-US; $l.Add('hi-IN'); $l[1].InputMethodTips.Clear(); $l[1].InputMethodTips.Add($p[1])
        Set-WinUserLanguageList $l -Force; Set-WinDefaultInputMethodOverride -InputTip $p[1]
        if (-not (Get-Process ctfmon -ErrorAction SilentlyContinue)) { Start-Process ctfmon }
      }
      'activate' { $g = $p[1].Substring(5).Split('}'); $said = 'answered {0:x8}' -f [Methods]::On($g[0] + '}', $g[1] + '}') }
      'look' {
        # Only with a made-up note on the screen: what one would see, for the look folder.
        Add-Type -AssemblyName System.Windows.Forms, System.Drawing
        $b = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $i = New-Object System.Drawing.Bitmap $b.Width, $b.Height
        [System.Drawing.Graphics]::FromImage($i).CopyFromScreen(0, 0, 0, 0, $i.Size); [void](New-Item -ItemType Directory -Force look)
        $i.Save("$PWD\\look\\hindi-composed.png"); $said = "$($b.Width) x $($b.Height)"
      }
      'untip' { Set-WinDefaultInputMethodOverride }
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
const SCAN = { a: 30, b: 48, d: 32, e: 18, h: 35, i: 23, j: 36, k: 37, n: 49, p: 25, r: 19, s: 31, t: 20, y: 21, '/': 53, ' ': 57, back: 14, enter: 28 }; // prettier-ignore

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

const tips = (await tell('tips')).split(' ').slice(1).filter(Boolean);
say(`input methods for Hindi on this machine: ${tips.join(', ') || 'none'}`);
const phonetic = tips.find((t) => /phonetic/i.test(t)) ?? tips[0];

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
  if (!seen[0].includes('र')) say((await kit.page.evaluate(() => window.heard)).join(' | '));
});

if (phonetic && process.env.AVEN_IME) {
  say(`put on: ${await tell(`tip ${phonetic.split('=')[0]}`)}`);
  const second = await withAven(async ({ kit: k, handle, line, press }) => {
    await k.fresh('Composed by Windows', [p('हम संविधान')]);
    say(`the keyboard of Aven's window: ${await tell(`which ${handle}`)}`);
    await k.caret(4);
    say(`the input method: ${await tell(`activate ${phonetic.split('=')[0]}`)}`);
    await k.wait(1500);
    say(`the keyboard of Aven's window: ${await tell(`which ${handle}`)}`);
    await k.page.evaluate(() => (window.heard = []));
    await press('rajya');
    await k.wait(600);
    say(`while it is composed: ${await line()}`);
    say(`on the screen: ${await tell('look')}`);
    await press([' ']);
    await k.wait(500);
    const now = await line();
    const heard = await k.page.evaluate(() => window.heard);
    say(`then: ${now}`);
    say(`heard: ${heard.join(' | ')}`);
    if (heard.some((h) => h.startsWith('compositionend')))
      k.check('a word composed by Windows leaves the next one whole', now.startsWith('हम ') && now.endsWith('संविधान') && now.length > 11, now); // prettier-ignore
    else say('Windows composed nothing: this is not proven here');
  });
  await tell('untip');
  second.check('no error in the window', !second.trouble.length, second.trouble.join(' | '));
  await second.app.close();
}
child.kill();
await kit.end();
