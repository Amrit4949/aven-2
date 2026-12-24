/* Words that could not be saved when Aven was closed. They are written to a small file of
   their own, and at the next start become a note beside the one they were typed in. A file
   that has done its work is moved into rescue/done, never removed. */

import {
  closeSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeSync,
} from 'node:fs';
import path from 'node:path';
import type { LibraryCall } from '../../shared/api';
import { readFacts } from '../../shared/doc/read';
import { INBOX } from '../library/base';
import type { Library, Note, NoteChange, SaveResult } from '../library/library';

interface Kept {
  noteId: string;
  notebookId: string;
  change: NoteChange;
}
const NAME = /^(\d+)-([\w-]{1,64})\.json$/;

export class Rescue {
  private readonly folder: string;
  private readonly done: string;
  /** Written in this run, by the id of the note. */
  private readonly written = new Map<string, string[]>();
  /** Set when words could not even be written aside; the question at closing says so. */
  failed = false;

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
    try {
      mkdirSync(this.folder, { recursive: true });
      const name = `${this.now()}-${noteId}.json`;
      const target = path.join(this.folder, name);
      const fd = openSync(`${target}.part`, 'w');
      try {
        writeSync(fd, JSON.stringify({ noteId, notebookId, change } satisfies Kept));
        fsyncSync(fd);
      } finally {
        closeSync(fd);
      }
      renameSync(`${target}.part`, target);
      this.written.set(noteId, [...(this.written.get(noteId) ?? []), name]);
    } catch (e) {
      this.failed = true;
      throw e;
    }
  }

  /** Told after every write: what reached the library after all need not come back. */
  wrote(call: LibraryCall, args: unknown[], result: unknown): void {
    let id: string | undefined;
    if (call === 'saveNote' && (result as SaveResult).ok) id = args[0] as string;
    if (call === 'createNote') id = (args[0] as { id?: string } | undefined)?.id;
    if (call === 'saveSetting') id = args[0] as string;
    if (!id) return;
    try {
      this.saved(id);
    } catch {
      // The words are saved. A file that could not be put away is looked at again at the next start,
      // where it makes a second note at worst. The save itself must not be called a failure.
    }
  }

  private saved(noteId: string): void {
    for (const name of this.written.get(noteId) ?? []) this.retire(name);
    this.written.delete(noteId);
  }

  /** Makes a note of everything that waits. Answers how many notes came back and how many still wait. */
  bringBack(library: Library): { back: number; waiting: number } {
    const byNote = new Map<string, string[]>();
    for (const name of existsSync(this.folder) ? readdirSync(this.folder).sort() : []) {
      const id = NAME.exec(name)?.[2];
      if (id) byNote.set(id, [...(byNote.get(id) ?? []), name]);
    }
    let back = 0;
    let waiting = 0;
    for (const names of byNote.values()) {
      try {
        // The newest file holds the newest words; the older ones are put away with it.
        const kept = JSON.parse(readFileSync(path.join(this.folder, names.at(-1) as string), 'utf8')) as Kept;
        if (this.noteFrom(library, kept)) back += 1;
        for (const name of names) this.retire(name);
      } catch {
        waiting += 1; // the file stays where it is and is tried again at the next start
      }
    }
    return { back, waiting };
  }

  private noteFrom(library: Library, { noteId, notebookId, change }: Kept): boolean {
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
      notebookId: library.notebooks().some((b) => b.id === notebookId) ? notebookId : INBOX,
      title: `${title} (rescued)`,
      doc,
      page: change.page ?? now?.page,
      tags: now?.tags,
    });
    return true;
  }

  private retire(name: string): void {
    const from = path.join(this.folder, name);
    if (!existsSync(from)) return;
    mkdirSync(this.done, { recursive: true });
    renameSync(from, path.join(this.done, name));
  }
}
