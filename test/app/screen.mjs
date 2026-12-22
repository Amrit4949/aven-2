/* Windows only: a picture of the whole screen, for what is not part of the page (the window's buttons, the taskbar). */
import { spawnSync } from 'node:child_process';

/** Runs a few lines of PowerShell. They read their values from the environment, so no path needs quoting. */
export const powershell = (script, env = {}) =>
  spawnSync(
    'powershell',
    [
      '-NoProfile',
      '-Command',
      `$ErrorActionPreference = 'Stop'
      Add-Type -AssemblyName System.Windows.Forms, System.Drawing
      ${script}`,
    ],
    { encoding: 'utf8', timeout: 60_000, env: { ...process.env, ...env } },
  );

/** Puts the whole screen into `file`. Answers with what went wrong, or nothing. */
export function screenTo(file) {
  const run = powershell(
    `$area = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
    $map = New-Object System.Drawing.Bitmap $area.Width, $area.Height
    [System.Drawing.Graphics]::FromImage($map).CopyFromScreen($area.Location, [System.Drawing.Point]::Empty, $area.Size)
    $map.Save($env:AVEN_SHOT)`,
    { AVEN_SHOT: file },
  );
  return run.status === 0 ? '' : String(run.error ?? run.stderr);
}
