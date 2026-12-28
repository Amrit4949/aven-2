/* What AI apps read of a note besides its words: who links to it, its tasks, a note by its title, a picture's file.
   Nothing here writes. */

import { Back } from './back';

export class AiRead extends Back {
  /** The notes that link to this one, by id and name only: not their words. */
  linkedFrom(noteId: string, limit: number): { id: string; title: string }[] {
    return this.all(
      `SELECT n.id, CASE WHEN trim(n.title) <> '' THEN n.title ELSE substr(n.text, 1, 80) END AS title
       FROM links l JOIN notes n ON n.id = l.fromId WHERE l.toId = ? AND n.trashedAt IS NULL
       ORDER BY n.updatedAt DESC LIMIT ?`,
      noteId,
      limit,
    );
  }
  /** The open tasks that belong to a note. */
  tasksOf(noteId: string): { id: string; text: string; dueOn: string | null; done: boolean }[] {
    return this.all<{ id: string; text: string; dueOn: string | null; doneAt: number | null }>(
      'SELECT id, text, dueOn, doneAt FROM tasks WHERE noteId = ? AND deletedAt IS NULL ORDER BY position LIMIT 200',
      noteId,
    ).map(({ doneAt, ...t }) => ({ ...t, done: doneAt !== null }));
  }
  /** The note whose title is just this, where there is one only. */
  noteByTitle(title: string): string | null {
    const rows = this.all<{ id: string }>('SELECT id FROM notes WHERE title = ? AND trashedAt IS NULL LIMIT 2', title);
    return rows.length === 1 ? rows[0]!.id : null;
  }
  /** Whether a picture or file stands in this note, and what it is. */
  noteFile(
    noteId: string,
    fileId: string,
  ): { kind: string; mime: string; path: string; width: number | null; height: number | null; size: number } | null {
    const f = this.one<{ kind: string; mime: string; width: number | null; height: number | null; size: number }>(
      'SELECT kind, mime, width, height, size FROM files f JOIN note_files u ON u.fileId = f.id WHERE u.noteId = ? AND f.id = ?',
      noteId,
      fileId,
    );
    return f ? { ...f, path: this.filePath(fileId, f.mime) } : null;
  }
}
