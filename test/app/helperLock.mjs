/* npm run test:app, on GitHub's Windows only: what lies on the disk cannot be opened by another person of the same
   computer. Aven keeps a made-up key; then the two files it can be opened with, `secrets.json` and Windows' own
   `Local State`, are laid where everyone may read them. A second person, made for this and an administrator too,
   asks Windows to open them and is refused; the first person, asking in the same way, gets the key. Without that
   second half the first would prove nothing. The key itself is never printed. */
import { spawnSync } from 'node:child_process';
import { createDecipheriv, randomBytes } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { startHelper, until } from './helperKit.mjs';

if (process.platform !== 'win32' || process.env.GITHUB_ACTIONS !== 'true') {
  process.stdout.write('only on GitHub’s Windows: passed over\n');
  process.exit(0);
}
const kit = await startHelper();
await kit.ready();
await kit.app.close();
const kept = readFileSync(path.join(kit.profile, 'secrets.json'), 'utf8');
kit.check(
  'the kept file holds no key: not as it is, not in base64, not in two bytes a letter',
  ![kit.key, Buffer.from(kit.key).toString('base64').replace(/=+$/, ''), Buffer.from(kit.key).toString('hex')].some(
    (s) => kept.includes(s),
  ) &&
    !Buffer.from(JSON.parse(kept).gemini, 'base64').includes(Buffer.from(kit.key)) &&
    !Buffer.from(JSON.parse(kept).gemini, 'base64').includes(Buffer.from(kit.key, 'utf16le')),
);

const shared = path.join(process.env.PUBLIC ?? 'C:\\Users\\Public', `aven-lock-${randomBytes(4).toString('hex')}`);
mkdirSync(shared);
const run = (program, ...args) => spawnSync(program, args, { encoding: 'utf8' });
run('icacls', shared, '/grant', '*S-1-1-0:(OI)(CI)F');
for (const name of ['secrets.json', 'Local State']) copyFileSync(path.join(kit.profile, name), path.join(shared, name));
/* What Windows locked is the key that locks the rest; it stands in "Local State". Opened or not, it is said into a
   file, with who asked. */
writeFileSync(
  path.join(shared, 'open.ps1'),
  `param($out)
$ErrorActionPreference = 'Stop'
$who = [Security.Principal.WindowsIdentity]::GetCurrent().Name
try {
  Add-Type -AssemblyName System.Security
  $null = [IO.File]::ReadAllText("${shared}\\secrets.json")
  $state = [IO.File]::ReadAllText("${shared}\\Local State") | ConvertFrom-Json
  $locked = [Convert]::FromBase64String($state.os_crypt.encrypted_key)
  $locked = $locked[5..($locked.Length - 1)]
  try {
    $key = [Security.Cryptography.ProtectedData]::Unprotect([byte[]]$locked, $null, 'CurrentUser')
    $said = 'opened ' + [Convert]::ToBase64String($key)
  } catch { $said = 'refused ' + $_.Exception.Message }
} catch { $said = 'did not get so far: ' + $_.Exception.Message }
[IO.File]::WriteAllText("$out.part", "$who|$said")
Move-Item "$out.part" $out
`,
);
const script = path.join(shared, 'open.ps1');
const powershell = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script];
const said = (file) => readFileSync(file, 'utf8').replace(/^\ufeff/, '').trim().split('|'); // prettier-ignore

const mine = path.join(shared, 'mine.txt');
run('powershell', ...powershell, mine);
const [me, opened] = existsSync(mine) ? said(mine) : ['', 'nothing'];
let same = false;
try {
  const lock = Buffer.from(opened.replace(/^opened /, ''), 'base64');
  const held = Buffer.from(JSON.parse(kept).gemini, 'base64');
  const made = createDecipheriv('aes-256-gcm', lock, held.subarray(3, 15));
  made.setAuthTag(held.subarray(-16));
  same = Buffer.concat([made.update(held.subarray(15, -16)), made.final()]).toString('utf8') === kit.key;
} catch {
  // Not opened, or locked in a way that is not known here.
}
kit.check(
  'the person who kept it can open it, so that this is the lock that counts',
  opened.startsWith('opened ') && same,
  `${opened.split(' ')[0]}, begins ${Buffer.from(JSON.parse(kept).gemini, 'base64').subarray(0, 3).toString('latin1')}`,
);

const other = 'aven-other';
// Fourteen letters: for a longer one `net user` asks a question first.
const password = `Aa1!${randomBytes(5).toString('hex')}`;
const theirs = path.join(shared, 'theirs.txt');
/** What a program of Windows said, in one line and without the password. */
const words = (r) => `${r.status} ${r.stdout}${r.stderr}`.replaceAll(password, '…').replace(/\s+/g, ' ').trim();
try {
  const made = run('net', 'user', other, password, '/add');
  if (made.status) throw new Error(`no second person could be made: ${words(made)}`);
  run('net', 'localgroup', 'Administrators', other, '/add'); // may read every file, and may run a planned task
  const task = ['powershell', ...powershell, theirs].join(' '); // no place in it has a space
  const plan = run('schtasks', '/create', '/f', '/tn', other, '/sc', 'once', '/st', '23:59', '/rl', 'highest', '/ru', other, '/rp', password, '/tr', task); // prettier-ignore
  const go = run('schtasks', '/run', '/tn', other);
  let how = `${words(plan)} | ${words(go)}`;
  if (!(await until(() => existsSync(theirs), 45_000))) {
    // The other way to start a program as somebody else.
    const start = `$p = ConvertTo-SecureString $env:AVEN_OTHER -AsPlainText -Force; Start-Process powershell -Credential (New-Object Management.Automation.PSCredential('${other}', $p)) -WorkingDirectory '${shared}' -ArgumentList '${[...powershell, theirs].join(' ')}'`;
    const second = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', start], { encoding: 'utf8', env: { ...process.env, AVEN_OTHER: password } }); // prettier-ignore
    how += ` | ${words(second)}`;
    await until(() => existsSync(theirs), 45_000);
  }
  const [who, answer] = existsSync(theirs) ? said(theirs) : ['', `nothing: ${how}`];
  kit.check('a second person asked, not the first', who.toLowerCase().endsWith(other) && who !== me, how);
  // What was opened is never printed, not even here.
  kit.check('Windows refuses to open it for them', answer.startsWith('refused '), answer.replace(/^(opened) .*/s, '$1')); // prettier-ignore
  if (answer.startsWith('refused ')) process.stdout.write(`     Windows said to them: ${answer.slice(8)}\n`);
} finally {
  run('schtasks', '/delete', '/f', '/tn', other);
  run('net', 'user', other, '/delete');
  rmSync(shared, { recursive: true, force: true });
}
await kit.again();
await kit.end();
