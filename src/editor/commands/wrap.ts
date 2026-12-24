/* Commands that put a box round what the caret is in: quote, callout, hidden answer.
   In a bullet the box goes round the whole list, since a list can stand inside a box but
   a box cannot stand where a bullet's first line must be. Pressed again, the box goes and
   everything in it stays. */

import { Extension } from '@tiptap/core';
import { Fragment, NodeRange, type Attrs, type ResolvedPos } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';
import { findWrapping } from '@tiptap/pm/transform';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    wrap: {
      toggleAround: (name: string, attrs?: Attrs) => ReturnType;
      toggleHidden: () => ReturnType;
    };
  }
}

const depthOf = ($p: ResolvedPos, name: string) => {
  for (let d = $p.depth; d > 0; d -= 1) if ($p.node(d).type.name === name) return d;
  return 0;
};
/** The blocks the selection covers, then the same one level further out, and so on up to the whole note. */
function* rangesOf($from: ResolvedPos, $to: ResolvedPos): Generator<NodeRange> {
  for (let d = $from.blockRange($to)?.depth ?? -1; d >= 0; d -= 1) yield new NodeRange($from, $to, d);
}

export const Wrap = Extension.create({
  name: 'wrap',
  addCommands() {
    return {
      toggleAround:
        (name, attrs) =>
        ({ state, tr, dispatch }) => {
          const { $from, $to } = state.selection;
          const type = state.schema.nodes[name];
          if (!type) return false;
          const inside = depthOf($from, name);
          if (inside) {
            if (dispatch) tr.replaceWith($from.before(inside), $from.after(inside), $from.node(inside).content);
            return true;
          }
          for (const range of rangesOf($from, $to)) {
            const around = findWrapping(range, type, attrs);
            if (!around) continue;
            if (dispatch) tr.wrap(range, around);
            return true;
          }
          return false;
        },
      toggleHidden:
        () =>
        ({ state, tr, dispatch }) => {
          const { $from, $to } = state.selection;
          const { details, detailsSummary, detailsContent, paragraph } = state.schema.nodes;
          if (!details || !detailsSummary || !detailsContent || !paragraph) return false;
          const inside = depthOf($from, 'details');
          if (inside) {
            const box = $from.node(inside);
            const [line, body] = [box.child(0), box.child(1)];
            const kept = line.content.size
              ? Fragment.from(paragraph.create(null, line.content)).append(body.content)
              : body.content;
            if (dispatch) tr.replaceWith($from.before(inside), $from.after(inside), kept);
            return true;
          }
          for (const range of rangesOf($from, $to)) {
            const content = Fragment.from(
              Array.from({ length: range.endIndex - range.startIndex }, (_, i) =>
                range.parent.child(range.startIndex + i),
              ),
            );
            if (
              !range.parent.canReplaceWith(range.startIndex, range.endIndex, details) ||
              !detailsContent.validContent(content)
            )
              continue;
            if (dispatch) {
              // A new one is open, so that what was just hidden is still seen; the caret waits in the line that stays
              // visible.
              tr.replaceWith(
                range.start,
                range.end,
                details.create(null, [detailsSummary.create(), detailsContent.create(null, content)]),
              );
              tr.setSelection(TextSelection.create(tr.doc, range.start + 2));
            }
            return true;
          }
          return false;
        },
    };
  },
});
