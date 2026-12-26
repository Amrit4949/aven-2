/* The words the helper is asked about: kept in their place while the note is written in, and lit while the box is
   open, also when the keys are in its field. Only drawn: the note is not changed by it. */

import { Extension } from '@tiptap/core';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

export interface Asked {
  from: number;
  to: number;
}
export const askedKey = new PluginKey<Asked | null>('asked');

export const AskedRange = Extension.create({
  name: 'askedRange',
  addProseMirrorPlugins: () => [
    new Plugin<Asked | null>({
      key: askedKey,
      state: {
        init: () => null,
        apply: (tr, old) => {
          const next = tr.getMeta(askedKey) as { range: Asked | null } | undefined;
          if (next) return next.range;
          if (!old || !tr.docChanged) return old;
          const from = tr.mapping.map(old.from, 1);
          return { from, to: Math.max(from, tr.mapping.map(old.to, -1)) };
        },
      },
      props: {
        decorations: (state) => {
          const range = askedKey.getState(state);
          return range && range.to > range.from
            ? DecorationSet.create(state.doc, [Decoration.inline(range.from, range.to, { class: 'asked' })])
            : null;
        },
      },
    }),
  ],
});
