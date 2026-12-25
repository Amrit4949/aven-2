/* Folding under a heading. The hidden blocks stay in the document and in the page
   and are only not drawn, so nothing can be lost by folding, and a search still finds
   them.

   Which headings are folded is remembered apart from the note (the setting `folds`), so folding and opening
   change no note: not its words, its time, its revision or its versions. A heading that was folded in the note
   itself, by an earlier version, still says how it starts.

   To show what a search or a link points at, a fold can also be opened for this visit only. */

import { Extension } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { answersKey, closedAround, type AnswerAsk } from './hiddenAnswer';

/** What is remembered for one note: headings, by their ids, that are not as the note itself says. */
export type Kept = Record<string, boolean>;

interface Folds {
  set: DecorationSet;
  hidden: [number, number][];
  /** The note these are of; null until it has been told. */
  note: string | null;
  own: ReadonlyMap<string, boolean>;
  /** Folded headings that are shown open for this visit, by their ids. */
  seen: ReadonlySet<string>;
}
export const foldingKey = new PluginKey<Folds>('folding');
export interface FoldAsk {
  load?: { note: string; folds: Kept };
  keep?: [string, boolean][];
  show?: string[];
  hide?: string[] | 'all';
}
const GUTTER = 26;
const NONE: ReadonlySet<string> = new Set();

const bidOf = (node: PMNode) => String(node.attrs.bid ?? '');
const isFolded = (node: PMNode, own: ReadonlyMap<string, boolean>) =>
  own.get(bidOf(node)) ?? Boolean(node.attrs.folded);

/** What each folded heading hides: everything up to the next heading of its level or above. */
export function hiddenRanges(doc: PMNode, folded: (heading: PMNode) => boolean): [number, number][] {
  const out: [number, number][] = [];
  let level = 0;
  let from = 0;
  doc.forEach((node, offset) => {
    if (node.type.name === 'heading' && level && (node.attrs.level as number) <= level) {
      if (offset > from) out.push([from, offset]);
      level = 0;
    }
    if (!level && node.type.name === 'heading' && folded(node)) {
      level = node.attrs.level as number;
      from = offset + node.nodeSize;
    }
  });
  if (level && doc.content.size > from) out.push([from, doc.content.size]);
  return out;
}

function read(doc: PMNode, note: string | null, own: ReadonlyMap<string, boolean>, seen: ReadonlySet<string>): Folds {
  const hidden = hiddenRanges(doc, (h) => isFolded(h, own) && !seen.has(bidOf(h)));
  const list: Decoration[] = [];
  doc.forEach((node, pos) => {
    if (node.type.name === 'heading' && isFolded(node, own))
      list.push(
        Decoration.node(pos, pos + node.nodeSize, { class: seen.has(bidOf(node)) ? 'is-folded is-seen' : 'is-folded' }),
      );
  });
  for (const [from, to] of hidden)
    doc.nodesBetween(from, to, (node, pos, parent) => {
      if (parent === doc) list.push(Decoration.node(pos, pos + node.nodeSize, { class: 'is-folded-away' }));
      return false;
    });
  return { hidden, note, own, seen, set: DecorationSet.create(doc, list) };
}

/** The folded headings that `pos` sits under: a chapter, and the part folded inside it. */
function foldsOver(state: EditorState, pos: number): { at: number; node: PMNode }[] {
  const over: { at: number; level: number; node: PMNode }[] = []; // the headings `pos` sits under
  state.doc.forEach((node, offset) => {
    if (node.type.name !== 'heading' || offset >= pos) return;
    const level = node.attrs.level as number;
    while (over.length && over[over.length - 1]!.level >= level) over.pop();
    over.push({ at: offset, level, node });
  });
  const own = foldingKey.getState(state)?.own ?? new Map();
  return over.filter((h) => isFolded(h.node, own) && pos >= h.at + h.node.nodeSize);
}

const ask = (tr: Transaction, what: FoldAsk) => tr.setMeta(foldingKey, what).setMeta('addToHistory', false);

/** Opens every folded heading that hides `pos`: what moving there by the keys does. */
export function reveal(state: EditorState, pos: number, tr: Transaction = state.tr): Transaction | null {
  const seen = foldingKey.getState(state)?.seen ?? NONE;
  const folded = foldsOver(state, pos).filter((h) => !seen.has(bidOf(h.node)));
  return folded.length ? ask(tr, { keep: folded.map((h) => [bidOf(h.node), false]) }) : null;
}

/** Shows `pos` for this visit: folds over it and hidden answers round it are drawn open. Nothing is remembered. */
export function showHere(view: EditorView, pos: number): void {
  const { state } = view;
  const folds = foldsOver(state, pos)
    .map((h) => bidOf(h.node))
    .filter((bid) => bid && !foldingKey.getState(state)?.seen.has(bid));
  const answers = closedAround(state, pos);
  if (!folds.length && !answers.length) return;
  view.dispatch(ask(state.tr, { show: folds }).setMeta(answersKey, { open: answers } satisfies AnswerAsk));
}

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    folding: { toggleFold: (pos?: number) => ReturnType; foldAll: (folded: boolean) => ReturnType };
  }
}

