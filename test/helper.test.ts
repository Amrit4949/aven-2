/* The door of the helper: the key, one question at a time, and nothing sent while it is off. */

import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Gemini } from '../src/main/ai/gemini';
import { Helper, type HelperNeeds } from '../src/main/ai/helper';
import type { Library } from '../src/main/library/library';
import { readOldConfig } from '../src/main/old/key';
import { CannotRead } from '../src/main/old/types';
import { Secrets, testLocker } from '../src/main/secrets';
import { WORDING } from '../src/shared/ai';
import type { News } from '../src/shared/api';
// @ts-expect-error a test helper without types, used by the app tests too
import { startAi } from './fixtures/aiServer.mjs';

let ai: Awaited<ReturnType<typeof startAi>>;
let dir: string;
let settings: Record<string, unknown>;
let news: News[];
let needs: HelperNeeds;
let helper: Helper;
const typed = new Set<string>();

/** Made up anew at each run. */
const KEY = `made-up-${Math.random().toString(36).slice(2)}-${Date.now()}`;

/** A picture of one dot. */
const DOT = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'); // prettier-ignore

beforeEach(async () => {
  ai = await startAi();
  dir = mkdtempSync(path.join(tmpdir(), 'aven-helper-'));
  settings = {};
  news = [];
  typed.clear();
  writeFileSync(path.join(dir, 'a.png'), DOT);
  const library = {
    setting: (key: string) => settings[key],
    saveSetting: (key: string, value: unknown) => {
      settings[key] = value;
    },
    fileOf: (id: string) =>
      id === 'gif' ? { path: path.join(dir, 'a.png'), mime: 'image/gif' } : id === 'png' ? { path: path.join(dir, 'a.png'), mime: 'image/png' } : null, // prettier-ignore
    wordsTyped: (id: string) => typed.has(id),
  } as unknown as Library;
  needs = {
    secrets: new Secrets(path.join(dir, 'secrets.json'), testLocker()),
    library: () => library,
    gemini: new Gemini(`${ai.url}/v1beta/`, fetch),
    tell: (n) => news.push(n),
    oldKey: () => Promise.resolve(null),
  };
  helper = new Helper(needs);
});
afterEach(async () => {
  await ai.close();
  rmSync(dir, { recursive: true, force: true });
});

const ready = async () => {
  await helper.keep(KEY);
  settings.ai = { on: true, model: 'models/test-fast', language: 'same', read: WORDING };
};

describe('the key', () => {
  it('is kept as one word, and told to nobody', async () => {
    for (const wrong of ['', 'short', 'two words of a sentence', 42, `x${'y'.repeat(600)}`])
      expect(await helper.keep(wrong)).toBe('bad');
    expect(await helper.keep(`  ${KEY}\n`)).toBe('kept');
    expect(await needs.secrets.take('gemini')).toBe(KEY);
    expect(await helper.state()).toEqual({ key: true, canKeep: true });
    expect(readFileSync(path.join(dir, 'secrets.json'), 'utf8')).not.toContain(KEY);
    expect(JSON.stringify(settings)).not.toContain(KEY);
    await helper.forget();
    expect((await helper.state()).key).toBe(false);
  });

  it('is not kept where nothing can lock it, and Aven says so', async () => {
    const none = { ...testLocker(), can: () => Promise.resolve(false) };
    helper = new Helper({ ...needs, secrets: new Secrets(path.join(dir, 'none.json'), none) });
    expect(await helper.keep(KEY)).toBe('cannot');
    expect(await helper.old()).toBe('cannot');
    expect(await helper.state()).toEqual({ key: false, canKeep: false });
  });

  it('of the old Aven is taken, with its model only when none is chosen here', async () => {
    needs.oldKey = () => Promise.resolve({ key: KEY, model: 'test-old' });
    expect(await helper.old()).toBe('kept');
    expect(await needs.secrets.take('gemini')).toBe(KEY);
    expect(settings.ai).toEqual({ on: true, model: 'models/test-old', language: 'same', read: '' });
    settings.ai = { on: true, model: 'models/test-deep', language: 'hindi' };
    expect(await helper.old()).toBe('kept');
    expect(settings.ai).toEqual({ on: true, model: 'models/test-deep', language: 'hindi' });
    expect(JSON.stringify(settings)).not.toContain(KEY);
  });

  it('of the old Aven: each way there is none', async () => {
    expect(await helper.old()).toBe('none');
    for (const [why, answer] of [
      ['open', 'open'],
      ['none', 'none'],
      ['unreadable', 'unreadable'],
      ['barred', 'unreadable'],
    ] as const) {
      // prettier-ignore
      needs.oldKey = () => Promise.reject(new CannotRead(why));
      expect(await helper.old()).toBe(answer);
    }
    expect(needs.secrets.has('gemini')).toBe(false);
  });

  it('is read from the old settings as they are written', () => {
    expect(readOldConfig(JSON.stringify({ apiKey: ' k ', model: 'm', other: 1 }))).toEqual({ key: 'k', model: 'm' });
    expect(readOldConfig(JSON.stringify({ apiKey: 'k' }))).toEqual({ key: 'k', model: '' });
    for (const not of [null, '', 'no', '{}', JSON.stringify({ apiKey: '' }), JSON.stringify({ apiKey: 5 })])
      expect(readOldConfig(not)).toBeNull();
  });
});

