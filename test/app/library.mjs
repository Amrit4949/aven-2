/* What a test reads out of a library, in the file itself. */
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const ask = (profile, sql, ...values) => {
  const db = new DatabaseSync(path.join(profile, 'Library', 'library.db'), { readOnly: true });
  try {
    return db.prepare(sql).all(...values);
  } finally {
    db.close();
  }
};
/** What the library holds, without what only says when this program did its work. */
export const content = (profile) =>
  [
    'SELECT id, notebookId, title, doc, kind, source, page, pinnedAt, trashedAt, createdAt, updatedAt, rev FROM notes ORDER BY id',
    'SELECT noteId, tag FROM note_tags ORDER BY noteId, tag',
    'SELECT id, noteId, quote, text, createdAt FROM comments ORDER BY id',
    'SELECT noteId, at, title, hex(doc) AS doc, why FROM versions ORDER BY noteId, at',
    'SELECT id, kind, name, mime, size, words FROM files ORDER BY id',
    'SELECT kind, oldId, newId, record, rev FROM legacy ORDER BY kind, oldId',
    'SELECT id, name, spaceId, position FROM notebooks ORDER BY id',
    'SELECT id, text, noteId, dueOn, doneAt FROM tasks ORDER BY id',
    'SELECT query FROM searches ORDER BY position',
    "SELECT key, value FROM settings WHERE key = 'scratchPads'",
  ].flatMap((sql) => ask(profile, sql).map((r) => JSON.stringify(r)));
export const differs = (a, b) => a.find((x, i) => x !== b[i]) ?? `${a.length} and ${b.length} rows`;
