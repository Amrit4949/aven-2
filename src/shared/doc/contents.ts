/* What a contents list shows: the headings at the top of the note (the ones that can fold), down to one level,
   with their numbers. The lines are made from the headings every time and are never kept. */

import { headingWords, type Heading } from './headings';
import type { DocNode } from './types';

export const CONTENTS_LOOKS = ['numbers', 'bullets', 'folds'] as const;
export type ContentsLook = (typeof CONTENTS_LOOKS)[number];
/** The names the menus give: how far down the headings go. */
export const LEVELS = ['Large', 'Medium', 'Small'] as const;

export interface ContentsLine extends Heading {
  /** How far it is set in: 0 for a heading under no other. */
  depth: number;
  /** "2", "2.1", "2.1.1". */
  number: string;
  /** The id of the Large heading it stands under, which folds it away in the look "folds"; else ''. */
  under: string;
}

/** The headings at the top of a note that have words. */
export const topHeadings = (doc: DocNode): Heading[] =>
  (doc.content ?? []).flatMap((n) => {
    const words = n.type === 'heading' ? headingWords(n) : '';
    return words ? [{ bid: String(n.attrs?.bid ?? ''), level: Number(n.attrs?.level ?? 1), words }] : [];
  });

/** The lines of a list that goes down to `upTo` (1 Large, 2 Medium, 3 Small). Numbers count what stands under what,
    so a note of Medium headings only is numbered 1, 2, 3. */
export function contentsLines(headings: Heading[], upTo: number): ContentsLine[] {
  const levels: number[] = [];
  const counts: number[] = [];
  let large = '';
  return headings
    .filter((h) => h.level <= upTo)
    .map((h) => {
      while (levels.length && levels.at(-1)! >= h.level) levels.pop();
      const depth = levels.push(h.level) - 1;
      counts.length = depth + 1;
      counts[depth] = (counts[depth] ?? 0) + 1;
      if (h.level === 1) large = h.bid;
      return { ...h, depth, number: counts.join('.'), under: h.level === 1 ? '' : large };
    });
}
