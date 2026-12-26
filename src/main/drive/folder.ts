/* The folder of the copy: whose it is, and making it, once, where the person chose. */

import path from 'node:path';
import type { Refused } from '../../shared/drive';
import type { Library } from '../library/library';
import type { Disk } from './disk';
import { OWN, PART, roomIn } from './names';
import { FOLDER, leadsToOld, NOWHERE, refused, type KeepOut } from './place';

export const ABOUT = `${OWN}/about.json`;

export const README_TEXT = [
  'This folder is a copy of your notes. Aven writes it, and Google Drive for desktop uploads it.',
  '',
  'Each notebook is a folder and each note is a file ending in .md. Any program that shows text can open it,',
  'on a phone or in a browser too. Pictures are in _aven/files.',
  '',
  'Changes you make here are not read by Aven. Write in Aven. If you change a file here and Aven has to write',
  'it again, your file is moved to _aven/trash first. Nothing here is ever deleted by Aven.',
  '',
  'If this computer is lost: install Aven on another one, let Google Drive bring this folder there, and choose',
  '"Bring back from a copy" in the settings of Aven. Please leave the folder _aven as it is. It holds each note',
  'exactly, with all that a text file cannot show.',
  '',
].join('\r\n');

export const aboutText = (libraryId: string, computer: string, at: number): Buffer =>
  Buffer.from(`${JSON.stringify({ app: 'Aven', format: 1, libraryId, computer, writtenAt: new Date(at).toISOString() })}\n`); // prettier-ignore

/** What a folder says of itself. Null: nothing, or nothing that can be understood. */
export interface About {
  libraryId: string;
  computer: string | null;
  writtenAt: string | null;
  /** A number above 1 was written by a later Aven. */
  format: number;
}
export async function aboutOf(disk: Disk, root: string): Promise<About | null> {
  const text = await disk.text(path.join(root, ABOUT));
  const words = (x: unknown) => (typeof x === 'string' && x ? x : null);
  try {
    const about = JSON.parse(text ?? 'null') as Record<string, unknown> | null;
    const libraryId = words(about?.libraryId);
    if (about?.app !== 'Aven' || !libraryId) return null;
    return {
      libraryId,
      computer: words(about.computer),
      writtenAt: words(about.writtenAt),
      format: Number(about.format) || 1,
    };
  } catch {
    return null;
  }
}

/** Whether the word of whose folder it is stands there just as Aven wrote it on this computer, whenever that was. */
export async function isOwnAbout(disk: Disk, root: string, libraryId: string, computer: string): Promise<boolean> {
  const text = await disk.text(path.join(root, ABOUT)).catch(() => null);
  const at = Date.parse((await aboutOf(disk, root))?.writtenAt ?? '');
  return text !== null && !Number.isNaN(at) && text === aboutText(libraryId, computer, at).toString();
}

/** Whose copy a folder holds. `other`: that of another library, or no copy at all. Throws if that cannot be read. */
export async function whose(disk: Disk, root: string, libraryId: string): Promise<'ours' | 'other' | 'gone'> {
  const there = await disk.facts(root).catch(() => null);
  if (!there?.folder) return 'gone';
  return (await aboutOf(disk, root))?.libraryId === libraryId ? 'ours' : 'other';
}

export interface Making {
  computer: string;
  now?: number;
  keepOut?: KeepOut;
  /** Another computer wrote this copy last, and the person knows. */
  sure?: boolean;
  /** Done in the same transaction in which the library learns of its folder. */
  taken?: (root: string) => void;
}
export interface Made {
  how: 'new' | 'ours' | 'other' | 'moved' | 'long' | Refused;
  root: string;
  about: About | null;
}

/** Makes "Aven Library" in a folder that is there, or goes on with the one in it. Only a press of the person comes
    here: the writer never makes this folder. Until all of it is certain, nothing is written anywhere. */
export async function makeFolder(library: Library, disk: Disk, parent: string, on: Making): Promise<Made> {
  const root = path.join(parent, FOLDER);
  const no = await refused(disk, parent, on.keepOut ?? NOWHERE);
  if (no) return { how: no, root, about: null };
  if (!roomIn(root)) return { how: 'long', root, about: null };
  const id = library.libraryId();
  const known = (library.setting('drive') as { folder?: string } | null | undefined)?.folder === root;
  const file = path.join(root, ABOUT);
  if (await disk.facts(file)) {
    const about = await aboutOf(disk, root);
    if (about?.libraryId !== id) return { how: 'other', root, about };
    // Two computers that write into one folder would each take the other's files for changed by a stranger.
    if (!on.sure && about.computer && about.computer !== on.computer) return { how: 'moved', root, about };
    const hash = (await disk.hash(file)) ?? '';
    library.tx(() => {
      // What is known of another folder says nothing about this one.
      if (!known) {
        library.startCopy(true);
        library.written('own', 'about', ABOUT, hash);
      }
      on.taken?.(root);
    });
    return { how: 'ours', root, about };
  }
  // Notes with no word of whose they are: they are not written over.
  if ((await disk.list(path.join(root, OWN, 'notes'))).length) return { how: 'other', root, about: null };
  // A folder of this name is there already: it may be the old Aven's under a new name, or a link that leads there.
  if ((await disk.facts(root)) && (await leadsToOld(disk, root))) return { how: 'old', root, about: null };
  await disk.mkdir(root);
  await disk.mkdir(path.join(root, OWN));
  await disk.drop(file + PART);
  const hash = await disk.write(file + PART, aboutText(id, on.computer, on.now ?? Date.now()));
  await disk.rename(file + PART, file);
  library.tx(() => {
    library.startCopy();
    library.written('own', 'about', ABOUT, hash);
    on.taken?.(root);
  });
  return { how: 'new', root, about: null };
}
