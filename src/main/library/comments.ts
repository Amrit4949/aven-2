/* Remarks on words. The words carry a mark with the id of the row; the row keeps the remark and the words as
   they stood then, so that it can still be read when they are gone. A finished one is only marked done, and no
   row is ever removed. */

import { randomUUID } from 'node:crypto';
import { Links } from './links';

export interface NoteComment {
  id: string;
  /** The words it was put on, as they were then. */
  quote: string;
  text: string;
  createdAt: number;
  doneAt: number | null;
}

const ROW = 'SELECT id, quote, text, createdAt, doneAt FROM comments';

export class Comments extends Links {
  /** Every comment of a note, the first made first, also those that are done. */
  comments(noteId: string): NoteComment[] {
    return this.all(`${ROW} WHERE noteId = ? ORDER BY createdAt, rowid`, noteId);
  }

  /** Makes a comment, or writes new words into one. `id` comes from the window, which marks the words with it at
      once; a second write of the same comment is the same comment. */
  saveComment(noteId: string, from: { id?: string; quote?: string; text: string }): NoteComment {
    const text = from.text.trim();
    if (!text) throw new Error('A comment with no words');
    const id = from.id ?? randomUUID();
    return this.tx(() => {
      // An id that belongs to another note is never written over.
      this.run(
        `INSERT INTO comments (id, noteId, quote, text, createdAt) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET text = excluded.text WHERE noteId = excluded.noteId`,
        id,
        noteId,
        from.quote ?? '',
        text,
        this.now(),
      );
      this.changed('note', noteId);
      const row = this.one<NoteComment>(`${ROW} WHERE id = ? AND noteId = ?`, id, noteId);
      if (!row) throw new Error('That comment belongs to another note');
      return row;
    });
  }

  commentDone(id: string, done: boolean): void {
    this.tx(() => {
      const row = this.one<{ noteId: string }>('SELECT noteId FROM comments WHERE id = ?', id);
      if (!row) return;
      this.run('UPDATE comments SET doneAt = ? WHERE id = ?', done ? this.now() : null, id);
      this.changed('note', row.noteId);
    });
  }
}
