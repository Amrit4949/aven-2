/* Hidden answers. Which are open is kept here, for this visit only, and never in the note: opening, closing and
   testing oneself change no note, not its words, its time or its versions. All are closed when a note opens; a
   new one is open. The arrow before the visible line opens and closes one; a search or a link opens what it has
   to show.

   The nodes are TipTap's, with their keys. Only what draws them and what they keep is ours: TipTap's own view
   writes "open" into the note, or else forgets it at the next change. */

import type { Editor, NodeViewRenderer } from '@tiptap/core';
import { Details } from '@tiptap/extension-details';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, Selection, TextSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

interface Answers {
  /** The ids of the answers that are open. */
  open: ReadonlySet<string>;
  /** The ids of all answers that were in the note: one that is not among them is new. */
  known: ReadonlySet<string>;
  set: DecorationSet;
}
export const answersKey = new PluginKey<Answers>('answers');
export type AnswerAsk = { open: string[] } | { toggle: string } | { all: boolean };

type Answer = { node: PMNode; pos: number; bid: string };
const read = new WeakMap<PMNode, Answer[]>();
/** Every hidden answer of a note, with its place. A note's content never changes in place, so once is enough. */
export function answersIn(doc: PMNode): Answer[] {
  let out = read.get(doc);
  if (out) return out;
  out = [];
  doc.descendants((node, pos) => {
    if (node.type.name === 'details') out!.push({ node, pos, bid: String(node.attrs.bid ?? '') });
    return !node.isTextblock;
  });
  read.set(doc, out);
  return out;
}

/** Whether there are answers and all of them are open: what "Show or hide all answers" is lit by. */
export function allShown(state: EditorState): boolean {
  const all = answersIn(state.doc);
  const open = answersKey.getState(state)?.open;
  return all.length > 0 && all.every((a) => open?.has(a.bid));
}

/** An answer without an id yet (it gets one in the same step) counts as open, so that nothing is moved out of it. */
const isOpen = (open: ReadonlySet<string>, bid: string) => !bid || open.has(bid);

function draw(doc: PMNode, open: ReadonlySet<string>, known: ReadonlySet<string>): Answers {
  const list = answersIn(doc)
    .filter((a) => isOpen(open, a.bid))
    .map((a) => Decoration.node(a.pos, a.pos + a.node.nodeSize, { class: 'is-open' }, { open: true }));
  return { open, known, set: DecorationSet.create(doc, list) };
}

/** The ids of the hidden answers round `pos` whose answer is not to be seen. */
export function closedAround(state: EditorState, pos: number): string[] {
  const $pos = state.doc.resolve(pos);
  const open = answersKey.getState(state)?.open ?? new Set<string>();
  const out: string[] = [];
  for (let d = $pos.depth; d > 0; d -= 1) {
    const node = $pos.node(d);
    if (node.type.name !== 'detailsContent') continue;
    const bid = String($pos.node(d - 1).attrs.bid ?? '');
    if (!isOpen(open, bid)) out.push(bid);
  }
  return out;
}

/** The outermost closed answer whose hidden part holds `pos`. */
function hiding(state: EditorState, pos: number): { from: number; lineEnd: number; to: number } | null {
  const $pos = state.doc.resolve(pos);
  const open = answersKey.getState(state)?.open ?? new Set<string>();
  for (let d = 1; d <= $pos.depth; d += 1) {
    if ($pos.node(d).type.name !== 'detailsContent') continue;
    const box = $pos.node(d - 1);
    if (isOpen(open, String(box.attrs.bid ?? ''))) continue;
    const from = $pos.before(d - 1);
    return { from, lineEnd: from + 1 + box.child(0).nodeSize - 1, to: from + box.nodeSize };
  }
  return null;
}

/** Words never change out of sight: an undo, say, that writes into a closed answer opens it. */
function openWritten(state: EditorState): Transaction | null {
  const open = closedAround(state, state.selection.head);
  return open.length ? state.tr.setMeta(answersKey, { open } satisfies AnswerAsk).setMeta('addToHistory', false) : null;
}

/** The caret is never left, or moved, where it cannot be seen. Coming from above it goes on past the answer;
    else it stands at the end of the visible line. */
function outOfHiding(state: EditorState, was: EditorState): Transaction | null {
  const { selection } = state;
  const head = hiding(state, selection.head);
  const anchor = hiding(state, selection.anchor);
  const at = head ?? anchor;
  if (!at) return null;
  const forward = was.selection.head < at.from && selection.empty;
  const next = forward ? Selection.near(state.doc.resolve(at.to), 1) : TextSelection.create(state.doc, at.lineEnd);
  return state.tr.setSelection(next).setMeta('addToHistory', false);
}

