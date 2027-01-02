/* The headings of a note as links know them: by their ids (`bid`), or by their words, as old links name them. */

import type { DocNode } from './types';

/** The words of a heading as they are seen: a chip by its name, a picture by nothing. */
export function headingWords(node: DocNode): string {
  const of = (n: DocNode): string => {
    if (n.type === 'text') return n.text ?? '';
    if (n.type === 'hardBreak') return ' ';
    if (n.type === 'noteLink') return String(n.attrs?.label ?? n.attrs?.title ?? '');
    if (n.type === 'recording' || n.type === 'video' || n.type === 'attachment') return String(n.attrs?.name ?? '');
    return (n.content ?? []).map(of).join('');
  };
  return of(node).replace(/\s+/g, ' ').trim();
}

export interface Heading {
  bid: string;
  level: number;
  words: string;
}

/** Every heading of a note, in the order of the page, also those inside callouts, lists and cells. */
export function headingsOf(doc: DocNode): Heading[] {
  const out: Heading[] = [];
  const visit = (n: DocNode) => {
    if (n.type === 'heading')
      out.push({ bid: String(n.attrs?.bid ?? ''), level: Number(n.attrs?.level ?? 1), words: headingWords(n) });
    else n.content?.forEach(visit);
  };
  visit(doc);
  return out;
}

const plain = (s: string) => s.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();

/** The heading a link names: by its id, or by its words. An empty heading line, as one is left where the words were
    cut or dragged away, is none. */
export function findHeading<T extends { bid: string; words: string }>(all: T[], anchor: string): T | undefined {
  const words = plain(anchor);
  return all.find((h) => h.words && h.bid === anchor) ?? all.find((h) => h.words && plain(h.words) === words);
}

/** Between the name of the note and the words of the heading, in a link made to a heading. */
export const SEPARATOR = ' › ';

/** A link made by "Copy link to this heading": it says the heading's words after the note's name, of today. A link of
    before, which names a heading and says only the note, stays as it was. */
export const isHeadingLink = (attrs: { anchor?: unknown; label?: unknown; title?: unknown }): boolean =>
  Boolean(attrs.anchor) && (attrs.label ?? null) === null && String(attrs.title ?? '').includes(SEPARATOR);

/** By which a heading link's words of today are kept while they are shown. */
export const headingKey = (id: string, anchor: string) => `${id}#${anchor}`;

/** What a link made to a heading says: the note's name and the heading's words of today; the link as it was made
    where the heading is gone; the note's name for every other link. */
export function linkSays(
  attrs: { anchor?: unknown; label?: unknown; title?: unknown },
  name: string | undefined,
  heading: string | null | undefined,
): string {
  const title = String(attrs.title ?? '');
  if (!isHeadingLink(attrs)) return name ?? title;
  return name !== undefined && heading ? `${name}${SEPARATOR}${heading}` : title;
}

/** The links of these blocks that were made to a heading, each pair of note and anchor once. */
export function headingLinksIn(doc: DocNode): [string, string][] {
  const out = new Map<string, [string, string]>();
  const visit = (n: DocNode) => {
    const id = n.attrs?.id as string | null | undefined;
    const anchor = n.attrs?.anchor as string;
    if (n.type === 'noteLink' && id && isHeadingLink(n.attrs!)) out.set(headingKey(id, anchor), [id, anchor]);
    n.content?.forEach(visit);
  };
  visit(doc);
  return [...out.values()];
}
