/* Pasted HTML as a note. The words, lists, tables, headings, links and the looks a note has (bold,
   italic, lines, highlights, code, raised and lowered) come over; letter colours, sizes, fonts and all
   else stay behind. No word is dropped, but for what was hidden on the page or was a button beside other words.

   Every block is made so that the editor takes it as it is: a list item begins with a line, a quote and a
   cell are never empty, and code carries no marks. */

import type { DocMark, DocNode } from '../doc/types';
import { highlightOf } from './colour';
import { tableOf } from './tables';
import { hasClass, isEl, find, styleOf, textOf, type El, type Html } from './tree';

export interface Converted {
  blocks: DocNode[];
  /** Pictures that stayed behind: files on the other computer's disk, or addresses that are no web address. */
  lost: number;
}

/** A list line of Word, before the lines are put into their lists. */
type Block = DocNode | { type: 'word-line'; level: number; ordered: boolean; content: DocNode[] };

interface Ctx {
  marks: DocMark[];
  /** Spaces and line ends are kept as they are (code, and chats that use white-space: pre-wrap). */
  pre: boolean;
  /** The words of buttons are kept: in a heading that is nothing but a button, as fold-out questions are made. */
  buttons?: boolean;
  state: { lost: number };
}

const DROP = new Set(
  (
    'script style head meta link title noscript template iframe object embed svg canvas button select textarea ' +
    'colgroup col map area source track frameset frame'
  ).split(' '),
);
const BLOCK = new Set(
  (
    'address article aside body caption center dd details dialog div dl dt fieldset figcaption figure footer form h1 h2 h3 ' +
    'h4 h5 h6 header hr html legend li main menu nav ol p pre section summary table tbody td tfoot th thead tr ul ' +
    'blockquote'
  ).split(' '),
);

const MAX_DEPTH = 60;
const HIGHLIGHT_NAMES = ['yellow', 'green', 'blue', 'pink', 'orange'] as const;

const hidden = (el: El): boolean => {
  const s = styleOf(el);
  if (el.attrs.hidden !== undefined) return true;
  if (/^none$/i.test(s.display ?? '') || /^hidden$/i.test(s.visibility ?? '')) return true;
  if (s['mso-hide'] === 'all') return true;
  // Word's own bullet signs: the list itself says what they said.
  if (/^ignore$/i.test(s['mso-list'] ?? '')) return true;
  return hasClass(el, 'sr-only') || hasClass(el, 'visually-hidden');
};

const webAddress = (value: string): string | null => {
  const v = value.trim();
  return /^https?:\/\/[^\s]+$/i.test(v) ? v : null;
};

