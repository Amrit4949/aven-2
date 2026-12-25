/* Text from a PDF comes as a line for each line of the page, often each in a paragraph of its own. "Tidy up"
   joins lines only inside a paragraph, so such runs are first made into one paragraph with a break between. */

import type { DocNode } from '../doc/types';
import { looksBroken, tidy } from '../text/tidy';

/** The lines of a page are short; a paragraph written as one is longer. */
const LINE = 150;

const lineLength = (p: DocNode): number =>
  (p.content ?? []).reduce((n, c) => n + (c.type === 'text' ? (c.text as string).length : 1), 0);

const isLine = (n: DocNode): boolean => n.type === 'paragraph' && Boolean(n.content?.length) && lineLength(n) <= LINE;

/** Runs of short lines as one paragraph each. An empty paragraph, or anything else, ends a run. */
export function joinRuns(blocks: DocNode[]): DocNode[] {
  const out: DocNode[] = [];
  let run: DocNode[] = [];
  const end = () => {
    if (run.length > 1)
      out.push({
        type: 'paragraph',
        content: run.flatMap((p, i) => [...(i ? [{ type: 'hardBreak' }] : []), ...(p.content as DocNode[])]),
      });
    else out.push(...run);
    run = [];
  };
  for (const b of blocks) {
    if (isLine(b)) run.push(b);
    else {
      end();
      out.push(b);
    }
  }
  end();
  return out;
}

/** The blocks put right, or null where nothing looks broken. */
export function mended(blocks: DocNode[]): DocNode[] | null {
  if (!looksBroken(blocks)) return null;
  const out = tidy(joinRuns(blocks));
  return same(out, blocks) ? null : out;
}

/** Without the ids of blocks: tidied blocks get new ones. A block that had nothing but its id has no `attrs` then. */
const bare = (blocks: DocNode[]): string =>
  JSON.stringify(blocks, (key, value: unknown) => {
    if (key === 'bid') return undefined;
    if (key !== 'attrs' || typeof value !== 'object' || value === null) return value;
    return Object.keys(value).some((k) => k !== 'bid') ? value : undefined;
  });
export const same = (a: DocNode[], b: DocNode[]): boolean => bare(a) === bare(b);
