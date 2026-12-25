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
import { useApp } from '../state/app';
import { shown } from '../state/shown';
import { library } from '../state/library';
import { loadFolds, useKeptFolds } from './folds';
import { Saver } from '../state/saver';
import { holder, noted } from '../state/savers';
import { asTrouble, noSuchNote } from '../state/trouble';
import { writingPage } from '../state/writing';
import { PLAIN } from '../../shared/trouble';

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
  page: writingPage(),
  source: null,
});

function saverFor(note: Note): Saver {
  const app = useApp.getState();
  const saver: Saver = new Saver({
    rev: note.rev,
    onState: () => noted(note.id, { saver, notebookId: note.notebookId }),
    save: async (change, rev) => {
      if (rev > 0) {
        const r = await library.saveNote(note.id, change, rev);
        void app.freshen(note.id);
        return r;
      }
      const made = await library.createNote({ id: note.id, notebookId: note.notebookId, page: note.page, ...change });
      void app.refresh();
      return { ok: true, rev: made.rev, updatedAt: made.updatedAt };
    },
    refused: async (change) => {
      const now = await library.readNote(note.id);
      await library.createNote({
        notebookId: now.notebookId,
        title: `${change.title ?? now.title} (second copy)`,
        doc: change.doc ?? now.doc,
      });
      app.set({ toast: { text: 'This note was changed in another place too. Your words are kept in a second copy.' } });
      void app.refresh();
      return now.rev;
    },
  });
  return saver;
}

/** The note as it must be shown: with whatever was typed into it and could not be saved yet. */
async function read(noteId: string, notebookId: string | undefined): Promise<Note> {
  const waiting = holder(noteId);
  const stored = await library.readNote(noteId).catch((e: unknown) => {
    // Only a note that was never written may be missing. One that cannot be read just now must not
    // be shown as a new, empty one.
    if (waiting || (notebookId && noSuchNote(e))) return blank(noteId, notebookId ?? waiting!.notebookId);
    throw e;
  });
  return { ...stored, ...waiting?.saver.unsaved() };
}

export function useOpenNote(editor: Editor) {
  const noteId = useApp((s) => s.spot.noteId);
  const opened = useApp((s) => s.opened);
  const notebookId = useApp((s) => s.spot.draft?.notebookId);
  const [note, setNote] = useState<Note | null>(null);
  const saver = useRef<Saver | null>(null);
  const latest = useRef<Note | null>(null);
  useEffect(() => {
    latest.current = note;
  }, [note]);
  const readWords = useRef<() => NoteDoc>(emptyDoc);

  useEffect(() => {
    let left = false;
    if (!noteId) return undefined;
    void read(noteId, notebookId).then(
      (next) => {
        if (left) return;
        void saver.current?.flush();
        saver.current = null;
        // A note in the trash is only read. Set before it is put in, so that no part of it is made writable.
        editor.setEditable(next.trashedAt === null, false);
        const readDoc = openDoc(editor, next.doc);
        shown.note = { id: next.id, notebookId: next.notebookId };
        loadFolds(editor, next.id);
        // A note that still holds unsaved words goes on with the saver that holds them. A note in the
        // trash has none, so nothing done while reading it (a fold, a tick) is ever written.
        if (next.trashedAt === null) saver.current = holder(next.id)?.saver ?? saverFor(next);
        readWords.current = readDoc;
        setNote(next);
      },
      (e: unknown) => {
        const reason = PLAIN[asTrouble(e).why];
        if (!left)
          useApp.getState().set({ news: `This note could not be opened: ${reason}. Nothing in it was changed.` });
      },
    );
    return () => {
      left = true;
    };
  }, [editor, noteId, notebookId, opened]);

  useKeptFolds(editor);
  useEffect(() => {
    const typed = () => saver.current?.change({ doc: readWords.current });
    editor.on('update', typed);
    return () => {
      editor.off('update', typed);
      void saver.current?.flush();
    };
  }, [editor]);

  const change = useCallback((part: { title?: string; page?: PageLook }) => {
    if (!saver.current) return;
    setNote((n) => n && { ...n, ...part });
    saver.current.change(part);
  }, []);
  /** Tags, notebook and pin are kept beside the words; this shows their new state. */
  const reload = useCallback(async () => {
    await saver.current?.flush();
    const id = useApp.getState().spot.noteId;
    if (!id) return;
    const now = await library.readNote(id).catch(() => null);
    const shown = latest.current;
    // Into the trash or out of it: whether it may be written in changes, so it is put in anew.
    if (now && shown?.id === id && (shown.trashedAt === null) !== (now.trashedAt === null)) useApp.getState().reopen();
    else if (now)
      setNote((n) =>
        n?.id === id
          ? { ...n, tags: now.tags, notebookId: now.notebookId, pinnedAt: now.pinnedAt, trashedAt: now.trashedAt }
          : n,
      );
    await useApp.getState().refresh();
  }, []);
  /** A tag, a pin or a move needs the note to be in the library, also before a word is typed. */
  const write = useCallback(async () => {
    if (saver.current?.rev !== 0) return;
    // An empty change is enough: the first write makes the note. A title already typed goes with it.
    saver.current.change({});
    await saver.current.flush();
  }, []);
  // A move, a tag or a pin made somewhere else: the strip and the foot show it. The words, the caret and
  // the undo history stay as they are.
  useEffect(
    () =>
      useApp.subscribe((s, before) => {
        if (s.touched !== before.touched) void reload();
      }),
    [reload],
  );
  // Enter in the list goes into the note, once it is open.
  const enter = useApp((s) => s.enter);
  useEffect(() => {
    if (!enter || enter !== note?.id) return;
    editor.view.focus();
    useApp.getState().set({ enter: null });
  }, [editor, enter, note]);
  // A new note is ready for words at once.
  const isNew = note?.rev === 0;
  useEffect(() => {
    if (isNew) editor.view.focus();
  }, [editor, isNew, note?.id]);
  return { note, change, reload, write };
}
