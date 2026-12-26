/* Whether two notes say the same in the same way, whatever ids they have and whether what is usual is written
   out or left unsaid. */

import type { DocNode } from '../doc/types';

/** What says nothing when it is so. */
const USUAL: Record<string, unknown> = { colspan: 1, rowspan: 1, start: 1, color: 'yellow', checked: false };
const marksAs = (marks: DocNode['marks']) =>
  (marks ?? [])
    .map((m) => [m.type, attrsAs(m.attrs)])
    .map((m) => JSON.stringify(m))
    .sort();

const attrsAs = (attrs: Record<string, unknown> | undefined) =>
  Object.entries(attrs ?? {})
    .filter(([k, v]) => k !== 'bid' && k !== 'folded' && k !== 'open' && v !== null && v !== '' && v !== USUAL[k])
    .sort(([a], [b]) => (a < b ? -1 : 1));

function as(n: DocNode): unknown[] {
  // Words that stand side by side with the same marks are one.
  const content: DocNode[] = [];
  for (const child of n.content ?? []) {
    const last = content.at(-1);
    if (child.type === 'text' && last?.type === 'text' && String(marksAs(child.marks)) === String(marksAs(last.marks)))
      content[content.length - 1] = { ...last, text: (last.text ?? '') + child.text };
    else content.push(child);
  }
  return [n.type, attrsAs(n.attrs), marksAs(n.marks), n.text ?? '', content.map(as)];
}

/** Empty lines at the end of a note or a part say nothing. */
const ended = (n: DocNode): DocNode => {
  const content = [...(n.content ?? [])];
  while (content.length && content.at(-1)!.type === 'paragraph' && !content.at(-1)!.content?.length) content.pop();
  return { ...n, content };
};

export const sameShape = (a: DocNode, b: DocNode): boolean =>
  JSON.stringify(as(ended(a))) === JSON.stringify(as(ended(b)));
