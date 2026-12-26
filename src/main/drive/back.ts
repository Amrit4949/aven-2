/* Brings notes back from an opened copy. In small steps, each whole by itself, so that it can be stopped or cut off
   after any of them and goes on where it was: what is here already is passed over (`library/back.ts`). Before the first
   thing is written the safety copy is made and checked. What cannot be read now is counted, and comes the next time. */

import { randomUUID } from 'node:crypto';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { BackAsk, BackRow, BroughtBack } from '../../shared/back';
import type { Row } from '../library/base';
import { BACK_RUN } from '../library/back';
import type { BackNote, BackPlaces, Library } from '../library/library';
import { CopyNotWhole } from '../library/safety';
import { why } from '../library/trouble';
import type { Disk } from './disk';
import { idName, jsonOf, readExact, rowsIn } from './exact';
import type { Opened } from './look';
import { OWN } from './names';

export interface BackOptions extends BackAsk {
  disk: Disk;
  /** Asked between any two steps. */
  stop: () => boolean;
  tell: (done: number, total: number) => void;
  /** Room for the window between two steps. */
  rest?: () => Promise<void>;
}

class Stopped extends Error {}
/** A file of the copy that cannot be read now. */
const UNREAD = Symbol('unread');
/** So many small rows go into the library in one step. */
const SOME = 40;

const breathe = () =>
  new Promise<void>((done) => {
    setImmediate(done);
  });
/** No room, or the library is held: nothing further can work now. Any other fault belongs to one thing, and must not
    keep the others from coming. */
const onlyThisOne = (e: unknown): void => {
  if (e instanceof Stopped || e instanceof CopyNotWhole || why(e) !== 'other') throw e;
};

export class BringBack {
  private readonly began = Date.now();
  private readonly report: BroughtBack;
  private readonly look: BackRow[] = [];
  private readonly tried = new Map<string, boolean>();
  private readonly seen = new Set<string>();
  private homes = new Map<string, string>();
  /** The library was new when this began, so all comes just as it was. */
  private exact = false;
  private copied = false;
  private done = 0;
  private steps = 0;
  private total: number;
  private db: DatabaseSync | null = null;

  constructor(
    private readonly library: Library,
    private readonly from: Opened,
    private readonly on: BackOptions,
  ) {
    const used = from.db !== null && on.history;
    this.total = from.notes.length + from.files.size + 1;
    this.report = {
      at: this.began,
      seconds: 0,
      stopped: false,
      there: { notes: from.notes.length, files: from.files.size },
      notes: { added: 0, newer: 0, older: 0, same: 0, checked: 0, unread: 0, damaged: 0 },
      files: { added: 0, missing: 0, unread: 0, damaged: 0 },
      notebooks: 0,
      spaces: 0,
      tasks: 0,
      pads: 0,
      versions: 0,
      records: 0,
      history: used ? 'offered' : from.history === 'offered' ? 'left' : from.history,
      places: 'read',
      look: this.look,
    };
  }

  /** Null: the list of notebooks and settings cannot be read now, and without it a new library would not be what it
      was. Nothing was written. */
  async run(): Promise<BroughtBack | null> {
    const { report, library, from } = this;
    const used = report.history === 'offered';
    let full = false;
    try {
      if (used) {
        this.db = new DatabaseSync(from.db!, { readOnly: true });
        const rows = this.db.prepare('SELECT (SELECT count(*) FROM versions) + (SELECT count(*) FROM legacy) AS n');
        this.total += Number((rows.get() as { n: number }).n);
      }
      library.longJournal(true);
      const places = await this.places();
      if (places === undefined) return null;
      for (const name of from.notes) await this.step(() => this.note(name));
      if (places) report.tasks = await this.put(() => library.backTasks(places.tasks));
      await this.loose();
      if (this.db) await this.older(this.db);
      if (places && !this.exact) report.pads = await this.put(() => library.backTyped(places.settings));
      // Older texts that could not be fetched now can still come the next time.
      if (from.history !== 'unread' && library.setting(BACK_RUN)) library.saveSetting(BACK_RUN, null);
    } catch (e) {
      if (!(e instanceof Stopped)) {
        full = why(e) === 'full';
        throw e;
      }
      report.stopped = true;
    } finally {
      this.db?.close();
      library.longJournal(false);
      // The room that the journal took is needed for the next words typed.
      if (full) library.journalIn();
    }
    this.on.tell(this.total, this.total);
    report.seconds = Math.round((Date.now() - this.began) / 1000);
    await library.onDisk();
    // Waited for until it lies on the disk, and all that was written before it does too.
    library.saveSetting('broughtBack', report);
    return report;
  }

