/* Where the copy may lie, and where Google Drive is on this computer. Here is only looked: nothing is made, written or
   moved. The folder "Aven Notes" belongs to the old Aven, which still writes to it: a folder made inside it would
   change it, so that folder is known by its name and by what it holds. */

import path from 'node:path';
import type { Refused } from '../../shared/drive';
import type { Disk } from './disk';
import { nameKey, OWN } from './names';

export const FOLDER = 'Aven Library';

/** Folders of this computer that are no place for a copy: Aven's own, and those of the old Aven's library. */
export interface KeepOut {
  own: string[];
  data: string[];
}
export const NOWHERE: KeepOut = { own: [], data: [] };

/** Drive calls a second folder of one name "Aven Notes (1)". */
const OLD = /^aven notes( ?\(\d+\))?$/i;
/** One of these beside a folder "notes" is the old Aven's. */
const SIGNS = ['manifest.json', 'sync-manifest.json', 'aven-structure.json'];
/** "Money Bill--1a2b3c4d.md": how the old Aven named its notes. */
const OLD_NOTE = /--[0-9a-z-]{8}\.md$/i;

async function isOld(disk: Disk, folder: string): Promise<boolean> {
  if (OLD.test(path.basename(folder).trim())) return true;
  const notes = path.join(folder, 'notes');
  if (!(await disk.facts(notes))?.folder) return false;
  for (const name of SIGNS) if (await disk.facts(path.join(folder, name))) return true;
  return (await disk.list(notes)).some((e) => !e.folder && OLD_NOTE.test(e.name));
}
async function isCopy(disk: Disk, folder: string): Promise<boolean> {
  const name = nameKey(path.basename(folder));
  if (name === nameKey(FOLDER) || name === OWN) return true;
  return Boolean(await disk.facts(path.join(folder, OWN, 'about.json')));
}

/** The folder and all it lies in, the innermost first. */
function upwards(folder: string): string[] {
  const out = [path.resolve(folder)];
  for (let up = path.dirname(out[0]!); up !== out.at(-1); up = path.dirname(up)) out.push(up);
  return out;
}
const samePath = (a: string, b: string) => nameKey(path.resolve(a)) === nameKey(path.resolve(b));

/** Why "Aven Library" may not be made in this folder; null if it may. Throws if the folder itself cannot be read. */
export async function refused(disk: Disk, folder: string, keepOut: KeepOut): Promise<Refused | null> {
  // Under the name it was chosen by, and under its true one: a link or a drive letter may lead into another folder.
  const real = await disk.real(folder).catch(() => folder);
  for (const [i, dir] of [...new Set([...upwards(folder), ...upwards(real)])].entries()) {
    if (keepOut.data.some((d) => samePath(d, dir))) return 'data';
    if (keepOut.own.some((d) => samePath(d, dir))) return 'own';
    try {
      if (await isOld(disk, dir)) return 'old';
      if (await isCopy(disk, dir)) return 'inside';
    } catch (e) {
      // A folder far above that this person may not look into, as those of Windows itself. Its name was looked at.
      if (i === 0 || !['EPERM', 'EACCES'].includes(String((e as { code?: unknown }).code))) throw e;
    }
  }
  return null;
}

/** Whether a folder that is there is the old Aven's, or lies in it by its true place. */
export async function leadsToOld(disk: Disk, folder: string): Promise<boolean> {
  for (const dir of upwards(await disk.real(folder))) if (await isOld(disk, dir)) return true;
  return false;
}

/** The nearest folder above a refused one where the copy may lie. */
export async function above(disk: Disk, folder: string, keepOut: KeepOut): Promise<string | null> {
  for (const dir of upwards(folder).slice(1))
    if (path.dirname(dir) !== dir && !(await refused(disk, dir, keepOut))) return dir;
  return null;
}

const DRIVES = ['My Drive', 'Google Drive'];

/** Where Google Drive for desktop may show its folder: a letter of its own, or the person's folder. */
export function driveRoots(home: string, windows = process.platform === 'win32'): string[] {
  const letters = windows ? [...'GHIJKLMNOPQRSTUVWXYZDEF'].map((l) => `${l}:\\`) : [];
  return [...letters, home];
}
/** The folder of Google Drive on this computer, if there is one. */
export async function findDrive(disk: Disk, roots: string[]): Promise<string | null> {
  for (const root of roots)
    for (const name of DRIVES) {
      const folder = path.join(root, name);
      if ((await disk.facts(folder).catch(() => null))?.folder) return folder;
    }
  return null;
}

/** Whether what lies in this folder goes to the internet, as far as its place tells. */
export async function inDrive(disk: Disk, folder: string, found: string | null): Promise<boolean> {
  const all = upwards(folder);
  if (all.some((dir) => /^(my drive|google drive)( ?\(.+\))?$/i.test(path.basename(dir)))) return true;
  if (found && all.some((dir) => samePath(dir, found))) return true;
  // The drive of Google has this at its top, in whatever language "My Drive" is written there.
  const top = path.join(all.at(-1)!, '.shortcut-targets-by-id');
  return Boolean(await disk.facts(top).catch(() => null));
}
