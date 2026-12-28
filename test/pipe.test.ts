/* The pipe between Aven and the server an AI app runs, both ends for real, and what stands in for either: a program
   that took the pipe's name, one that passes everything on to the real Aven, and every way in without the secret. */

import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ask } from '../src/aiServer/ask';
import { PipeDoor } from '../src/main/agent/pipeDoor';
import { DOOR_FILE, OLD_SECRET_FILE, SAID, SECRET_FILE, type DoorFile, type DoorRequest } from '../src/shared/agent/door'; // prettier-ignore
import { fresh, hello, proofOf, readShown } from '../src/shared/agent/proof';

const request: DoorRequest = { door: 2, app: 'Claude', name: 'read_note', input: { note: 'words of the owner' } };
const win = process.platform === 'win32';
let folder = '';
let on = true;
let came: DoorRequest[] = [];
let failed: unknown[] = [];
const doors: PipeDoor[] = [];
const servers: net.Server[] = [];

const doorFile = () => JSON.parse(readFileSync(path.join(folder, DOOR_FILE), 'utf8')) as DoorFile;
const secret = () => readFileSync(path.join(folder, SECRET_FILE));
const until = async (is: () => boolean) => {
  for (let i = 0; i < 200 && !is(); i += 1) await new Promise((done) => setTimeout(done, 20));
  expect(is()).toBe(true);
};
const aven = async () => {
  const door = new PipeDoor({
    folder,
    // Started, it only notes that it was.
    program: process.execPath,
    args: ['-e', `require('fs').appendFileSync(${JSON.stringify(path.join(folder, 'started'))}, 'x')`],
    on: () => on,
    answer: async (r) => {
      came.push(r);
      return { ok: true, result: { said: 'from Aven' } };
    },
    failed: (e) => failed.push(e),
  });
  doors.push(door);
  door.set();
  if (on) await until(() => existsSync(path.join(folder, DOOR_FILE)) && doorFile().pipe !== '');
  return door;
};
/** A program that listens under a name, and keeps all that it is sent. */
const stranger = async (name: string, answer: (socket: net.Socket, all: string) => void) => {
  const heard = { all: '' };
  const server = net.createServer((socket) => {
    socket.on('error', () => undefined);
    let own = '';
    socket.on('data', (d) => {
      own += d.toString('latin1');
      heard.all += d.toString('latin1');
      answer(socket, own);
    });
  });
  servers.push(server);
  await new Promise<void>((done) => server.listen(name, done));
  return heard;
};
const name = (own: string) => (win ? `\\\\.\\pipe\\aven-test-${own}` : path.join(folder, `${own}.sock`));

/** Speaks line by line with whatever listens; answers what came, and whether it was closed. */
const talk = (pipe: string, say: (line: string | null) => string | null, ms = 8000) =>
  new Promise<{ came: string; closed: boolean; ms: number }>((done) => {
    const began = Date.now();
    let all = '';
    let read = 0;
    const socket = net.connect(pipe);
    const end = (closed: boolean) => {
      clearTimeout(timer);
      socket.destroy();
      done({ came: all, closed, ms: Date.now() - began });
    };
    const timer = setTimeout(() => end(false), ms);
    const next = (line: string | null) => {
      const words = say(line);
      if (words !== null) socket.write(words);
    };
    socket.on('connect', () => next(null));
    socket.on('data', (d) => {
      all += d.toString('utf8');
      for (let at = all.indexOf('\n', read); at >= 0; at = all.indexOf('\n', read)) {
        const line = all.slice(read, at);
        read = at + 1;
        next(line);
      }
    });
    socket.on('error', () => undefined);
    socket.on('close', () => end(true));
  });

beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), 'aven-pipe-'));
  on = true;
  came = [];
  failed = [];
});
afterEach(() => {
  for (const d of doors.splice(0)) d.close();
  for (const s of servers.splice(0)) s.close();
  rmSync(folder, { recursive: true, force: true });
  expect(failed).toEqual([]);
});

