/* The one place that reads and writes notes. Rules it keeps:
     - a save is one transaction: the note, its search words, links and files all change, or none do
     - an older text is kept as a version: at most one every ten minutes, and always before a big cut
     - "delete" is a mark (trashedAt); nothing here removes a note's row or a file
     - a change that started from an older copy is refused, never written over a newer one */

import { createHash, randomUUID } from 'node:crypto';
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import type { SQLInputValue } from 'node:sqlite';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { cutsPenWork, cutsRecording, readFacts } from '../../shared/doc/read';
import { emptyDoc, type NoteDoc } from '../../shared/doc/types';
import { toCompare, type Found } from '../../shared/search/found';
import { NO_NOTE } from '../../shared/trouble';
import { INBOX, type Row } from './base';
import { Places } from './places';
import { copyName, makeCopy } from './safety';
import { writeWhole } from './whole';

/** How one note's page looks. `size` is the text size in px on the 16 px scale. */
export interface PageLook {
  width?: 'standard' | 'wide';
  paper?: 'blank' | 'ruled' | 'grid';
  font?: 'sans' | 'serif' | 'mono';
  size?: number;
  /** Letter spacing in hundredths of an em; not there: the usual (shared/doc/look.ts). */
  spacing?: number;
  /** Blocks set further apart; not there: as usual. The lines themselves are the same. */
  room?: 'more';
}
export interface NoteHead {
  id: string;
  notebookId: string;
  title: string;
  firstLine: string;
  snippet: string;
  cover: string | null;
  kind: string;
  pinnedAt: number | null;
  createdAt: number;
  updatedAt: number;
  trashedAt: number | null;
  rev: number;
  tags: string[];
  /** Why the note was found; only in the answer to typed words. */
  found?: Found;
}
export interface Note extends NoteHead {
  doc: NoteDoc;
  page: PageLook;
  source: string | null;
}
export interface NewNote {
  id?: string;
  notebookId?: string;
  title?: string;
  doc?: NoteDoc;
  tags?: string[];
  kind?: string;
  source?: string;
  page?: PageLook;
  createdAt?: number;
  updatedAt?: number;
  trashedAt?: number | null;
  pinnedAt?: number | null;
}
export interface NoteChange {
  doc?: NoteDoc;
  title?: string;
  page?: PageLook;
}
export interface FileInfo {
  id: string;
  kind: string;
  name: string;
  mime: string;
  size: number;
  width: number | null;
  height: number | null;
}
export interface NewFile {
  kind: string;
  name?: string;
  mime: string;
  width?: number;
  height?: number;
  seconds?: number;
  data?: unknown;
  /** Words that were read in it. */
  words?: string;
}
/** A note as it stands in the database, read from another file of this library. */
export interface StoredNote {
  id: string;
  notebookId: string;
  title: string;
  doc: string;
  kind: string;
  source: string | null;
  page: string;
  pinnedAt: number | null;
  createdAt: number;
  updatedAt: number;
  trashedAt: number | null;
  rev: number;
}
/** Where a note was before it was moved, or when it was pinned before that changed: enough to take it back. */
export interface MovedFrom {
  id: string;
  notebookId: string;
}
export interface PinnedBefore {
  id: string;
  pinnedAt: number | null;
}
export interface TrashedBefore {
  id: string;
  trashedAt: number;
}
export type SaveResult =
  { ok: true; rev: number; updatedAt: number } | { ok: false; reason: 'newer-copy'; rev: number };

/** Everything a list row needs, and no more: the note's content itself is never read for a list. */
export const HEAD = `n.id, n.notebookId, n.title, substr(n.text, 1, 600) AS text, n.cover, n.kind, n.pinnedAt, n.createdAt,
  n.updatedAt, n.trashedAt, n.rev, (SELECT group_concat(tag, char(31)) FROM note_tags WHERE noteId = n.id) AS tags`;
/** A tag as it came, without its "#" and the space round it. */
export const bareTag = (tag: string): string => tag.replace(/^#/, '').trim();
const VERSION_GAP = 10 * 60_000;
const EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
  'audio/webm': 'webm',
  'application/pdf': 'pdf',
};

export class Notes extends Places {
  // ---- notes ---------------------------------------------------------------------------------

