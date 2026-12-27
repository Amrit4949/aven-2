/* Whether two blocks say the same: as the editor's schema reads them, with every attribute it knows, but without the
   ids of blocks, which say nothing of the words. */

import type { Schema } from '@tiptap/pm/model';
import type { DocNode } from '../doc/types';

function plain(node: DocNode): DocNode {
  const { bid: _bid, ...attrs } = node.attrs ?? {};
  const content: DocNode[] = [];
  for (const child of node.content ?? []) {
    const next = plain(child);
    const last = content.at(-1);
    if (next.type === 'text' && last?.type === 'text' && JSON.stringify(last.marks) === JSON.stringify(next.marks))
      content[content.length - 1] = { ...last, text: `${last.text}${next.text}` };
    else content.push(next);
  }
  return {
    ...node,
    ...(node.attrs ? { attrs } : {}),
    ...(node.content ? { content } : {}),
  };
}

export function keyOf(node: DocNode, schema: Schema): string {
  try {
    return JSON.stringify(plain(schema.nodeFromJSON(node).toJSON() as DocNode));
  } catch {
    return JSON.stringify(plain(node));
  }
}
