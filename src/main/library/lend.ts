/* Damage that takes the file's list of tables makes every note unreadable, though the notes are there.
   A list from elsewhere can be lent to a duplicate of the damaged file: from a safety copy, or from a new
   library, for every library begins with the same tables on the same pages. Three things must be right:
     - the version. A copy made before an update has an older list, and columns that came later would be
       lost without a word. The list is brought to the version of the damaged file first.
     - the pages it points to. A copy that was made in one piece (`before-update-…`) has its tables
       elsewhere. Read by such a list, one table's rows come out as another's. So each list is held
       against the damaged file, and one that does not fit is not lent.
     - where it is put. Not over pages of the damaged file, which may hold notes: behind the last one. */

import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openCopy } from './safety';
import { migrate, MIGRATIONS } from './schema';

const pageSize = (file: Buffer): number => (file.readUInt16BE(16) === 1 ? 65536 : file.readUInt16BE(16));
const u32 = (file: Buffer, at: number): number => file.readUInt32BE(at);
/** Where the head of a page begins. The file's own head stands before that of page 1. */
const headOf = (page: number, size: number): number => (page - 1) * size + (page === 1 ? 100 : 0);

/** Where the page numbers of the further pages stand, on a page that only points to others. */
function pointers(file: Buffer, page: number, size: number): number[] {
  const start = (page - 1) * size;
  const head = headOf(page, size);
  if (file[head] !== 5) return [];
  const cells = Array.from({ length: file.readUInt16BE(head + 3) }, (_, i) => file.readUInt16BE(head + 12 + 2 * i));
  return [...cells.map((c) => start + c), head + 8];
}

/** The pages that hold a database's list of its tables. Page 1 is its root. */
export function schemaPages(file: Buffer): number[] {
  const size = pageSize(file);
  const pages: number[] = [];
  const walk = (page: number) => {
    if (pages.includes(page) || page * size > file.length) return;
    pages.push(page);
    for (const at of pointers(file, page, size)) walk(u32(file, at));
  };
  walk(1);
  return pages;
}

/** Whether the first bytes of the file are still those of a database of this app. */
function headIsWhole(file: Buffer): boolean {
  if (file.length < 512 || file.toString('latin1', 0, 16) !== 'SQLite format 3\0') return false;
  const size = pageSize(file);
  const version = u32(file, 60);
  return size >= 512 && (size & (size - 1)) === 0 && version >= 1 && version <= MIGRATIONS.length;
}

/** Whether a file can still say what tables it has, the notes among them. */
export function listsItsTables(db: DatabaseSync): boolean {
  try {
    db.prepare('SELECT count(*) FROM sqlite_master').get();
    db.prepare('SELECT id FROM notes LIMIT 0').all();
    return true;
  } catch {
    return false;
  }
}

interface Root {
  name: string;
  page: number;
  /** Kept in the order of its key, without row numbers: an index, or a table made that way. */
  byKey: boolean;
}
function rootsIn(db: DatabaseSync): Root[] {
  const rows = db.prepare('SELECT type, name, rootpage, sql FROM sqlite_master WHERE rootpage > 0').all() as {
    type: string;
    name: string;
    rootpage: number;
    sql: string | null;
  }[];
  return rows.map((r) => ({
    name: r.name,
    page: r.rootpage,
    byKey: r.type === 'index' || /WITHOUT\s+ROWID/i.test(r.sql ?? ''),
  }));
}

/** Whether each table begins where this list says. A page that was wiped says nothing, or by chance
    something wrong, so a few may differ. In a list that does not fit, a third of them do. */
function fits(roots: Root[], file: Buffer, size: number): boolean {
  let wrong = 0;
  let right = 0;
  for (const { page, byKey } of roots) {
    const kind = page * size <= file.length ? file[headOf(page, size)] : 0;
    if (kind === (byKey ? 2 : 5) || kind === (byKey ? 10 : 13)) right += 1;
    else if (kind === 2 || kind === 5 || kind === 10 || kind === 13) wrong += 1;
  }
  return right > 0 && wrong * 10 <= roots.length;
}

