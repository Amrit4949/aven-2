/* Looks after the library: opens it and checks it, knows its safety copies, mends it, and lets one
   look into a copy. Everything the second door can ask about the library is answered here. */

import {
  closeSync,
  copyFileSync,
  existsSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Copy, LibraryState, Recovered, Why } from '../../shared/api';
import { readFacts } from '../../shared/doc/read';
import { Library, type Note, type NoteHead } from '../library/library';
import { INBOX, type Row } from '../library/base';
import { mend } from '../library/recover';
import { CopyNotWhole, copyIsSound, dayOf, openCopy } from '../library/safety';
import { MIGRATIONS, NewerLibrary } from '../library/schema';
import { why } from '../library/trouble';
import { Troubles } from '../about/troubles';
import { dropPart, writeWhole } from '../library/whole';
import { Rescue } from './rescue';

/** A day's copy is named after its day, the others after the moment they were made. */
const COPY =
  /^(?:library-(\d{4}-\d\d-\d\d)|before-(?:update-\d+|bringing-in|bringing-back|pen-marks)-(\d+)|kept-(\d+))\.db$/;
/** Written while a mending is under way, so that one that was cut off is finished at the next start. */
interface Mending {
  damaged: string;
  day: string | null;
  /** The safety copy that was put in the library's place. */
  copy: string | null;
}

export class Keeper {
  readonly folder: string;
  readonly rescue: Rescue;
  readonly troubles: Troubles;
  private readonly lookFolder: string;
  private readonly mendFolder: string;
  private library: Library | null = null;
  private broken: Why | 'newer' = 'other';
  private back = 0;
  private waiting = 0;
  private mended: Recovered | undefined;
  private suspect = false;
  private looking: { name: string; library: Library } | null = null;

  constructor(
    userData: string,
    private now: () => number = Date.now,
  ) {
    this.folder = path.join(userData, 'Library');
    this.lookFolder = path.join(userData, 'Look');
    this.mendFolder = path.join(userData, 'Mend');
    this.rescue = new Rescue(this.folder, now);
    this.troubles = new Troubles(path.join(userData, 'troubles.json'), now);
    try {
      this.closeLook(); // one left behind by a stop in the middle
    } catch {
      // Held or not removable: no reason not to start. It is removed before anything is looked into.
    }
  }

  /** The open library, if it is open. */
  get current(): Library | null {
    return this.library;
  }
  use(): Library {
    if (!this.library) throw new Error(`[${this.broken === 'newer' ? 'other' : this.broken}] The library is not open`);
    return this.library;
  }

  /** Opens the library if it is not open yet, and says how it stands. */
  state(): LibraryState {
    if (!this.library) this.open();
    if (!this.library) return { ok: false, why: this.broken, copies: this.broken === 'damaged' ? this.offered() : [] };
    const state = { ok: true as const, back: this.back, waiting: this.waiting, mended: this.mended };
    this.back = 0; // said once
    this.mended = undefined;
    return state;
  }

  private get db(): string {
    return path.join(this.folder, 'library.db');
  }
  private mark(name: 'open' | 'recovering'): string {
    return path.join(this.folder, name);
  }

  private open(): void {
    let library: Library | null = null;
    try {
      // A library that is gone, or emptied, must never be answered with a new, empty one.
      if ((!existsSync(this.db) || !statSync(this.db).size) && this.hadNotes()) {
        this.broken = 'damaged';
        return;
      }
      mkdirSync(this.folder, { recursive: true });
      const cut = existsSync(this.mark('open')); // Aven did not close cleanly the last time
      writeFileSync(this.mark('open'), '');
      library = new Library(this.folder, { now: this.now });
      if (cut && !library.sound()) {
        library.close();
        this.broken = 'damaged';
        return;
      }
      // No note's row is ever removed. So none at all, where a safety copy has notes, means the
      // library was lost, for one with the file that held the newest writing (-wal).
      if (!library.db.prepare('SELECT 1 FROM notes').get() && this.copies().some((c) => c.notes)) {
        library.close();
        this.broken = 'damaged';
        return;
      }
      this.finishMending(library);
      this.library = library;
      ({ back: this.back, waiting: this.waiting } = this.rescue.bringBack(library));
    } catch (e) {
      library?.close();
      this.library = null;
      this.broken = e instanceof NewerLibrary ? 'newer' : why(e);
      // Some damage gives an error that does not say so. A look at the file settles it.
      if ((this.broken === 'other' || this.broken === 'missing') && this.unsound()) this.broken = 'damaged';
      // The file is there and may not be opened: that is not "cannot be reached".
      if (this.broken === 'missing' && existsSync(this.db)) this.broken = 'locked';
    }
  }

