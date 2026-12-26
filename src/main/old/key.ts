/* The key the old Aven kept, for the one press "Use the key of the old Aven". It lies as plain text in the old
   folder's `Local Storage`. What must stay true:
     - The old folder is only ever read.
     - No copy is made: the files are read into memory and worked out there (`leveldb.ts`). A copy opened in a
       hidden page, as the notes are read, would hold the key in plain words, and Windows does not let such a copy
       be removed until long after.
     - What is read goes to the caller and nowhere else: not to the window, a log, an error or `legacy`. */

import { statSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { newestValue, storageKey, storageWords, type LevelFile } from './leveldb';
import { held } from './profile';
import { CannotRead } from './types';

const STORAGE = path.join('Local Storage', 'leveldb');
/** Far more than the settings of one page can come to. */
const LARGEST = 64 << 20;

export interface OldKey {
  key: string;
  /** The model that was chosen there; '' when none was. */
  model: string;
}

/** The old settings as they are written there. Anything else in them is left alone. */
export function readOldConfig(stored: unknown): OldKey | null {
  if (typeof stored !== 'string') return null;
  try {
    const config = JSON.parse(stored) as { apiKey?: unknown; model?: unknown };
    const key = typeof config.apiKey === 'string' ? config.apiKey.trim() : '';
    const model = typeof config.model === 'string' ? config.model.trim() : '';
    return key ? { key, model } : null;
  } catch {
    return null;
  }
}

const there = (file: string) => {
  try {
    statSync(file);
    return true;
  } catch {
    return false;
  }
};

async function filesOf(folder: string): Promise<LevelFile[]> {
  const names = (await readdir(folder)).filter((name) => /\.(log|ldb|sst)$/i.test(name));
  const files: LevelFile[] = [];
  let size = 0;
  for (const name of names) {
    size += (await stat(path.join(folder, name))).size;
    if (size > LARGEST) throw new CannotRead('unreadable');
    files.push({ name, bytes: await readFile(path.join(folder, name)) });
  }
  return files;
}

/** Null: the old Aven kept no key here. Throws `CannotRead` as the reader of its notes does. */
export async function readOldKey(folder: string): Promise<OldKey | null> {
  if (!there(folder)) throw new CannotRead('none');
  const storage = path.join(folder, STORAGE);
  if (!there(storage)) return null;
  for (const lock of ['lockfile', path.join(STORAGE, 'LOCK')])
    if (await held(path.join(folder, lock))) throw new CannotRead('open');
  let files: LevelFile[];
  try {
    files = await filesOf(storage);
  } catch (e) {
    throw e instanceof CannotRead ? e : new CannotRead('unreadable');
  }
  // The address the old Aven had, and the name it kept its helper's settings under.
  const value = newestValue(files, storageKey('app://aven', 'aven_gemini_config'));
  return value ? readOldConfig(storageWords(value)) : null;
}
