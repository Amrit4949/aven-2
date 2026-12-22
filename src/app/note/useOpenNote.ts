/* Puts the chosen note into the editor and keeps it saved.
     - The old note stays live until the new one has been read, so no key press is ever lost.
     - The old note's saver is let go BEFORE the new words come in. The editor tidies a note as it
       opens (it adds a last empty line, for one), and that must never be saved into the old note.
     - Opening a note never changes it: only what a person does after it is open is saved. */

import type { Editor } from '@tiptap/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Note, PageLook } from '../../main/library/library';
import { openDoc } from '../../editor/openDoc';
import { emptyDoc, type NoteDoc } from '../../shared/doc/types';
import { openNoteSaver, useApp } from '../state/app';
import { library } from '../state/library';
import { Saver } from '../state/saver';

/** A new note is only written to the library when the first word is typed, so no empty notes are left behind. */
const blank = (id: string, notebookId: string): Note => ({
  id,
  notebookId,
  title: '',
  firstLine: '',
  snippet: '',
  cover: null,
  kind: 'note',
  pinnedAt: null,
  trashedAt: null,
  createdAt: Date.now(),
  updatedAt: Date.now(),
  rev: 0,
  tags: [],
  doc: emptyDoc(),
  page: {},
  source: null,
});

function saverFor(note: Note): Saver {
  const app = useApp.getState();
  return new Saver({
    rev: note.rev,
    onState: (saving) => app.set({ saving }),
    save: async (change, rev) => {
      if (rev > 0) {
        const r = await library.saveNote(note.id, change, rev);
        void app.refresh();
        return r;
      }
      const made = await library.createNote({ id: note.id, notebookId: note.notebookId, ...change });
      void app.refresh();
      return { ok: true, rev: made.rev, updatedAt: made.updatedAt };
    },
    refused: async (change) => {
      const now = await library.readNote(note.id);
      await library.createNote({
        notebookId: note.notebookId,
        title: `${change.title ?? now.title} (second copy)`,
        doc: change.doc ?? now.doc,
      });
      app.set({ toast: 'This note was changed in another place too. Your words are kept in a second copy.' });
      return now.rev;
    },
  });
}

export function useOpenNote(editor: Editor) {
  const noteId = useApp((s) => s.spot.noteId);
  const notebookId = useApp((s) => s.spot.draft?.notebookId);
  const [note, setNote] = useState<Note | null>(null);
  const saver = useRef<Saver | null>(null);
  const readWords = useRef<() => NoteDoc>(emptyDoc);

  useEffect(() => {
    let left = false;
    if (!noteId) return undefined;
    void library
      .readNote(noteId)
      .catch(() => (notebookId ? blank(noteId, notebookId) : null)) // only a new note may be missing
      .then((next) => {
        if (left) return;
        if (!next) {
          useApp.getState().set({ toast: 'This note could not be opened. Nothing in it was changed.' });
          return;
        }
        void saver.current?.flush();
        saver.current = null;
        const read = openDoc(editor, next.doc);
        saver.current = saverFor(next);
        readWords.current = read;
        openNoteSaver.flush = () => saver.current?.flush() ?? Promise.resolve();
        useApp.getState().set({ saving: 'saved' });
        setNote(next);
      });
    return () => {
      left = true;
    };
  }, [editor, noteId, notebookId]);

  useEffect(() => {
    const typed = () => saver.current?.change({ doc: readWords.current });
    editor.on('update', typed);
    return () => {
      editor.off('update', typed);
      void saver.current?.flush();
    };
  }, [editor]);

  const change = useCallback((part: { title?: string; page?: PageLook }) => {
    setNote((n) => n && { ...n, ...part });
    saver.current?.change(part);
  }, []);
  /** Tags, notebook and pin are kept beside the words; this shows their new state. */
  const reload = useCallback(async () => {
    await saver.current?.flush();
    const id = useApp.getState().spot.noteId;
    if (!id) return;
    const now = await library.readNote(id).catch(() => null);
    if (now)
      setNote((n) =>
        n?.id === id
          ? { ...n, tags: now.tags, notebookId: now.notebookId, pinnedAt: now.pinnedAt, trashedAt: now.trashedAt }
          : n,
      );
    await useApp.getState().refresh();
  }, []);
  // A new note is ready for words at once.
  const isNew = note?.rev === 0;
  useEffect(() => {
    if (isNew) editor.view.focus();
  }, [editor, isNew, note?.id]);
  return { note, change, reload };
}