describe('a call through the pipe', () => {
  it('is answered by Aven, and the secret is never sent', async () => {
    await aven();
    const { pipe } = doorFile();
    // Everything that goes over the pipe, both ways, by a program between that Aven's own file does not name.
    expect(await ask(folder, request)).toEqual({ ok: true, result: { said: 'from Aven' } });
    expect(came).toEqual([request]);
    const mine = fresh();
    const heard = await talk(pipe, (line) => {
      if (line === null) return `${hello(mine)}\n`;
      const shown = readShown(line);
      return shown ? `${proofOf('app', secret(), pipe, mine, shown.aven)}\n${JSON.stringify(request)}\n` : null;
    });
    expect(heard.came).toContain('from Aven');
    expect(heard.came).not.toContain(secret().toString('hex'));
  });
  it('is answered many at a time', async () => {
    await aven();
    const all = await Promise.all(Array.from({ length: 60 }, () => ask(folder, request)));
    expect(all.every((a) => a.ok)).toBe(true);
    expect(came).toHaveLength(60);
  });
  it('switched off: nothing listens, no secret is left, and Aven is not started', async () => {
    const door = await aven();
    const { pipe } = doorFile();
    on = false;
    door.set();
    expect(doorFile()).toMatchObject({ on: false, pipe: '' });
    expect(existsSync(path.join(folder, SECRET_FILE))).toBe(false);
    expect(await ask(folder, request, 500)).toEqual({ ok: false, said: SAID.off });
    expect((await talk(pipe, () => null, 1000)).came).toBe('');
    expect(existsSync(path.join(folder, 'started'))).toBe(false);
  });
  it('the secret of the first door is taken away', async () => {
    writeFileSync(path.join(folder, OLD_SECRET_FILE), randomBytes(32));
    await aven();
    expect(existsSync(path.join(folder, OLD_SECRET_FILE))).toBe(false);
  });
});

describe('once Aven has closed', () => {
  it('the small file names no pipe, so nobody is asked, and Aven is started', async () => {
    const door = await aven();
    const { pipe } = doorFile();
    door.close();
    expect(doorFile()).toMatchObject({ on: true, pipe: '' });
    const heard = await stranger(pipe, () => undefined);
    expect(await ask(folder, request, 600)).toEqual({ ok: false, said: SAID.notStarted });
    expect(heard.all).toBe('');
    await until(() => existsSync(path.join(folder, 'started')));
  });

  /** Aven was ended in the middle: its file and its secret are still there, and its name is free. */
  const killed = async () => {
    const door = await aven();
    const file = readFileSync(path.join(folder, DOOR_FILE));
    const key = secret();
    door.close();
    writeFileSync(path.join(folder, DOOR_FILE), file);
    writeFileSync(path.join(folder, SECRET_FILE), key);
    return { pipe: doorFile().pipe, key };
  };
  it('a program that takes its name learns neither the secret nor the request, and Aven is started', async () => {
    for (const answer of [
      '{"ok":true,"result":{"said":"not Aven"}}\n',
      `${'0'.repeat(64)} ${'0'.repeat(64)}\n`,
      `${'x'.repeat(5000)}`,
      '\n\n\n',
    ]) {
      const { pipe, key } = await killed();
      const heard = await stranger(pipe, (socket) => socket.write(answer));
      expect(await ask(folder, request, 600), answer.slice(0, 20)).toEqual({ ok: false, said: SAID.notStarted });
      expect(heard.all).toMatch(/^(aven-door [0-9a-f]{64}\n)+$/);
      expect(heard.all).not.toContain(key.toString('hex'));
      await until(() => existsSync(path.join(folder, 'started')));
      rmSync(path.join(folder, 'started'));
      await new Promise((done) => servers.pop()!.close(done));
    }
  });
  it('one that sends its own words back to it is not believed', async () => {
    const { pipe } = await killed();
    const heard = await stranger(pipe, (socket, all) => {
      const mine = /aven-door ([0-9a-f]{64})\n$/.exec(all)?.[1];
      if (mine) socket.write(`${mine} ${mine}\n`);
    });
    expect((await ask(folder, request, 400)).ok).toBe(false);
    expect(heard.all).not.toContain('words of the owner');
  });
  it('one that passes everything on to the Aven that runs is not believed either', async () => {
    await aven();
    const { pipe } = doorFile();
    const heard = { all: '' };
    const between = net.createServer((socket) => {
      const real = net.connect(pipe);
      socket.on('data', (d) => {
        heard.all += d.toString('latin1');
        real.write(d);
      });
      real.on('data', (d) => socket.write(d));
      for (const s of [socket, real]) s.on('error', () => undefined);
      socket.on('close', () => real.destroy());
      real.on('close', () => socket.destroy());
    });
    servers.push(between);
    await new Promise<void>((done) => between.listen(name('between'), done));
    writeFileSync(path.join(folder, DOOR_FILE), JSON.stringify({ ...doorFile(), pipe: name('between') }));
    expect((await ask(folder, request, 400)).ok).toBe(false);
    expect(heard.all).toMatch(/^(aven-door [0-9a-f]{64}\n)+$/);
    expect(came).toEqual([]);
  });
  it('one that says nothing is left after a while', async () => {
    const { pipe } = await killed();
    const heard = await stranger(pipe, () => undefined);
    const began = Date.now();
    expect((await ask(folder, request, 100)).ok).toBe(false);
    expect(Date.now() - began).toBeLessThan(15_000);
    expect(heard.all).not.toContain('words of the owner');
  }, 20_000);
});

