/* The to-dos that stand in notes, gathered for the Tasks page. Reading them changes nothing. Ticking one changes
   that tick and nothing else, as one save like any other. */

import { readFacts } from '../../shared/doc/read';
import { findTodo } from '../../shared/doc/todos';
import type { NoteDoc } from '../../shared/doc/types';
import { Attach } from './attach';

export interface NoteTodos {
  noteId: string;
  /** The title, else the first line; empty for a note with neither. */
  title: string;
  /** The to-dos that are open and have words. `place` is the number among all to-dos of the note, done ones too. */
  items: { place: number; text: string }[];
}

/** So many notes at the most, the last changed first. */
const MOST = 200;

export class Todos extends Attach {
  /** By note: what was read in it, at which `rev`. Only notes that changed since are read again. */
  private read = new Map<string, { rev: number; found: NoteTodos }>();

  noteTodos(): NoteTodos[] {
    const rows = this.all<{ id: string; rev: number }>(
      "SELECT id, rev FROM notes WHERE trashedAt IS NULL AND has LIKE '% open-todo %' ORDER BY updatedAt DESC LIMIT ?",
      MOST,
    );
    return rows
      .map(({ id, rev }) => {
        const known = this.read.get(id);
        if (known?.rev === rev) return known.found;
        const note = this.one<{ title: string; text: string; doc: string }>(
          'SELECT title, substr(text, 1, 200) AS text, doc FROM notes WHERE id = ?',
          id,
        )!;
        const items = readFacts(JSON.parse(note.doc) as NoteDoc).todos.flatMap((t, place) =>
          t.done || !t.text.trim() ? [] : [{ place, text: t.text.trim() }],
        );
        const found = { noteId: id, title: note.title || (note.text.split('\n')[0] ?? ''), items };
        this.read.set(id, { rev, found });
        return found;
      })
      .filter((n) => n.items.length);
  }

  /** How many more notes have open to-dos than `noteTodos` reads. */
  moreTodoNotes(): number {
    const { n } = this.one<{ n: number }>(
      "SELECT count(*) AS n FROM notes WHERE trashedAt IS NULL AND has LIKE '% open-todo %'",
    )!;
    return Math.max(0, n - MOST);
  }

  /** Ticks a to-do, or takes its tick off. False: it is not to be found any more, and nothing was changed. */
  tickTodo(noteId: string, place: number, text: string, done: boolean): boolean {
    return this.tx(() => {
      const row = this.one<{ doc: string; rev: number; trashedAt: number | null }>(
        'SELECT doc, rev, trashedAt FROM notes WHERE id = ?',
        noteId,
      );
      if (!row || row.trashedAt !== null) return false;
      const doc = JSON.parse(row.doc) as NoteDoc;
      const todos = readFacts(doc).todos;
      const found = todos[findTodo(todos, place, text, done)];
      if (!found) return false;
      if (found.done === done) return true;
      // Changed where it stands: every other letter of the note is written back as it was read.
      found.node.attrs = { ...found.node.attrs, checked: done };
      this.saveNote(noteId, { doc }, row.rev);
      return true;
    });
  }
}
