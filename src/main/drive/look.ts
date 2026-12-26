/* Looks into a folder that holds a Drive copy, to bring it back. The folder is only read: nothing in it is made, moved
   or written. The copy of the whole library in it is fetched to this computer and looked through there. */

import path from 'node:path';
import { mkdir } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import type { BackLook, HistoryThere } from '../../shared/back';
import { dayOf } from '../../shared/text/days';
import type { Library } from '../library/library';
import { INBOX } from '../library/base';
import { BACK_RUN } from '../library/back';
import { MIGRATIONS, migrate } from '../library/schema';
import { soundBeside } from '../library/safety';
import { why } from '../library/trouble';
import type { Disk } from './disk';
import { jsonOf, rowsIn } from './exact';
import { aboutOf, ABOUT, type About } from './folder';
import { OWN } from './names';
import { FOLDER, NOWHERE, refused } from './place';

/** A copy that was opened. */
export interface Opened {
  root: string;
  about: About;
  /** The files of the exact notes. */
  notes: string[];
  /** Pictures and files, by the id each has in its name. */
  files: Map<string, string>;
  history: HistoryThere;
  /** The copy of the library, on this computer. */
  db: string | null;
}

/** "Aven Library", whether that was chosen, the folder it lies in, or one inside it. */
async function rootOf(disk: Disk, chosen: string): Promise<string | null> {
  if (await disk.facts(path.join(chosen, FOLDER, ABOUT))) return path.join(chosen, FOLDER);
  for (let dir = path.resolve(chosen); ; dir = path.dirname(dir)) {
    if (await disk.facts(path.join(dir, ABOUT))) return dir;
    if (path.dirname(dir) === dir) return null;
  }
}

/** Only a new, empty library takes the whole one, or one that had begun to and did not come to its end. */
export function takesHistory(library: Library, from: string): boolean {
  if (library.isNew()) return true;
  return (library.setting(BACK_RUN) as { libraryId?: unknown } | null | undefined)?.libraryId === from;
}

async function fetchLibrary(
  disk: Disk,
  root: string,
  work: string,
): Promise<{ history: HistoryThere; db?: string; day?: string }> {
  // prettier-ignore
  const from = path.join(root, OWN, 'library-copy.db');
  const db = path.join(work, 'library.db');
  let day: string;
  try {
    const facts = await disk.facts(from);
    if (!facts) return { history: 'none' };
    day = dayOf(facts.mtimeMs);
    await mkdir(work, { recursive: true });
    await disk.write(db, { from });
  } catch (e) {
    if (why(e) === 'full') throw e;
    return { history: 'unread' };
  }
  if (!(await soundBeside(db))) return { history: 'damaged' };
  try {
    const open = new DatabaseSync(db);
    try {
      const { user_version: version } = open.prepare('PRAGMA user_version').get() as { user_version: number };
      if (version > MIGRATIONS.length) return { history: 'later' };
      if (!version) return { history: 'damaged' };
      migrate(open);
    } finally {
      open.close();
    }
  } catch (e) {
    if (why(e) === 'full') throw e;
    return { history: 'damaged' };
  }
  return { history: 'offered', db, day };
}

export async function openCopyOf(
  disk: Disk,
  library: Library,
  chosen: string,
  work: string,
): Promise<{ look: BackLook; opened: Opened | null }> {
  const no = (reason: Extract<BackLook, { ok: false }>['why']) => ({
    look: { ok: false as const, why: reason },
    opened: null,
  });
  try {
    const root = await rootOf(disk, chosen);
    if (!root) return no((await refused(disk, chosen, NOWHERE)) === 'old' ? 'old' : 'none');
    const about = await aboutOf(disk, root);
    if (!about) return no('none');
    if (about.format > 1) return no('later');
    const own = (await disk.list(path.join(root, OWN, 'notes'))).filter((e) => !e.folder && e.name.endsWith('.json'));
    if (!own.length) return no('empty');
    const files = new Map<string, string>();
    for (const e of await disk.list(path.join(root, OWN, 'files'))) {
      const id = /^([0-9a-f]{32})\.[0-9a-z]{1,8}$/.exec(e.name)?.[1];
      if (id && !e.folder) files.set(id, e.name);
    }
    const places = jsonOf(await disk.text(path.join(root, OWN, 'places.json')).catch(() => null));
    const fetched = takesHistory(library, about.libraryId)
      ? await fetchLibrary(disk, root, work)
      : { history: 'used' as const };
    return {
      look: {
        ok: true,
        notes: own.length,
        notebooks: rowsIn(places?.notebooks).filter((b) => b.deletedAt === null && b.id !== INBOX).length,
        files: files.size,
        computer: about.computer,
        writtenAt: about.writtenAt,
        fresh: library.isNew(),
        history: fetched.history,
        day: fetched.day ?? null,
      },
      opened: {
        root,
        about,
        notes: own.map((e) => e.name).sort(),
        files,
        history: fetched.history,
        db: fetched.db ?? null,
      },
    };
  } catch (e) {
    if (why(e) === 'full') throw e; // on this computer: nothing there was written
    return no('unread');
  }
}