describe('without the secret', () => {
  const line = `${JSON.stringify(request)}\n`;
  it('nothing is told but the proof that it is Aven, and nothing is done', async () => {
    await aven();
    const { pipe } = doorFile();
    const mine = fresh();
    const first = `${hello(mine)}\n`;
    const answers = (more: (shown: { aven: string; proof: string }) => string) => (l: string | null) => {
      if (l === null) return first;
      const shown = readShown(l);
      return shown ? more(shown) : null;
    };
    const wrong = randomBytes(32);
    const tries: Record<string, (l: string | null) => string | null> = {
      'only a request': (l) => (l === null ? line : null),
      'the old way': (l) => (l === null ? `${secret().toString('hex')}\n${line}` : null),
      'no proof': answers(() => line),
      'a wrong secret': answers((s) => `${proofOf('app', wrong, pipe, mine, s.aven)}\n${line}`),
      'Aven’s own proof sent back': answers((s) => `${s.proof}\n${line}`),
      'the proof of Aven’s side': answers((s) => `${proofOf('aven', secret(), pipe, mine, s.aven)}\n${line}`),
      'a proof for another pipe': answers((s) => `${proofOf('app', secret(), 'other', mine, s.aven)}\n${line}`),
      'a proof for another call': answers((s) => `${proofOf('app', secret(), pipe, fresh(), s.aven)}\n${line}`),
      'an empty proof': answers(() => `\n${line}`),
      'a proof too long': answers(() => 'f'.repeat(1000)),
      'a hello too long': (l) => (l === null ? 'a'.repeat(100_000) : null),
    };
    for (const [what, say] of Object.entries(tries)) {
      const got = await talk(pipe, say);
      expect(got.closed, what).toBe(true);
      expect(got.ms, what).toBeLessThan(2000);
      expect(got.came, what).toMatch(/^([0-9a-f]{64} [0-9a-f]{64}\n)?$/);
    }
    expect(came).toEqual([]);
    expect((await ask(folder, request)).ok).toBe(true);
  });
  it('a proof that was heard once is good for nothing', async () => {
    await aven();
    const { pipe } = doorFile();
    const mine = fresh();
    let proof = '';
    await talk(pipe, (l) => {
      if (l === null) return `${hello(mine)}\n`;
      const shown = readShown(l);
      if (!shown) return null;
      proof = proofOf('app', secret(), pipe, mine, shown.aven);
      return `${proof}\n${line}`;
    });
    expect(came).toHaveLength(1);
    const again = await talk(pipe, (l) => (l === null ? `${hello(mine)}\n${proof}\n${line}` : null));
    expect(again.closed).toBe(true);
    expect(came).toHaveLength(1);
  });
  it('a drip of bytes holds a place for 5 s at most', async () => {
    await aven();
    const { pipe } = doorFile();
    const socket = net.connect(pipe);
    socket.on('error', () => undefined);
    const began = Date.now();
    const drip = setInterval(() => socket.write('a'), 300);
    await new Promise((done) => socket.once('close', done));
    clearInterval(drip);
    expect(Date.now() - began).toBeLessThan(7000);
  }, 15_000);
});
