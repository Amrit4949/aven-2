/* What the pen made on the words and pictures: drawn strokes, rings, coloured underlines, drawings on pictures.
   "Hide pen marks" only stops them being drawn; "Clear pen marks" takes them all off in one step of undo.
   Highlights, lines through words, typed underlines and drawing boxes are not among them. */

import type { Mark, Node as PMNode } from '@tiptap/pm/model';
import type { EditorState, Transaction } from '@tiptap/pm/state';

const isPenMark = (m: Mark) =>
  m.type.name === 'ink' || m.type.name === 'ring' || (m.type.name === 'underline' && Boolean(m.attrs.color));
const onPicture = (n: PMNode) => n.type.name === 'picture' && Boolean((n.attrs.ink as unknown[] | null)?.length);

const known = new WeakMap<PMNode, boolean>();
export function hasPenMarks(doc: PMNode): boolean {
  let found = known.get(doc);
  if (found === undefined) {
    found = false;
    doc.descendants((node) => {
      found ||= onPicture(node) || node.marks.some(isPenMark);
      return !found;
    });
    known.set(doc, found);
  }
  return found;
}

/** The change that takes them all off, or null if there are none. Not a letter changes. */
export function clearPenMarks(state: EditorState): Transaction | null {
  const { tr } = state;
  state.doc.descendants((node, pos) => {
    if (onPicture(node)) tr.setNodeMarkup(pos, null, { ...node.attrs, ink: null }, node.marks);
    for (const mark of node.marks) if (isPenMark(mark)) tr.removeMark(pos, pos + node.nodeSize, mark);
  });
  return tr.docChanged ? tr : null;
}
