/* The headings of the open note with their places. */

import type { Node as PMNode } from '@tiptap/pm/model';
import { headingWords, type Heading } from '../../shared/doc/headings';
import type { DocNode } from '../../shared/doc/types';

export interface PlacedHeading extends Heading {
  pos: number;
  size: number;
}

export const wordsOfHeading = (node: PMNode): string => headingWords(node.toJSON() as DocNode);

/** Every heading, in the order of the page, also those inside callouts, lists and cells. */
export function headingsIn(doc: PMNode): PlacedHeading[] {
  const out: PlacedHeading[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name !== 'heading') return !node.isTextblock;
    const { bid, level } = node.attrs as { bid: string | null; level: number };
    out.push({ pos, size: node.nodeSize, bid: bid ?? '', level, words: wordsOfHeading(node) });
    return false;
  });
  return out;
}
