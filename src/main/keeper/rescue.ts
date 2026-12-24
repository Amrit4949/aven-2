/* Words that could not be saved when Aven was closed. They are written to a small file of
   their own, and at the next start become a note beside the one they were typed in. A file
   that has done its work is moved into rescue/done, never removed. */

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync } from 'node:fs';
import path from 'node:path';
import type { LibraryCall } from '../../shared/api';
import { readFacts } from '../../shared/doc/read';
import { INBOX } from '../library/base';
import type { Library, Note, NoteChange, SaveResult } from '../library/library';
import { writeWhole } from '../library/whole';

interface Kept {
  noteId: string;
  notebookId: string;
  change: NoteChange;
}
/** The note that a file becomes always has the same id, so it can become a note only once. */
const idFor = (name: string) => createHash('sha256').update(name).digest('hex').slice(0, 32);
const NAME = /^(\d+)-([\w-]{1,64})\.json$/;

export class Rescue {
  private readonly folder: string;
  private readonly done: string;
  /** The file written in this run, by the id of the note. */
  private readonly written = new Map<string, string>();

  constructor(
    library: string,
    private now: () => number = Date.now,
  ) {
    this.folder = path.join(library, 'rescue');
    this.done = path.join(this.folder, 'done');
  }

  keep(noteId: string, notebookId: string, change: NoteChange): void {
    // The id becomes part of a file name, so nothing but an id may pass.
    if (!/^[\w-]{1,64}$/.test(noteId) || typeof notebookId !== 'string') throw new Error('Not allowed');
    const name = `${this.now()}-${noteId}.json`;
    writeWhole(path.join(this.folder, name), JSON.stringify({ noteId, notebookId, change } satisfies Kept));
    // What is not saved only grows, so this file holds all that the ones before it in this run held.
    const before = this.written.get(noteId);
    this.written.set(noteId, name);
    if (before && before !== name) this.putAway(before);
  }

  /** Told after every write: what reached the library after all need not come back. */
  wrote(call: LibraryCall, args: unknown[], result: unknown): void {
    let id: string | undefined;
    if (call === 'saveNote' && (result as SaveResult).ok) id = args[0] as string;
    if (call === 'createNote') id = (args[0] as { id?: string } | undefined)?.id;
    if (call === 'saveSetting') id = args[0] as string;
    if (call === 'saveComment') id = `comment-${(args[1] as { id?: string }).id}`;
    const name = this.written.get(id ?? '');
    if (!id || !name) return;
    this.putAway(name);
    this.written.delete(id);
  }

  /** Makes a note of everything that waits. Answers how many notes came back and how many still wait. */
  bringBack(library: Library): { back: number; waiting: number } {
    let back = 0;
    let waiting = 0;
    // Each file by itself: two of the same note come from two runs, and the later one knows nothing
    // of the words in the earlier one.
    for (const name of existsSync(this.folder) ? readdirSync(this.folder).sort() : []) {
      if (!NAME.test(name)) continue;
      try {
        const kept = JSON.parse(readFileSync(path.join(this.folder, name), 'utf8')) as Kept;
        if (this.noteFrom(library, kept, idFor(name))) back += 1;
        this.putAway(name);
      } catch {
        waiting += 1; // the file stays where it is and is tried again at the next start
      }
    }
    return { back, waiting };
  }

  private noteFrom(library: Library, { noteId, notebookId, change }: Kept, id: string): boolean {
    if (library.has(id)) return false; // brought back at an earlier start, only its file could not be put away
    let now: Note | null = null;
    try {
      now = library.readNote(noteId);
    } catch {
      /* a new note that was never written */
    }
    const there = (k: 'title' | 'doc' | 'page') =>
      change[k] === undefined || JSON.stringify(change[k]) === JSON.stringify(now?.[k]);
    if (now && there('title') && there('doc') && there('page')) return false; // it was saved after all
    const doc = change.doc ?? now?.doc;
    const title = (change.title ?? now?.title) || (doc && readFacts(doc).firstLine.slice(0, 60)) || 'Untitled';
    library.createNote({
      id,
      notebookId: library.notebooks().some((b) => b.id === notebookId) ? notebookId : INBOX,
      title: `${title} (rescued)`,
      doc,
      page: change.page ?? now?.page,
      tags: now?.tags,
    });
    return true;
  }

  /** Its words are in the library, so a file that will not move is no failure: it is met again at the
      next start, and makes no second note then. */
  private putAway(name: string): void {
    try {
      const from = path.join(this.folder, name);
      if (!existsSync(from)) return;
      mkdirSync(this.done, { recursive: true });
      renameSync(from, path.join(this.done, name));
    } catch {
      /* it stays where it is */
    }
  }
}
