/* Holds a Drive copy against the library it was made from, with nothing of Aven's own code. Answers numbers only, so
   that it can be used on real notes too: no title, no name and no path ever leaves this file. */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { ask } from './library.mjs';

export const switchOn = (profile, parent, ...more) => {
  const made = spawnSync(
    process.execPath,
    ['node_modules/tsx/dist/cli.mjs', 'test/fixtures/copyInto.mts', profile, parent, ...more],
    { encoding: 'utf8' },
  );
  if (made.status !== 0) throw new Error('The copy could not be switched on');
};
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex').slice(0, 32);
export function filesIn(folder, from = '') {
  if (!existsSync(folder)) return [];
  return readdirSync(path.join(folder, from), { withFileTypes: true }).flatMap((e) => {
    const rel = from ? `${from}/${e.name}` : e.name;
    return e.isDirectory() ? filesIn(folder, rel) : [rel];
  });
}
/** Every byte of a folder, as one number. */
export const print = (folder) =>
  hash(
    filesIn(folder)
      .sort()
      .map((p) => `${p} ${hash(readFileSync(path.join(folder, p)))}`)
      .join('\n'),
  );
/** How many notes, folders and settings still wait to be written. */
export const waiting = (profile) => ask(profile, 'SELECT count(*) AS n FROM outbox')[0].n;
export const written = (profile) => ask(profile, "SELECT count(*) AS n FROM copied WHERE kind = 'md'")[0].n;
/** All rows that hold what the owner made. */
export const rows = (profile) =>
  hash(
    JSON.stringify(
      ['notes ORDER BY id', 'versions ORDER BY noteId, at', 'legacy ORDER BY kind, oldId', 'files ORDER BY id'].map((t) => ask(profile, `SELECT * FROM ${t}`)), // prettier-ignore
      (_k, v) => (v instanceof Uint8Array ? Buffer.from(v).toString('hex') : v),
    ),
  );