describe('a question', () => {
  it('sends nothing without a key, without a model or while the helper is off', async () => {
    settings.ai = { read: WORDING };
    expect(await helper.ask({ id: '1', job: 'ask', text: 'W' })).toEqual({ ok: false, why: 'nokey' });
    await helper.keep(KEY);
    expect(await helper.ask({ id: '2', job: 'ask', text: 'W' })).toEqual({ ok: false, why: 'nomodel' });
    settings.ai = { on: false, model: 'models/test-fast' };
    expect(await helper.ask({ id: '3', job: 'ask', text: 'W' })).toEqual({ ok: false, why: 'stopped' });
    expect(ai.requests).toHaveLength(0);
  });

  it('of a kind that Aven does not know is not sent', async () => {
    await ready();
    for (const job of ['nonsense', '__proto__', '', undefined])
      expect(await helper.ask({ id: '1', job: job as never, text: 'W' })).toEqual({ ok: false, why: 'other' });
    expect(await helper.ask(null as never)).toEqual({ ok: false, why: 'other' });
    expect(ai.requests).toHaveLength(0);
  });

  it('about a note goes only once the person has read what Google may do with it', async () => {
    await ready();
    for (const read of [undefined, '', 'an older wording']) {
      settings.ai = { on: true, model: 'models/test-fast', read };
      for (const job of ['explain', 'questions', 'ask', 'picture'] as const)
        expect(await helper.ask({ id: '1', job, text: 'W', picture: 'png' })).toEqual({ ok: false, why: 'unread' });
    }
    expect(ai.requests).toHaveLength(0);
    // "Try it" sends nothing of a note.
    expect(await helper.ask({ id: '2', job: 'try' })).toMatchObject({ ok: true });
  });

  it('tells each piece with its id, and a second question ends the first', async () => {
    await ready();
    ai.answer = (r: { body: { contents: { parts: { text: string }[] }[] } }) =>
      r.body.contents[0]!.parts[0]!.text === 'first' ? { pieces: ['one '], hang: true } : { pieces: ['two'] };
    const first = helper.ask({ id: 'a', job: 'ask', text: 'first' });
    await expect.poll(() => news.length).toBe(1);
    const second = helper.ask({ id: 'b', job: 'ask', text: 'second' });
    expect(await first).toEqual({ ok: false, why: 'stopped' });
    expect(await second).toEqual({ ok: true, text: 'two', cut: null });
    expect(news).toEqual([
      { about: 'ai', id: 'a', text: 'one ' },
      { about: 'ai', id: 'b', text: 'two' },
    ]);
    await expect.poll(() => ai.open).toBe(0);
  });

  it('is stopped by its own id only', async () => {
    await ready();
    ai.answer = () => ({ pieces: ['x'], hang: true });
    const going = helper.ask({ id: 'a', job: 'ask', text: 'W' });
    await expect.poll(() => news.length).toBe(1);
    helper.stop('another');
    helper.stop('a');
    expect(await going).toEqual({ ok: false, why: 'stopped' });
  });

  it('sends nothing when it is stopped before the key is opened', async () => {
    await ready();
    const going = helper.ask({ id: 'a', job: 'ask', text: 'W' });
    helper.stop('a');
    expect(await going).toEqual({ ok: false, why: 'stopped' });
    expect(ai.requests).toHaveLength(0);
  });

  it('about a picture sends its bytes and says whether its words were typed', async () => {
    await ready();
    expect(await helper.ask({ id: '1', job: 'picture', picture: 'gif' })).toEqual({ ok: false, why: 'picture' });
    expect(await helper.ask({ id: '2', job: 'picture', picture: 'gone' })).toEqual({ ok: false, why: 'picture' });
    expect(ai.requests).toHaveLength(0);
    ai.answer = () => ({ pieces: ['Words'] });
    expect(await helper.ask({ id: '3', job: 'picture', picture: 'png', text: 'not sent' })).toEqual({ ok: true, text: 'Words', cut: null }); // prettier-ignore
    expect(ai.asked()[0].body.contents[0].parts).toEqual([{ inlineData: { mimeType: 'image/png', data: DOT.toString('base64') } }]); // prettier-ignore
    typed.add('png');
    expect(await helper.ask({ id: '4', job: 'picture', picture: 'png' })).toMatchObject({ typed: true });
  });
});
