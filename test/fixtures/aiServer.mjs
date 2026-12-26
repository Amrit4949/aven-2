/* A small server on this computer that stands for Google in every test: no test ever speaks with Google. It keeps
   each request as it came, and answers as it is told. */
import { createServer } from 'node:http';

const sleep = (ms) =>
  new Promise((r) => {
    setTimeout(r, ms);
  });

/** One event of the stream, as the service writes it. */
export const event = (text, more = {}) =>
  `data: ${JSON.stringify({ candidates: [{ content: { parts: text === null ? [] : [{ text }] }, ...more }] })}\r\n\r\n`;

/** An error as the service writes it. */
export const refusal = (code, status, message, details = []) => ({ error: { code, message, status, details } });

export const MODELS = [
  { name: 'models/test-fast', displayName: 'Test Fast', supportedGenerationMethods: ['generateContent'] },
  { name: 'models/test-embed', displayName: 'Test Embed', supportedGenerationMethods: ['embedContent'] },
  { name: 'models/test-deep', supportedGenerationMethods: ['generateContent', 'countTokens'] },
];

/**
 * `answer(request)` says how a question is answered:
 *   pieces   the answer, piece by piece; `gap` ms between them
 *   finish   the finish reason, 'STOP' unless told otherwise; null: none is said
 *   bytes    the whole stream is written so many bytes at a time, cutting letters in two
 *   status   an error answer with this code, `error` its body and `headers` its headers
 *   block    the question is refused for its content
 *   hang     after the pieces nothing more comes
 *   drop     after the pieces the connection is broken
 */
export async function startAi() {
  const ai = {
    requests: [],
    models: MODELS,
    pageSize: 1000,
    answer: () => ({ pieces: ['An answer.'] }),
    /** The connections that wait, so that a test can see that Stop ended them. */
    open: 0,
  };
  const server = createServer((req, res) => {
    const parts = [];
    req.on('data', (d) => parts.push(d));
    req.on('end', () => void handle(req, res, Buffer.concat(parts).toString('utf8')));
  });
  async function handle(req, res, raw) {
    const url = new URL(req.url, 'http://here');
    const request = {
      method: req.method,
      url: req.url,
      headers: req.headers,
      body: raw ? JSON.parse(raw) : null,
    };
    ai.requests.push(request);
    ai.open += 1;
    res.on('close', () => {
      ai.open -= 1;
    });
    if (req.method === 'GET' && url.pathname === '/v1beta/models') {
      const how = ai.listAnswer?.(request);
      if (how?.status) return send(res, how);
      const from = Number(url.searchParams.get('pageToken') || 0);
      const models = ai.models.slice(from, from + ai.pageSize);
      const next = from + ai.pageSize < ai.models.length ? String(from + ai.pageSize) : undefined;
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ models, nextPageToken: next }));
    }
    if (req.method !== 'POST' || !url.pathname.endsWith(':streamGenerateContent')) {
      res.writeHead(404);
      return res.end();
    }
    const how = await ai.answer(request);
    if (how.status) return send(res, how);
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.flushHeaders();
    if (how.block) return res.end(`data: ${JSON.stringify({ promptFeedback: { blockReason: how.block } })}\r\n\r\n`);
    const pieces = how.pieces ?? [];
    const finish = how.finish === undefined ? 'STOP' : how.finish;
    const events = pieces.map((p) => event(p));
    if (!how.hang && !how.drop && finish) events.push(event(null, { finishReason: finish }));
    if (how.bytes) {
      const all = Buffer.from(events.join(''), 'utf8');
      for (let at = 0; at < all.length; at += how.bytes) {
        res.write(all.subarray(at, at + how.bytes));
        await sleep(1);
      }
    } else
      for (const one of events) {
        if (res.destroyed) return undefined;
        res.write(one);
        await sleep(how.gap ?? 1);
      }
    if (how.drop) return res.socket.destroy();
    if (!how.hang) res.end();
    return undefined;
  }
  function send(res, how) {
    res.writeHead(how.status, { 'content-type': 'application/json', ...how.headers });
    res.end(how.error ? JSON.stringify(how.error) : '');
  }
  await new Promise((done) => {
    server.listen(0, '127.0.0.1', done);
  });
  ai.url = `http://127.0.0.1:${server.address().port}`;
  /** The questions asked, without the lists of models. */
  ai.asked = () => ai.requests.filter((r) => r.method === 'POST');
  /** The words of one question, each part by itself. */
  ai.words = (request) => request.body.contents[0].parts.map((p) => p.text ?? `[${p.inlineData.mimeType}]`);
  ai.close = () => {
    server.closeAllConnections();
    return new Promise((done) => {
      server.close(done);
    });
  };
  return ai;
}
