/* Where notes live (spaces, notebooks, tags) and what stands beside them (tasks, settings).
   Nothing here removes a row: "delete" is a mark, and a deleted notebook's notes go to the Inbox. */

import { randomUUID } from 'node:crypto';
import type { SQLInputValue } from 'node:sqlite';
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
}

/** The tables whose rows mending takes over as they are. */
export const ADOPTED = {
  spaces: { key: ['id'], newest: true, tell: 'places' },
  notebooks: { key: ['id'], newest: true, tell: 'places' },
  tags: { key: ['path'], newest: false, tell: 'places' },
  tasks: { key: ['id'], newest: true, tell: 'tasks' },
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

  notebooks(): Notebook[] {
    return this.all(
      `SELECT b.id, b.name, b.spaceId, (SELECT count(*) FROM notes n WHERE n.notebookId = b.id AND n.trashedAt IS NULL) AS count
       FROM notebooks b WHERE b.deletedAt IS NULL ORDER BY b.position, b.name`,
    );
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
      if (from.spaceId !== undefined) this.run('UPDATE notebooks SET spaceId = ? WHERE id = ?', from.spaceId, id);
      this.changed('places');
    });
    return this.notebooks().find((b) => b.id === id) as Notebook;
  }

  removeNotebook(id: string): void {
    if (id === INBOX) return;
    this.tx(() => {
      this.run("INSERT OR REPLACE INTO outbox SELECT 'note', id, ? FROM notes WHERE notebookId = ?", this.now(), id);
      this.run('UPDATE notes SET notebookId = ? WHERE notebookId = ?', INBOX, id);
      this.run('UPDATE notebooks SET deletedAt = ? WHERE id = ?', this.now(), id);
      this.changed('places');
    });
  }

  tags(): Tag[] {
    return this.all(
      `SELECT t.path, count(n.id) AS count FROM tags t LEFT JOIN note_tags x ON x.tag = t.path
       LEFT JOIN notes n ON n.id = x.noteId AND n.trashedAt IS NULL GROUP BY t.path ORDER BY t.position, t.path`,
    );
  }

  tasks(): Task[] {
    return this.all(
      'SELECT id, text, noteId, dueOn, doneAt FROM tasks WHERE deletedAt IS NULL ORDER BY doneAt IS NOT NULL, position',
    );
  }

  addTask(text: string, dueOn: string | null = null, noteId: string | null = null): Task {
    const id = randomUUID();
    const t = this.now();
    this.tx(() => {
      this.run(
        `INSERT INTO tasks (id, noteId, text, dueOn, position, createdAt, updatedAt)
         VALUES (?, ?, ?, ?, (SELECT coalesce(max(position), 0) + 1 FROM tasks), ?, ?)`,
        id,
        noteId,
        text.trim(),
        dueOn,
        t,
        t,
      );
      this.changed('tasks');
    });
    return { id, text: text.trim(), noteId, dueOn, doneAt: null };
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
      } else {
        const added = this.run(`INSERT OR IGNORE INTO ${table} ${list}`, ...values).changes;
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