  private unsound(): boolean {
    if (!existsSync(this.db)) return false;
    let db: DatabaseSync | undefined;
    try {
      db = new DatabaseSync(this.db, { readOnly: true });
      return (db.prepare('PRAGMA quick_check(1)').get() as { quick_check: string }).quick_check !== 'ok';
    } catch (e) {
      return why(e) === 'damaged';
    } finally {
      db?.close();
    }
  }

  private hadNotes(): boolean {
    const names = existsSync(this.folder) ? readdirSync(this.folder) : [];
    return names.some((n) => n === 'library.db-wal' || n.startsWith('damaged-')) || this.copyNames().length > 0;
  }

  private finishMending(library: Library): void {
    const mark = this.pending();
    if (!mark) return;
    // The copy that was put in place first, then the others from the newest on.
    const names = this.copyNames().sort(
      (a, b) => Number(b === mark.copy) - Number(a === mark.copy) || b.localeCompare(a),
    );
    const borrow = { copies: names.map((n) => this.copyPath(n)), folder: this.mendFolder };
    // All of it lies on the disk before the mark goes: cut off, the mending starts anew at the next start.
    library.waitOnce(() => {
      this.mended = mend(library, path.join(this.folder, mark.damaged), mark.day, borrow);
      library.mendedWithCopy();
    });
    unlinkSync(this.mark('recovering'));
  }
  /** The mending that was begun and not finished. */
  private pending(): Mending | null {
    try {
      return JSON.parse(readFileSync(this.mark('recovering'), 'utf8')) as Mending;
    } catch {
      return null;
    }
  }

  /** Every error that leaves by a door passes here. */
  failed(error: unknown): void {
    this.troubles.add(why(error));
    if (why(error) === 'damaged' || error instanceof CopyNotWhole) this.suspect = true;
  }

  /** The library first: nothing that goes wrong beside it may keep it open. */
  close(): void {
    const library = this.library;
    this.library = null;
    library?.close();
    try {
      // After an error that spoke of damage, the mark stays: the next start looks the file through.
      if (library && !this.suspect) rmSync(this.mark('open'), { force: true });
      this.closeLook();
    } catch {
      // Left lying, a mark costs one look through the file, and the look folder goes at the next start.
    }
  }

  // ---- safety copies -------------------------------------------------------------------------

