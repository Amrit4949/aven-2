/* What fits the special word being typed in the search box: the tags after "#", the notebooks after "in:",
   and the things a note can hold after "has:". */

import type { Notebook, Tag } from '../../main/library/places';
import { HAS } from '../../shared/search/parse';
import { withoutJoiners } from '../../shared/text/joiners';
import type { IconName } from '../ui/icons';

export interface Offer {
  id: string;
  icon: IconName;
  title: string;
  side?: string;
  /** The field as it is once this is taken, and where the caret stands then. */
  text: string;
  caret: number;
}

const HOLDS: Record<(typeof HAS)[number], string> = {
  picture: 'Pictures',
  todo: 'To-dos',
  'open-todo': 'To-dos not ticked',
  table: 'Tables',
  recording: 'Recordings',
  video: 'Videos',
  drawing: 'Drawings and pen marks',
  link: 'Links',
  comment: 'Comments',
  file: 'Files',
};
const MOST = 6;
const fold = (s: string) => withoutJoiners(s).toLowerCase();
const PLAIN_TAG = /^[\p{L}\p{M}\p{N}/_-]+$/u;

export function offersFor(
  text: string,
  caret: number,
  tags: Tag[],
  notebooks: Notebook[],
): { title: string; offers: Offer[] } {
  const none = { title: '', offers: [] };
  // Only at the end of a word.
  if (/\S/.test(text[caret] ?? '')) return none;
  const head = text.slice(0, caret);
  const found =
    /(^|\s)(-?)(tag|in|nb|notebook):"([^"]*)$/i.exec(head) ??
    /(^|\s)(-?)(#|tag:|in:|nb:|notebook:|has:)([^\s"]*)$/i.exec(head);
  if (!found) return none;
  const [, space = '', no = '', key = '', part = ''] = found;
  const sought = fold(part);
  const start = found.index + space.length;
  const offer = (word: string, rest: Omit<Offer, 'text' | 'caret' | 'id'>): Offer => {
    const before = `${text.slice(0, start)}${no}${word} `;
    return { ...rest, id: `offer:${word}`, text: before + text.slice(caret).trimStart(), caret: before.length };
  };
  const kind = key.toLowerCase().replace(':', '');
  const pick = <T>(all: T[], name: (t: T) => string, begins = false) => {
    // One typed out in full is taken as it is, so that Enter opens what is found.
    if (all.some((t) => fold(name(t)) === sought)) return [];
    return all.filter((t) => (begins ? fold(name(t)).startsWith(sought) : fold(name(t)).includes(sought)));
  };
  if (kind === '#' || kind === 'tag')
    return {
      title: 'Tags',
      offers: pick(tags, (t) => t.path)
        .slice(0, MOST)
        .map((t) => offer(PLAIN_TAG.test(t.path) ? `#${t.path}` : `tag:"${t.path}"`, { icon: 'tag', title: t.path })),
    };
  if (kind === 'has')
    return {
      title: 'Notes with',
      offers: pick([...HAS], (h) => h, true).map((h) =>
        offer(`has:${h}`, { icon: 'filter', title: `has:${h}`, side: HOLDS[h] }),
      ),
    };
  return {
    title: 'Notebooks',
    offers: pick(notebooks, (b) => b.name)
      .slice(0, MOST)
      .map((b) => {
        // A quote sign would end the name early: what stands before it still names the notebook.
        const name = b.name.split('"')[0]!.trim();
        return offer(/\s/.test(name) ? `in:"${name}"` : `in:${name}`, { icon: 'notebook', title: b.name });
      }),
  };
}