export const Folding = Extension.create({
  name: 'folding',
  addCommands() {
    return {
      toggleFold:
        (pos) =>
        ({ state, tr, dispatch }) => {
          const $p = state.doc.resolve(pos ?? state.selection.from);
          let at: number | null = null;
          for (let i = $p.index(0); i >= 0 && at === null; i -= 1) {
            const n = state.doc.maybeChild(i);
            if (n?.type.name === 'heading') {
              at = 0;
              for (let k = 0; k < i; k += 1) at += state.doc.child(k).nodeSize;
            }
          }
          const node = at === null ? null : state.doc.nodeAt(at);
          if (at === null || !node) return false;
          const bid = bidOf(node);
          const now = foldingKey.getState(state);
          const folded = isFolded(node, now?.own ?? new Map());
          // A fold opened for this visit only is shut again, and what is remembered stays as it was.
          const shown = folded && Boolean(now?.seen.has(bid));
          if (dispatch) {
            ask(tr, shown ? { hide: [bid] } : { keep: [[bid, !folded]] });
            // The caret must not stay in what has just been hidden.
            if ((shown || !folded) && state.selection.from > at + node.nodeSize) {
              const Sel = state.selection.constructor as unknown as { near: (p: unknown, d: number) => never };
              tr.setSelection(Sel.near(tr.doc.resolve(at + node.nodeSize - 1), -1));
            }
          }
          return true;
        },
      foldAll:
        (folded) =>
        ({ state, tr, dispatch }) => {
          const keep: [string, boolean][] = [];
          state.doc.forEach((n) => {
            if (n.type.name === 'heading') keep.push([bidOf(n), folded]);
          });
          if (dispatch) ask(tr, { keep, hide: 'all' });
          return true;
        },
    };
  },
  addKeyboardShortcuts() {
    return {
      'Mod-.': () => this.editor.commands.toggleFold(),
      Enter: () => {
        // Enter at the end of a folded heading opens it: words must never go in unseen.
        const { state, view } = this.editor;
        const h = state.selection.$from.parent;
        if (h.type.name !== 'heading' || !isFolded(h, foldingKey.getState(state)?.own ?? new Map())) return false;
        view.dispatch(ask(state.tr, { keep: [[bidOf(h), false]] }));
        return false;
      },
    };
  },
  addProseMirrorPlugins() {
    return [
      new Plugin<Folds>({
        key: foldingKey,
        state: {
          init: (_, s) => read(s.doc, null, new Map(), NONE),
          apply: (tr, old) => {
            const what = tr.getMeta(foldingKey) as FoldAsk | undefined;
            if (!what) return tr.docChanged ? read(tr.doc, old.note, old.own, old.seen) : old;
            const { load, keep, show, hide } = what;
            const own = load ? new Map(Object.entries(load.folds)) : keep ? new Map([...old.own, ...keep]) : old.own;
            const seen = new Set(hide === 'all' ? [] : old.seen);
            for (const bid of show ?? []) seen.add(bid);
            if (hide && hide !== 'all') for (const bid of hide) seen.delete(bid);
            return read(tr.doc, load?.note ?? old.note, own, seen);
          },
        },
        appendTransaction: (trs, _old, state) => {
          // Moving in by the keyboard, by a search or by a link opens the fold. So does writing that takes the caret
          // in: the heading after a folded part, joined to it with Backspace, would else be gone from sight.
          if (!trs.some((t) => t.selectionSet || t.docChanged)) return null;
          const { from, to } = state.selection;
          // "Or at its edge": a drawing box chosen as a whole stands right at the edge of what is hidden.
          const hit = foldingKey.getState(state)?.hidden.some(([a, b]) => from >= a && to <= b);
          return hit ? reveal(state, from) : null;
        },
        props: {
          decorations: (s) => foldingKey.getState(s)?.set,
          handleDOMEvents: {
            mousedown: (view, e) => {
              const h = (e.target as HTMLElement).closest?.('h1,h2,h3');
              if (!h || e.button !== 0 || !view.dom.contains(h) || h.parentElement !== view.dom) return false;
              if (e.clientX - h.getBoundingClientRect().left > GUTTER) return false;
              e.preventDefault();
              return this.editor.commands.toggleFold(view.posAtDOM(h, 0));
            },
          },
        },
      }),
    ];
  },
});

/** What to remember of a note's folds: only the headings that are still there and differ from the note. */
export function toKeep(doc: PMNode, own: ReadonlyMap<string, boolean>): Kept {
  const out: Kept = {};
  doc.forEach((n) => {
    const folded = n.type.name === 'heading' ? own.get(bidOf(n)) : undefined;
    if (folded !== undefined && folded !== Boolean(n.attrs.folded)) out[bidOf(n)] = folded;
  });
  return out;
}