/** The marks of words inside `el`, on top of those outside it. */
function marksFor(el: El, outer: DocMark[]): DocMark[] {
  const s = styleOf(el);
  const marks = new Map(outer.map((m) => [m.type, m]));
  const set = (type: DocMark['type'], attrs?: Record<string, unknown>) =>
    marks.set(type, attrs ? { type, attrs } : { type });
  const weight = (s['font-weight'] ?? '').toLowerCase();
  const heavy = /^(bold|bolder)$/.test(weight) || Number(weight) >= 600;
  const light = /^(normal|lighter)$/.test(weight) || (Number(weight) > 0 && Number(weight) < 600);
  if ((el.tag === 'b' || el.tag === 'strong') && !light) set('bold');
  if (heavy) set('bold');
  // What says that its weight is normal is not bold, whatever stands round it.
  if (light) marks.delete('bold');
  if (el.tag === 'i' || el.tag === 'em' || /^(italic|oblique)/i.test(s['font-style'] ?? '')) set('italic');
  const line = `${s['text-decoration'] ?? ''} ${s['text-decoration-line'] ?? ''}`.toLowerCase();
  const link = el.tag === 'a' ? (el.attrs.href ?? '').trim() : '';
  if (/^(https?:\/\/|mailto:)\S+$/i.test(link)) set('link', { href: link });
  if ((el.tag === 'u' || el.tag === 'ins' || line.includes('underline')) && !marks.has('link')) set('underline');
  if (el.tag === 's' || el.tag === 'del' || el.tag === 'strike' || line.includes('line-through')) set('strike');
  if (['code', 'kbd', 'samp', 'tt'].includes(el.tag)) set('code');
  const raised = (s['vertical-align'] ?? '').toLowerCase();
  if (el.tag === 'sup' || raised === 'super') set('superscript');
  if (el.tag === 'sub' || raised === 'sub') set('subscript');
  // A ground on a line of words is a highlight. On a whole block it is the look of the page it came from.
  if (el.tag === 'mark') {
    // The old Aven, and others of its family, write the colour's name; else the ground says it.
    const named = HIGHLIGHT_NAMES.find((name) => name === el.attrs['data-hl']);
    const ground = highlightOf(s.background ?? s['background-color'] ?? el.attrs['data-color']);
    set('highlight', { color: named ?? ground ?? 'yellow' });
  } else if (!BLOCK.has(el.tag)) {
    const color = highlightOf(s['mso-highlight'] ?? s['background-color'] ?? s.background);
    if (color) set('highlight', { color });
  }
  if (marks.has('code')) return [...marks.values()].filter((m) => m.type === 'code' || m.type === 'link');
  return [...marks.values()];
}

const sameMarks = (a: DocNode, b: DocNode) => JSON.stringify(a.marks ?? []) === JSON.stringify(b.marks ?? []);

/** A line of words in order: spaces and breaks at its ends and doubled ones go, unless they are kept as written. */
export function tidySpaces(inline: DocNode[], keep: boolean): DocNode[] {
  const out: DocNode[] = [];
  const push = (n: DocNode) => {
    const last = out[out.length - 1];
    if (n.type === 'text') {
      if (!n.text) return;
      if (last?.type === 'text' && sameMarks(last, n)) last.text = (last.text as string) + n.text;
      else out.push({ ...n });
    } else out.push(n);
  };
  if (keep) {
    inline.forEach(push);
  } else {
    let spaced = true; // nothing stands before: a leading space goes
    for (const n of inline) {
      if (n.type !== 'text') {
        if (n.type === 'hardBreak') {
          const last = out[out.length - 1];
          if (last?.type === 'text') {
            last.text = (last.text as string).replace(/ +$/, '');
            if (!last.text) out.pop();
          }
          spaced = true;
        } else spaced = false;
        push(n);
        continue;
      }
      let text = (n.text ?? '').replace(/ {2,}/g, ' ');
      if (spaced) text = text.replace(/^ /, '');
      if (!text) continue;
      spaced = text.endsWith(' ');
      push({ ...n, text });
    }
  }
  while (out.length) {
    const last = out[out.length - 1] as DocNode;
    if (last.type === 'hardBreak') out.pop();
    else if (last.type === 'text' && !keep) {
      last.text = (last.text as string).replace(/ +$/, '');
      if (last.text) break;
      out.pop();
    } else break;
  }
  if (!keep) while (out[0]?.type === 'hardBreak') out.shift();
  return out;
}

/** The blocks being made, and the line of words that is not closed yet. */
class Build {
  readonly blocks: Block[] = [];
  private line: DocNode[] = [];
  private pre = false;
  add(node: DocNode, pre = false) {
    this.line.push(node);
    this.pre ||= pre;
  }
  end() {
    const content = tidySpaces(this.line, this.pre);
    if (content.length) this.blocks.push({ type: 'paragraph', content });
    this.line = [];
    this.pre = false;
  }
  block(node: Block) {
    this.end();
    this.blocks.push(node);
  }
}

