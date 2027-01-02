/* Puts the chosen note into the editor and keeps it saved.
     - The old note stays live until the new one has been read, so no key press is ever lost.
     - The old note's saver is let go BEFORE the new words come in. The editor tidies a note as it
       opens (it adds a last empty line, for one), and that must never be saved into the old note.
     - Opening a note never changes it: only what a person does after it is open is saved.
   The editor and the saving of what is typed outlive this view (`held.ts`). */

import type { Editor } from '@tiptap/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Note, PageLook } from '../../main/library/library';
import { nodeOf, openDoc } from '../../editor/openDoc';
import { emptyDoc } from '../../shared/doc/types';
import { onAgentTitle } from '../state/agent';
import { useApp } from '../state/app';
import { shown } from '../state/shown';
import { library } from '../state/library';
import { loadFolds, useKeptFolds } from './folds';
import { open, putAway } from './held';
import { Saver } from '../state/saver';
import { holder, noted } from '../state/savers';
import { asTrouble, noSuchNote } from '../state/trouble';
import { writingPage } from '../state/writing';
import { PLAIN, UNKNOWN } from '../../shared/trouble';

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
        // With the look of the note it is a copy of.
        page: change.page ?? now.page,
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
  // A tick that is being written into it comes first: these words are the ones that are typed in from here on.
  await open.ticking;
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
  const latest = useRef<Note | null>(null);
  useEffect(() => {
    latest.current = note;
  }, [note]);

  const before = useRef<{ noteId: string | null; opened: number }>({ noteId: null, opened });
  useEffect(() => {
    let left = false;
    // The same note is asked for once more, because the library was changed past the window.
    const again = before.current.noteId === noteId && before.current.opened !== opened;
    before.current = { noteId, opened };
    if (!noteId) return undefined;
    void read(noteId, notebookId).then(
      (next) => {
        if (left) return;
        // A to-do of this note was ticked from another page: the editor has it, with the undo of that tick.
        // Or it was some other note that was changed: one may be typing in this one, and letters typed since it was
        // read would be missing in what was read, with the caret gone too.
        const kept =
          (open.ticked || again) &&
          open.id === next.id &&
          open.saver !== null &&
          // Newer, where something was saved while the note was read. Older, where the library has other words.
          open.saver.rev >= next.rev &&
          next.trashedAt === null &&
          editor.isEditable;
        open.ticked = false;
        const node = kept ? null : nodeOf(editor, next.doc);
        if (!kept && !node) {
          // The note before stays in the editor, with its saver: what is typed in it is kept.
          useApp.getState().set({ news: UNKNOWN });
          return;
        }
        if (node) {
          void open.saver?.flush();
          open.saver = null;
          // A note in the trash is only read. Set before it is put in, so that no part of it is made writable.
          editor.setEditable(next.trashedAt === null, false);
          const readDoc = openDoc(editor, node);
          open.id = next.id;
          loadFolds(editor, next.id);
          // A note that still holds unsaved words goes on with the saver that holds them. A note in the
          // trash has none, so nothing done while reading it (a fold, a tick) is ever written.
          if (next.trashedAt === null) open.saver = holder(next.id)?.saver ?? saverFor(next);
          open.read = readDoc;
        }
        open.inView = next.id;
        shown.note = { id: next.id, notebookId: next.notebookId };
        useApp.getState().noteOpened(next.id);
        // What stands in the window stays, the title too: a letter may have been typed in it since it was read.
        setNote((n) => (kept && n?.id === next.id ? { ...next, title: n.title, page: n.page } : next));
      },
      (e: unknown) => {
        const reason = PLAIN[asTrouble(e).why];
        if (!left)
          useApp.getState().set({ news: `This note could not be opened: ${reason}. Nothing in it was changed.` });
      },
    );
    return () => {
      left = true;
      open.inView = null;
    };
  }, [editor, noteId, notebookId, opened]);

  useKeptFolds(editor);
  useEffect(() => () => putAway(editor), [editor]);
  // An AI app gave the open note another title: the field shows it.
  useEffect(() => onAgentTitle((id, title) => setNote((n) => (n?.id === id ? { ...n, title } : n))), []);

  const change = useCallback((part: { title?: string; page?: PageLook }) => {
    if (!open.saver) return;
    setNote((n) => n && { ...n, ...part });
    open.saver.change(part);
  }, []);
  /** Tags, notebook and pin are kept beside the words; this shows their new state. */
  const reload = useCallback(async () => {
    await open.saver?.flush();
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
    if (open.saver?.rev !== 0) return;
    // An empty change is enough: the first write makes the note. A title already typed goes with it.
    open.saver.change({});
    await open.saver.flush();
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
