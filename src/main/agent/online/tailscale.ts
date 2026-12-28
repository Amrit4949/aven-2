/* The owner's address through Tailscale's Funnel, with Tailscale's own command and nothing else of its settings.

   The funnel is run in the foreground (without "--bg"): it then lives exactly as long as that command, which is a child
   of Aven. Quit, a crash, being ended or removed: the address closes with it, and Tailscale keeps no setting of it.
   The command's forms are from Tailscale's source (cmd/tailscale/cli, version 1.106.8):
     tailscale status --json --peers=false
     tailscale funnel status --json
     tailscale funnel --https=443 http://127.0.0.1:<port> */

import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import type { Funnel, Trouble } from './door';

export interface Command {
  file: string;
  args: string[];
  env?: NodeJS.ProcessEnv;
}

/** Where Tailscale's command is, if it is installed. A test names a stand-in (a script Aven runs as Node), and without
    one there is none: a test must never touch a real Tailscale. */
export function tailscaleCommand(env: NodeJS.ProcessEnv, platform: NodeJS.Platform = process.platform): Command | null {
  if (env.AVEN_PROFILE) {
    const script = env.AVEN_TAILSCALE;
    return script ? { file: process.execPath, args: [script], env: { ...env, ELECTRON_RUN_AS_NODE: '1' } } : null;
  }
  // Only where its installer puts it: nothing that stands first on the path by another name.
  const places =
    platform === 'win32'
      ? [env.ProgramW6432, env.ProgramFiles, env['ProgramFiles(x86)']]
          .filter((p): p is string => Boolean(p))
          .map((p) => path.join(p, 'Tailscale', 'tailscale.exe'))
      : ['/usr/bin/tailscale', '/usr/local/bin/tailscale'];
  const file = places.find((p) => existsSync(p));
  return file ? { file, args: [] } : null;
}

const GET = 'https://tailscale.com/download';
const NOT_THERE: Trouble = {
  trouble: 'Tailscale is not installed on this computer. Get it free from Tailscale, sign in, then press Go online again.', // prettier-ignore
  link: GET,
};
const STATES: Record<string, string> = {
  NeedsLogin: 'Tailscale is not signed in. Open Tailscale, sign in, then press Go online again.',
  NoState: 'Tailscale is not signed in. Open Tailscale, sign in, then press Go online again.',
  Stopped: 'Tailscale is switched off. Switch it on, then press Go online again.',
  Starting: 'Tailscale is still starting. Try again in a moment.',
  NeedsMachineAuth: 'Tailscale waits for this computer to be approved in your Tailscale account.',
};
export const PORT_TAKEN = 'Something else on this computer already uses Tailscale’s address (port 443). Aven leaves it as it is.'; // prettier-ignore

