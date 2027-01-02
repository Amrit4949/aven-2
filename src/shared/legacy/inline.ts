/* The words of one paragraph, heading, list item or table cell of an old note.

   The old app wrote a small, fixed set of markers and escaped every character
   that could be mistaken for one. This reader accepts exactly that set. A marker
   that is never closed, a link with an unsafe address, or anything it does not
   know stays in the text as the characters it is: words are never dropped. */

import type { DocMark, DocNode } from '../doc/types';
import {
  isSafeUrl,
  readFileTarget,
  readWritten,
  unescape,
  written,
  type OpenTag,
  type OwnTag,
  type TagOps,
} from './tags';

const ESCAPABLE = /[!-/:-@[-`{-~]/;
const SPACE = /\s/;
const PICTURE_REF = /^attachments\/([0-9a-fA-F]{8}-[0-9a-fA-F-]{27})\.([a-z0-9]{2,5})$/;
const PICTURE_EXT = new Set(['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg']);
const AUDIO_EXT = new Set(['webm', 'mp3', 'wav', 'm4a', 'ogg', 'aac']);
const VIDEO_PAGE = /^https?:\/\/(?:www\.|m\.)?(?:youtube(?:-nocookie)?\.com|youtu\.be)\/\S+$/i;

export { isSafeUrl };

export interface InlineContext {
  /** Finds the id of the note an old [[link]] points at, or null when there is none. */
  resolveNote?: (title: string) => string | null;
  /** A Markdown file that is brought in: a few HTML tags, signs written out ("&lt;") and addresses in "<…>"
      are read too. An old note has none of these, and keeps its signs as they are. */
  html?: boolean;
  /** What a link or picture that is no web address stands for; null: it stays as it is written. */
  local?: (target: string, label: string, image: boolean) => DocNode | null;
  /** Tags that only this reader knows. */
  tag?: OwnTag;
}

type Piece = { kind: 'text'; text: string } | { kind: 'node'; node: DocNode; marks?: DocMark[] };

interface Open {
  mark: DocMark;
  at: number;
  source: string;
  key: string;
}

/* Every "[" with the "]" that closes it, and every run of backticks, found in one pass:
   looking them up again from each "[" would take a time that grows with the square of
   the text, and pasted text can be long. */
function survey(s: string) {
  const closing = new Map<number, number>();
  const ticks: { at: number; length: number }[] = [];
  const stack: number[] = [];
  for (let i = 0; i < s.length; i += 1) {
    const c = s[i];
    if (c === '\\') i += 1;
    else if (c === '[') stack.push(i);
    else if (c === ']') {
      const from = stack.pop();
      if (from !== undefined) closing.set(from, i);
    }
  }
  for (const m of s.matchAll(/`+/g)) ticks.push({ at: m.index, length: m[0].length });
  const next = new Map<number, number>(); // a run of backticks -> the next run as long
  const seen = new Map<number, number>();
  for (let k = ticks.length - 1; k >= 0; k -= 1) {
    const t = ticks[k]!;
    const n = seen.get(t.length);
    if (n !== undefined) next.set(t.at, n);
    seen.set(t.length, t.at);
  }
  return { closing, next, lastWiki: s.lastIndexOf(']]'), lastParen: s.lastIndexOf(')') };
}

const MAX_URL = 2000;

/** The run of one repeated character that starts at `i`. */
function runAt(s: string, i: number): string {
  let k = i + 1;
  while (k < s.length && s[k] === s[i]) k += 1;
  return s.slice(i, k);
}

/** `(address)` straight after a "]": the address and where it ends. */
function readTarget(s: string, at: number): { url: string; end: number } | null {
  if (s[at] !== '(') return null;
  let depth = 0;
  const limit = Math.min(s.length, at + MAX_URL);
  for (let i = at; i < limit; i += 1) {
    const c = s[i] as string;
    if (c === '\\') {
      i += 1;
      continue;
    }
    if (SPACE.test(c)) return null;
    if (c === '(') depth += 1;
    else if (c === ')') {
      depth -= 1;
      if (depth === 0) return { url: unescape(s.slice(at + 1, i)), end: i + 1 };
    }
  }
  return null;
}

