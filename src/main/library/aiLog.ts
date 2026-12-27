/* What AI apps did: every change an app makes, in one transaction with the History version of the note as it was and
   with what takes it back. Rules of this part:
     - before a change of a note, the note as it is goes into its History; two texts of one moment are both kept
     - "delete" is the trash, and nothing here removes a note, a version or a file
     - taking back takes back exactly what the change did: a place, a tag or a task that was changed since stays as it
       is now, and is said so
     - a comment row is removed only when the app itself added it and nobody has touched it since. Its words stay here,
       in the entry, for good */

import { randomUUID } from 'node:crypto';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import type { NoteDoc } from '../../shared/doc/types';
import { Back } from './back';
import { INBOX } from './base';
import type { NewNote } from './notes';
import type { TagChange } from './order';

/** A comment as the app added it. */
export interface AiComment {
  id: string;
  quote: string;
  text: string;
  createdAt: number;
}
export type AiUndo =
  | {
      kind: 'text';
      /** The History version that holds the note as it was. */
      version: number;
      /** The title as the change left it. */
      title: string;
      updatedAt: number;
      afterUpdatedAt: number;
      /** The comment to remove with it, or to bring back with it. */
      drop?: AiComment;
      bring?: AiComment;
    }
  | { kind: 'trash'; at: number }
  | { kind: 'restore'; trashedAt: number }
  | { kind: 'move'; from: string; to: string }
  | { kind: 'pin'; was: number | null; now: number | null }
  | { kind: 'tag'; change: TagChange }
  | { kind: 'untag'; tag: string }
  | { kind: 'task'; id: string; text: string; dueOn: string | null }
  | { kind: 'taskBack'; id: string }
  | { kind: 'tick'; id: string; was: number | null; now: number | null }
  | { kind: 'done'; id: string; was: number | null; now: number | null }
  | { kind: 'notebook'; id: string }
  | { kind: 'notebookBack'; id: string };

/** A row of the list of what apps did. */
export interface AiChange {
  id: string;
  at: number;
  app: string;
  action: string;
  noteId: string | null;
  /** The note's title, or its first line, as it is now. */
  note: string | null;
  what: string;
  undoneAt: number | null;
  undoneBy: string | null;
}
export interface AiEntry extends AiChange {
  undo: AiUndo;
  /** For a change of words: the note as the change left it, as it was kept. */
  after: string | null;
}

/** Why a change cannot be made, or taken back; said as it stands. */
export class Refused extends Error {}

interface Current {
  title: string;
  doc: string;
  rev: number;
  updatedAt: number;
  trashedAt: number | null;
  pinnedAt: number | null;
  notebookId: string;
}
export interface TextChange {
  doc?: NoteDoc;
  title?: string;
}

const why = (app: string) => `before ${app} changed it`;

export class AiLog extends Back {
  private current(noteId: string): Current {
    const row = this.one<Current>(
      'SELECT title, doc, rev, updatedAt, trashedAt, pinnedAt, notebookId FROM notes WHERE id = ?',
      noteId,
    );
    if (!row) throw new Refused('There is no note with that id.');
    return row;
  }

  /** Keeps the note as it is in its History, under this reason; answers the moment it is kept under. Two texts of one
      moment are both kept, a millisecond apart. */
  private keepBefore(noteId: string, now: Current, reason: string): number {
    for (let at = now.updatedAt; ; at += 1) {
      const there = this.one<{ title: string; why: string }>(
        'SELECT title, why FROM versions WHERE noteId = ? AND at = ?',
        noteId,
        at,
      );
      if (!there) {
        this.keepVersion(noteId, at, now.title, now.doc, reason);
        return at;
      }
      if (there.why === reason && there.title === now.title && JSON.stringify(this.readVersion(noteId, at)) === now.doc)
        return at;
    }
  }

  private log(
    app: string,
    action: string,
    noteId: string | null,
    what: string,
    undo: AiUndo,
    after: string | null = null,
  ): string {
    const id = randomUUID();
    this.run(
      'INSERT INTO ai_changes (id, at, app, action, noteId, what, undo, after) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      id,
      this.now(),
      app,
      action,
      noteId,
      what,
      JSON.stringify(undo),
      after === null ? null : deflateRawSync(after),
    );
    return id;
  }

