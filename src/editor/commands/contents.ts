/* Insert, Contents: a list of the headings, as a block of the page after the one the caret is in, or in place of an
   empty line. It is chosen, so that it is seen and the menu key reaches its lines; what is typed goes after it. */

import { closeHistory } from '@tiptap/pm/history';
import { NodeSelection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { shortId } from '../../shared/doc/ids';
import type { Command } from './registry';

function insertContents(state: EditorState): Transaction {
  const { doc, selection, schema } = state;
  const list = schema.nodes.contents!.create({ bid: shortId() });
  const { $from } = selection;
  // Always at the top of the note, where the headings it lists are.
  let pos = $from.depth ? $from.before(1) : selection.from;
  const here = doc.nodeAt(pos);
  const tr = closeHistory(state.tr);
  if (here?.type.name === 'paragraph' && !here.content.size) tr.replaceWith(pos, pos + here.nodeSize, list);
  else {
    pos += here?.nodeSize ?? 0;
    tr.insert(pos, list);
  }
  // A line after it to write in, also at the end of the note.
  if (pos + list.nodeSize >= tr.doc.content.size) tr.insert(pos + list.nodeSize, schema.nodes.paragraph!.create());
  return tr.setSelection(NodeSelection.create(tr.doc, pos));
}

export const CONTENTS: Command = {
  id: 'contents',
  label: 'Contents',
  icon: 'contents',
  can: (e) => e.isEditable,
  run: (e) => {
    e.view.focus();
    e.view.dispatch(insertContents(e.state).scrollIntoView());
  },
};
