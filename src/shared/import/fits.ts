/* Blocks read from a file are held against the note's own schema before they are written. A picture or a link in the
   visible line of a hidden answer goes down into the answer; a block that still does not fit comes as its words, each
   line a paragraph, so that no word is lost. */

import type { Schema } from '@tiptap/pm/model';
import type { DocNode } from '../doc/types';

/** The visible line of a hidden answer takes words only. */
function sunk(n: DocNode): DocNode {
  if (n.type !== 'details') return n.content ? { ...n, content: n.content.map(sunk) } : n;
  const [line, body] = n.content ?? [];
  const words = (line?.content ?? []).filter((c) => c.type === 'text');
  const others = (line?.content ?? []).filter((c) => c.type !== 'text' && c.type !== 'hardBreak');
  const under = (body?.content ?? []).map(sunk);
  return {
    ...n,
    content: [
      { type: 'detailsSummary', ...(words.length ? { content: words } : {}) },
      {
        type: 'detailsContent',
        content: others.length ? [{ type: 'paragraph', content: others }, ...under] : under,
      },
    ],
  };
}

const lines = (n: DocNode): string[] => {
  if (n.type === 'text') return [n.text ?? ''];
  const inside = (n.content ?? []).map(lines);
  const words = String(n.attrs?.caption ?? n.attrs?.name ?? n.attrs?.label ?? n.attrs?.title ?? '');
  if (!n.content) return n.type === 'hardBreak' ? [''] : words ? [words] : [];
  // Words side by side are one line; blocks are lines of their own.
  return n.content.every((c) => c.type === 'text' || !c.content) ? [inside.flat().join('')] : inside.flat();
};

export function fits(schema: Schema, blocks: DocNode[]): { blocks: DocNode[]; plain: boolean } {
  let plain = false;
  const out = blocks.map(sunk).flatMap((b): DocNode[] => {
    try {
      schema.nodeFromJSON(b).check();
      return [b];
    } catch {
      plain = true;
      return lines(b)
        .filter((l) => l.trim())
        .map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] }));
    }
  });
  return { blocks: out, plain };
}
