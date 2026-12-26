/* The only file that knows Google. It speaks only when a press of the person asks for it, only to
   `generativelanguage.googleapis.com`, with the key in the header `x-goog-api-key` and never in an address, and it
   follows no redirect, so that the key goes nowhere else.

   Read against Google's reference in December 2026 (`models.list`, `streamGenerateContent?alt=sse`, the error
   answers). Google's pages then named this way of asking "legacy", still served; a newer one stands beside it. */

import type { AiAnswer, AiModel, AiModels, Trouble } from '../../shared/ai';

export const GOOGLE = 'https://generativelanguage.googleapis.com/v1beta/';

/** Where the questions go. Under `AVEN_PROFILE`, which is for tests and trials, never to Google: only to a small
    server on this computer that `AVEN_AI_URL` names, and without one nowhere. */
export function serviceAddress(env: Record<string, string | undefined>): string | null {
  if (!env.AVEN_PROFILE) return GOOGLE;
  const url = env.AVEN_AI_URL ?? '';
  return /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(url) ? `${url}/v1beta/` : null;
}

export type Part = { text: string } | { inlineData: { mimeType: string; data: string } };
export interface Question {
  model: string;
  system: string;
  parts: Part[];
  /** An answer as JSON of this shape, in Google's names: `ARRAY`, `OBJECT`, `STRING`. */
  schema?: object;
}

/** As much of `fetch` as is used. */
export type Fetch = (url: string, init: RequestInit) => Promise<Response>;

const SILENCE = 60_000;
/** Enough for every list Google has had; a service that pages for ever must not be followed. */
const PAGES = 10;

interface GoogleError {
  code?: number;
  message?: string;
  status?: string;
  details?: { '@type'?: string; reason?: string; retryDelay?: string }[];
}
interface Chunk {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  error?: GoogleError;
}

/** Finish reasons that mean the answer was held back for what is in it. */
const HELD = ['SAFETY', 'RECITATION', 'BLOCKLIST', 'PROHIBITED_CONTENT', 'SPII', 'IMAGE_SAFETY', 'IMAGE_RECITATION'];

/** "34s" or "2.5s", as Google writes a time to wait. */
const seconds = (value: string | null | undefined): number | undefined => {
  const n = Number(/^\s*([\d.]+)s?\s*$/.exec(value ?? '')?.[1]);
  return Number.isFinite(n) && n > 0 ? n : undefined;
};

export function troubleOf(status: number, error: GoogleError | undefined, retryAfter: string | null): Trouble {
  const reasons = (error?.details ?? []).map((d) => d.reason ?? '');
  const message = error?.message ?? '';
  if (status === 429 || status === 402) {
    const named = (error?.details ?? []).map((d) => seconds(d.retryDelay)).find((n) => n !== undefined);
    const wait = named ?? seconds(retryAfter);
    return wait ? { why: 'used', wait } : { why: 'used' };
  }
  if (status === 401 || status === 403 || reasons.includes('API_KEY_INVALID') || /API key/i.test(message))
    return { why: 'key' };
  if (status === 404) return { why: 'model' };
  if (status === 413 || (status === 400 && /token|too (long|large)|payload size|exceeds/i.test(message)))
    return { why: 'long' };
  if (status === 400 && error?.status === 'FAILED_PRECONDITION') return { why: 'country' };
  if (status >= 500) return { why: 'busy' };
  return { why: 'other' };
}

const jsonOf = async (response: Response): Promise<GoogleError | undefined> => {
  try {
    const body = (await response.json()) as { error?: GoogleError } | { error?: GoogleError }[];
    return (Array.isArray(body) ? body[0] : body)?.error;
  } catch {
    return undefined;
  }
};

export class Gemini {
  constructor(
    private readonly base: string | null,
    private readonly fetch: Fetch,
    private readonly silence = SILENCE,
  ) {}

