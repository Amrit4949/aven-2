/* What the box beside the words and the list of a note's comments share. Reading them changes nothing. */

import type { Editor } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { closeHistory } from '@tiptap/pm/history';
import { useEffect, useState } from 'react';
import type { NoteComment } from '../../main/library/library';
import { couldNot } from '../../shared/trouble';
import { useApp } from '../state/app';
import { library } from '../state/library';
import { keepComment } from '../state/savers';
import { asTrouble } from '../state/trouble';

/** The comments of one note, read again when something beside the words changed; null until they are here. */
export function useComments(noteId: string): NoteComment[] | null {
  const touched = useApp((s) => s.touched);
  const [rows, setRows] = useState<{ id: string; list: NoteComment[] } | null>(null);
  useEffect(() => {
    let old = false;
    void library.comments(noteId).then(
      (list) => {
        if (!old) setRows({ id: noteId, list });
      },
      (e: unknown) => useApp.getState().set({ news: couldNot(asTrouble(e).why) }),
    );
    return () => {
      old = true;
    };
  }, [noteId, touched]);
  return rows?.id === noteId ? rows.list : null;
}

/** Where the words of each comment stand now, and how they read. A comment whose words are gone has none. */
export function commented(doc: PMNode): Map<string, { from: number; words: string }> {
  const found = new Map<string, { from: number; words: string; to: number }>();
  doc.descendants((node, pos) => {
    if (!node.isInline) return true;
    for (const mark of node.marks) {
      if (mark.type.name !== 'comment') continue;
      const id = String(mark.attrs.id);
      const words = node.isText ? (node.text ?? '') : ' ';
      const seen = found.get(id);
      if (!seen) found.set(id, { from: pos, to: pos + node.nodeSize, words });
      else {
        seen.words += pos > seen.to ? ` ${words}` : words; // from one block to the next
        seen.to = pos + node.nodeSize;
      }
    }
    return false;
  });
  return found;
}

export const wordsAt = (editor: Editor, from: number, to: number): string =>
  editor.state.doc.textBetween(from, Math.min(to, editor.state.doc.content.size), ' ', ' ');

/** A new comment. The words are marked at once, so that the mark is saved with the note however this ends. */
export function addComment(
  editor: Editor,
  noteId: string,
  on: { from: number; to: number; quote: string },
  text: string,
) {
  const id = crypto.randomUUID();
  const { from, to, quote } = on;
  if (to <= editor.state.doc.content.size && wordsAt(editor, from, to) === quote) {
    const mark = editor.schema.marks.comment!.create({ id });
    editor.view.dispatch(closeHistory(editor.state.tr).addMark(from, to, mark));
  }
  write({ noteId, id, quote, text });
}

export function write(comment: { noteId: string; id: string; quote: string; text: string }): void {
  void keepComment(comment).then(() => useApp.getState().touch());
}

export function finish(id: string, done: boolean): void {
  void library.commentDone(id, done).then(
    () => useApp.getState().touch(),
    (e: unknown) => useApp.getState().set({ news: couldNot(asTrouble(e).why) }),
  );
}

export const onDay = (at: number): string =>
  new Date(at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
