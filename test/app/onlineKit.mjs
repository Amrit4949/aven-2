/* An app that signs in to the running Aven's online door as apps do, with the client of the protocol's toolkit, on
   127.0.0.1. The owner at the laptop is stood in for by the window's own calls: the one that shows the code, and the
   state the window reads it from. For made-up notes, and in `realAgent.mjs` for numbers only. */
import { UnauthorizedError } from '@modelcontextprotocol/sdk/client/auth.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const REDIRECT = 'http://127.0.0.1:9/callback';

/** What the toolkit keeps of an app, in memory. */
function provider(name) {
  const kept = { info: undefined, tokens: undefined, verifier: '', sent: null };
  return {
    kept,
    redirectUrl: REDIRECT,
    clientMetadata: { client_name: name, redirect_uris: [REDIRECT], token_endpoint_auth_method: 'none' },
    state: () => 'made-up-state',
    clientInformation: () => kept.info,
    saveClientInformation: (info) => (kept.info = info),
    tokens: () => kept.tokens,
    saveTokens: (tokens) => (kept.tokens = tokens),
    redirectToAuthorization: (url) => (kept.sent = url),
    saveCodeVerifier: (v) => (kept.verifier = v),
    codeVerifier: () => kept.verifier,
  };
}

/** Lets the app behind `sent` in: the page as the owner's browser gets it, the code from Aven's window, typed in.
    Answers where the browser is then sent. */
export async function letIn(page, sent) {
  const got = await fetch(sent, { redirect: 'manual' });
  const body = await got.text();
  const value = (name) => new RegExp(`name="${name}" value="([^"]*)"`).exec(body)?.[1] ?? '';
  const mark = /class="mark">([^<]+)</.exec(body)?.[1];
  const code = await page.evaluate(async (mark) => {
    const state = await window.aven.ask('agent.state', []);
    const asked = state.web.waiting.find((w) => w.mark === mark);
    const shown = await window.aven.ask('agent.showCode', [asked.ref]);
    return shown.state.web.code.code;
  }, mark);
  const answer = await fetch(new URL('/authorize', sent), {
    method: 'POST',
    redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', origin: sent.origin },
    body: new URLSearchParams({ request: value('request'), nonce: value('nonce'), code }).toString(),
  });
  return new URL(answer.headers.get('location'));
}

/** Signs in and connects. The door must be listening on this computer (switched on, not online). Answers the client
    and a call as the other tests make one: `{ ok, said, result, picture }`. */
export async function signIn(page, address, name = 'Made-up app') {
  const auth = provider(name);
  const url = new URL(address);
  const first = new StreamableHTTPClientTransport(url, { authProvider: auth });
  try {
    await new Client({ name, version: '1' }).connect(first);
    throw new Error('let in without a yes');
  } catch (e) {
    if (!(e instanceof UnauthorizedError)) throw e;
    const back = await letIn(page, auth.kept.sent);
    await first.finishAuth(back.searchParams.get('code'));
  }
  const client = new Client({ name, version: '1' });
  await client.connect(new StreamableHTTPClientTransport(url, { authProvider: auth }));
  await new Promise((done) => setTimeout(done, 100));
  const call = async (action, input = {}) => {
    const got = await client.callTool({ name: action, arguments: input });
    const text = got.content.find((c) => c.type === 'text')?.text ?? '';
    if (got.isError) return { ok: false, said: text };
    const picture = got.content.find((c) => c.type === 'image');
    return { ok: true, result: JSON.parse(text), ...(picture ? { picture } : {}) };
  };
  return { client, call, tokens: () => auth.kept.tokens };
}
