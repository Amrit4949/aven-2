/* Reads everything the old Aven kept on this computer, from a COPY of its folder. What must stay true:
     - The old folder is only ever read. It is copied first, and only the copy is opened.
     - The old app must be closed: its database files change while it runs.
     - LOCK files are not copied. A lock belongs to the program that holds it.
     - IndexedDB belongs to the address it was made at, so the reader's page must be app://aven/.
       The scheme `app` is registered in main.ts, in the one call that counts.
     - Pictures come over one at a time. All at once would hold the whole library in memory twice.
     - `Local Storage` holds the keys of outside services as plain text. Bringing notes in never copies or opens
       it, it is only looked at from outside to see that it did not change. `key.ts` copies it for the one press
       that takes the old key, and removes the copy at once. */

import { BrowserWindow, session } from 'electron';
import { createHash } from 'node:crypto';
import { createReadStream, statSync } from 'node:fs';
import { chmod, copyFile, mkdir, open, readdir, rm, stat, statfs } from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as pause } from 'node:timers/promises';
import { CannotRead, type OldFile, type OldLibrary } from './types';

const NAME = 'app_aven_0.indexeddb';
const DATABASE = path.join('IndexedDB', `${NAME}.leveldb`);
const BLOBS = path.join('IndexedDB', `${NAME}.blob`);

const codeOf = (e: unknown) => (e as NodeJS.ErrnoException).code ?? '';
const DENIED = ['EACCES', 'EPERM'];
/** Only what is surely not there counts as not there. What may not be looked at is there, and is said to be. */
function isThere(file: string): boolean {
  try {
    statSync(file);
    return true;
  } catch (e) {
    return !['ENOENT', 'ENOTDIR'].includes(codeOf(e));
  }
}
/** Whether the old Aven has a folder here. If its library is not in it, that has to be said, not passed over. */
export const hasOldFolder = (folder: string | null): folder is string => folder !== null && isThere(folder);

interface Found {
  file: string;
  size: number;
}
async function filesIn(folder: string): Promise<Found[]> {
  const found: Found[] = [];
  const walk = async (dir: string) => {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const e of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const file = path.join(dir, e.name);
      if (e.isDirectory()) await walk(file);
      else if (e.name !== 'LOCK') found.push({ file, size: (await stat(file)).size });
    }
  };
  for (const part of ['IndexedDB', 'Local Storage'])
    if (isThere(path.join(folder, part))) await walk(path.join(folder, part));
  return found;
}

/** One number for everything in the old folder: names, times and bytes. */
export async function fingerprint(folder: string): Promise<string> {
  const hash = createHash('sha256');
  for (const { file } of await filesIn(folder)) {
    hash.update(path.relative(folder, file)).update(String((await stat(file)).mtimeMs));
    for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
  }
  return hash.digest('hex');
}

/** The same, with the reason if the folder cannot be read. */
export async function firstLook<T>(look: () => Promise<T>): Promise<T> {
  try {
    return await look();
  } catch (e) {
    const code = codeOf(e);
    if (DENIED.includes(code)) throw new CannotRead('barred');
    if (['EBUSY', 'ENOENT'].includes(code)) throw new CannotRead('open'); // held, or gone while it was read
    if (code === 'EIO') throw new CannotRead('unreadable');
    throw e;
  }
}

/** Whether a program holds this file. Opening it so changes nothing, not even its time. */
export async function held(file: string): Promise<boolean> {
  if (!isThere(file)) return false;
  // A file that is only protected against writing is held by nobody: then reading it is enough to know.
  for (const how of ['r+', 'r'])
    try {
      const f = await open(file, how);
      try {
        await f.read(Buffer.alloc(1), 0, 1, 0); // Windows lets a locked file be opened, but not read
      } finally {
        await f.close();
      }
      return false;
    } catch (e) {
      if (!DENIED.includes(codeOf(e))) return true;
    }
  throw new CannotRead('barred');
}

/** Runs inside the hidden page. */
async function readAll() {
  const db = await new Promise<IDBDatabase>((done, fail) => {
    const q = indexedDB.open('aven');
    // It would be made anew if it were not there, or if Chromium had thrown a damaged one away.
    q.onupgradeneeded = () => q.transaction?.abort();
    q.onsuccess = () => done(q.result);
    q.onerror = () => fail(new Error('no database'));
  });
  (globalThis as unknown as { old: IDBDatabase }).old = db;
  const answer = <T>(request: IDBRequest<T>) =>
    new Promise<T>((done, fail) => {
      request.onsuccess = () => done(request.result);
      request.onerror = () => fail(request.error);
    });
  const has = (name: string) => db.objectStoreNames.contains(name);
  const store = (name: string) => db.transaction(name).objectStore(name);
  // Whole pictures cannot cross with a record, and none is expected there.
  const plain = (v: unknown): unknown =>
    v instanceof Blob || v instanceof ArrayBuffer || ArrayBuffer.isView(v)
      ? { leftOut: v.constructor.name }
      : v instanceof Date
        ? v.getTime()
        : Array.isArray(v)
          ? v.map(plain)
          : v && typeof v === 'object'
            ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, plain(x)]))
            : v;
  const all = async (name: string) => (has(name) ? (plain(await answer(store(name).getAll())) as object[]) : []);
  if (!has('notes')) throw new Error('no notes');
  return {
    notes: await all('notes'),
    notebooks: await all('notebooks'),
    tasks: await all('tasks'),
    meta: await all('meta'),
    attachments: has('attachments') ? (await answer(store('attachments').getAllKeys())).map(String) : [],
  };
}
/** Runs inside the hidden page: one attachment, with its bytes. */
async function readOne(id: string) {
  const { old } = globalThis as unknown as { old: IDBDatabase };
  const record = await new Promise<Record<string, unknown> | undefined>((done, fail) => {
    const q = old.transaction('attachments').objectStore('attachments').get(id);
    q.onsuccess = () => done(q.result as Record<string, unknown> | undefined);
    q.onerror = () => fail(q.error);
  });
  if (!record) return null;
  const { bytes, ...rest } = record;
  const facts: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rest))
    facts[k] = v instanceof Blob || v instanceof ArrayBuffer || ArrayBuffer.isView(v) ? { leftOut: true } : v;
  let read: Uint8Array | null = null;
  try {
    if (typeof bytes === 'string') {
      const at = /^data:[^,]*;base64,/.exec(bytes)?.[0].length;
      if (at) read = Uint8Array.from(atob(bytes.slice(at)), (c) => c.charCodeAt(0));
    } else if (bytes) read = new Uint8Array(await new Blob([bytes as BlobPart]).arrayBuffer());
  } catch {
    // The file with its bytes is gone or damaged. The record is still worth keeping.
  }
  return { facts, bytes: read };
}

