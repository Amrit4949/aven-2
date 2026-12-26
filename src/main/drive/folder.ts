/* The folder of the copy: whose it is, and making it, once, where the person chose. */

import path from 'node:path';
import type { Library } from '../library/library';
import type { Disk } from './disk';
import { OWN, PART, roomIn } from './names';

export const FOLDER = 'Aven Library';
export const ABOUT = `${OWN}/about.json`;
/** The old Aven's folder. Nothing is ever written there. */
const OLD = /^aven notes$/i;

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

/** Whose copy a folder holds. `other`: that of another library, or no copy at all. Throws if that cannot be read. */
export async function whose(disk: Disk, root: string, libraryId: string): Promise<'ours' | 'other' | 'gone'> {
  const there = await disk.facts(root).catch(() => null);
  if (!there?.folder) return 'gone';
  const text = await disk.text(path.join(root, ABOUT));
  try {
    const about = JSON.parse(text ?? 'null') as { app?: unknown; libraryId?: unknown } | null;
    return about?.app === 'Aven' && about.libraryId === libraryId ? 'ours' : 'other';
  } catch {
    return 'other';
  }
}

/** Makes "Aven Library" in a folder that is there, or goes on with the one in it. Only a press of the person comes
    here: the writer never makes this folder. `old`: that is the old Aven's folder. */
export async function makeFolder(
  library: Library,
  disk: Disk,
  parent: string,
  computer: string,
  now = Date.now(),
): Promise<{ how: 'new' | 'ours' | 'other' | 'long' | 'old'; root: string }> {
  const root = path.join(parent, FOLDER);
  if (
    path
      .resolve(parent)
      .split(/[\\/]/)
      .some((name) => OLD.test(name))
  )
    return { how: 'old', root };
  if (!roomIn(root)) return { how: 'long', root };
  const id = library.libraryId();
  const before = library.setting('drive') as { folder?: string } | undefined;
  await disk.mkdir(root);
  const own = path.join(root, OWN);
  const about = path.join(root, ABOUT);
  if (await disk.facts(about)) {
    if ((await whose(disk, root, id)) !== 'ours') return { how: 'other', root };
    // What is known of another folder says nothing about this one.
    if (before?.folder !== root) {
      library.startCopy();
      library.written('own', 'about', ABOUT, (await disk.hash(about)) ?? '');
    }
    return { how: 'ours', root };
  }
  library.startCopy();
  await disk.mkdir(own);
  await disk.drop(about + PART);
  const hash = await disk.write(about + PART, aboutText(id, computer, now));
  await disk.rename(about + PART, about);
  library.written('own', 'about', ABOUT, hash);
  return { how: 'new', root };
}