/** Tailscale's own pages only, from what its command says. */
export const tailscaleLink = (text: string): string | null =>
  /https:\/\/(login\.)?tailscale\.com\/[A-Za-z0-9/_\-.?=&%#]*/.exec(text)?.[0] ?? null;

/** Why the funnel command ended, in words of Aven's. */
function ended(said: string): Trouble {
  const link = tailscaleLink(said);
  if (/HTTPS must be enabled/i.test(said)) return { trouble: 'Tailscale asks you to switch HTTPS certificates on for your account first.', link: link ?? 'https://tailscale.com/s/https' }; // prettier-ignore
  if (/node attribute not set|funnel.*not (available|enabled)/i.test(said)) return { trouble: 'Tailscale does not allow Funnel for your account yet. Allow it on its page, then press Go online again.', link: link ?? 'https://tailscale.com/s/no-funnel' }; // prettier-ignore
  if (/already (serving|exists)/i.test(said)) return { trouble: PORT_TAKEN, link: null };
  return { trouble: 'Tailscale could not open the address.', link };
}

/** Whether port 443 is in use in Tailscale's settings, by a funnel or serve of this or any session. */
export function uses443(config: unknown): boolean {
  if (!config || typeof config !== 'object') return false;
  const { TCP, Foreground } = config as { TCP?: Record<string, unknown>; Foreground?: Record<string, unknown> };
  if (TCP && Object.hasOwn(TCP, '443')) return true;
  return Object.values(Foreground ?? {}).some(uses443);
}

export interface FunnelTimes {
  ask: number;
  open: number;
}

export function makeFunnel(command: () => Command | null, times: FunnelTimes = { ask: 15_000, open: 30_000 }): Funnel {
  let child: ChildProcess | null = null;

  const run = (cmd: Command, args: string[]) =>
    new Promise<{ code: number; out: string }>((done) => {
      execFile(cmd.file, [...cmd.args, ...args], { env: cmd.env, timeout: times.ask, windowsHide: true, maxBuffer: 8 * 1024 * 1024 }, (error, stdout, stderr) => done({ code: error ? 1 : 0, out: error ? `${stdout}\n${stderr}` : String(stdout) })); // prettier-ignore
    });

  const close = () => {
    const had = child;
    child = null;
    had?.removeAllListeners('exit');
    had?.kill();
  };

  return {
    close,

    async find() {
      const cmd = command();
      if (!cmd) return NOT_THERE;
      const status = await run(cmd, ['status', '--json', '--peers=false']);
      let read: { BackendState?: string; Self?: { DNSName?: string } };
      try {
        read = JSON.parse(status.out) as typeof read;
      } catch {
        return { trouble: 'Tailscale is not running. Open Tailscale and sign in, then press Go online again.', link: null }; // prettier-ignore
      }
      if (read.BackendState !== 'Running')
        return { trouble: STATES[read.BackendState ?? ''] ?? 'Tailscale is not connected.', link: tailscaleLink(status.out) }; // prettier-ignore
      const name = (read.Self?.DNSName ?? '').replace(/\.$/, '').toLowerCase();
      if (!name) return { trouble: 'Tailscale gives this computer no name. Switch MagicDNS on in your Tailscale account.', link: 'https://login.tailscale.com/admin/dns' }; // prettier-ignore
      // Another's funnel or serve on the port is never written over.
      const serving = await run(cmd, ['funnel', 'status', '--json']);
      let config: unknown = null;
      try {
        config = JSON.parse(serving.out.trim() || 'null');
      } catch {
        return { trouble: 'Tailscale could not say what it serves already.', link: null };
      }
      if (uses443(config)) {
        // A funnel of Aven's own that was just closed stays in the list for a moment.
        await new Promise((done) => setTimeout(done, 1000));
        const again = await run(cmd, ['funnel', 'status', '--json']);
        try {
          if (uses443(JSON.parse(again.out.trim() || 'null'))) return { trouble: PORT_TAKEN, link: null };
        } catch {
          return { trouble: PORT_TAKEN, link: null };
        }
      }
      return { name };
    },

    open(port, dropped) {
      close();
      const cmd = command();
      if (!cmd) return Promise.resolve(NOT_THERE);
      return new Promise((done) => {
        const target = `http://127.0.0.1:${port}`;
        const running = spawn(cmd.file, [...cmd.args, 'funnel', '--https=443', target], {
          env: cmd.env,
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true,
        });
        child = running;
        let said = '';
        let settled = false;
        const settle = (result: { ok: true } | Trouble) => {
          if (settled) return;
          settled = true;
          clearTimeout(late);
          if (!('ok' in result)) close();
          done(result);
        };
        const late = setTimeout(() => settle({ trouble: 'Tailscale did not open the address in time.', link: tailscaleLink(said) }), times.open); // prettier-ignore
        const hear = (piece: Buffer) => {
          if (settled) return;
          said = (said + piece.toString('utf8')).slice(-16_000);
          if (said.includes('Available on the internet:') && said.includes(target)) return settle({ ok: true });
          // It waits for the owner to allow Funnel on Tailscale's page.
          const allow = /https:\/\/login\.tailscale\.com\/[^\s]+(?=\s)/.exec(said)?.[0];
          if (allow) settle({ trouble: 'Tailscale asks you to allow Funnel for this computer. Open its page, allow it, then press Go online again.', link: tailscaleLink(allow) }); // prettier-ignore
        };
        running.stdout?.on('data', hear);
        running.stderr?.on('data', hear);
        running.on('error', () => settle(NOT_THERE));
        running.on('exit', () => {
          if (child === running) child = null;
          if (!settled) settle(ended(said));
          else dropped();
        });
      });
    },
  };
}