  private write(noteId: string, rev: number, change: TextChange): void {
    const saved = this.saveNote(noteId, change, rev);
    if (!saved.ok) throw new Refused('The note was changed meanwhile. Read the note again.');
  }

  private addComment(noteId: string, c: AiComment): void {
    this.run(
      'INSERT OR IGNORE INTO comments (id, noteId, quote, text, createdAt) VALUES (?, ?, ?, ?, ?)',
      c.id,
      noteId,
      c.quote,
      c.text,
      c.createdAt,
    );
  }

  /** The words or title of a note, changed by an app. `rev` is the one the change was made on. */
  aiText(
    app: string,
    action: string,
    noteId: string,
    rev: number,
    change: TextChange,
    what: string,
    comment?: { id: string; quote: string; text: string },
  ): { change: string; rev: number } {
    return this.tx(() => {
      const now = this.current(noteId);
      if (now.trashedAt !== null) throw new Refused('That note is in the trash. Restore it first.');
      if (now.rev !== rev) throw new Refused('The note was changed meanwhile. Read the note again.');
      const version = this.keepBefore(noteId, now, why(app));
      const added = comment ? { ...comment, createdAt: this.now() } : undefined;
      if (added) this.addComment(noteId, added);
      this.write(noteId, rev, change);
      const next = this.current(noteId);
      if (next.rev === rev) throw new Refused('That changes nothing: the note says so already.');
      const undo: AiUndo = {
        kind: 'text',
        version,
        title: next.title,
        updatedAt: now.updatedAt,
        afterUpdatedAt: next.updatedAt,
        ...(added ? { drop: added } : {}),
      };
      return { change: this.log(app, action, noteId, what, undo, next.doc), rev: next.rev };
    });
  }

  aiMake(app: string, from: NewNote, what: string): { change: string; note: string; rev: number } {
    return this.tx(() => {
      const note = this.createNote(from);
      const change = this.log(app, 'make_note', note.id, what, { kind: 'trash', at: 0 });
      return { change, note: note.id, rev: note.rev };
    });
  }

  aiNotebook(app: string, name: string, spaceId: string | null, what: string): { change: string; notebook: string } {
    return this.tx(() => {
      const { id } = this.saveNotebook({ name, spaceId });
      return { change: this.log(app, 'make_notebook', null, what, { kind: 'notebook', id }), notebook: id };
    });
  }

  /** A change that leaves the words as they are: the note goes into History all the same, then `work` says how to
      take it back. */
  private aiMark(app: string, action: string, noteId: string, what: string, work: (now: Current) => AiUndo): string {
    return this.tx(() => {
      const now = this.current(noteId);
      this.keepBefore(noteId, now, why(app));
      return this.log(app, action, noteId, what, work(now));
    });
  }

  aiMove(app: string, noteId: string, notebookId: string, what: string): string {
    return this.aiMark(app, 'move_note', noteId, what, (now) => {
      if (now.notebookId === notebookId) throw new Refused('The note is in that notebook already.');
      this.move([noteId], notebookId);
      return { kind: 'move', from: now.notebookId, to: notebookId };
    });
  }
  aiPin(app: string, noteId: string, on: boolean, what: string): string {
    return this.aiMark(app, 'pin_note', noteId, what, (now) => {
      if ((now.pinnedAt !== null) === on) throw new Refused(`The note is ${on ? 'pinned' : 'not pinned'} already.`);
      this.pin([noteId], on);
      return { kind: 'pin', was: now.pinnedAt, now: this.current(noteId).pinnedAt };
    });
  }
  aiTag(app: string, noteId: string, tag: string, what: string): string {
    return this.aiMark(app, 'tag_note', noteId, what, () => {
      const change = this.tagNotes([noteId], tag);
      if (!change.on.length) throw new Refused('The note has that tag already.');
      return { kind: 'tag', change };
    });
  }
  aiUntag(app: string, noteId: string, tag: string, what: string): string {
    return this.aiMark(app, 'untag_note', noteId, what, () => {
      if (!this.tagsOf(noteId).includes(tag)) throw new Refused('The note does not have that tag.');
      this.removeTag(noteId, tag);
      return { kind: 'untag', tag };
    });
  }
  aiTrash(app: string, noteId: string, what: string): string {
    return this.aiMark(app, 'delete_note', noteId, what, (now) => {
      if (now.trashedAt !== null) throw new Refused('That note is in the trash already.');
      this.trash([noteId]);
      return { kind: 'restore', trashedAt: this.current(noteId).trashedAt! };
    });
  }
  aiRestore(app: string, noteId: string, what: string): string {
    return this.aiMark(app, 'restore_note', noteId, what, (now) => {
      if (now.trashedAt === null) throw new Refused('That note is not in the trash.');
      this.restore([noteId]);
      return { kind: 'trash', at: now.trashedAt };
    });
  }

