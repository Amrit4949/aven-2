/* Folding under a heading. The hidden blocks stay in the document and in the page
   and are only not drawn, so nothing can be lost by folding, and a search still finds
   them. The fold itself is part of the note: it is there again tomorrow. */

import { Extension } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

export const foldingKey = new PluginKey<{ set: DecorationSet; hidden: [number, number][] }>('folding');
const GUTTER = 26;

/** What each folded heading hides: everything up to the next heading of its level or above. */
export function hiddenRanges(doc: PMNode): [number, number][] {
  const out: [number, number][] = [];
  let level = 0;
  let from = 0;
  doc.forEach((node, offset) => {
    if (node.type.name === 'heading' && level && (node.attrs.level as number) <= level) {
      if (offset > from) out.push([from, offset]);
      level = 0;
    }
    if (!level && node.type.name === 'heading' && node.attrs.folded) {
      level = node.attrs.level as number;
      from = offset + node.nodeSize;
    }
  });
  if (level && doc.content.size > from) out.push([from, doc.content.size]);
  return out;
}

function read(doc: PMNode) {
  const hidden = hiddenRanges(doc);
  const list: Decoration[] = [];
  for (const [from, to] of hidden)
    doc.nodesBetween(from, to, (node, pos, parent) => {
      if (parent === doc) list.push(Decoration.node(pos, pos + node.nodeSize, { class: 'is-folded-away' }));
      return false;
    });
  return { hidden, set: DecorationSet.create(doc, list) };
}

/** Opens every folded heading that hides `pos`: a chapter, and the part folded inside it. */
export function reveal(state: EditorState, pos: number, tr: Transaction = state.tr): Transaction | null {
  const over: { at: number; level: number; node: PMNode }[] = []; // the headings `pos` sits under
  state.doc.forEach((node, offset) => {
    if (node.type.name !== 'heading' || offset >= pos) return;
    const level = node.attrs.level as number;
    while (over.length && over[over.length - 1]!.level >= level) over.pop();
    over.push({ at: offset, level, node });
  });
  const folded = over.filter((h) => h.node.attrs.folded && pos >= h.at + h.node.nodeSize);
  for (const h of folded) tr.setNodeMarkup(h.at, null, { ...h.node.attrs, folded: false });
  return folded.length ? tr : null;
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
          if (dispatch) {
            tr.setNodeMarkup(at, null, { ...node.attrs, folded: !node.attrs.folded });
            // The caret must not stay in what has just been hidden.
            if (!node.attrs.folded && state.selection.from > at + node.nodeSize) {
              const Sel = state.selection.constructor as unknown as { near: (p: unknown, d: number) => never };
              tr.setSelection(Sel.near(tr.doc.resolve(at + node.nodeSize - 1), -1));
            }
          }
          return true;
        },
      foldAll:
        (folded) =>
        ({ state, tr, dispatch }) => {
          if (dispatch)
            state.doc.forEach((n, o) => {
              if (n.type.name === 'heading' && n.attrs.folded !== folded)
                tr.setNodeMarkup(o, null, { ...n.attrs, folded });
            });
          return true;
        },
    };
  },
  addKeyboardShortcuts() {
    return {
      'Mod-.': () => this.editor.commands.toggleFold(),
      Enter: () => {
        // Enter at the end of a folded heading opens it: words must never go in unseen.
        const { selection, doc } = this.editor.state;
        const h = selection.$from.parent;
        if (h.type.name !== 'heading' || !h.attrs.folded) return false;
        this.editor.view.dispatch(
          this.editor.state.tr.setNodeMarkup(selection.$from.before(), null, { ...h.attrs, folded: false }),
        );
        return !doc;
      },
    };
  },
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: foldingKey,
        state: { init: (_, s) => read(s.doc), apply: (tr, old) => (tr.docChanged ? read(tr.doc) : old) },
        appendTransaction: (trs, _old, state) => {
          if (!trs.some((t) => t.selectionSet)) return null;
          const { from, to } = state.selection; // moving in by the keyboard, by a search or by a link opens the fold
          const hit = foldingKey.getState(state)?.hidden.some(([a, b]) => from > a && to < b);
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
