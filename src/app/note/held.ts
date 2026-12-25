/* The note that stands in the editor. The window has one editor, and it keeps its note also while Home or Tasks
   is shown: what is typed into it is saved from here, and a to-do of it that is ticked there is ticked in the
   editor, as one step of its undo. */

import type { Editor } from '@tiptap/core';
import { undoDepth } from '@tiptap/pm/history';
import { useEffect } from 'react';
import { penKey } from '../../editor/pen/penLayer';
import { openDoc } from '../../editor/openDoc';
import { findKey, type FindAsk } from '../../editor/plugins/find';
import { readFacts } from '../../shared/doc/read';
import { findTodo } from '../../shared/doc/todos';
import { emptyDoc, type NoteDoc } from '../../shared/doc/types';
import { library } from '../state/library';
import type { Saver } from '../state/saver';
import { shown } from '../state/shown';
import { useNoteEditor } from './editor';

export const open: {
  editor: Editor | null;
  id: string | null;
  saver: Saver | null;
  /** Reads the words of the note that stands in the editor. */
  read: () => NoteDoc;
  /** Ticked from another page: its next showing keeps the editor as it is, with the undo of that tick. */
  ticked: boolean;
} = { editor: null, id: null, saver: null, read: emptyDoc, ticked: false };

/** The one editor of the window, and the saving of what is typed into it. */
export function useKeptEditor(): Editor {
  const editor = useNoteEditor();
  useEffect(() => {
    open.editor = editor;
    const typed = () => open.saver?.change({ doc: open.read });
    editor.on('update', typed);
    return () => {
      editor.off('update', typed);
      void open.saver?.flush();
    };
  }, [editor]);
  return editor;
}

/** The note leaves the screen: what is typed is saved, and what was only for looking at it goes. */
export function putAway(editor: Editor): void {
  void open.saver?.flush();
  if (editor.isDestroyed) return;
  if (penKey.getState(editor.state)?.on) editor.commands.setPen({ on: false });
  editor.view.dispatch(editor.state.tr.setMeta(findKey, { do: 'off' } satisfies FindAsk));
}

/** Lets go of the note in the editor. What comes to it later goes into the library instead. */
export function letGo(): void {
  const { editor } = open;
  open.saver = null;
  open.id = null;
  open.ticked = false;
  shown.note = null;
  if (editor && !editor.isDestroyed) openDoc(editor, emptyDoc());
}

export interface Ticked {
  ok: boolean;
  /** Takes the tick back as the editor's own undo does. False: something came after it, so it cannot. */
  undo: () => boolean;
}
const NOTHING = () => false;

/** Ticks a to-do in the editor. Null: the editor has no words of this note that the library has not, so the
    tick goes into the library. */
export async function tickHeld(noteId: string, place: number, text: string, done: boolean): Promise<Ticked | null> {
  const { editor, saver } = open;
  if (!editor || open.id !== noteId || !saver || !editor.isEditable) return null;
  await saver.flush();
  if (open.id !== noteId || open.saver !== saver) return null;
  if (saver.clean) {
    const stored = await library.readNote(noteId);
    // Changed past the window meanwhile (brought in, mended): the editor's words are old.
    // Another note may have been opened while it was read: the editor's words are then that note's.
    if (open.id !== noteId || open.saver !== saver) return null;
    if (stored.rev !== saver.rev || stored.trashedAt !== null) return null;
    if (!undoDepth(editor.state)) return null;
  }
  const todos = readFacts(open.read()).todos;
  const at = findTodo(todos, place, text, done);
  if (at < 0) return { ok: false, undo: NOTHING };
  if (todos[at]!.done === done) return { ok: true, undo: NOTHING };
  let seen = -1;
  let pos = -1;
  editor.state.doc.descendants((node, p) => {
    if (node.type.name === 'taskItem' && ++seen === at) pos = p;
  });
  const node = editor.state.doc.nodeAt(pos)!;
  editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, null, { ...node.attrs, checked: done }, node.marks));
  open.ticked = true;
  const after = editor.state.doc;
  await saver.flush();
  return {
    ok: true,
    undo: () => {
      if (open.id !== noteId || open.saver !== saver || !editor.state.doc.eq(after) || !undoDepth(editor.state))
        return false;
      editor.commands.undo();
      void saver.flush();
      return true;
    },
  };
}
