/* Where notes live (spaces, notebooks, tags) and what stands beside them (tasks, settings).
   Nothing here removes a row: "delete" is a mark, and a deleted notebook's notes go to the Inbox. */

import { randomUUID } from 'node:crypto';
import type { SQLInputValue } from 'node:sqlite';
import { isDay } from '../../shared/text/days';
import { Base, INBOX, type Row } from './base';

export interface Notebook {
  id: string;
  name: string;
  spaceId: string | null;
  count: number;
}
export interface Space {
  id: string;
  name: string;
}
export interface Tag {
  path: string;
  count: number;
}
export interface Task {
  id: string;
  text: string;
  noteId: string | null;
  dueOn: string | null;
  doneAt: number | null;
  /** The order among the tasks: a smaller one stands higher. */
  position: number;
}

/** The tables whose rows mending takes over as they are. */
export const ADOPTED = {
  spaces: { key: ['id'], newest: true, tell: 'places' },
  notebooks: { key: ['id'], newest: true, tell: 'places' },
  tags: { key: ['path'], newest: false, tell: 'places' },
  tasks: { key: ['id'], newest: true, tell: 'tasks' },
  // A comment is taken as it is in the damaged file: that one is the later, and may hold newer words.
  comments: { key: ['id'], newest: false, tell: null },
  files: { key: ['id'], newest: false, tell: null },
  settings: { key: ['key'], newest: false, tell: 'settings' },
  versions: { key: ['noteId', 'at'], newest: false, tell: null },
  legacy: { key: ['kind', 'oldId'], newest: false, tell: null },
  searches: { key: ['id'], newest: false, tell: null },
} as const;
export type Adopted = keyof typeof ADOPTED;

export class Places extends Base {
  spaces(): Space[] {
    return this.all('SELECT id, name FROM spaces WHERE deletedAt IS NULL ORDER BY position, name');
  }

  /** A notebook whose space was removed stands in no space: it must never be out of sight. */
  notebooks(): Notebook[] {
    return this.all(
      `SELECT b.id, b.name, s.id AS spaceId, (SELECT count(*) FROM notes n WHERE n.notebookId = b.id AND n.trashedAt IS NULL) AS count
       FROM notebooks b LEFT JOIN spaces s ON s.id = b.spaceId AND s.deletedAt IS NULL
       WHERE b.deletedAt IS NULL ORDER BY b.position, b.name`,
    );
  }

  /** Whether notes can be put there: a notebook that is here and not removed. */
  protected isHome(notebookId: string): boolean {
    return Boolean(this.one('SELECT 1 FROM notebooks WHERE id = ? AND deletedAt IS NULL', notebookId));
  }

  /** Makes a space, or renames one. */
  saveSpace(from: { id?: string; name: string }): Space {
    const id = from.id ?? randomUUID();
    const name = from.name.trim() || 'Untitled space';
    const t = this.now();
    this.tx(() => {
      this.run(
        `INSERT INTO spaces (id, name, position, updatedAt) VALUES (?, ?, (SELECT coalesce(max(position), 0) + 1 FROM spaces), ?)
         ON CONFLICT (id) DO UPDATE SET name = excluded.name, updatedAt = excluded.updatedAt`,
        id,
        name,
        t,
      );
      this.changed('places');
    });
    return { id, name };
  }

  /** Makes a notebook, renames one, or moves it to a space (null: to no space). */
  saveNotebook(from: { id?: string; name: string; spaceId?: string | null }): Notebook {
    const id = from.id ?? randomUUID();
    const t = this.now();
    this.tx(() => {
      this.run(
        `INSERT INTO notebooks (id, name, spaceId, position, createdAt, updatedAt)
         VALUES (?, ?, ?, (SELECT coalesce(max(position), 0) + 1 FROM notebooks), ?, ?)
         ON CONFLICT (id) DO UPDATE SET name = excluded.name, updatedAt = excluded.updatedAt`,
        id,
        from.name.trim() || 'Untitled notebook',
        from.spaceId ?? null,
        t,
        t,
      );
      if (from.spaceId !== undefined)
        this.run('UPDATE notebooks SET spaceId = ?, updatedAt = ? WHERE id = ?', from.spaceId, t, id);
      this.changed('places');
    });
    return this.notebooks().find((b) => b.id === id) as Notebook;
  }