  // ---- one step ----------------------------------------------------------------------------------

  private async step(work: () => Promise<void>, much = 1): Promise<void> {
    if (this.on.stop()) throw new Stopped();
    await (this.on.rest ?? breathe)();
    await work();
    this.done += much;
    this.on.tell(this.done, this.total);
  }
  /** Before the first thing is written, and only if there is something to write. */
  private async copyFirst(): Promise<void> {
    if (this.copied) return;
    await this.library.copyBefore('bringing-back');
    this.copied = true;
  }
  private async put<T>(work: () => T): Promise<T> {
    if (!this.copied) {
      const { wrote, out } = this.library.tryOut(work);
      if (!wrote) return out;
      await this.copyFirst();
    }
    const out = this.library.oneStep(work);
    // Now and then all of it is put on the disk beside the app. Else a note that is typed in meanwhile would wait, when
    // it is saved, for all that came since.
    this.steps += 1;
    if (this.steps % 10 === 0) await this.library.onDisk();
    return out;
  }
  private at(...parts: string[]): string {
    return path.join(this.from.root, OWN, ...parts);
  }
  /** The words of a file; null if it is not there. */
  private async text(...parts: string[]): Promise<string | null | typeof UNREAD> {
    try {
      return await this.on.disk.text(this.at(...parts));
    } catch {
      return UNREAD;
    }
  }

  // ---- what stands beside the notes --------------------------------------------------------------

  /** Null: there is no list that can be read. Undefined: not now, and it is needed first. */
  private async places(): Promise<BackPlaces | null | undefined> {
    const { library, report, from } = this;
    const text = await this.text('places.json');
    let places = text === UNREAD ? null : placesIn(jsonOf(text));
    if (!places) {
      report.places = text === UNREAD ? 'unread' : 'damaged';
      if (this.db && library.isNew()) places = placesOf(this.db);
      else if (text === UNREAD && library.isNew()) return undefined;
      if (!places) return null;
    }
    const all = places;
    const run = from.history === 'unread' || this.db ? { libraryId: from.about.libraryId } : null;
    const made = await this.put((): { homes?: Map<string, string>; notebooks: number; spaces: number } => {
      // Asked in the same step: something may have been typed while the safety copy was made.
      this.exact = library.isNew();
      return this.exact ? library.backAll(all, run) : library.backPlaces(all);
    });
    this.homes = made.homes ?? this.homes;
    report.notebooks = made.notebooks;
    report.spaces = made.spaces;
    return places;
  }

  /** Files that stand in no note there. */
  private async loose(): Promise<void> {
    const text = await this.text('files.json');
    if (text === UNREAD) this.report.files.unread += 1;
    else for (const row of rowsIn(jsonOf(text)?.files)) await this.step(async () => void (await this.file(row)), 0);
  }

  // ---- one note ----------------------------------------------------------------------------------

  private async note(name: string): Promise<void> {
    const text = await this.text('notes', name);
    if (text === UNREAD) {
      this.report.notes.unread += 1;
      return;
    }
    const exact = readExact(text);
    // One under the name of another is not the note it says it is.
    if (!exact || `${idName(exact.note.id)}.json` !== name) {
      this.report.notes.damaged += 1;
      return;
    }
    await this.take(exact, exact.files, true);
  }

  private async take(from: BackNote, files: Row[], known: boolean): Promise<void> {
    const { library, report } = this;
    const { id } = from.note;
    let missing = 0;
    for (const row of files) if (!(await this.file(row))) missing += 1;
    try {
      const { how, trashed } = await this.put(() => library.backNote(from, this.homes, this.exact));
      if (known) this.seen.add(id);
      // The copy of the library holds each note once more, as it was that day: only what it adds is told.
      if (known || how === 'added' || how === 'newer') report.notes[how] += 1;
      if ((how === 'added' || how === 'newer') && library.holds(from.note)) report.notes.checked += 1;
      if (known && !this.exact && (how === 'newer' || how === 'older'))
        this.look.push({ noteId: id, why: how === 'newer' && trashed ? 'trashed' : how });
      if (missing && (known || how === 'added')) this.look.push({ noteId: id, why: 'missing', n: missing });
    } catch (e) {
      onlyThisOne(e);
      report.notes.damaged += 1;
    }
  }

  // ---- pictures and files ------------------------------------------------------------------------

