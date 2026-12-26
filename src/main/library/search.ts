/* Turns "which notes" (a notebook, a tag, typed words) into one SQL question. */

import type { SQLInputValue } from 'node:sqlite';
import { parseQuery } from '../../shared/search/parse';

export interface Where {
  notebookId?: string;
  /** Every note of every notebook in this space. */
  spaceId?: string;
  /** Only what was clipped from elsewhere. */
  clips?: boolean;
  tag?: string;
  trashed?: boolean;
  pinned?: boolean;
  /** Pinned notes stand on top of a list, unless it is about time only. */
  byTimeOnly?: boolean;
  query?: string;
  /** Found words keep the order of the list, and are not sorted by how well they match. */
  keepOrder?: boolean;
}
export type Sort = 'updated' | 'created' | 'title';
export interface Question {
  and: string[];
  values: SQLInputValue[];
  order: string;
  match: string;
  /** The words and phrases typed, to be shown where they are found, and both together. */
  words: string[];
  phrases: string[];
  insideWords: string[];
  unknown: string[];
  /** Whether anything typed narrows the notes down. */
  narrows: boolean;
}

const ORDER: Record<Sort, string> = {
  updated: 'n.updatedAt DESC',
  created: 'n.createdAt DESC',
  title: "n.title = '', n.title COLLATE NOCASE",
};
const quote = (s: string) => `"${s.replace(/"/g, '""')}"`;
const hasLetter = (s: string) => /[\p{L}\p{N}]/u.test(s);
export const likeInside = (word: string) => `%${word.replace(/[\\%_]/g, '\\$&')}%`;

/** With `known`, words the search does not know are left out. */
export function question(where: Where, sort: Sort, now: number, known = false): Question {
  const q = parseQuery(where.query ?? '', now);
  if (known) {
    const understood = (w: string) => !q.unknown.includes(w);
    q.words = q.words.filter(understood);
    q.phrases = q.phrases.filter(understood);
    q.not = q.not.filter(understood);
  }
  const trashed = where.trashed || q.is.includes('trashed');
  const and = [`n.trashedAt IS ${trashed ? 'NOT ' : ''}NULL`];
  const values: SQLInputValue[] = [];
  const need = (sql: string, ...v: SQLInputValue[]) => {
    and.push(sql);
    values.push(...v);
  };

  if (where.notebookId) need('n.notebookId = ?', where.notebookId);
  if (where.spaceId)
    need('n.notebookId IN (SELECT id FROM notebooks WHERE spaceId = ? AND deletedAt IS NULL)', where.spaceId);
  if (where.clips) need("n.kind = 'clip'");
  if (where.tag)
    need("n.id IN (SELECT noteId FROM note_tags WHERE tag = ? OR tag LIKE ? || '/%')", where.tag, where.tag);
  const given = and.length;
  if (where.pinned || q.is.includes('pinned')) need('n.pinnedAt IS NOT NULL');
  if (q.is.includes('untagged')) need('n.id NOT IN (SELECT noteId FROM note_tags)');
  if (q.is.includes('clip')) need("n.kind = 'clip'");
  for (const s of q.source) need("fold(n.source) LIKE ? ESCAPE '\\'", likeInside(s));
  for (const w of q.not)
    need('n.id NOT IN (SELECT noteId FROM find WHERE find MATCH ?)', hasLetter(w) ? quote(w) : '"\u0001"');
  for (const t of q.tags)
    need("n.id IN (SELECT noteId FROM note_tags WHERE fold(tag) = ? OR fold(tag) LIKE ? || '/%')", t, t);
  for (const t of q.notTags) need('n.id NOT IN (SELECT noteId FROM note_tags WHERE fold(tag) = ?)', t);
  for (const n of q.notebooks)
    need("n.notebookId IN (SELECT id FROM notebooks WHERE fold(name) LIKE '%' || ? || '%')", n);
  for (const h of [...q.has, ...q.highlight.map((c) => `hl:${c}`)]) need("n.has LIKE '% ' || ? || ' %'", h);
  for (const [column, span] of [
    ['updatedAt', q.updated],
    ['createdAt', q.created],
  ] as const) {
    if (span) need(`n.${column} >= ? AND n.${column} < ?`, span[0], Math.min(span[1], Number.MAX_SAFE_INTEGER));
  }

  const terms = [...q.words.map((w) => `${quote(w)}*`), ...q.phrases.map(quote)].filter(hasLetter);
  // In the trash the last time of a note is when it was put there: what went together stands together, on top.
  const order = where.trashed && sort === 'updated' ? `n.trashedAt DESC, ${ORDER.updated}` : ORDER[sort];
  const match = terms.join(' AND ');
  return {
    and,
    values,
    order,
    match,
    words: q.words.filter(hasLetter),
    phrases: q.phrases.filter(hasLetter),
    insideWords: [...q.words, ...q.phrases].filter(hasLetter),
    unknown: q.unknown,
    narrows: Boolean(match) || and.length > given || q.is.includes('trashed'),
  };
}