function words(text: string, ctx: Ctx, build: Build) {
  const marks = ctx.marks.length ? { marks: ctx.marks } : {};
  if (!ctx.pre) {
    // The non-breaking spaces that pages use for room are plain ones in a note, and no more than one.
    const flat = text.replace(/[\t\n\r\f \u00a0]+/g, ' ');
    if (flat) build.add({ type: 'text', text: flat, ...marks });
    return;
  }
  const lines = text
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .split('\n');
  lines.forEach((line, i) => {
    if (i) build.add({ type: 'hardBreak' }, true);
    if (line) build.add({ type: 'text', text: line, ...marks }, true);
  });
}

function picture(el: El, ctx: Ctx, build: Build) {
  const src = el.attrs.src ?? '';
  const alt = (el.attrs.alt ?? '').trim();
  // Smileys and the like are pictures of a sign: the sign itself says it.
  if (alt && [...alt].length <= 2 && /\p{Extended_Pictographic}/u.test(alt)) {
    words(alt, ctx, build);
    return;
  }
  const size = (name: 'width' | 'height') => {
    const v = /^\s*(\d+(?:\.\d+)?)\s*(?:px)?\s*$/.exec(el.attrs[name] ?? styleOf(el)[name] ?? '')?.[1];
    return v ? Math.round(Number(v)) : null;
  };
  const px = size('width');
  const data = /^data:image\/[a-z.+-]+;base64,/i.test(src);
  if (!data && !webAddress(src)) {
    ctx.state.lost += 1;
    return;
  }
  build.add({
    type: 'picture',
    attrs: { id: null, src, ...(px ? { px } : {}), caption: '' },
    ...(ctx.marks.some((m) => m.type === 'link') ? { marks: ctx.marks.filter((m) => m.type === 'link') } : {}),
  });
}

function walk(node: Html, ctx: Ctx, build: Build, depth: number): void {
  if (!isEl(node)) {
    words(node, ctx, build);
    return;
  }
  const el = node;
  const tag = el.tag.toLowerCase();
  if ((DROP.has(tag) && !(tag === 'button' && ctx.buttons)) || hidden(el)) return;
  if (depth > MAX_DEPTH) {
    words(textOf(el), ctx, build);
    return;
  }
  // Formulas as chats and pages draw them: the written form says it once, the drawing would say it twice.
  if (hasClass(el, 'katex')) {
    const tex = find(el, (e) => e.tag === 'annotation' && /tex/i.test(e.attrs.encoding ?? ''));
    if (tex) {
      words(`$${textOf(tex).trim()}$`, ctx, build);
      return;
    }
  }
  const s = styleOf(el);
  const pre = ctx.pre || /^pre/i.test(s['white-space'] ?? '');
  const inside: Ctx = { ...ctx, marks: marksFor(el, ctx.marks), pre };
  const children = (b: Build, c: Ctx = inside) => el.kids.forEach((k) => walk(k, c, b, depth + 1));
  const sub = (kids: Html[] = el.kids, c: Ctx = inside): Block[] => {
    const b = new Build();
    kids.forEach((k) => walk(k, c, b, depth + 1));
    b.end();
    return b.blocks;
  };

  if (tag === 'br') {
    // A <br> after a block, which some pages add for room, would only leave an empty line.
    build.add({ type: 'hardBreak' });
    return;
  }
  if (tag === 'img') {
    picture(el, ctx, build);
    return;
  }
  if (tag === 'input') return;
  if (!BLOCK.has(tag)) {
    // Some pages lay out whole blocks in spans.
    children(build);
    return;
  }
  build.end();

  if (/^h[1-6]$/.test(tag)) {
    const level = Math.min(Number(tag[1]), 3);
    const plain: Ctx = { ...inside, marks: inside.marks.filter((m) => m.type !== 'bold') };
    const written = lineOf(sub(el.kids, plain));
    const content = written.length ? written : lineOf(sub(el.kids, { ...plain, buttons: true }));
    if (content.length) build.block({ type: 'heading', attrs: { level }, content });
    return;
  }
  if (tag === 'hr') {
    build.block({ type: 'horizontalRule' });
    return;
  }
  if (tag === 'ul' || tag === 'ol' || tag === 'menu') {
    for (const list of listsOf(el, inside, depth)) build.block(list);
    return;
  }
  if (tag === 'table') {
    const read = (kids: Html[], of: El, head: boolean) => {
      const marks = marksFor(of, inside.marks);
      return blocksOf(sub(kids, { ...inside, marks: head ? marks.filter((m) => m.type !== 'bold') : marks }));
    };
    for (const block of tableOf(el, read, hidden)) build.block(block);
    return;
  }
  if (tag === 'blockquote') {
    const content = blocksOf(sub());
    if (content.length) build.block({ type: 'blockquote', content });
    return;
  }
  if (tag === 'pre') {
    const code = codeOf(el);
    if (code) build.block(code);
    return;
  }
  if (tag === 'details') {
    const summary = el.kids.find((k) => isEl(k) && k.tag === 'summary') as El | undefined;
    const line = summary ? lineOf(sub(summary.kids)) : [];
    const rest = blocksOf(sub(el.kids.filter((k) => k !== summary)));
    build.block({
      type: 'details',
      content: [
        { type: 'detailsSummary', ...(line.length ? { content: line } : {}) },
        { type: 'detailsContent', content: rest.length ? rest : [{ type: 'paragraph' }] },
      ],
    });
    return;
  }
  const mso = /\blevel(\d+)\b/.exec(s['mso-list'] ?? '')?.[1];
  if (tag === 'p' && mso) {
    const content = lineOf(sub());
    const sign = find(el, (e) => /^ignore$/i.test(styleOf(e)['mso-list'] ?? ''));
    const ordered = /^[\s\u00a0(]*(?:\d+|[a-zA-Z]|[ivxIVX]{1,6})[.)]/.test(sign ? textOf(sign) : '');
    build.block({ type: 'word-line', level: Number(mso), ordered, content });
    return;
  }
  if (tag === 'dt') {
    children(build, { ...inside, marks: marksFor({ tag: 'b', attrs: {}, kids: [] }, inside.marks) });
    build.end();
    return;
  }
  // Every other block: its words are lines of their own.
  for (const block of sub()) build.block(block);
}