const letters = (text) => (text.normalize('NFC').match(/[\p{L}\p{M}\p{N}]/gu) ?? []).join('');
/** Whether all of `want` is in `got`, in its order. */
const holds = (got, want) => {
  let k = 0;
  for (const c of got) if (c === want[k]) k += 1;
  return k >= want.length;
};
const validName = (name) =>
  name.length <= 255 &&
  name.isWellFormed() &&
  name === name.normalize('NFC') &&
  !/[<>:"/\\|?*\p{Cc}]/u.test(name) &&
  !/[. ]$/.test(name) &&
  !/^(CON|PRN|AUX|NUL|COM[1-9¹²³]|LPT[1-9¹²³])(\.|$)/i.test(name);

/** Half files at this moment, while Aven may have been killed: files under a real name that are not whole. */
export function halfFiles(profile, root) {
  const sizes = new Map(ask(profile, 'SELECT id, size FROM files').map((f) => [f.id, f.size]));
  return filesIn(root).filter((p) => {
    if (p.endsWith('.part-aven') || p.startsWith('_aven/trash/')) return false;
    const bytes = readFileSync(path.join(root, p));
    const id = /^_aven\/files\/([0-9a-f]{32})\./.exec(p)?.[1];
    if (id) return bytes.length !== sizes.get(id) || hash(bytes) !== id;
    if (p.endsWith('.db')) return bytes.subarray(0, 15).toString() !== 'SQLite format 3';
    if (!p.endsWith('.json')) return bytes.at(-1) !== 10;
    try {
      return !JSON.parse(bytes.toString());
    } catch {
      return true;
    }
  }).length;
}

/** The whole copy against the whole library, in numbers. Everything but the first three is to be 0. */
export function compare(profile, root) {
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const notes = ask(profile, 'SELECT * FROM notes ORDER BY id');
  const all = filesIn(root);
  const there = new Set(all);
  const places = new Map(ask(profile, "SELECT id, path FROM copied WHERE kind = 'md'").map((r) => [r.id, r.path]));
  const out = {
    notes: notes.length,
    live: notes.filter((n) => n.trashedAt === null).length,
    files: ask(profile, 'SELECT count(*) AS n FROM files')[0].n,
    'exact notes that are not there or not equal in every column': 0,
    'live notes without a readable file': 0,
    'readable files that miss a letter of the note': 0,
    'readable files too many': 0,
    'pictures and files not there or not whole': 0,
    'files that are not as Aven wrote them': 0,
    'names Windows does not take': all.flatMap((p) => p.split('/')).filter((name) => !validName(name)).length,
    'names that differ only in capitals or a joiner': 0,
    'half files': all.filter((p) => p.endsWith('.part-aven')).length + halfFiles(profile, root),
    'changes that still wait': waiting(profile),
  };
  // By the id in the file, not by its name.
  const exact = new Map();
  for (const p of all.filter((x) => /^_aven\/notes\/[^/]+\.json$/.test(x))) {
    const file = JSON.parse(readFileSync(path.join(root, p), 'utf8'));
    exact.set(file.note.id, file);
  }
  for (const note of notes) {
    const file = exact.get(note.id);
    const of = (sql) => ask(profile, sql, note.id).map((r) => ({ ...r }));
    const equal =
      file &&
      Object.entries(note).every(([k, v]) => (k === 'doc' ? JSON.stringify(file.doc) : file.note[k]) === v) &&
      Object.keys(file.note).length === Object.keys(note).length - 1 &&
      same(
        file.tags,
        of('SELECT tag FROM note_tags WHERE noteId = ? ORDER BY tag').map((r) => r.tag),
      ) &&
      same(file.comments, of('SELECT * FROM comments WHERE noteId = ? ORDER BY createdAt, rowid')) &&
      same(
        file.files,
        of('SELECT f.* FROM files f JOIN note_files u ON u.fileId = f.id WHERE u.noteId = ? ORDER BY f.id'),
      );
    if (!equal) out['exact notes that are not there or not equal in every column'] += 1;
    if (note.trashedAt !== null) continue;
    const place = places.get(note.id);
    if (!place || !there.has(place)) {
      out['live notes without a readable file'] += 1;
      continue;
    }
    const text = readFileSync(path.join(root, place), 'utf8');
    if (!holds(letters(text), letters(`${note.title}${note.text}`))) out['readable files that miss a letter of the note'] += 1; // prettier-ignore
  }
  out['exact notes that are not there or not equal in every column'] += Math.max(0, exact.size - notes.length);
  const readable = all.filter((p) => p.endsWith('.md') && !p.startsWith('_aven/'));
  out['readable files too many'] = Math.max(0, readable.length - out.live);
  const keys = all.map((p) =>
    p
      .normalize('NFC')
      .replace(/\p{Cf}/gu, '')
      .normalize('NFC')
      .toLowerCase(),
  );
  out['names that differ only in capitals or a joiner'] = keys.length - new Set(keys).size;
  for (const { id } of ask(profile, 'SELECT id FROM files')) {
    const p = all.find((x) => x.startsWith(`_aven/files/${id}.`));
    if (!p || hash(readFileSync(path.join(root, p))) !== id) out['pictures and files not there or not whole'] += 1;
  }
  for (const row of ask(
    profile,
    "SELECT path, hash FROM copied WHERE kind IN ('note', 'md', 'drawing', 'file', 'own')",
  ))
    if (!there.has(row.path) || hash(readFileSync(path.join(root, row.path))) !== row.hash)
      out['files that are not as Aven wrote them'] += 1;
  return out;
}
/** What of it is wrong, in words and numbers. */
export const wrongIn = (numbers) => Object.entries(numbers).slice(3).filter(([, n]) => n !== 0).map(([what, n]) => `${what}: ${n}`); // prettier-ignore

/** The library that was brought back against the one it came from, in numbers. Everything but the first three is to be
    0. `history`: the copy of the whole library was taken too. */
export function compareBack(one, two, { history }) {
  const text = (v) => JSON.stringify(v, (_k, x) => (x instanceof Uint8Array ? Buffer.from(x).toString('hex') : x));
  const by = (profile, sql, key = 'id') => {
    const out = new Map();
    for (const row of ask(profile, sql)) out.set(row[key], [...(out.get(row[key]) ?? []), text(row)]);
    return out;
  };
  /** How many of the first have no equal in the second. */
  const apart = (sql, key) => {
    const [a, b] = [by(one, sql, key), by(two, sql, key)];
    return [...a].filter(([k, rows]) => rows.join() !== (b.get(k) ?? []).join()).length;
  };
  const setting = (profile, key) => JSON.parse(ask(profile, 'SELECT value FROM settings WHERE key = ?', key)[0]?.value ?? '{}') ?? {}; // prettier-ignore
  const count = (profile, table) => ask(profile, `SELECT count(*) AS n FROM ${table}`)[0].n;
  const [folds, theirs] = [setting(one, 'folds'), setting(two, 'folds')];
  const library = path.join(two, 'Library', 'files');
  const kept = new Map(filesIn(library).map((p) => [path.basename(p).split('.')[0], p]));
  const versions = 'SELECT noteId, at, title, hex(doc) AS doc, why FROM versions ORDER BY noteId, at';
  const out = {
    notes: count(one, 'notes'),
    files: count(one, 'files'),
    'older texts': count(one, 'versions'),
    'notes that differ in a letter of the doc': apart('SELECT id, doc FROM notes'),
    'notes that differ in title, times, place, look or trash': apart(
      'SELECT id, notebookId, title, kind, source, page, pinnedAt, createdAt, updatedAt, trashedAt, rev FROM notes',
    ),
    'notes too many': count(two, 'notes') - count(one, 'notes'),
    'notes that differ in tags': apart('SELECT noteId, tag FROM note_tags ORDER BY noteId, tag', 'noteId'),
    'notes that differ in comments': apart('SELECT * FROM comments ORDER BY noteId, createdAt, rowid', 'noteId'),
    'notes that differ in folds': Object.keys({ ...folds, ...theirs }).filter((id) => text(folds[id]) !== text(theirs[id])).length, // prettier-ignore
    'notes that differ in what search knows': apart('SELECT noteId, title, body, extra FROM find', 'noteId'),
    'rows of files that differ': apart('SELECT * FROM files'),
    'pictures and files not there or not whole': ask(one, 'SELECT id FROM files').filter(({ id }) => {
      const file = kept.get(id);
      return !file || hash(readFileSync(path.join(library, file))) !== id;
    }).length,
    'notebooks, spaces, tags, tasks and searches that differ': ['notebooks', 'spaces', 'tasks', 'searches'].reduce(
      (sum, t) => sum + apart(`SELECT * FROM ${t} ORDER BY id`),
      apart('SELECT * FROM tags', 'path'),
    ),
  };
  if (history) {
    out['notes that differ in their history'] = apart(versions, 'noteId');
    out['old records that differ'] = apart('SELECT * FROM legacy ORDER BY kind, oldId', 'oldId');
  } else out['older texts that came without the copy of the library'] = count(two, 'versions');
  return out;
}
/** Every row that is not about when this program did its work, to see that nothing was added or removed. */
export const everything = (profile) =>
  hash(
    [
      ...['notes', 'files', 'notebooks', 'spaces', 'tasks', 'searches', 'comments'].map(
        (t) => `SELECT * FROM ${t} ORDER BY id`,
      ),
      'SELECT * FROM note_tags ORDER BY noteId, tag',
      'SELECT * FROM tags ORDER BY path',
      'SELECT * FROM versions ORDER BY noteId, at',
      'SELECT * FROM legacy ORDER BY kind, oldId',
      "SELECT * FROM settings WHERE key NOT IN ('broughtBack', 'backRun') ORDER BY key",
    ]
      .map((sql) =>
        JSON.stringify(ask(profile, sql), (_k, v) => (v instanceof Uint8Array ? Buffer.from(v).toString('hex') : v)),
      )
      .join('\n') + print(path.join(profile, 'Library', 'files')),
  );