/** "caption|40%" or "caption|180px": the old app kept a picture's size in its caption. */
function readCaption(raw: string): { caption: string; width: number | null; px: number | null } {
  const m = /^(.*?)\|(\d{1,4}(?:\.\d+)?)(%|px)$/s.exec(raw);
  if (!m) return { caption: unescape(raw), width: null, px: null };
  const n = Number(m[2]);
  return m[3] === '%'
    ? { caption: unescape(m[1] ?? ''), width: Math.min(100, Math.max(5, n)), px: null }
    : { caption: unescape(m[1] ?? ''), width: null, px: n };
}

export function readInline(source: string, ctx: InlineContext = {}): DocNode[] {
  const s = source;
  const { closing, next, lastWiki, lastParen } = survey(s);
  const targetAt = (at: number) => (at <= lastParen ? readTarget(s, at) : null);
  const pieces: Piece[] = [];
  const ranges: { mark: DocMark; from: number; to: number }[] = [];
  let open: Open[] = [];
  let buf = '';

  const flush = () => {
    if (buf) {
      pieces.push({ kind: 'text', text: buf });
      buf = '';
    }
  };
  const isOpen = (key: string) => open.some((o) => o.key === key);
  const start = (key: string, mark: DocMark, src: string) => {
    flush();
    open.push({ key, mark, source: src, at: pieces.length });
    pieces.push({ kind: 'text', text: '' }); // the marker's own place, in case it is never closed
  };
  const finish = (key: string) => {
    flush();
    const i = open.findLastIndex((o) => o.key === key);
    const o = open[i] as Open;
    open = open.filter((_, k) => k !== i);
    ranges.push({ mark: o.mark, from: o.at, to: pieces.length });
  };
  const node = (n: DocNode, marks?: DocMark[]) => {
    flush();
    pieces.push({ kind: 'node', node: n, marks });
  };

  const tags: OpenTag[] = [];
  const tagOps: TagOps = {
    add: (text) => (buf += text),
    node,
    start,
    finish,
    local: ctx.local,
    own: ctx.tag,
  };
  let i = 0;
  while (i < s.length) {
    const c = s[i] as string;

    if (ctx.html && (c === '<' || c === '&')) {
      const end = readWritten(s, i, tags, tagOps);
      if (end > 0) {
        i = end;
        continue;
      }
    }

    if (c === '\\' && i + 1 < s.length && ESCAPABLE.test(s[i + 1] as string)) {
      buf += s[i + 1];
      i += 2;
      continue;
    }

    if (c === '\n') {
      node({ type: 'hardBreak' });
      i += 1;
      continue;
    }

    if (c === '`') {
      const run = runAt(s, i);
      const end = next.get(i) ?? -1;
      if (end < 0) {
        buf += run;
        i += run.length;
        continue;
      }
      let code = s.slice(i + run.length, end).replace(/\n/g, ' ');
      if (/^ .* $/s.test(code) && code.trim()) code = code.slice(1, -1);
      if (code) node({ type: 'text', text: code }, [{ type: 'code' }]);
      else buf += run + run;
      i = end + run.length;
      continue;
    }

    if (c === '!' && s[i + 1] === '[') {
      const close = closing.get(i + 1) ?? -1;
      const target = close > 0 ? ((ctx.local ? readFileTarget(s, close + 1) : null) ?? targetAt(close + 1)) : null;
      if (target && ctx.local && !/^https?:\/\//i.test(target.url)) {
        const made = ctx.local(target.url, readCaption(s.slice(i + 2, close)).caption, true);
        if (made) {
          node(made);
          i = target.end;
          continue;
        }
      }
      if (target) {
        const ref = PICTURE_REF.exec(target.url);
        const { caption, width, px } = readCaption(s.slice(i + 2, close));
        if (ref && PICTURE_EXT.has(ref[2] as string)) {
          node({
            type: 'picture',
            attrs: { id: (ref[1] as string).toLowerCase(), width, ...(px ? { px } : {}), caption },
          });
          i = target.end;
          continue;
        }
        if (ref) {
          const type = AUDIO_EXT.has(ref[2] as string) ? 'recording' : 'attachment';
          node({ type, attrs: { id: (ref[1] as string).toLowerCase(), name: caption } });
          i = target.end;
          continue;
        }
        if (VIDEO_PAGE.test(target.url)) {
          // The old app could play a video in the note. Aven keeps it as a link.
          node({ type: 'text', text: caption || target.url }, [{ type: 'link', attrs: { href: target.url } }]);
          i = target.end;
          continue;
        }
        if (/^https?:\/\/\S+$/i.test(target.url)) {
          node({ type: 'picture', attrs: { id: null, src: target.url, width, ...(px ? { px } : {}), caption } });
          i = target.end;
          continue;
        }
      }
      buf += '!';
      i += 1;
      continue;
    }

    if (c === '[' && s[i + 1] === '[') {
      const end = i + 2 <= lastWiki ? s.indexOf(']]', i + 2) : -1;
      const inner = end > 0 ? s.slice(i + 2, end) : '';
      if (inner && !/[\n[\]]/.test(inner)) {
        const bar = inner.indexOf('|');
        const target = (bar < 0 ? inner : inner.slice(0, bar)).trim();
        const label = bar < 0 ? '' : unescape(inner.slice(bar + 1).trim());
        const hash = target.indexOf('#');
        const title = unescape((hash < 0 ? target : target.slice(0, hash)).trim());
        const anchor = hash < 0 ? '' : unescape(target.slice(hash + 1).trim());
        if (title) {
          const id = ctx.resolveNote ? ctx.resolveNote(title) : null;
          node({ type: 'noteLink', attrs: { id, title, anchor: anchor || null, label: label || null } });
          i = end + 2;
          continue;
        }
      }
    }

    if (c === '[') {
      const close = closing.get(i) ?? -1;
      const target = close > 0 ? ((ctx.local ? readFileTarget(s, close + 1) : null) ?? targetAt(close + 1)) : null;
      if (target && ctx.local && !isSafeUrl(target.url)) {
        const label = unescape(s.slice(i + 1, close));
        const made = ctx.local(target.url, ctx.html ? written(label) : label, false);
        if (made) {
          node(made);
          i = target.end;
          continue;
        }
      }
      if (target && isSafeUrl(target.url) && close > i + 1) {
        const inner = readInline(s.slice(i + 1, close), ctx);
        flush();
        for (const n of inner) {
          pieces.push({
            kind: 'node',
            node: n.type === 'text' ? { type: 'text', text: n.text } : n,
            marks: [...(n.marks ?? []), { type: 'link', attrs: { href: target.url } }],
          });
        }
        i = target.end;
        continue;
      }
      const ref = target ? PICTURE_REF.exec(target.url) : null;
      if (target && ref) {
        node({
          type: AUDIO_EXT.has(ref[2] as string) ? 'recording' : 'attachment',
          attrs: { id: (ref[1] as string).toLowerCase(), name: unescape(s.slice(i + 1, close)) },
        });
        i = target.end;
        continue;
      }
      buf += c;
      i += 1;
      continue;
    }

    if (c === '*' || c === '_') {
      const run = runAt(s, i);
      const before = s[i - 1];
      const after = s[i + run.length];
      const wordy = (x?: string) => !!x && /[\p{L}\p{N}]/u.test(x);
      let canOpen = !!after && !SPACE.test(after);
      let canClose = !!before && !SPACE.test(before);
      if (c === '_') {
        canOpen = canOpen && !wordy(before);
        canClose = canClose && !wordy(after);
      }
      const b = `${c}${c}`;
      const it = c;
      let n = run.length;
      if (canClose) {
        for (let more = true; more && n > 0;) {
          more = false;
          const last = open.findLast((o) => o.key === b || o.key === it);
          if (last && last.key === b && n >= 2) {
            finish(b);
            n -= 2;
            more = true;
          } else if (last && last.key === it && (n === 1 || n >= 3 || !isOpen(b))) {
            finish(it);
            n -= 1;
            more = true;
          } else if (n >= 2 && isOpen(b)) {
            finish(b);
            n -= 2;
            more = true;
          }
        }
      }
      if (canOpen) {
        if (n >= 2 && !isOpen(b)) {
          start(b, { type: 'bold' }, b);
          n -= 2;
        }
        if (n >= 1 && !isOpen(it)) {
          start(it, { type: 'italic' }, it);
          n -= 1;
        }
      }
      buf += c.repeat(n);
      i += run.length;
      continue;
    }

    if ((c === '~' || c === '=' || c === '^') && s[i + 1] === c) {
      const run = runAt(s, i);
      const before = s[i - 1];
      if (isOpen(c) && !!before && !SPACE.test(before)) {
        buf += c.repeat(run.length - 2);
        finish(c);
        i += run.length;
        continue;
      }
      let end = i + run.length;
      let mark: DocMark = { type: 'strike' };
      if (c === '=') {
        const tag = /^\{(green|blue)\}/.exec(s.slice(end));
        mark = { type: 'highlight', attrs: { color: tag ? tag[1] : 'yellow' } };
        if (tag) end += tag[0].length;
      } else if (c === '^') {
        const sub = s.startsWith('{sub}', end);
        mark = { type: sub ? 'subscript' : 'superscript' };
        if (sub) end += 5;
      }
      const after = s[end];
      if (run.length <= 3 && !isOpen(c) && after && !SPACE.test(after)) {
        buf += c.repeat(run.length - 2);
        start(c, mark, s.slice(i + run.length - 2, end));
        i = end;
        continue;
      }
      buf += run;
      i += run.length;
      continue;
    }

    buf += c;
    i += 1;
  }
  flush();

  // A marker that was never closed is just characters.
  for (const o of open) (pieces[o.at] as { text: string }).text = o.source;

  const out: DocNode[] = [];
  /* One pass over the pieces: which looks begin and end at each. Going through all looks for every piece took seconds
     on a long line full of signs. */
  const begins = new Map<number, number[]>();
  ranges.forEach((r, k) => {
    if (r.from >= r.to) return;
    const at = begins.get(r.from);
    if (at) at.push(k);
    else begins.set(r.from, [k]);
  });
  let on: number[] = [];
  pieces.forEach((p, at) => {
    const came = begins.get(at);
    on = on.filter((k) => at < ranges[k]!.to);
    // In the order the looks were closed in: of two of a kind the first stands.
    if (came) on = [...on, ...came].sort((a, b) => a - b);
    const marks: DocMark[] = [];
    for (const k of on) {
      const { mark } = ranges[k]!;
      if (!marks.some((m) => m.type === mark.type)) marks.push(mark);
    }
    if (p.kind === 'text') {
      if (!p.text) return;
      push(out, { type: 'text', text: p.text }, marks);
    } else {
      const own = p.marks ?? [];
      push(out, p.node, [...marks.filter((m) => !own.some((o) => o.type === m.type)), ...own]);
    }
  });
  return out;
}

// One order for marks everywhere, the same as the editor's.
const ORDER = [
  'link',
  'comment',
  'bold',
  'italic',
  'underline',
  'strike',
  'highlight',
  'textStyle',
  'superscript',
  'subscript',
  'code',
];
const inOrder = (marks: DocMark[]) => [...marks].sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type));

const sameMarks = (a: DocMark[] = [], b: DocMark[] = []) => JSON.stringify(a) === JSON.stringify(b);

function push(out: DocNode[], n: DocNode, marks: DocMark[]): void {
  if (n.type === 'hardBreak') {
    out.push({ type: 'hardBreak' });
    return;
  }
  // Code carries no other formatting but a link.
  const kept = inOrder(
    marks.some((m) => m.type === 'code') ? marks.filter((m) => m.type === 'code' || m.type === 'link') : marks,
  );
  const last = out[out.length - 1];
  if (n.type === 'text' && last?.type === 'text' && sameMarks(last.marks, kept)) {
    last.text = (last.text ?? '') + n.text;
    return;
  }
  out.push({ ...n, ...(kept.length ? { marks: kept } : {}) });
}