/** All blocks run together as one line, for a heading or a visible line. */
function lineOf(blocks: Block[]): DocNode[] {
  const out: DocNode[] = [];
  const visit = (n: DocNode) => {
    if (n.type === 'text' || n.type === 'picture' || n.type === 'hardBreak') out.push(n);
    else (n.content ?? []).forEach(visit);
  };
  for (const b of blocks) {
    if (out.length) out.push({ type: 'text', text: ' ' });
    visit(b as DocNode);
  }
  return tidySpaces(out, false);
}

/** Word's list lines put into their lists, and nothing else left that a note cannot hold. */
export function blocksOf(blocks: Block[]): DocNode[] {
  const out: DocNode[] = [];
  let open: { level: number; list: DocNode }[] = [];
  for (const b of blocks) {
    if (b.type !== 'word-line') {
      open = [];
      out.push(b as DocNode);
      continue;
    }
    const line = b as Extract<Block, { type: 'word-line' }>;
    const type = line.ordered ? 'orderedList' : 'bulletList';
    const item: DocNode = {
      type: 'listItem',
      content: [{ type: 'paragraph', ...(line.content.length ? { content: line.content } : {}) }],
    };
    while (open.length && (open.at(-1) as { level: number }).level > line.level) open.pop();
    let top = open.at(-1);
    if (top && top.level === line.level && top.list.type !== type) {
      open.pop();
      top = open.at(-1);
    }
    if (!top) {
      const list: DocNode = { type, content: [item] };
      out.push(list);
      open = [{ level: line.level, list }];
    } else if (top.level === line.level) (top.list.content as DocNode[]).push(item);
    else {
      const list: DocNode = { type, content: [item] };
      const above = top.list.content!.at(-1) as DocNode;
      (above.content as DocNode[]).push(list);
      open.push({ level: line.level, list });
    }
  }
  return out;
}

