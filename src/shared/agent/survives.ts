/* A block may be written anew from Markdown only if it comes back from a trip through Markdown as it is. What would be
   lost is named, so that the app can be told; it can change such a block's words in place instead. */

import type { Schema } from '@tiptap/pm/model';
import type { DocNode } from '../doc/types';
import { keyOf } from './norm';
import { readAppMarkdown, type Refs } from './read';
import { writeBlock } from './write';

/** What the block itself holds, which its Markdown may name again. */
export function refsOf(node: DocNode, into: Pick<Refs, 'files' | 'comments'> & { notes: Set<string> }): typeof into {
  if (['picture', 'recording', 'video', 'attachment'].includes(node.type) && node.attrs?.id) into.files.add(String(node.attrs.id)); // prettier-ignore
  if (node.type === 'noteLink' && node.attrs?.id) into.notes.add(String(node.attrs.id));
  for (const m of node.marks ?? []) if (m.type === 'comment') into.comments.add(String(m.attrs?.id));
  node.content?.forEach((n) => refsOf(n, into));
  return into;
}

/** What Markdown has no way to say at all. */
function never(node: DocNode): string | null {
  const a = node.attrs ?? {};
  if (node.type === 'drawing') return 'a drawing';
  if (node.type === 'contents') return 'a contents list';
  if (node.type === 'recording') return 'a recording';
  if (node.type === 'video') return 'a video';
  if (node.marks?.some((m) => m.type === 'ink')) return 'pen marks on words';
  if (node.type === 'picture' && Array.isArray(a.ink) && a.ink.length) return 'pen marks on a picture';
  if (node.type === 'table' && a.width) return 'the width of a table';
  if (node.type === 'tableCell' || node.type === 'tableHeader') {
    if (Array.isArray(a.colwidth) && a.colwidth.some(Boolean)) return 'the widths of its columns';
    if (a.fill) return 'the colours of its cells';
    if (Number(a.colspan ?? 1) > 1 || Number(a.rowspan ?? 1) > 1) return 'its merged cells';
  }
  for (const child of node.content ?? []) {
    const lost = never(child);
    if (lost) return lost;
  }
  return null;
}

/** An old heading may say it starts folded. That is kept beside the Markdown, as the block's id is. */
export const carried = (node: DocNode): DocNode =>
  node.type === 'heading' && node.attrs?.folded ? { ...node, attrs: { ...node.attrs, folded: false } } : node;

/** Null: the block can be written anew. Else what a trip through Markdown would lose. */
export function lostBy(block: DocNode, schema: Schema): string | null {
  const named = never(block);
  if (named) return named;
  const refs = refsOf(block, { files: new Set(), comments: new Set(), notes: new Set() });
  const other = 'something that Markdown cannot say, such as spaces at the start of a line or an unusual list or table';
  try {
    const back = readAppMarkdown(writeBlock(block), {
      files: refs.files,
      comments: refs.comments,
      noteTitle: (id) => (refs.notes.has(id) ? '' : null),
    });
    return back.length === 1 && keyOf(back[0]!, schema) === keyOf(carried(block), schema) ? null : other;
  } catch {
    return other;
  }
}
