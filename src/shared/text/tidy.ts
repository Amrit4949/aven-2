/* "Tidy up": text copied from a PDF or a chat, made into a proper note.
     - lines broken in the middle of a sentence are joined again
     - a bullet sign (alone on its line, or before the words) becomes a real bullet
     - a tree drawn with │ ├── └── becomes nested bullets
     - doubled spaces, and spaces before a comma or a full stop, go away
   No word is ever dropped, and bold, highlights and links are kept. */

import type { DocNode } from '../doc/types';

type Line = DocNode[]; // the inline nodes of one line

const BULLET = /^\s*[●•▪▫◦○■□◆◇‣⁃∙·➢➤►▶✓✔\uf0b7\uf0a7\uf0d8]\s*/u;
const TRUNK = /^[\s\u00a0│┃|]*$/u;
/** Reads "│   ├── " at the start of a line: how deep the branch hangs, and how long that part is. One pass, no backtracking. */
function branchOf(text: string): { depth: number; length: number } | null {
  let i = 0;
  while (i < text.length && ' \t\u00a0│┃|'.includes(text[i] as string)) i += 1;
  if (!'├└┣┗'.includes(text[i] ?? ' ') || !'─━-–'.includes(text[i + 1] ?? ' ')) return null;
  const depth = Math.round(i / 4);
  i += 1;
  while ('─━-–>'.includes(text[i] ?? ' ')) i += 1;
  while (' \t\u00a0'.includes(text[i] ?? 'x')) i += 1;
  return { depth, length: i };
}
/** A line that starts something of its own is never joined to the one before it. */
const STARTS =
  /^\s*(?:\(?(?:\d{1,3}|[a-zA-Z]|[ivxIVX]{1,5})[.)]\s|Q\.?\s?\d|(?:Answer|Ans|Explanation|Note|Statement|Assertion|Reason)\b\s*[:(.\-–]?)/;
const ENDS = /[.!?:;।॥…]["'”’)\]]*\s*$/u;
const PREFIX =
  /(?:^|\s)(?:non|multi|self|semi|anti|pre|post|co|sub|inter|intra|socio|well|quasi|pro|neo|ex|vice|cross|half|high|low|long|short|two|three|four|five|one|all|over|under|bi|tri|re|de)-$/i;

const textOf = (line: Line): string => line.map((n) => (n.type === 'text' ? (n.text ?? '') : '\ufffc')).join('');

/** Cuts characters off the front. */
function drop(line: Line, count: number): Line {
  let left = count;
  const out: Line = [];
  for (const n of line) {
    if (left <= 0 || n.type !== 'text') {
      out.push(n);
      continue;
    }
    const t = n.text ?? '';
    if (t.length > left) out.push({ ...n, text: t.slice(left) });
    left -= t.length;
  }
  return out;
}

const sameMarks = (a: DocNode, b: DocNode) => JSON.stringify(a.marks ?? []) === JSON.stringify(b.marks ?? []);

/** One space where there were many, none before , . ; : ) and none at the ends. */
function clean(line: Line): Line {
  const out: Line = [];
  for (const n of line) {
    if (n.type !== 'text') {
      out.push(n);
      continue;
    }
    if (n.marks?.some((m) => m.type === 'code')) {
      out.push(n);
      continue;
    }
    let t = (n.text ?? '')
      .replace(/[ \t\u00a0]+/g, ' ')
      .replace(/ +([,.;:!?)\]}।])(?!\d)/gu, '$1')
      .replace(/([([{]) +/g, '$1')
      .replace(/\$\\(?:right|long right)arrow\$/g, '→');
    const before = out[out.length - 1];
    if (!before || (before.type === 'text' && (before.text ?? '').endsWith(' '))) t = t.replace(/^ +/, '');
    if (!t) continue;
    if (before?.type === 'text' && /^[,.;:!?)\]}।]/u.test(t) && (before.text ?? '').endsWith(' '))
      before.text = (before.text as string).replace(/ +$/, '');
    if (before?.type === 'text' && sameMarks(before, n)) before.text = (before.text ?? '') + t;
    else out.push({ ...n, text: t });
  }
  const last = out[out.length - 1];
  if (last?.type === 'text') {
    last.text = (last.text ?? '').replace(/ +$/, '');
    if (!last.text) out.pop();
  }
  return out;
}

const glue = (a: Line, b: Line): Line => {
  const end = textOf(a);
  if (/[a-z]-$/i.test(end) && /^[a-z]/.test(textOf(b))) {
    if (PREFIX.test(end)) return [...a, ...b];
    const last = a[a.length - 1] as DocNode;
    return [...a.slice(0, -1), { ...last, text: (last.text as string).slice(0, -1) }, ...b];
  }
  const space: DocNode = { type: 'text', text: ' ' };
  const l = a[a.length - 1];
  const r = b[0];
  if (l?.type === 'text' && r?.type === 'text' && l.marks && sameMarks(l, r)) space.marks = l.marks;
  return [...a, space, ...b];
};

