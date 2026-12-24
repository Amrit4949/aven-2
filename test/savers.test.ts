import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Saver } from '../src/app/state/saver';
import { allSaved, flushAll, keepAside, keepSetting, noted, unkeptSettings } from '../src/app/state/savers';

/** A pretend main process: each call waits here until the test answers it. */
let calls: { args: unknown[]; ok: () => void; fail: () => void }[] = [];
let aside: string[] = [];
beforeEach(() => {
  vi.useFakeTimers();
  calls = [];
  aside = [];
  const aven = {
    call: (_name: string, args: unknown[]) =>
      new Promise((ok, no) => {
        calls.push({ args, ok: () => ok(undefined), fail: () => no(new Error('[locked] held')) });
      }),
    ask: async (_name: string, args: unknown[]) => {
      aside.push(String(args[0]));
    },
  };
  vi.stubGlobal('window', { aven });
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('what is typed on Home', () => {
  it('stays known as not written while it is being tried again', async () => {
    void keepSetting('scratchPad', 'words');
    calls[0]!.fail();
    await vi.advanceTimersByTimeAsync(3100);
    expect(calls).toHaveLength(2); // the second try is on its way
    expect(unkeptSettings()).toEqual({ scratchPad: 'words' });
    expect(allSaved()).toBe(false);
    calls[1]!.ok();
    await vi.advanceTimersByTimeAsync(1);
    expect(unkeptSettings()).toEqual({});
    expect(await flushAll()).toBe(true);
  });
  it('is tried again with the newest words, also when the older try answers last', async () => {
    void keepSetting('quickNote', 'one');
    calls[0]!.fail();
    await vi.advanceTimersByTimeAsync(3100);
    void keepSetting('quickNote', 'two');
    calls[1]!.ok();
    await vi.advanceTimersByTimeAsync(1);
    expect(unkeptSettings()).toEqual({ quickNote: 'two' });
    calls[2]!.ok();
    await vi.advanceTimersByTimeAsync(1);
    expect(allSaved()).toBe(true);
  });
});

describe('words kept aside at closing', () => {
  const failing = (id: string, unsaved?: () => never) => {
    const saver: Saver = new Saver({
      rev: 1,
      onState: () => noted(id, { saver, notebookId: 'inbox' }),
      refused: async () => 1,
      save: async () => {
        throw new Error('[full] no room');
      },
    });
    saver.change({ title: id });
    if (unsaved) saver.unsaved = unsaved;
  };
  it('one that cannot be read does not stop the others, and is not called kept', async () => {
    failing('a', () => {
      throw new Error('no words');
    });
    failing('b');
    expect(await flushAll()).toBe(false);
    expect(await keepAside()).toBe(false);
    expect(aside).toEqual(['b']);
  });
});