  aiTask(
    app: string,
    text: string,
    dueOn: string | null,
    noteId: string | null,
    what: string,
  ): { change: string; task: string } {
    return this.tx(() => {
      const task = this.addTask(text, dueOn, noteId);
      const undo: AiUndo = { kind: 'task', id: task.id, text: task.text, dueOn: task.dueOn };
      return { change: this.log(app, 'add_task', noteId, what, undo), task: task.id };
    });
  }
  aiTaskOf(
    id: string,
  ): { id: string; text: string; noteId: string | null; dueOn: string | null; doneAt: number | null } | null {
    return (
      this.one<{ id: string; text: string; noteId: string | null; dueOn: string | null; doneAt: number | null }>(
        'SELECT id, text, noteId, dueOn, doneAt FROM tasks WHERE id = ? AND deletedAt IS NULL',
        id,
      ) ?? null
    );
  }
  aiTick(app: string, id: string, done: boolean, what: string): string {
    return this.tx(() => {
      const task = this.aiTaskOf(id);
      if (!task) throw new Refused('There is no such task.');
      if ((task.doneAt !== null) === done) throw new Refused(done ? 'It is done already.' : 'It is not ticked.');
      this.tickTask(id, done);
      const undo: AiUndo = { kind: 'tick', id, was: task.doneAt, now: this.aiTaskOf(id)!.doneAt };
      return this.log(app, 'tick_task', task.noteId, what, undo);
    });
  }

  aiCommentOf(id: string): { id: string; noteId: string; quote: string; text: string; doneAt: number | null } | null {
    return (
      this.one<{ id: string; noteId: string; quote: string; text: string; doneAt: number | null }>(
        'SELECT id, noteId, quote, text, doneAt FROM comments WHERE id = ?',
        id,
      ) ?? null
    );
  }
  aiCommentDone(app: string, id: string, done: boolean, what: string): string {
    return this.tx(() => {
      const comment = this.aiCommentOf(id);
      if (!comment) throw new Refused('There is no such comment.');
      if ((comment.doneAt !== null) === done)
        throw new Refused(done ? 'It is done already.' : 'It is not marked done.');
      return this.aiMark(app, 'comment_done', comment.noteId, what, () => {
        this.commentDone(id, done);
        return { kind: 'done', id, was: comment.doneAt, now: this.aiCommentOf(id)!.doneAt };
      });
    });
  }

  // ---- the list --------------------------------------------------------------------------------

  /** The newest first, `limit` from `offset`. */
  aiChanges(limit: number, offset = 0): AiChange[] {
    return this.all(
      `SELECT c.id, c.at, c.app, c.action, c.noteId, c.what, c.undoneAt, c.undoneBy,
         CASE WHEN n.id IS NULL THEN NULL WHEN trim(n.title) <> '' THEN n.title ELSE substr(n.text, 1, 80) END AS note
       FROM ai_changes c LEFT JOIN notes n ON n.id = c.noteId ORDER BY c.at DESC, c.rowid DESC LIMIT ? OFFSET ?`,
      limit,
      offset,
    );
  }

  aiEntry(id: string): AiEntry | null {
    const row = this.one<Omit<AiEntry, 'undo' | 'after' | 'note'> & { undo: string; after: Uint8Array | null }>(
      'SELECT id, at, app, action, noteId, what, undo, after, undoneAt, undoneBy FROM ai_changes WHERE id = ?',
      id,
    );
    if (!row) return null;
    return {
      ...row,
      note: null,
      undo: JSON.parse(row.undo) as AiUndo,
      after: row.after ? inflateRawSync(row.after).toString() : null,
    };
  }

