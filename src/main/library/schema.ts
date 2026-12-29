/* The library file. One SQLite database holds every note, notebook and setting;
   pictures and recordings are files beside it. Each change to the shape of the
   database is one more entry in MIGRATIONS: a past entry is never edited. */

import type { DatabaseSync } from 'node:sqlite';

export const MIGRATIONS: string[] = [
  /* 1 */ `
  CREATE TABLE spaces    (id TEXT PRIMARY KEY, name TEXT NOT NULL, position REAL NOT NULL, updatedAt INTEGER NOT NULL, deletedAt INTEGER) STRICT;
  CREATE TABLE notebooks (id TEXT PRIMARY KEY, name TEXT NOT NULL, spaceId TEXT, position REAL NOT NULL, createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL, deletedAt INTEGER) STRICT;
  CREATE TABLE notes (
    id TEXT PRIMARY KEY, notebookId TEXT NOT NULL REFERENCES notebooks(id),
    title TEXT NOT NULL DEFAULT '', doc TEXT NOT NULL, text TEXT NOT NULL DEFAULT '', has TEXT NOT NULL DEFAULT ' ', cover TEXT,
    kind TEXT NOT NULL DEFAULT 'note', source TEXT, page TEXT NOT NULL DEFAULT '{}',
    pinnedAt INTEGER, createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL, trashedAt INTEGER,
    rev INTEGER NOT NULL DEFAULT 1) STRICT;
  CREATE INDEX notes_by_notebook ON notes(notebookId, trashedAt, updatedAt DESC);
  CREATE INDEX notes_by_time ON notes(trashedAt, updatedAt DESC);

  CREATE TABLE tags      (path TEXT PRIMARY KEY, position REAL NOT NULL DEFAULT 0) STRICT, WITHOUT ROWID;
  CREATE TABLE note_tags (noteId TEXT NOT NULL REFERENCES notes(id), tag TEXT NOT NULL, PRIMARY KEY (tag, noteId)) STRICT, WITHOUT ROWID;
  CREATE INDEX tags_of_note ON note_tags(noteId);
  CREATE TABLE links     (fromId TEXT NOT NULL REFERENCES notes(id), toId TEXT NOT NULL, PRIMARY KEY (fromId, toId)) STRICT, WITHOUT ROWID;
  CREATE INDEX links_back ON links(toId);
  CREATE TABLE tasks     (id TEXT PRIMARY KEY, noteId TEXT, text TEXT NOT NULL, dueOn TEXT, doneAt INTEGER, position REAL NOT NULL, createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL, deletedAt INTEGER) STRICT;
  CREATE TABLE comments  (id TEXT PRIMARY KEY, noteId TEXT NOT NULL REFERENCES notes(id), quote TEXT NOT NULL DEFAULT '', text TEXT NOT NULL, createdAt INTEGER NOT NULL, doneAt INTEGER) STRICT;
  CREATE TABLE searches  (id TEXT PRIMARY KEY, name TEXT NOT NULL, query TEXT NOT NULL, position REAL NOT NULL) STRICT;

  -- A file is written once under the hash of its bytes and never changed, so a picture used in two notes is kept once.
  CREATE TABLE files (id TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', mime TEXT NOT NULL, size INTEGER NOT NULL, width INTEGER, height INTEGER, seconds REAL, words TEXT NOT NULL DEFAULT '', data TEXT, createdAt INTEGER NOT NULL) STRICT;
  CREATE TABLE note_files (noteId TEXT NOT NULL REFERENCES notes(id), fileId TEXT NOT NULL, PRIMARY KEY (noteId, fileId)) STRICT, WITHOUT ROWID;
  CREATE INDEX notes_of_file ON note_files(fileId);

  CREATE TABLE versions (noteId TEXT NOT NULL REFERENCES notes(id), at INTEGER NOT NULL, title TEXT NOT NULL, doc BLOB NOT NULL, why TEXT NOT NULL, PRIMARY KEY (noteId, at)) STRICT, WITHOUT ROWID;
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL) STRICT, WITHOUT ROWID;
  -- What was brought in from the old app, exactly as it was. Never changed, never deleted.
  CREATE TABLE legacy (kind TEXT NOT NULL, oldId TEXT NOT NULL, newId TEXT, record TEXT NOT NULL, broughtAt INTEGER NOT NULL, PRIMARY KEY (kind, oldId)) STRICT, WITHOUT ROWID;
  -- What still has to be copied to the Drive folder. A row goes only when the file there is written.
  CREATE TABLE outbox (kind TEXT NOT NULL, id TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (kind, id)) STRICT, WITHOUT ROWID;

  -- Hindi vowel signs (Mn, Mc) count as letters here; without them "संविधान" would also find "सावधान".
  CREATE VIRTUAL TABLE find USING fts5(noteId UNINDEXED, title, body, extra, tokenize = "unicode61 remove_diacritics 2 categories 'L* N* Co Mn Mc'", prefix = '2 3');
  `,
  /* 2: the `rev` of the new note when it was brought, which tells whether it was changed here since. */ `
  ALTER TABLE legacy ADD COLUMN rev INTEGER;
  `,
  /* 3: a removed saved search keeps its row. A search ranks thousands of notes by what stands after their words
     in the row, and without the index here SQLite reads past all the words to get at it. And the search index, made from the notes, loses the two signs that
     mark found words: from here on they are never put into it. */ `
  ALTER TABLE searches ADD COLUMN deletedAt INTEGER;
  CREATE INDEX notes_at_a_glance ON notes(id, trashedAt, updatedAt, pinnedAt, createdAt, notebookId);
  UPDATE find SET title = replace(replace(title, char(2), ' '), char(3), ' '),
    body = replace(replace(body, char(2), ' '), char(3), ' '),
    extra = replace(replace(extra, char(2), ' '), char(3), ' ')
    WHERE instr(title || body || extra, char(2)) OR instr(title || body || extra, char(3));
  `,
  /* 4: when a picture was read, how often reading it failed, and when its words were typed over by the owner. The
     words the old Aven had read count as read, and are kept as they are. */ `
  ALTER TABLE files ADD COLUMN readAt INTEGER;
  ALTER TABLE files ADD COLUMN tries INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE files ADD COLUMN fixedAt INTEGER;
  UPDATE files SET readAt = createdAt WHERE words <> '';
  CREATE INDEX files_to_read ON files(createdAt) WHERE readAt IS NULL;
  `,
  /* 5: the search index has no joiners in it, so that a Hindi word is found with them and without. The notes keep
     theirs. */ `
  UPDATE find SET title = replace(replace(title, char(8204), ''), char(8205), ''),
    body = replace(replace(body, char(8204), ''), char(8205), ''),
    extra = replace(replace(extra, char(8204), ''), char(8205), '')
    WHERE instr(title || body || extra, char(8204)) OR instr(title || body || extra, char(8205));
  `,
  /* 6: what Aven wrote into the folder of the Drive copy: under which name, and the hash of what it wrote there. So a
     name stays the same, and Aven knows its own files. `copied.ts` says which kinds there are. */ `
  CREATE TABLE copied (kind TEXT NOT NULL, id TEXT NOT NULL, path TEXT NOT NULL, hash TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (kind, id)) STRICT, WITHOUT ROWID;
  `,
  /* 7: "What AI apps did": one row for each change an app made, with what takes it back. `after` is the note's text as
     the change left it, packed, for a change of words. A new table only: no row that was there is touched. */ `
  CREATE TABLE ai_changes (
    id TEXT PRIMARY KEY, at INTEGER NOT NULL, app TEXT NOT NULL, action TEXT NOT NULL, noteId TEXT,
    what TEXT NOT NULL, undo TEXT NOT NULL, after BLOB, undoneAt INTEGER, undoneBy TEXT) STRICT;
  CREATE INDEX ai_changes_by_time ON ai_changes(at);
  CREATE INDEX ai_changes_by_app ON ai_changes(app, at);
  `,
  /* 8: by which door an app came, and online which sign-in it was, so that two apps of one name stay two. The rows
     that are there came by the door on this computer, the only one there was. */ `
  ALTER TABLE ai_changes ADD COLUMN door TEXT NOT NULL DEFAULT 'here';
  ALTER TABLE ai_changes ADD COLUMN signin TEXT;
  CREATE INDEX ai_changes_by_signin ON ai_changes(signin, at);
  `,
  /* 9: the pinned notes and the clipped web pages found without going through every note: what stands after a note's
     words in its row is read past all of them. The window asks for both after many changes. Indexes only: no row is
     touched. */ `
  CREATE INDEX notes_pinned ON notes(trashedAt, updatedAt DESC, pinnedAt, id) WHERE pinnedAt IS NOT NULL;
  CREATE INDEX notes_clipped ON notes(trashedAt, updatedAt DESC, pinnedAt, id) WHERE kind = 'clip';
  `,
];

/** The library was made by a later Aven than this one. Nothing in it may be touched. */
export class NewerLibrary extends Error {}

/** Brings a database up to date, or to the version asked for. Each step runs whole or not at all. */
export function migrate(db: DatabaseSync, backup?: (from: number) => void, to = MIGRATIONS.length): void {
  const now = (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
  if (now > MIGRATIONS.length) throw new NewerLibrary('This library was made by a newer Aven. Update Aven to open it.');
  if (now && now < to) backup?.(now);
  for (let v = now; v < to; v += 1) {
    db.exec('BEGIN IMMEDIATE');
    try {
      db.exec(MIGRATIONS[v] as string);
      db.exec(`PRAGMA user_version = ${v + 1}`);
      db.exec('COMMIT');
    } catch (e) {
      if (db.isTransaction) db.exec('ROLLBACK');
      throw e;
    }
  }
}