  /** Fetches one file, if it is not here. False: it is not here afterwards either. */
  private async file(row: Row): Promise<boolean> {
    const id = String(row.id);
    const before = this.tried.get(id);
    if (before !== undefined) return before;
    let here = false;
    try {
      here = /^[0-9a-f]{32}$/.test(id) && typeof row.mime === 'string' && (await this.bytes(id, row.mime));
      if (here) await this.put(() => this.library.backFile(row));
      here &&= this.library.fileOf(id) !== null;
    } catch (e) {
      onlyThisOne(e);
      this.report.files.damaged += 1;
    }
    this.tried.set(id, here);
    if (this.from.files.has(id)) {
      this.done += 1;
      this.on.tell(this.done, this.total);
    }
    return here;
  }
  /** The bytes, whole and at their place. */
  private async bytes(id: string, mime: string): Promise<boolean> {
    const { library, report } = this;
    const target = library.fileOf(id)?.path ?? library.filePath(id, mime);
    const there = await stat(target).catch(() => null);
    if (there?.isFile() && there.size === (library.fileSize(id) ?? -1)) return true;
    const name = this.from.files.get(id);
    if (!name) {
      if (there?.isFile() && (await this.on.disk.hash(target)) === id) return true;
      report.files.missing += 1;
      return false;
    }
    await this.copyFirst();
    if (this.on.stop()) throw new Stopped();
    const parts = path.join(library.files, 'parts');
    const part = path.join(parts, `${randomUUID()}.part`);
    try {
      await mkdir(parts, { recursive: true });
      await mkdir(path.dirname(target), { recursive: true });
      const hash = await this.on.disk.write(part, { from: this.at('files', name) });
      if (hash !== id) {
        report.files.damaged += 1;
        return false;
      }
      await rename(part, target);
      report.files.added += 1;
      return true;
    } catch (e) {
      if (why(e) === 'full') throw e;
      report.files.unread += 1;
      return false;
    } finally {
      // Not one that a hanging read still writes to: that goes at the next start.
      await rm(part, { force: true }).catch(() => undefined);
    }
  }

  // ---- the copy of the whole library -------------------------------------------------------------

  /** Notes that the folder does not hold as files, older texts and old records. */
  private async older(db: DatabaseSync): Promise<void> {
    const { library, report } = this;
    const all = (sql: string, ...values: string[]) => db.prepare(sql).all(...values) as Row[];
    for (const { id } of all('SELECT id FROM notes ORDER BY id'))
      await this.step(async () => {
        const [note] = all('SELECT * FROM notes WHERE id = ?', String(id));
        const [book] = all('SELECT name FROM notebooks WHERE id = ?', String(note!.notebookId));
        await this.take(
          {
            note: note as unknown as BackNote['note'],
            notebook: typeof book?.name === 'string' ? book.name : null,
            tags: all('SELECT tag FROM note_tags WHERE noteId = ?', String(id)).map((t) => String(t.tag)),
            comments: all('SELECT * FROM comments WHERE noteId = ? ORDER BY createdAt, rowid', String(id)),
          },
          all('SELECT f.* FROM files f JOIN note_files u ON u.fileId = f.id WHERE u.noteId = ?', String(id)),
          false,
        );
      }, 0);
    for (const row of all('SELECT * FROM files ORDER BY id')) await this.step(async () => void (await this.file(row)), 0); // prettier-ignore
    for (const table of ['versions', 'legacy'] as const) {
      let rows: Row[] = [];
      const write = () =>
        this.step(async () => {
          const some = rows;
          rows = [];
          const added = await this.put(() => library.backRows(table, some));
          report[table === 'versions' ? 'versions' : 'records'] += added;
        }, rows.length);
      for (const row of db.prepare(`SELECT * FROM ${table}`).iterate()) {
        rows.push(row as Row);
        if (rows.length >= SOME) await write();
      }
      if (rows.length) await write();
    }
    report.history = 'taken';
  }
}

function placesIn(all: Record<string, unknown> | null): BackPlaces | null {
  if (!all || !Array.isArray(all.notebooks) || typeof all.settings !== 'object' || all.settings === null) return null;
  return {
    spaces: rowsIn(all.spaces),
    notebooks: rowsIn(all.notebooks),
    tags: rowsIn(all.tags),
    searches: rowsIn(all.searches),
    tasks: rowsIn(all.tasks),
    settings: all.settings as Record<string, unknown>,
  };
}
function placesOf(db: DatabaseSync): BackPlaces {
  const all = (table: string) => db.prepare(`SELECT * FROM ${table}`).all() as Row[];
  return {
    spaces: all('spaces'),
    notebooks: all('notebooks'),
    tags: all('tags'),
    searches: all('searches'),
    tasks: all('tasks'),
    settings: Object.fromEntries(all('settings').map((r) => [String(r.key), JSON.parse(String(r.value)) as unknown])),
  };
}
