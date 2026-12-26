/* Finding words inside the open note, for the find bar and for the words lit after a search. What is found
   is only drawn over the page: it is never written into the note.

   Words are looked for in the joined text of each block, so a match may run over bold and plain. A picture
   or a link counts as one sign. Both sides are compared after NFC, so a letter typed in two parts finds the
   same letter typed in one, and without the joiners some keyboards put into Hindi words; where that changes the
   number of units, the map from letters to places holds. */

import { Extension } from '@tiptap/core';
import type { Mark, Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { withoutJoiners } from '../../shared/text/joiners';

export interface Hit {
  from: number;
  to: number;
}
export const MOST_HITS = 5000;
/** Stands for a picture, a link or a line break: one place in the note, and no word of its own. */
const SIGN = '\uFFFC';

interface Folded {
  text: string;
  /** For each unit of `text`: where its letter starts and ends in the block. */
  from: ArrayLike<number>;
  to: ArrayLike<number>;
}
const letters = new Intl.Segmenter();
const same = (s: string, exact: boolean): string => {
  const whole = withoutJoiners(s).replace(/\u00a0/g, ' ');
  return exact ? whole : whole.toLowerCase();
};

export function foldText(raw: string, exact: boolean): Folded {
  // Most blocks are plain English: one unit is one place.
  if (!/[^\p{ASCII}\uFFFC]/u.test(raw)) {
    const places = Array.from({ length: raw.length }, (_, i) => i);
    return { text: exact ? raw : raw.toLowerCase(), from: places, to: places.map((i) => i + 1) };
  }
  let text = '';
  const from: number[] = [];
  const to: number[] = [];
  for (const { segment, index } of letters.segment(raw)) {
    const f = same(segment, exact);
    // The units of the note that are compared: all but joiners.
    const own = Array.from({ length: segment.length }, (_, i) => i);
    const compared = f.length < segment.length ? own.filter((i) => !/[\u200c\u200d]/.test(segment[i]!)) : own;
    const oneForOne = f.length === compared.length && segment === segment.normalize('NFC');
    for (let i = 0; i < f.length; i += 1) {
      from.push(index + (oneForOne ? compared[i]! : 0));
      to.push(index + (oneForOne ? compared[i]! + 1 : segment.length));
    }
    text += f;
  }
  return { text, from, to };
}

/** A block of a note never changes, a new one takes its place: so its folded text is made once. */
const known = [new WeakMap<PMNode, Folded>(), new WeakMap<PMNode, Folded>()];
function foldBlock(node: PMNode, exact: boolean): Folded {
  const kept = known[exact ? 1 : 0]!;
  let folded = kept.get(node);
  if (!folded) {
    // Every picture, link and break takes one place, as a letter does: a place in this text is a place in the block.
    folded = foldText(node.textBetween(0, node.content.size, undefined, SIGN), exact);
    kept.set(node, folded);
  }
  return folded;
}

const inWord = /[\p{L}\p{M}\p{N}]/u;

/** The places of one word or phrase. With `starts`, only where a word begins with it, unless none does:
    that is how the search of the whole library looks. */
function placesOf(doc: PMNode, words: string, exact: boolean, starts: boolean, most: number): Hit[] {
  const sought = same(words.replaceAll(SIGN, ''), exact);
  if (!sought) return [];
  const hits: Hit[] = [];
  doc.descendants((node, pos) => {
    if (hits.length >= most) return false;
    if (!node.isTextblock) return true;
    const { text, from, to } = foldBlock(node, exact);
    let last = 0;
    for (let i = text.indexOf(sought); i >= 0 && hits.length < most; i = text.indexOf(sought, i + sought.length)) {
      if (starts && i > 0 && inWord.test(text[i - 1]!)) continue;
      const a = from[i]!;
      if (a < last) continue;
      last = to[i + sought.length - 1]!;
      hits.push({ from: pos + 1 + a, to: pos + 1 + last });
    }
    return false;
  });
  return hits.length || !starts ? hits : placesOf(doc, words, exact, false, most);
}

/** Every place of any of the words, in the order of the note. */
export function findIn(doc: PMNode, words: string[], exact: boolean, starts = false, most = MOST_HITS): Hit[] {
  if (words.length === 1) return placesOf(doc, words[0]!, exact, starts, most);
  const all = words.flatMap((w) => placesOf(doc, w, exact, starts, most)).sort((a, b) => a.from - b.from);
  let end = 0;
  return all.filter((h) => (h.from >= end ? (end = h.to) > 0 : false)).slice(0, most);
}

/** The marks that new words take in place of old ones: those of the first letter. A comment or a drawing of
    the pen on a later letter comes along too, since it is the owner's own and not a way of writing. */
function marksFor(doc: PMNode, { from, to }: Hit): readonly Mark[] {
  let marks: readonly Mark[] = doc.resolve(from).nodeAfter?.marks ?? [];
  doc.nodesBetween(from, to, (node) => {
    for (const m of node.marks) if (['ink', 'comment'].includes(m.type.name)) marks = m.addToSet(marks);
  });
  return marks;
}

/** Puts other words in the place of each hit, all in one step. Words that already read so stay as they are,
    with their looks. Null when nothing would change. */
export function replaceHits(state: EditorState, hits: Hit[], words: string): Transaction | null {
  const tr = state.tr;
  for (let i = hits.length - 1; i >= 0; i -= 1) {
    const hit = hits[i]!;
    if (state.doc.textBetween(hit.from, hit.to, undefined, SIGN) === words) continue;
    if (words) tr.replaceWith(hit.from, hit.to, state.schema.text(words, marksFor(state.doc, hit)));
    else tr.delete(hit.from, hit.to);
  }
  // Named, so that it is a step of its own for undo and is never taken for typing.
  return tr.docChanged ? tr.setMeta('uiEvent', 'replace') : null;
}

export interface FindState {
  words: string[];
  exact: boolean;
  /** Lit after a search of the library: no bar, and gone at the first change. */
  lit: boolean;
  hits: Hit[];
  /** The current hit, -1 when there is none. */
  at: number;
  /** A sign is being composed, so the page was left alone: to be looked through again. */
  stale: boolean;
  /** With very many hits, the stretch of the note whose hits are drawn. */
  span: Hit | null;
  set: DecorationSet;
}
export type FindAsk =
  /** `near`: the current hit is the first that starts there or later. */
  | { do: 'look'; words: string[]; exact: boolean; lit?: boolean; near: number }
  | { do: 'at'; at: number }
  | { do: 'draw'; span: Hit }
  | { do: 'again' }
  | { do: 'off' };

export const findKey = new PluginKey<FindState | null>('find');

/* Every drawn hit is a piece of the page. With thousands of them one typed letter took more than 50 ms, so
   beyond this many only those near what is on the screen are drawn. All of them are counted and reached. */
const DRAW_ALL = 300;

function drawn(doc: PMNode, s: Omit<FindState, 'set'>): FindState {
  const list: Decoration[] = [];
  s.hits.forEach((h, i) => {
    const near =
      s.hits.length <= DRAW_ALL ||
      (s.span ? h.to > s.span.from && h.from < s.span.to : Math.abs(i - s.at) <= DRAW_ALL / 2);
    if (near || i === s.at)
      list.push(Decoration.inline(h.from, h.to, { class: i === s.at ? 'find-hit is-at' : 'find-hit' }));
  });
  return { ...s, set: DecorationSet.create(doc, list) };
}

function look(doc: PMNode, words: string[], exact: boolean, lit: boolean, near: number): FindState {
  const hits = findIn(doc, words, exact, lit);
  const after = hits.findIndex((h) => h.from >= near);
  const at = hits.length ? Math.max(0, after) : -1;
  return drawn(doc, { words, exact, lit, hits, at, stale: false, span: null });
}

function next(tr: Transaction, old: FindState | null): FindState | null {
  const ask = tr.getMeta(findKey) as FindAsk | undefined;
  if (ask?.do === 'off') return null;
  if (ask?.do === 'look') return look(tr.doc, ask.words, ask.exact, ask.lit ?? false, ask.near);
  if (!old) return null;
  if (ask?.do === 'draw') return drawn(tr.doc, { ...old, span: ask.span });
  if (ask?.do === 'at') {
    const n = old.hits.length;
    return n ? drawn(tr.doc, { ...old, at: ((ask.at % n) + n) % n }) : old;
  }
  const near = old.at >= 0 ? tr.mapping.map(old.hits[old.at]!.from) : 0;
  if (ask?.do === 'again') return old.lit ? null : look(tr.doc, old.words, old.exact, false, near);
  if (!tr.docChanged) return old;
  // While an input method composes, what is drawn around it must not be made anew.
  if (tr.getMeta('composition') !== undefined)
    return {
      ...old,
      stale: true,
      hits: old.hits.map((h) => ({ from: tr.mapping.map(h.from), to: tr.mapping.map(h.to) })),
      set: old.set.map(tr.mapping, tr.doc),
    };
  return old.lit ? null : look(tr.doc, old.words, old.exact, false, near);
}

/** Keeps the drawn hits those near what is on the screen, when there are too many to draw them all. */
function follow(view: EditorView) {
  let frame = 0;
  const check = () => {
    frame = 0;
    const s = findKey.getState(view.state);
    const page = view.dom.closest('.note-scroll');
    if (!s || !page || s.hits.length <= DRAW_ALL) return;
    // The blocks of the note that are in sight. Folded ones take no room and are passed over.
    const box = page.getBoundingClientRect();
    let from = -1;
    let to = -1;
    for (const block of view.dom.children) {
      const at = block.getBoundingClientRect();
      if (!at.height || at.bottom < box.top) continue;
      if (at.top > box.bottom) break;
      // Inside the block, or just before it where the block is drawn by its own view.
      const $at = view.state.doc.resolve(view.posAtDOM(block, 0));
      const start = $at.depth ? $at.before(1) : $at.pos;
      if (from < 0) from = start;
      to = start + ($at.depth ? $at.node(1).nodeSize : ($at.nodeAfter?.nodeSize ?? 0));
    }
    if (from < 0 || (s.span && from >= s.span.from && to <= s.span.to)) return;
    const more = Math.ceil((to - from) / 2);
    const span = { from: Math.max(0, from - more), to: to + more };
    if (span.from !== s.span?.from || span.to !== s.span.to)
      view.dispatch(view.state.tr.setMeta(findKey, { do: 'draw', span } satisfies FindAsk));
  };
  const soon = () => {
    frame ||= requestAnimationFrame(check);
  };
  // Scrolling does not rise from the page to the window, so it is caught on the way down.
  window.addEventListener('scroll', soon, true);
  return {
    update: soon,
    destroy: () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', soon, true);
    },
  };
}

export const Find = Extension.create({
  name: 'find',
  addProseMirrorPlugins() {
    const settle = (view: { composing: boolean; state: EditorState; dispatch: (tr: Transaction) => void }) => {
      setTimeout(() => {
        if (findKey.getState(view.state)?.stale && !view.composing)
          view.dispatch(view.state.tr.setMeta(findKey, { do: 'again' } satisfies FindAsk));
      }, 50);
    };
    return [
      new Plugin<FindState | null>({
        key: findKey,
        state: { init: () => null, apply: next },
        view: follow,
        props: {
          decorations: (s) => findKey.getState(s)?.set,
          handleDOMEvents: {
            compositionend: (view) => {
              settle(view);
              return false;
            },
          },
        },
      }),
    ];
  },
});
