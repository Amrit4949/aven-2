/* The one page a stranger can see: it names the app that asks and where it sends the owner back, and takes the code
   that Aven's window shows. No script at all, nothing from elsewhere, no frame around it. Every word from outside is
   written as text. */

import { createHash } from 'node:crypto';

const STYLE =
  'body{font:16px/1.5 system-ui,sans-serif;max-width:34rem;margin:2rem auto;padding:0 1rem;color:#1d1d1f;background:#f5f5f4}' + // prettier-ignore
  'h1{font-size:1.3rem}code{display:block;padding:.5rem;background:#fff;border-radius:6px;word-break:break-all}' +
  'input{font-size:1.5rem;letter-spacing:.3rem;width:9ch;padding:.3rem}button{font-size:1rem;padding:.6rem 1rem;margin-left:.5rem}' + // prettier-ignore
  '.mark{font-weight:700;letter-spacing:.1em}.wrong{color:#a4282b;font-weight:600}';
const STYLE_HASH = createHash('sha256').update(STYLE).digest('base64');

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export interface Page {
  status: number;
  headers: Record<string, string>;
  body: string;
}

function page(status: number, body: string, formTo: string): Page {
  return {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      // Where the form may go: here, and from here on to the app. A browser holds a redirect to it too.
      'Content-Security-Policy': `default-src 'none'; style-src 'sha256-${STYLE_HASH}'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'${formTo ? ` ${formTo}` : ''}`, // prettier-ignore
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'same-origin',
    },
    body: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Aven</title><style>${STYLE}</style></head><body>${body}</body></html>`, // prettier-ignore
  };
}

export function refusalPage(status: number, words: string): Page {
  return page(status, `<h1>Aven did not let the app in</h1><p>${escape(words)}</p>`, '');
}

export interface Ask {
  name: string;
  address: string;
  mark: string;
  /** The page's own id and once-only mark, in the form. */
  request: string;
  nonce: string;
  wrong: boolean;
}

export function askPage({ name, address, mark, request, nonce, wrong }: Ask): Page {
  const origin = new URL(address).origin;
  return page(
    200,
    `<h1>Let “${escape(name)}” into your notes?</h1>
<p>After you say yes, you are sent back to:</p>
<code>${escape(address)}</code>
<p>It can then find, read, make, change and delete your notes. Every change can be undone in Aven. What it reads goes to its company.</p>
<ol>
<li>On the laptop, open Aven: Settings, AI apps.</li>
<li>Under “Waiting to be let in”, find the request marked <span class="mark">${escape(mark)}</span> and press “Show its code”.</li>
<li>Type the code here.</li>
</ol>
${wrong ? '<p class="wrong">That code is not right, or it is no longer good. Look at Aven.</p>' : ''}
<form method="post" action="/authorize" autocomplete="off">
<input type="hidden" name="request" value="${escape(request)}">
<input type="hidden" name="nonce" value="${escape(nonce)}">
<label>Code <input name="code" inputmode="numeric" autocomplete="off" maxlength="8" required></label>
<button>Let it in</button>
</form>
<p>If you did not start this yourself, close this page.</p>`,
    origin,
  );
}
