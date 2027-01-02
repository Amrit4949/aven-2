/* What a person types in the search box, read into parts. It never throws: anything
   it does not understand is simply searched for as words, and named in `unknown`.
     word   "exact phrase"   -word   tag:polity   in:"Science & Tech"
     is:pinned   has:picture|todo|open-todo|table|recording|video|drawing|link|comment
     hl:green   updated:week   created:2026-12   source:example.org */

import { withoutJoiners } from '../text/joiners';

export interface Query {
  words: string[];
  phrases: string[];
  not: string[];
  tags: string[];
  notTags: string[];
  notebooks: string[];
  is: string[];
  has: string[];
  highlight: string[];
  updated: [number, number] | null;
  created: [number, number] | null;
  source: string[];
  /** Words written like a special word ("kind:clip", "is:favourite") that the search does not know. They are
      also among the words and phrases, to be looked for as written. */
  unknown: string[];
}

const KEYS = ['tag', 'in', 'nb', 'notebook', 'is', 'has', 'hl', 'updated', 'created', 'source'];
export const HAS = [
  'picture',
  'todo',
  'open-todo',
  'table',
  'recording',
  'video',
  'drawing',
  'link',
  'comment',
  'file',
] as const;
const IS = ['pinned', 'trashed', 'untagged', 'clip'];
const COLOURS = ['yellow', 'green', 'blue', 'pink', 'orange'];
const DAY = 86_400_000;

/** "today", "week", "7d", "2026", "2026-12", "2026-12-22" as a span of time, or null. */
export function spanOf(value: string, now: number): [number, number] | null {
  const day = new Date(now);
  day.setHours(0, 0, 0, 0);
  const today = day.getTime();
  const v = value.toLowerCase();
  if (v === 'today') return [today, Infinity];
  if (v === 'yesterday') return [today - DAY, today];
  if (v === 'week') return [today - 6 * DAY, Infinity];
  if (v === 'month') return [today - 29 * DAY, Infinity];
  if (v === 'year') return [today - 364 * DAY, Infinity];
  const days = /^(\d{1,4})d$/.exec(v);
  if (days) return [today - (Number(days[1]) - 1) * DAY, Infinity];
  const date = /^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?$/.exec(v);
  if (!date) return null;
  const y = Number(date[1]);
  const m = date[2] ? Number(date[2]) - 1 : null;
  const d = date[3] ? Number(date[3]) : null;
  if ((m !== null && m > 11) || (d !== null && d > 31)) return null;
  const from = new Date(y, m ?? 0, d ?? 1);
  const to = d !== null ? new Date(y, m ?? 0, d + 1) : m !== null ? new Date(y, m + 1, 1) : new Date(y + 1, 0, 1);
  return [from.getTime(), to.getTime()];
}

/** A search narrowed by more words. A quote left open would swallow them into its phrase, so it is closed. */
export const narrowed = (query: string, more: string): string =>
  `${query}${query.split('"').length % 2 ? ' ' : '" '}${more}`;

export function parseQuery(input: string, now = Date.now()): Query {
  const q: Query = {
    words: [],
    phrases: [],
    not: [],
    tags: [],
    notTags: [],
    notebooks: [],
    is: [],
    has: [],
    highlight: [],
    updated: null,
    created: null,
    source: [],
    unknown: [],
  };
  // The search index has no joiners in its words either.
  const text = withoutJoiners(input).slice(0, 500);
  for (const m of text.matchAll(/(-?)(?:([a-z]+):)?(?:"([^"]*)"?|([^\s"]+))/gi)) {
    const no = m[1] === '-';
    const key = (m[2] ?? '').toLowerCase();
    const quoted = m[3] !== undefined;
    const value = (m[3] ?? m[4] ?? '').trim();
    // A special word still waiting for what comes after its colon, as while it is typed.
    if (!value || (!key && !quoted && value.endsWith(':') && KEYS.includes(value.slice(0, -1).toLowerCase()))) continue;
    const low = value.toLowerCase();
    if (key === 'tag') (no ? q.notTags : q.tags).push(low.replace(/^#/, ''));
    else if (['in', 'nb', 'notebook'].includes(key)) q.notebooks.push(low);
    else if (key === 'is' && IS.includes(low)) q.is.push(low);
    else if (key === 'has' && (HAS as readonly string[]).includes(low)) q.has.push(low);
    else if (key === 'hl' && COLOURS.includes(low)) q.highlight.push(low);
    else if (key === 'updated' && spanOf(low, now)) q.updated = spanOf(low, now);
    else if (key === 'created' && spanOf(low, now)) q.created = spanOf(low, now);
    else if (key === 'source') q.source.push(low);
    else if (/^#[\p{L}\p{M}\p{N}/_-]+$/u.test(value) && !quoted) (no ? q.notTags : q.tags).push(low.slice(1));
    else {
      const word = key ? `${m[2]}:${value}` : value;
      // Not an address: "https://…" is meant as it stands.
      if (key && !value.startsWith('//')) q.unknown.push(word);
      if (no) q.not.push(word);
      else if (quoted) q.phrases.push(word);
      else q.words.push(word);
    }
  }
  return q;
}