  private send(url: string, key: string, signal: AbortSignal, body?: object): Promise<Response> {
    return this.fetch(url, {
      method: body ? 'POST' : 'GET',
      headers: { 'x-goog-api-key': key, ...(body ? { 'content-type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal,
      redirect: 'error',
      credentials: 'omit',
      cache: 'no-store',
    });
  }

  /** The models that can answer, as the service lists them now. No name is fixed in Aven. */
  async models(key: string, stop: AbortSignal): Promise<AiModels> {
    if (!this.base) return { ok: false, why: 'offline' };
    const watch = new Watch(stop, this.silence);
    try {
      const models: AiModel[] = [];
      let page = '';
      for (let i = 0; i < PAGES; i += 1) {
        const url = `${this.base}models?pageSize=1000${page ? `&pageToken=${encodeURIComponent(page)}` : ''}`;
        const response = await watch.until(this.send(url, key, watch.signal));
        if (!response.ok) {
          const error = await watch.until(jsonOf(response));
          return { ok: false, ...troubleOf(response.status, error, response.headers.get('retry-after')) };
        }
        const body = (await watch.until(response.json())) as {
          models?: { name?: string; displayName?: string; supportedGenerationMethods?: string[] }[];
          nextPageToken?: string;
        };
        for (const m of body.models ?? [])
          if (m.name && m.supportedGenerationMethods?.includes('generateContent'))
            models.push({ name: m.name, label: m.displayName || m.name.replace(/^models\//, '') });
        page = body.nextPageToken ?? '';
        if (!page) break;
        watch.heard();
      }
      return { ok: true, models };
    } catch {
      return { ok: false, ...watch.why() };
    } finally {
      watch.end();
    }
  }

  /** One question. The answer comes in pieces, each told to `piece` as it comes; the whole of it is answered. */
  async ask(key: string, q: Question, piece: (text: string) => void, stop: AbortSignal): Promise<AiAnswer> {
    if (!this.base) return { ok: false, why: 'offline' };
    // The name goes into the address: nothing but a model's name may stand there.
    if (!/^models\/[A-Za-z0-9._-]+$/.test(q.model)) return { ok: false, why: 'model' };
    const watch = new Watch(stop, this.silence);
    let text = '';
    let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
    try {
      const url = `${this.base}${q.model}:streamGenerateContent?alt=sse`;
      const response = await watch.until(
        this.send(url, key, watch.signal, {
          systemInstruction: { parts: [{ text: q.system }] },
          contents: [{ role: 'user', parts: q.parts }],
          ...(q.schema ? { generationConfig: { responseMimeType: 'application/json', responseSchema: q.schema } } : {}),
        }),
      );
      if (!response.ok) {
        const error = await watch.until(jsonOf(response));
        return { ok: false, ...troubleOf(response.status, error, response.headers.get('retry-after')) };
      }
      reader = response.body?.getReader();
      if (!reader) return { ok: false, why: 'other' };
      // It holds back the bytes of a letter that was cut in two, a Hindi one too.
      const letters = new TextDecoder();
      let buffer = '';
      let finished = '';
      /** One event of the stream. A trouble ends the answer. */
      const take = (event: string): Trouble | null => {
        const data = event
          .split(/\r\n|\n|\r/)
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).replace(/^ /, ''))
          .join('\n');
        if (!data) return null;
        const chunk = JSON.parse(data) as Chunk;
        if (chunk.error) return troubleOf(chunk.error.code ?? 500, chunk.error, null);
        if (chunk.promptFeedback?.blockReason) return { why: 'content' };
        const [first] = chunk.candidates ?? [];
        const words = (first?.content?.parts ?? []).map((p) => (p.thought ? '' : (p.text ?? ''))).join('');
        if (words) {
          text += words;
          piece(words);
        }
        if (first?.finishReason) finished = first.finishReason;
        return HELD.includes(finished) ? { why: 'content' } : null;
      };
      for (;;) {
        const { done, value } = await watch.until(reader.read());
        watch.heard();
        buffer += done ? letters.decode() : letters.decode(value, { stream: true });
        const events = buffer.split(/\r\n\r\n|\n\n|\r\r/);
        buffer = done ? '' : (events.pop() ?? '');
        for (const event of events) {
          const trouble = take(event);
          if (trouble) return { ok: false, ...trouble };
        }
        if (done) break;
      }
      if (!text) return { ok: false, why: 'other' };
      const cut = finished === 'STOP' ? null : finished === 'MAX_TOKENS' ? 'length' : 'broke';
      return { ok: true, text, cut };
    } catch {
      const trouble = watch.why();
      // A connection that broke after words had come: they are shown, and said to be not whole.
      if (text && trouble.why === 'offline') return { ok: true, text, cut: 'broke' };
      return { ok: false, ...trouble };
    } finally {
      watch.end();
      void reader?.cancel().catch(() => undefined);
    }
  }
}

/** Ends what is waited for when the person presses Stop, or when nothing has come for too long. */
class Watch {
  private readonly own = new AbortController();
  private timer: ReturnType<typeof setTimeout>;
  private silent = false;
  readonly signal: AbortSignal;

  constructor(
    private readonly stop: AbortSignal,
    private readonly silence: number,
  ) {
    this.signal = AbortSignal.any([stop, this.own.signal]);
    this.timer = this.wait();
  }
  private wait(): ReturnType<typeof setTimeout> {
    return setTimeout(() => {
      this.silent = true;
      this.own.abort();
    }, this.silence);
  }
  /** Something came: the minute begins anew. */
  heard(): void {
    clearTimeout(this.timer);
    this.timer = this.wait();
  }
  /** `work`, or an error the moment the signal says so, also where `work` does not listen to it. */
  until<T>(work: Promise<T>): Promise<T> {
    work.catch(() => undefined);
    return new Promise((done, fail) => {
      const over = () => fail(new Error('over'));
      if (this.signal.aborted) return over();
      this.signal.addEventListener('abort', over, { once: true });
      void work.then(done, fail).finally(() => this.signal.removeEventListener('abort', over));
    });
  }
  /** Why the waiting ended in an error. */
  why(): Trouble {
    return { why: this.stop.aborted ? 'stopped' : this.silent ? 'silent' : 'offline' };
  }
  end(): void {
    clearTimeout(this.timer);
  }
}
