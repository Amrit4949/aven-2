/* Opening the helper's box, from its button over chosen words, the note's menu, a picture or the keys. It marks
   the words it is asked about; nothing of the note is changed. */

import type { Editor } from '@tiptap/core';
import { AllSelection, TextSelection } from '@tiptap/pm/state';
import { askedKey, type Asked } from '../../editor/plugins/askedRange';
import { useHelper } from '../state/helper';

/** The chosen words, without the spaces and line ends at their ends; null when no words are chosen. */
export function chosenRange(editor: Editor): Asked | null {
  const { selection, doc } = editor.state;
  if (!(selection instanceof TextSelection || selection instanceof AllSelection) || selection.empty) return null;
  let { from, to } = selection;
  const blank = (a: number) => /^\s*$/.test(doc.textBetween(a, a + 1, '\n', '·'));
  while (from < to && blank(from)) from += 1;
  while (to > from && blank(to - 1)) to -= 1;
  return to > from ? { from, to } : null;
}

export function openHelper(editor: Editor, noteId: string, byKey: boolean): void {
  const range = chosenRange(editor);
  editor.view.dispatch(editor.state.tr.setMeta(askedKey, { range }));
  useHelper.getState().show({ noteId, about: range ? 'words' : 'note', byKey });
}

/** For one picture: its words and tables are read. */
export function openForPicture(editor: Editor, noteId: string, id: string, pos: number): void {
  editor.view.dispatch(editor.state.tr.setMeta(askedKey, { range: { from: pos, to: pos + 1 } }));
  useHelper.getState().show({ noteId, about: 'picture', picture: { id, pos }, byKey: false });
}