  createNote(from: NewNote = {}): Note {
    const id = from.id ?? randomUUID();
    const t = this.now();
    return this.tx(() => {
      const doc = from.doc ?? emptyDoc();
      this.run(
        `INSERT INTO notes (id, notebookId, title, doc, kind, source, page, pinnedAt, createdAt, updatedAt, trashedAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        // A notebook removed a moment ago takes no new note: it would be in a place nobody can see.
        from.notebookId && this.isHome(from.notebookId) ? from.notebookId : INBOX,
        from.title ?? '',
        JSON.stringify(doc),
        from.kind ?? 'note',
        from.source ?? null,
        JSON.stringify(from.page ?? {}),
        from.pinnedAt ?? null,
        from.createdAt ?? t,
        from.updatedAt ?? from.createdAt ?? t,
        from.trashedAt ?? null,
      );
      for (const tag of from.tags ?? []) this.addTag(id, tag);
      this.index(id, doc, from.title ?? '');
      // Read inside, so that a note is either made and answered, or not made: a second try can then make it.
      return this.readNote(id);
    });
  }

  /** `baseRev` is the revision the change was made on. If the note has moved on since, the change is not
      written. The window goes on from its own words then, so the text that is there becomes a version now. */
  saveNote(id: string, change: NoteChange, baseRev: number): SaveResult {
    return this.tx((): SaveResult => {
      const old = this.one<{ title: string; doc: string; text: string; page: string; rev: number; updatedAt: number }>(
        'SELECT title, doc, text, page, rev, updatedAt FROM notes WHERE id = ?',
        id,
      );
      if (!old) throw new Error(`${NO_NOTE} ${id}`);
      if (old.rev !== baseRev) {
        this.keepVersion(id, old.updatedAt, old.title, old.doc, 'changed in two places');
        return { ok: false, reason: 'newer-copy', rev: old.rev };
      }
      const t = Math.max(this.now(), old.updatedAt + 1);
      const doc = change.doc ? JSON.stringify(change.doc) : old.doc;
      const title = change.title ?? old.title;
      const page = change.page ? JSON.stringify(change.page) : old.page;
      if (doc === old.doc && title === old.title && page === old.page)
        return { ok: true, rev: old.rev, updatedAt: old.updatedAt };
      if (change.doc && doc !== old.doc) {
        const last = this.one<{ at: number }>('SELECT max(at) AS at FROM versions WHERE noteId = ?', id)?.at ?? 0;
        const bigCut =
          (old.text.length > 400 && readFacts(change.doc).text.length < old.text.length / 2) ||
          cutsPenWork(old.doc, change.doc);
        const unrecorded = cutsRecording(old.doc, change.doc);
        const reason = unrecorded ? 'before a recording was taken out' : bigCut ? 'before a big cut' : 'edit';
        if (t - last >= VERSION_GAP || bigCut || unrecorded)
          this.keepVersion(id, old.updatedAt, old.title, old.doc, reason);
      }
      this.run(
        'UPDATE notes SET doc = ?, title = ?, page = ?, updatedAt = ?, rev = rev + 1 WHERE id = ?',
        doc,
        title,
        page,
        t,
        id,
      );
      this.index(id, JSON.parse(doc) as NoteDoc, title);
      if (doc !== old.doc) this.tellHeadings(id, old.doc, doc);
      return { ok: true, rev: old.rev + 1, updatedAt: t };
    });
  }

  readNote(id: string): Note {
    const r = this.one<Row & { doc: string; page: string; source: string | null }>(
      'SELECT * FROM notes WHERE id = ?',
      id,
    );
    if (!r) throw new Error(`${NO_NOTE} ${id}`);
    return {
      ...this.head(r),
      doc: JSON.parse(r.doc) as NoteDoc,
      page: JSON.parse(r.page) as PageLook,
      source: r.source,
    };
  }

  protected head(r: Row): NoteHead {
    const text = String(r.text ?? '');
    const [first = '', ...rest] = text.split('\n');
    const title = String(r.title ?? '');
    return {
      id: String(r.id),
      notebookId: String(r.notebookId),
      title,
      firstLine: first,
      snippet: (title ? text : rest.join(' ')).replace(/\s+/g, ' ').slice(0, 240),
      cover: r.cover as string | null,
      kind: String(r.kind),
      pinnedAt: r.pinnedAt as number | null,
      createdAt: Number(r.createdAt),
      updatedAt: Number(r.updatedAt),
      trashedAt: r.trashedAt as number | null,
      rev: Number(r.rev),
      // Lists bring the tags along; a note read by itself asks for them.
      tags:
        r.tags !== undefined
          ? String(r.tags ?? '')
              .split('\u001f')
              .filter(Boolean)
              .sort()
          : this.tagsOf(String(r.id)),
    };
  }

  protected tagsOf(noteId: string): string[] {
    return this.all<{ tag: string }>('SELECT tag FROM note_tags WHERE noteId = ? ORDER BY tag', noteId).map(
      (x) => x.tag,
    );
  }

  /** What the search knows of a note beside its title and words: its tags, and after them the words in its pictures. */
  protected extraWords(noteId: string): string {
    const seen = this.all<{ words: string }>(
      'SELECT words FROM files JOIN note_files ON fileId = files.id WHERE noteId = ?',
      noteId,
    ).map((x) => x.words);
    return toCompare(`${this.tagsOf(noteId).join(' ')}\n${seen.join('\n')}`);
  }

  /** The words of a picture changed: the search learns them for each note that holds it. Only the search index is
      made new; the note, its time and its revision stay as they are. */
  protected reword(fileId: string): void {
    for (const { noteId } of this.all<{ noteId: string }>('SELECT noteId FROM note_files WHERE fileId = ?', fileId)) {
      this.run('UPDATE find SET extra = ? WHERE noteId = ?', this.extraWords(noteId), noteId);
      this.changed('note', noteId);
    }
  }

  /** Search words, links and files of one note, always rebuilt from the note itself. `fresh`: the note was put in a
      moment ago, so the search holds nothing of it; looking for that goes through all it holds. */
  protected index(id: string, doc: NoteDoc, title: string, fresh = false): void {
    const f = readFacts(doc);
    this.run('UPDATE notes SET text = ?, has = ?, cover = ? WHERE id = ?', f.text, ` ${f.has.join(' ')} `, f.cover, id);
    this.run('DELETE FROM links WHERE fromId = ?', id);
    for (const to of f.noteLinks) if (to !== id) this.run('INSERT OR IGNORE INTO links VALUES (?, ?)', id, to);
    this.run('DELETE FROM note_files WHERE noteId = ?', id);
    for (const file of f.files) this.run('INSERT OR IGNORE INTO note_files VALUES (?, ?)', id, file);
    const extra = this.extraWords(id);
    if (!fresh) this.run('DELETE FROM find WHERE noteId = ?', id);
    this.run(
      'INSERT INTO find (noteId, title, body, extra) VALUES (?, ?, ?, ?)',
      id,
      toCompare(title),
      toCompare(f.text),
      extra,
    );
    this.changed('note', id);
  }

  private reindex(id: string): void {
    const n = this.one<{ doc: string; title: string }>('SELECT doc, title FROM notes WHERE id = ?', id);
    if (n) this.index(id, JSON.parse(n.doc) as NoteDoc, n.title);
  }

  addTag(noteId: string, tag: string): void {
    const name = bareTag(tag);
    if (!name) return;
    this.tx(() => {
      this.run('INSERT OR IGNORE INTO tags (path) VALUES (?)', name);
      this.run('INSERT OR IGNORE INTO note_tags (noteId, tag) VALUES (?, ?)', noteId, name);
      this.reindex(noteId);
    });
  }
  removeTag(noteId: string, tag: string): void {
    this.tx(() => {
      this.run('DELETE FROM note_tags WHERE noteId = ? AND tag = ?', noteId, tag);
      this.reindex(noteId);
    });
  }

  // Moving, pinning and trashing do not change a note's words, so they do not change its revision either:
  // words typed a moment before are still saved a moment after. Each answers what it really changed, so that
  // exactly that can be taken back.
  move(ids: string[], notebookId: string): MovedFrom[] {
    const home = this.isHome(notebookId) ? notebookId : INBOX;
    return this.mark(ids, 'notebookId', home, (old) => old !== home).map((m) => ({
      id: m.id,
      notebookId: String(m.old),
    }));
  }
  /** Takes a move to the notebook `to` back, for all notes in one step. One that was put somewhere else since
      stays where it was put; one whose old notebook is gone goes to the Inbox. */
  moveBack(rows: MovedFrom[], to: string): void {
    this.tx(() => {
      for (const r of rows) {
        const home = this.isHome(r.notebookId) ? r.notebookId : INBOX;
        this.mark([r.id], 'notebookId', home, (old) => old === to && old !== home);
      }
    });
  }
  pin(ids: string[], on: boolean): PinnedBefore[] {
    return this.mark(ids, 'pinnedAt', on ? this.now() : null, (old) => (old === null) === on).map((m) => ({
      id: m.id,
      pinnedAt: m.old as number | null,
    }));
  }
  /** Puts each pin back as it was, with the time it had. */
  setPins(rows: PinnedBefore[]): void {
    this.tx(() => {
      for (const r of rows) this.mark([r.id], 'pinnedAt', r.pinnedAt, (old) => old !== r.pinnedAt);
    });
  }
  trash(ids: string[]): string[] {
    return this.mark(ids, 'trashedAt', this.now(), (old) => old === null).map((m) => m.id);
  }
  restore(ids: string[]): TrashedBefore[] {
    return this.mark(ids, 'trashedAt', null, (old) => old !== null).map((m) => ({
      id: m.id,
      trashedAt: Number(m.old),
    }));
  }
  /** Puts notes back into the trash as they lay in it, each with the time it had there. */
  trashAgain(rows: TrashedBefore[]): void {
    this.tx(() => {
      for (const r of rows) this.mark([r.id], 'trashedAt', r.trashedAt, (old) => old === null);
    });
  }
  /** A new note left with no title, words, picture or tag goes to the trash. Looked at and marked in
      one transaction, so words that arrive in between are never marked away. */
  trashIfEmpty(id: string): boolean {
    return this.tx(() => {
      const n = this.one<{ title: string; doc: string }>(
        'SELECT title, doc FROM notes WHERE id = ? AND trashedAt IS NULL',
        id,
      );
      if (!n || n.title.trim() || this.one('SELECT 1 FROM note_tags WHERE noteId = ?', id)) return false;
      const facts = readFacts(JSON.parse(n.doc) as NoteDoc);
      if (
        facts.text.trim() ||
        facts.has.some((h) => ['picture', 'drawing', 'recording', 'video', 'file', 'link'].includes(h))
      )
        return false;
      this.trash([id]);
      return true;
    });
  }
  private mark(
    ids: string[],
    column: 'notebookId' | 'pinnedAt' | 'trashedAt',
    value: SQLInputValue,
    differs: (old: SQLInputValue) => boolean,
  ): { id: string; old: SQLInputValue }[] {
    return this.tx(() => {
      const done: { id: string; old: SQLInputValue }[] = [];
      for (const id of ids) {
        const row = this.one<{ old: SQLInputValue }>(`SELECT ${column} AS old FROM notes WHERE id = ?`, id);
        if (!row || !differs(row.old)) continue;
        this.run(`UPDATE notes SET ${column} = ? WHERE id = ?`, value, id);
        this.changed('note', id);
        done.push({ id, old: row.old });
      }
      return done;
    });
  }

  // ---- taking in from another file of this library ---------------------------------------------

  noteIds(): string[] {
    return this.all<{ id: string }>('SELECT id FROM notes').map((r) => r.id);
  }
  has(id: string): boolean {
    return Boolean(this.one('SELECT 1 FROM notes WHERE id = ?', id));
  }

  /** Takes in a note read from the damaged file after mending. Whichever text is older stays as a version. */
  adopt(note: StoredNote, tags: string[]): 'added' | 'newer' | 'same' {
    return this.tx(() => {
      const home = this.one('SELECT 1 FROM notebooks WHERE id = ?', note.notebookId) ? note.notebookId : INBOX;
      const old = this.one<{ title: string; doc: string; page: string; rev: number; updatedAt: number }>(
        'SELECT title, doc, page, rev, updatedAt FROM notes WHERE id = ?',
        note.id,
      );
      let came: 'added' | 'newer' | 'same' = 'same';
      if (!old) {
        this.run(
          `INSERT INTO notes (id, notebookId, title, doc, kind, source, page, pinnedAt, createdAt, updatedAt, trashedAt, rev)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          note.id,
          home,
          note.title,
          note.doc,
          note.kind,
          note.source,
          note.page,
          note.pinnedAt,
          note.createdAt,
          note.updatedAt,
          note.trashedAt,
          note.rev,
        );
        came = 'added';
      } else if (note.updatedAt >= old.updatedAt) {
        const changed = note.doc !== old.doc || note.title !== old.title || note.page !== old.page;
        if (note.updatedAt > old.updatedAt && changed) {
          this.keepVersion(note.id, old.updatedAt, old.title, old.doc, 'before mending');
          this.run(
            'UPDATE notes SET title = ?, doc = ?, page = ?, updatedAt = ?, rev = ? WHERE id = ?',
            note.title,
            note.doc,
            note.page,
            note.updatedAt,
            Math.max(note.rev, old.rev) + 1,
            note.id,
          );
          came = 'newer';
        }
        // Moving, pinning and trashing leave no time of their own; the damaged file is the later one.
        this.run(
          'UPDATE notes SET notebookId = ?, pinnedAt = ?, trashedAt = ? WHERE id = ?',
          home,
          note.pinnedAt,
          note.trashedAt,
          note.id,
        );
      }
      for (const tag of tags) {
        this.run('INSERT OR IGNORE INTO tags (path) VALUES (?)', tag);
        this.run('INSERT OR IGNORE INTO note_tags (noteId, tag) VALUES (?, ?)', note.id, tag);
      }
      this.reindex(note.id);
      return came;
    });
  }

  // ---- versions ------------------------------------------------------------------------------

  protected keepVersion(noteId: string, at: number, title: string, doc: string, why: string): void {
    this.run('INSERT OR IGNORE INTO versions VALUES (?, ?, ?, ?, ?)', noteId, at, title, deflateRawSync(doc), why);
  }
  versions(noteId: string): { at: number; title: string; why: string }[] {
    return this.all('SELECT at, title, why FROM versions WHERE noteId = ? ORDER BY at DESC', noteId);
  }
  readVersion(noteId: string, at: number): NoteDoc {
    const v = this.one<{ doc: Uint8Array }>('SELECT doc FROM versions WHERE noteId = ? AND at = ?', noteId, at);
    if (!v) throw new Error('That version is not there');
    return JSON.parse(inflateRawSync(v.doc).toString()) as NoteDoc;
  }
  /** Puts an old text and its title back. What was there a moment ago becomes a version too, so this
      can be undone. */
  restoreVersion(noteId: string, at: number): SaveResult {
    return this.tx(() => {
      const now = this.readNote(noteId);
      const doc = this.readVersion(noteId, at);
      const { title } = this.one<{ title: string }>(
        'SELECT title FROM versions WHERE noteId = ? AND at = ?',
        noteId,
        at,
      ) as { title: string };
      this.keepVersion(noteId, now.updatedAt, now.title, JSON.stringify(now.doc), 'before going back');
      return this.saveNote(noteId, { doc, title }, now.rev);
    });
  }

  // ---- files ---------------------------------------------------------------------------------

  /** Keeps a picture, recording or document. The same bytes are kept once. */
  addFile(bytes: Uint8Array, info: NewFile): FileInfo {
    const id = createHash('sha256').update(bytes).digest('hex').slice(0, 32);
    const target = this.filePath(id, info.mime);
    // One of another size is a file that was cut off: it is put right.
    if (!existsSync(target) || statSync(target).size !== bytes.length) writeWhole(target, bytes);
    // The row, its words and what the search learns of them: all of it, or nothing.
    this.tx(() => {
      this.run(
        'INSERT OR IGNORE INTO files (id, kind, name, mime, size, width, height, seconds, data, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        id,
        info.kind,
        info.name ?? '',
        info.mime,
        bytes.length,
        info.width ?? null,
        info.height ?? null,
        info.seconds ?? null,
        info.data ? JSON.stringify(info.data) : null,
        this.now(),
      );
      if (info.words) {
        // Words the old Aven had read count as read, and are never read over. Words typed here stay.
        const came = this.run(
          "UPDATE files SET words = ?, readAt = coalesce(readAt, ?) WHERE id = ? AND words = '' AND fixedAt IS NULL",
          info.words,
          this.now(),
          id,
        );
        if (came.changes) this.reword(id);
      }
    });
    return this.one<Row>(
      'SELECT id, kind, name, mime, size, width, height FROM files WHERE id = ?',
      id,
    ) as unknown as FileInfo;
  }
  filePath(id: string, mime: string): string {
    return path.join(this.files, id.slice(0, 2), `${id}.${EXT[mime] ?? 'bin'}`);
  }
  fileOf(id: string): { path: string; mime: string } | null {
    const f = /^[0-9a-f]{32}$/.test(id)
      ? this.one<{ mime: string }>('SELECT mime FROM files WHERE id = ?', id)
      : undefined;
    return f ? { path: this.filePath(id, f.mime), mime: f.mime } : null;
  }

  fileSize(id: string): number | null {
    return this.one<{ size: number }>('SELECT size FROM files WHERE id = ?', id)?.size ?? null;
  }

  // ---- safety copies -------------------------------------------------------------------------

  hasBackupToday(): boolean {
    return existsSync(path.join(this.backups, copyName(this.now())));
  }
  backupNow(): Promise<string> {
    return makeCopy(this.db, this.backups, this.now());
  }
  size(): number {
    return statSync(path.join(this.folder, 'library.db')).size;
  }
}
