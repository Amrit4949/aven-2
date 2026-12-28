/* On Windows: who may open the pipe as Node makes it, whether it can be reached as from another computer, and who may
   read the file of the secret. Asked of Windows itself. People are told by what they are, never by name. */
import { spawnSync } from 'node:child_process';

const WHO = {
  'S-1-1-0': 'everyone',
  'S-1-5-7': 'nameless',
  'S-1-5-11': 'signed in',
  'S-1-5-18': 'the system',
  'S-1-5-32-544': 'administrators',
  'S-1-5-32-545': 'users',
};
const ANYBODY = ['everyone', 'nameless', 'signed in', 'users', 'somebody else'];

const SCRIPT = `
$ErrorActionPreference = 'Stop'
$me = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
'me|' + $me + '|'
$name = $env:AVEN_PIPE -replace '^\\\\\\\\\\.\\\\pipe\\\\', ''
$sid = [Security.Principal.SecurityIdentifier]
try {
  $want = [IO.Pipes.PipeAccessRights]::ReadWrite -bor [IO.Pipes.PipeAccessRights]::ReadPermissions
  $c = New-Object IO.Pipes.NamedPipeClientStream('.', $name, $want, [IO.Pipes.PipeOptions]::None, [Security.Principal.TokenImpersonationLevel]::Anonymous, [IO.HandleInheritability]::None)
  $c.Connect(3000)
  foreach ($r in $c.GetAccessControl().GetAccessRules($true, $true, $sid)) { 'pipe|' + $r.IdentityReference.Value + '|' + [int]$r.PipeAccessRights + ' ' + $r.PipeAccessRights }
  $c.Dispose()
} catch { 'pipe-failed||' + $_.Exception.GetType().Name }
try {
  $c = New-Object IO.Pipes.NamedPipeClientStream('127.0.0.1', $name, [IO.Pipes.PipeDirection]::InOut)
  $c.Connect(3000)
  'far||reached'
  $c.Dispose()
} catch { 'far||' + $_.Exception.GetType().Name }
foreach ($r in (Get-Acl -LiteralPath $env:AVEN_KEY).GetAccessRules($true, $true, $sid)) { 'key|' + $r.IdentityReference.Value + '|' + $r.FileSystemRights }
`;

/** Write (2) and "one more end of this name" (4) of a pipe's rights. */
const CHANGES = 2 | 4;

export function doorRights({ pipe, key, check, owned }) {
  const encoded = Buffer.from(SCRIPT, 'utf16le').toString('base64');
  const r = spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-EncodedCommand', encoded], { encoding: 'utf8', env: { ...process.env, AVEN_PIPE: pipe, AVEN_KEY: key }, timeout: 60_000 }); // prettier-ignore
  const rows = r.stdout.split(/\r?\n/).filter(Boolean).map((l) => l.split('|')); // prettier-ignore
  const me = rows.find(([what]) => what === 'me')?.[1];
  const who = (id) => (id === me ? 'the owner' : (WHO[id] ?? 'somebody else'));
  const of = (what) => rows.filter(([w]) => w === what).map(([, id, rights]) => ({ who: who(id), rights }));
  const tell = (list) => list.map((x) => `${x.who}: ${x.rights}`).join('; ') || 'nothing learnt';
  process.stdout.write(`     the pipe may be opened by: ${tell(of('pipe'))}\n`);
  process.stdout.write(`     by way of the network, as the owner: ${rows.find(([w]) => w === 'far')?.[2] ?? 'not tried'}\n`); // prettier-ignore
  process.stdout.write(`     the secret's file may be read by: ${tell(of('key'))}\n`);
  check(
    'nobody but the owner, the system and administrators may write to the pipe or make one of its name',
    of('pipe').length > 0 && !of('pipe').some((x) => ANYBODY.includes(x.who) && parseInt(x.rights, 10) & CHANGES),
    `${tell(of('pipe'))} ${rows.find(([w]) => w === 'pipe-failed')?.[2] ?? ''}`,
  );
  // A scratch folder of GitHub's machine has other rights than the owner's own folders.
  if (owned) check('nobody else may read the secret’s file', of('key').length > 0 && !of('key').some((x) => ANYBODY.includes(x.who)), tell(of('key'))); // prettier-ignore
}