  private copyNames(): string[] {
    const folder = path.join(this.folder, 'backups');
    return existsSync(folder) ? readdirSync(folder).filter((n) => COPY.test(n)) : [];
  }
  private copyPath(name: string): string {
    // Only a name that is in the folder: what the window sends is never used as a path by itself.
    if (!this.copyNames().includes(name)) throw new Error('That copy is not there');
    return path.join(this.folder, 'backups', name);
  }
  private info(name: string): Copy {
    const file = this.copyPath(name);
    const at = statSync(file);
    let notes: number | null = null;
    try {
      const db = openCopy(file);
      try {
        const version = (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
        if (version && version <= MIGRATIONS.length)
          notes = (db.prepare('SELECT count(*) AS n FROM notes').get() as { n: number }).n;
      } finally {
        db.close();
      }
    } catch {
      /* it stays null: the list says that this copy cannot be opened */
    }
    const [, day, before, kept] = COPY.exec(name) ?? [];
    return { name, day: day ?? dayOf(Number(before ?? kept)), bytes: at.size, notes };
  }
  /** Newest first. */
  copies(): Copy[] {
    return this.copyNames()
      .map((n) => this.info(n))
      .sort((a, b) => b.day.localeCompare(a.day) || b.name.localeCompare(a.name));
  }
  /** The copies to mend from: each has notes, and the first of them has been checked through. */
  private offered(): Copy[] {
    const all = this.copies().filter((c) => c.notes);
    while (all.length && !copyIsSound(this.copyPath((all[0] as Copy).name))) all.shift();
    return all;
  }

  async copyNow(): Promise<Copy> {
    return this.info(path.basename(await this.use().backupNow()));
  }

  // ---- mending -------------------------------------------------------------------------------

  /** Puts a safety copy ('' for none) in the place of the damaged library, which is kept under a new
      name, and fetches from it what the copy does not have. */
  recover(name: string): Recovered {
    if (this.library || this.broken !== 'damaged') throw new Error('Not allowed');
    const source = name ? this.copyPath(name) : null;
    if (source && !copyIsSound(source)) throw new Error('That copy is damaged too. Choose another one.');
    const day = name ? this.info(name).day : null;
    const part = `${this.db}.part`;
    if (source) {
      try {
        copyFileSync(source, part);
        const fd = openSync(part, 'r+');
        try {
          fsyncSync(fd);
        } finally {
          closeSync(fd);
        }
      } catch (e) {
        dropPart(part);
        throw e;
      }
    }
    // A mending that was cut off before the copy was in place goes on with the same damaged file.
    const begun = !existsSync(this.db) ? this.pending()?.damaged : undefined;
    const damaged = begun ?? `damaged-${this.now()}.db`;
    // Without this mark a mending that is cut off could not find the damaged file again.
    writeWhole(this.mark('recovering'), JSON.stringify({ damaged, day, copy: name || null } satisfies Mending));
    for (const end of ['', '-wal', '-shm'])
      if (existsSync(this.db + end)) renameSync(this.db + end, path.join(this.folder, damaged + end));
    if (source) renameSync(part, this.db);
    // With no copy, a new library is made, and hadNotes must not stop that.
    else {
      const empty = new Library(this.folder, { now: this.now });
      empty.close();
    }
    this.suspect = false;
    this.open();
    const report = this.mended;
    this.mended = undefined;
    if (!report) {
      this.use(); // says why it could not be opened; the next try goes on from where this one stopped
      throw new Error('[other] Mending could not be finished');
    }
    return report;
  }

  // ---- looking into a copy -------------------------------------------------------------------

  /** A copy of the copy is opened, so that looking can never change a safety copy. */
  private look(name: string): Library {
    if (this.looking?.name === name) return this.looking.library;
    const source = this.copyPath(name);
    this.closeLook();
    mkdirSync(this.lookFolder, { recursive: true });
    copyFileSync(source, path.join(this.lookFolder, 'library.db'));
    this.looking = { name, library: new Library(this.lookFolder, { now: this.now }) };
    return this.looking.library;
  }
  closeLook(): void {
    this.looking?.library.close();
    this.looking = null;
    rmSync(this.lookFolder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  }
  copyList(name: string, query: string): NoteHead[] {
    return this.look(name).list({ query }, 'updated', 1000).notes;
  }
  copyRead(name: string, id: string): Note {
    return this.look(name).readNote(id);
  }
  /** Brings one note back: under its own id if that note is gone, else as a new note beside it. */
  copyTake(name: string, id: string): string {
    const live = this.use();
    const copy = this.look(name);
    const note = copy.readNote(id);
    const day = this.info(name).day;
    for (const file of readFacts(note.doc).files) {
      const row = copy.db.prepare('SELECT * FROM files WHERE id = ?').get(file) as Row | undefined;
      if (row) live.adoptRow('files', row);
    }
    const gone = !live.has(id);
    const date = new Date(`${day}T12:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' });
    const title = note.title || note.firstLine.slice(0, 60) || 'Untitled';
    return live.createNote({
      id: gone ? id : undefined,
      notebookId: live.notebooks().some((b) => b.id === note.notebookId) ? note.notebookId : INBOX,
      title: gone ? note.title : `${title} (copy of ${date})`,
      doc: note.doc,
      page: note.page,
      tags: note.tags,
      kind: note.kind,
      source: note.source ?? undefined,
      createdAt: note.createdAt,
      updatedAt: gone ? note.updatedAt : this.now(),
    }).id;
  }
}