function linesOf(block: DocNode): Line[] {
  const lines: Line[] = [[]];
  for (const n of block.content ?? [])
    if (n.type === 'hardBreak') lines.push([]);
    else (lines[lines.length - 1] as Line).push({ ...n });
  return lines;
}

interface Item {
  depth: number;
  line: Line;
}
/** Nested bullets from a flat list of lines, each with its depth. */
function listOf(items: Item[]): DocNode {
  const root: DocNode = { type: 'bulletList', content: [] };
  const stack: { depth: number; list: DocNode }[] = [{ depth: 0, list: root }];
  for (const { depth, line } of items) {
    while (stack.length > 1 && depth < (stack[stack.length - 1] as { depth: number }).depth) stack.pop();
    let top = stack[stack.length - 1] as { depth: number; list: DocNode };
    const last = top.list.content?.[top.list.content.length - 1];
    if (depth > top.depth && last) {
      const inner: DocNode = { type: 'bulletList', content: [] };
      (last.content as DocNode[]).push(inner);
      top = { depth: top.depth + 1, list: inner };
      stack.push(top);
    }
    (top.list.content as DocNode[]).push({
      type: 'listItem',
      content: [{ type: 'paragraph', ...(line.length ? { content: line } : {}) }],
    });
  }
  return root;
}

const paragraph = (line: Line): DocNode => ({ type: 'paragraph', ...(line.length ? { content: line } : {}) });

/** True when "Tidy up" would really change something, so the app can offer it after a paste. */
export function looksBroken(blocks: DocNode[]): boolean {
  const lines = blocks
    .filter((b) => b.type === 'paragraph')
    .flatMap(linesOf)
    .map(textOf);
  const signs = lines.filter((t) => BULLET.test(t) || branchOf(t)).length;
  const cut = lines.filter((t, i) => t.length > 45 && !ENDS.test(t) && /^\s*[a-z]/.test(lines[i + 1] ?? '')).length;
  const gaps = lines.filter((t) => /\S {2,}\S/.test(t)).length;
  return signs >= 2 || cut >= 2 || gaps >= 3;
}

export function tidy(blocks: DocNode[]): DocNode[] {
  const out: DocNode[] = [];
  let run: Line[] = [];
  const flush = () => {
    if (run.length) out.push(...tidyLines(run));
    run = [];
  };
  for (const b of blocks) {
    if (b.type === 'paragraph') {
      if (!b.content?.length) {
        flush();
        continue;
      }
      run.push(...linesOf(b), []);
    } else {
      flush();
      out.push(b);
    }
  }
  flush();
  return out;
}

function tidyLines(lines: Line[]): DocNode[] {
  const out: DocNode[] = [];
  const widest = Math.max(...lines.map((l) => textOf(l).trim().length));
  let items: Item[] = [];
  let words: Line | null = null;
  let pending = false;
  let edge = 0;
  const endWords = () => {
    if (words) out.push(paragraph(clean(words)));
    words = null;
    edge = 0;
  };
  const endList = () => {
    if (items.length) out.push(listOf(items.map((i) => ({ ...i, line: clean(i.line) }))));
    items = [];
    pending = false;
    edge = 0;
  };

  for (const line of lines) {
    const text = textOf(line);
    const branch = branchOf(text);
    if (branch) {
      // ├── a branch of a tree
      endWords();
      items.push({ depth: branch.depth, line: drop(line, branch.length) });
      pending = false;
      edge = Infinity;
      continue;
    }
    if (text.trim() && TRUNK.test(text)) continue; // a lone │
    const sign = BULLET.exec(text);
    if (sign && text.trim()) {
      endWords();
      const rest = drop(line, sign[0].length);
      items.push({ depth: 0, line: rest });
      pending = !textOf(rest).trim();
      edge = pending ? 0 : text.length;
      continue;
    }
    if (!text.trim()) {
      if (!pending) {
        if (edge !== Infinity) endList();
        endWords();
      }
      continue;
    } // an empty line ends what came before
    const item = items[items.length - 1];
    if (item && (pending || (edge !== Infinity && joins(textOf(item.line), text, edge, widest)))) {
      item.line = pending ? line : glue(item.line, line);
      pending = false;
      edge = text.trim().length;
      continue;
    }
    endList();
    if (words && joins(textOf(words), text, edge, widest)) words = glue(words, line);
    else {
      endWords();
      words = line;
    }
    edge = text.trim().length;
  }
  endList();
  endWords();
  return out;
}

/** Does `next` go on with the sentence `before` left open? `edge` is how long the line before was. */
function joins(before: string, next: string, edge: number, widest: number): boolean {
  if (STARTS.test(next)) return false;
  if (/^\s*[a-z,;)\]]/.test(next)) return edge > 20 || !ENDS.test(before);
  if (ENDS.test(before)) return edge >= widest * 0.85 && widest > 50; // a full line that happens to end a sentence
  return edge >= Math.max(45, widest * 0.75); // a line filled to the edge was cut by the page, not by the writer
}
