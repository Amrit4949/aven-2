/* Words come first beside a drawing box: no key that writes or rubs out ever takes a box by the way.
     - Backspace at the start of the line after a box, Delete at the end of the line before it: the box is
       chosen, so it is seen; the words stay. Pressed again, the chosen box goes, and one undo brings it back.
     - With a box chosen, a letter, a paste or a Hindi word goes into a line after it, never over it. */

import { Extension } from '@tiptap/core';
import { NodeSelection, Plugin, type EditorState } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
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
    const past = (view: EditorView) => {
      const tr = stepPastBox(view.state);
      if (tr) view.dispatch(tr.scrollIntoView());
    };
    return [
      new Plugin({
        props: {
          handleKeyDown(view, e) {
            if (!chosen(view.state) || !view.editable) return false;
            // An input method is about to write: the caret is moved first, and it writes there.
            if (e.key === 'Process' || e.keyCode === 229) past(view);
            else if (e.key.length === 1 && !e.metaKey && (!e.ctrlKey || e.getModifierState('AltGraph'))) {
              view.dispatch(stepPastBox(view.state)!.insertText(e.key).scrollIntoView());
              return true;
            }
            return false;
          },
          handleDOMEvents: {
            compositionstart: (view) => {
              if (chosen(view.state)) past(view);
              return false;
            },
          },
          handlePaste(view) {
            if (view.editable) past(view);
            return false;
          },
        },
      }),
    ];
  },
});
