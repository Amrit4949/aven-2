/* A heading that is cut and pasted is the same heading: it keeps its id, so that links to it still find it. Copied,
   it is a new one, as every pasted block is. */

import { Extension } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Plugin } from '@tiptap/pm/state';
import { shortId } from '../../shared/doc/ids';

interface Cut {
  bid: string;
  like: string;
}

const like = (node: PMNode) => JSON.stringify([node.attrs.level, node.textContent]);
const headings = (doc: PMNode, each: (node: PMNode, pos: number) => void) =>
  doc.descendants((node, pos) => {
    if (node.type.name === 'heading') each(node, pos);
    return !node.isTextblock;
  });

export const HeadingIds = Extension.create({
  name: 'headingIds',
  addProseMirrorPlugins() {
    let cut: Cut[] = [];
    let pasting = false;
    return [
      new Plugin({
        props: {
          handleDOMEvents: {
            cut: (view) => {
              const { from, to } = view.state.selection;
              cut = [];
              view.state.doc.nodesBetween(from, to, (node) => {
                if (node.type.name === 'heading' && node.attrs.bid) cut.push({ bid: String(node.attrs.bid), like: like(node) }); // prettier-ignore
                return !node.isTextblock;
              });
              return false;
            },
            paste: () => {
              pasting = true;
              return false;
            },
          },
        },
        appendTransaction: (trs, before, after) => {
          if (!pasting || !cut.length || !trs.some((t) => t.docChanged)) return null;
          pasting = false;
          const old = new Map<string, string>();
          headings(before.doc, (n) => old.set(String(n.attrs.bid), like(n)));
          // Ids that a heading with words still holds.
          const held = new Set<string>();
          headings(after.doc, (n) => {
            if (n.content.size) held.add(String(n.attrs.bid));
          });
          const tr = after.tr;
          const taken = new Set<string>();
          headings(after.doc, (node, pos) => {
            const bid = String(node.attrs.bid ?? '');
            // Only one that this paste made or filled.
            if (!bid || old.get(bid) === like(node)) return;
            const same = cut.find((c) => c.like === like(node) && !held.has(c.bid) && !taken.has(c.bid));
            if (!same) return;
            taken.add(same.bid);
            tr.setNodeAttribute(pos, 'bid', same.bid);
          });
          // The empty line a cut left behind gives its id up.
          headings(after.doc, (node, pos) => {
            if (!node.content.size && taken.has(String(node.attrs.bid))) tr.setNodeAttribute(pos, 'bid', shortId());
          });
          return tr.steps.length ? tr : null;
        },
      }),
    ];
  },
});
