/* The file that knows Google, against a small server on this computer in Google's place. */

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Gemini, serviceAddress, GOOGLE, troubleOf, type Question } from '../src/main/ai/gemini';
import { questionFor } from '../src/main/ai/jobs';
import { troubleWords, waitWords, aiSettings } from '../src/shared/ai';
// @ts-expect-error a test helper without types, used by the app tests too
import { event, refusal, startAi } from './fixtures/aiServer.mjs';

let ai: Awaited<ReturnType<typeof startAi>>;
beforeEach(async () => {
  ai = await startAi();
});
afterEach(async () => {
  await ai.close();
});

/** A made-up key, new at each run. */
const KEY = `made-up-${Math.random().toString(36).slice(2)}-${Date.now()}`;
const question: Question = { model: 'models/test-fast', system: 'Be short.', parts: [{ text: 'The words.' }] };
const gemini = (silence?: number) => new Gemini(`${ai.url}/v1beta/`, fetch, silence);
const never = () => new AbortController().signal;
const ask = async (q = question, silence?: number) => {
  const pieces: string[] = [];
  const answer = await gemini(silence).ask(KEY, q, (p) => pieces.push(p), never());
  return { answer, pieces };
};

describe('where the questions go', () => {
  it('is Google, and under a scratch profile only a server on this computer', () => {
    expect(serviceAddress({})).toBe(GOOGLE);
    expect(serviceAddress({ AVEN_AI_URL: 'http://127.0.0.1:1' })).toBe(GOOGLE);
    expect(serviceAddress({ AVEN_PROFILE: 'x' })).toBeNull();
    expect(serviceAddress({ AVEN_PROFILE: 'x', AVEN_AI_URL: 'http://127.0.0.1:81' })).toBe(
      'http://127.0.0.1:81/v1beta/',
    );
    for (const url of [
      'https://generativelanguage.googleapis.com',
      'http://example.org:80',
      'http://127.0.0.1:81@example.org',
    ])
      // prettier-ignore
      expect(serviceAddress({ AVEN_PROFILE: 'x', AVEN_AI_URL: url })).toBeNull();
  });
});

describe('a question', () => {
  it('sends the key in its header and the words as given, and hands on each piece', async () => {
    ai.answer = () => ({ pieces: ['Article 368 ', 'is about ', 'amendment.'] });
    const { answer, pieces } = await ask();
    expect(answer).toEqual({ ok: true, text: 'Article 368 is about amendment.', cut: null });
    expect(pieces).toEqual(['Article 368 ', 'is about ', 'amendment.']);
    const [sent] = ai.asked();
    expect(sent.url).toBe('/v1beta/models/test-fast:streamGenerateContent?alt=sse');
    expect(sent.headers['x-goog-api-key']).toBe(KEY);
    expect(sent.url).not.toContain(KEY);
    expect(sent.body).toEqual({
      systemInstruction: { parts: [{ text: 'Be short.' }] },
      contents: [{ role: 'user', parts: [{ text: 'The words.' }] }],
    });
  });

  it('loses no letter when a piece is cut in the middle of a Hindi one', async () => {
    const words = 'संविधान का अनुच्छेद ३६८ — क्षत्रिय, ज्ञान। 🙂';
    for (const bytes of [1, 2, 5]) {
      ai.answer = () => ({ pieces: [words, words], bytes });
      const { answer, pieces } = await ask();
      expect(answer).toEqual({ ok: true, text: words + words, cut: null });
      expect(pieces.join('')).toBe(words + words);
    }
  });

  it('leaves out what the model only thought', async () => {
    ai.answer = () => ({ pieces: ['x'] });
    const thinking = `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: 'hmm', thought: true }, { text: 'Yes.' }] }, finishReason: 'STOP' }] })}\n\n`; // prettier-ignore
    const only = new Gemini(`${ai.url}/v1beta/`, () => Promise.resolve(new Response(thinking)));
    expect(await only.ask(KEY, question, () => undefined, never())).toEqual({ ok: true, text: 'Yes.', cut: null });
  });

  it('says an answer that is not whole is not whole', async () => {
    ai.answer = () => ({ pieces: ['Half'], finish: 'MAX_TOKENS' });
    expect((await ask()).answer).toEqual({ ok: true, text: 'Half', cut: 'length' });
    ai.answer = () => ({ pieces: ['Half'], finish: null });
    expect((await ask()).answer).toEqual({ ok: true, text: 'Half', cut: 'broke' });
    ai.answer = () => ({ pieces: ['Half'], drop: true });
    expect((await ask()).answer).toEqual({ ok: true, text: 'Half', cut: 'broke' });
  });

  it('asks for JSON of a shape where the job wants one', async () => {
    const q = questionFor(
      { id: '1', job: 'questions', exam: 'prelims', count: 10, text: 'T' },
      'models/test-fast',
      'same',
    );
    await ask(q);
    const [sent] = ai.asked();
    expect(sent.body.generationConfig.responseMimeType).toBe('application/json');
    expect(sent.body.generationConfig.responseSchema.items.required).toEqual([
      'question',
      'options',
      'right',
      'reason',
    ]);
    expect(sent.body.systemInstruction.parts[0].text).toContain('Write 10 multiple-choice questions');
  });

  it('names no model that is not one', async () => {
    expect((await ask({ ...question, model: 'models/../../x?key=1' })).answer).toEqual({ ok: false, why: 'model' });
    expect(ai.requests).toHaveLength(0);
  });
});