  /** The notebook is marked as removed and its notes go to the Inbox. Answers which notes those were, also
      the ones in the trash, so that the notebook can be brought back as it was. */
  removeNotebook(id: string): string[] {
    if (id === INBOX) return [];
    return this.tx(() => {
      const ids = this.all<{ id: string }>('SELECT id FROM notes WHERE notebookId = ?', id).map((n) => n.id);
      this.run("INSERT OR REPLACE INTO outbox SELECT 'note', id, ? FROM notes WHERE notebookId = ?", this.now(), id);
      this.run('UPDATE notes SET notebookId = ? WHERE notebookId = ?', INBOX, id);
      this.run('UPDATE notebooks SET deletedAt = ?, updatedAt = ? WHERE id = ?', this.now(), this.now(), id);
      this.changed('places');
      return ids;
    });
  }

  /** Takes a removal back. A note that was put somewhere else since stays where it was put. */
  bringNotebookBack(id: string, noteIds: string[]): void {
    this.tx(() => {
      this.run('UPDATE notebooks SET deletedAt = NULL, updatedAt = ? WHERE id = ?', this.now(), id);
      for (const noteId of noteIds) {
        const moved = this.run('UPDATE notes SET notebookId = ? WHERE id = ? AND notebookId = ?', id, noteId, INBOX);
        if (moved.changes) this.changed('note', noteId);
      }
      this.changed('places');
    });
  }

  /** The space is marked as removed. Its notebooks stay, without a space; answers which they were. */
  removeSpace(id: string): string[] {
    return this.tx(() => {
      const ids = this.all<{ id: string }>('SELECT id FROM notebooks WHERE spaceId = ?', id).map((b) => b.id);
      this.run('UPDATE notebooks SET spaceId = NULL, updatedAt = ? WHERE spaceId = ?', this.now(), id);
      this.run('UPDATE spaces SET deletedAt = ?, updatedAt = ? WHERE id = ?', this.now(), this.now(), id);
      this.changed('places');
      return ids;
    });
  }

  bringSpaceBack(id: string, notebookIds: string[]): void {
    this.tx(() => {
      this.run('UPDATE spaces SET deletedAt = NULL, updatedAt = ? WHERE id = ?', this.now(), id);
      for (const book of notebookIds)
        this.run(
          'UPDATE notebooks SET spaceId = ?, updatedAt = ? WHERE id = ? AND spaceId IS NULL',
          id,
          this.now(),
          book,
        );
      this.changed('places');
    });
  }

  /** Puts spaces, notebooks, tags or saved searches in this order. The Inbox always stands first. */
  order(what: 'spaces' | 'notebooks' | 'tags' | 'searches', ids: string[]): void {
    this.tx(() => {
      ids.forEach((id, i) => {
        if (what === 'tags') this.run('UPDATE tags SET position = ? WHERE path = ?', i + 1, id);
        else if (what === 'searches') this.run('UPDATE searches SET position = ? WHERE id = ?', i + 1, id);
        else if (id !== INBOX)
          this.run(
            `UPDATE ${what === 'spaces' ? 'spaces' : 'notebooks'} SET position = ?, updatedAt = ? WHERE id = ?`,
            i + 1,
            this.now(),
            id,
          );
      });
      this.changed('places');
    });
  }

  tags(): Tag[] {
    return this.all(
      `SELECT t.path, count(n.id) AS count FROM tags t LEFT JOIN note_tags x ON x.tag = t.path
       LEFT JOIN notes n ON n.id = x.noteId AND n.trashedAt IS NULL
       GROUP BY t.path ORDER BY t.position = 0, t.position, t.path`,
    );
  }

  tasks(): Task[] {
    return this.all(
      'SELECT id, text, noteId, dueOn, doneAt, position FROM tasks WHERE deletedAt IS NULL ORDER BY doneAt IS NOT NULL, position, createdAt',
    );
  }

  addTask(text: string, dueOn: string | null = null, noteId: string | null = null): Task {
    const id = randomUUID();
    const t = this.now();
    const words = text.trim();
    const day = isDay(dueOn) ? dueOn : null;
    return this.tx(() => {
      this.run(
        `INSERT INTO tasks (id, noteId, text, dueOn, position, createdAt, updatedAt)
         VALUES (?, ?, ?, ?, (SELECT coalesce(max(position), 0) + 1 FROM tasks), ?, ?)`,
        id,
        noteId,
        words,
        day,
        t,
        t,
      );
      this.changed('tasks');
      const { position } = this.one<{ position: number }>('SELECT position FROM tasks WHERE id = ?', id)!;
      return { id, text: words, noteId, dueOn: day, doneAt: null, position };
    });
  }

