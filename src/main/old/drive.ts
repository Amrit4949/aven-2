/* Reads the old app's copy in Google Drive, a folder "Aven Notes" the person chose. It is the second
   choice: pictures, recordings, older texts and comments may be missing there. Files are only read. */

import { existsSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { readNoteFile } from '../../shared/legacy/noteFile';
import { CannotRead, INK, list, strings, text, time, type OldLibrary, type OldNote, type OldRecord } from './types';

const MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
  webm: 'audio/webm',
  mp3: 'audio/mpeg',
  m4a: 'audio/mp4',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  aac: 'audio/aac',
  pdf: 'application/pdf',
};

/** Names, sizes and times: Drive holds files that are only fetched when they are opened. */
async function outline(folder: string): Promise<string> {
  const out: string[] = [];
  for (const part of ['', 'notes', 'attachments', 'ink']) {
    const dir = path.join(folder, part);
    if (!existsSync(dir)) continue;
    for (const e of (await readdir(dir, { withFileTypes: true })).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (!e.isFile()) continue;
      const s = await stat(path.join(dir, e.name));
      out.push(`${part}/${e.name} ${s.size} ${s.mtimeMs}`);
    }
  }
  return out.join('\n');
}
async function json(file: string): Promise<OldRecord> {
  try {
    const v = JSON.parse(await readFile(file, 'utf8')) as unknown;
    return typeof v === 'object' && v !== null ? (v as OldRecord) : {};
  } catch {
    return {}; // the notes matter more than their order
  }
}

/** Named in the head of a file as in the old library. */
const LOOK = ['pageSize', 'pageStyle', 'fontStyle', 'textSize'] as const;

export async function openDrive(folder: string): Promise<OldLibrary> {
  const dir = path.join(folder, 'notes');
  const names = existsSync(dir) ? (await readdir(dir)).filter((n) => /\.md$/i.test(n)).sort() : [];
  if (!names.length) throw new CannotRead('none');
  const before = await outline(folder);

  // The order and the spaces. The notes name their notebook by its name, not its id.
  const structure = await json(path.join(folder, 'aven-structure.json'));
  const notebooks = list(structure.notebooks)
    .filter((b) => text(b.id) && text(b.name))
    .map((b) => ({ ...b, id: text(b.id) }));
  const idOf = new Map<string, string>(
    notebooks.map((b) => [
      text((b as OldRecord).name)
        .trim()
        .toLowerCase(),
      b.id,
    ]),
  );
  const home = (name: string): string => {
    const key = name.trim().toLowerCase();
    if (!key || key === 'inbox') return 'nb-inbox';
    const known = idOf.get(key);
    if (known) return known;
    const id = `nb-${key}`;
    idOf.set(key, id);
    notebooks.push({ id, name: name.trim() } as (typeof notebooks)[number]);
    return id;
  };

  const pictureWords = new Map<string, string>();
  const cut = new Set<string>();
  const byId = new Map<string, OldNote>();
  for (const name of names) {
    const f = readNoteFile(await readFile(path.join(dir, name), 'utf8'));
    for (const p of f.pictureTexts) pictureWords.set(p.id.toLowerCase(), p.text);
    const { meta } = f;
    const changed = time(meta.updated) ?? Math.round((await stat(path.join(dir, name))).mtimeMs);
    const base = text(meta.id) || `drive-${name.replace(/\.md$/i, '')}`;
    let id = base;
    // Drive makes a second file when two computers wrote at once. Both are notes.
    for (let n = 2; byId.has(id); n += 1) id = `${base}-${n}`;
    if (f.lengthMatches === false) cut.add(id);
    byId.set(id, {
      id,
      title: text(meta.title),
      body: f.body,
      boxes: f.sideNotes,
      notebookId: home(text(meta.notebook)),
      tags: strings(meta.tags),
      kind: text(meta.kind) || 'note',
      captureMeta: text(meta.source) || text(meta.url) || null,
      pinned: meta.pinned === true,
      deleted: meta.deleted === true,
      createdAt: time(meta.created) ?? changed,
      updatedAt: changed,
      // The page a note had, where its file says so. Its pen marks need the letters it was written in.
      ...Object.fromEntries(LOOK.filter((k) => meta[k] !== undefined).map((k) => [k, meta[k]])),
    });
  }

  const files = new Map<string, string>();
  const attachments = path.join(folder, 'attachments');
  for (const name of existsSync(attachments) ? await readdir(attachments) : []) {
    const id = /^([0-9a-f-]{36})\.[a-z0-9]+$/i.exec(name)?.[1];
    if (id) files.set(id.toLowerCase(), path.join(attachments, name));
  }
  const ink = path.join(folder, 'ink');
  for (const name of existsSync(ink) ? await readdir(ink) : [])
    if (/\.json$/i.test(name)) files.set(`${INK}${name.replace(/\.json$/i, '')}`, path.join(ink, name));

  return {
    notes: [...byId.values()],
    notebooks,
    tasks: list(structure.tasks).filter((t): t is OldRecord & { id: string } => typeof t.id === 'string'),
    meta: { notebookOrder: structure.notebookOrder, spaces: structure.spaces },
    attachments: [...files.keys()],
    one: async (id) => {
      const file = files.get(id);
      if (!file) return null;
      if (id.startsWith(INK)) {
        const facts = await json(file);
        return { facts: { ...facts, id, kind: 'pageInk', noteId: id.slice(INK.length) }, bytes: null };
      }
      const ext = path.extname(file).slice(1).toLowerCase();
      const mime = MIME[ext] ?? 'application/octet-stream';
      const kind = mime.startsWith('audio/') ? 'audio' : mime.startsWith('image/') ? undefined : 'document';
      const words = pictureWords.get(id);
      // A file that Drive cannot fetch just now counts as missing, and can come another time.
      const bytes = await readFile(file).catch(() => null);
      return { facts: { id, mime, ...(kind ? { kind } : {}), ...(words ? { ocr: { text: words } } : {}) }, bytes };
    },
    unchanged: async () => (await outline(folder)) === before,
    close: () => Promise.resolve(),
    cut,
  };
}
