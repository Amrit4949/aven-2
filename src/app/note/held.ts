/* The note that stands in the editor. The window has one editor, and it keeps its note also while Home or Tasks
   is shown: what is typed into it is saved from here, and a to-do of it that is ticked there is ticked in the
   editor, as one step of its undo. */

import type { Editor } from '@tiptap/core';
import { closeHistory, undoDepth } from '@tiptap/pm/history';
import type { Transaction } from '@tiptap/pm/state';
import { useEffect } from 'react';
import { AGENT } from '../../editor/agentApply';
import { wordDone } from '../../editor/composing';
import { penKey } from '../../editor/pen/penLayer';
import { openDoc } from '../../editor/openDoc';
import { findKey, type FindAsk } from '../../editor/plugins/find';
import { pasteKey } from '../../editor/plugins/paste';
import { readFacts } from '../../shared/doc/read';
import { findTodo } from '../../shared/doc/todos';
import { emptyDoc, type NoteDoc } from '../../shared/doc/types';
import { ownerChanged } from '../state/agent';
import { useApp } from '../state/app';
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
  /** Changed from another page (a to-do ticked there, or by an AI app): its next showing keeps the editor as it is,
      with the undo of that change. */
  ticked: boolean;
  /** The note that was read and stands under the eyes; null while one is still being read, and on Home and Tasks. */
  inView: string | null;
  /** A tick on its way into the library. A note opened meanwhile is read after it. */
  ticking: Promise<unknown>;
} = { editor: null, id: null, saver: null, read: emptyDoc, ticked: false, inView: null, ticking: Promise.resolve() };

/** Whether this is the note one has gone to; it may still be on its way. */
export const inSight = (noteId: string): boolean => useApp.getState().spot.noteId === noteId;

/** The one editor of the window, and the saving of what is typed into it. */
export function useKeptEditor(): Editor {
  const editor = useNoteEditor();
  useEffect(() => {
    open.editor = editor;
    const typed = ({ transaction }: { transaction: Transaction }) => {
      // An AI app's step is written by the app's change (`state/agent.ts`); the rest is the owner's.
      if (transaction.getMeta(AGENT)) return;
      ownerChanged();
      open.saver?.change({ doc: open.read });
    };
    editor.on('update', typed);
    // The library changed notes past the window. The one under the eyes is read anew; one that is only kept is
    // let go of, so that nothing that still comes to it is saved over the newer words.
    const off = useApp.subscribe((s, before) => {
      if (s.opened !== before.opened && open.id && !inSight(open.id)) letGo();
    });
    return () => {
      off();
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
  // What is typed is read out of the editor before other words come in.
  void open.saver?.flush();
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

const coming = (noteId: string) => inSight(noteId) && open.inView !== noteId;
/** Waits while this note is being opened, on a slow disk too: a tick written past it would be missing in the words
    one goes on typing in. False: it did not come. */
export async function opened(noteId: string): Promise<boolean> {
  const until = Date.now() + 10_000;
  while (coming(noteId) && Date.now() < until)
    await new Promise((again) => {
      setTimeout(again, 15);
    });
  return !coming(noteId);
}

/** Ticks a to-do in the editor. Null: the note is not under the eyes, and the editor has nothing of it that the
    library has not, so the tick goes into the library. "again": the note was opened meanwhile. */
export async function tickHeld(
  noteId: string,
  place: number,
  text: string,
  done: boolean,
): Promise<Ticked | 'again' | null> {
  const { editor, saver } = open;
  if (!editor || open.id !== noteId || !saver || !editor.isEditable) return null;
  /** Another note was opened meanwhile, or this one anew. */
  const other = () => open.id !== noteId || open.saver !== saver;
  await saver.flush();
  if (saver.clean && !other()) {
    const stored = await library.readNote(noteId);
    // Changed past the window meanwhile (brought in, mended): the editor's words are old.
    if (!other() && (stored.rev !== saver.rev || stored.trashedAt !== null)) return null;
  }
  // A sign that is being composed under the eyes would be written twice.
  const composing = inSight(noteId) && editor.view.composing;
  if (composing) await wordDone(editor.view);
  if (composing || coming(noteId) || (inSight(noteId) && other())) return 'again';
  if (other()) return null;
  // Typed in since it was opened, or a picture is still on its way to its place: these are only in the editor.
  const more = undoDepth(editor.state) > 0 || Boolean(pasteKey.getState(editor.state)?.waiting.length);
  if (saver.clean && !more && !inSight(noteId)) return null;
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
  // A step of undo by itself, also when the same box was pressed a moment ago.
  const tr = closeHistory(editor.state.tr);
  editor.view.dispatch(tr.setNodeMarkup(pos, null, { ...node.attrs, checked: done }, node.marks));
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