  /** The notes this app changed, and put into the trash, since `since`: what the brake counts. */
  aiCounts(app: string, since: number): { changed: string[]; trashed: string[] } {
    const rows = this.all<{ noteId: string; action: string }>(
      "SELECT DISTINCT noteId, action FROM ai_changes WHERE app = ? AND at > ? AND noteId IS NOT NULL AND action <> 'make_note'",
      app,
      since,
    );
    return {
      changed: [...new Set(rows.map((r) => r.noteId))],
      trashed: [...new Set(rows.filter((r) => r.action === 'delete_note').map((r) => r.noteId))],
    };
  }

  // ---- taking back -----------------------------------------------------------------------------

  private undone(
    entry: AiEntry,
    by: string | null,
    inverse: AiUndo,
    what: string,
    after: string | null,
  ): string | null {
    this.run('UPDATE ai_changes SET undoneAt = ?, undoneBy = ? WHERE id = ?', this.now(), by, entry.id);
    // Taken back by an app, it is a change of that app, and can be taken back itself.
    return by === null ? null : this.log(by, 'undo_change', entry.noteId, what, inverse, after);
  }

  private openEntry(id: string): AiEntry {
    const entry = this.aiEntry(id);
    if (!entry) throw new Refused('There is no such change.');
    if (entry.undoneAt !== null) throw new Refused('That change is taken back already.');
    return entry;
  }

  /** The text of a change to be taken back: the note as it was, as it was left, and as it is now. */
  aiTextOf(id: string): { entry: AiEntry; before: { doc: string; title: string }; now: Current } {
    const entry = this.openEntry(id);
    if (entry.undo.kind !== 'text' || !entry.noteId) throw new Refused('That change is no change of words.');
    const version = this.one<{ doc: Uint8Array; title: string }>(
      'SELECT doc, title FROM versions WHERE noteId = ? AND at = ?',
      entry.noteId,
      entry.undo.version,
    );
    if (!version) throw new Refused('The note as it was is not in History any more.');
    return {
      entry,
      before: { doc: inflateRawSync(version.doc).toString(), title: version.title },
      now: this.current(entry.noteId),
    };
  }

  /** Writes a change of words back. `doc` null: the note as it was, byte for byte. */
  aiTakeBackText(
    id: string,
    by: string | null,
    rev: number,
    back: { doc: NoteDoc | null; title: string },
    what: string,
  ): { change: string | null; rev: number } {
    return this.tx(() => {
      const { entry, before, now } = this.aiTextOf(id);
      const undo = entry.undo as Extract<AiUndo, { kind: 'text' }>;
      const noteId = entry.noteId!;
      if (now.rev !== rev) throw new Refused('The note was changed meanwhile. Try again.');
      const version = this.keepBefore(noteId, now, by === null ? 'before an AI change was taken back' : why(by));
      this.write(noteId, rev, { doc: back.doc ?? (JSON.parse(before.doc) as NoteDoc), title: back.title });
      // Nothing was written since the change: the note goes back to its place among the notes, too.
      if (back.doc === null && now.updatedAt === undo.afterUpdatedAt)
        this.run('UPDATE notes SET updatedAt = ? WHERE id = ?', undo.updatedAt, noteId);
      let drop = undo.drop;
      const bring = undo.bring;
      if (drop) {
        const there = this.aiCommentOf(drop.id);
        // One that was changed or marked done since is not the app's alone any more, and stays.
        if (there && there.text === drop.text && there.doneAt === null)
          this.run('DELETE FROM comments WHERE id = ? AND noteId = ?', drop.id, noteId);
        else drop = undefined;
      }
      if (bring) this.addComment(noteId, bring);
      this.changed('note', noteId);
      const next = this.current(noteId);
      const inverse: AiUndo = {
        kind: 'text',
        version,
        title: next.title,
        updatedAt: now.updatedAt,
        afterUpdatedAt: next.updatedAt,
        ...(drop ? { bring: drop } : {}),
        ...(bring ? { drop: bring } : {}),
      };
      return { change: this.undone(entry, by, inverse, what, next.doc), rev: next.rev };
    });
  }

