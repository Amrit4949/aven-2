/* Reads everything the old Aven kept on this computer, from a COPY of its folder. Tested; made to be
   turned into src/main/old/profile.ts in phase 2.
     npx electron reference/read-old-library.mjs <the old app's folder> <an empty work folder>

   What was learned, and must stay true:
     - The old folder is only ever read. It is copied first, and only the copy is opened.
     - The old app must be closed: its database files change while it runs.
     - LOCK files are not copied. A lock belongs to the program that holds it.
     - IndexedDB belongs to the address it was made at, so the reader's page must be app://aven/.
     - All schemes are registered in ONE call, before the app is ready: a second call replaces the first.
     - Pictures come over one at a time. All at once would hold the whole library in memory twice. */
import { app, BrowserWindow, protocol, session } from 'electron';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const DATABASE = path.join('IndexedDB', 'app_aven_0.indexeddb.leveldb');

/** One number for everything in a folder: names, times and bytes. */
export function fingerprint(folder) {
  const hash = createHash('sha256');
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name !== 'LOCK')
        hash
          .update(path.relative(folder, p))
          .update(String(statSync(p).mtimeMs))
          .update(readFileSync(p));
    }
  };
  for (const part of ['IndexedDB', 'Local Storage'])
    if (existsSync(path.join(folder, part))) walk(path.join(folder, part));
  return hash.digest('hex');
}

/** Runs inside the hidden page. */
async function readAll() {
  const db = await new Promise((done, fail) => {
    const q = indexedDB.open('aven');
    q.onsuccess = () => done(q.result);
    q.onerror = () => fail(q.error);
  });
  globalThis.old = db;
  const answer = (request) =>
    new Promise((done, fail) => {
      request.onsuccess = () => done(request.result);
      request.onerror = () => fail(request.error);
    });
  const store = (name) => db.transaction(name).objectStore(name);
  const out = { version: db.version, stores: [...db.objectStoreNames], settings: {} };
  for (const name of ['notes', 'notebooks', 'tasks', 'meta'])
    out[name] = db.objectStoreNames.contains(name) ? await answer(store(name).getAll()) : [];
  out.attachmentIds = db.objectStoreNames.contains('attachments')
    ? await answer(store('attachments').getAllKeys())
    : [];
  for (let i = 0; i < localStorage.length; i += 1)
    out.settings[localStorage.key(i)] = localStorage.getItem(localStorage.key(i));
  // Keys of outside services never leave this page. Phase 2 hands the Gemini key straight to the key store instead.
  for (const secret of ['aven_gemini_config', 'aven_supabase_config'])
    if (secret in out.settings) out.settings[secret] = '(a key was here)';
  return out;
}
/** Runs inside the hidden page: one attachment, with its bytes. */
async function readOne(id) {
  const record = await new Promise((done, fail) => {
    const q = globalThis.old.transaction('attachments').objectStore('attachments').get(id);
    q.onsuccess = () => done(q.result);
    q.onerror = () => fail(q.error);
  });
  const { bytes, ...facts } = record;
  return { facts, bytes: bytes ? new Uint8Array(await new Blob([bytes]).arrayBuffer()) : null };
}

/** Call after the app is ready. `one(id)` reads an attachment; call `close()` at the end. */
export async function openOldLibrary(folder, work) {
  if (!existsSync(path.join(folder, DATABASE))) throw new Error('There is no old Aven library in this folder');
  const before = fingerprint(folder);
  const copy = path.join(work, 'copy');
  mkdirSync(copy, { recursive: true });
  for (const part of ['IndexedDB', 'Local Storage'])
    if (existsSync(path.join(folder, part)))
      cpSync(path.join(folder, part), path.join(copy, part), {
        recursive: true,
        filter: (p) => path.basename(p) !== 'LOCK',
      });
  if (fingerprint(folder) !== before) throw new Error('The old Aven is open. Close it and try again');
  const own = session.fromPath(copy);
  const page = { headers: { 'content-type': 'text/html' } };
  own.protocol.handle('app', () => new Response('<!doctype html><title>reader</title>', page));
  const win = new BrowserWindow({
    show: false,
    webPreferences: { session: own, sandbox: true, contextIsolation: true },
  });
  await win.loadURL('app://aven/index.html');
  return {
    all: await win.webContents.executeJavaScript(`(${readAll})()`),
    one: (id) => win.webContents.executeJavaScript(`(${readOne})(${JSON.stringify(id)})`),
    unchanged: () => fingerprint(folder) === before,
    close: () => win.destroy(),
  };
}

// Run by itself, it prints how many of everything there is, and no word of any note.
const args = process.argv.slice(process.argv.findIndex((a) => a.endsWith('read-old-library.mjs')) + 1);
if (args.length >= 2) {
  protocol.registerSchemesAsPrivileged([
    { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
  ]);
  app.setPath('userData', path.resolve(args[1], 'reader'));
  void app
    .whenReady()
    .then(async () => {
      const lib = await openOldLibrary(path.resolve(args[0]), path.resolve(args[1]));
      const kinds = {};
      let bytes = 0;
      for (const id of lib.all.attachmentIds) {
        const { facts, bytes: b } = await lib.one(id);
        const kind = facts.kind ?? 'picture';
        kinds[kind] = (kinds[kind] ?? 0) + 1;
        bytes += b?.length ?? 0;
      }
      const { notes, notebooks, tasks, meta, settings, version } = lib.all;
      const fields = [...new Set(notes.flatMap((n) => Object.keys(n)))].sort();
      const counts = { version, notes: notes.length, inTrash: notes.filter((n) => n.deleted).length };
      Object.assign(counts, {
        notebooks: notebooks.length,
        tasks: tasks.length,
        meta: meta.map((m) => m.key),
        kinds,
        bytes,
      });
      Object.assign(counts, {
        settings: Object.keys(settings),
        noteFields: fields,
        originalUnchanged: lib.unchanged(),
      });
      process.stdout.write(`${JSON.stringify(counts, null, 1)}\n`);
      lib.close();
      app.quit();
    })
    .catch((e) => {
      process.stderr.write(`${e.stack}\n`);
      app.exit(1);
    });
}
