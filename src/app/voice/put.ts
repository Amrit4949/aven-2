/* A kept recording goes into its note: at the place where the caret was, or at the end. The caret stays where it
   is, the keys stay where they are, and a word that is being composed is finished first. */

import type { Editor } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';
import type { Node as PMNode } from '@tiptap/pm/model';
import { NodeSelection, Selection, TextSelection, type Transaction } from '@tiptap/pm/state';
import { CellSelection } from '@tiptap/pm/tables';
import { wordDone } from '../../editor/composing';
import { foundAgain, recordAtKey, type RecordAt } from '../../editor/plugins/recordAt';
import type { DocNode } from '../../shared/doc/types';
import type { KeptRecording } from '../../shared/voice';
import { open, opened } from '../note/held';
import { useApp } from '../state/app';
import { library } from '../state/library';
import { written } from '../state/savers';
import { noSuchNote } from '../state/trouble';
import { writingPage } from '../state/writing';

/** Where the recording is to stand: at the caret, after chosen words, after a chosen block. */
export function caretPlace(editor: Editor): number {
  const { selection, doc } = editor.state;
  if (selection instanceof NodeSelection && selection.node.isBlock) return selection.to;
  if (selection instanceof CellSelection) {
    const cell = selection.$headCell;
    return Selection.near(doc.resolve(cell.pos + cell.nodeAfter!.nodeSize - 1), -1).from;
  }
  return selection.head;
}

/** Puts the node at `pos`, or as near to it as a recording can stand. Null: at the end. */
function place(tr: Transaction, pos: number | null, node: PMNode): void {
  const { schema } = tr.doc.type;
  const line = () => schema.nodes.paragraph!.create(null, node);
  if (pos !== null) {
    const $pos = tr.doc.resolve(pos);
    const at = $pos.index();
    const words = $pos.parent.inlineContent && $pos.parent.type.name !== 'detailsSummary';
    if (words && $pos.parent.canReplaceWith(at, at, node.type)) return void tr.insert(pos, node);
    // The visible line of a hidden answer takes words only: the recording stands above it.
    if ($pos.parent.type.name === 'detailsSummary') return void tr.insert($pos.before($pos.depth - 1), line());
    // In code, or between two blocks: a line of its own after that block.
    for (let depth = $pos.depth; depth >= 0; depth -= 1) {
      const where = depth === $pos.depth && !$pos.parent.inlineContent ? pos : $pos.after(depth + (depth ? 0 : 1));
      const $where = tr.doc.resolve(where);
      const index = $where.index();
      if ($where.parent.canReplaceWith(index, index, schema.nodes.paragraph!)) return void tr.insert(where, line());
    }
  }
  const last = tr.doc.lastChild;
  if (last?.type.name === 'paragraph' && !last.content.size) tr.insert(tr.doc.content.size - 1, node);
  else tr.insert(tr.doc.content.size, line());
}

const has = (doc: PMNode, fileId: string): boolean => {
  let found = false;
  doc.descendants((n) => {
    if (n.type.name === 'recording' && n.attrs.id === fileId) found = true;
    return !found;
  });
  return found;
};
const holdsFile = (node: DocNode, fileId: string): boolean =>
  (node.type === 'recording' && node.attrs?.id === fileId) || (node.content ?? []).some((c) => holdsFile(c, fileId));

async function intoEditor(rec: KeptRecording, was: RecordAt | null): Promise<boolean | null> {
  const here = () => open.id === rec.noteId && open.saver !== null && open.editor!.isEditable;
  if (!here()) return null;
  const editor = open.editor!;
  // A change made while a word is composed would write its first letters twice.
  await wordDone(editor.view);
  if (!here()) return null;
  const saver = open.saver!;
  if (!has(editor.state.doc, rec.fileId)) {
    const { state } = editor;
    const held = recordAtKey.getState(state);
    const pos = held ? held.pos : was ? foundAgain(state.doc, was) : null;
    const node = state.schema.nodes.recording!.create({ id: rec.fileId, name: rec.name });
    const tr = closeHistory(state.tr);
    place(tr, pos, node);
    // The caret stays where it is, also where it stood at that very place.
    const { selection } = state;
    if (selection instanceof TextSelection && selection.empty && selection.from === pos)
      tr.setSelection(TextSelection.create(tr.doc, pos));
    editor.view.dispatch(tr.setMeta(recordAtKey, { at: null }));
    editor.view.dispatch(closeHistory(editor.state.tr));
  }
  await saver.flush();
  return saver.clean;
}

/** False: it could not be written now. The sound stays kept, and can be put in later. */
export async function putRecording(rec: KeptRecording, was: RecordAt | null): Promise<boolean> {
  try {
    await opened(rec.noteId);
    const there = await intoEditor(rec, was);
    if (there !== null) return there;
    // Words of this note that still wait in the window come first.
    if (!(await written(rec.noteId))) return false;
    const stored = await library.readNote(rec.noteId).catch((e: unknown) => {
      if (noSuchNote(e)) return null;
      throw e;
    });
    if (!stored || !holdsFile(stored.doc, rec.fileId)) {
      const chip = { type: 'recording', attrs: { id: rec.fileId, name: rec.name } };
      await library.appendBlocks(rec.noteId, rec.notebookId, [{ type: 'paragraph', content: [chip] }], writingPage());
    }
    // In the trash the note stands read-only in the window: it is read anew.
    if (open.id === rec.noteId) useApp.getState().reopen();
    void useApp.getState().refresh();
    return true;
  } catch {
    return false;
  }
}
