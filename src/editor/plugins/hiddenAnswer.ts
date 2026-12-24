/* Hidden answers that are shown for this visit only: what was opened to show a found word or a heading is
   drawn open, and the note itself is left as it was. The next time the note is opened it is closed again. */

import { Extension } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

interface Shown {
  bids: ReadonlySet<string>;
  set: DecorationSet;
}
export const answersKey = new PluginKey<Shown>('answers');
type Ask = { show: string[] } | { hide: string };

function draw(doc: PMNode, bids: ReadonlySet<string>): Shown {
  const list: Decoration[] = [];
  if (bids.size)
    doc.descendants((node, pos) => {
      if (node.type.name === 'details' && bids.has(node.attrs.bid as string))
        list.push(Decoration.node(pos, pos + node.nodeSize, { class: 'is-seen' }));
      return !node.isTextblock;
    });
  return { bids, set: DecorationSet.create(doc, list) };
}

/** The ids of the hidden answers round `pos` whose answer is not to be seen. */
export function closedAround(state: EditorState, pos: number): string[] {
  const $pos = state.doc.resolve(pos);
  const out: string[] = [];
  for (let d = $pos.depth; d > 0; d -= 1) {
    const node = $pos.node(d);
    if (node.type.name !== 'detailsContent') continue;
    const bid = $pos.node(d - 1).attrs.bid as string | undefined;
    if (bid && !answersKey.getState(state)?.bids.has(bid)) out.push(bid);
  }
  return out;
}

export const HiddenAnswers = Extension.create({
  name: 'hiddenAnswers',
  addProseMirrorPlugins() {
    return [
      new Plugin<Shown>({
        key: answersKey,
        state: {
          init: (_, s) => draw(s.doc, new Set()),
          apply: (tr, old) => {
            const ask = tr.getMeta(answersKey) as Ask | undefined;
            if (!ask) return tr.docChanged && old.bids.size ? draw(tr.doc, old.bids) : old;
            const bids = new Set(old.bids);
            if ('show' in ask) for (const bid of ask.show) bids.add(bid);
            else bids.delete(ask.hide);
            return draw(tr.doc, bids);
          },
        },
        props: { decorations: (s) => answersKey.getState(s)?.set },
        view: (view) => {
          // The arrow of an answer that is only shown hides it again. Caught before the answer's own button,
          // which would write "open" into the note instead. An answer the note itself has open is left to it.
          const press = (e: MouseEvent) => {
            const button = (e.target as Element).closest?.('[data-type="details"].is-seen > button');
            const box = button?.parentElement;
            if (!box || box.classList.contains('is-open')) return;
            const inside = box.querySelector(':scope > div');
            if (!inside) return;
            const $at = view.state.doc.resolve(view.posAtDOM(inside, 0));
            for (let d = $at.depth; d >= 0; d -= 1)
              if ($at.node(d).type.name === 'details') {
                e.preventDefault();
                e.stopPropagation();
                view.dispatch(view.state.tr.setMeta(answersKey, { hide: $at.node(d).attrs.bid as string }));
                return;
              }
          };
          view.dom.addEventListener('click', press, true);
          return { destroy: () => view.dom.removeEventListener('click', press, true) };
        },
      }),
    ];
  },
});