/** Copies a folder of the old Aven, without its LOCK files, so that it can be written in. */
export async function copyFolder(from: string, to: string): Promise<void> {
  await mkdir(to, { recursive: true });
  for (const e of await readdir(from, { withFileTypes: true }))
    if (e.isDirectory()) await copyFolder(path.join(from, e.name), path.join(to, e.name));
    else if (e.name !== 'LOCK') {
      await copyFile(path.join(from, e.name), path.join(to, e.name));
      await chmod(path.join(to, e.name), 0o600); // Chromium has to write in the copy
    }
}

/** A hidden page at the address the old Aven had, on a copy of its folder: there its database and its settings can
    be asked for. `made` is told the window at once, so that it can be closed when something goes wrong. */
export async function openAtOldAddress(copy: string, made: (win: BrowserWindow) => void) {
  const own = session.fromPath(copy);
  const headers = { 'content-type': 'text/html', 'content-security-policy': "default-src 'none'" };
  own.protocol.handle('app', () => new Response('<!doctype html><title>reader</title>', { headers }));
  const page = new BrowserWindow({
    show: false,
    webPreferences: { session: own, sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  made(page);
  // If the page dies, everything asked of it from then on would never be answered.
  const died = new Promise<never>((_, fail) => {
    page.webContents.once('render-process-gone', () => fail(new CannotRead('unreadable')));
  });
  died.catch(() => undefined);
  await page.loadURL('app://aven/index.html');
  const run = <T>(work: (...args: never[]) => Promise<T>, ...args: unknown[]) => {
    const code = `(${work.toString()})(${args.map((a) => JSON.stringify(a)).join(',')})`;
    return Promise.race([page.webContents.executeJavaScript(code) as Promise<T>, died]);
  };
  return { own, page, run };
}

/** Removes the work folder. Windows holds the files of the copy for a while after its page has gone, so this
    goes on by itself and nobody waits for it. What it cannot remove goes at the next start. */
export async function drop(work: string): Promise<void> {
  for (let i = 0; i < 60; i += 1) {
    try {
      await rm(work, { recursive: true, force: true });
      return;
    } catch {
      await pause(500, undefined, { ref: false });
    }
  }
}

/** Opens the old library in `folder`. `work` is a folder that may be filled, and is removed at the end. */
export async function openProfile(folder: string, work: string): Promise<OldLibrary> {
  if (!hasOldFolder(folder)) throw new CannotRead('none');
  if (!isThere(path.join(folder, DATABASE))) throw new CannotRead('lost');
  for (const lock of ['lockfile', path.join(DATABASE, 'LOCK'), path.join('Local Storage', 'leveldb', 'LOCK')])
    if (await held(path.join(folder, lock))) throw new CannotRead('open');

  const found = await firstLook(() => filesIn(folder));
  // The database always has one file with the newest writing in it. Chromium does not miss it: it opens the
  // rest, and the newest notes would be gone without a word.
  if (!found.some((f) => path.dirname(f.file) === path.join(folder, DATABASE) && /\.log$/i.test(f.file)))
    throw new CannotRead('unreadable');
  const size = found.reduce((sum, f) => sum + f.size, 0);
  await mkdir(work, { recursive: true });
  let win: BrowserWindow | null = null;
  try {
    const { bavail, bsize } = await statfs(work);
    if (Number(bavail) * Number(bsize) < size * 3) throw new CannotRead('room', size * 3);

    const before = await firstLook(() => fingerprint(folder));
    const copy = path.join(work, 'copy');
    for (const part of [DATABASE, BLOBS])
      if (isThere(path.join(folder, part))) await copyFolder(path.join(folder, part), path.join(copy, part));
    if ((await firstLook(() => fingerprint(folder))) !== before) throw new CannotRead('open');

    const { own, page, run } = await openAtOldAddress(copy, (made) => {
      win = made;
    });
    const all = await run(readAll).catch(() => {
      throw new CannotRead('unreadable');
    });
    return {
      notes: all.notes as OldLibrary['notes'],
      notebooks: all.notebooks as OldLibrary['notebooks'],
      tasks: all.tasks as OldLibrary['tasks'],
      meta: Object.fromEntries((all.meta as { key: string; value: unknown }[]).map((m) => [m.key, m.value])),
      attachments: all.attachments,
      one: async (id) => (await run(readOne, id)) as OldFile | null,
      unchanged: async () => (await fingerprint(folder)) === before,
      close: () => {
        page.destroy();
        void own.clearStorageData().catch(() => undefined); // lets go of the copy's files
        void drop(work);
        return Promise.resolve();
      },
    };
  } catch (e) {
    (win as BrowserWindow | null)?.destroy();
    void drop(work);
    throw e;
  }
}
