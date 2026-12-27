/* What a Markdown file from elsewhere holds and an old note never does: a few HTML tags, signs written out, addresses
   in "<…>" and addresses of files with spaces in them. `inline.ts` asks here only for such a file. */

import type { DocMark, DocNode } from '../doc/types';

export const isSafeUrl = (url: string): boolean => /^(https?:\/\/|mailto:)\S+$/i.test(url);
export const unescape = (s: string): string => s.replace(/\\([!-/:-@[-`{-~])/g, '$1');

/** `(<an address with spaces> "words")`, as a file from elsewhere may write it. */
const ANGLED = /\(<([^<>\n]*)>(?:[ \t]+"(?:[^"\\\n]|\\.)*")?[ \t]*\)/y;
const TITLED = /\(([^()\s<>]+)[ \t]+"(?:[^"\\\n]|\\.)*"[ \t]*\)/y;
/** A picture written into the file itself may be far longer than any address. */
const DATA = /\(data:[\w/+.-]+;base64,[A-Za-z0-9+/=]+\)/y;

export function readFileTarget(s: string, at: number): { url: string; end: number } | null {
  for (const form of [ANGLED, TITLED, DATA]) {
    form.lastIndex = at;
    const m = form.exec(s);
    if (m) return { url: form === DATA ? m[0].slice(1, -1) : unescape(m[1]!), end: at + m[0].length };
  }
  return null;
}

const TAG = /<(\/?)([A-Za-z][A-Za-z0-9]*)((?:\s+[^\s=>/"']+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*\/?>/y;
const AUTOLINK = /<((?:https?:\/\/|mailto:)[^\s<>]+)>/y;
const ENTITY = /&(#x[0-9a-fA-F]{1,6}|#\d{1,7}|amp|lt|gt|quot|apos|nbsp);/y;
const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
const TAG_MARKS: Record<string, DocMark['type']> = {
  b: 'bold',
  strong: 'bold',
  i: 'italic',
  em: 'italic',
  s: 'strike',
  del: 'strike',
  strike: 'strike',
  u: 'underline',
  ins: 'underline',
  sup: 'superscript',
  sub: 'subscript',
  mark: 'highlight',
  code: 'code',
};
const COLOURS = ['red', 'blue', 'green', 'purple', 'orange', 'grey'];
const RINGS = ['red', 'blue', 'green', 'yellow', 'black'];

export const attrOf = (attrs: string, name: string): string =>
  new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i')
    .exec(attrs)
    ?.slice(1)
    .find((v) => v !== undefined) ?? '';
export const written = (s: string): string =>
  s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos|nbsp);/g, (all, n: string) => signOf(n) ?? all);
function signOf(name: string): string | null {
  if (name[0] !== '#') return NAMED[name] ?? null;
  const code = name[1] === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
  return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : null;
}

/** The mark a tag puts on its words; null for a tag that only holds words. */
function markOfTag(name: string, attrs: string): DocMark | null {
  if (name === 'span') {
    const colour = /(?:^|;)\s*color\s*:\s*([a-z]+)/i.exec(attrOf(attrs, 'style'))?.[1]?.toLowerCase();
    if (colour && COLOURS.includes(colour)) return { type: 'textStyle', attrs: { color: colour } };
    const ring = /^ringed in (\w+)$/.exec(attrOf(attrs, 'title'))?.[1];
    return ring && RINGS.includes(ring) ? { type: 'ring', attrs: { color: ring } } : null;
  }
  if (name === 'a') {
    const href = written(attrOf(attrs, 'href'));
    return isSafeUrl(href) ? { type: 'link', attrs: { href } } : null;
  }
  const type = TAG_MARKS[name]!;
  return type === 'highlight' ? { type, attrs: { color: 'yellow' } } : { type };
}

/** A tag that is open: the marker of its mark, or null where it has none. */
export interface OpenTag {
  name: string;
  key: string | null;
}
/** What `inline.ts` does with what is read here. */
export interface TagOps {
  add: (text: string) => void;
  node: (n: DocNode, marks?: DocMark[]) => void;
  start: (key: string, mark: DocMark, source: string) => void;
  finish: (key: string) => void;
  local?: (target: string, label: string, image: boolean) => DocNode | null;
  own?: OwnTag;
}
/** Tags that only one reader knows (that of AI apps' Markdown). Asked before the tags here. Answers where the tag ends,
    -1 where it is words, or null to read it as here. */
export type OwnTag = (
  s: string,
  tag: { all: string; name: string; attrs: string; closing: boolean; end: number },
  tags: OpenTag[],
  ops: TagOps,
) => number | null;

/** A tag, an address or a sign written out at `at`. Where it ends, or -1 where it is words. */
export function readWritten(s: string, at: number, tags: OpenTag[], ops: TagOps): number {
  if (s[at] === '&') {
    ENTITY.lastIndex = at;
    const m = ENTITY.exec(s);
    const sign = m ? signOf(m[1]!) : null;
    if (sign === null) return -1;
    ops.add(sign);
    return at + m![0].length;
  }
  if (s.startsWith('<!--', at)) {
    const end = s.indexOf('-->', at + 4);
    return end < 0 ? -1 : end + 3;
  }
  AUTOLINK.lastIndex = at;
  const auto = AUTOLINK.exec(s);
  if (auto) {
    ops.node({ type: 'text', text: auto[1] }, [{ type: 'link', attrs: { href: auto[1] } }]);
    return at + auto[0].length;
  }
  TAG.lastIndex = at;
  const m = TAG.exec(s);
  if (!m) return -1;
  const [all, closing, raw, attrs = ''] = m;
  const name = raw!.toLowerCase();
  const end = at + all.length;
  const own = ops.own?.(s, { all, name, attrs, closing: Boolean(closing), end }, tags, ops) ?? null;
  if (own !== null) return own;
  if (name === 'br') {
    ops.node({ type: 'hardBreak' });
    return end;
  }
  if (name === 'img' && !closing) {
    const src = written(attrOf(attrs, 'src'));
    const caption = written(attrOf(attrs, 'alt'));
    const web = /^https?:\/\/\S+$/i.test(src);
    const made = web ? { type: 'picture', attrs: { id: null, src, caption } } : ops.local?.(src, caption, true);
    if (!made) return -1;
    ops.node(made);
    return end;
  }
  if (name !== 'span' && name !== 'a' && !TAG_MARKS[name]) return -1;
  if (closing) {
    const k = tags.findLastIndex((t) => t.name === name);
    if (k < 0) return -1;
    const [open] = tags.splice(k, 1);
    if (open!.key) ops.finish(open!.key);
    return end;
  }
  const mark = markOfTag(name, attrs);
  const key = mark ? `<${name}${tags.length}` : null;
  if (mark) ops.start(key!, mark, all);
  tags.push({ name, key });
  return end;
}
