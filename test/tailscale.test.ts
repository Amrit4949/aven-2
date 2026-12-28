/* Tailscale's Funnel, against a stand-in command that answers as Tailscale's source says it does: what Aven runs, what
   it says in plain words, and that closing ends the command (and with it the address). The real Tailscale is tried only
   on the owner's computer. */

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeFunnel, PORT_TAKEN, tailscaleCommand, uses443 } from '../src/main/agent/online/tailscale';

const script = fileURLToPath(new URL('./fixtures/fakeTailscale.mjs', import.meta.url));
let dir: string;
let file: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(process.env.SCRATCH ?? tmpdir(), 'ts-'));
  file = path.join(dir, 'state.json');
});
afterEach(() => rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));

const funnelWith = (state: object, open = 5000) => {
  writeFileSync(file, JSON.stringify(state));
  const env = { ...process.env, AVEN_PROFILE: dir, AVEN_TAILSCALE: script, FAKE_TAILSCALE: file };
  return makeFunnel(() => tailscaleCommand(env), { ask: 10_000, open });
};
const ran = () => readFileSync(`${file}.log`, 'utf8').trim().split('\n').map((l) => JSON.parse(l) as string[]); // prettier-ignore
const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const until = async (test: () => boolean) => {
  for (let i = 0; i < 100 && !test(); i += 1) await new Promise((done) => setTimeout(done, 50));
  return test();
};

describe('where the command is', () => {
  it('in a test, only a stand-in that the test names', () => {
    expect(tailscaleCommand({ AVEN_PROFILE: 'x' })).toBeNull();
    expect(tailscaleCommand({ AVEN_PROFILE: 'x', AVEN_TAILSCALE: 'f.mjs' })).toMatchObject({ args: ['f.mjs'] });
  });
  it('else only where Tailscale installs it, never by the path', () => {
    expect(tailscaleCommand({ ProgramFiles: path.join(dir, 'none'), PATH: dir, AVEN_TAILSCALE: 'f.mjs' }, 'win32')).toBeNull(); // prettier-ignore
  });
});

describe('going online', () => {
  it('runs the funnel in the foreground for Aven’s port only, and ends it on closing', async () => {
    const funnel = funnelWith({});
    expect(await funnel.find()).toEqual({ name: 'aven-test.tail1234.ts.net' });
    expect(await funnel.open(45678, () => undefined)).toEqual({ ok: true });
    expect(ran()).toEqual([
      ['status', '--json', '--peers=false'],
      ['funnel', 'status', '--json'],
      ['funnel', '--https=443', 'http://127.0.0.1:45678'],
    ]);
    const pid = Number(readFileSync(`${file}.pid`, 'utf8'));
    expect(alive(pid)).toBe(true);
    funnel.close();
    expect(await until(() => !alive(pid))).toBe(true);
    // Never "--bg", "reset" or "off": nothing of Tailscale's settings is changed or kept.
    expect(
      ran()
        .flat()
        .filter((a) => ['--bg', 'reset', 'off', 'up', 'set'].includes(a)),
    ).toEqual([]);
  });

  it('says it when the address closes by itself', async () => {
    const funnel = funnelWith({ funnel: 'exit' });
    let dropped = 0;
    expect(await funnel.open(45678, () => (dropped += 1))).toEqual({ ok: true });
    expect(await until(() => dropped === 1)).toBe(true);
  });

  it('asks the owner to allow Funnel with Tailscale’s own link', async () => {
    const funnel = funnelWith({ funnel: 'allow' });
    expect(await funnel.open(1234, () => undefined)).toEqual({ trouble: expect.stringMatching(/allow Funnel/), link: 'https://login.tailscale.com/f/funnel?node=nMadeUp' }); // prettier-ignore
  });

  it.each([
    ['https', /HTTPS certificates/, 'https://tailscale.com/s/https.'],
    ['noattr', /does not allow Funnel/, 'https://tailscale.com/s/no-funnel.'],
  ])('says in plain words what "%s" means', async (mode, words, link) => {
    const funnel = funnelWith({ funnel: mode });
    expect(await funnel.open(1234, () => undefined)).toEqual({ trouble: expect.stringMatching(words), link });
  });

  it('gives up on a command that says nothing', async () => {
    const funnel = funnelWith({ funnel: 'silent' }, 500);
    expect(await funnel.open(1234, () => undefined)).toEqual({ trouble: expect.stringMatching(/in time/), link: null });
  });

  it.each([
    ['NeedsLogin', /not signed in/],
    ['Stopped', /switched off/],
  ])('says why it cannot when Tailscale is "%s"', async (backend, words) => {
    expect(await funnelWith({ backend }).find()).toMatchObject({ trouble: expect.stringMatching(words) });
  });

  it('without Tailscale says where to get it', async () => {
    const funnel = makeFunnel(() => null);
    expect(await funnel.find()).toMatchObject({ trouble: expect.stringMatching(/not installed/), link: 'https://tailscale.com/download' }); // prettier-ignore
  });

  it('never writes over what already uses port 443', async () => {
    for (const serving of [
      { TCP: { '443': { HTTPS: true } } },
      { Foreground: { abc: { TCP: { '443': { HTTPS: true } } } } },
    ]) {
      // prettier-ignore
      expect(await funnelWith({ serving }).find()).toEqual({ trouble: PORT_TAKEN, link: null });
    }
    expect(uses443({ TCP: { '8443': {} } })).toBe(false);
    expect(await funnelWith({ serving: { TCP: { '8443': {} } } }).find()).toMatchObject({ name: expect.any(String) });
  });
});