  /** Changes one task. An empty text is not saved, nor a day that there is none of. What is as it was is not
      written: a task not touched here still takes a later change from the old Aven. */
  saveTask(id: string, change: { text?: string; dueOn?: string | null; position?: number }): void {
    this.tx(() => {
      const now = this.one<{ text: string; dueOn: string | null; position: number }>(
        'SELECT text, dueOn, position FROM tasks WHERE id = ? AND deletedAt IS NULL',
        id,
      );
      if (!now) return;
      const next = {
        text: change.text?.trim() || now.text,
        dueOn: change.dueOn === null || isDay(change.dueOn) ? change.dueOn : now.dueOn,
        position: Number.isFinite(change.position) ? change.position! : now.position,
      };
      if (next.text === now.text && next.dueOn === now.dueOn && next.position === now.position) return;
      this.run(
        'UPDATE tasks SET text = ?, dueOn = ?, position = ?, updatedAt = ? WHERE id = ?',
        next.text,
        next.dueOn,
        next.position,
        this.now(),
        id,
      );
      this.changed('tasks');
    });
  }

  /** A removed task stays in the library, marked, with all it had. */
  removeTask(id: string): void {
    this.tx(() => {
      const t = this.now();
      const done = this.run(
        'UPDATE tasks SET deletedAt = ?, updatedAt = ? WHERE id = ? AND deletedAt IS NULL',
        t,
        t,
        id,
      );
      if (done.changes) this.changed('tasks');
    });
  }
  restoreTask(id: string): void {
    this.tx(() => {
      const done = this.run(
        'UPDATE tasks SET deletedAt = NULL, updatedAt = ? WHERE id = ? AND deletedAt IS NOT NULL',
        this.now(),
        id,
      );
      if (done.changes) this.changed('tasks');
    });
  }

  tickTask(id: string, done: boolean): void {
    this.tx(() => {
      this.run('UPDATE tasks SET doneAt = ?, updatedAt = ? WHERE id = ?', done ? this.now() : null, this.now(), id);
      this.changed('tasks');
    });
  }

  /** Takes in one row from another file of this library: added if missing, and for places and tasks
      written over an older one. A setting is taken as it is there, because that file is the later one. */
  adoptRow(table: Adopted, row: Row): void {
    const rule = ADOPTED[table];
    const own = this.all<{ name: string }>(`PRAGMA table_info(${table})`).map((c) => c.name);
    const columns = own.filter((c) => c in row);
    const values = columns.map((c) => row[c] as SQLInputValue);
    const list = `(${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`;
    this.tx(() => {
      if (table === 'settings') {
        JSON.parse(String(row.value)); // one that cannot be read is left as the copy has it
        this.run(`INSERT OR REPLACE INTO settings ${list}`, ...values);
      } else if ((table === 'comments' && typeof row.text === 'string' && row.text) || table === 'searches') {
        // Edited, finished or removed since the copy was made. A comment with no words never takes the place of
        // one with them.
        this.run(`INSERT OR REPLACE INTO ${table} ${list}`, ...values);
      } else {
        const added = this.run(`INSERT OR IGNORE INTO ${table} ${list}`, ...values).changes;
        if (!added && table === 'files') this.adoptWords(row);
        if (!added && rule.newest) {
          const set = columns.map((c) => `${c} = ?`).join(', ');
          const where = rule.key.map((k) => `${k} = ?`).join(' AND ');
          const key = rule.key.map((k) => row[k] as SQLInputValue);
          this.run(
            `UPDATE ${table} SET ${set} WHERE ${where} AND updatedAt < ?`,
            ...values,
            ...key,
            row.updatedAt as number,
          );
        }
      }
      if (rule.tell) this.changed(rule.tell);
    });
  }

  /** A picture that is here already: words typed or read in the other file since its copy was made are taken. */
  private adoptWords(row: Row): void {
    const take = (where: string, ...more: SQLInputValue[]) =>
      this.run(
        `UPDATE files SET words = ?, readAt = ?, fixedAt = ? WHERE id = ? AND ${where}`,
        row.words as SQLInputValue,
        row.readAt as SQLInputValue,
        (row.fixedAt ?? null) as SQLInputValue,
        row.id as SQLInputValue,
        ...more,
      );
    if (typeof row.words !== 'string' || typeof row.readAt !== 'number') return;
    if (typeof row.fixedAt === 'number') take('(fixedAt IS NULL OR fixedAt < ?)', row.fixedAt);
    else take('readAt IS NULL');
  }

  settings(): Record<string, unknown> {
    const rows = this.all<{ key: string; value: string }>('SELECT key, value FROM settings');
    return Object.fromEntries(rows.map((r) => [r.key, JSON.parse(r.value) as unknown]));
  }

  saveSetting(key: string, value: unknown): void {
    this.tx(() => {
      this.run('INSERT OR REPLACE INTO settings VALUES (?, ?)', key, JSON.stringify(value ?? null));
      this.changed('settings');
    });
  }
}