  /** Takes back a change that left the words as they were. */
  aiTakeBack(id: string, by: string | null, what: string): { change: string | null } {
    return this.tx(() => {
      const entry = this.openEntry(id);
      const undo = entry.undo;
      const noteId = entry.noteId!;
      if (undo.kind === 'text') throw new Refused('That is a change of words.');
      const changed = (): never => {
        throw new Refused('That was changed since, so it stays as it is now.');
      };
      if (noteId && ['trash', 'restore', 'move', 'pin', 'tag', 'untag', 'done'].includes(undo.kind))
        this.keepBefore(noteId, this.current(noteId), by === null ? 'before an AI change was taken back' : why(by));
      const inverse = this.invert(undo, noteId, changed);
      return { change: this.undone(entry, by, inverse, what, null) };
    });
  }

  private invert(undo: Exclude<AiUndo, { kind: 'text' }>, noteId: string, changed: () => never): AiUndo {
    switch (undo.kind) {
      case 'trash': {
        if (this.current(noteId).trashedAt !== null) return changed();
        if (undo.at) this.trashAgain([{ id: noteId, trashedAt: undo.at }]);
        else this.trash([noteId]);
        return { kind: 'restore', trashedAt: this.current(noteId).trashedAt! };
      }
      case 'restore': {
        const now = this.current(noteId).trashedAt;
        if (now !== undo.trashedAt) return changed();
        this.restore([noteId]);
        return { kind: 'trash', at: now };
      }
      case 'move': {
        if (this.current(noteId).notebookId !== undo.to) return changed();
        this.moveBack([{ id: noteId, notebookId: undo.from }], undo.to);
        return { kind: 'move', from: undo.to, to: this.current(noteId).notebookId };
      }
      case 'pin': {
        if (this.current(noteId).pinnedAt !== undo.now) return changed();
        this.setPins([{ id: noteId, pinnedAt: undo.was }]);
        return { kind: 'pin', was: undo.now, now: undo.was };
      }
      case 'tag': {
        const on = undo.change.on.filter(([, tag]) => this.tagsOf(noteId).includes(tag));
        if (!on.length) return changed();
        this.undoTags(undo.change);
        return { kind: 'untag', tag: on[0]![1] };
      }
      case 'untag': {
        if (this.tagsOf(noteId).includes(undo.tag)) return changed();
        return { kind: 'tag', change: this.tagNotes([noteId], undo.tag) };
      }
      case 'task': {
        const task = this.aiTaskOf(undo.id);
        if (!task || task.text !== undo.text || task.dueOn !== undo.dueOn || task.doneAt !== null) return changed();
        this.removeTask(undo.id);
        return { kind: 'taskBack', id: undo.id };
      }
      case 'taskBack': {
        this.restoreTask(undo.id);
        const task = this.aiTaskOf(undo.id) ?? changed();
        return { kind: 'task', id: task.id, text: task.text, dueOn: task.dueOn };
      }
      case 'tick': {
        const task = this.aiTaskOf(undo.id);
        if (!task || task.doneAt !== undo.now) return changed();
        this.run('UPDATE tasks SET doneAt = ?, updatedAt = ? WHERE id = ?', undo.was, this.now(), undo.id);
        this.changed('tasks');
        return { kind: 'tick', id: undo.id, was: undo.now, now: undo.was };
      }
      case 'done': {
        const comment = this.aiCommentOf(undo.id);
        if (!comment || comment.doneAt !== undo.now) return changed();
        this.run('UPDATE comments SET doneAt = ? WHERE id = ?', undo.was, undo.id);
        this.changed('note', comment.noteId);
        return { kind: 'done', id: undo.id, was: undo.now, now: undo.was };
      }
      case 'notebook': {
        const notes = this.one('SELECT 1 FROM notes WHERE notebookId = ?', undo.id);
        if (undo.id === INBOX || notes || !this.isHome(undo.id)) return changed();
        this.removeNotebook(undo.id);
        return { kind: 'notebookBack', id: undo.id };
      }
      case 'notebookBack': {
        if (this.isHome(undo.id)) return changed();
        this.bringNotebookBack(undo.id, []);
        return { kind: 'notebook', id: undo.id };
      }
    }
  }

  // ---- reading for AI apps ----------------------------------------------------------------------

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
