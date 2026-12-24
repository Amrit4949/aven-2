import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NoteChange, SaveResult } from '../src/main/library/library';
import type { NoteDoc } from '../src/shared/doc/types';
import { Saver, type SaveState } from '../src/app/state/saver';

const doc = (text: string): NoteDoc => ({
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});
const words = (c: NoteChange) => c.doc?.content[0]?.content?.[0]?.text;

/** A pretend library that takes 50 ms to save. */
function make(answer: (n: number) => 'ok' | 'fail' | 'newer' = () => 'ok') {
  const saved: { words: string | undefined; title: string | undefined; rev: number }[] = [];
  const kept: NoteChange[] = [];
  const states: SaveState[] = [];
  let inside = 0;
  let calls = 0;
  const saver = new Saver({
    rev: 1,
    onState: (s) => states.push(s),
    refused: async (c) => {
      kept.push(c);
      return 9;
    },
    save: async (change, rev): Promise<SaveResult> => {
      inside += 1;
      expect(inside).toBe(1); // never two at once
      await new Promise((r) => setTimeout(r, 50));
      inside -= 1;
      calls += 1;
      const a = answer(calls);
      if (a === 'fail') throw new Error('disk full');
      if (a === 'newer') return { ok: false, reason: 'newer-copy', rev: rev + 1 };
      saved.push({ words: words(change), title: change.title, rev });
      return { ok: true, rev: rev + 1, updatedAt: 0 };
    },
  });
  return { saver, saved, kept, states };
}

describe('saving what is typed', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('saves once, 400 ms after the last key', async () => {
    const t = make();
    for (const w of ['a', 'ab', 'abc']) {
      t.saver.change({ doc: () => doc(w) });
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(t.saved).toEqual([]);
    await vi.advanceTimersByTimeAsync(400);
    expect(t.saved.map((s) => s.words)).toEqual(['abc']);
    expect(t.states.at(-1)).toBe('saved');
  });
  it('does not wait for ever while someone types without a pause', async () => {
    const t = make();
    for (let i = 0; i < 40; i += 1) {
      t.saver.change({ doc: () => doc(`w${i}`) });
      await vi.advanceTimersByTimeAsync(100);
    }
    expect(t.saved.length).toBeGreaterThanOrEqual(1);
    await vi.advanceTimersByTimeAsync(3000);
    expect(t.saved.at(-1)?.words).toBe('w39');
  });
  it('keeps the words of the note they were typed in, even when another note is opened at once', async () => {
    let onScreen = doc('note one');
    const t = make();
    t.saver.change({ doc: () => onScreen });
    const done = t.saver.flush();
    onScreen = doc('note two');
    await vi.advanceTimersByTimeAsync(200);
    await done;
    expect(t.saved.map((s) => s.words)).toEqual(['note one']);
  });
  it('typing during a save is saved after it, on the new revision', async () => {
    const t = make();
    t.saver.change({ title: 'A' });
    void t.saver.flush();
    t.saver.change({ doc: () => doc('more') });
    await vi.advanceTimersByTimeAsync(1000);
    expect(t.saved).toEqual([
      { words: undefined, title: 'A', rev: 1 },
      { words: 'more', title: undefined, rev: 2 },
    ]);
  });
  it('a failed save is tried again, with what was typed since', async () => {
    const t = make((n) => (n < 3 ? 'fail' : 'ok'));
    t.saver.change({ title: 'A', doc: () => doc('one') });
    await vi.advanceTimersByTimeAsync(500);
    expect(t.states.at(-1)).toBe('trouble');
    t.saver.change({ doc: () => doc('two') });
    await vi.advanceTimersByTimeAsync(9000);
    expect(t.saved).toEqual([{ words: 'two', title: 'A', rev: 1 }]);
    expect(t.states.at(-1)).toBe('saved');
  });
  it('never writes over a newer copy: the words are kept beside it', async () => {
    const t = make((n) => (n === 1 ? 'newer' : 'ok'));
    t.saver.change({ doc: () => doc('mine') });
    await vi.advanceTimersByTimeAsync(1000);
    expect(t.kept.map(words)).toEqual(['mine']);
    t.saver.change({ doc: () => doc('next') });
    await vi.advanceTimersByTimeAsync(1000);
    expect(t.saved).toEqual([{ words: 'next', title: undefined, rev: 9 }]);
  });
  it('words typed while the second try is on its way are saved too, without another key', async () => {
    const t = make((n) => (n === 1 ? 'fail' : 'ok'));
    t.saver.change({ title: 'one' });
    await vi.advanceTimersByTimeAsync(3470); // the first try failed; the second has begun and not ended
    t.saver.change({ title: 'two' });
    await vi.advanceTimersByTimeAsync(2000);
    expect(t.saved.map((s) => s.title)).toEqual(['one', 'two']);
    expect(t.states.at(-1)).toBe('saved');
  });
  it('a save that fails never writes older words over newer ones that were waiting behind it', async () => {
    const t = make((n) => (n === 1 ? 'fail' : 'ok'));
    t.saver.change({ doc: () => doc('one') });
    void t.saver.flush();
    t.saver.change({ doc: () => doc('two') });
    void t.saver.flush(); // waits behind the save that is about to fail
    await vi.advanceTimersByTimeAsync(10_000);
    expect(t.saved.at(-1)?.words).toBe('two');
    expect(t.saved.map((s) => s.words)).not.toContain('one');
    expect(t.states.at(-1)).toBe('saved');
  });
});
