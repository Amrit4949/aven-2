/* Words come first beside a drawing box: no key that writes or rubs out ever takes a box by the way.
     - Backspace at the start of the line after a box, Delete at the end of the line before it: the box is
       chosen, so it is seen; the words stay. Pressed again, the chosen box goes, and one undo brings it back.
     - With a box chosen, a letter or a Hindi word goes into a line after it, never over it (a paste too:
       see paste.ts). */

import { Extension } from '@tiptap/core';
import { NodeSelection, Plugin, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import { stepPastBox } from '../pen/boxes';

function besideBox(view: EditorView, back: boolean): boolean {
  const { state } = view;
  const { $from, empty } = state.selection;
  if (!empty || !$from.parent.isTextblock) return false;
  if ($from.parentOffset !== (back ? 0 : $from.parent.content.size)) return false;
  const edge = back ? $from.before() : $from.after();
  const $edge = state.doc.resolve(edge);
  const box = back ? $edge.nodeBefore : $edge.nodeAfter;
  if (box?.type.name !== 'drawing') return false;
  const { tr } = state;
  const index = $from.index($from.depth - 1);
  // An empty line is taken away, as anywhere.
  if (!$from.parent.content.size && $from.node($from.depth - 1).canReplace(index, index + 1))
    tr.delete($from.before(), $from.after());
  const at = tr.mapping.map(back ? edge - box.nodeSize : edge);
  view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, at)).scrollIntoView());
  return true;
}

const chosen = (state: EditorState) =>
  state.selection instanceof NodeSelection && state.selection.node.type.name === 'drawing';

/** A box that lies inside chosen words is marked, so that it is not written over unseen. */
function insideChosen(state: EditorState): DecorationSet | null {
  const { from, to, empty } = state.selection;
  if (empty || state.selection instanceof NodeSelection) return null;
  const marked: Decoration[] = [];
  state.doc.nodesBetween(from, to, (node, pos) => {
    if (node.type.name === 'drawing' && pos >= from && pos + node.nodeSize <= to)
      marked.push(Decoration.node(pos, pos + node.nodeSize, { class: 'is-chosen' }));
    return !node.isTextblock;
  });
  return marked.length ? DecorationSet.create(state.doc, marked) : null;
}

export const DrawingKeys = Extension.create({
  name: 'drawingKeys',
  priority: 1100,
  addKeyboardShortcuts() {
    const back = () => besideBox(this.editor.view, true);
    const forward = () => besideBox(this.editor.view, false);
    const after = () => {
      const tr = stepPastBox(this.editor.state);
      if (tr) this.editor.view.dispatch(tr.scrollIntoView());
      return tr !== null;
    };
    return {
      Backspace: back,
      'Mod-Backspace': back,
      'Shift-Backspace': back,
      Delete: forward,
      'Mod-Delete': forward,
      'Shift-Enter': after,
      'Mod-Enter': after,
    };
  },
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          decorations: insideChosen,
          // One press chooses a box, also one that was chosen already while the keys were elsewhere: the editor's
          // own way would let it go then.
          handleClickOn(view, _pos, node, nodePos, _event, direct) {
            if (!direct || node.type.name !== 'drawing' || !view.editable) return false;
            view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, nodePos)));
            view.focus();
            return true;
          },
          handleKeyDown(view, e) {
            if (!chosen(view.state) || !view.editable) return false;
            const tr = () => stepPastBox(view.state)!.scrollIntoView();
            // An input method is about to write: the caret is moved first, and it writes there.
            if (e.key === 'Process' || e.keyCode === 229) view.dispatch(tr());
            else if (e.key.length === 1 && !e.metaKey && (!e.ctrlKey || e.getModifierState('AltGraph'))) {
              view.dispatch(tr().insertText(e.key));
              return true;
            }
            return false;
          },
        },
      }),
    ];
  },
});