/** The first of these libraries whose list fits, with its list brought to `version`, as a file of its own. */
function listFor(file: Buffer, size: number, version: number, copies: string[], folder: string): Buffer | null {
  const target = path.join(folder, 'list.db');
  const fresh = path.join(folder, 'new.db');
  rmSync(fresh, { force: true });
  const made = new DatabaseSync(fresh);
  migrate(made, undefined, 1); // later tables lie where there was room on that day: only the first ones are the same everywhere
  made.close();
  for (const copy of [...copies, fresh]) {
    let roots: Root[];
    try {
      const db = openCopy(copy);
      try {
        roots = rootsIn(db);
      } finally {
        db.close();
      }
    } catch {
      continue; // a copy that is damaged itself
    }
    if (!fits(roots, file, size)) continue;
    copyFileSync(copy, target);
    // The list is a part of the database that SQLite guards, unless it is told not to.
    const db = new DatabaseSync(target, { defensive: false });
    try {
      db.exec('PRAGMA journal_mode = DELETE');
      migrate(db, undefined, version);
      // A table that came with a later version lies elsewhere in the damaged file. Where is not known,
      // so it is left out: better missing, and said, than another table's rows under its name.
      const known = new Map(roots.map((r) => [r.name, r.page]));
      const moved = rootsIn(db).filter((r) => known.get(r.name) !== r.page);
      if (moved.length) {
        db.exec('PRAGMA writable_schema = ON');
        for (const { name } of moved) db.prepare('DELETE FROM sqlite_master WHERE name = ?').run(name);
      }
    } finally {
      db.close();
    }
    const list = readFileSync(target);
    if (pageSize(list) === size) return list;
  }
  return null;
}

/** Makes a duplicate of the damaged file that can say what tables it has, in `folder`, and answers where
    it is, or null if no list fits. `copies`: safety copies to take the list from, the best one first. */
export function lend(damaged: string, copies: string[], folder: string): string | null {
  rmSync(folder, { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  const target = path.join(folder, 'library.db');
  const wal = `${target}-wal`;
  copyFileSync(damaged, target);

  let file = readFileSync(target);
  if (existsSync(`${damaged}-wal`)) {
    copyFileSync(`${damaged}-wal`, wal);
    if (!headIsWhole(file)) {
      // Enough of a first page for SQLite to open the file and look for its -wal.
      const size = 4096;
      if (file.length < size) return null;
      const db = new DatabaseSync(path.join(folder, 'empty.db'));
      db.exec(`PRAGMA page_size = ${size}; PRAGMA journal_mode = WAL; PRAGMA user_version = 1;`);
      db.close();
      const empty = readFileSync(path.join(folder, 'empty.db'));
      empty.writeUInt32BE(Math.floor(file.length / size), 28);
      empty.copy(file, 0, 0, size);
      file.writeUInt32BE(0, 60); // its version is not known
      writeFileSync(target, file);
    }
    // The newest writing goes into the duplicate when the last one who read it lets go of it.
    const db = new DatabaseSync(target);
    try {
      db.prepare('SELECT count(*) FROM sqlite_master').get();
    } catch {
      /* its list is damaged, which is why we are here */
    } finally {
      db.close();
    }
    rmSync(wal, { force: true });
    rmSync(`${target}-shm`, { force: true });
    file = readFileSync(target);
    if (listed(target)) return target; // the first page was in the -wal
  }

  // With its head gone the version is not known. The newest is right for every file this Aven has
  // opened, and reads an older one too: a column that is not there comes out empty.
  const whole = headIsWhole(file);
  const size = whole ? pageSize(file) : 4096;
  const list = listFor(file, size, whole ? u32(file, 60) : MIGRATIONS.length, copies, folder);
  if (!list) return null;

  const last = Math.floor(file.length / size);
  const pages = schemaPages(list);
  const place = new Map(pages.map((page, i) => [page, i ? last + i : 1]));
  for (const page of pages)
    for (const at of pointers(list, page, size)) list.writeUInt32BE(place.get(u32(list, at))!, at);
  const page = (n: number) => list.subarray((n - 1) * size, n * size);
  page(1).copy(file, 0);
  file.writeUInt32BE(last + pages.length - 1, 28);
  file.writeUInt32BE(0, 32); // the list of free pages is the other file's
  file.writeUInt32BE(0, 36);
  writeFileSync(target, Buffer.concat([file.subarray(0, last * size), ...pages.slice(1).map(page)]));
  return listed(target) ? target : null;
}

function listed(file: string): boolean {
  let db: DatabaseSync | undefined;
  try {
    db = new DatabaseSync(file, { readOnly: true });
    return listsItsTables(db);
  } catch {
    return false;
  } finally {
    db?.close();
  }
}