const plugin = () =>
  new Plugin<Answers>({
    key: answersKey,
    state: {
      init: (_, s) => draw(s.doc, new Set(), new Set(answersIn(s.doc).map((a) => a.bid))),
      apply: (tr, old) => {
        const ask = tr.getMeta(answersKey) as AnswerAsk | undefined;
        if (!ask && !tr.docChanged) return old;
        const here = answersIn(tr.doc).filter((a) => a.bid);
        const open = new Set(old.open);
        const known = new Set(old.known);
        for (const { bid } of here)
          if (!known.has(bid)) {
            known.add(bid);
            open.add(bid);
          }
        if (ask && 'open' in ask) for (const bid of ask.open) open.add(bid);
        else if (ask && 'toggle' in ask) {
          if (!open.delete(ask.toggle)) open.add(ask.toggle);
        } else if (ask)
          for (const { bid } of here)
            if (ask.all) open.add(bid);
            else open.delete(bid);
        return draw(tr.doc, open, known);
      },
    },
    appendTransaction: (trs, was, state) => {
      if (trs.some((t) => t.docChanged)) return openWritten(state);
      return trs.some((t) => t.selectionSet || t.getMeta(answersKey)) ? outOfHiding(state, was) : null;
    },
    props: { decorations: (s) => answersKey.getState(s)?.set },
  });

const view: NodeViewRenderer = ({ node: first, view: editorView, getPos, decorations }) => {
  const dom = document.createElement('div');
  dom.dataset.type = 'details';
  const button = document.createElement('button');
  button.type = 'button';
  const content = document.createElement('div');
  dom.append(button, content);
  const say = (shown: readonly Decoration[]) => {
    const open = shown.some((d) => (d.spec as { open?: boolean }).open);
    button.setAttribute('aria-expanded', String(open));
    button.setAttribute('aria-label', open ? 'Hide the answer' : 'Show the answer');
    button.dataset.tip = open ? 'Hide the answer' : 'Show the answer';
  };
  say(decorations);
  // The caret stays where it is: opening an answer is reading, not moving.
  button.addEventListener('mousedown', (e) => e.preventDefault());
  button.addEventListener('click', () => {
    const pos = getPos();
    const bid = pos === undefined ? '' : String(editorView.state.doc.nodeAt(pos)?.attrs.bid ?? '');
    if (bid)
      editorView.dispatch(
        editorView.state.tr.setMeta(answersKey, { toggle: bid } satisfies AnswerAsk).setMeta('addToHistory', false),
      );
  });
  return {
    dom,
    contentDOM: content,
    update: (node, shown) => {
      if (node.type !== first.type) return false;
      say(shown);
      return true;
    },
    ignoreMutation: (m) =>
      m.type !== 'selection' && (!dom.contains(m.target) || m.target === dom || button.contains(m.target)),
  };
};

const letters = new Intl.Segmenter();
/** How much one Backspace takes away at the end of `text`: an emoji as a whole, of a letter of Hindi the last sign,
    as everywhere else in a note. Never half a sign. */
export function lastSign(text: string): number {
  const last = Array.from(letters.segment(text)).at(-1)?.segment ?? '';
  if (/[\p{Extended_Pictographic}\p{Regional_Indicator}\u20e3]/u.test(last)) return last.length;
  return Array.from(last).at(-1)?.length ?? 0;
}

/** Backspace in the visible line. TipTap's own takes one unit of the text, which is half of an emoji. */
function backInLine({ state, view: page }: Editor): boolean {
  const { $from, empty } = state.selection;
  if (!empty || $from.parent.type.name !== 'detailsSummary' || !$from.parentOffset) return false;
  const size = lastSign($from.parent.textBetween(0, $from.parentOffset));
  page.dispatch(state.tr.delete($from.pos - size, $from.pos).scrollIntoView());
  return true;
}

/** Backspace after an answer, or Delete before one, goes into it; an empty line it came from is taken away. The
    editor's own way is to choose the whole answer, and the next letter would be written over all of it. */
function besideAnswer({ state, view: page }: Editor, back: boolean): boolean {
  const { $from, empty } = state.selection;
  const { parent, depth } = $from;
  if (!empty || !depth || !parent.isTextblock) return false;
  if ($from.parentOffset !== (back ? 0 : parent.content.size)) return false;
  const edge = back ? $from.before() : $from.after();
  const $edge = state.doc.resolve(edge);
  const box = back ? $edge.nodeBefore : $edge.nodeAfter;
  if (box?.type.name !== 'details') return false;
  const { tr } = state;
  const index = $from.index(depth - 1);
  if (!parent.content.size && $from.node(depth - 1).canReplace(index, index + 1))
    tr.delete($from.before(), $from.after());
  const at = back ? edge - box.nodeSize : tr.mapping.map(edge);
  const open = isOpen(answersKey.getState(state)?.open ?? new Set(), String(box.attrs.bid ?? ''));
  const lineEnd = at + box.child(0).nodeSize;
  const into = back && open ? Selection.near(tr.doc.resolve(at + box.nodeSize - 1), -1) : TextSelection.create(tr.doc, back ? lineEnd : at + 2); // prettier-ignore
  page.dispatch(tr.setSelection(into).scrollIntoView());
  return true;
}

export const HiddenAnswer = Details.extend({
  addNodeView: () => view,
  addKeyboardShortcuts() {
    return {
      ...this.parent?.(),
      Backspace: ({ editor }) =>
        backInLine(editor) || besideAnswer(editor, true) || (this.parent?.().Backspace?.({ editor }) ?? false),
      Delete: ({ editor }) => besideAnswer(editor, false),
    };
  },
  addProseMirrorPlugins: () => [plugin()],
}).configure({ persist: false });
