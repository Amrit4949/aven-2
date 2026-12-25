/* A small reader of HTML for the tests, which have no browser. It reads what the made-up clipboard texts in
   fixtures/paste hold; the app's own reading is by DOMParser, and test/app/paste.mjs tries it there. */

import type { El, Html } from '../src/shared/paste/tree';

const VOID = new Set('br hr img input meta link col area source track wbr'.split(' '));
const RAW = new Set(['script', 'style']);
const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
const decode = (s: string): string =>
  s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, name: string) => {
    if (name[0] === '#')
      return String.fromCodePoint(name[1]?.toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1)));
    return ENTITY[name.toLowerCase()] ?? all;
  });

function attributes(source: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of source.matchAll(/([^\s=/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g))
    out[(m[1] as string).toLowerCase()] = decode(m[2] ?? m[3] ?? m[4] ?? '');
  return out;
}

export function readHtml(source: string): El {
  const root: El = { tag: 'body', attrs: {}, kids: [] };
  const open: El[] = [root];
  const into = (node: Html) => (open.at(-1) as El).kids.push(node);
  let i = 0;
  while (i < source.length) {
    if (source.startsWith('<!--', i)) {
      const end = source.indexOf('-->', i + 4);
      i = end < 0 ? source.length : end + 3;
      continue;
    }
    if (source.startsWith('<!', i)) {
      i = source.indexOf('>', i) + 1;
      continue;
    }
    const tag = /^<(\/?)([a-zA-Z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)>/.exec(source.slice(i));
    if (!tag) {
      const next = source.indexOf('<', i + 1);
      const end = next < 0 ? source.length : next;
      into(decode(source.slice(i, end)));
      i = end;
      continue;
    }
    i += tag[0].length;
    const name = (tag[2] as string).toLowerCase();
    if (tag[1]) {
      const at = open.map((e) => e.tag).lastIndexOf(name);
      if (at > 0) open.length = at;
      continue;
    }
    if (name === 'html' || name === 'head' || name === 'body') continue;
    const el: El = { tag: name, attrs: attributes((tag[3] as string).replace(/\/$/, '')), kids: [] };
    into(el);
    if (RAW.has(name)) {
      const end = source.toLowerCase().indexOf(`</${name}`, i);
      el.kids.push(source.slice(i, end < 0 ? source.length : end));
      i = end < 0 ? source.length : source.indexOf('>', end) + 1;
    } else if (!VOID.has(name)) open.push(el);
  }
  return root;
}
