/* The words after "#" that lead to a heading of a note's Markdown file, as readers of Markdown make them from the
   words of the heading: small letters, signs left out, a "-" for each space; a second heading of the same words gets
   "-1", the third "-2". All headings of the file count, its title line too. Vowel signs of Hindi and the marks that
   join its letters stay: without them the words are others. */

import { findHeading, headingWords } from '../doc/headings';
import type { DocNode } from '../doc/types';

/* The two joiners are written one by one: together in one class they read as one sign. */
const KEPT_NOT = /(?!\u200c|\u200d)[^\p{L}\p{M}\p{N}\p{Pc} -]/gu;

export function slugOf(words: string): string {
  return (
    words
      .toLowerCase()
      // A joiner counts only behind a letter or its sign; one left alone by a sign that goes would be unseen.
      .replace(/(?<![\p{L}\p{M}])(?:\u200c|\u200d)/gu, '')
      .replace(KEPT_NOT, '')
      .replace(/ /g, '-')
  );
}

interface Slugged {
  bid: string;
  words: string;
  slug: string;
}

/** The headings of a note with what stands after "#" for each. `title` is the file's first line; `comments` are the
    note's, in the order they are numbered. */
function slugged(title: string, doc: DocNode, comments: { id: string }[]): Slugged[] {
  const used = new Map<string, number>();
  const slug = (words: string): string => {
    const base = slugOf(words);
    let out = base;
    while (used.has(out)) {
      const n = used.get(base)! + 1;
      used.set(base, n);
      out = `${base}-${n}`;
    }
    used.set(out, 0);
    return out;
  };
  slug(title.replace(/\s+/g, ' ').trim());

  // A comment's number stands behind its first words, and in a heading it is part of what the reader sees there.
  const numbers = new Map(comments.map((c, i) => [c.id, i + 1]));
  const signed = new Set<string>();
  const signsIn = (n: DocNode): string => {
    let out = '';
    for (const mark of n.marks ?? []) {
      const id = mark.type === 'comment' ? String(mark.attrs?.id) : '';
      if (numbers.has(id) && !signed.has(id)) {
        signed.add(id);
        out += String(numbers.get(id));
      }
    }
    return out + (n.content ?? []).map(signsIn).join('');
  };
  const all: Slugged[] = [];
  const visit = (n: DocNode) => {
    if (n.type === 'heading') {
      const words = headingWords(n);
      all.push({ bid: String(n.attrs?.bid ?? ''), words, slug: slug(`${words}${signsIn(n)}`) });
    } else if (n.content?.some((c) => c.type === 'text')) signsIn(n);
    else n.content?.forEach(visit);
  };
  visit(doc);
  return all;
}

/** Answers, for an anchor as a link names it (a heading's id, or its words), what stands after "#"; null where no
    heading is meant. */
export function anchorsOf(
  title: string,
  doc: DocNode,
  comments: { id: string }[] = [],
): (anchor: string) => string | null {
  const all = slugged(title, doc, comments);
  return (anchor) => findHeading(all, anchor)?.slug || null;
}

/** The other way round, for a file that comes in: the id of the heading that what stands after "#" leads to, as this
    app writes it, or by the heading's words, as some others do. */
export function headingsBySlug(title: string, doc: DocNode): (slug: string) => string | null {
  const all = slugged(title, doc, []);
  return (slug) => (all.find((h) => h.slug && h.slug === slug) ?? findHeading(all, slug))?.bid || null;
}
