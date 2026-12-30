/* When the Drive copy is written, and what it says of itself. The times are short here; their order is what counts. */

import { existsSync, renameSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Disk } from '../src/main/drive/disk';
import { Drive, type DriveTimes } from '../src/main/drive/drive';
import { copyWords, type CopyState } from '../src/shared/drive';
import { doc, failing, Kit, shakyDisk } from './fixtures/copyKit';

let kit: Kit;
let drive: Drive | null = null;
beforeEach(async () => {
  kit = new Kit();
  await kit.start();
});
afterEach(async () => {
  drive?.stop();
  await wait(30);
  drive = null;
  kit.close();
});
const wait = (ms: number) =>
  new Promise((done) => {
    setTimeout(done, ms);
  });
async function until(yes: () => boolean, ms = 4000): Promise<void> {
  for (const end = Date.now() + ms; !yes(); await wait(5)) if (Date.now() > end) throw new Error('It never came');
}
const run = (times: Partial<DriveTimes> = {}, disk?: Disk) => {
  kit.lib.saveSetting('drive', { on: true, folder: kit.root });
  drive = new Drive(
    () => kit.lib,
    (e) => kit.failures.push(e),
    { quiet: 40, most: 400, folder: 60, full: 60, waits: [], rest: 0, ...times },
    disk,
  );
  return drive;
};
const there = (name: string) => existsSync(path.join(kit.root, 'Inbox', `${name}.md`));
const add = (title: string) => kit.lib.createNote({ title, doc: doc(title) });

describe('when', () => {
  it('a moment after the last change, and not while one is typing', async () => {
    const d = run({ most: 60_000 });
    await until(() => d.state().doing === 'copied' && d.state().lastAt !== null && kit.lib.outbox().length === 0);
    add('A');
    for (let i = 0; i < 15; i += 1) {
      d.poke();
      await wait(8);
    }
    expect(there('A')).toBe(false);
    await until(() => there('A'));
  });

  it('at the latest some time after the first change, also while one goes on typing', async () => {
    const d = run({ quiet: 300, most: 500 });
    await d.now();
    add('A');
    const began = Date.now();
    while (!there('A') && Date.now() - began < 4000) {
      d.poke();
      await wait(10);
    }
    expect(there('A')).toBe(true);
    expect(Date.now() - began).toBeGreaterThan(450);
  });

  it('what was changed without a press is found by itself', async () => {
    const d = run({ most: 60 });
    await d.now();
    add('A'); // nobody tells
    await until(() => there('A'));
  });

  it('what the person pressed while a round goes on begins right after it, whatever is typed meanwhile', async () => {
    let first = true;
    const slow = shakyDisk(async (call) => {
      if (call !== 'write' || !first) return;
      first = false;
      await wait(300);
    });
    const d = run({ quiet: 3000, most: 60_000 }, slow);
    add('A');
    const round = d.now();
    await wait(50);
    kit.lib.copyAgain(); // "Compare and write"
    d.changed();
    await wait(50);
    d.poke(); // a word typed, or a picture read
    await round;
    const began = Date.now();
    await until(() => !kit.lib.allCopied('again').length && !kit.lib.outbox().length);
    expect(Date.now() - began).toBeLessThan(2000);
  });

  it('switched off it writes nothing, and off in the middle it stops', async () => {
    for (const name of ['A', 'B', 'C']) add(name);
    let writes = 0;
    const disk = shakyDisk((call) => {
      writes += Number(call === 'write');
      if (call === 'write' && writes === 4) kit.lib.saveSetting('drive', { on: false, folder: kit.root });
    });
    const d = run({}, disk);
    await d.now();
    expect(d.state()).toMatchObject({ doing: 'off', toGo: 0 });
    const left = kit.lib.outboxCount();
    expect(left).toBeGreaterThan(0);
    d.poke();
    await wait(120);
    expect(kit.lib.outboxCount()).toBe(left);
    expect(kit.failures).toEqual([]);
    kit.lib.saveSetting('drive', { on: true, folder: kit.root });
    d.poke();
    await until(() => ['A', 'B', 'C'].every(there));
  });

  it('closing in the middle of it is no error', async () => {
    for (let i = 0; i < 20; i += 1) add(`N${i}`);
    const d = run();
    const round = d.now();
    await wait(10);
    d.stop();
    kit.restart();
    await round;
    expect(kit.failures).toEqual([]);
  });
});

describe('when it cannot', () => {
  it('the folder is not there: it waits and looks, and goes on when it is back', async () => {
    const d = run({ most: 60_000 });
    await d.now();
    renameSync(kit.parent, path.join(kit.dir, 'away'));
    add('A');
    d.poke();
    await until(() => d.state().doing === 'waiting');
    const { since } = d.state();
    // Not for a moment does it say anything else, also while it looks again.
    for (let i = 0; i < 300; i += 1) {
      expect(d.state()).toMatchObject({ doing: 'waiting', since, toGo: 1 });
      await wait(1);
    }
    expect(existsSync(kit.parent)).toBe(false);
    renameSync(path.join(kit.dir, 'away'), kit.parent);
    await until(() => there('A') && d.state().doing === 'copied');
    expect(d.state()).toMatchObject({ toGo: 0, notes: 1 });
  });

  it('the disk is full: it stops, says so, and tries again', async () => {
    let full = true;
    const d = run(
      { most: 60_000 },
      shakyDisk((call) => {
        if (call === 'write' && full) throw failing('ENOSPC');
      }),
    );
    add('A');
    await d.now();
    expect(d.state()).toMatchObject({ doing: 'full', toGo: 1 });
    full = false;
    await until(() => there('A') && d.state().doing === 'copied');
  });
});

it('the words for it', () => {
  const at = new Date(2026, 11, 22, 14, 5).getTime();
  const say = (s: Partial<CopyState>) =>
    copyWords({
      doing: 'copied',
      since: at,
      notes: 412,
      pictures: 96,
      toGo: 0,
      lastAt: at,
      theirs: [],
      folder: 'x',
      inDrive: true,
      behind: false,
      missing: 0,
      ...s,
    });
  expect(say({}).what).toBe('Everything is copied. 412 notes, 96 pictures, last at 14:05.');
  expect(say({ toGo: 7 }).what).toBe('7 notes to go.');
  expect(say({ doing: 'writing', toGo: 1 }).what).toBe('1 note to go.');
  expect(say({ doing: 'waiting' }).what).toBe('Waiting for the folder since 14:05.');
  for (const doing of ['full', 'other', 'long', 'held', 'newer', 'trouble'] as const) {
    expect(say({ doing }).what).toMatch(/^[A-Z].+\.$/);
    expect(say({ doing }).todo).toMatch(/^[A-Z].+\.$/);
  }
});
