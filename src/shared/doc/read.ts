/* Everything the app needs to know about a note's content, read in one pass:
   its words (for the list, search and Drive), and what it points at. */

import type { DocNode } from './types';

export interface NoteFacts {
  text: string;
  firstLine: string;
  noteLinks: string[];
  files: string[];
  cover: string | null;
  /** Every to-do in the order it stands in the note; `node` is its own place in the `doc` that was read. */
  todos: { done: boolean; text: string; node: DocNode }[];
  words: number;
  /** What the note holds, for searches such as has:table or hl:green. */
  has: string[];
}

const BLOCKS = new Set(['paragraph', 'heading', 'codeBlock', 'detailsSummary']);

/** A word is a letter or a figure with what hangs on it, also the vowel signs of Hindi. */
export const countWords = (text: string): number => (text.match(/[\p{L}\p{N}][\p{L}\p{M}\p{N}'’-]*/gu) ?? []).length;

export function readFacts(doc: DocNode): NoteFacts {
  const lines: string[] = [];
  const noteLinks = new Set<string>();
  const files = new Set<string>();
  const has = new Set<string>();
  const todos: NoteFacts['todos'] = [];
  let cover: string | null = null;
  const inline = (n: DocNode): string => {
    if (n.type === 'text') {
      for (const m of n.marks ?? [])
        if (m.type === 'highlight') has.add(`hl:${String(m.attrs?.color ?? 'yellow')}`);
        else if (m.type === 'ink' || m.type === 'link' || m.type === 'comment')
          has.add(m.type === 'ink' ? 'drawing' : m.type);
      return n.text ?? '';
    }
    if (n.type === 'hardBreak') return '\n';
    const id = n.attrs?.id as string | null | undefined;
    if (n.type === 'picture') {
      has.add('picture');
      if (n.attrs?.ink) has.add('drawing');
      if (id) {
        files.add(id);
        cover ??= id;
      }
      return n.attrs?.caption ? ` ${String(n.attrs.caption)} ` : ' ';
    }
    if (n.type === 'recording' || n.type === 'video' || n.type === 'attachment') {
      has.add(n.type === 'attachment' ? 'file' : n.type);
      if (id) files.add(id);
      return ` ${String(n.attrs?.name ?? '')} `;
    }
    if (n.type === 'noteLink') {
      has.add('link');
      if (id) noteLinks.add(id);
      return String(n.attrs?.label ?? n.attrs?.title ?? '');
    }
    return (n.content ?? []).map(inline).join('');
  };
  const visit = (n: DocNode): void => {
    if (BLOCKS.has(n.type)) {
      const t = (n.content ?? [])
        .map(inline)
        .join('')
        .replace(/[ \t]+/g, ' ')
        .trim();
      if (t) lines.push(t);
      return;
    }
    if (n.type === 'drawing') {
      has.add('drawing');
      return;
    }
    // A contents list holds no words of its own: its lines are the headings', which are counted where they stand.
    if (n.type === 'contents') return;
    if (n.type === 'table') has.add('table');
    if (n.type === 'taskItem') {
      has.add('todo');
      if (!n.attrs?.checked) has.add('open-todo');
      const at = lines.length;
      (n.content ?? []).slice(0, 1).forEach(visit);
      todos.push({ done: Boolean(n.attrs?.checked), text: lines.slice(at).join(' '), node: n });
      (n.content ?? []).slice(1).forEach(visit);
      return;
    }
    (n.content ?? []).forEach(visit);
  };
  visit(doc);
  const text = lines.join('\n');
  return {
    text,
    firstLine: (lines[0] ?? '').split('\n')[0] ?? '',
    noteLinks: [...noteLinks],
    files: [...files],
    cover,
    todos,
    has: [...has],
    words: countWords(text),
  };
}

/** How much was made with the pen: strokes, rings and coloured underlines. A note that loses most of them keeps a
    version, as one that loses most of its words does. */
export function penWork(doc: DocNode): number {
  let count =
    (doc.type === 'drawing' || doc.type === 'picture') && Array.isArray(doc.attrs?.ink) ? doc.attrs.ink.length : 0;
  for (const m of doc.marks ?? [])
    if (m.type === 'ink') count += (m.attrs?.strokes as unknown[] | undefined)?.length ?? 1;
    else if (m.type === 'ring' || (m.type === 'underline' && m.attrs?.color)) count += 1;
  for (const child of doc.content ?? []) count += penWork(child);
  return count;
}

/** Most of what was drawn is gone: a box deleted, or all pen marks cleared. The text alone would not show it. */
export function cutsPenWork(was: string, now: DocNode): boolean {
  if (!/"(ink|ring|underline)"/.test(was)) return false;
  const before = penWork(JSON.parse(was) as DocNode);
  return before >= 20 && penWork(now) < before / 2;
}

const recordingsIn = (node: DocNode): string[] => [
  ...((node.type === 'recording' || node.type === 'video') && node.attrs?.id ? [String(node.attrs.id)] : []),
  ...(node.content ?? []).flatMap(recordingsIn),
];
/** A recording or a video is taken out: the text with it goes into the history, so that it can be had again. */
export function cutsRecording(was: string, now: DocNode): boolean {
  if (!was.includes('"recording"') && !was.includes('"video"')) return false;
  const after = new Set(recordingsIn(now));
  return recordingsIn(JSON.parse(was) as DocNode).some((id) => !after.has(id));
}
