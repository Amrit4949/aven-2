/* The key the old Aven kept, for the one press "Use the key of the old Aven". It lies as plain text in the old
   folder's `Local Storage`. What must stay true:
     - The old folder is only ever read: `Local Storage` is copied, and only the copy is opened.
     - The copy holds the key too: it is removed before this answers. What Windows still holds goes at the next
       start, with the rest of `OldWork`.
     - What is read goes to the caller and nowhere else: not to the window, a log, an error or `legacy`. */

import type { BrowserWindow } from 'electron';
import { statSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { copyFolder, drop, fingerprint, firstLook, held, openAtOldAddress } from './profile';
import { CannotRead } from './types';

const STORAGE = 'Local Storage';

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

/** Runs inside the hidden page. */
function readStored(): Promise<string | null> {
  return Promise.resolve(localStorage.getItem('aven_gemini_config'));
}

const there = (file: string) => {
  try {
    statSync(file);
    return true;
  } catch {
    return false;
  }
};

/** Null: the old Aven kept no key here. Throws `CannotRead` as the reader of its notes does. */
export async function readOldKey(folder: string, work: string): Promise<OldKey | null> {
  if (!there(folder)) throw new CannotRead('none');
  const from = path.join(folder, STORAGE);
  if (!there(from)) return null;
  for (const lock of ['lockfile', path.join(STORAGE, 'leveldb', 'LOCK')])
    if (await held(path.join(folder, lock))) throw new CannotRead('open');
  let win: BrowserWindow | null = null;
  try {
    const before = await firstLook(() => fingerprint(folder));
    const copy = path.join(work, 'copy');
    await firstLook(() => copyFolder(from, path.join(copy, STORAGE)));
    if ((await firstLook(() => fingerprint(folder))) !== before) throw new CannotRead('open');
    const { own, run } = await openAtOldAddress(copy, (made) => {
      win = made;
    });
    const found = readOldConfig(await run(readStored));
    await own.clearStorageData().catch(() => undefined);
    return found;
  } finally {
    (win as BrowserWindow | null)?.destroy();
    await removeNow(work);
  }
}

/** Removes the copy and waits for that: it holds the key. Windows holds its files for a moment after the page has
    gone; what still cannot be removed after some seconds is gone on with, and swept at the next start. */
async function removeNow(work: string): Promise<void> {
  for (let i = 0; i < 20; i += 1) {
    try {
      await rm(work, { recursive: true, force: true });
      return;
    } catch {
      await pause(250);
    }
  }
  void drop(work);
}
