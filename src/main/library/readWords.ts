/* The words in pictures: which pictures still wait to be read, what was read, and what the owner made of it. A
   picture's words are part of what the search knows of its notes. Keeping them changes no note's text, time or
   revision: only the search index is made new. */

import type { PictureCounts } from '../../shared/ocr/words';
import type { Row } from './base';
import { Todos } from './todos';

export interface PictureFacts {
  path: string;
  words: string;
  /** Null: not read yet. */
  readAt: number | null;
  /** A kind of picture that words can be read in: not a drawing made of lines. */
  readable: boolean;
  width: number | null;
  height: number | null;
}

/** Kinds the reader understands. A picture lower than this holds no line of text that could be read. */
const MIMES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/bmp'];
const LOWEST = 80;
const TRIES = 3;
/** Pictures that are read by themselves: those that stand in a note which is not in the trash. */
const TO_READ = `FROM files WHERE kind = 'picture' AND mime IN (${MIMES.map((m) => `'${m}'`).join(', ')})
  AND (height IS NULL OR height >= ${LOWEST})
  AND EXISTS (SELECT 1 FROM note_files u JOIN notes n ON n.id = u.noteId WHERE u.fileId = files.id AND n.trashedAt IS NULL)`;

export class ReadWords extends Todos {
  /** The newest picture that waits, or the newest of these; null when none does. */
  pictureToRead(among?: string[]): string | null {
    const only = among ? ' AND id IN (SELECT value FROM json_each(?))' : '';
    const row = this.one<{ id: string }>(
      `SELECT id ${TO_READ} AND readAt IS NULL${only} ORDER BY createdAt DESC, id LIMIT 1`,
      ...(among ? [JSON.stringify(among)] : []),
    );
    return row?.id ?? null;
  }

  pictureFacts(id: string): PictureFacts | null {
    const row = this.one<Row>('SELECT mime, words, readAt, width, height FROM files WHERE id = ?', id);
    if (!row) return null;
    return {
      path: this.filePath(id, String(row.mime)),
      words: String(row.words),
      readAt: row.readAt as number | null,
      readable: MIMES.includes(String(row.mime)),
      width: row.width as number | null,
      height: row.height as number | null,
    };
  }

  /** What the reader found. Words that are there already stay: a picture that counts as read is not written. Lost in
      a power cut, it is read again. */
  keepRead(id: string, words: string): void {
    this.lightTx(() => {
      const done = this.run(
        'UPDATE files SET words = ?, readAt = ? WHERE id = ? AND readAt IS NULL',
        words,
        this.now(),
        id,
      );
      if (done.changes && words) this.reword(id);
    });
  }

  /** A picture that could not be read. After the third time it is given up, with no words. */
  readFailed(id: string): void {
    this.lightTx(() => {
      this.run(
        `UPDATE files SET tries = tries + 1, readAt = CASE WHEN tries + 1 >= ${TRIES} THEN ? END
         WHERE id = ? AND readAt IS NULL`,
        this.now(),
        id,
      );
    });
  }

  /** Words the owner typed over what was read, or typed for a picture that gave none. Nothing writes over them. */
  savePictureWords(id: string, words: string): void {
    // Kept whole, however long: nothing the owner typed is cut.
    const own = words.normalize('NFC');
    this.tx(() => {
      const t = this.now();
      const done = this.run(
        'UPDATE files SET words = ?, readAt = coalesce(readAt, ?), fixedAt = ? WHERE id = ?',
        own,
        t,
        t,
        id,
      );
      if (done.changes) this.reword(id);
    });
  }

  pictureCounts(): PictureCounts {
    const row = this.one<{ read: number; waiting: number }>(
      `SELECT count(readAt) AS read, count(*) - count(readAt) AS waiting ${TO_READ}`,
    );
    return { read: row?.read ?? 0, waiting: row?.waiting ?? 0 };
  }
}