/** The items of a ul or ol. A list that stands directly in a list belongs to the item before it. */
function listsOf(el: El, ctx: Ctx, depth: number): DocNode[] {
  const ordered = el.tag.toLowerCase() === 'ol';
  const start = Number(el.attrs.start ?? 1);
  const items: { task: boolean; checked: boolean; content: DocNode[] }[] = [];
  const loose: DocNode[] = [];
  for (const kid of el.kids) {
    if (!isEl(kid)) {
      if (kid.trim()) loose.push({ type: 'paragraph', content: [{ type: 'text', text: kid.trim() }] });
      continue;
    }
    if (hidden(kid)) continue;
    const tag = kid.tag.toLowerCase();
    if (tag === 'ul' || tag === 'ol') {
      const inner = listsOf(kid, ctx, depth + 1);
      const last = items.at(-1);
      if (last) last.content.push(...inner);
      else items.push({ task: false, checked: false, content: [{ type: 'paragraph' }, ...inner] });
      continue;
    }
    const b = new Build();
    const inside: Ctx = { ...ctx, marks: marksFor(kid, ctx.marks) };
    (tag === 'li' ? kid.kids : [kid]).forEach((k) => walk(k, inside, b, depth + 1));
    b.end();
    let content = blocksOf(b.blocks);
    const box = find(kid, (e) => e.tag === 'input' && (e.attrs.type ?? '').toLowerCase() === 'checkbox');
    const task = Boolean(box) || kid.attrs['data-type'] === 'taskItem';
    const checked = box ? box.attrs.checked !== undefined : kid.attrs['data-checked'] === 'true';
    if (content[0]?.type !== 'paragraph') content = [{ type: 'paragraph' }, ...content];
    const words = content.length > 1 || Boolean(content[0]?.content);
    if (words) items.push({ task, checked, content });
  }
  const out: DocNode[] = [...loose];
  for (const item of items) {
    const type = item.task ? 'taskList' : ordered ? 'orderedList' : 'bulletList';
    const node: DocNode = item.task
      ? { type: 'taskItem', attrs: { checked: item.checked }, content: item.content }
      : { type: 'listItem', content: item.content };
    const last = out.at(-1);
    if (last?.type === type) (last.content as DocNode[]).push(node);
    else
      out.push({
        type,
        ...(type === 'orderedList' && start > 1 ? { attrs: { start } } : {}),
        content: [node],
      });
  }
  return out;
}

function codeOf(el: El): DocNode | null {
  const gather = (n: Html): string => {
    if (!isEl(n)) return n;
    if (n.tag === 'br') return '\n';
    if (DROP.has(n.tag.toLowerCase()) || hidden(n)) return '';
    const inner = n.kids.map(gather).join('');
    return BLOCK.has(n.tag.toLowerCase()) && n.tag !== 'pre' && !inner.endsWith('\n') ? `${inner}\n` : inner;
  };
  // Chats put a bar with the language and a button above the code, inside the same block.
  const only: El[] = [];
  const codes = (n: El) => {
    if (n.tag === 'code') only.push(n);
    else n.kids.forEach((k) => isEl(k) && codes(k));
  };
  codes(el);
  const text = gather(only.length === 1 ? (only[0] as El) : el)
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/^\n+|\n+$/g, '');
  if (!text) return null;
  const code = find(el, (e) => /\blanguage-[\w+#-]+/.test(e.attrs.class ?? ''));
  const language = /\blanguage-([\w+#-]+)/.exec(code?.attrs.class ?? '')?.[1] ?? null;
  return { type: 'codeBlock', attrs: { language }, content: [{ type: 'text', text }] };
}

export function convert(body: Html): Converted {
  const state = { lost: 0 };
  const build = new Build();
  walk(body, { marks: [], pre: false, state }, build, 0);
  build.end();
  return { blocks: blocksOf(build.blocks), lost: state.lost };
}