describe('troubles', () => {
  const badKey = refusal(400, 'INVALID_ARGUMENT', 'API key not valid. Please pass a valid API key.', [
    { '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'API_KEY_INVALID' },
  ]);
  const used = refusal(429, 'RESOURCE_EXHAUSTED', 'You exceeded your current quota.', [
    { '@type': 'type.googleapis.com/google.rpc.RetryInfo', retryDelay: '34s' },
  ]);
  const cases: [string, object, object][] = [
    ['a wrong key', { status: 400, error: badKey }, { why: 'key' }],
    ['a key that may not', { status: 403, error: refusal(403, 'PERMISSION_DENIED', 'no') }, { why: 'key' }],
    ['used up, with the time', { status: 429, error: used }, { why: 'used', wait: 34 }],
    ['used up, the time in a header', { status: 429, headers: { 'retry-after': '120' } }, { why: 'used', wait: 120 }],
    ['used up', { status: 429 }, { why: 'used' }],
    ['a model that is gone', { status: 404, error: refusal(404, 'NOT_FOUND', 'models/x is not found') }, { why: 'model' }], // prettier-ignore
    ['too long', { status: 400, error: refusal(400, 'INVALID_ARGUMENT', 'The input token count exceeds the maximum') }, { why: 'long' }], // prettier-ignore
    ['not without billing here', { status: 400, error: refusal(400, 'FAILED_PRECONDITION', 'free tier') }, { why: 'country' }], // prettier-ignore
    ['a fault there', { status: 500 }, { why: 'busy' }],
    ['overloaded', { status: 503, error: refusal(503, 'UNAVAILABLE', 'overloaded') }, { why: 'busy' }],
    ['refused before the answer', { block: 'SAFETY' }, { why: 'content' }],
    ['refused while answering', { pieces: ['So '], finish: 'RECITATION' }, { why: 'content' }],
    ['something else', { status: 418 }, { why: 'other' }],
    ['nothing at all', { pieces: [] }, { why: 'other' }],
  ];
  it.each(cases)('%s', async (_name, how, trouble) => {
    ai.answer = () => how;
    expect((await ask()).answer).toEqual({ ok: false, ...trouble });
  });

  it('a trouble in the middle of the stream', async () => {
    const late = event('So') + `data: ${JSON.stringify(refusal(503, 'UNAVAILABLE', 'gone'))}\r\n\r\n`;
    const only = new Gemini(`${ai.url}/v1beta/`, () => Promise.resolve(new Response(late)));
    expect(await only.ask(KEY, question, () => undefined, never())).toEqual({ ok: false, why: 'busy' });
  });

  it('no internet', async () => {
    const closed = new Gemini('http://127.0.0.1:1/v1beta/', fetch);
    expect(await closed.ask(KEY, question, () => undefined, never())).toEqual({ ok: false, why: 'offline' });
    expect(await closed.models(KEY, never())).toEqual({ ok: false, why: 'offline' });
    const nowhere = new Gemini(null, fetch);
    expect(await nowhere.ask(KEY, question, () => undefined, never())).toEqual({ ok: false, why: 'offline' });
  });

  it('follows no redirect, so that the key goes nowhere else', async () => {
    const other = await startAi();
    ai.answer = () => ({ status: 307, headers: { location: `${other.url}/v1beta/models/x:streamGenerateContent` } });
    expect((await ask()).answer).toEqual({ ok: false, why: 'offline' });
    expect(other.requests).toHaveLength(0);
    await other.close();
  });

  it('stops at once when asked, and the connection is ended', async () => {
    ai.answer = () => ({ pieces: ['So '], hang: true });
    const stop = new AbortController();
    let began = 0;
    const answer = gemini().ask(
      KEY,
      question,
      () => {
        began = Date.now();
        stop.abort();
      },
      stop.signal,
    );
    expect(await answer).toEqual({ ok: false, why: 'stopped' });
    expect(Date.now() - began).toBeLessThan(500);
    await expect.poll(() => ai.open).toBe(0);
  });

  it('stops after a silence, before the answer begins and in the middle of it', async () => {
    ai.answer = () => ({ pieces: [], hang: true });
    expect((await ask(question, 200)).answer).toEqual({ ok: false, why: 'silent' });
    ai.answer = () => ({ pieces: ['a', 'b', 'c'], gap: 80, hang: true });
    const began = Date.now();
    expect((await ask(question, 200)).answer).toEqual({ ok: false, why: 'silent' });
    // Each piece gave it its time anew.
    expect(Date.now() - began).toBeGreaterThan(350);
  });

  it('are said in plain words, without a code', () => {
    for (const why of ['offline', 'key', 'used', 'content', 'long', 'model', 'busy', 'silent', 'other'] as const)
      expect(troubleWords({ why })).not.toMatch(/\d{3}|[A-Z_]{4,}/);
    expect(troubleWords({ why: 'used', wait: 34 })).toContain('34 seconds');
    expect([waitWords(1), waitWords(120), waitWords(7200)]).toEqual(['1 second', '2 minutes', 'about 2 hours']);
    expect(troubleOf(429, undefined, 'soon')).toEqual({ why: 'used' });
  });
});

describe('the list of models', () => {
  it('holds those that can answer, from every page', async () => {
    ai.pageSize = 1;
    expect(await gemini().models(KEY, never())).toEqual({
      ok: true,
      models: [
        { name: 'models/test-fast', label: 'Test Fast' },
        { name: 'models/test-deep', label: 'test-deep' },
      ],
    });
    expect(ai.requests).toHaveLength(3);
    expect(ai.requests.every((r: { headers: Record<string, string>; url: string }) => r.headers['x-goog-api-key'] === KEY && !r.url.includes(KEY))).toBe(true); // prettier-ignore
  });
  it('says why there is none', async () => {
    ai.listAnswer = () => ({ status: 403 });
    expect(await gemini().models(KEY, never())).toEqual({ ok: false, why: 'key' });
  });
});

describe('the words for Google', () => {
  it('are the title, the words and the question, each as it is, and nothing of the note besides', () => {
    const q = questionFor({ id: '1', job: 'ask', title: 'T', text: 'W', question: 'Q?' }, 'models/m', 'hindi');
    expect(q.parts).toEqual([{ text: 'Title of the note: T' }, { text: 'W' }, { text: 'Question: Q?' }]);
    expect(q.system).toContain('Hindi');
    expect(questionFor({ id: '1', job: 'correct', text: 'W' }, 'models/m', 'hindi').system).not.toContain('Devanagari');
    const picture = { inlineData: { mimeType: 'image/png', data: 'AA==' } };
    expect(questionFor({ id: '1', job: 'picture', title: 'T', text: 'W' }, 'models/m', 'same', picture).parts).toEqual([picture]); // prettier-ignore
    expect(questionFor({ id: '1', job: 'try' }, 'models/m', 'same').parts).toHaveLength(1);
  });
  it('the settings are filled in', () => {
    expect(aiSettings(undefined)).toEqual({ on: true, model: '', language: 'same', read: '' });
    expect(aiSettings({ on: false, model: 'models/m', language: 'english' })).toEqual({ on: false, model: 'models/m', language: 'english', read: '' }); // prettier-ignore
  });
});
